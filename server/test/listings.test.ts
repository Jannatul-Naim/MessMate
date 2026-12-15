import { describe, expect, it } from 'vitest';
import { login, setup } from './helpers.js';

const base = {
  kind: 'offer',
  type: 'seat',
  title: 'Seat available in shared room',
  area: 'Mohammadpur',
  address: 'Road 3, Block C',
  rent: 3500,
  availableFrom: '2027-01-01',
  gender: 'male',
  description: 'Near bus stand. Meal system running.',
  contactPhone: '01711000000',
};

describe('to-let listings', () => {
  it('creates, filters and shows listings', async () => {
    const env = setup();
    const a = await login(env, 'Arif');
    const b = await login(env, 'Bappy');
    expect((await a.post('/api/listings', base)).status).toBe(201);
    expect(
      (await a.post('/api/listings', { ...base, type: 'flat', rent: 18000, gender: 'any' })).status,
    ).toBe(201);
    expect(
      (
        await b.post('/api/listings', {
          ...base,
          kind: 'wanted',
          title: 'Looking for a seat',
          area: 'Mirpur',
          gender: 'female',
        })
      ).status,
    ).toBe(201);

    expect((await b.get('/api/listings')).body.listings).toHaveLength(3);
    expect((await b.get('/api/listings?kind=offer')).body.listings).toHaveLength(2);
    expect((await b.get('/api/listings?type=seat&maxRent=4000')).body.listings).toHaveLength(2);
    expect((await b.get('/api/listings?area=mohammad')).body.listings).toHaveLength(2);
    // gender filter keeps "any"
    expect((await b.get('/api/listings?kind=offer&gender=female')).body.listings).toHaveLength(1);
    expect((await b.get('/api/listings?kind=bogus')).status).toBe(400);
    const first = (await b.get('/api/listings')).body.listings[0];
    expect(first.isMine).toBe(true);
  });

  it('only lets owners edit, close or delete', async () => {
    const env = setup();
    const a = await login(env, 'Arif');
    const b = await login(env, 'Bappy');
    const { body } = await a.post('/api/listings', base);
    expect((await b.put(`/api/listings/${body.id}`, { ...base, rent: 1 })).status).toBe(403);
    expect((await b.patch(`/api/listings/${body.id}/status`, { status: 'closed' })).status).toBe(
      403,
    );
    expect((await b.delete(`/api/listings/${body.id}`)).status).toBe(403);

    expect((await a.put(`/api/listings/${body.id}`, { ...base, rent: 4000 })).status).toBe(200);
    expect((await a.patch(`/api/listings/${body.id}/status`, { status: 'closed' })).status).toBe(
      200,
    );
    // Closed listings are hidden from others but visible to the owner
    expect((await b.get('/api/listings')).body.listings).toHaveLength(0);
    expect((await b.get(`/api/listings/${body.id}`)).status).toBe(404);
    expect((await a.get('/api/listings/mine')).body.listings[0]).toMatchObject({
      rent: 4000,
      status: 'closed',
    });
    expect((await a.delete(`/api/listings/${body.id}`)).status).toBe(200);
  });

  it('validates listing fields', async () => {
    const env = setup();
    const a = await login(env, 'Arif');
    for (const patch of [
      { contactPhone: 'abc' },
      { rent: -1 },
      { type: 'castle' },
      { title: 'x' },
      { availableFrom: '2027-02-30' },
      { buildingId: 999 },
      { owner: 5 },
    ]) {
      expect((await a.post('/api/listings', { ...base, ...patch })).status).toBe(400);
    }
  });

  it('caps active listings per user', async () => {
    const env = setup();
    const a = await login(env, 'Arif');
    for (let i = 0; i < 10; i++) expect((await a.post('/api/listings', base)).status).toBe(201);
    expect((await a.post('/api/listings', base)).status).toBe(400);
  });
});
