import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { Client, login, setup } from './helpers.js';

describe('authentication', () => {
  it('rejects API calls without a session', async () => {
    const env = setup();
    const res = await request(env.app).get('/api/me');
    expect(res.status).toBe(401);
  });

  it('signs in with a verified Google credential and creates the user once', async () => {
    const env = setup();
    const c = new Client(env);
    const res = await c.post('/api/auth/google', { credential: 'good:sub-1:a@x.com:Arif Khan' });
    expect(res.status).toBe(200);
    const cookie = res.headers['set-cookie']?.[0] ?? '';
    expect(cookie).toMatch(/mm_session=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    const me = await c.get('/api/me');
    expect(me.body.user).toMatchObject({ name: 'Arif Khan', email: 'a@x.com' });
    expect(me.body.flat).toBeNull();

    // Signing in again maps to the same account
    await new Client(env).post('/api/auth/google', { credential: 'good:sub-1:a@x.com:Other' });
    const count = env.db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number };
    expect(count.n).toBe(1);
  });

  it('rejects invalid Google credentials', async () => {
    const env = setup();
    const res = await new Client(env).post('/api/auth/google', { credential: 'forged-token-123' });
    expect(res.status).toBe(401);
  });

  it('requires the CSRF header on state-changing requests', async () => {
    const env = setup();
    const res = await request(env.app)
      .post('/api/auth/dev')
      .send({ name: 'Eve', email: 'eve@example.com' });
    expect(res.status).toBe(403);
  });

  it('logs out and invalidates the session server-side', async () => {
    const env = setup();
    const c = await login(env, 'Rafi');
    const cookie = (await c.get('/api/me')).request.cookies;
    expect((await c.post('/api/auth/logout')).status).toBe(200);
    expect((await c.get('/api/me')).status).toBe(401);
    // Replaying the old cookie no longer works
    const replay = await request(env.app).get('/api/me').set('Cookie', cookie);
    expect(replay.status).toBe(401);
  });

  it('expires sessions', async () => {
    const env = setup();
    const c = await login(env, 'Rafi');
    env.clock.now = new Date(env.clock.now.getTime() + 31 * 86_400_000);
    expect((await c.get('/api/me')).status).toBe(401);
  });

  it('disables dev login unless enabled', async () => {
    const env = setup({ devLogin: false });
    const res = await new Client(env).post('/api/auth/dev', { name: 'X', email: 'x@example.com' });
    expect(res.status).toBe(404);
    const cfg = await request(env.app).get('/api/auth/config');
    expect(cfg.body).toEqual({ googleClientId: 'test-client', devLogin: false });
  });

  it('updates the profile with validation', async () => {
    const env = setup();
    const c = await login(env, 'Rafi');
    const ok = await c.patch('/api/me', {
      name: '  Rafi Ahmed ',
      phone: '+880 1711-000000',
      sharePhone: true,
    });
    expect(ok.status).toBe(200);
    expect(ok.body.user).toMatchObject({
      name: 'Rafi Ahmed',
      phone: '+880 1711-000000',
      sharePhone: true,
    });
    expect((await c.patch('/api/me', { phone: 'call me' })).status).toBe(400);
    expect((await c.patch('/api/me', { name: '' })).status).toBe(400);
    expect((await c.patch('/api/me', { isAdmin: true })).status).toBe(400);
  });

  it('sends security headers and rejects malformed JSON', async () => {
    const env = setup();
    const res = await request(env.app).get('/api/health');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
    const bad = await request(env.app)
      .post('/api/auth/dev')
      .set('X-Requested-With', 'messmate')
      .set('Content-Type', 'application/json')
      .send('{"name":');
    expect(bad.status).toBe(400);
  });
});
