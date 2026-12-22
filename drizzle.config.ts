import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'sqlite',
  // Each feature keeps its own tables, for example src/products/products.table.ts.
  schema: './src/**/*.table.ts',
  out: './drizzle',
});
