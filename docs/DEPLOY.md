# Deploying MessMate on your own server

This guide puts MessMate online at your own address, for example `https://messmate.example.com`, with
automatic HTTPS. It takes about 30 minutes the first time. You will copy and paste commands; no
programming is needed.

**What runs on the server:** two Docker containers, started with one command:

- `app`: MessMate itself (website + API + SQLite database file)
- `caddy`: web server that gets and renews the free HTTPS certificate (Let's Encrypt)

## 1. What you need

| Thing        | Notes                                                                                                                                                                                                                      |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A server     | **Free:** Oracle Cloud's Always Free server, see [step 2](#2-get-a-server). **Paid:** any small Linux VPS (1 CPU, 1 GB RAM, Ubuntu 24.04, about $4–6/month). A [home computer](#running-on-a-computer-at-home) also works. |
| A domain     | A name that points to the server. Your own (`messmate.example.com`) or a free one from [DuckDNS](https://www.duckdns.org) (`yourname.duckdns.org`). Google sign-in needs one; a bare IP address will not work.             |
| Google login | A free Google OAuth Client ID (step 4).                                                                                                                                                                                    |

## 2. Get a server

### Option A: Oracle Cloud Always Free (no monthly cost)

Oracle gives every account a small ARM server for free, with no time limit. MessMate runs on it as is.

1. Sign up at [oracle.com/cloud/free](https://www.oracle.com/cloud/free/). A card is needed to verify
   you; the Always Free resources are not charged.
   - Choose your **home region** carefully: it cannot be changed later, and free servers can only be
     created there. From Bangladesh, **Singapore** or **India (Mumbai/Hyderabad)** are closest.
2. In the console: **Compute → Instances → Create instance**.
   - **Image:** Canonical Ubuntu 24.04.
   - **Shape:** Change shape → **Ampere** → `VM.Standard.A1.Flex`, **1 OCPU, 6 GB** memory (plenty for
     MessMate; it must say "Always Free-eligible").
   - **Networking:** keep "Assign a public IPv4 address" on.
   - **SSH keys:** "Generate a key pair for me" and **download the private key**. You need it to log in.
   - Click **Create**. If it says **Out of capacity**, try another Availability Domain, or again later.
3. Open ports 80 and 443 in Oracle's network firewall: on the instance page click the **subnet** →
   **Security** (or **Security Lists**) → the default security list → **Add Ingress Rules**:
   - Source CIDR `0.0.0.0/0`, IP protocol **TCP**, destination port range `80,443`.
   - Add one more: Source CIDR `0.0.0.0/0`, IP protocol **UDP**, destination port `443` (HTTP/3,
     optional).
4. Copy the instance's **Public IP address**. Log in from your computer:

   ```bash
   chmod 600 ~/Downloads/ssh-key-*.key
   ssh -i ~/Downloads/ssh-key-*.key ubuntu@203.0.113.10
   ```

   On Windows, the same commands work in PowerShell (skip `chmod`).

**Keep in mind:**

- Oracle may **reclaim idle free servers**: if CPU, network and memory use all stay under 20% for 7
  days. A quiet MessMate can look idle. Oracle emails you before it happens. Many people avoid this by
  upgrading the account to **Pay As You Go**: Always Free resources stay free, but anything beyond them
  is billed, so also set a small **budget alert** (Billing → Budgets). Either way, keep copies of your
  [backups](#9-backups) on your own computer.
- The server is ARM (`aarch64`). That is fine: Docker and MessMate support it.

### Option B: any other VPS

Create an Ubuntu 24.04 server with your provider and note its public IPv4 address. Log in with
`ssh root@203.0.113.10` (or the user your provider gave you).

## 3. Point your domain at the server

Use the server's public IPv4 address from step 2 (e.g. `203.0.113.10`).

- **Own domain:** in your domain registrar's DNS settings, add an **A record**: name `messmate` (or `@`
  for the bare domain), value = the server IP.
- **DuckDNS:** sign in at duckdns.org, create a subdomain, type the server IP into **current ip**, and
  click **update ip**.

DNS can take a few minutes to update. Check it from any computer: `ping messmate.example.com` should show
your server's IP.

## 4. Create the Google Client ID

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

## 5. Prepare the server

Logged in to the server, install Docker and let your user run it:

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
exit
```

Log in again (so the `docker` group takes effect), then open the firewall on the server itself.

**Oracle (Option A):** Oracle's Ubuntu uses its own `iptables` rules. Do not enable `ufw` there. Run:

```bash
sudo iptables -I INPUT -p tcp -m multiport --dports 80,443 -m conntrack --ctstate NEW -j ACCEPT
sudo iptables -I INPUT -p udp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```

**Other VPS (Option B):**

```bash
sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw allow 443/udp && sudo ufw --force enable
```

Some providers (e.g. Hetzner, AWS) also have a firewall in their web dashboard. Open ports 80 and 443
there too.

## 6. Install MessMate

```bash
git clone -b main https://github.com/Jannatul-Naim/MessMate.git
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

## 7. Automatic updates from GitHub

Set this up once, and every change merged into `main` on GitHub goes live by itself: GitHub runs all
the tests, then tells your server to update. Nothing is published if a test fails.

1. On the server, in the `MessMate` folder:

   ```bash
   ./deploy/setup-auto-deploy.sh
   ```

   It creates a deploy key and prints four values.

2. On GitHub, open the repository → **Settings → Secrets and variables → Actions**:
   - **Variables** tab → **New repository variable**: add `DEPLOY_HOST` and `DEPLOY_USER` with the
     printed values.
   - **Secrets** tab → **New repository secret**: add `DEPLOY_KNOWN_HOSTS` and `DEPLOY_SSH_KEY` with the
     printed values. For `DEPLOY_SSH_KEY`, paste the whole key including the `BEGIN` and `END` lines.

3. Done. The next merge into `main` deploys. Follow it under the repository's **Actions** tab (job
   **deploy**); the **Deployments** section on the repository's main page links to the live site.

What happens on each deploy: a database backup is taken, the newest `main` is downloaded, the app is
rebuilt and restarted (a few seconds of downtime), and the deploy only counts as successful once the app
answers again.

**Safety:**

- The key GitHub holds can do one thing only: run `deploy/update.sh`. It cannot open a shell, run other
  commands, or forward ports. The private key is kept only in GitHub's encrypted secrets.
- GitHub checks the server's identity (`DEPLOY_KNOWN_HOSTS`), so it cannot be tricked into deploying
  somewhere else.
- If files were changed by hand on the server, the update stops instead of overwriting them, and the
  site keeps running the current version.
- To turn it off: delete the `DEPLOY_HOST` variable on GitHub. To revoke the key, run
  `sed -i '/ messmate-deploy$/d' ~/.ssh/authorized_keys` on the server. Running
  `./deploy/setup-auto-deploy.sh` again replaces the key with a new one.

## 8. Updating by hand

Without automatic updates (or to update right now), on the server:

```bash
cd MessMate
./deploy/update.sh
```

It backs up the database, downloads the newest `main`, rebuilds and restarts. Database changes are
applied automatically when the app starts.

## 9. Backups

All data lives in one SQLite file inside the `messmate-data` Docker volume. `deploy/backup.sh` makes a
safe copy into `MessMate/backups/` (even while the app is running) and keeps the newest 14.

Run it every night at 3 am:

```bash
crontab -e
# add this line. The path is for Oracle's "ubuntu" user; as root it is /root/MessMate.
# (Inside the MessMate folder, `pwd` shows the full path.)
0 3 * * * /home/ubuntu/MessMate/deploy/backup.sh >> /home/ubuntu/MessMate/backups/backup.log 2>&1
```

A backup on the same server does not survive the server dying. Now and then, copy `backups/` to your
own computer (on Oracle, add `-i` with your key file and use `ubuntu@` instead of `root@`):

```bash
scp -r root@203.0.113.10:MessMate/backups ./messmate-backups
```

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
