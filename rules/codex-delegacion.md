# Delegar en Codex para ahorrar tokens de Claude

El usuario tiene suscripción de ChatGPT con Codex. Cuando una tarea de código se pueda
encargar con un brief cerrado, se delega en Codex en vez de hacerla aquí: Codex gasta
la cuota de ChatGPT y Claude solo lee la respuesta final y el diff.

**Esa cuota no es gratis**: es la de toda la cuenta de ChatGPT, y la comparte con lo que
el usuario haga en la app de ChatGPT, en Codex o en otros agentes. Se delega cuando ahorra
de verdad, no por sistema, y con el modelo más barato que pueda hacer bien el encargo.

## Cómo

```bash
~/.claude/bin/codex-delegar -C "<repo>" -n <nombre-corto> [-m luna|terra|sol|astra] [-e low|medium|high] "<encargo>"
```

- **Modelo** (`-m`), de más barato a más caro. Por defecto `terra`, porque el modo rápido
  de Codex avisa de «increased usage» en `sol` y `astra` y no en `terra` ni `luna`:
  - `luna` (`gpt-6-luna`): lo más fácil (renombrados, lint, «dónde se usa X»).
  - `terra` (`gpt-6.1-terra`, por defecto): implementar algo especificado, tests, refactors.
  - `sol` (`gpt-6.2-sol`): solo si `terra` falló o se quedó corto, y se le dice al usuario.
  - `astra` (`gpt-6.2-astra`): solo si `sol` también falló, y preguntándole antes.
- **Esfuerzo** (`-e`): `low` para lo mecánico, `medium` por defecto, `high` para depurar.
- `-s read-only` para encargos que solo leen. Por defecto `workspace-write`: escribe
  dentro de `-C` y sin red. `--red` solo si hay que instalar dependencias.
- Lanzarlo con `run_in_background: true` si puede pasar de un par de minutos.
- La primera línea de la salida da modelo, segundos, tokens y la cuota de 5 h y semanal.
  El registro completo queda en `~/.claude/codex-runs/<fecha>-<nombre>/`.

**El encargo es autocontenido**: Codex no ve esta conversación. Ficheros y rutas
concretas, qué debe quedar hecho, cómo comprobarlo (qué tests correr) y qué no debe
tocar. Siempre se añade: «No hagas commit ni push. Al acabar, resume qué ficheros
cambiaste y el resultado de los tests».

**Al volver se verifica**: `git diff --stat` y el diff de lo relevante, y se corren
los tests. La respuesta de Codex es su informe, no una prueba. Al usuario se le dice qué
se delegó, con qué modelo y cuánto gastó.

## Cuota

- A partir del **60 %** (de 5 h o semanal) solo se delega lo que ahorra mucho, con `luna` o `terra` en `low`.
- Al **80 %** `codex-delegar` se niega (salida 3). Se hace la tarea aquí; `--forzar`
  solo si el usuario lo pide.
- El mod `vigia-codex` muestra sobre el cuadro de texto el encargo en curso y la cuota,
  avisa al empezar y al terminar, y `/codex-gasto` lista las últimas 24 h.

## Cuándo sí

- Implementar algo bien especificado: una función, un endpoint, un componente, tests
  para código existente, una migración de API repetida en muchos ficheros.
- Trabajo mecánico y voluminoso: renombrados, refactors repetitivos, arreglar lint o tipos.
- Exploración de lectura amplia con `-s read-only -m luna`.
- Segunda opinión: un encargo de revisión en `read-only`.

## Cuándo no

- Tareas pequeñas (unas pocas llamadas de herramienta): el brief cuesta más que hacerlas.
- Textos de redacción, decisiones editoriales o de diseño, y todo lo que dependa de
  contexto de esta conversación que no quepa en un brief.
- Migraciones de bases de datos en producción, secretos y credenciales, commits y push.
- Dos escritores a la vez sobre los mismos ficheros: mientras Codex escribe en un
  repo, Claude no edita esos ficheros.

## Avisos

- El envoltorio usa el binario de Codex más reciente entre el de `npm` y el de la app
  de ChatGPT. Si falla con `model_not_found`, el CLI está desfasado: `npm i -g @openai/codex@latest`.
  Si el modelo no existe en el plan del usuario, se usa otro de `~/.codex/models_cache.json`.
- `service_tier = "priority"` en `~/.codex/config.toml` gasta la cuota más deprisa; no
  se pone sin preguntar.
- No se pone `codex-delegar -n …` en el mismo comando Bash que un `git commit`: algunos
  hooks que prohíben `--no-verify` toman ese `-n` por el de git y bloquean el comando.
