import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { userOf } from '../auth/middleware.js';
import { monthOf, todayIn } from '../lib/dates.js';
import { parse, phone, text } from '../lib/validate.js';
import { activeMembership } from '../services/flats.js';

export function meRoutes(ctx: AppContext): Router {
  const r = Router();

  r.get('/', (req, res) => {
    const user = userOf(req);
    const found = activeMembership(ctx.db, user.id);
    let flat = null;
    if (found) {
      const building = ctx.db
        .prepare('SELECT id, name, area FROM buildings WHERE id = ?')
        .get(found.flat.building_id) as { id: number; name: string; area: string };
      const today = todayIn(found.flat.timezone, ctx.now());
      flat = {
        id: found.flat.id,
        name: found.flat.name,
        currency: found.flat.currency,
        role: found.membership.role,
        building,
        today,
        currentMonth: monthOf(today),
        createdMonth: monthOf(found.flat.created_at),
      };
    }
    res.json({ user, flat });
  });

  r.patch('/', (req, res) => {
    const user = userOf(req);
    const body = parse(
      z
        .object({
          name: text(1, 60).optional(),
          phone: z.union([phone, z.literal(''), z.null()]).optional(),
          sharePhone: z.boolean().optional(),
        })
        .strict(),
      req.body,
    );
    const next = {
      name: body.name ?? user.name,
      phone: body.phone === undefined ? user.phone : body.phone || null,
      sharePhone: body.sharePhone ?? user.sharePhone,
    };
    ctx.db
      .prepare('UPDATE users SET name = ?, phone = ?, share_phone = ? WHERE id = ?')
      .run(next.name, next.phone, next.sharePhone ? 1 : 0, user.id);
    res.json({ user: { ...user, ...next } });
  });

  return r;
}
