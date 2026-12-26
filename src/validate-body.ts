import type { z } from 'zod';
import { validate } from './validate.js';

/** Returns the validated body, or throws a 400 error that never repeats the submitted values. */
export function validateBody<Schema extends z.ZodType>(schema: Schema, body: unknown): z.output<Schema> {
  return validate(schema, body, 'Invalid request body');
}
