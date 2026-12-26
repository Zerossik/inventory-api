import request from 'supertest';
import { beforeAll, expect, test } from 'vitest';
import { logInAgent, testApp } from '../test-app.js';
import { createProduct, expectConflict } from './test-helpers.js';

// The tests share one application, because a login is slow. Each test uses its own SKUs.
const app = testApp();
let agent: Awaited<ReturnType<typeof logInAgent>>;

beforeAll(async () => {
  agent = await logInAgent(app);
});

test.each([
  ['name', { name: '  Борошно\n' }, { name: 'Борошно' }],
  ['SKU', { sku: ' їжа-ab1 ' }, { sku: 'ЇЖА-AB1' }],
  ['Unit', { unit: 'l' }, { unit: 'l' }],
  ['name, SKU and Unit', { name: 'Milk', sku: 'milk-1', unit: 'ml' }, { name: 'Milk', sku: 'MILK-1', unit: 'ml' }],
])('PATCH /products/:id changes only the fields in the body: %s', async (field, body, changes) => {
  const product = await createProduct(agent, { sku: `only ${field}` });

  const response = await agent.patch(`/products/${product.id}`).send(body);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ ...product, ...changes });
  expect((await agent.get(`/products/${product.id}`)).body).toEqual({ ...product, ...changes });
});

test('an edit does not change other Products', async () => {
  const other = await createProduct(agent, { sku: 'other-1' });
  const product = await createProduct(agent, { sku: 'other-2' });

  await agent.patch(`/products/${product.id}`).send({ name: 'Milk', unit: 'l' }).expect(200);

  expect((await agent.get(`/products/${other.id}`)).body).toEqual(other);
});

test.each([
  ['a missing body', undefined, /body/],
  ['an empty body', {}, /name, sku or unit/],
  ['a body with only other fields', { isArchived: true, balance: 5 }, /name, sku or unit/],
  ['an empty name', { name: '' }, /name/],
  ['a null name', { name: null }, /name/],
  ['a name of 201 characters', { name: 'a'.repeat(201) }, /name/],
  ['an SKU of only spaces', { sku: '   ' }, /sku/],
  ['an SKU of 51 characters', { sku: 'a'.repeat(51) }, /sku/],
  ['an unknown Unit', { unit: 'g' }, /unit/],
  ['a valid name with an invalid Unit', { name: 'Milk', unit: 'KG' }, /unit/],
])('%s answers 400 and changes nothing', async (reason, body, message) => {
  const product = await createProduct(agent, { sku: `bad ${reason}` });

  const response = await agent.patch(`/products/${product.id}`).send(body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { statusCode: 400, code: 'BAD_REQUEST', message: expect.stringMatching(message) },
  });
  expect((await agent.get(`/products/${product.id}`)).body).toEqual(product);
});

test.each([
  ['Latin', 'used-1', 'Used-1'],
  ['Cyrillic', 'цвях-1', 'Цвях-1'],
])('an SKU of another Product answers 409 in another letter case: %s', async (letters, sku, sameSku) => {
  await createProduct(agent, { sku });
  const product = await createProduct(agent, { sku: `free ${letters}` });

  const response = await agent.patch(`/products/${product.id}`).send({ name: 'Nail', sku: ` ${sameSku} ` });

  expectConflict(response, 'SKU is already used');
  expect((await agent.get(`/products/${product.id}`)).body).toEqual(product);
});

test("the Product's own SKU is accepted in another letter case", async () => {
  const product = await createProduct(agent, { sku: 'Цвях-own' });

  const response = await agent.patch(`/products/${product.id}`).send({ name: 'Nail', sku: 'цВЯХ-OWN' });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ ...product, name: 'Nail' });
});

