import { type RequestHandler, Router } from 'express';
import { ApiError } from '../api-error.js';
import { currentUser } from '../auth/authentication.js';
import type { AppDatabase } from '../db/database.js';
import { validateBody } from '../validate-body.js';
import { movementResponse } from './movement-response.js';
import { movementSchemas } from './movements.schemas.js';
import { type MovementType, movements } from './movements.table.js';
import { findProduct } from './product-queries.js';
import { fromThousandths } from './thousandths.js';

export function movementRoutes(db: AppDatabase): Router {
  const router = Router();

  router.post('/products/:id/incomes', recordMovement(db, 'income'));
  router.post('/products/:id/write-offs', recordMovement(db, 'write-off'));

  return router;
}

function recordMovement(db: AppDatabase, type: MovementType): RequestHandler<{ id: string }> {
  return (req, res) => {
    const user = currentUser(res);

    // One transaction, so the Product and its Balance cannot change between the checks and the insert.
    const movement = db.transaction(
      (tx) => {
        const product = findProduct(tx, req.params.id);
        const values = validateBody(movementSchemas[product.unit], req.body);
        if (product.isArchived) {
          throw new ApiError(409, 'CONFLICT', 'The Product is archived');
        }
        if (type === 'write-off' && values.quantity > product.balance) {
          const available = `${fromThousandths(product.balance)} ${product.unit}`;
          throw new ApiError(409, 'CONFLICT', `The Write-off exceeds the Balance. Available quantity: ${available}`);
        }
        return tx
          .insert(movements)
          .values({ ...values, productId: product.id, type, userId: user.id })
          .returning()
          .get();
      },
      { behavior: 'immediate' },
    );
    res.status(201).json(movementResponse(movement, user));
  };
}
