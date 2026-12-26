import { eq } from 'drizzle-orm';
import { type RequestHandler, Router } from 'express';
import { ApiError } from '../api-error.js';
import type { AppDatabase } from '../db/database.js';
import { validateBody } from '../validate-body.js';
import { validateQuery } from '../validate-query.js';
import { findProduct, selectProducts } from './product-queries.js';
import { productResponse } from './product-response.js';
import { createProductSchema, productListQuerySchema } from './products.schemas.js';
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

  router.get('/products', (req, res) => {
    const { archived } = validateQuery(productListQuerySchema, req.query);
    const items = selectProducts(db)
      .where(eq(products.isArchived, archived))
      .all()
      .sort((a, b) => collator.compare(a.name, b.name) || collator.compare(a.sku, b.sku))
      .map(productResponse);
    res.json({ items });
  });

  router.get('/products/:id', (req, res) => {
    res.json(productResponse(findProduct(db, req.params.id)));
  });

  router.post('/products/:id/archive', setArchived(db, true));
  router.post('/products/:id/unarchive', setArchived(db, false));

  return router;
}

function setArchived(db: AppDatabase, isArchived: boolean): RequestHandler<{ id: string }> {
  return (req, res) => {
    // One transaction, so no Movement can change the Balance between the check and the update.
    const product = db.transaction(
      (tx) => {
        const found = findProduct(tx, req.params.id);
        if (isArchived && found.balance > 0) {
          throw new ApiError(409, 'CONFLICT', 'A Product with a Balance above zero cannot be archived');
        }
        tx.update(products).set({ isArchived }).where(eq(products.id, found.id)).run();
        return { ...found, isArchived };
      },
      { behavior: 'immediate' },
    );
    res.json(productResponse(product));
  };
}
