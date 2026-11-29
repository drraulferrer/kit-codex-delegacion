#!/usr/bin/env bash
# instalar.sh — kit de delegación en Codex para Claude Code (app de escritorio o CLI)
#
#   ./instalar.sh --comprobar   mira qué hay instalado y qué falta; no toca nada
#   ./instalar.sh               instala lo que falta y vuelve a comprobar
#   ./instalar.sh --probar      comprueba y lanza un encargo mínimo a Codex (gasta muy poca cuota)
#
# Instala: Codex CLI (npm) si no hay ninguno, ~/.claude/bin/codex-delegar,
# ~/.claude/bin/codex-cuota.py, la regla ~/.claude/rules/codex-delegacion.md y el mod
# vigia-codex (marketplace local en ~/.claude/kit-codex). Lo que ya existe y es distinto
# se respalda como <fichero>.bak-AAAAMMDD-HHMMSS antes de sustituirlo.
# Lo único que no puede hacer por ti: iniciar sesión en Codex (`codex login`).
set -uo pipefail

KIT="$(cd "$(dirname "$0")" && pwd)"
CL="$HOME/.claude"
MKT_NAME="kit-codex"
MKT_DIR="$CL/kit-codex"
PLUGIN="vigia-codex@$MKT_NAME"
BUNDLED="/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex"
MODELOS="gpt-6-luna gpt-6.1-terra gpt-6.2-sol gpt-6.2-astra"
SELLO="$(date +%Y%m%d-%H%M%S)"

modo="instalar"
case "${1:-}" in
  --comprobar|-c) modo="comprobar" ;;
  --probar) modo="probar" ;;
  ""|--instalar) ;;
  -h|--help) sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
  *) echo "Opción desconocida: $1 (usa --comprobar, --probar o nada)" >&2; exit 2 ;;
esac

FALTA=""; AVISOS=""; nfalta=0
ok()  { printf '  ✅ %s\n' "$1"; }
mal() { printf '  ❌ %s\n' "$1"; FALTA="$FALTA"$'\n'"  - $1"; nfalta=$((nfalta + 1)); }
av()  { printf '  ⚠️  %s\n' "$1"; AVISOS="$AVISOS"$'\n'"  - $1"; }
paso() { printf '\n%s\n' "$1"; }

# --- localizar binarios -------------------------------------------------------

version_de() { "$1" --version 2>/dev/null | grep -Eo '[0-9]+\.[0-9]+\.[0-9]+' | head -1; }

buscar_codex() {
  codex_bin=""; codex_ver=""
  local cand v
  for cand in "$(command -v codex 2>/dev/null || true)" /opt/homebrew/bin/codex /usr/local/bin/codex \
              "$HOME/.npm-global/bin/codex" "$BUNDLED"; do
    [[ -n "$cand" && -x "$cand" ]] || continue
    v="$(version_de "$cand")"
    [[ -n "$v" ]] || continue
    if [[ -z "$codex_ver" || ( "$(printf '%s\n%s\n' "$codex_ver" "$v" | sort -V | tail -1)" == "$v" && "$v" != "$codex_ver" ) ]]; then
      codex_ver="$v"; codex_bin="$cand"
    fi
  done
}

buscar_claude() {
  claude_bin="$(command -v claude 2>/dev/null || true)"
  [[ -n "$claude_bin" ]] && return
  # La app de escritorio trae su propio Claude Code; se toma la versión más alta.
  local f
  claude_bin="$(for f in "$HOME/Library/Application Support/Claude/claude-code/"*/*/claude.app/Contents/MacOS/claude; do
                  [[ -x "$f" ]] && printf '%s\n' "$f"; done | sort -V | tail -1)"
}

# Estado del mod según los ficheros de Claude Code: "<clave instalada>|<habilitado>".
estado_mod() {
  python3 - "$CL" <<'PY' 2>/dev/null || echo "|"
import json, sys
from pathlib import Path
cl = Path(sys.argv[1])
try:
    d = json.loads((cl / "plugins" / "installed_plugins.json").read_text())
except Exception:
    d = {}
plugins = d.get("plugins", d) if isinstance(d, dict) else {}
claves = [k for k in plugins if isinstance(k, str) and k.startswith("vigia-codex@")]
clave = "vigia-codex@kit-codex" if "vigia-codex@kit-codex" in claves else (claves[0] if claves else "")
try:
    s = json.loads((cl / "settings.json").read_text())
except Exception:
    s = {}
hab = (s.get("enabledPlugins") or {}).get(clave) if clave else None
print(f"{clave}|{'si' if hab else 'no'}")
PY
}

# --- comprobación -------------------------------------------------------------

