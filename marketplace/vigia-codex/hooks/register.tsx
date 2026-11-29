import type { EngineInterface, Register } from 'claude-code'

import type { Cuota, Encargo, Panorama } from '../types'
import {
  cuotaDeEncargo,
  cuotaDeSesion,
  duracion,
  leerEncargo,
  masReciente,
  miles,
  nivel,
  pct,
} from './lectura'


const COMANDO = 'codex-gasto'
const CADA_MS = 4000
const CUOTA_CADA_MS = 60_000
const VENTANA_S = 24 * 3600
const MAX_ENCARGOS = 40
const COLA_BYTES = 262_144

const color = (v: number | null) =>
  ({ ok: undefined, aviso: 'warning', freno: 'error' } as const)[nivel(v)]

let home: string | undefined
let latiendo = false
let cebado = false
let ultimaEscritura = ''
let cuotaSesion: Cuota | null = null
let cuotaLeidaEn = 0
// En esta versión ningún plugin aporta $.state: el panorama vive aquí y se pide
// el redibujado con $.ui.invalidate. Tras una recarga se rehace en el siguiente sondeo.
let panoramaActual: Panorama | null = null
let ocultoActual = false
const vistos = new Map<string, Encargo['estado']>()
const avisados = new Set<string>()

async function leerEncargos($: EngineInterface, ahora: number) {
  const raiz = `${home}/.claude/codex-runs`
  const entradas = await $.fs.list(raiz).catch(() => [])
  const ids = entradas
    .filter(d => d.kind === 'dir')
    .map(d => d.name)
    .sort()
    .slice(-MAX_ENCARGOS)
  const encargos: Encargo[] = []
  let cuota: Cuota | null = null

  for (const id of ids) {
    const texto = await $.fs.read(`${raiz}/${id}/estado.json`).catch(() => undefined)
    if (texto === undefined) continue
    const encargo = leerEncargo(id, texto)
    if (!encargo) continue
    cuota = masReciente(cuota, cuotaDeEncargo(texto))
    if (encargo.estado === 'en-curso' || ahora / 1000 - encargo.inicio < VENTANA_S) {
      encargos.push(encargo)
    }
  }

  return { encargos, cuota }
}

/** La cuota más fresca de los ficheros de sesión de Codex, venga del cliente que venga. */
async function leerCuotaSesion($: EngineInterface): Promise<Cuota | null> {
  const ultimo = async (ruta: string) => {
    const dirs = (await $.fs.list(ruta).catch(() => []))
      .filter(d => d.kind === 'dir')
      .map(d => d.name)
      .sort()

    return dirs.map(d => `${ruta}/${d}`)
  }
  const base = `${home}/.codex/sessions`
  const anio = (await ultimo(base)).at(-1)
  const mes = anio ? (await ultimo(anio)).at(-1) : undefined
  const dias = mes ? (await ultimo(mes)).slice(-2) : []
  const ficheros = (
    await Promise.all(dias.map(d => $.fs.list(d).then(l => l.map(f => ({ ...f, d })))))
  )
    .flat()
    .filter(f => f.kind === 'file' && f.name.endsWith('.jsonl'))
    .sort((a, b) => b.mtimeMs - a.mtimeMs)

  for (const f of ficheros.slice(0, 5)) {
    const offset = Math.max(0, f.size - COLA_BYTES)
    const cola = await $.fs
      .read(`${f.d}/${f.name}`, { offset, length: f.size - offset })
      .catch(() => '')
    const cuota = cuotaDeSesion(cola, Math.round(f.mtimeMs / 1000))
    if (cuota) return cuota
  }

  return null
}

function avisarTransiciones($: EngineInterface, encargos: Encargo[]) {
  for (const e of encargos) {
    const antes = vistos.get(e.id)
    vistos.set(e.id, e.estado)
    if (!cebado || antes === e.estado) continue
    if (e.estado === 'en-curso' && antes === undefined) {
      $.ui.toast(`Delegando en Codex: «${e.nombre}» · ${e.modelo} ${e.esfuerzo}`)
      ocultoActual = false
    } else if (e.estado !== 'en-curso') {
      const como = e.estado === 'ok' ? 'terminó' : 'falló'
      const t = e.segundos === null ? '' : ` · ${duracion(e.segundos)}`
      $.ui.toast(`Codex ${como} «${e.nombre}»: ${miles(e.tokens)} tokens${t}`, {
        timeoutMs: 6000,
      })
    }
  }
}

function avisarCuota($: EngineInterface, cuota: Cuota | null) {
  if (!cuota) return
  const ventanas = [
    ['5 h', cuota.h5, cuota.h5Reinicio],
    ['semanal', cuota.semana, cuota.semanaReinicio],
  ] as const
  for (const [nombre, valor, reinicio] of ventanas) {
    const n = nivel(valor)
    const clave = `${nombre}:${n}:${reinicio}`
    if (n === 'ok' || avisados.has(clave)) continue
    avisados.add(clave)
    const que = n === 'freno' ? 'codex-delegar ya no delega' : 'conviene delegar menos'
    $.ui.toast(`Cuota ${nombre} de Codex al ${pct(valor)}: ${que} (la comparte toda tu cuenta de ChatGPT).`, {
      timeoutMs: 12_000,
    })
  }
}

