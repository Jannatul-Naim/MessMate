export interface Config {
  env: 'development' | 'production' | 'test';
  port: number;
  databasePath: string;
  googleClientId: string;
  devLogin: boolean;
  trustProxy: number;
  /** Directory with the built client (served in production). Empty = don't serve. */
  clientDist: string;
  sessionDays: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const nodeEnv =
    env.NODE_ENV === 'production' ? 'production' : env.NODE_ENV === 'test' ? 'test' : 'development';
  const devLogin = env.DEV_LOGIN === 'true';
  const googleClientId = (env.GOOGLE_CLIENT_ID ?? '').trim();

  if (nodeEnv === 'production') {
    if (devLogin) throw new Error('DEV_LOGIN must not be enabled in production');
    if (!googleClientId) throw new Error('GOOGLE_CLIENT_ID is required in production');
  }

  const port = Number(env.PORT ?? 3001);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error('Invalid PORT');
  const trustProxy = Number(env.TRUST_PROXY ?? 0);
  if (!Number.isInteger(trustProxy) || trustProxy < 0) throw new Error('Invalid TRUST_PROXY');

  return {
    env: nodeEnv,
    port,
    databasePath: env.DATABASE_PATH ?? './data/messmate.db',
    googleClientId,
    devLogin,
    trustProxy,
    clientDist: env.CLIENT_DIST ?? '',
    sessionDays: 30,
  };
}
