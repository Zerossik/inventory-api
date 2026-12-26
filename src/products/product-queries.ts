import { eq, getTableColumns, sql } from 'drizzle-orm';
import { ApiError } from '../api-error.js';
import type { DatabaseOrTransaction } from '../db/database.js';
import { movements } from './movements.table.js';
import { type Product, products } from './products.table.js';

/** A Product with its Balance in thousandths. */
export type ProductWithBalance = Product & { balance: number };

/**
 * Selects Products with their Balances in one query. Add `.where()` to choose the Products.
 * This is the only place that calculates a Balance.
 */
export function selectProducts(db: DatabaseOrTransaction) {
  const signedQuantity = sql`case ${movements.type} when 'income' then ${movements.quantity} else -${movements.quantity} end`;
  return db
    .select({ ...getTableColumns(products), balance: sql<number>`coalesce(sum(${signedQuantity}), 0)` })
    .from(products)
    .leftJoin(movements, eq(movements.productId, products.id))
    .groupBy(products.id);
}

/** Returns the Product with the id from the path, or throws a 404 error if the id is unknown or malformed. */
export function findProduct(db: DatabaseOrTransaction, id: string): ProductWithBalance {
  const product = /^[1-9]\d*$/.test(id)
    ? selectProducts(db)
        .where(eq(products.id, Number(id)))
        .get()
    : undefined;
  if (!product) {
    throw new ApiError(404, 'NOT_FOUND', 'Product not found');
  }
  return product;
}

/** Tells whether the Product has any Movements, even if its Balance is zero. */
export function hasMovements(db: DatabaseOrTransaction, productId: number): boolean {
  const movement = db
    .select({ id: movements.id })
    .from(movements)
    .where(eq(movements.productId, productId))
    .limit(1)
    .get();
  return movement !== undefined;
}
