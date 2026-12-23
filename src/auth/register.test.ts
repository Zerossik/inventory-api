import request from 'supertest';
import { afterEach, expect, test, vi } from 'vitest';
import { createApp } from '../app.js';
import { openDatabase } from '../db/database.js';

afterEach(() => {
  vi.restoreAllMocks();
});

function testApp() {
  return createApp(openDatabase(':memory:'));
}

test('POST /auth/register answers 201 with only the id and email, and sets no cookie', async () => {
  const response = await request(testApp())
    .post('/auth/register')
    .send({ email: 'ivan@example.com', password: 'secret1!' });

  expect(response.status).toBe(201);
  expect(response.body).toEqual({ id: expect.any(Number), email: 'ivan@example.com' });
  expect(response.headers).not.toHaveProperty('set-cookie');
});

test('an email that is already registered answers 409 in any letter case', async () => {
  const app = testApp();
  await request(app).post('/auth/register').send({ email: 'ivan@example.com', password: 'secret1!' });

  const response = await request(app)
    .post('/auth/register')
    .send({ email: ' Ivan@Example.COM ', password: 'another2?' });

  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: { statusCode: 409, code: 'CONFLICT', message: 'Email is already registered' },
  });
});

test('two simultaneous registrations of one email create one User', async () => {
  const app = testApp();
  const register = () => request(app).post('/auth/register').send({ email: 'ivan@example.com', password: 'secret1!' });

  const responses = await Promise.all([register(), register()]);

  expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
});

test('the email is trimmed and converted to lowercase', async () => {
  const response = await request(testApp())
    .post('/auth/register')
    .send({ email: '  Ivan+Shop@Example.COM ', password: 'secret1!' });

  expect(response.status).toBe(201);
  expect(response.body.email).toBe('ivan+shop@example.com');
});

test.each([
  ['6 characters', '123456'],
  ['40 characters', 'a'.repeat(40)],
  ['every ASCII special character', '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~'],
  ['surrounding whitespace that is not counted', ` ${'a'.repeat(40)}\n`],
])('a password with %s is accepted', async (_case, password) => {
  const response = await request(testApp()).post('/auth/register').send({ email: 'ivan@example.com', password });

  expect(response.status).toBe(201);
});

test.each([
  ['5 characters', '12345'],
  ['5 characters and surrounding whitespace', ' 12345 '],
  ['41 characters', 'a'.repeat(41)],
  ['whitespace inside', 'secret 1!'],
  ['Cyrillic letters', 'пароль123'],
  ['a control character', 'secret\u00001!'],
])('a password with %s answers 400', async (_case, password) => {
  const response = await request(testApp()).post('/auth/register').send({ email: 'ivan@example.com', password });

  expectBadRequest(response);
  expect(response.body.error.message).toMatch(/password/);
  expect(response.body.error.message).not.toContain(password.trim());
});

test('an email of 254 characters is accepted and a longer one answers 400', async () => {
  const app = testApp();
  const domain = '@example.com';
  const longest = 'a'.repeat(254 - domain.length) + domain;

  const accepted = await request(app).post('/auth/register').send({ email: longest, password: 'secret1!' });
  const rejected = await request(app)
    .post('/auth/register')
    .send({ email: `a${longest}`, password: 'secret1!' });

  expect(accepted.status).toBe(201);
  expectBadRequest(rejected);
});

test.each([
  ['a missing email', { password: 'secret1!' }, /email/],
  ['an email with an invalid format', { email: 'ivan.example.com', password: 'secret1!' }, /email/],
  ['an email that is not a string', { email: 42, password: 'secret1!' }, /email/],
  ['a missing password', { email: 'ivan@example.com' }, /password/],
  ['a password that is not a string', { email: 'ivan@example.com', password: 12345678 }, /password/],
])('%s answers 400 without the submitted values', async (_case, body, field) => {
  const response = await request(testApp()).post('/auth/register').send(body);

  expectBadRequest(response);
  expect(response.body.error.message).toMatch(field);
  for (const value of Object.values(body)) {
    expect(response.body.error.message).not.toContain(String(value));
  }
});

test('a missing body answers 400', async () => {
  expectBadRequest(await request(testApp()).post('/auth/register'));
});

test('a rejected or conflicting registration is not logged', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const app = testApp();
  await request(app).post('/auth/register').send({ email: 'ivan@example.com', password: 'secret1!' });

  const conflict = await request(app).post('/auth/register').send({ email: 'ivan@example.com', password: 'secret1!' });
  const rejected = await request(app).post('/auth/register').send({ email: 'ivan@example.com', password: '1' });

  expect(conflict.status).toBe(409);
  expect(rejected.status).toBe(400);
  expect(log).not.toHaveBeenCalled();
});

function expectBadRequest(response: request.Response) {
  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { statusCode: 400, code: 'BAD_REQUEST', message: expect.any(String) },
  });
}
