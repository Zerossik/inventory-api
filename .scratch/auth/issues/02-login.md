# 02: Log in

**Spec:** [Authentication](../spec.md)

**What to build:** A registered User logs in with an email and a password. The server stores a session for 30 days and sends a signed token in a cookie. A failed login does not reveal whether the email exists.

**Blocked by:** 01-register

**Status:** ready-for-agent

- [ ] `POST /auth/login` with correct credentials answers 200 with `id` and `email`, and sets the token cookie.
- [ ] Letter case and surrounding whitespace in the email, and surrounding whitespace in the password, do not matter.
- [ ] The cookie is `HttpOnly`, `SameSite=Strict` and `Secure`, applies to the whole API and lasts 30 days.
- [ ] The token is a JWT signed with HS256 that contains only the session id and the expiry time. The session has the same expiry.
- [ ] An unknown email, a wrong password, a password that breaks the rules and an inactive User all give the same 401 `UNAUTHORIZED` response. An unknown email also performs a hash comparison.
- [ ] A missing or non-string field, or an email with an invalid format, answers 400.
- [ ] Each login creates a new session and keeps the User's other valid sessions. A successful login deletes all expired sessions.
- [ ] The server does not start without a token secret of at least 32 characters.
- [ ] The `Secure` flag is on by default and can be turned off by configuration.
- [ ] The application factory receives the settings from its caller and does not read the environment.
- [ ] The example environment file and the README describe the new settings and the endpoint.
- [ ] Tests cover the HTTP behavior through HTTP requests.
