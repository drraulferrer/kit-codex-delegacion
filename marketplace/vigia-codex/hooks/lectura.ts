import type { Cuota, Encargo, EstadoEncargo } from '../types'

const ESTADOS: readonly EstadoEncargo[] = ['en-curso', 'ok', 'error']

const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null

const obj = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === 'object' ? (v as Record<string, unknown>) : {}

/** Un `estado.json` de ~/.claude/codex-runs/<id>/, o undefined si no se entiende. */
export function leerEncargo(id: string, texto: string): Encargo | undefined {
  let d: Record<string, unknown>
  try {
    d = obj(JSON.parse(texto))
  } catch {
    return undefined
  }
  const estado = ESTADOS.find(s => s === d.estado)
  const inicio = num(d.inicio)
  if (!estado || inicio === null) return undefined
  const tokens = obj(d.tokens)

  return {
    id,
    nombre: typeof d.nombre === 'string' ? d.nombre : id,
    modelo: typeof d.modelo === 'string' ? d.modelo : '?',
    esfuerzo: typeof d.esfuerzo === 'string' ? d.esfuerzo : '?',
    estado,
    inicio,
    segundos: num(d.segundos),
    tokens: num(tokens.total) ?? 0,
    cache: num(tokens.cache) ?? 0,
  }
}

/** La cuota guardada en un estado.json (claves del envoltorio). */
export function cuotaDeEncargo(texto: string): Cuota | null {
  try {
    const d = obj(JSON.parse(texto))
    const q = obj(d.cuota)
    if (num(q.h5) === null && num(q.semana) === null) return null

    return {
      h5: num(q.h5),
      semana: num(q.semana),
      h5Reinicio: num(q.h5_reinicio),
      semanaReinicio: num(q.semana_reinicio),
      leida: num(d.fin) ?? num(d.inicio) ?? 0,
    }
  } catch {
    return null
  }
}

/** La última cuota de la cola de un fichero rollout-*.jsonl de Codex. */
export function cuotaDeSesion(cola: string, leida: number): Cuota | null {
  const lineas = cola.split('\n')
  for (let i = lineas.length - 1; i >= 0; i--) {
    const linea = lineas[i] ?? ''
    if (!linea.includes('"token_count"') || !linea.includes('"rate_limits"')) continue
    try {
      const limits = obj(obj(obj(JSON.parse(linea)).payload).rate_limits)
      const p = obj(limits.primary)
      const s = obj(limits.secondary)
      if (num(p.used_percent) === null && num(s.used_percent) === null) continue

      return {
        h5: num(p.used_percent),
        semana: num(s.used_percent),
        h5Reinicio: num(p.resets_at),
        semanaReinicio: num(s.resets_at),
        leida,
      }
    } catch {
      continue
    }
  }

  return null
}

export const masReciente = (a: Cuota | null, b: Cuota | null): Cuota | null =>
  !a ? b : !b ? a : a.leida >= b.leida ? a : b

export function miles(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace('.', ',')} M`
  if (n >= 1000) return `${Math.round(n / 1000)} k`

  return String(n)
}

export function duracion(segundos: number): string {
  const s = Math.max(0, Math.round(segundos))
  if (s < 60) return `${s} s`
  const min = Math.floor(s / 60)
  if (min < 60) return `${min} min ${s % 60} s`

  return `${Math.floor(min / 60)} h ${min % 60} min`
}

export const pct = (v: number | null): string => (v === null ? '?' : `${Math.round(v)} %`)

/** 60 % avisa, 80 % frena: los mismos umbrales que usa codex-delegar. */
export const nivel = (v: number | null): 'ok' | 'aviso' | 'freno' =>
  v === null || v < 60 ? 'ok' : v < 80 ? 'aviso' : 'freno'
