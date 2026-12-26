import type { ProductWithBalance } from './product-queries.js';
import { fromThousandths } from './thousandths.js';

/** The only place that maps a Product to its API format. */
export function productResponse({ id, name, sku, unit, isArchived, balance }: ProductWithBalance) {
  return { id, name, sku, unit, isArchived, balance: fromThousandths(balance) };
}
