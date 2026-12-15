import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { forbidden, notFound } from '../lib/errors.js';
import { id, parse, text } from '../lib/validate.js';
import { flatContext } from '../services/flats.js';

export function noticeRoutes(ctx: AppContext): Router {
  const r = Router();
  const db = ctx.db;

  r.get('/', (req, res) => {
    const fc = flatContext(ctx, req);
    const notices = db
      .prepare(
        `SELECT n.id, n.body, n.created_at AS createdAt, n.user_id AS userId, u.name AS author
           FROM notices n JOIN users u ON u.id = n.user_id
          WHERE n.flat_id = ? ORDER BY n.id DESC LIMIT 30`,
      )
      .all(fc.flat.id);
    res.json({ notices });
  });

  r.post('/', (req, res) => {
    const fc = flatContext(ctx, req);
    const { body } = parse(z.object({ body: text(1, 500) }).strict(), req.body);
    const info = db
      .prepare('INSERT INTO notices (flat_id, user_id, body) VALUES (?, ?, ?)')
      .run(fc.flat.id, fc.user.id, body);
    res.status(201).json({ id: Number(info.lastInsertRowid) });
  });

  r.delete('/:id', (req, res) => {
    const fc = flatContext(ctx, req);
    const noticeId = parse(id, req.params.id);
    const row = db
      .prepare('SELECT user_id FROM notices WHERE id = ? AND flat_id = ?')
      .get(noticeId, fc.flat.id) as { user_id: number } | undefined;
    if (!row) throw notFound('Notice not found');
    if (row.user_id !== fc.user.id && fc.membership.role !== 'admin') throw forbidden();
    db.prepare('DELETE FROM notices WHERE id = ?').run(noticeId);
    res.json({ ok: true });
  });

  return r;
}
