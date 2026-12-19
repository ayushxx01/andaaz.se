import { env } from '../config/env.js';

export function createAuthMiddleware(mode) {
  return function authenticate(request, response, next) {
    if (mode === 'dev') {
      request.userId = 'dev-user-001';
      return next();
    }

    // Protected routes remain unavailable until real authentication is configured.
    return response.status(503).json({ error: 'Authentication is not configured' });
  };
}

export const authMiddleware = createAuthMiddleware(env.AUTH_MODE);
