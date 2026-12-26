import { Router } from 'express';
import { currentUser } from '../auth/authentication.js';
import type { AppDatabase } from '../db/database.js';
import { validateBody } from '../validate-body.js';
import { movementResponse } from './movement-response.js';
import { movementSchemas } from './movements.schemas.js';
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

  return router;
}
