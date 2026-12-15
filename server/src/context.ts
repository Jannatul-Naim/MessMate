import type { Config } from './config.js';
import type { DB } from './db/index.js';
import type { GoogleVerifier } from './auth/google.js';

export interface AppContext {
  db: DB;
  config: Config;
  verifyGoogle: GoogleVerifier;
  /** Injected clock so tests can control "today". */
  now: () => Date;
}
