import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const UNITS = ['pcs', 'l', 'ml', 'kg', 'm'] as const;

export type Unit = (typeof UNITS)[number];

export const products = sqliteTable('products', {
  id: integer('id').primaryKey(),
  name: text('name').notNull(),
  // Trimmed and in uppercase, so the unique index ignores letter case.
  sku: text('sku').notNull().unique(),
  unit: text('unit', { enum: UNITS }).notNull(),
  isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
});

export type Product = typeof products.$inferSelect;
