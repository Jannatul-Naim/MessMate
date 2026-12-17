#!/usr/bin/env bash
# One-time setup, run ON THE SERVER, so GitHub can publish MessMate here automatically.
# Creates a dedicated SSH key that can do exactly one thing: run deploy/update.sh.
# It prints the four values to paste into GitHub (see docs/DEPLOY.md, "Automatic publishing").
set -euo pipefail
cd "$(dirname "$0")/.."
app_dir="$(pwd)"

[ -f .env ] || { echo "Create .env first (docs/DEPLOY.md, step 6)." >&2; exit 1; }
domain="$(sed -n 's/^DOMAIN=//p' .env | tr -d "\"' ")"
[ -n "$domain" ] || { echo "Set DOMAIN in .env first." >&2; exit 1; }
host_key="${HOST_KEY_FILE:-/etc/ssh/ssh_host_ed25519_key.pub}"
[ -r "$host_key" ] || { echo "Cannot read this server's SSH host key ($host_key)." >&2; exit 1; }
docker info >/dev/null 2>&1 || {
  echo "This user cannot run Docker. Run: sudo usermod -aG docker \$USER, log out and in, then retry." >&2
  exit 1
}

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
ssh-keygen -q -t ed25519 -N '' -C messmate-deploy -f "$tmp/key"

mkdir -p ~/.ssh && chmod 700 ~/.ssh
touch ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys
# Replace any earlier MessMate deploy key, keep every other key.
grep -v ' messmate-deploy$' ~/.ssh/authorized_keys > "$tmp/authorized_keys" || true
# "restrict" turns off shells, port forwarding etc.; "command" forces the update script.
echo "command=\"$app_dir/deploy/update.sh\",restrict $(cat "$tmp/key.pub")" >> "$tmp/authorized_keys"
cat "$tmp/authorized_keys" > ~/.ssh/authorized_keys

cat <<INFO

Done. In GitHub open: Settings -> Secrets and variables -> Actions.

On the "Variables" tab, add:
  DEPLOY_HOST          $domain
  DEPLOY_USER          $(id -un)

On the "Secrets" tab, add:
  DEPLOY_KNOWN_HOSTS   $domain $(cut -d' ' -f1,2 "$host_key")
  DEPLOY_SSH_KEY       (everything between the lines below, including the BEGIN and END lines)
-----------------------------------------------------------------------------
$(cat "$tmp/key")
-----------------------------------------------------------------------------
The private key above is not saved on this server. Keep it only in GitHub.
INFO
