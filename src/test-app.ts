import type { Express } from 'express';
import request from 'supertest';
import { createApp } from './app.js';
import type { AuthSettings } from './auth/auth.routes.js';
import { openDatabase } from './db/database.js';

const testSettings: AuthSettings = { tokenSecret: 'a-token-secret-only-for-the-tests', secureCookie: true };

/** Creates the application for a test, by default with a new in-memory database. */
export function testApp({ db = openDatabase(':memory:'), settings = testSettings } = {}) {
  return createApp(db, settings);
}

/** Registers and logs in a User. The returned agent sends each request with the session of that User. */
export async function logInAgent(app: Express, email = 'ivan@example.com') {
  const credentials = { email, password: 'secret1!' };
  await request(app).post('/auth/register').send(credentials).expect(201);
  const login = await request(app).post('/auth/login').send(credentials).expect(200);
  // Set by hand, because the agent does not send a `Secure` cookie over HTTP.
  const [cookie = ''] = login.get('Set-Cookie') ?? [];
  return request.agent(app).set('Cookie', cookie.split(';', 1));
}
