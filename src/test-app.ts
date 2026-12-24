import { createApp } from './app.js';
import type { AuthSettings } from './auth/auth.routes.js';
import { openDatabase } from './db/database.js';

const testSettings: AuthSettings = { tokenSecret: 'a-token-secret-only-for-the-tests', secureCookie: true };

/** Creates the application for a test, by default with a new in-memory database. */
export function testApp({ db = openDatabase(':memory:'), settings = testSettings } = {}) {
  return createApp(db, settings);
}
