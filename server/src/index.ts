import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { createGoogleVerifier } from './auth/google.js';
import { loadConfig } from './config.js';
import { openDatabase } from './db/index.js';

const config = loadConfig();
if (!config.clientDist && config.env === 'production') {
  config.clientDist = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../client/dist',
  );
}
const db = openDatabase(config.databasePath);
const app = createApp({
  db,
  config,
  verifyGoogle: createGoogleVerifier(config.googleClientId),
  now: () => new Date(),
});

const server = app.listen(config.port, () => {
  console.log(`MessMate API listening on http://localhost:${config.port} (${config.env})`);
  if (config.devLogin) console.log('Dev login is ENABLED (never use in production)');
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
