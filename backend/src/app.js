import express from 'express';
import cors from 'cors';
import { ZodError } from 'zod';
import { env } from './config/env.js';
import { createAuthMiddleware, createCognitoVerifier } from './middlewares/auth.js';
import { AppError } from './utils/errors.js';
import * as recipes from './controllers/recipe-controller.js';

export function createApp({ verifier = createCognitoVerifier() } = {}) {
  const app = express();
  const frontendOrigin = new URL(env.FRONTEND_URL).origin;
  app.use(cors({
    origin: (origin, callback) => callback(null, !origin || origin === frontendOrigin),
  }));

  app.get('/api/health', (_request, response) => response.json({ status: 'ok' }));
  app.use('/api', createAuthMiddleware(verifier));
  app.use(express.json({ limit: '256kb' }));
  app.get('/api/recipes', recipes.list);
  app.post('/api/recipes', recipes.create);
  app.get('/api/recipes/:id', recipes.details);
  app.delete('/api/recipes/:id', recipes.destroy);
  app.post('/api/recipes/:id/cover/uploads', recipes.prepareCoverUpload);
  app.put('/api/recipes/:id/cover', recipes.changeCover);
  app.delete('/api/recipes/:id/cover', recipes.clearCover);
  app.post('/api/recipes/:id/uploads', recipes.prepareUpload);
  app.post('/api/recipes/:id/submit', recipes.submit);
  app.post('/api/recipes/:id/retry', recipes.retry);
  app.put('/api/recipes/:id/timeline', recipes.save);

  app.use((error, _req, res, _next) => {
    if (error instanceof ZodError) return res.status(400).json({ error: 'Invalid request' });
    if (error instanceof AppError) return res.status(error.status).json({ error: error.message });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    console.error('API request failed:', error.name);
    return res.status(500).json({ error: 'Request failed' });
  });
  return app;
}

export const app = createApp();
