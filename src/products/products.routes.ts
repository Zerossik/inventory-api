import { eq } from 'drizzle-orm';
import { Router } from 'express';
import { ApiError } from '../api-error.js';
import type { AppDatabase } from '../db/database.js';
import { validateBody } from '../validate-body.js';
import { productResponse } from './product-response.js';
import { createProductSchema } from './products.schemas.js';
import { type Product, products } from './products.table.js';

// SQLite ignores letter case only for ASCII, so the list is sorted here. The fixed locale gives one order on every server.
const collator = new Intl.Collator('uk', { sensitivity: 'accent' });

export function productRoutes(db: AppDatabase): Router {
  const router = Router();

  router.post('/products', (req, res) => {
    const values = validateBody(createProductSchema, req.body);

    // The unique index decides, so simultaneous requests cannot both succeed.
    const product = db.insert(products).values(values).onConflictDoNothing({ target: products.sku }).returning().get();
    if (!product) {
      throw new ApiError(409, 'CONFLICT', 'SKU is already used');
    }
    res.status(201).json(productResponse(product));
  });

  router.get('/products', (_req, res) => {
    const items = db
      .select()
      .from(products)
      .where(eq(products.isArchived, false))
      .all()
      .sort((a, b) => collator.compare(a.name, b.name) || collator.compare(a.sku, b.sku))
      .map(productResponse);
    res.json({ items });
  });

  router.get('/products/:id', (req, res) => {
    res.json(productResponse(findProduct(db, req.params.id)));
  });

  return router;
}

/** Returns the Product with the id from the path, or throws a 404 error if the id is unknown or malformed. */
function findProduct(db: AppDatabase, id: string): Product {
  const product = /^[1-9]\d*$/.test(id)
    ? db
        .select()
        .from(products)
        .where(eq(products.id, Number(id)))
        .get()
    : undefined;
  if (!product) {
    throw new ApiError(404, 'NOT_FOUND', 'Product not found');
  }
  return product;
}
