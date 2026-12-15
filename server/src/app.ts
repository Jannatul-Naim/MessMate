import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import type { AppContext } from './context.js';
import { csrfGuard, loadUser, requireUser } from './auth/middleware.js';
import { HttpError, notFound } from './lib/errors.js';
import { authRoutes } from './routes/auth.js';
import { buildingRoutes } from './routes/buildings.js';
import { flatRoutes } from './routes/flat.js';
import { listingRoutes } from './routes/listings.js';
import { meRoutes } from './routes/me.js';
import { entryRoutes, monthRoutes } from './routes/months.js';
import { noticeRoutes } from './routes/notices.js';

export function createApp(ctx: AppContext): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', ctx.config.trustProxy);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'script-src': ["'self'", 'https://accounts.google.com/gsi/client'],
          'frame-src': ["'self'", 'https://accounts.google.com/gsi/'],
          'connect-src': ["'self'", 'https://accounts.google.com/gsi/'],
          'style-src': ["'self'", "'unsafe-inline'", 'https://accounts.google.com/gsi/style'],
          'img-src': ["'self'", 'data:', 'https://*.googleusercontent.com'],
          'upgrade-insecure-requests': ctx.config.env === 'production' ? [] : null,
        },
      },
      // Google Identity Services needs these two relaxed from helmet's defaults.
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      strictTransportSecurity: ctx.config.env === 'production',
    }),
  );

  const api = express.Router();
  api.use(
    rateLimit({
      windowMs: 60_000,
      limit: ctx.config.env === 'test' ? 10_000 : 300,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { error: 'Too many requests. Please slow down.' },
    }),
  );
  api.use(express.json({ limit: '100kb' }));
  api.use(cookieParser());
  api.use(csrfGuard);
  api.use(loadUser(ctx));
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  api.get('/health', (_req, res) => {
    res.json({ ok: true });
  });
  api.use('/auth', authRoutes(ctx));

  // Everything below requires a signed-in user.
  api.use(requireUser);
  api.use('/me', meRoutes(ctx));
  api.use('/buildings', buildingRoutes(ctx));
  api.use('/', flatRoutes(ctx));
  api.use('/flat/months', monthRoutes(ctx));
  api.use('/flat/notices', noticeRoutes(ctx));
  api.use('/flat', entryRoutes(ctx));
  api.use('/listings', listingRoutes(ctx));
  api.use(() => {
    throw notFound('Unknown API route');
  });

  app.use('/api', api);

  // Serve the built React app (single-page app fallback) in production.
  if (ctx.config.clientDist && fs.existsSync(ctx.config.clientDist)) {
    const dist = path.resolve(ctx.config.clientDist);
    app.use(
      express.static(dist, {
        index: false,
        setHeaders(res, file) {
          if (file.includes(`${path.sep}assets${path.sep}`)) {
            res.set('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      }),
    );
    app.get('/{*splat}', (_req, res) => {
      res.set('Cache-Control', 'no-cache');
      res.sendFile(path.join(dist, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    // Body-parser errors (malformed JSON, too large) carry a status.
    const status = (err as { status?: number }).status;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      res.status(status).json({ error: 'Invalid request', code: 'bad_request' });
      return;
    }
    console.error(err);
    res
      .status(500)
      .json({ error: 'Something went wrong. Please try again.', code: 'server_error' });
  });

  return app;
}
