# Merchant Home And Wheel Time Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep the existing `首页` navigation name while rendering a merchant dashboard for merchant accounts, add owned scripts/DMs/session management, and replace manual session timestamps with real-time wheel pickers.

**Architecture:** The existing home route branches on the authenticated profile role. Player and DM accounts retain the compact player home; merchant accounts render a focused merchant dashboard backed by `GET /api/workbench/merchant`. The publish page uses a reusable local wheel-time helper and `picker-view`, serializing selected local date/time into the existing ISO payload while the backend remains the final validator.

**Tech Stack:** uni-app, Vue 3, TypeScript, Fastify, Prisma/PostgreSQL, Node test runner.

**Implementation Status:** Complete. All planned implementation and verification steps passed on 2026-09-03.

---

### Task 1: Lock merchant dashboard and wheel-time contracts with tests

**Files:**
- Modify: `apps/frontend/scripts/check-home-session-entry-ui.cjs`
- Modify: `apps/frontend/scripts/check-merchant-publish-ui.cjs`
- Create: `apps/frontend/src/lib/wheel-time.test.ts`

- [ ] **Step 1: Add failing UI assertions for merchant home content, owned data sections, and picker-view controls.**
- [ ] **Step 2: Add failing unit tests for 15-minute rounding, wheel serialization, and chronological validation.**
- [ ] **Step 3: Run `npm run test:home-session-entry-ui`, `npm run test:merchant-publish-ui`, and `node --import tsx src/lib/wheel-time.test.ts` from `apps/frontend`; confirm the new assertions fail for missing merchant dashboard and wheel helper.**

### Task 2: Implement merchant home dashboard

**Files:**
- Modify: `apps/frontend/src/pages/home/index.vue`
- Modify: `apps/frontend/src/types.ts`
- Modify: `apps/frontend/src/lib/api.ts`
- Modify: `apps/frontend/scripts/check-home-session-entry-ui.cjs`

- [ ] **Step 1: Add a merchant branch before the player home template, guarded by `isMerchant`.**
- [ ] **Step 2: Extend `MerchantWorkbench` with merchant stores, owned scripts, DM cards, session lists, and registration summaries.**
- [ ] **Step 3: Add merchant home actions for `发布场次`, `添加剧本`, `管理 DM`, and `查看全部场次`; keep the visible bottom tab name as `首页`.**
- [ ] **Step 4: Render current sessions and upcoming sessions from the merchant workbench, with status, start time, car count, registered count, remaining count, and car-group management action.**
- [ ] **Step 5: Render only this merchant's scripts and DMs, with empty states linking to existing creation pages.**
- [ ] **Step 6: Load merchant workbench only for merchant users, preserve player home loading/refresh behaviour, and run the merchant home smoke test.**

### Task 3: Replace manual time strings with wheel pickers

**Files:**
- Create: `apps/frontend/src/lib/wheel-time.ts`
- Modify: `apps/frontend/src/pages/merchant/session-create.vue`
- Modify: `apps/frontend/scripts/check-merchant-publish-ui.cjs`

- [ ] **Step 1: Implement `roundUpToQuarterHour`, `createWheelDateOptions`, `createWheelTimeOptions`, `serializeWheelDateTime`, and `validatePublishTimeOrder`.**
- [ ] **Step 2: Replace the five timestamp text inputs with `picker-view` date/hour/minute rows and a compact selected-value summary.**
- [ ] **Step 3: Initialize the start time from the device clock rounded to the next 15 minutes and derive default VIP/public/grab/carpool times from the start time.**
- [ ] **Step 4: Recalculate dependent defaults only while the merchant has not manually changed that field, and show field-level validation errors before submit.**
- [ ] **Step 5: Submit serialized ISO values through the existing `publishMerchantSession` API and keep the form populated after a failure.**
- [ ] **Step 6: Run the wheel-time unit test, merchant publish UI test, and frontend type check.**

### Task 4: Strengthen backend workbench and publish validation

**Files:**
- Modify: `apps/backend/src/services.ts`
- Modify: `apps/backend/src/types.ts`
- Modify: `apps/backend/tests/service.test.ts`
- Modify: `apps/backend/tests/app.test.ts`

- [ ] **Step 1: Add failing service tests proving a merchant workbench only contains that merchant's stores, scripts, DMs, and sessions.**
- [ ] **Step 2: Add failing publish tests for current-time minimum and every timestamp ordering rule.**
- [ ] **Step 3: Return owned script and DM collections plus registration summaries from `getMerchantWorkbench`.**
- [ ] **Step 4: Enforce `startsAt` at least 15 minutes in the future and validate VIP/public/grab/carpool/start ordering in `ensurePublishTimeOrder`.**
- [ ] **Step 5: Run all backend tests and Prisma validation.**

### Task 5: Verify end-to-end H5 behaviour

**Files:**
- Verify: `apps/frontend/src/pages/home/index.vue`
- Verify: `apps/frontend/src/pages/merchant/session-create.vue`

- [ ] **Step 1: Run all frontend smoke tests, type check, and H5 build.**
- [ ] **Step 2: Run all backend tests and `npm run db:push` against the configured PostgreSQL database.**
- [ ] **Step 3: Log in as the merchant demo account in the running H5 app and verify the `首页` route shows the merchant dashboard, not the player session feed.**
- [ ] **Step 4: Open `发布场次`, change each wheel picker, verify the displayed local time and validation, and publish a valid test session.**
- [ ] **Step 5: Refresh merchant home and verify the new session appears in the upcoming list without changing bottom navigation labels.**
