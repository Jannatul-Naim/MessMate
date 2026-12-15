/**
 * Pure month-end mess accounting. All money values are integers in minor units
 * (paisa). No I/O here so it is easy to unit test.
 *
 * Rules
 *  - Meal rate = total market (bazar) cost / total meals of the month.
 *  - Each member's meal cost = their meals x meal rate.
 *  - "Shared" costs (rent share, gas, internet, maid...) are split equally among participants.
 *  - A member's credit = deposits given to the mess fund + bills they paid from their own pocket.
 *  - Balance = credit - (meal cost + shared cost). Positive: mess owes them; negative: they owe.
 */

export interface LedgerParticipant {
  userId: number;
  name: string;
}

export interface LedgerInput {
  participants: LedgerParticipant[];
  meals: { userId: number; count: number }[];
  deposits: { userId: number; amount: number }[];
  expenses: { category: 'market' | 'shared'; amount: number; paidBy: number | null }[];
}

export interface MemberLedger {
  userId: number;
  name: string;
  meals: number;
  mealCost: number;
  sharedCost: number;
  deposits: number;
  paidOutOfPocket: number;
  totalCost: number;
  balance: number;
}

export interface Ledger {
  totalMeals: number;
  marketCost: number;
  sharedCost: number;
  /** Cost of one meal in minor units (not rounded). */
  mealRate: number;
  totalDeposits: number;
  /** Expenses paid out of the mess fund (not by a member personally). */
  fundSpent: number;
  /** Money the manager should be holding: deposits - fund spending. */
  cashInHand: number;
  members: MemberLedger[];
}

/** Rounds meals to half-meal precision to avoid float noise (0.1 + 0.2). */
const roundMeals = (n: number) => Math.round(n * 2) / 2;

export function computeLedger(input: LedgerInput): Ledger {
  const byUser = new Map<number, MemberLedger>();
  const ensure = (userId: number, name = 'Former member') => {
    let m = byUser.get(userId);
    if (!m) {
      m = {
        userId,
        name,
        meals: 0,
        mealCost: 0,
        sharedCost: 0,
        deposits: 0,
        paidOutOfPocket: 0,
        totalCost: 0,
        balance: 0,
      };
      byUser.set(userId, m);
    }
    return m;
  };

  for (const p of input.participants) ensure(p.userId, p.name);
  for (const meal of input.meals) ensure(meal.userId).meals += meal.count;
  for (const d of input.deposits) ensure(d.userId).deposits += d.amount;

  let marketCost = 0;
  let sharedCost = 0;
  let fundSpent = 0;
  for (const e of input.expenses) {
    if (e.category === 'market') marketCost += e.amount;
    else sharedCost += e.amount;
    if (e.paidBy === null) fundSpent += e.amount;
    else ensure(e.paidBy).paidOutOfPocket += e.amount;
  }

  const members = [...byUser.values()];
  for (const m of members) m.meals = roundMeals(m.meals);
  const totalMeals = roundMeals(members.reduce((s, m) => s + m.meals, 0));
  const mealRate = totalMeals > 0 ? marketCost / totalMeals : 0;
  const sharedPerHead = members.length > 0 ? sharedCost / members.length : 0;
  const totalDeposits = members.reduce((s, m) => s + m.deposits, 0);

  for (const m of members) {
    m.mealCost = Math.round(m.meals * mealRate);
    m.sharedCost = Math.round(sharedPerHead);
    m.totalCost = m.mealCost + m.sharedCost;
    m.balance = m.deposits + m.paidOutOfPocket - m.totalCost;
  }

  return {
    totalMeals,
    marketCost,
    sharedCost,
    mealRate,
    totalDeposits,
    fundSpent,
    cashInHand: totalDeposits - fundSpent,
    members,
  };
}
