import { OAuth2Client } from 'google-auth-library';
import { unauthorized } from '../lib/errors.js';

export interface GoogleProfile {
  sub: string;
  email: string;
  name: string;
  picture: string | null;
}

export type GoogleVerifier = (credential: string) => Promise<GoogleProfile>;

/** Verifies a Google Identity Services ID token (signature, audience, expiry, issuer). */
export function createGoogleVerifier(clientId: string): GoogleVerifier {
  const client = new OAuth2Client(clientId);
  return async (credential) => {
    if (!clientId) throw unauthorized('Google sign-in is not configured on this server');
    let payload;
    try {
      const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
      payload = ticket.getPayload();
    } catch {
      throw unauthorized('Google sign-in failed. Please try again.');
    }
    if (!payload?.sub || !payload.email || payload.email_verified !== true) {
      throw unauthorized('Your Google account email is not verified');
    }
    return {
      sub: payload.sub,
      email: payload.email,
      name: payload.name?.trim() || payload.email.split('@')[0]!,
      picture: payload.picture ?? null,
    };
  };
}