async function sondear($: EngineInterface): Promise<Panorama | null> {
  home ??= await $.env.get('HOME')
  if (!home) return null
  const ahora = await $.clock.now()
  const { encargos, cuota } = await leerEncargos($, ahora)

  if (ahora - cuotaLeidaEn > CUOTA_CADA_MS || encargos.some(e => e.estado === 'en-curso')) {
    cuotaLeidaEn = ahora
    cuotaSesion = (await leerCuotaSesion($).catch(() => null)) ?? cuotaSesion
  }
  const mejor = masReciente(cuota, cuotaSesion)

  avisarTransiciones($, encargos)
  avisarCuota($, mejor)
  cebado = true

  const activo = encargos.some(e => e.estado === 'en-curso')
  const nuevo: Panorama = { encargos, cuota: mejor, ahora: activo ? ahora : 0 }
  const firma = JSON.stringify(nuevo)
  if (firma !== ultimaEscritura) {
    ultimaEscritura = firma
    panoramaActual = nuevo
    $.ui.invalidate('ui.render')
  }

  return nuevo
}

function ocultar($: EngineInterface) {
  ocultoActual = true
  $.ui.invalidate('ui.render')
}

function arrancar($: EngineInterface) {
  if (latiendo) return
  latiendo = true
  void sondear($).catch(() => undefined)
  $.clock.every(CADA_MS, () => sondear($).catch(() => undefined))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: COMANDO,
      description: 'Encargos delegados en Codex en las últimas 24 h y cuota de ChatGPT',
    })
    arrancar($)

    return next(e)
  })

  on('prompt.submit', ($, e, next) => {
    arrancar($)

    return next(e)
  })

  on('command.run', { command: COMANDO }, async $ => {
    const p = await sondear($).catch(() => null)

    return { text: informe(p, (await $.clock.now()) / 1000) }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const p = panoramaActual
    if (e.props.hasSurvey || !p) return next(e)
    const activos = p.encargos.filter(x => x.estado === 'en-curso')
    if (activos.length === 0 && ocultoActual) return next(e)
    if (activos.length === 0 && p.encargos.length === 0 && !p.cuota) return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)
    const q = p.cuota
    const hechos = p.encargos.filter(x => x.estado !== 'en-curso')
    const gastado = hechos.reduce((s, x) => s + x.tokens, 0)
    const actual = activos[0]

    return (
      <Box>
        {actual ? (
          <Text>
            <Text color="claude">● Codex</Text> «{actual.nombre}» · {actual.modelo}{' '}
            {actual.esfuerzo} · {duracion(p.ahora / 1000 - actual.inicio)}
            {activos.length > 1 ? ` (+${activos.length - 1})` : ''} ·{' '}
          </Text>
        ) : (
          <Text dimColor>
            Codex 24 h: {hechos.length} encargos · {miles(gastado)} tokens ·{' '}
          </Text>
        )}
        <Text dimColor>cuota </Text>
        <Text color={color(q?.h5 ?? null)}>5 h {pct(q?.h5 ?? null)}</Text>
        <Text dimColor> · </Text>
        <Text color={color(q?.semana ?? null)}>semana {pct(q?.semana ?? null)} </Text>
        {!actual && (
          <Button key="ocultar" label="Ocultar" onPress={() => ocultar($)} />
        )}
      </Box>
    )
  })
}

function hace(segundos: number): string {
  return segundos < 60 ? 'ahora' : `hace ${duracion(segundos).replace(/ \d+ s$/, '')}`
}

function informe(p: Panorama | null, ahora: number): string {
  if (!p) return 'Todavía no hay datos de Codex.'
  const lineas = p.encargos
    .slice()
    .reverse()
    .map(e => {
      const t = e.segundos === null ? 'en curso' : duracion(e.segundos)
      return `- ${hace(ahora - e.inicio)} · «${e.nombre}» · ${e.modelo} ${e.esfuerzo} · ${e.estado} · ${t} · ${miles(e.tokens)} tokens (${miles(e.cache)} en caché)`
    })
  const total = p.encargos.reduce((s, e) => s + e.tokens, 0)
  const q = p.cuota
  const reinicio = (r: number | null) =>
    r === null ? '' : ` (se reinicia en ${duracion(r - ahora).replace(/ \d+ s$/, '')})`
  const cuota = q
    ? `Cuota de ChatGPT: 5 h ${pct(q.h5)}${reinicio(q.h5Reinicio)}, semana ${pct(q.semana)}${reinicio(q.semanaReinicio)}. Incluye todo lo que gaste tu cuenta de ChatGPT.`
    : 'Cuota de ChatGPT: sin datos todavía.'

  return [
    `Codex, últimas 24 h: ${p.encargos.length} encargos, ${miles(total)} tokens.`,
    ...lineas,
    cuota,
  ].join('\n')
}
