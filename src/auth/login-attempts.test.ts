import bcrypt from 'bcrypt';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, expect, test, vi } from 'vitest';
import { openDatabase } from '../db/database.js';
import { testApp } from '../test-app.js';
import { users } from './users.table.js';

const credentials = { email: 'ivan@example.com', password: 'secret1!' };
const wrong = { ...credentials, password: 'secret2!' };

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('after five failed attempts, login answers 429 with Retry-After even with the correct password', async () => {
  const app = testApp();
  await request(app).post('/auth/register').send(credentials);

  for (let attempt = 1; attempt <= 5; attempt++) {
    expect((await logIn(app, wrong)).status).toBe(401);
  }

  expectBlocked(await logIn(app, wrong));
  expectBlocked(await logIn(app, credentials));
});

test('the block ends after 3 minutes, attempts during it do not extend it, and the counter starts from zero', async () => {
  setTime('12:00:00');
  const app = testApp();
  await request(app).post('/auth/register').send(credentials);
  await failLogins(app, 5);
  expect(expectBlocked(await logIn(app, credentials))).toBe(180);

  setTime('12:02:59.500');
  expect(expectBlocked(await logIn(app, credentials))).toBe(1);

  setTime('12:03:00');
  await failLogins(app, 4);
  expect((await logIn(app, credentials)).status).toBe(200);
});

test('a successful login resets the counter', async () => {
  const app = testApp();
  await request(app).post('/auth/register').send(credentials);
  await failLogins(app, 4);
  expect((await logIn(app, credentials)).status).toBe(200);

  await failLogins(app, 5);

  expectBlocked(await logIn(app, credentials));
});

test('the counter resets 3 minutes after the last failure', async () => {
  setTime('12:00:00');
  const app = testApp();
  await failLogins(app, 4);

  setTime('12:03:00');
  await failLogins(app, 5);

  expectBlocked(await logIn(app, wrong));
});

test('each failure starts the 3 minutes again', async () => {
  setTime('12:00:00');
  const app = testApp();
  await failLogins(app, 3);
  setTime('12:02:59');
  await failLogins(app, 1);

  setTime('12:05:58');
  await failLogins(app, 1);

  expect(expectBlocked(await logIn(app, wrong))).toBe(180);
});

test('an unknown email is counted and blocked in the same way', async () => {
  const app = testApp();

  await failLogins(app, 5);

  expectBlocked(await logIn(app, wrong));
});

test('the correct password of an inactive User is counted as a failure', async () => {
  const db = openDatabase(':memory:');
  const app = testApp({ db });
  await request(app).post('/auth/register').send(credentials);
  // No endpoint deactivates a User yet.
  db.update(users).set({ isActive: false }).where(eq(users.email, credentials.email)).run();

  await failLogins(app, 5, credentials);

  expectBlocked(await logIn(app, credentials));
});

test('emails that differ only in letter case or whitespace share a counter, and other emails are not affected', async () => {
  const app = testApp();
  const other = { ...credentials, email: 'olha@example.com' };
  await request(app).post('/auth/register').send(other);
  await failLogins(app, 3);
  await failLogins(app, 2, { ...wrong, email: ' Ivan@Example.COM\n' });

  expectBlocked(await logIn(app, wrong));
  expect((await logIn(app, other)).status).toBe(200);
});

test('requests that answer 400 or 413 are not counted', async () => {
  const app = testApp();
  for (let attempt = 1; attempt <= 5; attempt++) {
    expect((await logIn(app, { email: credentials.email })).status).toBe(400);
    expect((await logIn(app, { ...wrong, password: 'a'.repeat(101 * 1024) })).status).toBe(413);
  }

  await failLogins(app, 5);
});

test('an existing session keeps working during a block', async () => {
  const app = testApp();
  await request(app).post('/auth/register').send(credentials);
  const cookie = (await logIn(app, credentials)).get('Set-Cookie')?.[0]?.split(';')[0] ?? '';
  await failLogins(app, 5);
  expectBlocked(await logIn(app, credentials));

  expect((await request(app).get('/auth/me').set('Cookie', cookie)).status).toBe(200);
});

test('applications do not share counters', async () => {
  await failLogins(testApp(), 5);

  await failLogins(testApp(), 1);
});

