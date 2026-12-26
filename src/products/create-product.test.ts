import request from 'supertest';
import { beforeAll, expect, test } from 'vitest';
import { logInAgent, testApp } from '../test-app.js';

// The tests share one application, because a login is slow. Each test uses its own SKUs.
let agent: Awaited<ReturnType<typeof logInAgent>>;

beforeAll(async () => {
  agent = await logInAgent(testApp());
});

test('POST /products answers 201 with the active Product and a zero Balance', async () => {
  const response = await agent.post('/products').send({ name: 'Flour', sku: 'FL-1', unit: 'kg' });

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    id: expect.any(Number),
    name: 'Flour',
    sku: 'FL-1',
    unit: 'kg',
    isArchived: false,
    balance: 0,
  });
});

test('the name and SKU are trimmed, and the SKU is converted to uppercase', async () => {
  const response = await agent
    .post('/products')
    .send({ name: '  Борошно вищого ґатунку\n', sku: ' їжа-ab1 ', unit: 'kg' });

  expect(response.status).toBe(201);
  expect(response.body).toMatchObject({ name: 'Борошно вищого ґатунку', sku: 'ЇЖА-AB1' });
});

test.each([
  ['Latin', 'used-1', 'Used-1'],
  ['Cyrillic', 'цвях-1', 'Цвях-1'],
])('an SKU that is already used answers 409 in another letter case: %s', async (_case, sku, sameSku) => {
  await agent.post('/products').send({ name: 'Nail', sku, unit: 'pcs' }).expect(201);

  const response = await agent.post('/products').send({ name: 'Screw', sku: ` ${sameSku} `, unit: 'kg' });

  expect(response.status).toBe(409);
  expect(response.body).toEqual({ error: { statusCode: 409, code: 'CONFLICT', message: 'SKU is already used' } });
});

test('two simultaneous requests with one SKU create one Product', async () => {
  const create = () => agent.post('/products').send({ name: 'Paint', sku: 'race-1', unit: 'l' });

  const responses = await Promise.all([create(), create()]);

  expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
});

test('two Products can have the same name', async () => {
  const first = await agent.post('/products').send({ name: 'Rope', sku: 'ROPE-1', unit: 'm' });
  const second = await agent.post('/products').send({ name: 'Rope', sku: 'ROPE-2', unit: 'm' });

  expect([first.status, second.status]).toEqual([201, 201]);
  expect(second.body.id).not.toBe(first.body.id);
});

test.each(['pcs', 'l', 'ml', 'kg', 'm'])('the Unit %s is accepted', async (unit) => {
  const response = await agent.post('/products').send({ name: 'Water', sku: `unit-${unit}`, unit });

  expect(response.status).toBe(201);
  expect(response.body.unit).toBe(unit);
});

test.each([
  ['a name of 1 character', { name: 'я', sku: 'limit-1' }],
  ['a name of 200 characters, without surrounding spaces', { name: ` ${'я'.repeat(200)} `, sku: 'limit-2' }],
  ['an SKU of 1 character', { name: 'Glue', sku: 'q' }],
  ['an SKU of 50 characters, without surrounding spaces', { name: 'Glue', sku: ` ${'ж'.repeat(50)} ` }],
])('%s is accepted', async (_case, body) => {
  const response = await agent.post('/products').send({ ...body, unit: 'pcs' });

  expect(response.status).toBe(201);
});

const valid = { name: 'Tape', sku: 'BAD-1', unit: 'm' };

test.each([
  ['a missing name', { ...valid, name: undefined }, /name/],
  ['a name that is not a string', { ...valid, name: 42 }, /name/],
  ['an empty name', { ...valid, name: '' }, /name/],
  ['a name of only spaces', { ...valid, name: '   ' }, /name/],
  ['a name of 201 characters', { ...valid, name: 'a'.repeat(201) }, /name/],
  ['a missing SKU', { ...valid, sku: undefined }, /sku/],
  ['an SKU that is not a string', { ...valid, sku: 42 }, /sku/],
  ['an empty SKU', { ...valid, sku: '' }, /sku/],
  ['an SKU of only spaces', { ...valid, sku: '   ' }, /sku/],
  ['an SKU of 51 characters', { ...valid, sku: 'a'.repeat(51) }, /sku/],
  ['a missing Unit', { ...valid, unit: undefined }, /unit/],
  ['an unknown Unit', { ...valid, unit: 'g' }, /unit/],
  ['a Unit in another letter case', { ...valid, unit: 'KG' }, /unit/],
  ['a missing body', undefined, /body/],
])('%s answers 400', async (_case, body, reason) => {
  const response = await agent.post('/products').send(body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { statusCode: 400, code: 'BAD_REQUEST', message: expect.stringMatching(reason) },
  });
});

test('POST /products answers 401 without a valid session', async () => {
  const response = await request(testApp()).post('/products').send(valid);

  expect(response.status).toBe(401);
  expect(response.body.error.code).toBe('UNAUTHORIZED');
});
