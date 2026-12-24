import { z } from 'zod';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

export const passwordSchema = z
  .string()
  .trim()
  .min(6)
  .max(40)
  // Printable ASCII without the space.
  .regex(/^[\x21-\x7e]*$/, 'Only Latin letters, digits and ASCII special characters are allowed');

export const registerSchema = z.object({ email, password: passwordSchema });

// Does not check the password rules: a password that breaks them is simply wrong and answers 401, not 400.
export const loginSchema = z.object({ email, password: z.string().trim() });
