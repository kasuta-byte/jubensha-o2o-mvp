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

4. Push the schema:

```powershell
npm --prefix apps/backend run db:push
```

5. Seed initial data:

```powershell
npm --prefix apps/backend run db:seed
```

6. Run the backend:

```powershell
npm --prefix apps/backend run dev
```

With `USE_PRISMA=true`, role locks, orders, payments, reminders, chat membership, and messages are persisted through PostgreSQL.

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
