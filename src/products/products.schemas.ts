import { z } from 'zod';
import { UNITS } from './products.table.js';

const name = z.string().trim().min(1).max(200);
// Uppercase comes last, because it can make the text longer: "ß" becomes "SS".
const sku = z.string().trim().min(1).max(50).toUpperCase();

export const createProductSchema = z.object({ name, sku, unit: z.enum(UNITS) });

/** The query parameters of the Product list. */
export const productListQuerySchema = z.object({
  archived: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});
