#!/usr/bin/env bash
# Start the classroom release with a separate browser origin, cookie and database.
set -euo pipefail
cd "$(dirname "$0")"
export HAVEN_WEB_PORT=3178
export HAVEN_API_PORT=8178
export SMART_HOME_COOKIE=haven_nightfall
export SMART_HOME_DEMO=1
export SMART_HOME_DB_PATH="$PWD/backend/data/nightfall-demo.sqlite3"
exec ./start.sh
