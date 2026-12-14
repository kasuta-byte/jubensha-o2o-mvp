# Backend Persistence

## Default Local Mode

Without `USE_PRISMA=true`, the backend runs with the in-memory state store:

```powershell
npm --prefix apps/backend run dev
```

This keeps local frontend development simple when PostgreSQL is not installed.

## PostgreSQL + Prisma Mode

1. Copy the example environment file:

```powershell
Copy-Item apps/backend/.env.example apps/backend/.env
```

2. Start PostgreSQL.

If Docker is installed:

```powershell
docker compose -f apps/backend/docker-compose.yml up -d
```

If Docker is not installed, create a PostgreSQL database manually with these defaults:

```text
database: jubensha
user: jubensha
password: jubensha
host: 127.0.0.1
port: 5432
```

3. Generate Prisma Client:

```powershell
npm --prefix apps/backend run prisma:generate
```

4. For a new, empty database, push the schema:

```powershell
npm --prefix apps/backend run db:push
```

Apply the DM constraints that Prisma cannot express (run once, from `apps/backend`):

```powershell
npx prisma db execute --file prisma/dm-booking-constraints.sql --schema prisma/schema.prisma
```

5. Seed initial data only when intentionally initializing an empty database:

```powershell
npm --prefix apps/backend run db:seed
```

6. Run the backend:

```powershell
npm --prefix apps/backend run dev
```

With `USE_PRISMA=true`, role locks, orders, payments, reminders, chat membership, and messages are persisted through PostgreSQL.

## Upgrading an Existing Database for DM Scheduling

Back up the existing database, stop backend writers, and run this additive script once from `apps/backend`:

```powershell
npx prisma db execute --file prisma/migrations/20261014_dm_scheduling/migration.sql --schema prisma/schema.prisma
npm run prisma:generate
npm run prisma:validate
```

The upgrade script includes the custom DM constraints; do not apply `dm-booking-constraints.sql` again afterward. Existing sessions retain fixed DM assignments. New sessions use merchant-configured roles, monthly plans and per-car DM selection. Do not run the seed command to upgrade or restart an existing database.

This repository has no complete baseline migration history. The incremental script was applied directly to the existing local database; `prisma migrate deploy` is not an initialization procedure for this checkout. See [the implementation handoff](../../docs/dm-scheduling-handoff-2026-10-14.md) for the verified database backup and checks.

## DM Verification

```powershell
npm --prefix apps/backend test
npm --prefix apps/backend run build
npm --prefix apps/backend run test:dm-persistence
```

`test:dm-persistence` uses a uniquely named temporary PostgreSQL schema, tests two concurrent clients and database overlap constraints, then removes that schema. It preserves the application's public tables. The older `test:prisma-store` suite remains outside the default test command because it seeds its configured database.

## Current Local Services

The local development dependencies are installed outside the system drive:

```text
PostgreSQL binaries: E:\JubenSha\services\postgresql\17.10\pgsql
PostgreSQL data:     E:\JubenSha\services\postgresql\data
Centrifugo:          E:\JubenSha\centrifugo\bin\centrifugo.exe
Centrifugo config:   E:\JubenSha\centrifugo\centrifugo.json
```

Start PostgreSQL when it is not already accepting connections:

```powershell
& 'E:\JubenSha\services\postgresql\17.10\pgsql\bin\pg_ctl.exe' start `
  -D 'E:\JubenSha\services\postgresql\data' `
  -l 'E:\JubenSha\services\postgresql\postgresql.log' `
  -o '-p 5432'
```

Start the real-time service:

```powershell
Start-Process -FilePath 'E:\JubenSha\centrifugo\bin\centrifugo.exe' `
  -ArgumentList '-c','E:\JubenSha\centrifugo\centrifugo.json','--http_server.port','8000','--health.enabled' `
  -WindowStyle Hidden
```

Check both services:

```powershell
& 'E:\JubenSha\services\postgresql\17.10\pgsql\bin\pg_isready.exe' -h 127.0.0.1 -p 5432
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8000/health
```

## Real-Time Events

Centrifugo delivers server-authorized updates for `user:`, `chat:`, and `car:` channels. The backend issues short-lived connection and subscription JWTs, while clients cannot publish directly. Invitation changes, car status changes, paid orders, and chat messages publish through Fastify.

The single-node local configuration uses Centrifugo's in-memory engine. Add Redis only when deploying multiple Centrifugo instances or when cross-node delivery is required.
