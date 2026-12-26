# Inventory API

Inventory API for a small shop. It has a server, a SQLite database, a health check, User registration, login, logout, authentication, Products, Incomes, Write-offs and the Movement history.

## Requirements

- Node.js 24 or newer
- pnpm

## Start

1. Run `pnpm install`.
2. Copy `.env.example` to `.env`.
3. Set `TOKEN_SECRET` in `.env`. The server does not start without it. To create a value, run `node -e "console.log(crypto.randomBytes(32).toString('hex'))"`.
4. For each other variable in `.env`, set a value or delete its line. An empty value is an error.
5. Run `pnpm dev`.

The server listens on port 3000. `GET /health` answers `200 {"status":"ok"}` while the database responds, and `503 {"status":"error"}` otherwise.

The settings are environment variables. `pnpm dev` and `pnpm start` also read them from `.env`.

| Variable        | Default               | Purpose                                                                       |
| --------------- | --------------------- | ----------------------------------------------------------------------------- |
| `TOKEN_SECRET`  | None, required        | Signs the login tokens. At least 32 characters. A new value ends all sessions |
| `COOKIE_SECURE` | `true`                | `false` lets the token cookie work over plain HTTP                            |
| `PORT`          | `3000`                | Port of the server                                                            |
| `DATABASE_PATH` | `./data/inventory.db` | Path of the database file                                                     |

> **Warning:** registration is open. Anyone who can reach the server can register. Do not make the server reachable from outside until registration is restricted.

## Registration

`POST /auth/register` creates a User. It does not log the User in.

```json
{ "email": "ivan@example.com", "password": "secret1!" }
```

- The email is trimmed and converted to lowercase. It has at most 254 characters.
- The password has 6–40 characters: Latin letters, digits and ASCII special characters. Surrounding whitespace is removed; whitespace inside is not allowed.

