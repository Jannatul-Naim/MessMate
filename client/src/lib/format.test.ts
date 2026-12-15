import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  dayLabel,
  initials,
  meals,
  money,
  monthDates,
  monthLabel,
  parseMoney,
} from './format';

describe('format', () => {
  it('formats money from minor units', () => {
    expect(money(0)).toBe('৳0');
    expect(money(123450)).toBe('৳1,234.50');
    expect(money(10000000)).toBe('৳1,00,000');
    expect(money(-2550, '$')).toBe('-$25.50');
  });

  it('parses typed amounts safely', () => {
    expect(parseMoney('250')).toBe(25000);
    expect(parseMoney(' 99.5 ')).toBe(9950);
    expect(parseMoney('1,200.75')).toBe(120075);
    expect(parseMoney('0')).toBeNull();
    expect(parseMoney('-5')).toBeNull();
    expect(parseMoney('12.345')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney('')).toBeNull();
  });

  it('handles months and days', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(monthLabel('2026-12')).toBe('Dec 2026');
    expect(monthDates('2028-02')).toHaveLength(29);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(dayLabel('2026-12-15')).toBe('Tue, 15 Dec');
  });

  it('formats meals and initials', () => {
    expect(meals(2)).toBe('2');
    expect(meals(2.5)).toBe('2.5');
    expect(initials('Arif Hasan Khan')).toBe('AK');
    expect(initials('rafi')).toBe('R');
  });
});
