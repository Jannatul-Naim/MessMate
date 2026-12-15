# Deploying MessMate on your own server

This guide puts MessMate online at your own address, for example `https://messmate.example.com`, with
automatic HTTPS. It takes about 30 minutes the first time. You will copy and paste commands; no
programming is needed.

**What runs on the server:** two Docker containers, started with one command:

- `app`: MessMate itself (website + API + SQLite database file)
- `caddy`: web server that gets and renews the free HTTPS certificate (Let's Encrypt)

## 1. What you need

| Thing        | Notes                                                                                                                                                                                                          |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A server     | A small Linux VPS is easiest: 1 CPU, 1 GB RAM, Ubuntu 24.04. About $4–6/month (Hetzner, DigitalOcean, Vultr, Linode…). A home computer also works, see [Home server](#running-on-a-computer-at-home).          |
| A domain     | A name that points to the server. Your own (`messmate.example.com`) or a free one from [DuckDNS](https://www.duckdns.org) (`yourname.duckdns.org`). Google sign-in needs one; a bare IP address will not work. |
| Google login | A free Google OAuth Client ID (step 3).                                                                                                                                                                        |

## 2. Point your domain at the server

Find your server's public IPv4 address in your hosting dashboard (e.g. `203.0.113.10`).

- **Own domain:** in your domain registrar's DNS settings, add an **A record**: name `messmate` (or `@`
  for the bare domain), value = the server IP.
- **DuckDNS:** sign in at duckdns.org, create a subdomain, type the server IP into **current ip**, and
  click **update ip**.

DNS can take a few minutes to update. Check it from any computer: `ping messmate.example.com` should show
your server's IP.

## 3. Create the Google Client ID

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create a project (e.g. "MessMate").
2. Go to **APIs & Services → OAuth consent screen** (also called **Google Auth Platform**) and set it up:
   app name `MessMate`, your email as support email, audience **External**. Then **Publish** the app so
   anyone with a Google account can sign in. The basic profile/email scopes need no Google review.
3. Go to **Clients** (or **Credentials → Create credentials → OAuth client ID**):
   - Application type: **Web application**
   - **Authorized JavaScript origins**: `https://messmate.example.com` (your exact domain, with `https://`,
     no trailing slash). Add `http://localhost:5173` too if you also develop locally.
   - Redirect URIs: leave empty.
4. Copy the **Client ID**. It ends with `.apps.googleusercontent.com`. MessMate does not use the client
   secret.

## 4. Prepare the server

Log in to the server (`ssh root@203.0.113.10`, or the user your host gave you) and run:

```bash
# Install Docker (official script)
curl -fsSL https://get.docker.com | sh

# Firewall: allow SSH, HTTP and HTTPS only
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw --force enable
```

Some hosts (e.g. Hetzner, AWS, Oracle) also have a firewall in their web dashboard. Open ports 80 and
443 there too.

## 5. Install MessMate

```bash
git clone https://github.com/Jannatul-Naim/MessMate.git
cd MessMate
cp deploy/env.example .env
nano .env            # set DOMAIN and GOOGLE_CLIENT_ID, then Ctrl+O, Enter, Ctrl+X
docker compose up -d --build
```

The first build takes a few minutes. Then open `https://your-domain` in a browser and sign in with
Google. The first person creates the flat and shares the invite code from the **Flat** page.

Check that everything is running:

```bash
docker compose ps        # both services should be "running"
docker compose logs -f   # live logs; Ctrl+C to stop watching
```

## 6. Updating to a new version

```bash
cd MessMate
./deploy/backup.sh                 # always back up first
git pull
docker compose up -d --build
```

Database changes are applied automatically when the app starts.

## 7. Backups

All data lives in one SQLite file inside the `messmate-data` Docker volume. `deploy/backup.sh` makes a
safe copy into `MessMate/backups/` (even while the app is running) and keeps the newest 14.

Run it every night at 3 am:

```bash
crontab -e
# add this line (fix the path if you cloned somewhere else):
0 3 * * * /root/MessMate/deploy/backup.sh >> /root/MessMate/backups/backup.log 2>&1
```

A backup on the same server does not survive the server dying. Now and then, copy `backups/` to your
own computer: `scp -r root@203.0.113.10:MessMate/backups ./messmate-backups`.

**Restore** a backup (the current data is backed up first, then replaced):

```bash
./deploy/restore.sh backups/messmate-20261215-030000.db
```

## Running on a computer at home

This works, with a few extra requirements:

- The computer must stay on (and not sleep). Use Linux, or Docker Desktop on Windows/macOS.
- In your router, **forward ports 80 and 443** to that computer's local IP.
- Home IP addresses change. DuckDNS can follow it: see "install" on duckdns.org for a small updater.
- Many internet providers (especially mobile/4G and some broadband) use **CGNAT**, which blocks incoming
  connections. If port forwarding does not work, use
  [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/)
  (needs a domain on Cloudflare) instead of opening ports.

## Troubleshooting

| Problem                                        | Fix                                                                                                                                                       |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser shows a certificate / connection error | DNS does not point to the server yet, or ports 80/443 are blocked. Check `docker compose logs caddy`.                                                     |
| Google button says the origin is not allowed   | The address in the browser must exactly match the **Authorized JavaScript origin** (including `https://`). Changes in Google Console can take ~5 minutes. |
| `docker compose up` says `Set DOMAIN in .env`  | `.env` is missing or empty. It must be in the `MessMate` folder, next to `compose.yaml`.                                                                  |
| App keeps restarting                           | `docker compose logs app`. A missing `GOOGLE_CLIENT_ID` or `DEV_LOGIN=true` stops it on purpose.                                                          |
| Build fails with `429 Too Many Requests`       | Docker Hub's download limit. Wait a while, or add `NODE_IMAGE=public.ecr.aws/docker/library/node:22-bookworm-slim` to `.env` and build again.             |
