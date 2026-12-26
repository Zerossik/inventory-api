import type { Response } from 'supertest';
import { expect } from 'vitest';
import type { logInAgent } from '../test-app.js';

type Agent = Awaited<ReturnType<typeof logInAgent>>;

let lastSku = 0;

/** Creates a Product, by default with a new SKU and in kilograms, and returns it. */
export async function createProduct(agent: Agent, { sku, unit = 'kg' }: { sku?: string; unit?: string } = {}) {
  lastSku += 1;
  const { body } = await agent
    .post('/products')
    .send({ name: 'Flour', sku: sku ?? `TEST-${lastSku}`, unit })
    .expect(201);
  return body;
}

/** Returns the Balance of the Product on its own and in the list. */
export async function balances(agent: Agent, id: number) {
  const one = await agent.get(`/products/${id}`).expect(200);
  const list = await agent.get('/products').expect(200);
  const inList = list.body.items.find((product: { id: number }) => product.id === id);
  return { one: one.body.balance, inList: inList?.balance };
}

export function expectConflict(response: Response, message: string) {
  expect(response.status).toBe(409);
  expect(response.body).toEqual({ error: { statusCode: 409, code: 'CONFLICT', message } });
}
