# MessMate

A light, mobile-first web app for bachelor flats (messes): track daily meals, bazar (market) costs and
deposits, rotate the monthly meal manager, see who lives in your building, and find or post To-Let
seats, rooms and flats.

<p>
  <img src="docs/screenshots/phone-home.png" alt="Home screen on a phone" width="260" />
  <img src="docs/screenshots/phone-meals.png" alt="Meals screen on a phone" width="260" />
</p>

![Home screen on desktop](docs/screenshots/desktop-home.png)

## Features

- **Google sign-in** — verified on the server; sessions are httpOnly cookies.
- **One flat per person** — join with an 8-character invite code, or create a flat in a new or existing
  building. Enforced by a database constraint.
- **Meals** — everyone marks their own meals (0.5 steps) for today and later; the meal manager can fix
  any day. "Set many days at once" for trips home.
- **Bazar & money**
  - Market (bazar) schedule: members take turns; auto-fill every _N_ days or assign by hand.
  - Costs: _bazar_ costs are shared by meals eaten; _shared bills_ (gas, internet, maid…) are split
    equally. Costs can be paid from the mess fund or out of a member's own pocket.
  - Deposits recorded by the manager.
  - Automatic meal rate, per-member cost and balance ("I owe" / "I get back"), and the cash the
    manager should be holding.
  - Close a month to lock it; the admin can reopen it.
- **Monthly meal manager rotation** — one member manages each month, in a circle. The admin can reorder
  the turn order or override a month. Past assignments never change when people join or leave.
- **Flat** — invite code sharing, members (with phone numbers for flatmates), admin hand-over, notice
  board, leave/remove with history kept.
- **Buildings** — residents of a building can see the other flats and their members (phones only if a
  member opts in).
- **To-Let** — post "available" or "wanted" listings for a seat, room or whole flat; filter by type,
  area and rent; call the poster directly.

### How the money works

```
meal rate          = total bazar cost ÷ total meals in the month
member's cost      = their meals × meal rate  +  shared bills ÷ number of members
member's balance   = (deposits + costs they paid themselves) − member's cost
cash with manager  = all deposits − costs paid from the mess fund   (= sum of balances)
```

All money is stored as integers in paisa to avoid rounding errors.

## Tech stack

| Part     | Choice                                                                  |
| -------- | ----------------------------------------------------------------------- |
| Frontend | React 19, React Router, Vite, TypeScript, plain CSS (no UI library)     |
| Backend  | Node 22, Express 5, TypeScript, zod validation                          |
| Database | SQLite (better-sqlite3) with versioned migrations                       |
| Auth     | Google Identity Services ID token verified with `google-auth-library`   |
| Tests    | Vitest + Supertest (API), Testing Library (UI), Playwright (end-to-end) |

The production JS is ~89 KB gzipped for the core, with each page loaded on demand (1–3 KB each).

## Getting started

Requirements: Node.js 22.12+.

```bash
npm install
cp .env.example .env   # DEV_LOGIN=true lets you sign in locally without Google
npm run dev            # API on :3001, app on http://localhost:5173
```

### Google sign-in setup

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials) create an
   **OAuth client ID** of type **Web application**.
2. Add your origins (e.g. `http://localhost:5173`, `https://your-domain.com`) to **Authorized JavaScript
   origins**. No redirect URI is needed.
3. Put the client ID in `.env` as `GOOGLE_CLIENT_ID`.

## Scripts

| Command             | What it does                                      |
| ------------------- | ------------------------------------------------- |
| `npm run dev`       | API + Vite dev server with hot reload             |
| `npm test`          | Server and client unit/integration tests          |
| `npm run test:e2e`  | Playwright end-to-end tests (mobile + desktop)    |
| `npm run lint`      | ESLint (TypeScript + React hooks rules)           |
| `npm run typecheck` | TypeScript in both packages                       |
| `npm run check`     | lint + format check + typecheck + tests           |
| `npm run build`     | Production build of client and server             |
| `npm start`         | Run the built server (serves the app and the API) |

## Deploying

Self-host on any Linux server with Docker. Caddy provides automatic HTTPS:

```bash
cp deploy/env.example .env   # set DOMAIN and GOOGLE_CLIENT_ID
docker compose up -d --build
```

**Step-by-step guide (free Oracle Cloud server, domain, Google Client ID, backups): [docs/DEPLOY.md](docs/DEPLOY.md).**

Once set up, every merge into `main` is tested by GitHub Actions and then published to your server
automatically ([step 7](docs/DEPLOY.md#7-automatic-updates-from-github)).

The server serves both the API and the built React app from one origin. Without Docker:
`npm ci && npm run build && NODE_ENV=production GOOGLE_CLIENT_ID=... npm start` behind an HTTPS reverse
proxy, with `TRUST_PROXY=1`.

## Security

- Google ID tokens verified server-side (signature, audience, expiry, verified email).
- Session tokens: 256-bit random, stored only as SHA-256 hashes, httpOnly + SameSite=Lax (+ Secure in
  production) cookies, revocable on logout, 30-day expiry.
- CSRF: every state-changing request needs an `X-Requested-With` header; no CORS is granted.
- All flat routes act on _your own_ flat — there are no flat IDs to guess. Entries are looked up within
  your flat, so other flats' data cannot be reached.
- Strict input validation (zod) and parameterised SQL everywhere; LIKE wildcards escaped.
- Helmet security headers with a tight Content-Security-Policy; JSON body size limit; rate limits on
  the API and on sign-in.
- Dev login is refused when `NODE_ENV=production`.
- Privacy: emails are never shown to other users; phone numbers are shown to flatmates, and to the
  building only if the member opts in.

## Project layout

```
server/src
  app.ts            Express app (security middleware, routes, error handling)
  auth/             Google verification, sessions, CSRF/auth middleware
  db/               SQLite connection + migrations
  services/         ledger (pure accounting), flats (membership, manager rotation)
  routes/           auth, me, buildings, flat, months, notices, listings
server/test         API integration + unit tests
client/src
  pages/            Home, Meals, Bazar, Flat, Building, ToLet, ListingForm, Setup, Login, Profile
  components/       Layout, UI primitives, MonthPicker, Icon, Avatar
  lib/              API client, auth context, data hook, formatting
e2e/                Playwright end-to-end tests
```
