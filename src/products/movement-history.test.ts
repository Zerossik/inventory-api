import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { users } from '../auth/users.table.js';
import { openDatabase } from '../db/database.js';
import { logInAgent, testApp } from '../test-app.js';

// The tests share one application, because a login is slow. Each test creates its own Products.
const db = openDatabase(':memory:');
const app = testApp({ db });
let agent: Awaited<ReturnType<typeof logInAgent>>;

beforeAll(async () => {
  agent = await logInAgent(app);
});

test('GET /products/:id/movements answers 200 with the Movements of the Product only, newest first', async () => {
  const flour = await createProduct();
  const nails = await createProduct();
  const first = await agent.post(`/products/${flour}/incomes`).send({ quantity: 1.5, comment: 'З ринку' }).expect(201);
  await recordIncomes(nails, 1);
  const second = await agent.post(`/products/${flour}/write-offs`).send({ quantity: 0.5 }).expect(201);

  const response = await history(flour);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ items: [second.body, first.body], nextBefore: null });
  expect(response.body.items[0]).toMatchObject({ type: 'write-off', quantity: 0.5, comment: null });
  expect(response.body.items[1]).toEqual({
    id: expect.any(Number),
    type: 'income',
    quantity: 1.5,
    comment: 'З ринку',
    createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
    user: { id: expect.any(Number), email: 'ivan@example.com' },
  });
});

test('the history of a Product without Movements is empty', async () => {
  const response = await history(await createProduct());

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ items: [], nextBefore: null });
});

test('nextBefore leads through the pages and is null on the last one, even if that page is full', async () => {
  const product = await createProduct();
  const [m1, m2, m3, m4] = await recordIncomes(product, 4);

  expect(await page(product, '?limit=3')).toEqual({ ids: [m4, m3, m2], nextBefore: m2 });
  expect(await page(product, `?limit=3&before=${m2}`)).toEqual({ ids: [m1], nextBefore: null });

  expect(await page(product, '?limit=2')).toEqual({ ids: [m4, m3], nextBefore: m3 });
  expect(await page(product, `?limit=2&before=${m3}`)).toEqual({ ids: [m2, m1], nextBefore: null });

  expect(await page(product, `?before=${m1}`)).toEqual({ ids: [], nextBefore: null });
});

test('Movements recorded between two page requests cause no repeated or missing items', async () => {
  const product = await createProduct();
  const [m1, m2, m3, m4] = await recordIncomes(product, 4);

  const first = await page(product, '?limit=2');
  await recordIncomes(product, 3);
  const second = await page(product, `?limit=2&before=${first.nextBefore}`);

  expect(first.ids).toEqual([m4, m3]);
  expect(second).toEqual({ ids: [m2, m1], nextBefore: null });
});

test('a page has 50 Movements by default and at most 100', async () => {
  const product = await createProduct();
  const ids = (await recordIncomes(product, 101)).reverse();

  expect(await page(product)).toEqual({ ids: ids.slice(0, 50), nextBefore: ids[49] });
  expect(await page(product, '?limit=1')).toEqual({ ids: ids.slice(0, 1), nextBefore: ids[0] });
  expect(await page(product, '?limit=100')).toEqual({ ids: ids.slice(0, 100), nextBefore: ids[99] });
});

describe.each(['limit', 'before'])('the query parameter %s', (name) => {
  let product: number;
  beforeAll(async () => {
    product = await createProduct();
  });

  test.each([
    ['empty', ''],
    ['zero', '0'],
    ['negative', '-1'],
    ['a fraction', '1.5'],
    ['a whole number with decimal places', '1.0'],
    ['in exponent form', '1e1'],
    ['hexadecimal', '0x1'],
    ['with a leading zero', '01'],
    ['with a leading space', '%205'],
    ['with a trailing line break', '5%0A'],
    ['with a plus sign', '%2B5'],
    ['not a number', 'abc'],
    ['too large', '9'.repeat(30)],
    ['repeated', `5&${name}=5`],
  ])('answers 400 if it is %s', async (_case, value) => {
    expectInvalidQuery(await history(product, `?${name}=${value}`), name);
  });
});

test('a limit of 101 answers 400', async () => {
  expectInvalidQuery(await history(await createProduct(), '?limit=101'), 'limit');
});

test('the error message names each invalid parameter and does not repeat the submitted values', async () => {
  const response = await history(await createProduct(), '?limit=secret1&before=secret2');

  expect(response.status).toBe(400);
  expect(response.body.error.message).toMatch(/limit: .+; before: /);
  expect(response.body.error.message).not.toContain('secret');
});

test('each Movement shows its own author, even if that User is now inactive', async () => {
  const olha = await logInAgent(app, 'olha@example.com');
  const product = await createProduct();
  await recordIncomes(product, 1);
  await olha.post(`/products/${product}/incomes`).send({ quantity: 1 }).expect(201);
  db.update(users).set({ isActive: false }).where(eq(users.email, 'olha@example.com')).run();

  const response = await history(product);

  expect(response.status).toBe(200);
  expect(response.body.items.map(({ user }: { user: { email: string } }) => user.email)).toEqual([
    'olha@example.com',
    'ivan@example.com',
  ]);
});

test('an Archived Product still shows its history', async () => {
  const product = await createProduct();
  const [income] = await recordIncomes(product, 1);
  const writeOff = await agent.post(`/products/${product}/write-offs`).send({ quantity: 1 }).expect(201);
  await agent.post(`/products/${product}/archive`).expect(200);

  expect(await page(product)).toEqual({ ids: [writeOff.body.id, income], nextBefore: null });
});

test.each(['999999', '0', '-1', '01', '1.0', 'abc', '9'.repeat(30)])('the Product id %s answers 404', async (id) => {
  const response = await history(id);

  expect(response.status).toBe(404);
  expect(response.body).toEqual({ error: { statusCode: 404, code: 'NOT_FOUND', message: 'Product not found' } });
});

test('GET /products/:id/movements answers 401 without a valid session', async () => {
  const response = await request(app).get(`/products/${await createProduct()}/movements`);

  expect(response.status).toBe(401);
  expect(response.body.error.code).toBe('UNAUTHORIZED');
});

let lastSku = 0;

/** Creates a Product and returns its id. */
async function createProduct(): Promise<number> {
  lastSku += 1;
  const response = await agent
    .post('/products')
    .send({ name: 'Flour', sku: `HIS-${lastSku}`, unit: 'kg' })
    .expect(201);
  return response.body.id;
}

/** Records Incomes one after another and returns their ids, oldest first. */
async function recordIncomes(productId: number, count: number): Promise<number[]> {
  const ids: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const response = await agent.post(`/products/${productId}/incomes`).send({ quantity: 1 }).expect(201);
    ids.push(response.body.id);
  }
  return ids;
}

function history(productId: number | string, query = '') {
  return agent.get(`/products/${productId}/movements${query}`);
}

/** Requests a page and returns the ids of its Movements with `nextBefore`. */
async function page(productId: number, query = ''): Promise<{ ids: number[]; nextBefore: number | null }> {
  const { body } = await history(productId, query).expect(200);
  return { ids: body.items.map(({ id }: { id: number }) => id), nextBefore: body.nextBefore };
}

function expectInvalidQuery(response: request.Response, parameter: string) {
  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: {
      statusCode: 400,
      code: 'BAD_REQUEST',
      message: expect.stringMatching(new RegExp(`^Invalid query parameters: ${parameter}: .`)),
    },
  });
}
