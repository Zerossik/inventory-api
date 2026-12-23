# 03: Require authentication by default

**Spec:** [Authentication](../spec.md)

**What to build:** Every endpoint except the health check, registration and login requires a valid session, including endpoints added later. A logged-in User can ask who they are. Authentication is applied once, for the whole application.

**Blocked by:** 02-login

**Status:** ready-for-agent

- [ ] `GET /auth/me` answers 200 with `id` and `email` of the current User, and 401 `UNAUTHORIZED` without authentication.
- [ ] `GET /health`, `POST /auth/register` and `POST /auth/login` work without authentication.
- [ ] A route mounted after the authentication check is protected without any action from its author, and a test proves this.
- [ ] An unknown route answers 401 without authentication and 404 with it. The existing test that expects 404 is updated.
- [ ] A missing token, a token with a wrong signature or another algorithm, an expired token, a missing or expired session and an inactive User all answer 401 and clear the cookie.
- [ ] Access ends 30 days after login, and activity does not extend it. A test proves this with a fake clock.
- [ ] When a User becomes inactive, their existing sessions stop working on the next request.
- [ ] The README describes the endpoint and the rule that routes are protected by default.
- [ ] Tests cover this behavior through HTTP requests.
