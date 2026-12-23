# Inventory API

Inventory API for a small shop. It has a server, a SQLite database, a health check and User registration.

## Requirements

- Node.js 24 or newer
- pnpm

## Start

```sh
pnpm install
pnpm dev
```

The server listens on port 3000. `GET /health` answers `200 {"status":"ok"}` while the database responds, and `503 {"status":"error"}` otherwise.

To change the port or the database path, copy `.env.example` to `.env` and edit it.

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

Endpoints validate request bodies with `src/validate-body.ts` and throw `ApiError` from `src/api-error.ts` for expected errors.

## Errors

Every API error except the `/health` response has this format:

```json
{ "error": { "statusCode": 404, "code": "NOT_FOUND", "message": "Route not found" } }
```

## Backups

The database uses WAL mode. Stop the server before you copy the database file.
