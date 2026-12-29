#!/usr/bin/env bash
# Single-host, single-worker course demo. No existing database is reset.
set -euo pipefail
cd "$(dirname "$0")"
export NEXT_TELEMETRY_DISABLED=1
if [[ "${SMART_HOME_DEMO:-0}" == 1 ]]; then export SMART_HOME_DB_PATH="${SMART_HOME_DB_PATH:-$PWD/backend/data/estate-demo.sqlite3}"; fi
export SMART_HOME_DB_PATH="${SMART_HOME_DB_PATH:-$PWD/backend/data/haven.sqlite3}"
if [[ "$SMART_HOME_DB_PATH" != /* ]]; then if [[ "${SMART_HOME_DEMO:-0}" == 1 ]]; then export SMART_HOME_DB_PATH="${SMART_HOME_DB_PATH:-$PWD/backend/data/estate-demo.sqlite3}"; fi
export SMART_HOME_DB_PATH="$PWD/$SMART_HOME_DB_PATH"; fi
if [[ ! -x backend/.venv/bin/python ]]; then uv venv --python 3.12 backend/.venv; fi
if [[ "${HAVEN_REUSE_BUILD:-0}" != 1 ]] || ! backend/.venv/bin/python -c 'import fastapi, uvicorn, websockets' 2>/dev/null; then
  uv pip install --python backend/.venv/bin/python -r backend/pyproject.toml --extra dev
fi
if [[ "${HAVEN_REUSE_BUILD:-0}" != 1 || ! -f frontend/pascal/.next/BUILD_ID ]]; then
  (cd frontend/pascal && npm ci --legacy-peer-deps && npm run build -- --webpack)
fi
if [[ "${SMART_HOME_DEMO:-0}" != 1 ]]; then
if [[ -z "${SMART_HOME_PASSWORD:-}" ]]; then
  if [[ ! -t 0 ]]; then echo 'Set SMART_HOME_PASSWORD when starting non-interactively.' >&2; exit 1; fi
  read -rs -p "Set a household password for this session: " SMART_HOME_PASSWORD
  echo
fi
: "${SMART_HOME_PASSWORD:?Enter a non-empty password}"
export SMART_HOME_PASSWORD
fi
(cd backend && exec .venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8160 --workers 1) &
server=$!
# shellcheck disable=SC2329 # Called by the EXIT trap.
cleanup() {
  kill "$server" 2>/dev/null || true
  if [[ -n "${web:-}" ]]; then kill "$web" 2>/dev/null || true; fi
  wait || true
}
trap cleanup EXIT
trap 'exit 130' INT TERM
unset SMART_HOME_PASSWORD
(cd frontend/pascal && exec node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3160) &
web=$!
echo 'Open http://127.0.0.1:3160/dashboard for the furnished sample or / for the saved or blank editor.'
while kill -0 "$server" 2>/dev/null && kill -0 "$web" 2>/dev/null; do sleep 1; done
exit 1
