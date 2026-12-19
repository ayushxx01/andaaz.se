import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { env } from '../config/env.js';

export function createCognitoVerifier(config = env) {
  if (!config.COGNITO_USER_POOL_ID || !config.COGNITO_CLIENT_ID) return null;
  return CognitoJwtVerifier.create({
    userPoolId: config.COGNITO_USER_POOL_ID,
    clientId: config.COGNITO_CLIENT_ID,
    tokenUse: 'access',
  });
}

export function createAuthMiddleware(verifier) {
  return async function authenticate(req, res, next) {
    const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(req.get('authorization') || '');
    if (match && verifier) {
      try {
        const payload = await verifier.verify(match[1]);
        // Cognito subjects are UUIDs and must remain safe as storage key segments.
        if (typeof payload.sub === 'string' && /^[A-Za-z0-9_-]+$/.test(payload.sub) &&
            Number.isFinite(payload.exp) && payload.exp > Date.now() / 1000) {
          req.userId = payload.sub;
          return next();
        }
      } catch {
        // Verification failures must never disclose token contents.
      }
    }
    return res.status(401).json({ error: 'Unauthorized' });
  };
}
