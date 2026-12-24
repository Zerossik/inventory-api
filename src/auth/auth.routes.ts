import { randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import { eq, lte } from 'drizzle-orm';
import { Router } from 'express';
import { SignJWT } from 'jose';
import { ApiError } from '../api-error.js';
import type { AppDatabase } from '../db/database.js';
import { validateBody } from '../validate-body.js';
import { loginSchema, passwordSchema, registerSchema } from './auth.schemas.js';
import { currentSessionId, currentUser } from './authentication.js';
import { LoginAttempts } from './login-attempts.js';
import { sessions } from './sessions.table.js';
import { clearTokenCookie, setTokenCookie } from './token-cookie.js';
import { users } from './users.table.js';

const BCRYPT_COST = 12;
// Matches no known password. Login compares with it when the email is unknown, so the response takes as long.
const UNKNOWN_USER_HASH = `$2b$${BCRYPT_COST}$${'.'.repeat(53)}`;
const SESSION_LIFETIME_SECONDS = 30 * 24 * 60 * 60;

export interface AuthSettings {
  /** Signs the tokens. Has at least 32 characters. */
  tokenSecret: string;
  /** Sets the `Secure` flag of the token cookie. */
  secureCookie: boolean;
}

/** The public endpoints, mounted before the authentication check. */
export function authRoutes(db: AppDatabase, { tokenSecret, secureCookie }: AuthSettings): Router {
  const router = Router();
  const tokenKey = new TextEncoder().encode(tokenSecret);
  const loginAttempts = new LoginAttempts();

  router.post('/auth/register', async (req, res) => {
    const { email, password } = validateBody(registerSchema, req.body);
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

    // The unique index decides, so simultaneous registrations cannot both succeed.
    const user = db
      .insert(users)
      .values({ email, passwordHash })
      .onConflictDoNothing({ target: users.email })
      .returning({ id: users.id, email: users.email })
      .get();
    if (!user) {
      throw new ApiError(409, 'CONFLICT', 'Email is already registered');
    }
    res.status(201).json(user);
  });

  router.post('/auth/login', async (req, res) => {
    const { email, password } = validateBody(loginSchema, req.body);
    const user = await loginAttempts.attempt(email, async () => {
      const found = db.select().from(users).where(eq(users.email, email)).get();
      const hashMatches = await bcrypt.compare(password, found?.passwordHash ?? UNKNOWN_USER_HASH);
      // bcrypt can match a password that breaks the rules: it treats "x" and "x\0x" as the same key.
      const isValidPassword = hashMatches && passwordSchema.safeParse(password).success;
      return found?.isActive && isValidPassword ? found : undefined;
    });
    // One response for every reason, so that it does not reveal whether the email exists.
    if (!user) {
      throw new ApiError(401, 'UNAUTHORIZED', 'Invalid email or password');
    }

    const now = new Date();
    const sessionId = randomBytes(32).toString('base64url');
    // Whole seconds, so the token and the session have exactly the same expiry.
    const expiresAtSeconds = Math.floor(now.getTime() / 1000) + SESSION_LIFETIME_SECONDS;
    const token = await new SignJWT({ sid: sessionId, exp: expiresAtSeconds })
      .setProtectedHeader({ alg: 'HS256' })
      .sign(tokenKey);

    db.delete(sessions).where(lte(sessions.expiresAt, now)).run();
    db.insert(sessions)
      .values({ id: sessionId, userId: user.id, createdAt: now, expiresAt: new Date(expiresAtSeconds * 1000) })
      .run();

    setTokenCookie(res, token, { secure: secureCookie, maxAgeSeconds: SESSION_LIFETIME_SECONDS });
    res.json({ id: user.id, email: user.email });
  });

  return router;
}

/** The endpoints about the current session, mounted after the authentication check. */
export function sessionRoutes(db: AppDatabase, { secureCookie }: AuthSettings): Router {
  const router = Router();

  router.get('/auth/me', (_req, res) => {
    const { id, email } = currentUser(res);
    res.json({ id, email });
  });

  router.post('/auth/logout', (_req, res) => {
    db.delete(sessions)
      .where(eq(sessions.id, currentSessionId(res)))
      .run();
    clearTokenCookie(res, { secure: secureCookie });
    res.status(204).end();
  });

  return router;
}
