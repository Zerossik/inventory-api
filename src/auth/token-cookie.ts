import { parseCookie } from 'cookie';
import type { CookieOptions, Request, Response } from 'express';

const COOKIE_NAME = 'token';

// A browser clears a cookie only if the attributes match the ones that set it, so both functions use these.
function cookieOptions(secure: boolean): CookieOptions {
  return { httpOnly: true, sameSite: 'strict', secure, path: '/' };
}

export function readTokenCookie(req: Request): string | undefined {
  return parseCookie(req.headers.cookie ?? '')[COOKIE_NAME];
}

export function setTokenCookie(res: Response, token: string, options: { secure: boolean; maxAgeSeconds: number }) {
  res.cookie(COOKIE_NAME, token, { ...cookieOptions(options.secure), maxAge: options.maxAgeSeconds * 1000 });
}

export function clearTokenCookie(res: Response, { secure }: { secure: boolean }) {
  res.clearCookie(COOKIE_NAME, cookieOptions(secure));
}
