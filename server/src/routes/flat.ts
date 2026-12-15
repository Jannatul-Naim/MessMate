import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import type { DB } from '../db/index.js';
import { userOf } from '../auth/middleware.js';
import { inviteCode } from '../lib/crypto.js';
import { addMonths, isValidTimeZone, monthOf, todayIn } from '../lib/dates.js';
import { badRequest, conflict, HttpError, notFound } from '../lib/errors.js';
import { id, monthStr, parse, text } from '../lib/validate.js';
import {
  activeMembers,
  activeMembership,
  flatContext,
  managerSchedule,
  nextRotationOrder,
  requireAdmin,
  type FlatRow,
} from '../services/flats.js';

const isUniqueViolation = (e: unknown) =>
  e instanceof Error && 'code' in e && String(e.code).startsWith('SQLITE_CONSTRAINT_UNIQUE');

/** Ends a membership: future meals/market duties are removed; admin is handed over. */
function endMembership(db: DB, flat: FlatRow, userId: number, today: string): void {
  db.transaction(() => {
    const m = db
      .prepare(
        'SELECT id, role FROM memberships WHERE flat_id = ? AND user_id = ? AND left_at IS NULL',
      )
      .get(flat.id, userId) as { id: number; role: string } | undefined;
    if (!m) throw notFound('Member not found');
    db.prepare("UPDATE memberships SET left_at = ?, role = 'member' WHERE id = ?").run(today, m.id);
    db.prepare('DELETE FROM meals WHERE flat_id = ? AND user_id = ? AND date > ?').run(
      flat.id,
      userId,
      today,
    );
    db.prepare('DELETE FROM market_duties WHERE flat_id = ? AND user_id = ? AND date > ?').run(
      flat.id,
      userId,
      today,
    );
    // Future manager assignments for the leaver are dropped so the rotation recomputes.
    db.prepare('DELETE FROM month_managers WHERE flat_id = ? AND user_id = ? AND month > ?').run(
      flat.id,
      userId,
      monthOf(today),
    );
    if (m.role === 'admin') {
      const next = db
        .prepare(
          'SELECT id FROM memberships WHERE flat_id = ? AND left_at IS NULL ORDER BY joined_at, id LIMIT 1',
        )
        .get(flat.id) as { id: number } | undefined;
      if (next) db.prepare("UPDATE memberships SET role = 'admin' WHERE id = ?").run(next.id);
    }
  })();
}

