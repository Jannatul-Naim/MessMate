import { describe, expect, it } from 'vitest';
import { flatWith, login, setup, type Client } from './helpers.js';

const M = '/api/flat/months/2026-12';

async function threeMembers() {
  const env = setup();
  const { admin, others } = await flatWith(env, ['Arif', 'Bappy', 'Chan']);
  const [b, c] = others as [Client, Client];
  return { env, admin, b, c }; // admin is Dec manager (first in rotation)
}

describe('meals', () => {
  it('lets a member set their own meals for today and later only', async () => {
    const { b } = await threeMembers();
    const today = await b.put(`${M}/meals`, {
      entries: [{ userId: b.userId, date: '2026-12-15', count: 2 }],
    });
    expect(today.status).toBe(200);
    const future = await b.put(`${M}/meals`, {
      entries: [{ userId: b.userId, date: '2026-12-20', count: 1.5 }],
    });
    expect(future.status).toBe(200);
    const past = await b.put(`${M}/meals`, {
      entries: [{ userId: b.userId, date: '2026-12-14', count: 0 }],
    });
    expect(past.status).toBe(403);
  });

  it("does not let a member change someone else's meals", async () => {
    const { admin, b } = await threeMembers();
    const res = await b.put(`${M}/meals`, {
      entries: [{ userId: admin.userId, date: '2026-12-20', count: 0 }],
    });
    expect(res.status).toBe(403);
  });

  it('lets the manager edit anyone on any day', async () => {
    const { admin, b } = await threeMembers();
    const res = await admin.put(`${M}/meals`, {
      entries: [
        { userId: b.userId, date: '2026-12-01', count: 3 },
        { userId: admin.userId, date: '2026-12-01', count: 2 },
      ],
    });
    expect(res.status).toBe(200);
    const month = await b.get(M);
    expect(month.body.ledger.totalMeals).toBe(5);
  });

  it('validates meal entries', async () => {
    const { admin } = await threeMembers();
    const bad = [
      { userId: admin.userId, date: '2026-12-20', count: 1.3 },
      { userId: admin.userId, date: '2026-12-20', count: -1 },
      { userId: admin.userId, date: '2026-12-20', count: 50 },
      { userId: admin.userId, date: '2026-11-30', count: 1 },
      { userId: admin.userId, date: '2026-12-32', count: 1 },
      { userId: 999, date: '2026-12-20', count: 1 },
    ];
    for (const e of bad) {
      expect((await admin.put(`${M}/meals`, { entries: [e] })).status).toBe(400);
    }
    expect((await admin.put(`${M}/meals`, { entries: [] })).status).toBe(400);
  });

  it('rejects months outside the allowed range', async () => {
    const { admin } = await threeMembers();
    expect((await admin.get('/api/flat/months/2020-01')).status).toBe(400);
    expect((await admin.get('/api/flat/months/2026-13')).status).toBe(400);
    expect((await admin.get('/api/flat/months/2029-01')).status).toBe(400);
    const far = await admin.put('/api/flat/months/2027-03/meals', {
      entries: [{ userId: admin.userId, date: '2027-03-01', count: 1 }],
    });
    expect(far.status).toBe(400);
  });
});

