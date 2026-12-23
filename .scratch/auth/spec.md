# Authentication

Status: ready-for-agent

## Problem Statement

The Inventory API has no authentication. Anyone who can reach the server could read and change the shop's inventory as soon as the first inventory endpoint exists. The shop needs to know which User makes each request, and to be sure that an endpoint added later is not left open by mistake.

## Solution

Users log in with an email and a password. The server stores a session in the database and gives the client a signed token in an `HttpOnly` cookie. The token carries only the session id. On each request the server validates the token, loads the session and finds the User.

Every endpoint requires authentication unless it is explicitly public. The public endpoints are the health check, registration and login.

For now, anyone can register. A separate task will restrict registration later.

## User Stories

### Registration

1. As a new User, I want to register with an email and a password, so that I can log in.
2. As a new User, I want a clear error when the email is taken, so that I know that I am already registered or must use another email.
3. As a new User, I want a clear error when the email or password breaks the rules, so that I can correct it.
4. As an API client, I want registration to return the created User, so that I can confirm the result.

### Login

5. As a User, I want to log in with my email and password, so that I can work with the inventory.
6. As a User, I want letter case and surrounding spaces in my email to be ignored, so that I can log in however I type it.
7. As a User, I want spaces around my password to be ignored, so that a copied password still works.
8. As a User, I want to use Latin letters, digits and special characters in my password in any combination, so that I can choose one that I remember.
9. As a User, I want login to return my email, so that I can see who I am logged in as.
10. As a User, I want to be logged in on several devices at once, so that I can use a phone and a computer.
11. As a User, I want to stay logged in for 30 days, so that I do not enter my password every day.
12. As a shop owner, I want every session to end 30 days after login, so that a forgotten device does not keep access forever.
13. As a shop owner, I want login errors not to reveal whether an email exists, so that strangers cannot collect emails.
14. As a shop owner, I want login to be blocked for a while after repeated failures, so that passwords are hard to guess.
15. As a User who is blocked after failed attempts, I want to know when I can try again, so that I do not keep trying in vain.

### Authenticated requests

16. As a User, I want my token to be kept in a cookie, so that it is sent with each request automatically.
17. As a User, I want browser scripts to be unable to read my token, so that it is harder to steal.
18. As an API client, I want to ask who the current User is, so that I can check whether the session is still valid.
19. As a developer, I want new endpoints to require authentication by default, so that I cannot expose one by forgetting a check.
20. As a shop owner, I want unknown routes to answer 401 to strangers, so that they cannot learn which routes exist.
21. As a User, I want unknown routes to answer 404 when I am logged in, so that I can tell a wrong address from a login problem.

### Logout and deactivation

22. As a User, I want to log out, so that nobody else can use my device to act as me.
23. As a User, I want logout to end only the current session, so that my other devices stay logged in.
24. As a shop owner, I want a token copied before logout to stop working after it, so that logout is final.
25. As an API client, I want an invalid token cookie to be cleared, so that I stop sending it.
26. As a shop owner, I want an inactive User to be unable to log in, so that a dismissed colleague loses access.
27. As a shop owner, I want the existing sessions of an inactive User to stop working on the next request, so that access ends immediately.

### Operation

28. As an operator, I want the server to refuse to start without a token secret, so that it never runs with an insecure default.
29. As a developer, I want to disable the `Secure` cookie flag, so that I can work over plain HTTP.
30. As an operator, I want expired sessions to be removed, so that the database does not grow without limit.
31. As an operator, I want passwords to be stored only as hashes, so that a leaked database does not reveal them.

## Implementation Decisions

### Endpoints

| Endpoint              | Access                                                  | Success                                            | Errors                   |
| --------------------- | ------------------------------------------------------- | -------------------------------------------------- | ------------------------ |
| `GET /health`         | Public                                                  | Unchanged                                          | Unchanged                |
| `POST /auth/register` | Public                                                  | 201 and the User; no session is created            | 400, 409, 413            |
| `POST /auth/login`    | Public                                                  | 200, the User, and the cookie                      | 400, 401, 413, 429       |
| `POST /auth/logout`   | Authenticated                                           | 204; the session is deleted and the cookie cleared | 401                      |
| `GET /auth/me`        | Authenticated                                           | 200 and the User                                   | 401                      |
| Anything else         | Authenticated                                           |                                                    | 401, then 404 if unknown |

- The User in a response has `id` and `email`. A password or a hash is never returned.
- `register` and `login` accept `email` and `password`.
- All errors use the existing API error format. The codes follow the HTTP status names: `BAD_REQUEST` (400), `UNAUTHORIZED` (401), `CONFLICT` (409), `PAYLOAD_TOO_LARGE` (413) and `TOO_MANY_REQUESTS` (429). The message explains the specific reason.
- One shared helper validates request bodies. An endpoint gives it a `zod` schema and the body, and gets back the validated, typed body. If the body does not match the schema, the helper throws a 400 error. It does nothing else. `register` and `login` use it, and later endpoints reuse it.
- Every invalid body answers 400 `BAD_REQUEST` in the API error format: a missing body, a missing or wrong field, or malformed JSON. The message says what is wrong but never repeats the submitted values, because they can contain a password.
- A body over the size limit answers 413 `PAYLOAD_TOO_LARGE`, with a message that the body is too large. The limit is the default of the Express JSON parser, 100 KB.
- The JSON parser is installed once, for the whole application, before authentication. A malformed or too large body therefore answers 400 or 413 on any route, with or without authentication.
- The existing error handler is extended. It turns an error with a known status and code, such as the one the helper throws, into that response. It turns parser errors into 400, or 413 for a body that is too large. Every other error still answers 500 without the cause.
- The error handler logs only unexpected errors. Client errors are not logged, because a parser error contains the raw body, which can include a password.

