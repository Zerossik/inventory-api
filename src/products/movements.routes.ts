import { and, desc, eq, lt } from 'drizzle-orm';
import { Router } from 'express';
import { currentUser } from '../auth/authentication.js';
import { users } from '../auth/users.table.js';
import type { AppDatabase } from '../db/database.js';
import { validateBody } from '../validate-body.js';
import { validateQuery } from '../validate-query.js';
import { movementResponse } from './movement-response.js';
import { historyQuerySchema, movementSchemas } from './movements.schemas.js';
import { movements } from './movements.table.js';
import { findProduct } from './product-queries.js';

export function movementRoutes(db: AppDatabase): Router {
  const router = Router();

  router.post('/products/:id/incomes', (req, res) => {
    const user = currentUser(res);

    // One transaction, so the Product cannot change between the checks and the insert.
    const movement = db.transaction(
      (tx) => {
        const product = findProduct(tx, req.params.id);
        const values = validateBody(movementSchemas[product.unit], req.body);
        return tx
          .insert(movements)
          .values({ ...values, productId: product.id, type: 'income', userId: user.id })
          .returning()
          .get();
      },
      { behavior: 'immediate' },
    );
    res.status(201).json(movementResponse(movement, user));
  });

  router.get('/products/:id/movements', (req, res) => {
    const product = findProduct(db, req.params.id);
    const { limit, before } = validateQuery(historyQuerySchema, req.query);

    // One Movement more than the page holds shows whether there is a next page.
    const rows = db
      .select({ movement: movements, user: { id: users.id, email: users.email } })
      .from(movements)
      .innerJoin(users, eq(users.id, movements.userId))
      .where(and(eq(movements.productId, product.id), before === undefined ? undefined : lt(movements.id, before)))
      .orderBy(desc(movements.id))
      .limit(limit + 1)
      .all();
    const items = rows.slice(0, limit).map(({ movement, user }) => movementResponse(movement, user));
    res.json({ items, nextBefore: rows.length > limit ? items.at(-1)?.id : null });
  });

  return router;
}
