import { eq } from 'drizzle-orm';
import express from 'express';
import { decodeJwt, type JWTPayload, SignJWT, UnsecuredJWT } from 'jose';
import request from 'supertest';
import { afterEach, expect, test, vi } from 'vitest';
import { errorHandler } from '../app.js';
import { openDatabase } from '../db/database.js';
import { testApp } from '../test-app.js';
import type { AuthSettings } from './auth.routes.js';
import { requireAuthentication } from './authentication.js';
import { sessions } from './sessions.table.js';
import { users } from './users.table.js';

const credentials = { email: 'ivan@example.com', password: 'secret1!' };
const settings: AuthSettings = { tokenSecret: 'the-secret-that-signs-the-tokens', secureCookie: true };

afterEach(() => {
  vi.useRealTimers();
});

test('GET /auth/me answers 200 with only the id and email of the current User', async () => {
  const app = testApp();
  await request(app).post('/auth/register').send({ email: 'olha@example.com', password: 'secret1!' });
  const registered = await request(app).post('/auth/register').send(credentials);
  const token = await logIn(app);

  const response = await getMe(app, token);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ id: registered.body.id, email: 'ivan@example.com' });
});

test('a request without a token answers 401 and clears the cookie', async () => {
  expectUnauthorized(await request(testApp()).get('/auth/me'));
});

test('a route mounted after the authentication check is protected without any action from its author', async () => {
  const db = openDatabase(':memory:');
  const token = await registerAndLogIn(testApp({ db, settings }));
  // The real application ends with the 404 handler, so this app adds a route after the same check.
  const app = express();
  app.use(requireAuthentication(db, settings));
  app.get('/later', (_req, res) => {
    res.json({ secret: 'stock' });
  });
  app.use(errorHandler);

  const stranger = await request(app).get('/later');
  const user = await request(app).get('/later').set('Cookie', `token=${token}`);

  expectUnauthorized(stranger);
  expect(user.status).toBe(200);
  expect(user.body).toEqual({ secret: 'stock' });
});

test.each<[string, (claims: JWTPayload) => string | Promise<string>]>([
  ['a malformed token', () => 'not-a-token'],
  ['a token with a wrong signature', (claims) => sign(claims, { secret: 'another-secret-of-32-characters!' })],
  ['a token signed with another algorithm', (claims) => sign(claims, { alg: 'HS512' })],
  ['a token without a signature', (claims) => new UnsecuredJWT(claims).encode()],
  ['an expired token', (claims) => sign({ ...claims, exp: Math.floor(Date.now() / 1000) - 1 })],
  ['a token without a session id', ({ exp }) => sign({ exp })],
])('%s answers 401 and clears the cookie', async (_case, forge) => {
  const app = testApp({ settings });
  const claims = decodeJwt(await registerAndLogIn(app));
  // Proves that only the forged part is the reason for the 401.
  expect((await getMe(app, await sign(claims))).status).toBe(200);

  expectUnauthorized(await getMe(app, await forge(claims)));
});

test('a missing session answers 401 and clears the cookie', async () => {
  const db = openDatabase(':memory:');
  const app = testApp({ db });
  const token = await registerAndLogIn(app);
  db.delete(sessions).run();

  expectUnauthorized(await getMe(app, token));
});

test('an expired session answers 401 and clears the cookie, even if the token has not expired', async () => {
  const db = openDatabase(':memory:');
  const app = testApp({ db });
  const token = await registerAndLogIn(app);
  db.update(sessions)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .run();

  expectUnauthorized(await getMe(app, token));
});

test('the existing sessions of a User stop working on the next request after the User becomes inactive', async () => {
  const db = openDatabase(':memory:');
  const app = testApp({ db });
  const token = await registerAndLogIn(app);
  const otherToken = await logIn(app);
  expect((await getMe(app, token)).status).toBe(200);

  // No endpoint deactivates a User yet.
  db.update(users).set({ isActive: false }).where(eq(users.email, credentials.email)).run();

  expectUnauthorized(await getMe(app, token));
  expectUnauthorized(await getMe(app, otherToken));
});

