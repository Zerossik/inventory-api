# 01: Register a User

**Spec:** [Authentication](../spec.md)

**What to build:** Anyone can register with an email and a password, and gets back the created User. Invalid requests get a clear error in the API error format. This ticket also brings what later endpoints reuse: the `users` table with the project's first migration, the body helper and the extended error handler.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `POST /auth/register` with a valid email and password answers 201 with `id` and `email`, and never returns a password or hash. It creates no session and sets no cookie.
- [ ] The email is trimmed, converted to lowercase, limited to 254 characters and validated with `zod`.
- [ ] The password follows the rules in the spec: 6–40 Latin letters, digits and ASCII special characters. Surrounding whitespace is removed; whitespace inside is rejected.
- [ ] Passwords are stored only as bcrypt hashes at cost 12.
- [ ] A new User is active by default (`is_active`).
- [ ] An email that is already registered, in any letter case, answers 409 `CONFLICT`. Two simultaneous registrations of one email create one User; the other request answers 409, not 500.
- [ ] The body helper takes a `zod` schema and the body, returns the validated body or throws a 400 error, and does nothing else.
- [ ] A missing body, a missing or wrong field and malformed JSON answer 400 `BAD_REQUEST`. The message does not repeat submitted values.
- [ ] A body over 100 KB answers 413 `PAYLOAD_TOO_LARGE`.
- [ ] The error handler turns known errors and JSON parser errors into their responses and does not log them. Unexpected errors are still logged and answer 500 without the cause.
- [ ] The README describes the endpoint and warns that registration is open, so the server must not be reachable from outside until it is restricted.
- [ ] Tests cover this behavior through HTTP requests.
