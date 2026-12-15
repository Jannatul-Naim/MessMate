import type { Request, Response } from 'express';
import type { AppContext } from '../context.js';
import { randomToken, sha256 } from '../lib/crypto.js';

export const SESSION_COOKIE = 'mm_session';

export interface SessionUser {
  id: number;
  email: string;
  name: string;
  avatarUrl: string | null;
  phone: string | null;
  sharePhone: boolean;
}

export function createSession(ctx: AppContext, res: Response, userId: number): void {
  const token = randomToken();
  const now = ctx.now();
  const expires = new Date(now.getTime() + ctx.config.sessionDays * 86_400_000);
  const db = ctx.db;
  // Housekeeping: drop expired sessions.
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now.toISOString());
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    sha256(token),
    userId,
    expires.toISOString(),
  );
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: ctx.config.env === 'production',
    sameSite: 'lax',
    path: '/',
    expires,
  });
}

export function readSession(ctx: AppContext, req: Request): SessionUser | null {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
  const row = ctx.db
    .prepare(
      `SELECT u.id, u.email, u.name, u.avatar_url, u.phone, u.share_phone
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(sha256(token), ctx.now().toISOString()) as
    | {
        id: number;
        email: string;
        name: string;
        avatar_url: string | null;
        phone: string | null;
        share_phone: number;
      }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatarUrl: row.avatar_url,
    phone: row.phone,
    sharePhone: row.share_phone === 1,
  };
}

export function destroySession(ctx: AppContext, req: Request, res: Response): void {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token === 'string') {
    ctx.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
  }
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: ctx.config.env === 'production',
    sameSite: 'lax',
    path: '/',
  });
}
