import request from 'supertest';
import { expect, test } from 'vitest';
import { logInAgent, testApp } from '../test-app.js';

test('GET /products answers 200 with an empty list when there are no Products', async () => {
  const agent = await logInAgent(testApp());

  const response = await agent.get('/products');

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ items: [] });
});

test('GET /products lists the Products by name without regard to letter case, then by SKU', async () => {
  const agent = await logInAgent(testApp());
  for (const [name, sku] of [
    ['яблуко', 'A-1'],
    ['Їжа', 'A-2'],
    ['banana', 'B-2'],
    ['Йод', 'A-3'],
    ['cherry', 'A-4'],
    ['Banana', 'B-3'],
    ['ґудзик', 'A-5'],
    ['Apple', 'A-6'],
    ['BANANA', 'B-1'],
    ['Абрикос', 'A-7'],
    ['Дошка', 'A-8'],
    ['дошка', 'A-0'],
  ]) {
    await agent.post('/products').send({ name, sku, unit: 'pcs' }).expect(201);
  }

  const response = await agent.get('/products');

  expect(response.status).toBe(200);
  expect(response.body.items.map(({ name, sku }: { name: string; sku: string }) => `${name} ${sku}`)).toEqual([
    'Абрикос A-7',
    'ґудзик A-5',
    'дошка A-0',
    'Дошка A-8',
    'Їжа A-2',
    'Йод A-3',
    'яблуко A-1',
    'Apple A-6',
    'BANANA B-1',
    'banana B-2',
    'Banana B-3',
    'cherry A-4',
  ]);
});

test('a created Product is in the list and on its own in the same format', async () => {
  const agent = await logInAgent(testApp());
  const created = await agent.post('/products').send({ name: 'Milk', sku: 'milk-1', unit: 'l' });
  await agent.post('/products').send({ name: 'Rope', sku: 'rope-1', unit: 'm' }).expect(201);
  const milk = { id: created.body.id, name: 'Milk', sku: 'MILK-1', unit: 'l', isArchived: false, balance: 0 };

  const list = await agent.get('/products');
  const one = await agent.get(`/products/${created.body.id}`);

  expect(list.body.items[0]).toEqual(milk);
  expect(one.status).toBe(200);
  expect(one.body).toEqual(milk);
});

test('an Archived Product is not in the list, but opens on its own', async () => {
  const agent = await logInAgent(testApp());
  const { body } = await agent.post('/products').send({ name: 'Milk', sku: 'MILK-1', unit: 'l' });
  await agent.post(`/products/${body.id}/archive`).expect(200);

  const list = await agent.get('/products');
  const one = await agent.get(`/products/${body.id}`);

  expect(list.body).toEqual({ items: [] });
  expect(one.status).toBe(200);
  expect(one.body).toEqual({ ...body, isArchived: true });
});

test('GET /products?archived=true lists only Archived Products, in the same format and order', async () => {
  const agent = await logInAgent(testApp());
  const created = [];
  for (const [name, sku] of [
    ['яблуко', 'A-1'],
    ['banana', 'B-2'],
    ['Active', 'C-1'],
    ['Їжа', 'A-2'],
    ['Banana', 'B-1'],
  ]) {
    const { body } = await agent.post('/products').send({ name, sku, unit: 'pcs' }).expect(201);
    created.push(body);
  }
  const [apple, banana2, active, food, banana1] = created;
  expect((await agent.get('/products?archived=true')).body).toEqual({ items: [] });
  for (const { id } of [apple, banana2, food, banana1]) {
    await agent.post(`/products/${id}/archive`).expect(200);
  }

  const archived = await agent.get('/products?archived=true');

  expect(archived.status).toBe(200);
  expect(archived.body).toEqual({
    items: [food, apple, banana1, banana2].map((product) => ({ ...product, isArchived: true })),
  });
  for (const path of ['/products', '/products?archived=false']) {
    expect((await agent.get(path)).body, path).toEqual({ items: [active] });
  }
});

test('an invalid archived parameter answers 400', async () => {
  const agent = await logInAgent(testApp());

  for (const query of ['archived=', 'archived=1', 'archived=TRUE', 'archived=yes', 'archived=true&archived=true']) {
    const response = await agent.get(`/products?${query}`);

    expect(response.status, query).toBe(400);
    expect(response.body, query).toEqual({
      error: {
        statusCode: 400,
        code: 'BAD_REQUEST',
        message: expect.stringMatching(/^Invalid query parameters: archived: ./),
      },
    });
  }
});

test('an unknown or malformed id answers 404', async () => {
  const agent = await logInAgent(testApp());
  const { body } = await agent.post('/products').send({ name: 'Milk', sku: 'MILK-1', unit: 'l' });
  expect(body.id).toBe(1);

  for (const id of ['2', '0', '-1', '01', '1.0', '1e0', '0x1', '%201', '1abc', 'abc', '9'.repeat(30), '%zz']) {
    const response = await agent.get(`/products/${id}`);

    expect(response.status, id).toBe(404);
    expect(response.body, id).toEqual({
      error: { statusCode: 404, code: 'NOT_FOUND', message: expect.any(String) },
    });
  }
});

test.each(['/products', '/products/1'])('GET %s answers 401 without a valid session', async (path) => {
  const response = await request(testApp()).get(path);

  expect(response.status).toBe(401);
  expect(response.body.error.code).toBe('UNAUTHORIZED');
});