comprobar() {
  FALTA=""; AVISOS=""; nfalta=0

  paso "Sistema"
  [[ "$(uname)" == "Darwin" ]] && ok "macOS" || av "No es macOS: el kit está probado solo en Mac"
  if python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)' 2>/dev/null; then
    ok "python3 $(python3 -c 'import platform; print(platform.python_version())')"
  else
    mal "python3 ≥ 3.8 (en Mac: xcode-select --install)"
  fi
  [[ -d "$CL" ]] && ok "Claude Code configurado en ~/.claude" || mal "No existe ~/.claude: abre Claude Code una vez antes de instalar"
  buscar_claude
  if [[ -n "$claude_bin" ]]; then ok "Claude Code: $(version_de "$claude_bin" || echo '?')"
  else av "No encuentro el ejecutable de Claude Code; el mod se activará editando settings.json"; fi

  paso "Codex"
  buscar_codex
  if [[ -n "$codex_bin" ]]; then
    ok "Codex CLI $codex_ver ($codex_bin)"
  elif command -v npm >/dev/null 2>&1; then
    mal "Codex CLI no instalado (el instalador lo pone con npm)"
  else
    mal "Codex CLI no instalado y no hay npm: instala Node.js (nodejs.org) o la app de ChatGPT"
  fi
  if [[ -n "$codex_bin" ]]; then
    if "$codex_bin" login status 2>&1 | grep -qi "logged in"; then
      ok "Sesión de Codex: $("$codex_bin" login status 2>&1 | head -1)"
    else
      mal "Codex sin sesión: ejecuta  codex login  y entra con tu cuenta de ChatGPT"
    fi
  fi
  local cache="$HOME/.codex/models_cache.json"
  if [[ -f "$cache" ]]; then
    local faltan
    faltan="$(python3 - "$cache" $MODELOS <<'PY' 2>/dev/null
import json, sys
d = json.load(open(sys.argv[1]))
slugs = {m.get("slug") for m in d.get("models", [])}
print(" ".join(m for m in sys.argv[2:] if m not in slugs))
PY
)"
    if [[ -z "$faltan" ]]; then ok "Modelos disponibles en tu plan: $MODELOS"
    else av "Tu plan no lista: $faltan (usa -m con otro modelo de ~/.codex/models_cache.json)"; fi
  else
    av "Sin lista de modelos todavía (aparece tras el primer uso de Codex)"
  fi
  if grep -Eq '^[[:space:]]*service_tier[[:space:]]*=[[:space:]]*"priority"' "$HOME/.codex/config.toml" 2>/dev/null; then
    av "~/.codex/config.toml tiene service_tier = \"priority\": gasta la cuota más deprisa"
  fi

  paso "Delegación"
  comprobar_fichero "$KIT/bin/codex-delegar" "$CL/bin/codex-delegar" ejecutable
  comprobar_fichero "$KIT/bin/codex-cuota.py" "$CL/bin/codex-cuota.py" ejecutable
  comprobar_fichero "$KIT/rules/codex-delegacion.md" "$CL/rules/codex-delegacion.md"

  paso "Mod vigia-codex"
  local est clave hab
  est="$(estado_mod)"; clave="${est%%|*}"; hab="${est##*|}"
  if [[ -z "$clave" ]] && grep -q "\"$PLUGIN\"" "$CL/settings.json" 2>/dev/null; then
    mal "Mod declarado pero sin instalar: en Claude escribe  /plugin install $PLUGIN"
  elif [[ -z "$clave" ]]; then
    mal "Mod vigia-codex no instalado"
  elif [[ "$hab" != "si" ]]; then
    mal "Mod $clave instalado pero desactivado"
  else
    ok "Mod $clave instalado y activo"
  fi
}

comprobar_fichero() {
  local origen="$1" destino="$2" ejec="${3:-}" nombre="${2/#$HOME/~}"
  if [[ ! -f "$destino" ]]; then
    mal "Falta $nombre"
  elif ! cmp -s "$origen" "$destino"; then
    av "$nombre existe pero es distinto al del kit (se respaldará y sustituirá al instalar)"
  elif [[ -n "$ejec" && ! -x "$destino" ]]; then
    mal "$nombre no es ejecutable"
  else
    ok "$nombre"
  fi
}

# --- instalación --------------------------------------------------------------

poner_fichero() {
  local origen="$1" destino="$2" modo_f="$3"
  mkdir -p "$(dirname "$destino")"
  if [[ -f "$destino" ]] && ! cmp -s "$origen" "$destino"; then
    cp -p "$destino" "$destino.bak-$SELLO"
    echo "  respaldo: ${destino/#$HOME/~}.bak-$SELLO"
  fi
  cp "$origen" "$destino" && chmod "$modo_f" "$destino" && echo "  puesto: ${destino/#$HOME/~}"
}

