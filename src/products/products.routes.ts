import { eq } from 'drizzle-orm';
import { Router } from 'express';
import { ApiError } from '../api-error.js';
import type { AppDatabase } from '../db/database.js';
import { validateBody } from '../validate-body.js';
import { findProduct, selectProducts } from './product-queries.js';
import { productResponse } from './product-response.js';
import { createProductSchema } from './products.schemas.js';
import { products } from './products.table.js';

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
    // A new Product has no Movements.
    res.status(201).json(productResponse({ ...product, balance: 0 }));
  });

  router.get('/products', (_req, res) => {
    const items = selectProducts(db)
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
