import express from 'express';
import request from 'supertest';
import { expect, test, vi } from 'vitest';
import { createApp, errorHandler } from './app.js';
import { openDatabase } from './db/database.js';

test('an unknown route answers 404 in the API error format', async () => {
  const response = await request(createApp(openDatabase(':memory:'))).get('/missing');

  expect(response.status).toBe(404);
  expect(response.body).toEqual({
    error: { statusCode: 404, code: 'NOT_FOUND', message: 'Route not found' },
  });
});

test('an unexpected error answers 500 in the API error format without the cause', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  // The skeleton has no route that can fail, so this app adds one.
  const app = express();
  app.get('/boom', () => {
    throw new Error('secret detail');
  });
  app.use(errorHandler);

  const response = await request(app).get('/boom');

  expect(response.status).toBe(500);
  expect(response.body).toEqual({
    error: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' },
  });
});
