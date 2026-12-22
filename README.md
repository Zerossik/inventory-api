# Inventory API

Inventory API for a small shop. This is the project skeleton: a server, a SQLite database and a health check.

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

`drizzle/meta/_journal.json` is empty until the first table exists. `pnpm db:generate` fails until then.

## Errors

Every API error except the `/health` response has this format:

```json
{ "error": { "statusCode": 404, "code": "NOT_FOUND", "message": "Route not found" } }
```

## Backups

The database uses WAL mode. Stop the server before you copy the database file.