test('parallel attempts cannot exceed the limit', async () => {
  const app = testApp();

  const responses = await Promise.all(Array.from({ length: 10 }, () => logIn(app, wrong)));

  expect(responses.map(({ status }) => status).sort()).toEqual([...Array(5).fill(401), ...Array(5).fill(429)]);
});

test('a successful login does not forget the attempts that are still in progress', async () => {
  const app = testApp();
  await request(app).post('/auth/register').send(credentials);
  const comparisons = holdComparisons(wrong.password);
  const slowFailures = Array.from({ length: 4 }, () => logIn(app, wrong));
  await comparisons.started(4);

  expect((await logIn(app, credentials)).status).toBe(200);
  comparisons.release();
  expect((await Promise.all(slowFailures)).map(({ status }) => status)).toEqual([401, 401, 401, 401]);

  await failLogins(app, 1);
  expectBlocked(await logIn(app, credentials));
});

test('while the attempts in progress reach the limit, another one is told to try again in a second', async () => {
  const app = testApp();
  await request(app).post('/auth/register').send(credentials);
  const comparisons = holdComparisons(credentials.password);
  const slowSuccesses = Array.from({ length: 5 }, () => logIn(app, credentials));
  await comparisons.started(5);

  expect(expectBlocked(await logIn(app, credentials))).toBe(1);
  comparisons.release();

  expect((await Promise.all(slowSuccesses)).map(({ status }) => status)).toEqual([200, 200, 200, 200, 200]);
  expect((await logIn(app, credentials)).status).toBe(200);
});

test('the 3 minutes start when an attempt fails, not when it is received', async () => {
  setTime('12:00:00');
  const app = testApp();
  const comparisons = holdComparisons(wrong.password);
  const slowFailures = Array.from({ length: 5 }, () => logIn(app, wrong));
  await comparisons.started(5);

  setTime('12:00:10');
  comparisons.release();
  await Promise.all(slowFailures);

  expect(expectBlocked(await logIn(app, wrong))).toBe(180);
});

test('an attempt that ends with an unexpected error is not counted', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const app = testApp();
  const compare = vi.spyOn(bcrypt, 'compare').mockImplementation(() => Promise.reject(new Error('No memory')));
  for (let attempt = 1; attempt <= 5; attempt++) {
    expect((await logIn(app, wrong)).status).toBe(500);
  }
  compare.mockRestore();

  await failLogins(app, 5);
});

type App = ReturnType<typeof testApp>;

/** Sends the request at once, so that a test can start several requests before it waits for them. */
function logIn(app: App, body: object): Promise<request.Response> {
  return request(app)
    .post('/auth/login')
    .send(body)
    .then((response) => response);
}

/** Only the date is fake: the requests need real timers. */
function setTime(time: string) {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`2026-01-01T${time}Z`) });
}

/** Makes each comparison of this password wait for the release, so that a test decides the order of the results. */
function holdComparisons(heldPassword: string) {
  const compare = bcrypt.compare;
  const gate = Promise.withResolvers<void>();
  let count = 0;
  vi.spyOn(bcrypt, 'compare').mockImplementation(async (password: string | Buffer, hash: string) => {
    if (password === heldPassword) {
      count++;
      await gate.promise;
    }
    return compare(password, hash);
  });
  return {
    started: (expected: number) => vi.waitFor(() => expect(count).toBe(expected)),
    release: () => gate.resolve(),
  };
}

/** Sends wrong passwords in parallel, which is faster, and expects 401 for each. */
async function failLogins(app: App, count: number, body: object = wrong) {
  const responses = await Promise.all(Array.from({ length: count }, () => logIn(app, body)));
  expect(responses.map(({ status }) => status)).toEqual(Array(count).fill(401));
}

/** Returns the seconds from the Retry-After header. */
function expectBlocked(response: request.Response): number {
  expect(response.status).toBe(429);
  expect(response.body).toEqual({
    error: { statusCode: 429, code: 'TOO_MANY_REQUESTS', message: 'Too many login attempts, try again later' },
  });
  expect(response.headers['retry-after']).toMatch(/^[1-9]\d*$/);
  expect(response.headers).not.toHaveProperty('set-cookie');
  return Number(response.headers['retry-after']);
}
