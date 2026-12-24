import { randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import { eq, lte } from 'drizzle-orm';
import { Router } from 'express';
import { SignJWT } from 'jose';
import { ApiError } from '../api-error.js';
import type { AppDatabase } from '../db/database.js';
import { validateBody } from '../validate-body.js';
import { loginSchema, passwordSchema, registerSchema } from './auth.schemas.js';
import { sessions } from './sessions.table.js';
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

export function authRoutes(db: AppDatabase, { tokenSecret, secureCookie }: AuthSettings): Router {
  const router = Router();
  const tokenKey = new TextEncoder().encode(tokenSecret);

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
    const user = db.select().from(users).where(eq(users.email, email)).get();
    const hashMatches = await bcrypt.compare(password, user?.passwordHash ?? UNKNOWN_USER_HASH);
    // bcrypt can match a password that breaks the rules: it treats "x" and "x\0x" as the same key.
    const isValidPassword = hashMatches && passwordSchema.safeParse(password).success;
    // One response for every reason, so that it does not reveal whether the email exists.
    if (!user?.isActive || !isValidPassword) {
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

    res.cookie('token', token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: secureCookie,
      path: '/',
      maxAge: SESSION_LIFETIME_SECONDS * 1000,
    });
    res.json({ id: user.id, email: user.email });
  });

  return router;
}
