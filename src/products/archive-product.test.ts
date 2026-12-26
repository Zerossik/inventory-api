import request from 'supertest';
import { beforeAll, expect, test } from 'vitest';
import { logInAgent, testApp } from '../test-app.js';

// The tests share one application, because a login is slow. Each test creates its own Products.
const app = testApp();
let agent: Awaited<ReturnType<typeof logInAgent>>;

beforeAll(async () => {
  agent = await logInAgent(app);
});

test('POST /products/:id/archive answers 200 with the Archived Product, which still opens on its own', async () => {
  const product = await createProduct();

  const response = await agent.post(`/products/${product.id}/archive`);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ ...product, isArchived: true });
  expect(await viewProduct(product.id)).toEqual({ ...product, isArchived: true });
});

test('archiving with a Balance above zero answers 409 and changes nothing', async () => {
  const product = await createProduct();
  await record(product.id, 'incomes', 0.001).expect(201);

  const response = await agent.post(`/products/${product.id}/archive`);

  expectConflict(response, 'A Product with a Balance above zero cannot be archived');
  expect(await viewProduct(product.id)).toEqual({ ...product, balance: 0.001 });
});

test('archiving changes only the Product with the id', async () => {
  const product = await createProduct();
  const other = await createProduct();

  await agent.post(`/products/${product.id}/archive`).expect(200);

  expect(await viewProduct(other.id)).toEqual(other);
});

test('a Product returned from the archive keeps its Movements and accepts new ones', async () => {
  const product = await createProduct();
  await record(product.id, 'incomes', 1.5).expect(201);
  await record(product.id, 'write-offs', 1.5).expect(201);
  await agent.post(`/products/${product.id}/archive`).expect(200);

  const response = await agent.post(`/products/${product.id}/unarchive`);

  expect(response.status).toBe(200);
  expect(response.body).toEqual(product);
  await record(product.id, 'incomes', 2).expect(201);
  await record(product.id, 'write-offs', 0.5).expect(201);
  expect(await viewProduct(product.id)).toEqual({ ...product, balance: 1.5 });
});

test('archiving an Archived Product answers 200 and changes nothing', async () => {
  const product = await createProduct();
  await agent.post(`/products/${product.id}/archive`).expect(200);

  const response = await agent.post(`/products/${product.id}/archive`);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ ...product, isArchived: true });
  expect(await viewProduct(product.id)).toEqual({ ...product, isArchived: true });
});

test('unarchiving an active Product answers 200 and changes nothing', async () => {
  const product = await createProduct();
  await record(product.id, 'incomes', 1.5).expect(201);

  const response = await agent.post(`/products/${product.id}/unarchive`);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ ...product, balance: 1.5 });
  expect(await viewProduct(product.id)).toEqual({ ...product, balance: 1.5 });
});

test.each(['incomes', 'write-offs'] as const)(
  'POST /products/:id/%s of an Archived Product answers 409 and records nothing',
  async (path) => {
    const product = await createProduct();
    await agent.post(`/products/${product.id}/archive`).expect(200);

    const response = await record(product.id, path, 1);

    expectConflict(response, 'The Product is archived');
    expect(await viewProduct(product.id)).toEqual({ ...product, isArchived: true });
  },
);

test('simultaneous archiving and Incomes never leave an Archived Product with a Balance', async () => {
  const product = await createProduct();

  const [archiving, income] = await Promise.all([
    agent.post(`/products/${product.id}/archive`),
    record(product.id, 'incomes', 1),
  ]);

  // Either request can be first, and the other one is then rejected.
  expect([archiving.status, income.status].sort()).toEqual(archiving.status === 200 ? [200, 409] : [201, 409]);
  const { isArchived, balance } = await viewProduct(product.id);
  expect({ isArchived, balance }).toEqual(
    archiving.status === 200 ? { isArchived: true, balance: 0 } : { isArchived: false, balance: 1 },
  );
});

test.each([
  ['Latin', 'arc-used', 'Arc-Used'],
  ['Cyrillic', 'цвях-арх', 'Цвях-Арх'],
])('the SKU of an Archived Product stays occupied: %s', async (_letters, sku, sameSku) => {
  const product = await createProduct(sku);
  await agent.post(`/products/${product.id}/archive`).expect(200);

  const response = await agent.post('/products').send({ name: 'Nail', sku: sameSku, unit: 'pcs' });

  expectConflict(response, 'SKU is already used');
});

test.each(['archive', 'unarchive'])(
  'POST /products/:id/%s answers 404 for an unknown or malformed id',
  async (action) => {
    for (const id of ['999999', '0', '-1', '01', '1.0', 'abc']) {
      const response = await agent.post(`/products/${id}/${action}`);

      expect(response.status, id).toBe(404);
      expect(response.body, id).toEqual({
        error: { statusCode: 404, code: 'NOT_FOUND', message: 'Product not found' },
      });
    }
  },
);

test('archiving and unarchiving answer 401 without a valid session and change nothing', async () => {
  const active = await createProduct();
  const archived = await createProduct();
  await agent.post(`/products/${archived.id}/archive`).expect(200);

  for (const path of [`/products/${active.id}/archive`, `/products/${archived.id}/unarchive`]) {
    const response = await request(app).post(path);

    expect(response.status, path).toBe(401);
    expect(response.body.error.code, path).toBe('UNAUTHORIZED');
  }
  expect((await viewProduct(active.id)).isArchived).toBe(false);
  expect((await viewProduct(archived.id)).isArchived).toBe(true);
});

let lastSku = 0;

/** Creates a Product, by default with a new SKU, and returns it. */
async function createProduct(sku?: string) {
  lastSku += 1;
  const { body } = await agent
    .post('/products')
    .send({ name: 'Flour', sku: sku ?? `ARC-${lastSku}`, unit: 'kg' })
    .expect(201);
  return body;
}

async function viewProduct(id: number) {
  const { body } = await agent.get(`/products/${id}`).expect(200);
  return body;
}

function record(productId: number, path: 'incomes' | 'write-offs', quantity: number) {
  return agent.post(`/products/${productId}/${path}`).send({ quantity });
}

function expectConflict(response: request.Response, message: string) {
  expect(response.status).toBe(409);
  expect(response.body).toEqual({ error: { statusCode: 409, code: 'CONFLICT', message } });
}