### Access control

- Authentication is applied once, for the whole application. Public endpoints are mounted before it. An endpoint mounted after it is protected without any action from its author.
- Any 401 caused by a missing, invalid or expired token, a missing session or an inactive User clears the cookie.

### Registration

- Registration is public for everyone, at any time.
- A later task will restrict it with middleware that checks authentication and rights. The path, the request and the successful response stay the same, so registration must not depend on who calls it.

### Schema

- `users`: id, unique email, password hash, `is_active` (default true), creation time.
- `sessions`: a random, unguessable id, user id, creation time, expiry time.
- Sessions reference `users` with a foreign key.
- This is the project's first migration. It is generated with the existing database command.

### Emails and passwords

- The email is the only login identifier. There is no username and no separate display name.
- The email format is validated with the email check of `zod`, which the project already uses. Before the check, leading and trailing whitespace is removed and the email is converted to lowercase. It has at most 254 characters and is stored and compared in this form.
- Addresses are not normalized further: `ivan+shop@gmail.com` and `ivan@gmail.com` are different emails.
- The API does not send a confirmation email, so it does not prove that the address exists or belongs to the User.
- A password has 6–40 characters: Latin letters, digits and ASCII special characters, in any combination. Other characters, such as Cyrillic letters, and whitespace inside the password are not allowed. The maximum length stays below the 72-byte limit of bcrypt. Leading and trailing whitespace is removed silently, at registration and at login, before the rules are checked.
- Passwords are hashed with bcrypt at cost 12.
- Login does not report which password rule was broken. A password that breaks the rules is simply wrong and answers 401. A missing or non-string field, or an email with an invalid format, answers 400.
- An unknown email, a wrong password and an inactive User give the same 401 response. An unknown email also performs a hash comparison, so that response time does not reveal it.

### Session and token

- The token is a JWT signed with HS256. It contains the session id and the expiry time, and no User data. The server accepts only this algorithm.
- The token, the cookie and the session all end 30 days after login. Activity does not extend them. The server checks the expiry of the session as well as that of the token.
- A User may have any number of sessions. Logging in does not end the others.
- Each successful login deletes all expired sessions. There is no scheduled job.
- The cookie is `HttpOnly`, `SameSite=Strict` and `Secure`, and applies to the whole API.

### Login attempts

- Five consecutive failed attempts for one email block login for that email for 3 minutes. During the block, even the correct password answers 429 with a `Retry-After` header.
- Unknown emails are counted in the same way, so a block does not reveal whether an email exists.
- A successful login resets the counter. The counter also resets when the block ends, or 3 minutes after the last failure.
- An attempt is counted before the password is compared, so parallel requests cannot exceed the limit.
- Counters live in memory and are lost on restart.

### Configuration and dependencies

- A token secret of at least 32 characters is required. The server does not start without it.
- The `Secure` flag is on by default and can be turned off for plain HTTP.
- The application factory receives these settings from its caller, as it already receives the database. It does not read the environment.
- The example environment file and the README describe the new settings and the endpoints.
- New runtime dependencies: `bcrypt`, `jose` and `cookie`. New development dependency: `@types/bcrypt`. The workspace settings need a build-script entry for `bcrypt`, as they have for the other native packages.

## Testing Decisions

- A good test sends a request and checks the status, body, cookie and later behavior. It does not check table contents, internal calls or the structure of the token.
- There is one seam, which already exists: HTTP requests through supertest to the application factory with an in-memory database. All endpoints, access rules, limits and cookie attributes are tested there.
- `is_active` has no endpoint yet, so a test sets it directly in the database and checks the result over HTTP.
- Time is controlled with a fake clock for the 30-day expiry and the 3-minute block.
- The body helper is tested through `register` and `login`, not on its own. The cases are a missing body, a wrong field and malformed JSON, which answer 400, and a body that is too large, which answers 413.
- One test proves the default: a route that nobody declared public answers 401 without authentication.
- A test proves that a copied token does not work after logout.
- The existing test that expects 404 for an unknown route changes: it expects 401 without authentication and 404 with it.
- Prior art: the health check tests and the application tests, which use the same seam.

## Out of Scope

- Restricting who can register. This is a separate task.
- Roles and rights. Every User has the same access.
- An endpoint to activate or deactivate a User. For now `is_active` is changed in the database.
- Confirming an email address with a message, and sending any other email.
- Changing the email of an existing User.
- Changing or recovering a password.
- Listing, editing or deleting Users.
- Ending all sessions of a User at once.
- Sliding sessions and refresh tokens.
- A frontend and cross-origin access (CORS).

## Further Notes

- **Accepted risk: open registration.** Anyone who can reach the server can register and then use every protected endpoint. The server must not be reachable from outside until registration is restricted. The README must say so.
- **Accepted risk: registration reveals emails.** The 409 response shows that an email is registered, although login hides this.
- **Accepted risk: weak passwords.** A six-digit password is allowed, and the limit permits about 2,400 guesses per day for each email. Common passwords may be guessed quickly.
- **Accepted risk: blocking a colleague.** Anyone who knows an email can block its login for 3 minutes at a time. Existing sessions are not affected.
- **Accepted risk: mistyped email.** A User who registers with a typo in the address has to log in with that typo. For now it can be corrected only in the database.
- Deactivation and password recovery through the API should exist before real use.
- The token does not replace the session lookup. The session is what makes logout and deactivation take effect immediately.