test('access ends 30 days after login, and activity does not extend it', async () => {
  // Only the date is fake: the requests need real timers.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-01-01T12:00:00Z') });
  const app = testApp();
  const token = await registerAndLogIn(app);

  for (const activeAt of ['2026-01-15T12:00:00Z', '2026-01-31T11:59:59Z']) {
    vi.setSystemTime(new Date(activeAt));
    const response = await getMe(app, token);
    expect(response.status).toBe(200);
    expect(response.headers).not.toHaveProperty('set-cookie');
  }

  vi.setSystemTime(new Date('2026-01-31T12:00:00Z'));
  expectUnauthorized(await getMe(app, token));
});

test('POST /auth/logout answers 204 without a body and clears the cookie', async () => {
  const app = testApp();
  const token = await registerAndLogIn(app);

  const response = await logOut(app, token);

  expect(response.status).toBe(204);
  expect(response.text).toBe('');
  expectClearedCookie(response);
});

test('a token copied before logout answers 401 after it', async () => {
  const app = testApp();
  const token = await registerAndLogIn(app);
  expect((await getMe(app, token)).status).toBe(200);

  await logOut(app, token);

  expectUnauthorized(await getMe(app, token));
});

test('logout ends only the current session, and the other sessions of the User keep working', async () => {
  const app = testApp();
  const token = await registerAndLogIn(app);
  const otherToken = await logIn(app);

  await logOut(app, token);

  expectUnauthorized(await getMe(app, token));
  expect((await getMe(app, otherToken)).status).toBe(200);
});

test('logout without a valid session answers 401 and clears the cookie', async () => {
  const app = testApp();
  const token = await registerAndLogIn(app);
  await logOut(app, token);

  expectUnauthorized(await request(app).post('/auth/logout'));
  expectUnauthorized(await logOut(app, token));
});

test('after logout, the User can log in again', async () => {
  const app = testApp();
  await logOut(app, await registerAndLogIn(app));

  const newToken = await logIn(app);

  expect((await getMe(app, newToken)).status).toBe(200);
});

type App = ReturnType<typeof testApp>;

async function registerAndLogIn(app: App): Promise<string> {
  await request(app).post('/auth/register').send(credentials);
  return logIn(app);
}

/** Signs the claims as the server does, except for the given differences. */
function sign(claims: JWTPayload, { secret = settings.tokenSecret, alg = 'HS256' } = {}): Promise<string> {
  return new SignJWT(claims).setProtectedHeader({ alg }).sign(new TextEncoder().encode(secret));
}

/** Logs in the registered User and returns the token. */
async function logIn(app: App): Promise<string> {
  const response = await request(app).post('/auth/login').send(credentials);
  expect(response.status).toBe(200);
  return /^token=([^;]+)/.exec(response.get('Set-Cookie')?.[0] ?? '')?.[1] ?? '';
}

function getMe(app: App, token: string) {
  return request(app).get('/auth/me').set('Cookie', `token=${token}`);
}

function logOut(app: App, token: string) {
  return request(app).post('/auth/logout').set('Cookie', `token=${token}`);
}

function expectUnauthorized(response: request.Response) {
  expect(response.status).toBe(401);
  expect(response.body).toEqual({
    error: { statusCode: 401, code: 'UNAUTHORIZED', message: 'Authentication required' },
  });
  expectClearedCookie(response);
}

function expectClearedCookie(response: request.Response) {
  const cookies = response.get('Set-Cookie') ?? [];
  expect(cookies).toHaveLength(1);
  // A browser replaces the cookie only if the attributes match the ones that login set.
  expect(cookies[0]?.split('; ')).toEqual(
    expect.arrayContaining([
      'token=',
      'Path=/',
      'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
      'HttpOnly',
      'Secure',
      'SameSite=Strict',
    ]),
  );
}
