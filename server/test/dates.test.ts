import { describe, expect, it } from 'vitest';
import {
  addMonths,
  daysInMonth,
  isDate,
  isMonth,
  isValidTimeZone,
  monthDates,
  monthsBetween,
  todayIn,
} from '../src/lib/dates.js';

describe('dates', () => {
  it('validates months and dates', () => {
    expect(isMonth('2026-12')).toBe(true);
    expect(isMonth('2026-13')).toBe(false);
    expect(isMonth('26-12')).toBe(false);
    expect(isDate('2026-02-28')).toBe(true);
    expect(isDate('2026-02-29')).toBe(false);
    expect(isDate('2028-02-29')).toBe(true);
    expect(isDate('2026-04-31')).toBe(false);
    expect(isDate('2026-1-01')).toBe(false);
  });

  it('does month arithmetic across years', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-05', 25)).toBe('2028-06');
    expect(monthsBetween('2026-11', '2027-02')).toBe(3);
    expect(daysInMonth('2026-02')).toBe(28);
    expect(monthDates('2026-04')).toHaveLength(30);
    expect(monthDates('2026-04')[0]).toBe('2026-04-01');
  });

  it('computes today in a time zone', () => {
    const t = new Date('2026-12-31T20:00:00Z');
    expect(todayIn('UTC', t)).toBe('2026-12-31');
    expect(todayIn('Asia/Dhaka', t)).toBe('2027-01-01'); // UTC+6
    expect(isValidTimeZone('Asia/Dhaka')).toBe(true);
    expect(isValidTimeZone('Mars/Base')).toBe(false);
  });
});
