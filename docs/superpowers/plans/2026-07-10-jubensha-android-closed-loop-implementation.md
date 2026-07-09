# Jubensha Android Closed Loop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the first runnable Android-oriented MVP for fixed-session jubensha role grabbing, VIP first round, simulated payment, three in-app roles, and group chat.

**Architecture:** Keep the current monorepo shape. The backend owns all business rules through a focused service and repository boundary. Prisma/PostgreSQL schema is added for the target architecture, while an in-memory repository remains the local development adapter so the app can run without a local PostgreSQL server.

**Tech Stack:** uni-app, Vue 3, TypeScript, Pinia, Fastify, Node test runner, Prisma schema for PostgreSQL, WebSocket-ready event DTOs.

---

## File Structure

- `apps/backend/prisma/schema.prisma`: target PostgreSQL data model for users, merchants, sessions, roles, locks, orders, chats, and VIP relations.
- `apps/backend/src/types.ts`: shared backend domain types and status enums.
- `apps/backend/src/seed.ts`: readable seed data for users, merchant, store, DM, script, sessions, roles, VIP, and whitelist scenarios.
- `apps/backend/src/services.ts`: core business service for auth, session listing, VIP eligibility, role locking, simulated payment, cancellation, chat, and dashboards.
- `apps/backend/src/app.ts`: REST endpoints used by the uni-app frontend.
- `apps/backend/tests/service.test.ts`: TDD coverage for VIP rules, role locks, payment, status transitions, and chat membership.
- `apps/frontend/src/types.ts`: frontend DTOs aligned with backend.
- `apps/frontend/src/lib/api.ts`: API wrapper for auth, sessions, locks, payments, dashboards, and chats.
- `apps/frontend/src/stores/app.ts`: current user, active role mode, profile, and session state.
- `apps/frontend/src/pages/home/index.vue`: session discovery with VIP/public/carpool labels.
- `apps/frontend/src/pages/detail/index.vue`: session details, countdown state, VIP gating, and role selection.
- `apps/frontend/src/pages/order/index.vue`: lock confirmation and simulated payment.
- `apps/frontend/src/pages/profile/index.vue`: identity switcher plus player/merchant/DM workbench entries.
- `apps/frontend/src/pages/messages/index.vue`: chat list.
- `apps/frontend/src/pages/chat/index.vue`: group chat detail.
- `apps/frontend/src/pages.json`: page registration if new routes are added.

---

### Task 1: Backend Domain Model And Tests

**Files:**
- Modify: `apps/backend/src/types.ts`
- Modify: `apps/backend/src/seed.ts`
- Modify: `apps/backend/tests/service.test.ts`
- Create: `apps/backend/prisma/schema.prisma`

- [ ] **Step 1: Write failing service tests for confirmed core rules**

Add tests that call `lockRole`, `payOrder`, `advanceSessionStatuses`, and dashboard methods:

```ts
test("vip first round blocks non vip and allows merchant vip", () => {
  const service = new JubenService(createSeedState());
  assert.throws(
    () => service.lockRole({ sessionId: "session-mirror", userId: "user-caden", roleId: "role-lan", nowIso: "2026-07-10T10:05:00+08:00" }),
    /当前仅 VIP 可抢/
  );
  const lock = service.lockRole({ sessionId: "session-mirror", userId: "user-aurora", roleId: "role-lan", nowIso: "2026-07-10T10:05:00+08:00" });
  assert.equal(lock.status, "locked");
});
```

- [ ] **Step 2: Run tests and verify they fail**

Run: `npm --prefix apps/backend run test`

Expected: FAIL because `lockRole`, `payOrder`, and new status fields are not implemented.

- [ ] **Step 3: Add domain types and Prisma schema**

Define enums for `AccountRole`, `SessionStatus`, `LockStatus`, `OrderStatus`, and DTOs for `RoleLock`, `SessionReminder`, `MerchantVip`, `SessionWhitelist`, and dashboard summaries. Add a Prisma schema that mirrors these relationships using PostgreSQL.

- [ ] **Step 4: Rewrite seed data around fixed sessions**

Seed one merchant, one store, one DM, three players, one VIP-enabled session, one normal session, roles, merchant VIP relation, and one session whitelist user.

- [ ] **Step 5: Run type check through backend build**

Run: `npm --prefix apps/backend run build`

Expected: PASS.

---

### Task 2: Backend Business Rules

**Files:**
- Modify: `apps/backend/src/services.ts`
- Modify: `apps/backend/tests/service.test.ts`

- [ ] **Step 1: Implement session phase calculation**

Use current time and session config to return `scheduled`, `vip_grabbing`, `public_grabbing`, `carpooling`, `formed`, `in_progress`, `finished`, or `cancelled`.

- [ ] **Step 2: Implement role locking**

`lockRole({ sessionId, userId, roleId, nowIso })` must reject closed phases, reject non-VIP users in VIP phase, reject duplicate user locks/orders, reject occupied roles, create a 10-minute lock, and create a `pending_payment` order.

