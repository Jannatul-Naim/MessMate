import type { Request } from 'express';
import type { AppContext } from '../context.js';
import type { DB } from '../db/index.js';
import { userOf } from '../auth/middleware.js';
import type { SessionUser } from '../auth/session.js';
import { addMonths, firstDay, lastDay, monthOf, monthsBetween, todayIn } from '../lib/dates.js';
import { forbidden, HttpError } from '../lib/errors.js';

export interface FlatRow {
  id: number;
  building_id: number;
  name: string;
  invite_code: string;
  currency: string;
  timezone: string;
  created_at: string;
}

export interface MembershipRow {
  id: number;
  flat_id: number;
  user_id: number;
  role: 'admin' | 'member';
  rotation_order: number;
  joined_at: string;
  left_at: string | null;
}

export interface MemberInfo {
  userId: number;
  name: string;
  avatarUrl: string | null;
  phone: string | null;
  role: 'admin' | 'member';
  rotationOrder: number;
  joinedAt: string;
}

export interface FlatContext {
  user: SessionUser;
  flat: FlatRow;
  membership: MembershipRow;
  today: string;
  currentMonth: string;
}

export function activeMembership(
  db: DB,
  userId: number,
): { membership: MembershipRow; flat: FlatRow } | null {
  const membership = db
    .prepare('SELECT * FROM memberships WHERE user_id = ? AND left_at IS NULL')
    .get(userId) as MembershipRow | undefined;
  if (!membership) return null;
  const flat = db.prepare('SELECT * FROM flats WHERE id = ?').get(membership.flat_id) as FlatRow;
  return { membership, flat };
}

/** Resolves the signed-in user's flat. All /api/flat routes are scoped through this. */
export function flatContext(ctx: AppContext, req: Request): FlatContext {
  const user = userOf(req);
  const found = activeMembership(ctx.db, user.id);
  if (!found) throw new HttpError(409, 'You have not joined a flat yet', 'no_flat');
  const today = todayIn(found.flat.timezone, ctx.now());
  return { user, ...found, today, currentMonth: monthOf(today) };
}

export function requireAdmin(fc: FlatContext): void {
  if (fc.membership.role !== 'admin') throw forbidden('Only the flat admin can do that');
}

export function activeMembers(db: DB, flatId: number): MemberInfo[] {
  const rows = db
    .prepare(
      `SELECT m.user_id, u.name, u.avatar_url, u.phone, m.role, m.rotation_order, m.joined_at
         FROM memberships m JOIN users u ON u.id = m.user_id
        WHERE m.flat_id = ? AND m.left_at IS NULL
        ORDER BY m.rotation_order, m.id`,
    )
    .all(flatId) as {
    user_id: number;
    name: string;
    avatar_url: string | null;
    phone: string | null;
    role: 'admin' | 'member';
    rotation_order: number;
    joined_at: string;
  }[];
  return rows.map((r) => ({
    userId: r.user_id,
    name: r.name,
    avatarUrl: r.avatar_url,
    phone: r.phone,
    role: r.role,
    rotationOrder: r.rotation_order,
    joinedAt: r.joined_at,
  }));
}

export interface Participant {
  userId: number;
  name: string;
  avatarUrl: string | null;
  active: boolean;
}

/**
 * Everyone who belongs in a month's accounts: members whose stay overlaps the
 * month, plus anyone who has data recorded in it (so nothing is ever dropped).
 */
export function monthParticipants(db: DB, flatId: number, month: string): Participant[] {
  const rows = db
    .prepare(
      `WITH ids AS (
         SELECT user_id FROM memberships
          WHERE flat_id = @flat AND joined_at <= @last AND (left_at IS NULL OR left_at >= @first)
         UNION SELECT user_id FROM meals WHERE flat_id = @flat AND date BETWEEN @first AND @last
         UNION SELECT user_id FROM deposits WHERE flat_id = @flat AND month = @month
         UNION SELECT paid_by FROM expenses WHERE flat_id = @flat AND month = @month AND paid_by IS NOT NULL
       )
       SELECT u.id, u.name, u.avatar_url,
              (SELECT rotation_order FROM memberships a
                WHERE a.flat_id = @flat AND a.user_id = u.id AND a.left_at IS NULL) AS active_order
         FROM ids JOIN users u ON u.id = ids.user_id
        ORDER BY active_order IS NULL, active_order, u.name`,
    )
    .all({ flat: flatId, month, first: firstDay(month), last: lastDay(month) }) as {
    id: number;
    name: string;
    avatar_url: string | null;
    active_order: number | null;
  }[];
  return rows.map((r) => ({
    userId: r.id,
    name: r.name,
    avatarUrl: r.avatar_url,
    active: r.active_order !== null,
  }));
}

/**
 * The meal manager of a month. Managers rotate monthly in the flat's rotation
 * order. Assignments for past and current months are stored (so history never
 * changes when people join or leave); future months are a preview.
 */
export function managerFor(
  db: DB,
  flatId: number,
  month: string,
  currentMonth: string,
): number | null {
  const existing = db
    .prepare('SELECT user_id FROM month_managers WHERE flat_id = ? AND month = ?')
    .get(flatId, month) as { user_id: number } | undefined;
  if (existing) return existing.user_id;

  const members = activeMembers(db, flatId);
  if (members.length === 0) return null;

  const n = members.length;
  const indexOf = (uid: number) => members.findIndex((m) => m.userId === uid);
  let userId = members[0]!.userId;
  const prev = db
    .prepare(
      `SELECT month, user_id FROM month_managers WHERE flat_id = ? AND month < ?
        ORDER BY month DESC LIMIT 1`,
    )
    .get(flatId, month) as { month: string; user_id: number } | undefined;
  const next = db
    .prepare(
      `SELECT month, user_id FROM month_managers WHERE flat_id = ? AND month > ?
        ORDER BY month ASC LIMIT 1`,
    )
    .get(flatId, month) as { month: string; user_id: number } | undefined;
  if (prev && indexOf(prev.user_id) >= 0) {
    // Continue the circle from the last stored manager.
    const steps = monthsBetween(prev.month, month);
    userId = members[(indexOf(prev.user_id) + steps) % n]!.userId;
  } else if (next && indexOf(next.user_id) >= 0) {
    // Back-fill an older month so the circle still lines up with later months.
    const steps = monthsBetween(month, next.month);
    userId = members[(((indexOf(next.user_id) - steps) % n) + n) % n]!.userId;
  }

  if (month <= currentMonth) {
    db.prepare(
      'INSERT OR IGNORE INTO month_managers (flat_id, month, user_id) VALUES (?, ?, ?)',
    ).run(flatId, month, userId);
  }
  return userId;
}

/** Managers for `count` months starting at `fromMonth` (future months are previews). */
export function managerSchedule(
  db: DB,
  flatId: number,
  fromMonth: string,
  count: number,
  currentMonth: string,
): { month: string; userId: number | null }[] {
  return Array.from({ length: count }, (_, i) => {
    const month = addMonths(fromMonth, i);
    return { month, userId: managerFor(db, flatId, month, currentMonth) };
  });
}

export function isClosed(db: DB, flatId: number, month: string): boolean {
  return !!db
    .prepare('SELECT 1 FROM closed_months WHERE flat_id = ? AND month = ?')
    .get(flatId, month);
}

export function nextRotationOrder(db: DB, flatId: number): number {
  const row = db
    .prepare(
      'SELECT COALESCE(MAX(rotation_order), 0) + 1 AS n FROM memberships WHERE flat_id = ? AND left_at IS NULL',
    )
    .get(flatId) as { n: number };
  return row.n;
}
