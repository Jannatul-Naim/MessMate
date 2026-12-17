#!/usr/bin/env bash
# Updates MessMate to the latest `main` and restarts it.
# Run by the GitHub deploy workflow over SSH, or by hand: ./deploy/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."

# Only one deploy at a time.
exec 9>"${TMPDIR:-/tmp}/messmate-deploy.lock"
flock -n 9 || { echo "Another deploy is already running." >&2; exit 1; }

# Back up the database first (skipped on the very first start).
if [ -n "$(docker compose ps --status running -q app 2>/dev/null)" ]; then
  ./deploy/backup.sh
fi

git fetch --quiet origin main
git checkout --quiet main
# --ff-only refuses to continue if files were edited on the server, instead of overwriting them.
if ! git merge --quiet --ff-only origin/main 2>/dev/null; then
  echo "Update stopped: this server's copy has changes that are not on GitHub." >&2
  echo "The site keeps running the current version. See 'git status' and 'git log origin/main..main'." >&2
  exit 1
fi

docker compose up -d --build --remove-orphans
docker image prune -f >/dev/null

for _ in $(seq 1 30); do
  if docker compose exec -T app node -e \
    "fetch('http://localhost:3001/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))" \
    2>/dev/null; then
    echo "MessMate is up and running: $(git log -1 --format='%h %s')"
    exit 0
  fi
  sleep 2
done
echo "MessMate did not start correctly. See: docker compose logs app" >&2
exit 1
