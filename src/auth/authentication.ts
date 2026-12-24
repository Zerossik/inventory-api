import { and, eq, gt } from 'drizzle-orm';
import type { RequestHandler, Response } from 'express';
import { errors, jwtVerify } from 'jose';
import { ApiError } from '../api-error.js';
import type { AppDatabase } from '../db/database.js';
import type { AuthSettings } from './auth.routes.js';
import { sessions } from './sessions.table.js';
import { clearTokenCookie, readTokenCookie } from './token-cookie.js';
import { users } from './users.table.js';

export interface CurrentUser {
  id: number;
  email: string;
}

/** Protects every route mounted after it: a request without a valid session answers 401 and clears the cookie. */
export function requireAuthentication(db: AppDatabase, { tokenSecret, secureCookie }: AuthSettings): RequestHandler {
  const tokenKey = new TextEncoder().encode(tokenSecret);

  return async (req, res, next) => {
    const token = readTokenCookie(req);
    const sessionId = token && (await verifyToken(token, tokenKey));
    const user = sessionId && findSessionUser(db, sessionId);
    if (!sessionId || !user) {
      clearTokenCookie(res, { secure: secureCookie });
      throw new ApiError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    res.locals.currentUser = user;
    res.locals.currentSessionId = sessionId;
    next();
  };
}

/** Returns the User who makes the request. Works only in routes mounted after `requireAuthentication`. */
export function currentUser(res: Response): CurrentUser {
  return requireLocal<CurrentUser>(res, 'currentUser');
}

/** Returns the id of the session that the request uses. Works only in routes mounted after `requireAuthentication`. */
export function currentSessionId(res: Response): string {
  return requireLocal<string>(res, 'currentSessionId');
}

/** Returns a value that `requireAuthentication` stored in the response. */
function requireLocal<Value>(res: Response, name: 'currentUser' | 'currentSessionId'): Value {
  const value: Value | undefined = res.locals[name];
  if (!value) {
    throw new Error('The route is not mounted after requireAuthentication');
  }
  return value;
}

/** Returns the session id from the token, or undefined if the token is invalid or expired. */
async function verifyToken(token: string, key: Uint8Array): Promise<string | undefined> {
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'] });
    return typeof payload.sid === 'string' ? payload.sid : undefined;
  } catch (error) {
    if (error instanceof errors.JOSEError) {
      return undefined;
    }
    throw error;
  }
}

function findSessionUser(db: AppDatabase, sessionId: string): CurrentUser | undefined {
  return db
    .select({ id: users.id, email: users.email })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.id, sessionId), gt(sessions.expiresAt, new Date()), eq(users.isActive, true)))
    .get();
}
