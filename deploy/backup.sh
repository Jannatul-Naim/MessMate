#!/usr/bin/env bash
# Makes a consistent copy of the MessMate database into ./backups and keeps the newest 14.
# Safe to run while the app is running. Schedule daily with cron, see docs/DEPLOY.md.
set -euo pipefail
cd "$(dirname "$0")/.."

name="messmate-$(date +%Y%m%d-%H%M%S).db"
mkdir -p backups
docker compose exec -T app node -e \
  "require('better-sqlite3')('/data/messmate.db').backup('/data/$name').then(() => console.log('ok'))" >/dev/null
docker compose cp "app:/data/$name" "backups/$name"
docker compose exec -T app rm -f "/data/$name"
# Names contain the timestamp, so sorting by name sorts by age.
find backups -maxdepth 1 -name 'messmate-*.db' | sort -r | tail -n +15 | xargs -r rm -f
echo "Backup saved: backups/$name"
