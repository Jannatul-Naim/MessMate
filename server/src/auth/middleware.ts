import type { NextFunction, Request, Response } from 'express';
import type { AppContext } from '../context.js';
import { forbidden, unauthorized } from '../lib/errors.js';
import { readSession, type SessionUser } from './session.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

export const CSRF_HEADER = 'x-requested-with';
export const CSRF_VALUE = 'messmate';

/**
 * CSRF protection: every state-changing API request must carry a custom header.
 * Browsers cannot attach custom headers to cross-site requests without a CORS
 * preflight, and this API never grants CORS, so forged requests are rejected.
 * (Session cookies are also SameSite=Lax.)
 */
export function csrfGuard(req: Request, _res: Response, next: NextFunction): void {
  const safe = req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS';
  if (!safe && req.get(CSRF_HEADER) !== CSRF_VALUE) {
    next(forbidden('Missing or invalid request header'));
    return;
  }
  next();
}

export function loadUser(ctx: AppContext) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    req.user = readSession(ctx, req) ?? undefined;
    next();
  };
}

export function requireUser(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    next(unauthorized());
    return;
  }
  next();
}

/** Use inside handlers that run after `requireUser`. */
export function userOf(req: Request): SessionUser {
  if (!req.user) throw unauthorized();
  return req.user;
}
