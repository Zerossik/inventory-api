import type { Product } from './products.table.js';

/** The only place that maps a Product to its API format. */
export function productResponse({ id, name, sku, unit, isArchived }: Product) {
  // There are no Movements yet, so every Balance is zero.
  return { id, name, sku, unit, isArchived, balance: 0 };
}
