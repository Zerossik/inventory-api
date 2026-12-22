import express, { type ErrorRequestHandler, type Express, type Response } from 'express';
import type { AppDatabase } from './db/database.js';
import { healthRoutes } from './health/health.routes.js';

export function createApp(db: AppDatabase): Express {
  const app = express();

  app.use(healthRoutes(db));

  app.use((_req, res) => {
    sendError(res, 404, 'NOT_FOUND', 'Route not found');
  });
  app.use(errorHandler);

  return app;
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  console.error('Unexpected error:', error);
  if (res.headersSent) {
    next(error);
    return;
  }
  sendError(res, 500, 'INTERNAL_ERROR', 'Internal server error');
};

function sendError(res: Response, statusCode: number, code: string, message: string) {
  res.status(statusCode).json({ error: { statusCode, code, message } });
}
