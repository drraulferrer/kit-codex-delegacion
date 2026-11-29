import { expect, test } from 'claude-code/testing'

import { cuotaDeSesion, leerEncargo, nivel } from '../hooks/lectura'

const AHORA_MS = 1_795_953_800_000
const RAIZ = '/h/.claude/codex-runs'
const ESTADO = {
  estado: 'en-curso',
  nombre: 'arreglar-tests',
  modelo: 'gpt-6.2-sol',
  esfuerzo: 'medium',
  inicio: AHORA_MS / 1000 - 45,
  cuota: { h5: 12, semana: 65, h5_reinicio: null, semana_reinicio: null },
}

test('lee un estado.json y la cuota de una sesión de Codex', () => {
  const e = leerEncargo('r1', JSON.stringify({ ...ESTADO, estado: 'ok', tokens: { total: 40405, cache: 33024 } }))
  expect(e?.tokens).toBe(40405)
  expect(e?.estado).toBe('ok')
  expect(leerEncargo('r2', '{"estado":"raro","inicio":1}')).toBeUndefined()

  const linea = JSON.stringify({
    payload: { type: 'token_count', rate_limits: { primary: { used_percent: 3 }, secondary: { used_percent: 11 } } },
  })
  const q = cuotaDeSesion(`basura\n${linea}\n`, 5)
  expect(q?.h5).toBe(3)
  expect(q?.semana).toBe(11)
  expect(nivel(65)).toBe('aviso')
  expect(nivel(80)).toBe('freno')
})

test('/codex-gasto y la franja muestran el encargo en curso y la cuota', async ($, on) => {
  on('command.register', () => ({ value: { command: 'codex-gasto' } }))
  on('env.get', () => ({ value: '/h' }))
  on('ui.toast', () => ({ value: undefined }))
  on('clock.now', () => ({ value: AHORA_MS }))
  on('clock.every', () => ({ value: undefined }))
  on('fs.list', (_, e) => ({
    value: e.path === RAIZ ? [{ name: 'r1', kind: 'dir', size: 0, mtimeMs: 0, isLink: false }] : [],
  }))
  on('fs.read', () => ({ value: JSON.stringify(ESTADO) }))

  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const run = await $.command.run({ command: 'codex-gasto', args: '' })
  expect(run.text).toContain('«arreglar-tests»')
  expect(run.text).toContain('semana 65 %')

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({
      plugin: 'vigia-codex',
      surface,
      component: 'AbovePrompt',
      props: { hasSurvey: false, isCollapsed: false, isLoading: false, bodyColumns: 100 },
    })
    expect(await ui.find({ type: 'Text', text: /arreglar-tests/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /semana 65 %/ })).toBeDefined()
    await ui.unmount()
  }
})
