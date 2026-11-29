#!/usr/bin/env python3
"""Lee el consumo y la cuota de Codex de los ficheros de sesión (~/.codex/sessions).

  codex-cuota.py ultima              → JSON con la última cuota conocida (5 h y semanal)
  codex-cuota.py cerrar <run> <st>   → completa <run>/estado.json al acabar un encargo

La cuota es de la cuenta de ChatGPT entera: incluye lo que se gaste desde la app o desde otros agentes.
"""
from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

SESSIONS = Path(os.environ.get("CODEX_HOME", Path.home() / ".codex")) / "sessions"
TAIL_BYTES = 512 * 1024


def tail_lines(path: Path) -> list[str]:
    size = path.stat().st_size
    with path.open("rb") as fh:
        fh.seek(max(0, size - TAIL_BYTES))
        return fh.read().decode("utf-8", "replace").splitlines()


def last_token_count(path: Path) -> dict | None:
    for line in reversed(tail_lines(path)):
        if '"token_count"' not in line:
            continue
        try:
            payload = json.loads(line).get("payload", {})
        except json.JSONDecodeError:
            continue
        if payload.get("type") == "token_count":
            return payload
    return None


def quota_of(payload: dict | None) -> dict | None:
    limits = (payload or {}).get("rate_limits") or {}
    primary, secondary = limits.get("primary") or {}, limits.get("secondary") or {}
    if not primary and not secondary:
        return None
    return {
        "h5": primary.get("used_percent"),
        "h5_reinicio": primary.get("resets_at"),
        "semana": secondary.get("used_percent"),
        "semana_reinicio": secondary.get("resets_at"),
        "plan": limits.get("plan_type"),
        "tope": limits.get("rate_limit_reached_type"),
    }


def newest_sessions(limit: int = 5) -> list[Path]:
    days = sorted((p for p in SESSIONS.glob("*/*/*") if p.is_dir()), reverse=True)[:3]
    files = [f for d in days for f in d.glob("rollout-*.jsonl")]
    return sorted(files, key=lambda f: f.stat().st_mtime, reverse=True)[:limit]


def latest_quota() -> dict | None:
    for path in newest_sessions():
        quota = quota_of(last_token_count(path))
        if quota:
            quota["leida"] = int(path.stat().st_mtime)
            return quota
    return None


def thread_id(log: Path) -> str | None:
    if not log.exists():
        return None
    for line in log.read_text(errors="replace").splitlines():
        if '"thread.started"' in line:
            try:
                return json.loads(line).get("thread_id")
            except json.JSONDecodeError:
                return None
    return None


def close_run(run: Path, status: int) -> dict:
    state_file = run / "estado.json"
    state = json.loads(state_file.read_text()) if state_file.exists() else {}
    tid = thread_id(run / "log.jsonl")
    session = next(iter(SESSIONS.glob(f"*/*/*/rollout-*{tid}.jsonl")), None) if tid else None
    payload = last_token_count(session) if session else None
    usage = ((payload or {}).get("info") or {}).get("total_token_usage") or {}
    state.update({
        "estado": "ok" if status == 0 else "error",
        "salida": status,
        "fin": int(time.time()),
        "hilo": tid,
        "tokens": {
            "entrada": usage.get("input_tokens", 0),
            "cache": usage.get("cached_input_tokens", 0),
            "salida": usage.get("output_tokens", 0),
            "razonamiento": usage.get("reasoning_output_tokens", 0),
            "total": usage.get("total_tokens", 0),
        },
        "cuota": quota_of(payload) or latest_quota(),
    })
    state["segundos"] = state["fin"] - state.get("inicio", state["fin"])
    state_file.write_text(json.dumps(state, ensure_ascii=False, indent=1))
    return state


def main() -> int:
    if len(sys.argv) >= 2 and sys.argv[1] == "ultima":
        print(json.dumps(latest_quota()))
        return 0
    if len(sys.argv) == 4 and sys.argv[1] == "cerrar":
        print(json.dumps(close_run(Path(sys.argv[2]), int(sys.argv[3])), ensure_ascii=False))
        return 0
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
