import { z } from 'zod';
import type { Unit } from './products.table.js';
import { toThousandths } from './thousandths.js';

const MAX_QUANTITY = 1_000_000;

const wholeQuantity = z.number().int().min(1).max(MAX_QUANTITY).transform(convertToThousandths);
const fractionalQuantity = z.number().min(0.001).max(MAX_QUANTITY).transform(convertToThousandths);

const comment = z
  .string()
  .trim()
  .max(500)
  .nullish()
  .transform((text) => text || null);

const wholeMovement = z.object({ quantity: wholeQuantity, comment });
const fractionalMovement = z.object({ quantity: fractionalQuantity, comment });

/** The body of an Income or a Write-off, by the Unit of the Product. The validated quantity is in thousandths. */
export const movementSchemas = {
  pcs: wholeMovement,
  ml: wholeMovement,
  l: fractionalMovement,
  kg: fractionalMovement,
  m: fractionalMovement,
} satisfies Record<Unit, z.ZodType>;

// Checks the text first, because `Number` also accepts forms such as "", " 5" and "1e1".
const wholeNumber = z
  .string()
  .regex(/^(0|[1-9]\d*)$/, 'Must be a whole number in decimal digits')
  .transform(Number);

/** The query parameters of the Movement history. */
export const historyQuerySchema = z.object({
  limit: wholeNumber.pipe(z.int().min(1).max(100)).default(50),
  before: wholeNumber.pipe(z.int().min(1)).optional(),
});

function convertToThousandths(quantity: number, context: z.RefinementCtx): number {
  const thousandths = toThousandths(quantity);
  if (thousandths === undefined) {
    context.addIssue({ code: 'custom', message: 'At most three decimal places are allowed' });
    return z.NEVER;
  }
  return thousandths;
}
