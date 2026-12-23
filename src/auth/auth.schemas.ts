import { z } from 'zod';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

const password = z
  .string()
  .trim()
  .min(6)
  .max(40)
  // Printable ASCII without the space.
  .regex(/^[\x21-\x7e]*$/, 'Only Latin letters, digits and ASCII special characters are allowed');

export const registerSchema = z.object({ email, password });
