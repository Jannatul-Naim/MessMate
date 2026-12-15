import { z } from 'zod';
import { badRequest } from './errors.js';
import { isDate, isMonth } from './dates.js';

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue?.path.length ? `${issue.path.join('.')}: ` : '';
    throw badRequest(`${where}${issue?.message ?? 'Invalid input'}`);
  }
  return result.data;
}

/** Trimmed text with collapsed control characters. */
export const text = (min: number, max: number) =>
  z
    .string()
    // Strip ASCII control characters (keeps \t, \n, \r).
    // eslint-disable-next-line no-control-regex
    .transform((s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim())
    .pipe(
      z
        .string()
        .min(min, min <= 1 ? 'is required' : `must be at least ${min} characters`)
        .max(max, `must be at most ${max} characters`),
    );

export const monthStr = z.string().refine(isMonth, 'must be a month like 2026-01');
export const dateStr = z.string().refine(isDate, 'must be a date like 2026-01-31');
export const id = z.coerce.number().int().positive();
export const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9 -]{6,20}$/, 'must be a valid phone number');

/** Money in minor units (paisa / cents). Max 1 crore. */
export const amount = z
  .number()
  .int('must be a whole number of paisa')
  .positive()
  .max(1_000_000_000);