- [ ] **Step 3: Implement lock release and role switching**

`releaseLock({ lockId, userId })` releases only the user's active lock. A user can lock another role only after releasing or expiring the original lock.

- [ ] **Step 4: Implement simulated payment**

`payOrder({ orderId, userId, nowIso })` must fail after lock expiry, mark order `paid`, mark lock `confirmed`, add chat member, and auto-form the session if all roles are paid.

- [ ] **Step 5: Implement cancellation and refund**

`cancelSession({ sessionId, operatorUserId })` must require merchant or assigned DM authority, set session `cancelled`, and convert paid orders to `refund_pending`.

- [ ] **Step 6: Run backend tests**

Run: `npm --prefix apps/backend run test`

Expected: PASS.

---

### Task 3: Backend API Surface

**Files:**
- Modify: `apps/backend/src/app.ts`
- Modify: `apps/backend/tests/service.test.ts`

- [ ] **Step 1: Add auth endpoints**

Expose `POST /api/auth/password`, `POST /api/auth/register`, and `POST /api/auth/sms-login` using simulated auth.

- [ ] **Step 2: Add session and reminder endpoints**

Expose `GET /api/sessions`, `GET /api/sessions/:id`, and `POST /api/sessions/:id/reminders`.

- [ ] **Step 3: Add lock and payment endpoints**

Expose `POST /api/sessions/:id/locks`, `DELETE /api/locks/:id`, and `POST /api/orders/:id/pay`.

- [ ] **Step 4: Add workbench endpoints**

Expose `GET /api/workbench/merchant`, `GET /api/workbench/dm`, and `POST /api/sessions/:id/cancel`.

- [ ] **Step 5: Build backend**

Run: `npm --prefix apps/backend run build`

Expected: PASS.

---

### Task 4: Frontend API And State

**Files:**
- Modify: `apps/frontend/src/types.ts`
- Modify: `apps/frontend/src/lib/api.ts`
- Modify: `apps/frontend/src/stores/app.ts`

- [ ] **Step 1: Align frontend types**

Add session status, lock, order, user role, dashboard, and reminder DTOs.

- [ ] **Step 2: Add API calls**

Add methods for password login, sms login, session detail, reminder creation, role lock, lock release, payment, merchant workbench, DM workbench, and session cancellation.

- [ ] **Step 3: Add store actions**

Add `loginAs`, `setActiveIdentity`, `refreshMe`, `lockRole`, `payOrder`, and workbench refresh actions.

- [ ] **Step 4: Run frontend type check**

Run: `npm --prefix apps/frontend run type-check`

Expected: PASS after page updates are complete.

---

### Task 5: Frontend Player Flow

**Files:**
- Modify: `apps/frontend/src/pages/home/index.vue`
- Modify: `apps/frontend/src/pages/detail/index.vue`
- Modify: `apps/frontend/src/pages/order/index.vue`

- [ ] **Step 1: Update home cards**

Show `VIP抢车中`, `普通抢车中`, `拼车中`, `已成团`, remaining roles, price, and countdown hints.

- [ ] **Step 2: Update detail page**

Show VIP gating, reminder button, role availability, lock button, and clear error states.

- [ ] **Step 3: Update order page**

Show selected role, 10-minute payment countdown, pay button, cancel/release button, and chat entry after payment.

- [ ] **Step 4: Verify H5 build**

Run: `npm --prefix apps/frontend run build:h5`

Expected: PASS.

---

### Task 6: Frontend Multi-Role Workbenches And Chat

**Files:**
- Modify: `apps/frontend/src/pages/profile/index.vue`
- Modify: `apps/frontend/src/pages/messages/index.vue`
- Modify: `apps/frontend/src/pages/chat/index.vue`

- [ ] **Step 1: Add role switcher**

Allow player, merchant, and DM modes when the user has permissions.

- [ ] **Step 2: Add merchant workbench**

Show store, sessions, VIP users, paid/pending orders, and cancel action.

- [ ] **Step 3: Add DM workbench**

Show assigned sessions, roster, session state, start/end placeholders, and cancel authority where allowed.

- [ ] **Step 4: Update chat pages**

Show session status, remaining seats, role names, message list, and send message.

- [ ] **Step 5: Run frontend verification**

Run: `npm --prefix apps/frontend run type-check`

Expected: PASS.

---

### Task 7: End-To-End Local Verification

**Files:**
- No source changes unless verification reveals a bug.

- [ ] **Step 1: Run backend tests**

Run: `npm --prefix apps/backend run test`

Expected: PASS.

- [ ] **Step 2: Run backend build**

Run: `npm --prefix apps/backend run build`

Expected: PASS.

- [ ] **Step 3: Run frontend type check**

Run: `npm --prefix apps/frontend run type-check`

Expected: PASS.

- [ ] **Step 4: Run frontend build**

Run: `npm --prefix apps/frontend run build:h5`

Expected: PASS.

- [ ] **Step 5: Smoke test API**

Run backend and call `GET /api/home`.

Expected: Returns sessions with VIP and public status fields.
