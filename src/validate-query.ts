import type { Request } from 'express';
import type { z } from 'zod';
import { validate } from './validate-body.js';

/**
 * Returns the validated query parameters, or throws a 400 error that never repeats the submitted values.
 * The schema gets each value as a string, or as an array of strings if the parameter is repeated.
 */
export function validateQuery<Schema extends z.ZodType>(schema: Schema, query: Request['query']): z.output<Schema> {
  return validate(schema, query, 'Invalid query parameters');
}