describe('money', () => {
  it('runs a full month and balances the books', async () => {
    const { admin, b, c } = await threeMembers();
    // Meals: Arif 10, Bappy 6, Chan 4 = 20
    await admin.put(`${M}/meals`, {
      entries: [
        { userId: admin.userId, date: '2026-12-01', count: 10 },
        { userId: b.userId, date: '2026-12-01', count: 6 },
        { userId: c.userId, date: '2026-12-01', count: 4 },
      ],
    });
    // Deposits to the fund
    for (const [u, amt] of [
      [admin.userId, 300000],
      [b.userId, 200000],
    ] as const) {
      const d = await admin.post(`${M}/deposits`, { userId: u, amount: amt, date: '2026-12-02' });
      expect(d.status).toBe(201);
    }
    // Bazar from the fund, and Chan's own-pocket bazar
    await admin.post(`${M}/expenses`, {
      date: '2026-12-03',
      category: 'market',
      description: 'Rice, oil',
      amount: 300000,
      paidBy: null,
    });
    const own = await c.post(`${M}/expenses`, {
      date: '2026-12-04',
      category: 'market',
      description: 'Fish',
      amount: 100000,
      paidBy: c.userId,
    });
    expect(own.status).toBe(201);
    await admin.post(`${M}/expenses`, {
      date: '2026-12-05',
      category: 'shared',
      description: 'Gas bill',
      amount: 60000,
      paidBy: null,
    });

    const res = await b.get(M);
    const { ledger } = res.body;
    expect(ledger.marketCost).toBe(400000);
    expect(ledger.mealRate).toBe(20000);
    expect(ledger.cashInHand).toBe(500000 - 360000);
    const bal = Object.fromEntries(
      ledger.members.map((m: { userId: number; balance: number }) => [m.userId, m.balance]),
    );
    expect(bal[admin.userId]).toBe(300000 - 200000 - 20000);
    expect(bal[b.userId]).toBe(200000 - 120000 - 20000);
    expect(bal[c.userId]).toBe(100000 - 80000 - 20000);
    const sum = ledger.members.reduce((s: number, m: { balance: number }) => s + m.balance, 0);
    expect(sum).toBe(ledger.cashInHand);
  });

  it('only lets the manager record deposits and fund expenses', async () => {
    const { admin, b } = await threeMembers();
    expect(
      (await b.post(`${M}/deposits`, { userId: b.userId, amount: 1000, date: '2026-12-02' }))
        .status,
    ).toBe(403);
    expect(
      (
        await b.post(`${M}/expenses`, {
          date: '2026-12-02',
          category: 'market',
          description: 'x',
          amount: 1,
          paidBy: null,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await b.post(`${M}/expenses`, {
          date: '2026-12-02',
          category: 'market',
          description: 'x',
          amount: 1,
          paidBy: admin.userId,
        })
      ).status,
    ).toBe(403);
  });

  it('validates money input', async () => {
    const { admin } = await threeMembers();
    for (const amount of [0, -5, 10.5, '100', 2_000_000_000]) {
      const r = await admin.post(`${M}/deposits`, {
        userId: admin.userId,
        amount,
        date: '2026-12-02',
      });
      expect(r.status).toBe(400);
    }
    const r = await admin.post(`${M}/expenses`, {
      date: '2026-12-02',
      category: 'rent',
      description: 'x',
      amount: 1,
      paidBy: null,
    });
    expect(r.status).toBe(400);
  });

  it('controls who can delete entries', async () => {
    const { admin, b, c } = await threeMembers();
    const dep = await admin.post(`${M}/deposits`, {
      userId: b.userId,
      amount: 1000,
      date: '2026-12-02',
    });
    const exp = await b.post(`${M}/expenses`, {
      date: '2026-12-02',
      category: 'market',
      description: 'Eggs',
      amount: 500,
      paidBy: b.userId,
    });
    expect((await b.delete(`/api/flat/deposits/${dep.body.id}`)).status).toBe(403);
    expect((await c.delete(`/api/flat/expenses/${exp.body.id}`)).status).toBe(403);
    expect((await b.delete(`/api/flat/expenses/${exp.body.id}`)).status).toBe(200);
    expect((await admin.delete(`/api/flat/deposits/${dep.body.id}`)).status).toBe(200);
    expect((await admin.delete(`/api/flat/deposits/${dep.body.id}`)).status).toBe(404);
  });

  it("cannot touch another flat's entries (no IDOR)", async () => {
    const { env, admin } = await threeMembers();
    const dep = await admin.post(`${M}/deposits`, {
      userId: admin.userId,
      amount: 1000,
      date: '2026-12-02',
    });
    const other = await login(env, 'Mallory');
    await other.post('/api/flats', {
      name: 'Evil flat',
      building: { name: 'Elsewhere', address: 'Somewhere 1', area: 'Mirpur' },
    });
    expect((await other.delete(`/api/flat/deposits/${dep.body.id}`)).status).toBe(404);
    const theirs = await other.get(M);
    expect(theirs.body.deposits).toEqual([]);
    expect(
      (
        await other.post(`${M}/deposits`, {
          userId: admin.userId,
          amount: 1000,
          date: '2026-12-02',
        })
      ).status,
    ).toBe(400);
  });
});

describe('market schedule and closing', () => {
  it('auto-assigns market days in rotation', async () => {
    const { admin, b, c } = await threeMembers();
    expect(
      (await b.post(`${M}/market/auto`, { everyDays: 3, fromDate: '2026-12-01' })).status,
    ).toBe(403);
    const res = await admin.post(`${M}/market/auto`, { everyDays: 3, fromDate: '2026-12-01' });
    expect(res.status).toBe(200);
    const month = await admin.get(M);
    const market = month.body.market as { date: string; userId: number }[];
    expect(market.slice(0, 4)).toEqual([
      { date: '2026-12-01', userId: admin.userId },
      { date: '2026-12-04', userId: b.userId },
      { date: '2026-12-07', userId: c.userId },
      { date: '2026-12-10', userId: admin.userId },
    ]);
    expect(market).toHaveLength(11);
    await admin.put(`${M}/market`, { date: '2026-12-04', userId: null });
    await admin.put(`${M}/market`, { date: '2026-12-05', userId: c.userId });
    const after = (await admin.get(M)).body.market as { date: string }[];
    expect(after.map((m) => m.date)).toContain('2026-12-05');
    expect(after.map((m) => m.date)).not.toContain('2026-12-04');
  });

  it('locks a closed month until the admin reopens it', async () => {
    const { admin, b } = await threeMembers();
    await admin.put('/api/flat/managers/2026-12', { userId: b.userId });
    expect((await b.post(`${M}/close`)).status).toBe(200);
    expect((await b.get(M)).body.closed).toBe(true);
    const meal = await b.put(`${M}/meals`, {
      entries: [{ userId: b.userId, date: '2026-12-20', count: 1 }],
    });
    expect(meal.status).toBe(409);
    expect((await b.post(`${M}/reopen`)).status).toBe(403);
    expect((await admin.post(`${M}/reopen`)).status).toBe(200);
    expect((await b.get(M)).body.closed).toBe(false);
  });

  it('keeps data of a member who left in that month', async () => {
    const { admin, c } = await threeMembers();
    await admin.put(`${M}/meals`, {
      entries: [{ userId: c.userId, date: '2026-12-02', count: 4 }],
    });
    await c.put(`${M}/meals`, { entries: [{ userId: c.userId, date: '2026-12-25', count: 2 }] });
    await c.post('/api/flat/leave');
    const month = await admin.get(M);
    const chan = month.body.ledger.members.find((m: { userId: number }) => m.userId === c.userId);
    expect(chan.meals).toBe(4); // future meals removed, past kept
    const p = month.body.participants.find((x: { userId: number }) => x.userId === c.userId);
    expect(p.active).toBe(false);
  });
});

describe('notices', () => {
  it('lets members post and only author/admin delete', async () => {
    const { admin, b, c } = await threeMembers();
    const n = await b.post('/api/flat/notices', { body: 'Water off tomorrow 10am' });
    expect(n.status).toBe(201);
    expect((await c.get('/api/flat/notices')).body.notices[0]).toMatchObject({ author: 'Bappy' });
    expect((await c.delete(`/api/flat/notices/${n.body.id}`)).status).toBe(403);
    expect((await admin.delete(`/api/flat/notices/${n.body.id}`)).status).toBe(200);
    expect((await b.post('/api/flat/notices', { body: '   ' })).status).toBe(400);
  });
});
