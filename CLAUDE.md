# Kit de delegación en Codex: instrucciones para Claude

Esta carpeta es un kit que instala, en el Claude Code de quien la abre:

- `~/.claude/bin/codex-delegar` y `~/.claude/bin/codex-cuota.py`: el envoltorio que
  delega tareas en Codex (cuota de ChatGPT) y lee el gasto y la cuota.
- `~/.claude/rules/codex-delegacion.md`: la regla que te dice cuándo y cómo delegar.
- El mod `vigia-codex`: una franja sobre el cuadro de texto con el encargo en curso y la
  cuota, avisos al empezar y al terminar, y el comando `/codex-gasto`.
- Codex CLI (`npm i -g @openai/codex@latest`) si no hay ninguno o está desfasado.

## Cuando el usuario diga «instala esto» (o «instálalo», «comprueba la instalación»)

1. Ejecuta `bash instalar.sh --comprobar` desde esta carpeta y enséñale, en pocas líneas,
   qué está y qué falta. No toca nada.
2. Si falta algo, ejecuta `bash instalar.sh`. Es idempotente: lo que ya está igual no se
   toca, y lo que existe distinto se respalda como `.bak-AAAAMMDD-HHMMSS` antes de
   sustituirlo. Díselo si el resumen menciona respaldos.
3. Lee el resumen final y dile al usuario lo que queda en su mano, con el comando exacto:
   - **Sesión de Codex**: `codex login` abre el navegador para entrar con su cuenta de
     ChatGPT. Eso lo hace él; tú no introduces credenciales. Cuando diga que ya está,
     vuelve a ejecutar `bash instalar.sh --comprobar`.
   - **Node.js** si no hay npm ni la app de ChatGPT: que lo instale (nodejs.org, Homebrew
     o nvm) y repites el paso 2.
   - **Ver el mod**: reiniciar la app de Claude o escribir `/reload-plugins`.
4. Ofrécele la prueba real, que gasta muy poca cuota (modelo `luna`, esfuerzo `low`,
   solo lectura): `bash instalar.sh --probar`. Lánzala solo si dice que sí.
5. Si un modelo no aparece en su plan (aviso de «Tu plan no lista»), explícale que
   tendrá que delegar con `-m <otro-modelo>` y enséñale cuáles tiene en
   `~/.codex/models_cache.json`.

Avisos que no se resuelven solos y se le consultan antes de tocar nada:
`service_tier = "priority"` en `~/.codex/config.toml` (gasta la cuota más deprisa) y un
`vigia-codex` ya instalado desde otro marketplace.

No hagas commit, no edites otros ficheros de `~/.claude` fuera de los que toca el
instalador y no ejecutes `codex login` por él.