export function flatRoutes(ctx: AppContext): Router {
  const r = Router();
  const db = ctx.db;

  /** Create a flat (in an existing or new building) and become its admin. */
  r.post('/flats', (req, res) => {
    const user = userOf(req);
    const body = parse(
      z
        .object({
          name: text(1, 40),
          buildingId: id.optional(),
          building: z
            .object({ name: text(2, 80), address: text(3, 200), area: text(2, 60) })
            .strict()
            .optional(),
        })
        .strict()
        .refine((b) => !!b.buildingId !== !!b.building, 'Choose a building or add a new one'),
      req.body,
    );
    if (activeMembership(db, user.id))
      throw conflict('You already belong to a flat. Leave it first.');

    const created = db.transaction(() => {
      let buildingId = body.buildingId;
      if (buildingId) {
        if (!db.prepare('SELECT 1 FROM buildings WHERE id = ?').get(buildingId)) {
          throw notFound('Building not found');
        }
      } else {
        const b = body.building!;
        buildingId = Number(
          db
            .prepare('INSERT INTO buildings (name, address, area, created_by) VALUES (?, ?, ?, ?)')
            .run(b.name, b.address, b.area, user.id).lastInsertRowid,
        );
      }
      const flatId = Number(
        db
          .prepare('INSERT INTO flats (building_id, name, invite_code) VALUES (?, ?, ?)')
          .run(buildingId, body.name, inviteCode()).lastInsertRowid,
      );
      const flat = db.prepare('SELECT * FROM flats WHERE id = ?').get(flatId) as FlatRow;
      db.prepare(
        `INSERT INTO memberships (flat_id, user_id, role, rotation_order, joined_at)
         VALUES (?, ?, 'admin', 1, ?)`,
      ).run(flatId, user.id, todayIn(flat.timezone, ctx.now()));
      return flatId;
    });

    try {
      res.status(201).json({ flatId: created() });
    } catch (e) {
      if (isUniqueViolation(e))
        throw conflict('A flat with that name already exists in this building');
      throw e;
    }
  });

  r.get('/flat', (req, res) => {
    const fc = flatContext(ctx, req);
    const building = db
      .prepare('SELECT id, name, address, area FROM buildings WHERE id = ?')
      .get(fc.flat.building_id);
    res.json({
      flat: {
        id: fc.flat.id,
        name: fc.flat.name,
        currency: fc.flat.currency,
        timezone: fc.flat.timezone,
        inviteCode: fc.flat.invite_code,
        createdMonth: monthOf(fc.flat.created_at),
      },
      building,
      role: fc.membership.role,
      today: fc.today,
      currentMonth: fc.currentMonth,
      members: activeMembers(db, fc.flat.id),
      managers: managerSchedule(
        db,
        fc.flat.id,
        // Show last month too, unless the flat did not exist yet.
        [addMonths(fc.currentMonth, -1), monthOf(fc.flat.created_at)].sort()[1]!,
        6,
        fc.currentMonth,
      ),
    });
  });

  r.patch('/flat', (req, res) => {
    const fc = flatContext(ctx, req);
    requireAdmin(fc);
    const body = parse(
      z
        .object({
          name: text(1, 40).optional(),
          currency: text(1, 5).optional(),
          timezone: z.string().refine(isValidTimeZone, 'must be a valid time zone').optional(),
        })
        .strict(),
      req.body,
    );
    try {
      db.prepare('UPDATE flats SET name = ?, currency = ?, timezone = ? WHERE id = ?').run(
        body.name ?? fc.flat.name,
        body.currency ?? fc.flat.currency,
        body.timezone ?? fc.flat.timezone,
        fc.flat.id,
      );
    } catch (e) {
      if (isUniqueViolation(e))
        throw conflict('A flat with that name already exists in this building');
      throw e;
    }
    res.json({ ok: true });
  });

  r.post('/flat/join', (req, res) => {
    const user = userOf(req);
    const { code } = parse(
      z.object({
        code: z
          .string()
          .transform((s) => s.toUpperCase().replace(/[^A-Z0-9]/g, ''))
          .pipe(z.string().length(8, 'Invite codes have 8 letters/numbers')),
      }),
      req.body,
    );
    const formatted = `${code.slice(0, 4)}-${code.slice(4)}`;
    const flat = db.prepare('SELECT * FROM flats WHERE invite_code = ?').get(formatted) as
      FlatRow | undefined;
    if (!flat) throw notFound('No flat found with that invite code');
    if (activeMembership(db, user.id))
      throw conflict('You already belong to a flat. Leave it first.');
    try {
      db.prepare(
        `INSERT INTO memberships (flat_id, user_id, role, rotation_order, joined_at)
         VALUES (?, ?, 'member', ?, ?)`,
      ).run(flat.id, user.id, nextRotationOrder(db, flat.id), todayIn(flat.timezone, ctx.now()));
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict('You already belong to a flat. Leave it first.');
      throw e;
    }
    res.json({ flatId: flat.id });
  });

  r.post('/flat/leave', (req, res) => {
    const fc = flatContext(ctx, req);
    endMembership(db, fc.flat, fc.user.id, fc.today);
    res.json({ ok: true });
  });

  r.post('/flat/invite/regenerate', (req, res) => {
    const fc = flatContext(ctx, req);
    requireAdmin(fc);
    const code = inviteCode();
    db.prepare('UPDATE flats SET invite_code = ? WHERE id = ?').run(code, fc.flat.id);
    res.json({ inviteCode: code });
  });

  r.delete('/flat/members/:userId', (req, res) => {
    const fc = flatContext(ctx, req);
    requireAdmin(fc);
    const userId = parse(id, req.params.userId);
    if (userId === fc.user.id) throw badRequest('Use "Leave flat" to remove yourself');
    endMembership(db, fc.flat, userId, fc.today);
    res.json({ ok: true });
  });

  r.put('/flat/rotation', (req, res) => {
    const fc = flatContext(ctx, req);
    requireAdmin(fc);
    const { userIds } = parse(z.object({ userIds: z.array(id).min(1).max(50) }), req.body);
    const members = activeMembers(db, fc.flat.id);
    const current = new Set(members.map((m) => m.userId));
    if (
      userIds.length !== current.size ||
      new Set(userIds).size !== userIds.length ||
      !userIds.every((u) => current.has(u))
    ) {
      throw badRequest('The rotation must list every current member exactly once');
    }
    const stmt = db.prepare(
      'UPDATE memberships SET rotation_order = ? WHERE flat_id = ? AND user_id = ? AND left_at IS NULL',
    );
    db.transaction(() => {
      userIds.forEach((u, i) => stmt.run(i + 1, fc.flat.id, u));
      // Future previews follow the new order.
      db.prepare('DELETE FROM month_managers WHERE flat_id = ? AND month > ?').run(
        fc.flat.id,
        fc.currentMonth,
      );
    })();
    res.json({ ok: true });
  });

  /** Admin override of a month's manager (current or future months only). */
  r.put('/flat/managers/:month', (req, res) => {
    const fc = flatContext(ctx, req);
    requireAdmin(fc);
    const month = parse(monthStr, req.params.month);
    const { userId } = parse(z.object({ userId: id }), req.body);
    if (month < fc.currentMonth) throw badRequest('Past months cannot be changed');
    if (month > addMonths(fc.currentMonth, 12)) throw badRequest('That month is too far ahead');
    if (!activeMembers(db, fc.flat.id).some((m) => m.userId === userId)) {
      throw badRequest('The manager must be a current member');
    }
    db.prepare(
      `INSERT INTO month_managers (flat_id, month, user_id) VALUES (?, ?, ?)
       ON CONFLICT (flat_id, month) DO UPDATE SET user_id = excluded.user_id`,
    ).run(fc.flat.id, month, userId);
    res.json({ ok: true });
  });

  r.post('/flat/admin', (req, res) => {
    const fc = flatContext(ctx, req);
    requireAdmin(fc);
    const { userId } = parse(z.object({ userId: id }), req.body);
    if (userId === fc.user.id) throw badRequest('You are already the admin');
    const target = db
      .prepare('SELECT id FROM memberships WHERE flat_id = ? AND user_id = ? AND left_at IS NULL')
      .get(fc.flat.id, userId) as { id: number } | undefined;
    if (!target) throw new HttpError(404, 'Member not found', 'not_found');
    db.transaction(() => {
      db.prepare("UPDATE memberships SET role = 'admin' WHERE id = ?").run(target.id);
      db.prepare("UPDATE memberships SET role = 'member' WHERE id = ?").run(fc.membership.id);
    })();
    res.json({ ok: true });
  });

  return r;
}
