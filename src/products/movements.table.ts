import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { users } from '../auth/users.table.js';
import { products } from './products.table.js';

export const MOVEMENT_TYPES = ['income', 'write-off'] as const;

export const movements = sqliteTable(
  'movements',
  {
    id: integer('id').primaryKey(),
    productId: integer('product_id')
      .notNull()
      .references(() => products.id),
    type: text('type', { enum: MOVEMENT_TYPES }).notNull(),
    // In thousandths of the Product's Unit (ADR-0001). Always positive: the type gives the direction.
    quantity: integer('quantity').notNull(),
    comment: text('comment'),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [index('movements_product_id_index').on(table.productId)],
);

export type Movement = typeof movements.$inferSelect;
export type MovementType = Movement['type'];
