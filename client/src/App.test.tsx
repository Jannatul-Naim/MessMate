import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AppRoutes } from './App';
import { AuthProvider } from './lib/auth';
import type { Me, MonthData } from './lib/types';
import { mockApi } from './test/mockApi';

const user = {
  id: 1,
  email: 'a@x.com',
  name: 'Arif Khan',
  avatarUrl: null,
  phone: null,
  sharePhone: false,
};
const flat = {
  id: 1,
  name: 'Flat 4B',
  currency: '৳',
  role: 'admin' as const,
  building: { id: 1, name: 'Rose Villa', area: 'Dhanmondi' },
  today: '2026-12-15',
  currentMonth: '2026-12',
  createdMonth: '2026-11',
};

function month(overrides: Partial<MonthData> = {}): MonthData {
  return {
    month: '2026-12',
    today: '2026-12-15',
    currency: '৳',
    closed: false,
    managerId: 2,
    canManage: false,
    isAdmin: false,
    participants: [
      { userId: 1, name: 'Arif Khan', avatarUrl: null, active: true },
      { userId: 2, name: 'Bappy Roy', avatarUrl: null, active: true },
    ],
    meals: [{ userId: 1, date: '2026-12-15', count: 2 }],
    deposits: [],
    expenses: [],
    market: [{ date: '2026-12-17', userId: 1 }],
    ledger: {
      totalMeals: 30,
      marketCost: 300000,
      sharedCost: 0,
      mealRate: 10000,
      totalDeposits: 200000,
      fundSpent: 300000,
      cashInHand: -100000,
      members: [
        {
          userId: 1,
          name: 'Arif Khan',
          meals: 20,
          mealCost: 200000,
          sharedCost: 0,
          deposits: 100000,
          paidOutOfPocket: 0,
          totalCost: 200000,
          balance: -100000,
        },
        {
          userId: 2,
          name: 'Bappy Roy',
          meals: 10,
          mealCost: 100000,
          sharedCost: 0,
          deposits: 100000,
          paidOutOfPocket: 0,
          totalCost: 100000,
          balance: 0,
        },
      ],
    },
    ...overrides,
  };
}

function renderAt(path: string) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe('App routing', () => {
  it('sends signed-out visitors to the login page', async () => {
    mockApi({
      'GET /me': () => ({ status: 401, body: { error: 'Please sign in' } }),
      'GET /auth/config': () => ({ body: { googleClientId: null, devLogin: true } }),
    });
    renderAt('/meals');
    expect(await screen.findByRole('heading', { name: 'MessMate' })).toBeInTheDocument();
    expect(await screen.findByText(/Developer sign-in/)).toBeInTheDocument();
  });

  it('sends users without a flat to setup', async () => {
    mockApi({ 'GET /me': () => ({ body: { user, flat: null } satisfies Me }) });
    renderAt('/');
    expect(await screen.findByRole('heading', { name: 'Join your flat' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Create a new flat' })).toBeInTheDocument();
  });

  it('joins a flat with an invite code and sends the CSRF header', async () => {
    let joined = false;
    const { calls } = mockApi({
      'GET /me': () => ({ body: { user, flat: joined ? flat : null } }),
      'POST /flat/join': () => {
        joined = true;
        return { body: { flatId: 1 } };
      },
      'GET /flat/months/2026-12': () => ({ body: month() }),
      'GET /flat/notices': () => ({ body: { notices: [] } }),
    });
    renderAt('/setup');
    await userEvent.type(await screen.findByLabelText('Invite code'), 'abcd-2345');
    await userEvent.click(screen.getByRole('button', { name: 'Join' }));
    expect(await screen.findByRole('heading', { name: 'Hi, Arif' })).toBeInTheDocument();
    const join = calls.find((c) => c.path === '/flat/join')!;
    expect(join.body).toEqual({ code: 'abcd-2345' });
    expect(join.headers['X-Requested-With']).toBe('messmate');
  });
});

describe('Home', () => {
  it('shows the month at a glance', async () => {
    mockApi({
      'GET /me': () => ({ body: { user, flat } }),
      'GET /flat/months/2026-12': () => ({ body: month() }),
      'GET /flat/notices': () => ({
        body: {
          notices: [
            {
              id: 1,
              body: 'Gas bill due Friday',
              createdAt: '2026-12-14 10:00:00',
              userId: 2,
              author: 'Bappy Roy',
            },
          ],
        },
      }),
    });
    renderAt('/');
    expect(await screen.findByText('Bappy Roy', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText('I owe')).toBeInTheDocument();
    expect(screen.getByText('Your next bazar day: Thu, 17 Dec')).toBeInTheDocument();
    expect(screen.getByText('Gas bill due Friday')).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(3);
  });

  it("updates today's meals optimistically and saves them", async () => {
    let saved: unknown;
    mockApi({
      'GET /me': () => ({ body: { user, flat } }),
      'GET /flat/months/2026-12': () => ({ body: month() }),
      'GET /flat/notices': () => ({ body: { notices: [] } }),
      'PUT /flat/months/2026-12/meals': (body) => {
        saved = body;
        return { body: { ok: true } };
      },
    });
    renderAt('/');
    const inc = await screen.findByRole('button', { name: 'Increase meals on Tue, 15 Dec' });
    await userEvent.click(inc);
    expect(saved).toEqual({ entries: [{ userId: 1, date: '2026-12-15', count: 2.5 }] });
  });
});

describe('Meals', () => {
  it('lets members edit only their own meals from today', async () => {
    mockApi({
      'GET /me': () => ({ body: { user, flat } }),
      'GET /flat/months/2026-12': () => ({ body: month() }),
    });
    renderAt('/meals');
    const mine = await screen.findByRole('group', { name: 'meals for Arif Khan on Tue, 15 Dec' });
    const theirs = screen.getByRole('group', { name: 'meals for Bappy Roy on Tue, 15 Dec' });
    expect(within(mine).getByRole('button', { name: /Increase/ })).toBeEnabled();
    expect(within(theirs).getByRole('button', { name: /Increase/ })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Previous day' }));
    const pastMine = screen.getByRole('group', { name: 'meals for Arif Khan on Mon, 14 Dec' });
    expect(within(pastMine).getByRole('button', { name: /Increase/ })).toBeDisabled();
  });
});
