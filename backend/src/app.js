import express from 'express';
import cors from 'cors';
import { ZodError } from 'zod';
import { env } from './config/env.js';
import { authMiddleware } from './middlewares/auth.js';
import { AppError } from './utils/errors.js';
import * as recipes from './controllers/recipe-controller.js';

export const app = express();

const frontendOrigin = new URL(env.FRONTEND_URL).origin;
// Handle allowed preflights before development restrictions and authentication.
app.use(cors({
  origin: (origin, callback) => callback(null, !origin || origin === frontendOrigin),
}));

// Development identity is only usable from local hosts and the configured local UI.
if (env.AUTH_MODE === 'dev') {
  app.use((req, res, next) => {
    const localHost = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host || '');
    const origin = req.get('origin');
    const localOrigin = !origin || origin === frontendOrigin;
    if (!localHost || !localOrigin || req.get('sec-fetch-site') === 'cross-site') {
      return res.status(403).json({ error: 'Local development access only' });
    }
    next();
  });
}

app.use(express.json({ limit: '256kb' }));

app.get('/api/health', (_request, response) => response.json({ status: 'ok' }));
app.use('/api', authMiddleware);
app.get('/api/recipes', recipes.list);
app.post('/api/recipes', recipes.create);
app.get('/api/recipes/:id', recipes.details);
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
