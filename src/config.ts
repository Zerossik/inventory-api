import { z } from 'zod';

const configSchema = z.object({
  PORT: z
    .string()
    .regex(/^\d+$/, 'must be a whole number')
    .transform(Number)
    .pipe(z.number().min(1).max(65535))
    .default(3000),
  DATABASE_PATH: z.string().min(1).default('./data/inventory.db'),
  TOKEN_SECRET: z.string().min(32),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
});

export function loadConfig(env: NodeJS.ProcessEnv) {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
  }
  return {
    port: result.data.PORT,
    databasePath: result.data.DATABASE_PATH,
    tokenSecret: result.data.TOKEN_SECRET,
    secureCookie: result.data.COOKIE_SECURE,
  };
}