test('the name and SKU can change when the Product has Movements, and the Balance and history stay the same', async () => {
  const product = await createProduct(agent, { sku: 'moved-1' });
  await agent.post(`/products/${product.id}/incomes`).send({ quantity: 1.5 }).expect(201);
  const before = await agent.get(`/products/${product.id}/movements`).expect(200);
  expect(before.body.items).toHaveLength(1);

  // The current Unit is not a change, so it is accepted.
  const response = await agent.patch(`/products/${product.id}`).send({ name: 'Milk', sku: 'moved-2', unit: 'kg' });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ ...product, name: 'Milk', sku: 'MOVED-2', balance: 1.5 });
  expect((await agent.get(`/products/${product.id}/movements`)).body).toEqual(before.body);
});

test('the name and SKU of an Archived Product can change, which frees its SKU for another Product', async () => {
  const product = await createProduct(agent, { sku: 'archived-1' });
  await agent.post(`/products/${product.id}/archive`).expect(200);

  const response = await agent.patch(`/products/${product.id}`).send({ name: 'Old flour', sku: 'archived-2' });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ ...product, name: 'Old flour', sku: 'ARCHIVED-2', isArchived: true });
  await createProduct(agent, { sku: 'archived-1' });
});

test('a different Unit answers 409 after the first Movement and changes no field', async () => {
  const product = await createProduct(agent, { sku: 'moved-3' });
  await agent.post(`/products/${product.id}/incomes`).send({ quantity: 1.5 }).expect(201);

  const response = await agent.patch(`/products/${product.id}`).send({ name: 'Milk', sku: 'moved-4', unit: 'l' });

  expectConflict(response, 'Unit cannot change after the first Movement');
  expect((await agent.get(`/products/${product.id}`)).body).toEqual({ ...product, balance: 1.5 });
});

test('a different Unit answers 409 when the Movements add up to a zero Balance', async () => {
  const product = await createProduct(agent, { sku: 'moved-5' });
  await agent.post(`/products/${product.id}/incomes`).send({ quantity: 1.5 }).expect(201);
  await agent.post(`/products/${product.id}/write-offs`).send({ quantity: 1.5 }).expect(201);
  expect((await agent.get(`/products/${product.id}`)).body.balance).toBe(0);

  const response = await agent.patch(`/products/${product.id}`).send({ unit: 'l' });

  expect(response.status).toBe(409);
});

test.each(['Unit change', 'Income'])(
  'a simultaneous Unit change and Income never leave a changed Unit with a Movement under the old one: %s first',
  async (first) => {
    const product = await createProduct(agent, { sku: `race ${first}` });
    // Only the old Unit allows a fraction, so an accepted Income was recorded under the old Unit.
    const change = () => agent.patch(`/products/${product.id}`).send({ unit: 'pcs' });
    const record = () => agent.post(`/products/${product.id}/incomes`).send({ quantity: 1.5 });

    let edit: request.Response;
    let income: request.Response;
    if (first === 'Income') {
      [income, edit] = await Promise.all([record(), change()]);
    } else {
      [edit, income] = await Promise.all([change(), record()]);
    }

    // Either request can be first, and the other one is then rejected.
    const isChanged = edit.status === 200;
    expect([edit.status, income.status]).toEqual(isChanged ? [200, 400] : [409, 201]);
    expect((await agent.get(`/products/${product.id}`)).body).toEqual(
      isChanged ? { ...product, unit: 'pcs' } : { ...product, balance: 1.5 },
    );
    expect((await agent.get(`/products/${product.id}/movements`)).body.items).toEqual(isChanged ? [] : [income.body]);
  },
);

test.each(['999999', '0', '01', '1abc', 'abc', '%zz'])('PATCH /products/%s answers 404', async (id) => {
  const response = await agent.patch(`/products/${id}`).send({ name: 'Milk' });

  expect(response.status).toBe(404);
  expect(response.body.error.code).toBe('NOT_FOUND');
});

test('PATCH /products/:id answers 401 without a valid session', async () => {
  const product = await createProduct(agent, { sku: 'session-1' });

  const response = await request(app).patch(`/products/${product.id}`).send({ name: 'Milk' });

  expect(response.status).toBe(401);
  expect(response.body.error.code).toBe('UNAUTHORIZED');
  expect((await agent.get(`/products/${product.id}`)).body).toEqual(product);
});
