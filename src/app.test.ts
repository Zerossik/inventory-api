import express from 'express';
import request from 'supertest';
import { afterEach, expect, test, vi } from 'vitest';
import { errorHandler } from './app.js';
import { testApp } from './test-app.js';

afterEach(() => {
  vi.restoreAllMocks();
});

test('an unknown route answers 401 without authentication and 404 with it', async () => {
  const app = testApp();
  const credentials = { email: 'ivan@example.com', password: 'secret1!' };
  await request(app).post('/auth/register').send(credentials);
  const login = await request(app).post('/auth/login').send(credentials);

  const stranger = await request(app).get('/missing');
  const user = await request(app)
    .get('/missing')
    .set('Cookie', login.get('Set-Cookie') ?? []);

  expect(stranger.status).toBe(401);
  expect(stranger.body.error.code).toBe('UNAUTHORIZED');
  expect(user.status).toBe(404);
  expect(user.body).toEqual({
    error: { statusCode: 404, code: 'NOT_FOUND', message: 'Route not found' },
  });
});

test('an unexpected error answers 500 in the API error format without the cause', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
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
  expect(log).toHaveBeenCalledOnce();
});

test('malformed JSON answers 400 on any route and is neither repeated nor logged', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});

  const response = await request(testApp()).post('/missing').type('json').send('{"password": hunter2}');

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { statusCode: 400, code: 'BAD_REQUEST', message: 'Request body is not valid JSON' },
  });
  expect(log).not.toHaveBeenCalled();
});

test('a body that the parser cannot read answers 400', async () => {
  const response = await request(testApp())
    .post('/missing')
    .set('Content-Type', 'application/json; charset=latin1')
    .send('{}');

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { statusCode: 400, code: 'BAD_REQUEST', message: 'Request body cannot be read' },
  });
});

test('a body over 100 KB answers 413 and is not logged', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});

  const response = await request(testApp())
    .post('/missing')
    .send({ text: 'a'.repeat(100 * 1024) });

  expect(response.status).toBe(413);
  expect(response.body).toEqual({
    error: { statusCode: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' },
  });
  expect(log).not.toHaveBeenCalled();
});