It answers `201 {"id":1,"email":"ivan@example.com"}`, or an [error](#errors):

| Status | Code                | Reason                                    |
| ------ | ------------------- | ----------------------------------------- |
| 400    | `BAD_REQUEST`       | The body is missing, malformed or invalid |
| 409    | `CONFLICT`          | The email is already registered           |
| 413    | `PAYLOAD_TOO_LARGE` | The body is over 100 KB                   |

## Login

`POST /auth/login` starts a session of 30 days. It accepts the same body as registration. Letter case in the email, and whitespace around the email and the password, do not matter.

It answers `200 {"id":1,"email":"ivan@example.com"}` and sets the cookie `token` (`HttpOnly`, `SameSite=Strict`, `Secure`), or answers with an [error](#errors):

| Status | Code                | Reason                                                                               |
| ------ | ------------------- | ------------------------------------------------------------------------------------ |
| 400    | `BAD_REQUEST`       | The body is missing or malformed, a field is missing, or the email format is invalid |
| 401    | `UNAUTHORIZED`      | The email or the password is wrong, or the User is inactive                          |
| 413    | `PAYLOAD_TOO_LARGE` | The body is over 100 KB                                                              |
| 429    | `TOO_MANY_REQUESTS` | Too many failed attempts for this email. See [Login attempts](#login-attempts)       |

The 401 response is the same for every reason, so it does not reveal whether the email exists.

Each login creates a new session. Other sessions of the User stay valid.

### Login attempts

Five consecutive failed attempts for one email block login for that email for 3 minutes. During the block, every attempt answers 429, even with the correct password. The `Retry-After` header gives the number of seconds to wait. Existing sessions keep working.

- Unknown emails are counted and blocked in the same way.
- A successful login resets the counter. It also resets when the block ends, or 3 minutes after the last failure.
- Attempts in progress count toward the limit. If they take all the remaining attempts, another one answers 429 with `Retry-After: 1`.
- Requests that answer 400 or 413 are not counted.
- The counters are in the memory of the server process. A restart clears them.

## Authentication

Every endpoint requires a valid session, except `GET /health`, `POST /auth/register` and `POST /auth/login`. The client sends the `token` cookie from login with each request.

Without a valid session, every other route answers `401 UNAUTHORIZED` and clears the cookie. This includes unknown routes, which answer 404 only to a logged-in User. A session is not valid if it does not exist, if the User logged out of it, if 30 days have passed since login, or if the User is inactive. Activity does not extend a session.

Routes are protected by default. `src/app.ts` applies the check once: mount a new route after `requireAuthentication`, and it needs no check of its own. Mount a route before it only if the route must be public. A protected route gets the User who makes the request from `currentUser(res)`.

### Current User

`GET /auth/me` answers `200 {"id":1,"email":"ivan@example.com"}` with the current User, or `401 UNAUTHORIZED` without a valid session.

### Logout

`POST /auth/logout` ends the current session. It needs no body. It answers `204` without a body and clears the cookie, or `401 UNAUTHORIZED` without a valid session.

The token stops working immediately, even if someone copied it. Other sessions of the User stay valid.

## Products

Every endpoint in this section requires a valid session. A Product has this format:

```json
{ "id": 1, "name": "Flour", "sku": "FL-1", "unit": "kg", "isArchived": false, "balance": 1.5 }
```

The `balance` is the quantity in the warehouse now, in the Unit of the Product. It is calculated from the Movements, so it includes each new one immediately.

### Create a Product

`POST /products` creates a Product.

```json
{ "name": "Flour", "sku": "fl-1", "unit": "kg" }
```

- The name has 1–200 characters. Two Products can have the same name.
- The SKU has 1–50 characters and is converted to uppercase. It is unique, and letter case does not matter.
- Whitespace around the name and the SKU is removed and not counted. Both accept Cyrillic letters.
- The Unit is `pcs` (pieces), `l` (litres), `ml` (millilitres), `kg` (kilograms) or `m` (metres).

It answers `201` with the Product, whose Balance is zero, or an [error](#errors):

| Status | Code                | Reason                                    |
| ------ | ------------------- | ----------------------------------------- |
| 400    | `BAD_REQUEST`       | The body is missing, malformed or invalid |
| 401    | `UNAUTHORIZED`      | There is no valid session                 |
| 409    | `CONFLICT`          | The SKU is already used                   |
| 413    | `PAYLOAD_TOO_LARGE` | The body is over 100 KB                   |

### List the Products

`GET /products` answers `200 {"items":[...]}` with all active Products. `GET /products?archived=true` answers in the same format with only the Archived Products. The list is sorted by name without regard to letter case, then by SKU. The order follows the Ukrainian alphabet, with Latin letters after Cyrillic ones.

The `archived` parameter is `true` or `false`, which is the default. The list answers with an [error](#errors) in these cases:

| Status | Code           | Reason                            |
| ------ | -------------- | --------------------------------- |
| 400    | `BAD_REQUEST`  | `archived` is invalid or repeated |
| 401    | `UNAUTHORIZED` | There is no valid session         |

### View a Product

`GET /products/:id` answers `200` with the Product, or an [error](#errors):

| Status | Code           | Reason                                             |
| ------ | -------------- | -------------------------------------------------- |
| 401    | `UNAUTHORIZED` | There is no valid session                          |
| 404    | `NOT_FOUND`    | The Product does not exist, or the id is malformed |

### Edit a Product

`PATCH /products/:id` changes the name, SKU or Unit of a Product.

```json
{ "name": "Rye flour", "sku": "fl-2" }
```

- The body has at least one of `name`, `sku` and `unit`. They follow the same rules as in [Create a Product](#create-a-product). Fields that are not in the body stay the same.
- The name and the SKU can change at any time. The Balance and the Movements stay the same.
- The Unit can change only while the Product has no Movements. Sending the current Unit is always accepted.

It answers `200` with the Product, or an [error](#errors). After an error, no field is changed.

| Status | Code                | Reason                                                                                  |
| ------ | ------------------- | --------------------------------------------------------------------------------------- |
| 400    | `BAD_REQUEST`       | The body is missing, malformed or invalid, or has none of the fields                    |
| 401    | `UNAUTHORIZED`      | There is no valid session                                                               |
| 404    | `NOT_FOUND`         | The Product does not exist, or the id is malformed                                      |
| 409    | `CONFLICT`          | Another Product uses the SKU, or a different Unit is sent and the Product has Movements |
| 413    | `PAYLOAD_TOO_LARGE` | The body is over 100 KB                                                                 |

### Archive a Product

`POST /products/:id/archive` archives a Product that the shop no longer keeps. `POST /products/:id/unarchive` returns it from the archive. Neither needs a body.

- An Archived Product leaves the main list. It still opens on its own, and its Movements remain.
- Its Balance must be zero. Write off the rest before you archive the Product.
- It accepts no Incomes or Write-offs until it returns from the archive.
- Its SKU stays occupied. To free it, [change the SKU](#edit-a-product).
- Archiving an Archived Product, or unarchiving an active one, succeeds and changes nothing.

Both answer `200` with the Product, or an [error](#errors):

| Status | Code           | Reason                                             |
| ------ | -------------- | -------------------------------------------------- |
| 401    | `UNAUTHORIZED` | There is no valid session                          |
| 404    | `NOT_FOUND`    | The Product does not exist, or the id is malformed |
| 409    | `CONFLICT`     | Only for archiving: the Balance is above zero      |

## Movements

A Movement is a permanent record that a quantity of a Product entered or left the warehouse. Every endpoint in this section requires a valid session. A Movement has this format:

```json
{
  "id": 1,
  "type": "income",
  "quantity": 1.5,
  "comment": "From the market",
  "createdAt": "2026-01-01T12:00:00.000Z",
  "user": { "id": 1, "email": "ivan@example.com" }
}
```

The server sets `user` to the User who makes the request, and `createdAt` to the current time in UTC. Values for them in the body have no effect.

The `type` is `income` or `write-off`. The `quantity` is always positive: the type gives the direction.

A Movement cannot be changed or deleted. To correct a mistake, record an opposite Movement: a Write-off corrects an Income that was too large, and an Income corrects a Write-off that was too large. Use the comment to say that it is a correction.

### Record an Income

`POST /products/:id/incomes` adds a quantity to the Balance of the Product.

```json
{ "quantity": 1.5, "comment": "From the market" }
```

- The quantity is a number in the Unit of the Product:

  | Unit           | Quantity                                     |
  | -------------- | -------------------------------------------- |
  | `pcs`, `ml`    | Whole number, 1–1,000,000                    |
  | `kg`, `l`, `m` | 0.001–1,000,000, with up to 3 decimal places   |

- Decimals are exact: Incomes of 0.1 and 0.2 give a Balance of 0.3.
- The comment is optional and has at most 500 characters. Whitespace around it is removed and not counted. A missing or empty comment is returned as `null`.

It answers `201` with the Movement, or an [error](#errors):

| Status | Code                | Reason                                             |
| ------ | ------------------- | -------------------------------------------------- |
| 400    | `BAD_REQUEST`       | The body is missing, malformed or invalid          |
| 401    | `UNAUTHORIZED`      | There is no valid session                          |
| 404    | `NOT_FOUND`         | The Product does not exist, or the id is malformed |
| 409    | `CONFLICT`          | The Product is archived                            |
| 413    | `PAYLOAD_TOO_LARGE` | The body is over 100 KB                            |

### Record a Write-off

`POST /products/:id/write-offs` subtracts a quantity from the Balance of the Product. The body follows the same rules as for an [Income](#record-an-income).

```json
{ "quantity": 0.5, "comment": "Sold" }
```

The Balance is never negative. A Write-off larger than the Balance is rejected and records nothing, and the error message gives the available quantity. A Write-off of the whole Balance leaves exactly 0.

It answers `201` with the Movement, or an [error](#errors):

| Status | Code                | Reason                                                               |
| ------ | ------------------- | -------------------------------------------------------------------- |
| 400    | `BAD_REQUEST`       | The body is missing, malformed or invalid                            |
| 401    | `UNAUTHORIZED`      | There is no valid session                                            |
| 404    | `NOT_FOUND`         | The Product does not exist, or the id is malformed                   |
| 409    | `CONFLICT`          | The Write-off is larger than the Balance, or the Product is archived |
| 413    | `PAYLOAD_TOO_LARGE` | The body is over 100 KB                                              |

### View the Movement history

`GET /products/:id/movements` answers `200` with a page of the Movements of the Product, newest first. An Archived Product keeps its history.

```json
{ "items": [], "nextBefore": null }
```

| Parameter | Value                                                                   |
| --------- | ----------------------------------------------------------------------- |
| `limit`   | Largest number of Movements on the page: 1–100, 50 by default           |
| `before`  | A Movement id of 1 or more. The page has only Movements with a lower id |

To read the next page, send `nextBefore` as `before`, for example `GET /products/1/movements?limit=20&before=81`. On the last page, `nextBefore` is `null`. Movements recorded between two requests do not repeat or hide items on the next pages.

It answers with an [error](#errors) in these cases:

| Status | Code           | Reason                                             |
| ------ | -------------- | -------------------------------------------------- |
| 400    | `BAD_REQUEST`  | `limit` or `before` is invalid or repeated         |
| 401    | `UNAUTHORIZED` | There is no valid session                          |
| 404    | `NOT_FOUND`    | The Product does not exist, or the id is malformed |

## Commands

| Command            | Purpose                                 |
| ------------------ | --------------------------------------- |
| `pnpm dev`         | Run with restart on changes             |
| `pnpm build`       | Compile to `dist/`                      |
| `pnpm start`       | Run the compiled server                 |
| `pnpm test`        | Run the tests                           |
| `pnpm typecheck`   | Check types                             |
| `pnpm lint`        | Check code style                        |
| `pnpm lint:fix`    | Fix code style                          |
| `pnpm db:generate` | Create a migration from the table files |

## Structure

Each feature has its own folder in `src/`, for example `src/health/`. The folder holds everything that belongs to the feature: routes, schemas, tables (`*.table.ts`) and tests.

`src/db/` holds the shared database connection. The server applies the migrations from `drizzle/` when it starts.

Endpoints validate request bodies with `src/validate-body.ts` and query parameters with `src/validate-query.ts`. They throw `ApiError` from `src/api-error.ts` for expected errors.

## Errors

Every API error except the `/health` response has this format:

```json
{ "error": { "statusCode": 404, "code": "NOT_FOUND", "message": "Route not found" } }
```

## Backups

The database uses WAL mode. Stop the server before you copy the database file.
