import request from 'supertest';
import { createApp } from '../src/app.js';
import type { GoogleVerifier } from '../src/auth/google.js';
import type { Config } from '../src/config.js';
import { openDatabase, type DB } from '../src/db/index.js';
import { unauthorized } from '../src/lib/errors.js';

export interface TestEnv {
  app: ReturnType<typeof createApp>;
  db: DB;
  clock: { now: Date };
}

export function setup(overrides: Partial<Config> = {}): TestEnv {
  const db = openDatabase(':memory:');
  const clock = { now: new Date('2026-12-15T06:00:00Z') }; // 12:00 in Dhaka
  const verifyGoogle: GoogleVerifier = async (credential) => {
    // Fake tokens look like "good:<sub>:<email>:<name>"
    const [kind, sub, email, name] = credential.split(':');
    if (kind !== 'good' || !sub || !email) throw unauthorized('Google sign-in failed');
    return { sub, email, name: name ?? email, picture: null };
  };
  const config: Config = {
    env: 'test',
    port: 0,
    databasePath: ':memory:',
    googleClientId: 'test-client',
    devLogin: true,
    trustProxy: 0,
    clientDist: '',
    sessionDays: 30,
    ...overrides,
  };
  const app = createApp({ db, config, verifyGoogle, now: () => clock.now });
  return { app, db, clock };
}

/** A signed-in client: wraps supertest.agent and always sends the CSRF header. */
export class Client {
  agent: ReturnType<typeof request.agent>;
  userId = 0;
  constructor(env: TestEnv) {
    this.agent = request.agent(env.app);
  }
  get(url: string) {
    return this.agent.get(url);
  }
  post(url: string, body?: object) {
    return this.agent
      .post(url)
      .set('X-Requested-With', 'messmate')
      .send(body ?? {});
  }
  put(url: string, body?: object) {
    return this.agent
      .put(url)
      .set('X-Requested-With', 'messmate')
      .send(body ?? {});
  }
  patch(url: string, body?: object) {
    return this.agent
      .patch(url)
      .set('X-Requested-With', 'messmate')
      .send(body ?? {});
  }
  delete(url: string) {
    return this.agent.delete(url).set('X-Requested-With', 'messmate');
  }
}

export async function login(env: TestEnv, name: string): Promise<Client> {
  const c = new Client(env);
  const email = `${name.toLowerCase()}@example.com`;
  const res = await c.post('/api/auth/dev', { name, email });
  if (res.status !== 200)
    throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  const me = await c.get('/api/me');
  c.userId = me.body.user.id;
  return c;
}

/** Creates a flat with `admin` as admin and the others joined via invite code. */
export async function flatWith(env: TestEnv, names: string[]) {
  const [adminName, ...rest] = names;
  const admin = await login(env, adminName!);
  const created = await admin.post('/api/flats', {
    name: 'Flat 4B',
    building: { name: 'Rose Villa', address: '12 Lake Road', area: 'Dhanmondi' },
  });
  if (created.status !== 201) throw new Error(JSON.stringify(created.body));
  const flat = await admin.get('/api/flat');
  const code: string = flat.body.flat.inviteCode;
  const others: Client[] = [];
  for (const n of rest) {
    const c = await login(env, n);
    const j = await c.post('/api/flat/join', { code });
    if (j.status !== 200) throw new Error(JSON.stringify(j.body));
    others.push(c);
  }
  return { admin, others, code, buildingId: flat.body.building.id as number };
}
