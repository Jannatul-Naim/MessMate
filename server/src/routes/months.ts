import { Router, type Request } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { addMonths, firstDay, lastDay, monthDates, monthOf } from '../lib/dates.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { amount, dateStr, id, monthStr, parse, text } from '../lib/validate.js';
import { computeLedger } from '../services/ledger.js';
import {
  flatContext,
  isClosed,
  managerFor,
  monthParticipants,
  type FlatContext,
} from '../services/flats.js';

const mealCount = z
  .number()
  .min(0)
  .max(20)
  .refine((n) => Number.isInteger(n * 2), 'must be in steps of 0.5');

interface MonthScope extends FlatContext {
  month: string;
  managerId: number | null;
  canManage: boolean;
}

export function monthRoutes(ctx: AppContext): Router {
  const r = Router();
  const db = ctx.db;

  function scope(req: Request, monthParam: unknown): MonthScope {
    const fc = flatContext(ctx, req);
    const month = parse(monthStr, monthParam);
    const created = monthOf(fc.flat.created_at);
    if (month < created) throw badRequest('Your flat did not exist in that month');
    if (month > addMonths(fc.currentMonth, 12)) throw badRequest('That month is too far ahead');
    const managerId = managerFor(db, fc.flat.id, month, fc.currentMonth);
    const canManage = fc.membership.role === 'admin' || managerId === fc.user.id;
    return { ...fc, month, managerId, canManage };
  }

  /** Scope for writes: month must be open and not beyond next month. */
  function writeScope(req: Request, monthParam: unknown): MonthScope {
    const s = scope(req, monthParam);
    if (s.month > addMonths(s.currentMonth, 1))
      throw badRequest('You can plan at most one month ahead');
    if (isClosed(db, s.flat.id, s.month))
      throw conflict('This month is closed. Ask the admin to reopen it.');
    return s;
  }

  function requireManager(s: MonthScope): void {
    if (!s.canManage)
      throw forbidden("Only this month's meal manager or the flat admin can do that");
  }

  function assertParticipant(s: MonthScope, userId: number): void {
    if (!monthParticipants(db, s.flat.id, s.month).some((p) => p.userId === userId)) {
      throw badRequest('That person is not part of this flat in this month');
    }
  }

  function assertInMonth(s: MonthScope, date: string): void {
    if (monthOf(date) !== s.month) throw badRequest(`Date must be within ${s.month}`);
  }

  r.get('/:month', (req, res) => {
    const s = scope(req, req.params.month);
    const fid = s.flat.id;
    const first = firstDay(s.month);
    const last = lastDay(s.month);
    const participants = monthParticipants(db, fid, s.month);

    const meals = db
      .prepare(
        'SELECT user_id AS userId, date, count FROM meals WHERE flat_id = ? AND date BETWEEN ? AND ? AND count > 0',
      )
      .all(fid, first, last) as { userId: number; date: string; count: number }[];
    const deposits = db
      .prepare(
        `SELECT id, user_id AS userId, date, amount, note, created_by AS createdBy
           FROM deposits WHERE flat_id = ? AND month = ? ORDER BY date DESC, id DESC`,
      )
      .all(fid, s.month) as {
      id: number;
      userId: number;
      date: string;
      amount: number;
      note: string;
      createdBy: number;
    }[];
    const expenses = db
      .prepare(
        `SELECT id, date, category, description, amount, paid_by AS paidBy, created_by AS createdBy
           FROM expenses WHERE flat_id = ? AND month = ? ORDER BY date DESC, id DESC`,
      )
      .all(fid, s.month) as {
      id: number;
      date: string;
      category: 'market' | 'shared';
      description: string;
      amount: number;
      paidBy: number | null;
      createdBy: number;
    }[];
    const market = db
      .prepare(
        'SELECT date, user_id AS userId FROM market_duties WHERE flat_id = ? AND date BETWEEN ? AND ? ORDER BY date',
      )
      .all(fid, first, last);

    const totals = new Map<number, number>();
    for (const m of meals) totals.set(m.userId, (totals.get(m.userId) ?? 0) + m.count);

    const ledger = computeLedger({
      participants: participants.map((p) => ({ userId: p.userId, name: p.name })),
      meals: [...totals].map(([userId, count]) => ({ userId, count })),
      deposits,
      expenses,
    });

    res.json({
      month: s.month,
      today: s.today,
      currency: s.flat.currency,
      closed: isClosed(db, fid, s.month),
      managerId: s.managerId,
      canManage: s.canManage,
      isAdmin: s.membership.role === 'admin',
      participants,
      meals,
      deposits,
      expenses,
      market,
      ledger,
    });
  });

  /** Set meal counts. Members edit their own meals from today on; managers edit anything. */
  r.put('/:month/meals', (req, res) => {
    const s = writeScope(req, req.params.month);
    const { entries } = parse(
      z.object({
        entries: z
          .array(z.object({ userId: id, date: dateStr, count: mealCount }).strict())
          .min(1)
          .max(500),
      }),
      req.body,
    );
    const participants = new Set(monthParticipants(db, s.flat.id, s.month).map((p) => p.userId));
    for (const e of entries) {
      assertInMonth(s, e.date);
      if (!participants.has(e.userId))
        throw badRequest('That person is not part of this flat in this month');
      if (!s.canManage) {
        if (e.userId !== s.user.id) throw forbidden('You can only change your own meals');
        if (e.date < s.today) throw forbidden('Past days can only be changed by the meal manager');
      }
    }
    const upsert = db.prepare(
      `INSERT INTO meals (flat_id, user_id, date, count, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT (flat_id, user_id, date)
       DO UPDATE SET count = excluded.count, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    );
    db.transaction(() => {
      for (const e of entries) upsert.run(s.flat.id, e.userId, e.date, e.count, s.user.id);
    })();
    res.json({ ok: true, updated: entries.length });
  });

  r.post('/:month/deposits', (req, res) => {
    const s = writeScope(req, req.params.month);
    requireManager(s);
    const body = parse(
      z.object({ userId: id, amount, date: dateStr, note: text(0, 120).default('') }).strict(),
      req.body,
    );
    assertInMonth(s, body.date);
    assertParticipant(s, body.userId);
    const info = db
      .prepare(
        'INSERT INTO deposits (flat_id, user_id, month, date, amount, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(s.flat.id, body.userId, s.month, body.date, body.amount, body.note, s.user.id);
    res.status(201).json({ id: Number(info.lastInsertRowid) });
  });

  r.post('/:month/expenses', (req, res) => {
    const s = writeScope(req, req.params.month);
    const body = parse(
      z
        .object({
          date: dateStr,
          category: z.enum(['market', 'shared']),
          description: text(1, 160),
          amount,
          paidBy: id.nullable(),
        })
        .strict(),
      req.body,
    );
    assertInMonth(s, body.date);
    if (!s.canManage && body.paidBy !== s.user.id) {
      throw forbidden('You can only add costs that you paid yourself');
    }
    if (body.paidBy !== null) assertParticipant(s, body.paidBy);
    const info = db
      .prepare(
        `INSERT INTO expenses (flat_id, month, date, category, description, amount, paid_by, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        s.flat.id,
        s.month,
        body.date,
        body.category,
        body.description,
        body.amount,
        body.paidBy,
        s.user.id,
      );
    res.status(201).json({ id: Number(info.lastInsertRowid) });
  });

  /** Assign (or clear) the bazar/market duty for a day. */
  r.put('/:month/market', (req, res) => {
    const s = writeScope(req, req.params.month);
    requireManager(s);
    const body = parse(z.object({ date: dateStr, userId: id.nullable() }).strict(), req.body);
    assertInMonth(s, body.date);
    if (body.userId === null) {
      db.prepare('DELETE FROM market_duties WHERE flat_id = ? AND date = ?').run(
        s.flat.id,
        body.date,
      );
    } else {
      assertParticipant(s, body.userId);
      db.prepare(
        `INSERT INTO market_duties (flat_id, date, user_id) VALUES (?, ?, ?)
         ON CONFLICT (flat_id, date) DO UPDATE SET user_id = excluded.user_id`,
      ).run(s.flat.id, body.date, body.userId);
    }
    res.json({ ok: true });
  });

  /** Fill the market schedule from a date: every N days, members take turns in rotation order. */
  r.post('/:month/market/auto', (req, res) => {
    const s = writeScope(req, req.params.month);
    requireManager(s);
    const body = parse(
      z.object({ everyDays: z.number().int().min(1).max(15), fromDate: dateStr }).strict(),
      req.body,
    );
    assertInMonth(s, body.fromDate);
    const members = monthParticipants(db, s.flat.id, s.month).filter((p) => p.active);
    if (members.length === 0) throw badRequest('No members to assign');
    const dates = monthDates(s.month).filter((d) => d >= body.fromDate);
    db.transaction(() => {
      db.prepare('DELETE FROM market_duties WHERE flat_id = ? AND date >= ? AND date <= ?').run(
        s.flat.id,
        body.fromDate,
        lastDay(s.month),
      );
      const ins = db.prepare('INSERT INTO market_duties (flat_id, date, user_id) VALUES (?, ?, ?)');
      let turn = 0;
      for (let i = 0; i < dates.length; i += body.everyDays) {
        ins.run(s.flat.id, dates[i], members[turn % members.length]!.userId);
        turn++;
      }
    })();
    res.json({ ok: true });
  });

  r.post('/:month/close', (req, res) => {
    const s = writeScope(req, req.params.month);
    requireManager(s);
    if (s.month > s.currentMonth) throw badRequest('A future month cannot be closed');
    db.prepare('INSERT INTO closed_months (flat_id, month, closed_by) VALUES (?, ?, ?)').run(
      s.flat.id,
      s.month,
      s.user.id,
    );
    res.json({ ok: true });
  });

  r.post('/:month/reopen', (req, res) => {
    const s = scope(req, req.params.month);
    if (s.membership.role !== 'admin') throw forbidden('Only the flat admin can reopen a month');
    db.prepare('DELETE FROM closed_months WHERE flat_id = ? AND month = ?').run(s.flat.id, s.month);
    res.json({ ok: true });
  });

  return r;
}

/** Deleting individual entries (looked up within the caller's own flat only). */
export function entryRoutes(ctx: AppContext): Router {
  const r = Router();
  const db = ctx.db;

  for (const table of ['deposits', 'expenses'] as const) {
    r.delete(`/${table}/:id`, (req, res) => {
      const fc = flatContext(ctx, req);
      const entryId = parse(id, req.params.id);
      const row = db
        .prepare(`SELECT month, created_by FROM ${table} WHERE id = ? AND flat_id = ?`)
        .get(entryId, fc.flat.id) as { month: string; created_by: number | null } | undefined;
      if (!row) throw notFound('Entry not found');
      if (isClosed(db, fc.flat.id, row.month)) throw conflict('This month is closed');
      const managerId = managerFor(db, fc.flat.id, row.month, fc.currentMonth);
      const canManage = fc.membership.role === 'admin' || managerId === fc.user.id;
      const ownExpense = table === 'expenses' && row.created_by === fc.user.id;
      if (!canManage && !ownExpense) throw forbidden('You cannot delete this entry');
      db.prepare(`DELETE FROM ${table} WHERE id = ? AND flat_id = ?`).run(entryId, fc.flat.id);
      res.json({ ok: true });
    });
  }

  return r;
}
