# Local PostgreSQL and Prisma setup

## Installed local service

OpsBridge uses native Homebrew PostgreSQL 17 for local development. The database service runs as the current macOS user and listens only on `localhost:5432`; it is not exposed to the network.

```bash
brew services start postgresql@17
brew services stop postgresql@17
brew services list
```

The application connects as the restricted `opsbridge_app` role to the `opsbridge_dev` database. This role is not a PostgreSQL superuser and cannot create roles or databases.

## Prisma

Prisma is configured with PostgreSQL and the initial schema migration. The generated Prisma Client is derived from `prisma/schema.prisma` and is not committed.

```bash
cd backend
npm run prisma:generate
npm run db:check
npm run db:seed
```

`db:check` executes a lightweight `SELECT 1`. It prints a generic failure message and exits non-zero when the database is unreachable, without revealing the connection string.

Prisma Migrate uses a separate `opsbridge_shadow` database because the application role intentionally cannot create databases. Automated schema tests use `opsbridge_test`; tests never clean or reset `opsbridge_dev`.

## Connection string

`DATABASE_URL` is stored in the ignored `backend/.env` file. Its standard shape is:

```text
postgresql://USER:PASSWORD@HOST:PORT/DATABASE?schema=public
```

For this installation, the host is `localhost`, port is `5432`, and the database is `opsbridge_dev`. Do not paste a real connection string into source code, documentation, issue trackers, or terminals shared with others.

## Inspecting the database manually

Homebrew versioned formulae are not necessarily on the default shell path. Use the full binary path or add it temporarily:

```bash
export PATH="/opt/homebrew/opt/postgresql@17/bin:$PATH"
psql -h localhost -U opsbridge_app -d opsbridge_dev
```

Useful `psql` commands:

```text
\conninfo       -- current connection
\du             -- roles
\l              -- databases
\dt             -- tables in the current database
\q              -- quit
```

## Concepts

PostgreSQL is a server process that accepts authenticated client connections and persists relational data in databases. It manages concurrency, permissions, transactions, indexes, and durable storage independently of the Node.js API.

Prisma is an ORM toolkit. Its schema will later define the application data model, Prisma Migrate will turn intentional schema changes into reviewable SQL migration history, and Prisma Client will provide typed database queries for the backend. Migrations matter because each developer and environment must evolve the same database structure predictably, without hand-editing live databases.

Prisma Client is the generated TypeScript database client. OpsBridge creates one reusable instance per Node.js process, configured with Prisma's PostgreSQL adapter. That instance manages a connection pool: a bounded set of reusable database connections, avoiding the cost and resource exhaustion of opening a fresh connection for every request.

At startup, the server runs `SELECT 1` through that client and logs only whether connectivity is available. The HTTP `/health` endpoint remains an API-process health check; it does not claim that PostgreSQL is healthy. On `SIGINT` or `SIGTERM`, the server closes the HTTP listener and disconnects Prisma.
