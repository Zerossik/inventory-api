import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, expect, test, vi } from 'vitest';
import { openDatabase } from '../db/database.js';
import { testApp } from '../test-app.js';
import { users } from './users.table.js';

const credentials = { email: 'ivan@example.com', password: 'secret1!' };

afterEach(() => {
  vi.restoreAllMocks();
});

test('POST /auth/login answers 200 with only the id and email, and sets the token cookie for 30 days', async () => {
  const app = testApp();
  const registered = await request(app).post('/auth/register').send(credentials);

  const response = await request(app).post('/auth/login').send(credentials);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ id: registered.body.id, email: 'ivan@example.com' });
  const attributes = tokenCookie(response).split('; ');
  expect(attributes[0]).toMatch(/^token=.+/);
  expect(attributes).toEqual(
    expect.arrayContaining(['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=2592000']),
  );
});

test('the Secure flag of the cookie can be turned off', async () => {
  const app = testApp({ settings: { tokenSecret: 'a'.repeat(32), secureCookie: false } });
  await request(app).post('/auth/register').send(credentials);

  const response = await request(app).post('/auth/login').send(credentials);

  expect(tokenCookie(response)).toContain('HttpOnly');
  expect(tokenCookie(response)).not.toContain('Secure');
});

test('letter case and whitespace around the email, and whitespace around the password, do not matter', async () => {
  const app = testApp();
  await request(app).post('/auth/register').send(credentials);

  const response = await request(app)
    .post('/auth/login')
    .send({ email: ' Ivan@Example.COM\n', password: '\t secret1! \n' });

  expect(response.status).toBe(200);
  expect(response.body.email).toBe('ivan@example.com');
});

test('each login gives a different token', async () => {
  const app = testApp();
  await request(app).post('/auth/register').send(credentials);

  const first = await request(app).post('/auth/login').send(credentials);
  const second = await request(app).post('/auth/login').send(credentials);

  expect(tokenCookie(second)).not.toBe(tokenCookie(first));
});

test.each([
  ['an unknown email', { email: 'olha@example.com', password: 'secret1!' }],
  ['a wrong password', { ...credentials, password: 'secret2!' }],
  ['a password in another letter case', { ...credentials, password: 'SECRET1!' }],
  ['a password that is too short', { ...credentials, password: '1' }],
  ['an empty password', { ...credentials, password: '' }],
  // bcrypt repeats a password with a NUL between the copies, so it gives this one the same hash.
  ['the correct password repeated after a NUL', { ...credentials, password: 'secret1!\u0000secret1!' }],
])('%s answers 401 without a cookie and is not logged', async (_case, body) => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const app = testApp();
  await request(app).post('/auth/register').send(credentials);

  expectUnauthorized(await request(app).post('/auth/login').send(body));
  expect(log).not.toHaveBeenCalled();
});

test('an inactive User gets the same 401 with the correct password', async () => {
  const db = openDatabase(':memory:');
  const app = testApp({ db });
  await request(app).post('/auth/register').send(credentials);
  // No endpoint deactivates a User yet.
  db.update(users).set({ isActive: false }).where(eq(users.email, credentials.email)).run();

  expectUnauthorized(await request(app).post('/auth/login').send(credentials));
});

test('an unknown email takes as long as a wrong password', async () => {
  const app = testApp();
  await request(app).post('/auth/register').send(credentials);
  const loginTime = async (body: object) => {
    const start = performance.now();
    expectUnauthorized(await request(app).post('/auth/login').send(body));
    return performance.now() - start;
  };

  const wrongPassword = await loginTime({ ...credentials, password: 'secret2!' });
  const unknownEmail = await loginTime({ email: 'olha@example.com', password: 'secret1!' });

  // A hash comparison takes most of the time. The wide margin allows for a busy machine.
  expect(unknownEmail).toBeGreaterThan(wrongPassword / 4);
});

test.each([
  ['a missing body', undefined, /body/],
  ['a missing email', { password: 'secret1!' }, /email/],
  ['an email that is not a string', { email: 42, password: 'secret1!' }, /email/],
  ['an email with an invalid format', { email: 'ivan.example.com', password: 'secret1!' }, /email/],
  ['a missing password', { email: 'ivan@example.com' }, /password/],
  ['a password that is not a string', { email: 'ivan@example.com', password: 12345678 }, /password/],
])('%s answers 400 without a cookie', async (_case, body, reason) => {
  const response = await request(testApp()).post('/auth/login').send(body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { statusCode: 400, code: 'BAD_REQUEST', message: expect.stringMatching(reason) },
  });
  expect(response.headers).not.toHaveProperty('set-cookie');
});

/** Returns the only cookie that the response sets. */
function tokenCookie(response: request.Response): string {
  const cookies = response.get('Set-Cookie') ?? [];
  expect(cookies).toHaveLength(1);
  return cookies[0] ?? '';
}

function expectUnauthorized(response: request.Response) {
  expect(response.status).toBe(401);
  expect(response.body).toEqual({
    error: { statusCode: 401, code: 'UNAUTHORIZED', message: 'Invalid email or password' },
  });
  expect(response.headers).not.toHaveProperty('set-cookie');
}
