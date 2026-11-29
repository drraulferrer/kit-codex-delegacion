# Kit de delegación en Codex para Claude

Con este kit, Claude Code encarga a Codex las tareas de código bien definidas
(implementar una función, escribir tests, refactors repetitivos). Codex las hace con
la cuota de tu suscripción de ChatGPT y Claude solo lee el resultado y el diff, de modo
que gastas menos límite de Claude. Un mod te enseña sobre el cuadro de texto cuándo
Claude está delegando, cuántos tokens lleva y cómo va tu cuota de ChatGPT (5 h y
semanal).

## Qué necesitas

- Un Mac con la app de escritorio de Claude (pestaña Code) o Claude Code en el terminal.
- Una suscripción de ChatGPT que incluya Codex.
- Node.js, solo si no tienes ya Codex (el kit lo instala con npm).

## Instalación

1. Descarga el kit: en esta página, **Code → Download ZIP**, y descomprímelo donde
   quieras (por ejemplo, en Documentos). Si usas git:
   `git clone https://github.com/drraulferrer/kit-codex-delegacion.git`
2. En la app de Claude, abre la pestaña **Code** y elige esta carpeta como carpeta de trabajo.
3. Escribe: **instala esto**

Claude comprueba qué tienes, instala lo que falta y te dice qué queda en tu mano.
Normalmente será solo una cosa: iniciar sesión en Codex con tu cuenta de ChatGPT, con
`codex login` en el terminal. Después, reinicia la app de Claude para ver la franja.

Si prefieres hacerlo tú, desde un terminal en esta carpeta:

```bash
./instalar.sh --comprobar
```

```bash
./instalar.sh
```

```bash
./instalar.sh --probar
```

El primero solo mira, el segundo instala y el tercero lanza un encargo mínimo a Codex
para confirmar que todo funciona (gasta muy poca cuota).

## Qué se instala

| Dónde | Qué |
|---|---|
| `~/.claude/bin/codex-delegar` | El envoltorio que lanza Codex, se niega a delegar si tu cuota pasa del 80 % y guarda cada encargo en `~/.claude/codex-runs/` |
| `~/.claude/bin/codex-cuota.py` | Lee el gasto y la cuota de los ficheros de sesión de Codex |
| `~/.claude/rules/codex-delegacion.md` | La regla que le dice a Claude cuándo delegar y con qué modelo |
| `~/.claude/kit-codex/` | El mod `vigia-codex`, instalado como plugin de usuario |

Si ya tenías alguno de esos ficheros y era distinto, queda una copia con el sufijo
`.bak-` y la fecha.

## Uso

No tienes que hacer nada: Claude decide cuándo compensa delegar. Si quieres pedirlo
expresamente, dile «delega esto en Codex». El comando `/codex-gasto` lista los encargos
de las últimas 24 h con su gasto.

La cuota de ChatGPT es la de toda tu cuenta: lo que gastes en la app de ChatGPT o en
Codex directamente cuenta igual. Por eso la regla usa por defecto `terra`, el modelo más
barato que resuelve bien tareas especificadas, y deja `sol` y `astra` para cuando `terra`
no baste.

## Desinstalar

```bash
claude plugin uninstall vigia-codex@kit-codex
```

```bash
rm ~/.claude/bin/codex-delegar ~/.claude/bin/codex-cuota.py ~/.claude/rules/codex-delegacion.md
```

## Licencia

MIT: puedes usarlo, modificarlo y redistribuirlo conservando el aviso de [LICENSE](LICENSE).
