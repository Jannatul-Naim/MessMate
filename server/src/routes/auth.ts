import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { createSession, destroySession } from '../auth/session.js';
import { notFound } from '../lib/errors.js';
import { parse, text } from '../lib/validate.js';

interface Profile {
  sub: string;
  email: string;
  name: string;
  picture: string | null;
}

/** Creates the user on first sign-in; refreshes email/avatar afterwards (name is user-editable). */
function upsertUser(ctx: AppContext, p: Profile): number {
  const existing = ctx.db.prepare('SELECT id FROM users WHERE google_sub = ?').get(p.sub) as
    { id: number } | undefined;
  if (existing) {
    ctx.db
      .prepare('UPDATE users SET email = ?, avatar_url = ? WHERE id = ?')
      .run(p.email, p.picture, existing.id);
    return existing.id;
  }
  const info = ctx.db
    .prepare('INSERT INTO users (google_sub, email, name, avatar_url) VALUES (?, ?, ?, ?)')
    .run(p.sub, p.email, p.name.slice(0, 60), p.picture);
  return Number(info.lastInsertRowid);
}

export function authRoutes(ctx: AppContext): Router {
  const r = Router();
  const limiter = rateLimit({
    windowMs: 60_000,
    limit: ctx.config.env === 'test' ? 1000 : 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many sign-in attempts. Please wait a minute.' },
  });

  const devLoginEnabled = ctx.config.devLogin && ctx.config.env !== 'production';

  r.get('/config', (_req, res) => {
    res.json({ googleClientId: ctx.config.googleClientId || null, devLogin: devLoginEnabled });
  });

  r.post('/google', limiter, async (req, res) => {
    const { credential } = parse(z.object({ credential: z.string().min(10).max(5000) }), req.body);
    const profile = await ctx.verifyGoogle(credential);
    const userId = upsertUser(ctx, profile);
    createSession(ctx, res, userId);
    res.json({ ok: true });
  });

  r.post('/dev', limiter, (req, res) => {
    if (!devLoginEnabled) throw notFound();
    const body = parse(
      z.object({ name: text(1, 60), email: z.email().max(120).toLowerCase() }),
      req.body,
    );
    const userId = upsertUser(ctx, {
      sub: `dev:${body.email}`,
      email: body.email,
      name: body.name,
      picture: null,
    });
    createSession(ctx, res, userId);
    res.json({ ok: true });
  });

  r.post('/logout', (req, res) => {
    destroySession(ctx, req, res);
    res.json({ ok: true });
  });

  return r;
}
