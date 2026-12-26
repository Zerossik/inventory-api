import request from 'supertest';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';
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

test('POST /products/:id/write-offs answers 201 with the Movement', async () => {
  const me = await agent.get('/auth/me').expect(200);
  const id = await createProduct('kg', 5);
  // Only the date is fake: the requests need real timers.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date() });
  const now = new Date(Math.floor(Date.now() / 1000) * 1000).toISOString();

  const response = await writeOff(id, { quantity: 1.5, comment: '  Продано\n' });

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    id: expect.any(Number),
    type: 'write-off',
    quantity: 1.5,
    comment: 'Продано',
    createdAt: now,
    user: { id: me.body.id, email: 'ivan@example.com' },
  });
});

test('the author, the time and the type come from the server, even if the body has others', async () => {
  const olha = await logInAgent(app, 'olha@example.com');
  const me = await olha.get('/auth/me').expect(200);
  const id = await createProduct('pcs', 3);
  const past = '2020-01-01T00:00:00.000Z';

  const response = await olha.post(`/products/${id}/write-offs`).send({
    quantity: 1,
    type: 'income',
    createdAt: past,
    userId: me.body.id - 1,
    user: { id: me.body.id - 1, email: 'ivan@example.com' },
  });

  expect(response.status).toBe(201);
  expect(response.body.type).toBe('write-off');
  expect(response.body.user).toEqual({ id: me.body.id, email: 'olha@example.com' });
  expect(Date.parse(response.body.createdAt)).toBeGreaterThan(Date.parse(past));
  expect(await balances(id)).toEqual({ one: 2, inList: 2 });
});

test('each Write-off immediately lowers the Balance of its own Product only', async () => {
  const flour = await createProduct('kg', 5);
  const nails = await createProduct('pcs', 7);

  await writeOff(flour, { quantity: 1.5 }).expect(201);
  expect(await balances(flour)).toEqual({ one: 3.5, inList: 3.5 });

  await writeOff(flour, { quantity: 0.001 }).expect(201);
  expect(await balances(flour)).toEqual({ one: 3.499, inList: 3.499 });
  expect(await balances(nails)).toEqual({ one: 7, inList: 7 });
});

test.each([
  ['pcs', [3], 3],
  ['kg', [0.1, 0.2], 0.3],
  ['l', Array(10).fill(0.1), 1],
  ['m', [1.005, 4.35, 8.2], 13.555],
])('a Write-off of the whole Balance in %s after Incomes of %j leaves exactly 0', async (unit, incomes, quantity) => {
  const id = await createProduct(unit, ...incomes);

  await writeOff(id, { quantity }).expect(201);

  expect(await balances(id)).toEqual({ one: 0, inList: 0 });
});

test.each([
  ['kg', [1, 0.5], 1.501, 1.5],
  ['pcs', [3], 4, 3],
  ['ml', [], 1, 0],
])(
  'a Write-off in %s larger than the Balance answers 409 with the available quantity and records nothing',
  async (unit, incomes, quantity, available) => {
    const id = await createProduct(unit, ...incomes);

    expectConflict(
      await writeOff(id, { quantity }),
      `The Write-off exceeds the Balance. Available quantity: ${available} ${unit}`,
    );
    expect(await balances(id)).toEqual({ one: available, inList: available });
  },
);

test('of simultaneous Write-offs that together exceed the Balance, only those that fit succeed', async () => {
  const id = await createProduct('kg', 1);

  const responses = await Promise.all(Array.from({ length: 10 }, () => writeOff(id, { quantity: 0.3 })));

  const statuses = responses.map((response) => response.status).sort();
  expect(statuses).toEqual([201, 201, 201, 409, 409, 409, 409, 409, 409, 409]);
  expect(await balances(id)).toEqual({ one: 0.1, inList: 0.1 });
});

// The Balance is above the limit, so only the limit can reject the quantity.
test.each([
  ['kg', 0.001],
  ['kg', 1_000_000],
  ['pcs', 1],
  ['pcs', 1_000_000],
])('a quantity in %s of %d is accepted', async (unit, quantity) => {
  const id = await createProduct(unit, 1_000_000, 2);

  const response = await writeOff(id, { quantity });

  expect(response.status).toBe(201);
  expect(response.body.quantity).toBe(quantity);
});

test.each([
  ['kg', { quantity: 0 }, /quantity/],
  ['kg', { quantity: -1 }, /quantity/],
  ['kg', { quantity: 1.0005 }, /quantity/],
  ['kg', { quantity: 1_000_000.001 }, /quantity/],
  ['pcs', { quantity: 0.5 }, /quantity/],
  ['pcs', { quantity: 1_000_001 }, /quantity/],
  ['kg', {}, /quantity/],
  ['kg', { quantity: 1, comment: 'я'.repeat(501) }, /comment/],
  ['kg', undefined, /body/],
])('in %s, the body %j answers 400 and records nothing', async (unit, body, reason) => {
  const id = await createProduct(unit, 1_000_000, 2);

  const response = await writeOff(id, body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { statusCode: 400, code: 'BAD_REQUEST', message: expect.stringMatching(reason) },
  });
  expect(await balances(id)).toEqual({ one: 1_000_002, inList: 1_000_002 });
});

test.each([undefined, '', ' \n '])('the comment %j is returned as null', async (comment) => {
  const id = await createProduct('kg', 1);

  const response = await writeOff(id, { quantity: 1, comment });

  expect(response.status).toBe(201);
  expect(response.body.comment).toBeNull();
});

test.each(['999999', '0', '01', 'abc'])('the Product id %s answers 404', async (id) => {
  const response = await writeOff(id, { quantity: 1 });

  expect(response.status).toBe(404);
  expect(response.body).toEqual({ error: { statusCode: 404, code: 'NOT_FOUND', message: 'Product not found' } });
});

test('POST /products/:id/write-offs answers 401 without a valid session and records nothing', async () => {
  const id = await createProduct('kg', 2);

  const response = await request(app).post(`/products/${id}/write-offs`).send({ quantity: 1 });

  expect(response.status).toBe(401);
  expect(response.body.error.code).toBe('UNAUTHORIZED');
  expect(await balances(id)).toEqual({ one: 2, inList: 2 });
});

let lastSku = 0;

/** Creates a Product with the Unit, records an Income for each quantity, and returns the id of the Product. */
async function createProduct(unit: string, ...incomes: number[]): Promise<number> {
  lastSku += 1;
  const response = await agent
    .post('/products')
    .send({ name: 'Flour', sku: `OUT-${lastSku}`, unit })
    .expect(201);
  const { id } = response.body;
  for (const quantity of incomes) {
    await agent.post(`/products/${id}/incomes`).send({ quantity }).expect(201);
  }
  return id;
}

function writeOff(productId: number | string, body?: object) {
  return agent.post(`/products/${productId}/write-offs`).send(body);
}

/** Returns the Balance of the Product on its own and in the list. */
async function balances(id: number) {
  const one = await agent.get(`/products/${id}`).expect(200);
  const list = await agent.get('/products').expect(200);
  const inList = list.body.items.find((product: { id: number }) => product.id === id);
  return { one: one.body.balance, inList: inList?.balance };
}

function expectConflict(response: request.Response, message: string) {
  expect(response.status).toBe(409);
  expect(response.body).toEqual({ error: { statusCode: 409, code: 'CONFLICT', message } });
}
