import { describe, expect, it } from 'vitest';
import { flatWith, login, setup } from './helpers.js';

describe('flats & membership', () => {
  it('creates a flat in a new building and makes the creator admin', async () => {
    const env = setup();
    const { admin } = await flatWith(env, ['Arif']);
    const res = await admin.get('/api/flat');
    expect(res.status).toBe(200);
    expect(res.body.role).toBe('admin');
    expect(res.body.flat.inviteCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(res.body.building).toMatchObject({ name: 'Rose Villa', area: 'Dhanmondi' });
    expect(res.body.members).toHaveLength(1);
  });

  it('allows only one flat per user', async () => {
    const env = setup();
    const { admin, code } = await flatWith(env, ['Arif', 'Bappy']);
    const again = await admin.post('/api/flats', { name: 'Other', buildingId: 1 });
    expect(again.status).toBe(409);
    expect((await admin.post('/api/flat/join', { code })).status).toBe(409);
  });

  it('joins with an invite code in any letter case / spacing', async () => {
    const env = setup();
    const { code } = await flatWith(env, ['Arif']);
    const b = await login(env, 'Bappy');
    const res = await b.post('/api/flat/join', {
      code: ` ${code.toLowerCase().replace('-', ' ')} `,
    });
    expect(res.status).toBe(200);
    expect((await b.post('/api/flat/join', { code })).status).toBe(409);
    const c = await login(env, 'Chan');
    expect((await c.post('/api/flat/join', { code: 'ZZZZ-ZZZZ' })).status).toBe(404);
  });

  it('rejects duplicate flat names in a building', async () => {
    const env = setup();
    const { buildingId } = await flatWith(env, ['Arif']);
    const b = await login(env, 'Bappy');
    const dup = await b.post('/api/flats', { name: 'flat 4b', buildingId });
    expect(dup.status).toBe(409);
    const ok = await b.post('/api/flats', { name: 'Flat 5A', buildingId });
    expect(ok.status).toBe(201);
  });

  it('restricts admin actions to the admin', async () => {
    const env = setup();
    const { admin, others } = await flatWith(env, ['Arif', 'Bappy', 'Chan']);
    const [b, c] = others as [typeof admin, typeof admin];
    expect((await b.post('/api/flat/invite/regenerate')).status).toBe(403);
    expect((await b.delete(`/api/flat/members/${c.userId}`)).status).toBe(403);
    expect((await b.patch('/api/flat', { name: 'Hacked' })).status).toBe(403);
    expect(
      (await b.put('/api/flat/rotation', { userIds: [b.userId, admin.userId, c.userId] })).status,
    ).toBe(403);

    const regen = await admin.post('/api/flat/invite/regenerate');
    expect(regen.status).toBe(200);
    expect((await admin.delete(`/api/flat/members/${c.userId}`)).status).toBe(200);
    expect((await c.get('/api/flat')).status).toBe(409);
  });

  it('hands admin to the next member when the admin leaves', async () => {
    const env = setup();
    const { admin, others } = await flatWith(env, ['Arif', 'Bappy']);
    expect((await admin.post('/api/flat/leave')).status).toBe(200);
    const res = await others[0]!.get('/api/flat');
    expect(res.body.role).toBe('admin');
    // The former admin can now join or create another flat
    const created = await admin.post('/api/flats', { name: 'New', buildingId: 1 });
    expect(created.status).toBe(201);
  });

  it('rotates the meal manager monthly in rotation order', async () => {
    const env = setup();
    const { admin, others } = await flatWith(env, ['Arif', 'Bappy', 'Chan']);
    const [b, c] = others as [typeof admin, typeof admin];
    const res = await admin.get('/api/flat');
    const schedule = res.body.managers as { month: string; userId: number }[];
    expect(schedule[0]!.month).toBe('2026-12'); // flat was created this month
    const dec = schedule.find((m) => m.month === '2026-12')!;
    expect(dec.userId).toBe(admin.userId);
    expect(schedule.find((m) => m.month === '2027-01')!.userId).toBe(b.userId);
    expect(schedule.find((m) => m.month === '2027-02')!.userId).toBe(c.userId);
    expect(schedule.find((m) => m.month === '2027-03')!.userId).toBe(admin.userId);

    // Reordering changes future months but keeps the current one
    const r = await admin.put('/api/flat/rotation', {
      userIds: [c.userId, admin.userId, b.userId],
    });
    expect(r.status).toBe(200);
    const after = (await admin.get('/api/flat')).body.managers as {
      month: string;
      userId: number;
    }[];
    expect(after.find((m) => m.month === '2026-12')!.userId).toBe(admin.userId);
    expect(after.find((m) => m.month === '2027-01')!.userId).toBe(b.userId);
    expect(after.find((m) => m.month === '2027-02')!.userId).toBe(c.userId);

    // Next month the assignment continues the circle
    env.clock.now = new Date('2027-01-10T06:00:00Z');
    const jan = await admin.get('/api/flat/months/2027-01');
    expect(jan.body.managerId).toBe(b.userId);
  });

  it('rejects rotation lists that are not a permutation of members', async () => {
    const env = setup();
    const { admin, others } = await flatWith(env, ['Arif', 'Bappy']);
    const b = others[0]!;
    expect((await admin.put('/api/flat/rotation', { userIds: [admin.userId] })).status).toBe(400);
    expect(
      (await admin.put('/api/flat/rotation', { userIds: [admin.userId, admin.userId] })).status,
    ).toBe(400);
    expect((await admin.put('/api/flat/rotation', { userIds: [admin.userId, 999] })).status).toBe(
      400,
    );
    expect(
      (await admin.put('/api/flat/rotation', { userIds: [b.userId, admin.userId] })).status,
    ).toBe(200);
  });

  it('lets the admin override a month manager but not for past months', async () => {
    const env = setup();
    const { admin, others } = await flatWith(env, ['Arif', 'Bappy']);
    const b = others[0]!;
    expect((await admin.put('/api/flat/managers/2026-12', { userId: b.userId })).status).toBe(200);
    expect((await admin.put('/api/flat/managers/2026-11', { userId: b.userId })).status).toBe(400);
    expect((await admin.put('/api/flat/managers/2026-12', { userId: 999 })).status).toBe(400);
    const month = await b.get('/api/flat/months/2026-12');
    expect(month.body.managerId).toBe(b.userId);
    expect(month.body.canManage).toBe(true);
  });

  it('transfers admin role', async () => {
    const env = setup();
    const { admin, others } = await flatWith(env, ['Arif', 'Bappy']);
    const b = others[0]!;
    expect((await admin.post('/api/flat/admin', { userId: b.userId })).status).toBe(200);
    expect((await b.get('/api/flat')).body.role).toBe('admin');
    expect((await admin.get('/api/flat')).body.role).toBe('member');
  });
});

describe('buildings', () => {
  it('shows member names only to residents of the building', async () => {
    const env = setup();
    const { buildingId } = await flatWith(env, ['Arif', 'Bappy']);
    const neighbour = await login(env, 'Nabil');
    await neighbour.post('/api/flats', { name: 'Flat 2C', buildingId });
    const outsider = await login(env, 'Omar');

    const inside = await neighbour.get(`/api/buildings/${buildingId}`);
    expect(inside.body.isResident).toBe(true);
    const flat4b = inside.body.flats.find((f: { name: string }) => f.name === 'Flat 4B');
    expect(flat4b.members.map((m: { name: string }) => m.name)).toEqual(['Arif', 'Bappy']);
    expect(flat4b.members[0].phone).toBeNull();

    const outside = await outsider.get(`/api/buildings/${buildingId}`);
    expect(outside.body.isResident).toBe(false);
    expect(outside.body.flats[0].members).toEqual([]);
    expect(outside.body.flats[0].memberCount).toBeGreaterThan(0);
  });

  it('only exposes phone numbers that members chose to share', async () => {
    const env = setup();
    const { admin, others, buildingId } = await flatWith(env, ['Arif', 'Bappy']);
    await admin.patch('/api/me', { phone: '01711000000', sharePhone: true });
    await others[0]!.patch('/api/me', { phone: '01822000000', sharePhone: false });
    const res = await admin.get(`/api/buildings/${buildingId}`);
    const phones = res.body.flats[0].members.map((m: { phone: string | null }) => m.phone);
    expect(phones).toEqual(['01711000000', null]);
  });

  it('searches buildings safely', async () => {
    const env = setup();
    await flatWith(env, ['Arif']);
    const c = await login(env, 'Zed');
    expect((await c.get('/api/buildings?q=rose')).body.buildings).toHaveLength(1);
    expect((await c.get('/api/buildings?q=dhanmondi')).body.buildings).toHaveLength(1);
    expect((await c.get('/api/buildings?q=%25')).body.buildings).toHaveLength(0);
    expect((await c.get("/api/buildings?q=' OR 1=1 --")).body.buildings).toHaveLength(0);
    expect((await c.get('/api/buildings/999')).status).toBe(404);
    expect((await c.get('/api/buildings/abc')).status).toBe(400);
  });
});
