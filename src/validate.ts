import type { z } from 'zod';
import { ApiError } from './api-error.js';

/** The shared part of the request validation. The error message starts with the summary, then lists the reasons. */
export function validate<Schema extends z.ZodType>(schema: Schema, value: unknown, summary: string): z.output<Schema> {
  const result = schema.safeParse(value);
  if (!result.success) {
    const reasons = result.error.issues.map(({ path, message }) =>
      path.length > 0 ? `${path.join('.')}: ${message}` : message,
    );
    throw new ApiError(400, 'BAD_REQUEST', `${summary}: ${reasons.join('; ')}`);
  }
  return result.data;
}
