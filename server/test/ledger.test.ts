import { describe, expect, it } from 'vitest';
import { computeLedger } from '../src/services/ledger.js';

const people = [
  { userId: 1, name: 'A' },
  { userId: 2, name: 'B' },
  { userId: 3, name: 'C' },
];

describe('computeLedger', () => {
  it('splits market cost by meals and shared cost equally', () => {
    const l = computeLedger({
      participants: people,
      meals: [
        { userId: 1, count: 60 },
        { userId: 2, count: 30 },
        { userId: 3, count: 10 },
      ],
      deposits: [
        { userId: 1, amount: 300000 },
        { userId: 2, amount: 200000 },
      ],
      expenses: [
        { category: 'market', amount: 500000, paidBy: null },
        { category: 'shared', amount: 90000, paidBy: 3 },
      ],
    });
    expect(l.totalMeals).toBe(100);
    expect(l.mealRate).toBe(5000);
    expect(l.marketCost).toBe(500000);
    expect(l.sharedCost).toBe(90000);
    expect(l.fundSpent).toBe(500000);
    expect(l.cashInHand).toBe(0);
    const [a, b, c] = l.members;
    expect(a).toMatchObject({ mealCost: 300000, sharedCost: 30000, balance: -30000 });
    expect(b).toMatchObject({ mealCost: 150000, sharedCost: 30000, balance: 20000 });
    expect(c).toMatchObject({
      mealCost: 50000,
      sharedCost: 30000,
      paidOutOfPocket: 90000,
      balance: 10000,
    });
    // Balances add up to the money the manager holds.
    expect(l.members.reduce((s, m) => s + m.balance, 0)).toBe(l.cashInHand);
  });

  it('handles a month with no meals', () => {
    const l = computeLedger({
      participants: people,
      meals: [],
      deposits: [],
      expenses: [{ category: 'market', amount: 1000, paidBy: 1 }],
    });
    expect(l.mealRate).toBe(0);
    expect(l.members[0]!.balance).toBe(1000);
  });

  it('avoids floating point noise with half meals', () => {
    const l = computeLedger({
      participants: [people[0]!],
      meals: [{ userId: 1, count: 0.1 + 0.2 + 0.2 }],
      deposits: [],
      expenses: [],
    });
    expect(l.totalMeals).toBe(0.5);
  });

  it('includes people with data who are not in the participant list', () => {
    const l = computeLedger({
      participants: [people[0]!],
      meals: [{ userId: 9, count: 2 }],
      deposits: [],
      expenses: [{ category: 'market', amount: 200, paidBy: null }],
    });
    expect(l.members.map((m) => m.userId)).toEqual([1, 9]);
    expect(l.members[1]).toMatchObject({ name: 'Former member', mealCost: 200 });
  });

  it('returns no members for an empty input', () => {
    const l = computeLedger({ participants: [], meals: [], deposits: [], expenses: [] });
    expect(l.members).toEqual([]);
    expect(l.cashInHand).toBe(0);
  });
});
