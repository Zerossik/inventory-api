import request from 'supertest';
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { logInAgent, testApp } from '../test-app.js';

// The tests share one application, because a login is slow. Each test creates its own Products.
const app = testApp();
let agent: Awaited<ReturnType<typeof logInAgent>>;

beforeAll(async () => {
  agent = await logInAgent(app);
});

afterEach(() => {
  vi.useRealTimers();
});

test('POST /products/:id/incomes answers 201 with the Movement', async () => {
  const me = await agent.get('/auth/me').expect(200);
  const id = await createProduct('kg');
  // Only the date is fake: the requests need real timers.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date() });
  const now = new Date(Math.floor(Date.now() / 1000) * 1000).toISOString();

  const response = await agent.post(`/products/${id}/incomes`).send({ quantity: 1.5, comment: '  З ринку\n' });

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    id: expect.any(Number),
    type: 'income',
    quantity: 1.5,
    comment: 'З ринку',
    createdAt: now,
    user: { id: me.body.id, email: 'ivan@example.com' },
  });
});

test('the author and the time come from the server, even if the body has others', async () => {
  const olha = await logInAgent(app, 'olha@example.com');
  const me = await olha.get('/auth/me').expect(200);
  const id = await createProduct('pcs');
  const past = '2020-01-01T00:00:00.000Z';

  const response = await olha.post(`/products/${id}/incomes`).send({
    quantity: 1,
    type: 'write-off',
    createdAt: past,
    userId: me.body.id - 1,
    user: { id: me.body.id - 1, email: 'ivan@example.com' },
  });

  expect(response.status).toBe(201);
  expect(response.body.type).toBe('income');
  expect(response.body.user).toEqual({ id: me.body.id, email: 'olha@example.com' });
  expect(Date.parse(response.body.createdAt)).toBeGreaterThan(Date.parse(past));
  expect(await balances(id)).toEqual({ one: 1, inList: 1 });
});

test('each Income immediately changes the Balance of its own Product only', async () => {
  const flour = await createProduct('kg');
  const nails = await createProduct('pcs');
  const empty = await createProduct('m');

  await recordIncome(flour, { quantity: 1.5 }).expect(201);
  expect(await balances(flour)).toEqual({ one: 1.5, inList: 1.5 });

  await recordIncome(nails, { quantity: 7 }).expect(201);
  await recordIncome(flour, { quantity: 2.25 }).expect(201);
  expect(await balances(flour)).toEqual({ one: 3.75, inList: 3.75 });
  expect(await balances(nails)).toEqual({ one: 7, inList: 7 });
  expect(await balances(empty)).toEqual({ one: 0, inList: 0 });
});

test.each([
  [[0.1, 0.2], 0.3],
  [Array(10).fill(0.1), 1],
  [[999_999.999, 0.001, 1.005], 1_000_001.005],
])('Incomes of %j give the exact Balance %d', async (quantities, balance) => {
  const id = await createProduct('kg');

  for (const quantity of quantities) {
    await recordIncome(id, { quantity }).expect(201);
  }

  expect(await balances(id)).toEqual({ one: balance, inList: balance });
});

describe.each(['kg', 'l', 'm'])('a quantity in %s', (unit) => {
  let id: number;
  beforeAll(async () => {
    id = await createProduct(unit);
  });

  // Some of these decimals, such as 1.001 and 1.005, do not give a whole number when multiplied by 1000.
  test.each([
    0.001, 0.29, 1, 1.005, 1.1, 4.35, 8.2, 16.001, 1.001, 999_990.009, 999_990.013, 999_999.001, 999_999.99,
    999_999.999, 1_000_000,
  ])('%d is accepted and returned unchanged', async (quantity) => {
    const response = await recordIncome(id, { quantity });

    expect(response.status).toBe(201);
    expect(response.body.quantity).toBe(quantity);
  });

  test.each([
    0, -1, -0.001, 0.0009, 0.0011, 1.0005, 1.0049, 1.00500001, 999_999.0001, 999_999.9989, 999_999.9991, 999_999.9999,
    1_000_000.0001, 1_000_000.001, 1_000_001,
  ])('%d answers 400', async (quantity) => {
    expectInvalid(await recordIncome(id, { quantity }), /quantity/);
  });
});

