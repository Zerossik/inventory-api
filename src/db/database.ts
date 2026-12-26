import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import SQLite from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';

// Resolves to the repository root from both src/db and dist/db.
const migrationsFolder = resolve(import.meta.dirname, '../../drizzle');

/** Opens the database and applies pending migrations. Use ':memory:' in tests. */
export function openDatabase(path: string) {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
  }

  const client = new SQLite(path);
  try {
    client.pragma('journal_mode = WAL');
    client.pragma('foreign_keys = ON');

    const db = drizzle({ client });
    migrate(db, { migrationsFolder });
    return db;
  } catch (error) {
    client.close();
    throw error;
  }
}

export type AppDatabase = ReturnType<typeof openDatabase>;

/** For functions that also work inside a transaction. */
export type DatabaseOrTransaction = BaseSQLiteDatabase<'sync', SQLite.RunResult>;
