# PostgreSQL Prisma Persistence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the backend's request-lifetime seed state with a Prisma-backed persistent state store when `DATABASE_URL` is configured, while preserving the in-memory adapter for local development without PostgreSQL.

**Architecture:** Keep `JubenService` as the domain rule engine and move persistence behind a `StateStore` interface. Fastify routes load state through the store, execute domain methods, then save mutated state back. `PrismaStateStore` maps relational PostgreSQL tables into the existing `RuntimeState` DTOs and writes them back transactionally.

**Tech Stack:** Fastify, TypeScript, Prisma Client, PostgreSQL, Node test runner, `dotenv` for local configuration.

---

## File Structure

- `apps/backend/package.json`: add Prisma scripts and dependencies.
- `apps/backend/prisma/schema.prisma`: expand schema so all runtime state fields can persist.
- `apps/backend/.env.example`: document `DATABASE_URL`, `USE_PRISMA`, and port.
- `apps/backend/docker-compose.yml`: optional local PostgreSQL service definition.
- `apps/backend/src/store.ts`: define async `StateStore`, `InMemoryStateStore`, and cloning behavior.
- `apps/backend/src/prisma-store.ts`: Prisma implementation of `StateStore`.
- `apps/backend/src/create-store.ts`: choose Prisma or memory based on environment.
- `apps/backend/src/app.ts`: make `buildApp` async and persist state after route execution.
- `apps/backend/src/server.ts`: await `buildApp`.
- `apps/backend/src/prisma-seed.ts`: seed PostgreSQL from current `createSeedState`.
- `apps/backend/tests/store.test.ts`: test persistence store contract with the in-memory adapter.
- `apps/backend/tests/service.test.ts`: keep existing business-rule tests.

---

### Task 1: Store Contract

**Files:**
- Modify: `apps/backend/src/store.ts`
- Create: `apps/backend/tests/store.test.ts`

- [ ] **Step 1: Write failing store contract tests**

```ts
test("in memory store persists saved mutations across loads", async () => {
  const store = new InMemoryStateStore(createSeedState());
  const state = await store.load();
  state.users[0].nickname = "Changed";
  await store.save(state);
  const reloaded = await store.load();
  assert.equal(reloaded.users[0].nickname, "Changed");
});

test("in memory store isolates unsaved loaded state", async () => {
  const store = new InMemoryStateStore(createSeedState());
  const state = await store.load();
  state.users[0].nickname = "Unsaved";
  const reloaded = await store.load();
  assert.notEqual(reloaded.users[0].nickname, "Unsaved");
});
```

- [ ] **Step 2: Run store tests and verify failure**

Run: `npm --prefix apps/backend run test:store`

Expected: FAIL because `InMemoryStateStore` and `load/save` do not exist.

- [ ] **Step 3: Implement async store contract**

Implement `StateStore`, `InMemoryStateStore`, and keep `InMemoryStore` as a compatibility alias if needed.

- [ ] **Step 4: Run store tests**

Run: `npm --prefix apps/backend run test:store`

Expected: PASS.

---

### Task 2: Prisma Dependencies And Schema

**Files:**
- Modify: `apps/backend/package.json`
- Modify: `apps/backend/prisma/schema.prisma`
- Create: `apps/backend/.env.example`
- Create: `apps/backend/docker-compose.yml`

- [ ] **Step 1: Install dependencies**

Run: `npm --prefix apps/backend install @prisma/client dotenv`

Run: `npm --prefix apps/backend install -D prisma`

- [ ] **Step 2: Expand schema**

Add fields for script details, store details, DM profile, session metrics, JSON reviews/characters, reminders, chat identity mode, and generated timestamps.

- [ ] **Step 3: Generate Prisma client**

Run: `npm --prefix apps/backend run prisma:generate`

Expected: Prisma client generation succeeds.

- [ ] **Step 4: Validate schema**

Run: `npm --prefix apps/backend run prisma:validate`

Expected: schema validates without requiring a live database.

---

### Task 3: Prisma State Store

**Files:**
- Create: `apps/backend/src/prisma-store.ts`
- Create: `apps/backend/src/create-store.ts`
- Create: `apps/backend/src/prisma-seed.ts`

- [ ] **Step 1: Implement Prisma load mapping**

Load users, merchants, VIPs, scripts, stores, DMs, sessions, roles, locks, orders, chats, messages, members, reminders, and AI entries into `RuntimeState`.

- [ ] **Step 2: Implement Prisma save mapping**

Use a Prisma transaction to replace current MVP rows in dependency order and recreate them from `RuntimeState`.

- [ ] **Step 3: Implement store selection**

If `USE_PRISMA=true` and `DATABASE_URL` exists, return `PrismaStateStore`; otherwise return `InMemoryStateStore(createSeedState())`.

- [ ] **Step 4: Add seed script**

`prisma-seed.ts` saves `createSeedState()` through `PrismaStateStore`.

---

### Task 4: Fastify App Integration

**Files:**
- Modify: `apps/backend/src/app.ts`
- Modify: `apps/backend/src/server.ts`

- [ ] **Step 1: Make app build async**

`buildApp()` awaits `createStateStore()`.

- [ ] **Step 2: Wrap service execution**

Routes call `runService((service) => service.method(...))`; `runService` loads state, executes domain logic, then saves state.

- [ ] **Step 3: Update server startup**

Use top-level `await buildApp()`.

- [ ] **Step 4: Run backend tests**

Run: `npm --prefix apps/backend run test`

Expected: PASS.

---

### Task 5: Verification

**Files:**
- No source changes unless verification finds a bug.

- [ ] **Step 1: Run all backend tests**

Run: `npm --prefix apps/backend run test`

Expected: PASS.

- [ ] **Step 2: Validate Prisma schema**

Run: `npm --prefix apps/backend run prisma:validate`

Expected: PASS.

- [ ] **Step 3: Build backend**

Run: `npm --prefix apps/backend run build`

Expected: PASS.

- [ ] **Step 4: Run frontend type check and build**

Run: `npm --prefix apps/frontend run type-check`

Run: `npm --prefix apps/frontend run build:h5`

Expected: both PASS.
