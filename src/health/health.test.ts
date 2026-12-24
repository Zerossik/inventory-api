import request from 'supertest';
import { expect, test, vi } from 'vitest';
import { openDatabase } from '../db/database.js';
import { testApp } from '../test-app.js';

test('GET /health answers 200 while the database responds', async () => {
  const db = openDatabase(':memory:');

  const response = await request(testApp({ db })).get('/health');

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ status: 'ok' });
});

test('GET /health answers 503 without the cause when the database is unavailable', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const db = openDatabase(':memory:');
  db.$client.close();

  const response = await request(testApp({ db })).get('/health');

  expect(response.status).toBe(503);
  expect(response.body).toEqual({ status: 'error' });
});
