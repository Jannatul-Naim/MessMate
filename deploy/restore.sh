#!/usr/bin/env bash
# Restores the MessMate database from a backup file. The app is stopped briefly.
# Usage: deploy/restore.sh backups/messmate-YYYYMMDD-HHMMSS.db
set -euo pipefail
cd "$(dirname "$0")/.."

file="${1:?Usage: deploy/restore.sh backups/<file>.db}"
[ -f "$file" ] || { echo "No such file: $file" >&2; exit 1; }
read -r -p "Replace the current database with $file? Data added since that backup will be lost. [y/N] " ok
[ "$ok" = "y" ] || [ "$ok" = "Y" ] || { echo "Cancelled."; exit 1; }

./deploy/backup.sh # safety copy of the current data first
docker compose stop app
docker compose cp "$file" app:/data/messmate.db
# Drop stale write-ahead-log files and give the file back to the app's user.
docker compose run --rm --no-deps --user root --entrypoint sh app -c \
  'rm -f /data/messmate.db-wal /data/messmate.db-shm && chown node:node /data/messmate.db'
docker compose start app
echo "Restored from $file"
