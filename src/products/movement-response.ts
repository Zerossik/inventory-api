import type { CurrentUser } from '../auth/authentication.js';
import type { Movement } from './movements.table.js';
import { fromThousandths } from './thousandths.js';

/** The only place that maps a Movement and its author to the API format. */
export function movementResponse({ id, type, quantity, comment, createdAt }: Movement, user: CurrentUser) {
  return {
    id,
    type,
    quantity: fromThousandths(quantity),
    comment,
    createdAt: createdAt.toISOString(),
    user: { id: user.id, email: user.email },
  };
}
