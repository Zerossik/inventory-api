import express, { type ErrorRequestHandler, type Express, type Response } from 'express';
import { ApiError } from './api-error.js';
import { type AuthSettings, authRoutes, sessionRoutes } from './auth/auth.routes.js';
import { requireAuthentication } from './auth/authentication.js';
import type { AppDatabase } from './db/database.js';
import { healthRoutes } from './health/health.routes.js';

export function createApp(db: AppDatabase, settings: AuthSettings): Express {
  const app = express();

  app.use(express.json());

  // Public routes. Anyone can call them.
  app.use(healthRoutes(db));
  app.use(authRoutes(db, settings));

  // Every route below requires authentication. Mount new routes here.
  app.use(requireAuthentication(db, settings));
  app.use(sessionRoutes(db, settings));

  app.use((_req, res) => {
    sendError(res, 404, 'NOT_FOUND', 'Route not found');
  });
  app.use(errorHandler);

  return app;
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  const expected = error instanceof ApiError ? error : parserError(error);
  if (expected && !res.headersSent) {
    res.set(expected.headers);
    sendError(res, expected.statusCode, expected.code, expected.message);
    return;
  }

  console.error('Unexpected error:', error);
  if (res.headersSent) {
    next(error);
    return;
  }
  sendError(res, 500, 'INTERNAL_ERROR', 'Internal server error');
};

/** Converts an error of the JSON parser. Its own message can contain a part of the body, so it is not used. */
function parserError(error: unknown): ApiError | undefined {
  // The parser marks each client error with `expose` and a 4xx status.
  if (!(error instanceof Error && 'expose' in error && error.expose === true && 'status' in error)) {
    return undefined;
  }
  if (error.status === 413) {
    return new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  }
  const isMalformed = 'type' in error && error.type === 'entity.parse.failed';
  return new ApiError(
    400,
    'BAD_REQUEST',
    isMalformed ? 'Request body is not valid JSON' : 'Request body cannot be read',
  );
}

function sendError(res: Response, statusCode: number, code: string, message: string) {
  res.status(statusCode).json({ error: { statusCode, code, message } });
}