instalar_codex() {
  buscar_codex
  command -v npm >/dev/null 2>&1 || {
    [[ -n "$codex_bin" ]] || echo "  ✋ Sin npm no puedo instalar Codex: instala Node.js (nodejs.org) o la app de ChatGPT."
    return
  }
  local ultima
  ultima="$(npm view @openai/codex version 2>/dev/null | tail -1)"
  if [[ -n "$codex_bin" && ( -z "$ultima" || "$(printf '%s\n%s\n' "$codex_ver" "$ultima" | sort -V | tail -1)" == "$codex_ver" ) ]]; then
    echo "  Codex $codex_ver ya está al día"
    return
  fi
  echo "  npm i -g @openai/codex@latest  (${codex_ver:-sin instalar} → ${ultima:-última})"
  if ! npm i -g @openai/codex@latest >/tmp/kit-codex-npm.log 2>&1; then
    echo "  ✋ npm falló (detalle en /tmp/kit-codex-npm.log). Si es un error de permisos (EACCES),"
    echo "     instala Node con nvm o Homebrew en vez de con el instalador de nodejs.org."
  fi
}

instalar_mod() {
  local est clave
  est="$(estado_mod)"; clave="${est%%|*}"
  mkdir -p "$MKT_DIR"
  rsync -a --delete "$KIT/marketplace/" "$MKT_DIR/"
  echo "  marketplace local copiado en ${MKT_DIR/#$HOME/~}"

  if [[ -n "$clave" && "$clave" != "$PLUGIN" ]]; then
    echo "  vigia-codex ya está instalado desde otro marketplace ($clave); no lo duplico"
    return
  fi
  buscar_claude
  if [[ -n "$claude_bin" ]]; then
    if "$claude_bin" plugin marketplace list 2>/dev/null | grep -q "$MKT_NAME"; then
      "$claude_bin" plugin marketplace update "$MKT_NAME" >/dev/null 2>&1 || true
    else
      "$claude_bin" plugin marketplace add "$MKT_DIR" >/dev/null 2>&1 \
        || echo "  ✋ claude plugin marketplace add falló"
    fi
    if [[ "$clave" == "$PLUGIN" ]]; then
      "$claude_bin" plugin update "$PLUGIN" >/dev/null 2>&1 || true
      "$claude_bin" plugin enable "$PLUGIN" >/dev/null 2>&1 || true
    else
      "$claude_bin" plugin install "$PLUGIN" -s user >/dev/null 2>&1 \
        || echo "  ✋ claude plugin install falló"
    fi
  fi
  # Si no hay ejecutable o la CLI falló, se declara en settings.json y la app lo instala al arrancar.
  est="$(estado_mod)"
  if [[ -z "${est%%|*}" || "${est##*|}" != "si" ]]; then
    python3 - "$CL/settings.json" "$MKT_NAME" "$MKT_DIR" "$PLUGIN" "$SELLO" <<'PY'
import json, shutil, sys
from pathlib import Path
p, mkt, ruta, plugin, sello = Path(sys.argv[1]), *sys.argv[2:]
s = {}
if p.exists():
    shutil.copy2(p, f"{p}.bak-{sello}")
    s = json.loads(p.read_text() or "{}")
s.setdefault("extraKnownMarketplaces", {})[mkt] = {"source": {"source": "directory", "path": ruta}}
s.setdefault("enabledPlugins", {})[plugin] = True
p.write_text(json.dumps(s, ensure_ascii=False, indent=2) + "\n")
print("  declarado en ~/.claude/settings.json; falta instalarlo desde Claude con /plugin")
PY
  fi
}

instalar() {
  paso "Instalando"
  instalar_codex
  poner_fichero "$KIT/bin/codex-delegar" "$CL/bin/codex-delegar" 755
  poner_fichero "$KIT/bin/codex-cuota.py" "$CL/bin/codex-cuota.py" 755
  poner_fichero "$KIT/rules/codex-delegacion.md" "$CL/rules/codex-delegacion.md" 644
  mkdir -p "$CL/codex-runs"
  instalar_mod
}

probar() {
  paso "Prueba real (luna, low, solo lectura)"
  local tmp; tmp="$(mktemp -d)"
  if "$CL/bin/codex-delegar" -C "$tmp" -s read-only -m luna -e low -n prueba-kit \
       "Responde únicamente con la palabra OK." 2>&1 | sed 's/^/  /'; then
    ok "codex-delegar funciona"
  else
    mal "La prueba de codex-delegar falló (mira el registro en ~/.claude/codex-runs/)"
  fi
  rmdir "$tmp" 2>/dev/null || true
}

# --- principal ----------------------------------------------------------------

echo "Kit de delegación en Codex — $modo"
[[ "$modo" == "instalar" ]] && instalar
comprobar
[[ "$modo" == "probar" && $nfalta -eq 0 ]] && probar

printf '\n== Resumen\n'
if [[ $nfalta -eq 0 ]]; then
  echo "Todo instalado."
else
  echo "Falta ($nfalta):$FALTA"
fi
[[ -n "$AVISOS" ]] && echo "Avisos:$AVISOS"
if [[ "$modo" == "instalar" ]]; then
  echo
  echo "Para ver la franja del mod: reinicia la app de Claude (o escribe /reload-plugins en una sesión)."
  echo "Después, /codex-gasto lista los encargos de las últimas 24 h."
fi
[[ $nfalta -eq 0 ]]
