import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { users } from './users.table.js';

export const sessions = sqliteTable('sessions', {
  // Random and unguessable, because the token refers to the session only by this id.
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
});
