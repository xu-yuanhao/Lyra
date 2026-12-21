#!/usr/bin/env bash
set -euo pipefail

if [[ "${1:-}" == "--wsl-supervised" ]]; then
  # A Windows process-tree kill does not reach Linux processes. Watch the parent's pipe.
  exec 3<&0
  setsid bash "$0" </dev/null &
  server=$!
  (read -r || kill -- "-$server" 2>/dev/null || kill "$server" 2>/dev/null) <&3 &
  watcher=$!
  trap 'kill "$watcher" 2>/dev/null || true' EXIT
  wait "$server"
  exit
fi

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
DATA="${LYRA_SEARXNG_HOME:-$HOME/.lyra/searxng}"
PORT="${LYRA_SEARXNG_PORT:-8888}"
SRC="${LYRA_SEARXNG_SRC:-}"
MISE="${HOME}/.local/bin/mise"
PID_FILE="$DATA/searxng.pid"
LOG_FILE="$DATA/searxng.log"
SECRET_FILE="$DATA/secret"
SETTINGS="${LYRA_SEARXNG_SETTINGS:-$SCRIPT_DIR/settings.yml}"

mkdir -p "$DATA/cache"
HEALTH_URL="http://127.0.0.1:${PORT}/healthz"
# Reuse an existing service without touching its checkout or running an upstream query.
if [[ "$(curl -fsS --max-time 2 "$HEALTH_URL" 2>/dev/null)" == OK ]]; then
  echo "SearXNG already running on 127.0.0.1:$PORT"
  exit 0
fi
if command -v flock >/dev/null 2>&1; then
  exec 9>"$DATA/startup.lock"
  if ! flock -n 9; then
    echo "SearXNG startup is already in progress for $DATA" >&2
    exit 75
  fi
fi
# SearXNG engine tokens live in SQLite under tempfile.gettempdir().
# Keep that off /tmp: a full tmpfs makes Google CSE crash and the whole
# general category return empty.
export TMPDIR="$DATA/cache"
export TMP="$DATA/cache"
export TEMP="$DATA/cache"

if [[ ! -f "$SETTINGS" ]]; then
  echo "SearXNG settings missing: $SETTINGS" >&2
  exit 1
fi

if [[ -z "$SRC" ]]; then
  if [[ -n "${LYRA_SEARXNG_REPO:-}" && -d "$LYRA_SEARXNG_REPO/參考/searxng/searx" ]]; then
    SRC="$LYRA_SEARXNG_REPO/參考/searxng"
  elif [[ -d "$SCRIPT_DIR/../../參考/searxng/searx" ]]; then
    SRC="$(cd "$SCRIPT_DIR/../.." && pwd)/參考/searxng"
  else
    SRC="$DATA/src"
    if [[ ! -d "$SRC/searx" ]]; then
      staged="$(mktemp -d "$DATA/.src-clone.XXXXXX")"
      if ! git clone --depth 1 https://github.com/searxng/searxng.git "$staged"; then
        rmdir "$staged" 2>/dev/null || true
        exit 1
      fi
      if [[ -e "$SRC" ]]; then
        backup="$(mktemp -d "$DATA/src-incomplete.XXXXXX")"
        mv "$SRC" "$backup/src"
      fi
      mv "$staged" "$SRC"
    fi
  fi
fi

if [[ -x "$MISE" ]]; then
  PY="$("$MISE" exec python@3.12 -- python -c 'import sys; print(sys.executable)')"
else
  PY="${LYRA_SEARXNG_PYTHON:-python3}"
fi

if [[ -x "$DATA/.venv/bin/python" ]]; then
  VENV_PY="$DATA/.venv/bin/python"
elif [[ -x "$DATA/.venv/Scripts/python.exe" ]]; then
  VENV_PY="$DATA/.venv/Scripts/python.exe"
else
  "$PY" -m venv --without-pip "$DATA/.venv"
  if [[ -x "$DATA/.venv/bin/python" ]]; then
    VENV_PY="$DATA/.venv/bin/python"
  else
    VENV_PY="$DATA/.venv/Scripts/python.exe"
  fi
fi

if ! "$VENV_PY" -m pip --version >/dev/null 2>&1; then
  # Ubuntu can create an isolated venv without shipping the ensurepip module.
  if ! "$VENV_PY" -m ensurepip --upgrade; then
    bootstrap="$(mktemp "$DATA/cache/get-pip.XXXXXX")"
    trap 'rm -f "$bootstrap"' EXIT
    curl -fsSL --max-time 60 https://bootstrap.pypa.io/get-pip.py -o "$bootstrap"
    "$VENV_PY" "$bootstrap"
    rm -f "$bootstrap"
    trap - EXIT
  fi
fi

if ! "$VENV_PY" -c "import flask, msgspec, lxml, yaml" 2>/dev/null; then
  "$VENV_PY" -m pip install -q -r "$SRC/requirements.txt"
fi

if [[ ! -f "$SECRET_FILE" ]]; then
  "$VENV_PY" -c 'import secrets; print(secrets.token_hex(32))' >"$SECRET_FILE"
fi
if command -v flock >/dev/null 2>&1; then
  exec 9>&-
fi

export SEARXNG_SETTINGS_PATH="$SETTINGS"
export SEARXNG_SECRET
SEARXNG_SECRET="$(cat "$SECRET_FILE")"
export SEARXNG_PORT="$PORT"
export PYTHONPATH="$SRC${PYTHONPATH:+:$PYTHONPATH}"

# Desktop owns this process: exec so the Electron child pid is Python.
if [[ "${LYRA_SEARXNG_FOREGROUND:-}" == "1" ]]; then
  echo $$ >"$PID_FILE"
  exec "$VENV_PY" -m searx.webapp
fi

if command -v setsid >/dev/null 2>&1; then
  setsid "$VENV_PY" -m searx.webapp >>"$LOG_FILE" 2>&1 </dev/null &
else
  "$VENV_PY" -m searx.webapp >>"$LOG_FILE" 2>&1 </dev/null &
fi
echo $! >"$PID_FILE"

for _ in $(seq 1 90); do
  if [[ "$(curl -fsS --max-time 2 "$HEALTH_URL" 2>/dev/null)" == OK ]]; then
    echo "SearXNG ready at http://127.0.0.1:${PORT}/search"
    exit 0
  fi
  sleep 1
done

echo "SearXNG did not become ready. See $LOG_FILE" >&2
exit 1