describe.each(['pcs', 'ml'])('a quantity in %s', (unit) => {
  let id: number;
  beforeAll(async () => {
    id = await createProduct(unit);
  });

  test.each([1, 2, 999_999, 1_000_000])('%d is accepted and returned unchanged', async (quantity) => {
    const response = await recordIncome(id, { quantity });

    expect(response.status).toBe(201);
    expect(response.body.quantity).toBe(quantity);
  });

  test.each([0, -1, 0.001, 0.5, 0.999, 1.001, 1.5, 999_999.999, 1_000_000.001, 1_000_001])(
    '%d answers 400',
    async (quantity) => {
      expectInvalid(await recordIncome(id, { quantity }), /quantity/);
    },
  );
});

test.each([
  ['a missing quantity', {}, /quantity/],
  ['a quantity of null', { quantity: null }, /quantity/],
  ['a quantity that is a string', { quantity: '1' }, /quantity/],
  ['a comment that is not a string', { quantity: 1, comment: 42 }, /comment/],
  ['a comment of 501 characters', { quantity: 1, comment: 'я'.repeat(501) }, /comment/],
  ['a missing body', undefined, /body/],
])('%s answers 400 and records nothing', async (_case, body, reason) => {
  const id = await createProduct('kg');

  expectInvalid(await recordIncome(id, body), reason);
  expect(await balances(id)).toEqual({ one: 0, inList: 0 });
});

test.each([
  ['missing', undefined, null],
  ['null', null, null],
  ['empty', '', null],
  ['only spaces', ' \n ', null],
  ['of 500 characters, without surrounding spaces', ` ${'я'.repeat(500)} `, 'я'.repeat(500)],
])('a comment that is %s is accepted', async (_case, comment, expected) => {
  const id = await createProduct('kg');

  const response = await recordIncome(id, { quantity: 1, comment });

  expect(response.status).toBe(201);
  expect(response.body.comment).toBe(expected);
});

test.each(['999999', '0', '-1', '01', '1.0', 'abc', '9'.repeat(30)])('the Product id %s answers 404', async (id) => {
  const response = await recordIncome(id, { quantity: 1 });

  expect(response.status).toBe(404);
  expect(response.body).toEqual({ error: { statusCode: 404, code: 'NOT_FOUND', message: 'Product not found' } });
});

test('POST /products/:id/incomes answers 401 without a valid session and records nothing', async () => {
  const id = await createProduct('kg');

  const response = await request(app).post(`/products/${id}/incomes`).send({ quantity: 1 });

  expect(response.status).toBe(401);
  expect(response.body.error.code).toBe('UNAUTHORIZED');
  expect(await balances(id)).toEqual({ one: 0, inList: 0 });
});

let lastSku = 0;

/** Creates a Product with the Unit and returns its id. */
async function createProduct(unit: string): Promise<number> {
  lastSku += 1;
  const response = await agent
    .post('/products')
    .send({ name: 'Flour', sku: `INC-${lastSku}`, unit })
    .expect(201);
  return response.body.id;
}

function recordIncome(productId: number | string, body?: object) {
  return agent.post(`/products/${productId}/incomes`).send(body);
}

/** Returns the Balance of the Product on its own and in the list. */
async function balances(id: number) {
  const one = await agent.get(`/products/${id}`).expect(200);
  const list = await agent.get('/products').expect(200);
  const inList = list.body.items.find((product: { id: number }) => product.id === id);
  return { one: one.body.balance, inList: inList?.balance };
}

function expectInvalid(response: request.Response, reason: RegExp) {
  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { statusCode: 400, code: 'BAD_REQUEST', message: expect.stringMatching(reason) },
  });
}
