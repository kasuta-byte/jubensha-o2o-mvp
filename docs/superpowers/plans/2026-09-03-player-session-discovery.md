# Player Session Discovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the player home prioritize available sessions and provide a category-based search page defaulting to available sessions.

**Architecture:** Keep the compact two-session home presentation and add a real search entry. Extend the existing search service with availability and time parameters, and make the search page use a dedicated “session” category that merges correctly filtered grab and carpool results.

**Tech Stack:** Fastify, TypeScript, Vue 3, uni-app, Node test runner.

**Implementation Status:** Complete. Backend, frontend, build, and running H5 checks passed on 2026-09-03.

---

### Task 1: Lock availability and search contracts

**Files:**
- Modify: `apps/backend/tests/service.test.ts`
- Modify: `apps/backend/tests/app.test.ts`
- Modify: `apps/frontend/scripts/check-home-session-entry-ui.cjs`
- Modify: `apps/frontend/scripts/check-search-ui.cjs`

- [ ] **Step 1: Add failing service tests for available-only filtering and strict grab/carpool search categories.**
- [ ] **Step 2: Add failing UI assertions for the home search box, available-session heading, session search default, and availability toggle.**
- [ ] **Step 3: Run the targeted tests and verify the new assertions fail.**

### Task 2: Implement backend availability-aware search

**Files:**
- Modify: `apps/backend/src/app.ts`
- Modify: `apps/backend/src/services.ts`
- Modify: `apps/frontend/src/lib/api.ts`
- Modify: `apps/frontend/src/types.ts`

- [ ] **Step 1: Extend the search query with `availableOnly` and `nowIso`.**
- [ ] **Step 2: Filter session results by type, current status, remaining roles, and keyword while preserving non-session search behavior.**
- [ ] **Step 3: Add a frontend `searchSessions` helper that merges grab and carpool results.**
- [ ] **Step 4: Run backend tests and API type checks.**

### Task 3: Implement player home search-first layout

**Files:**
- Modify: `apps/frontend/src/pages/home/index.vue`
- Modify: `apps/frontend/scripts/check-home-session-entry-ui.cjs`

- [ ] **Step 1: Add the top search input and route it to the session search category.**
- [ ] **Step 2: Rename the main player section to `可报名场次` and keep the two compact available cards.**
- [ ] **Step 3: Keep merchant home rendering independent and hide player search content for merchants.**
- [ ] **Step 4: Run the home UI check and type check.**

### Task 4: Implement categorized search page

**Files:**
- Modify: `apps/frontend/src/pages/search/index.vue`
- Modify: `apps/frontend/scripts/check-search-ui.cjs`

- [ ] **Step 1: Add category tabs for session, script, store, and DM, defaulting to session.**
- [ ] **Step 2: Add the `仅可报名 / 全部场次` toggle for session searches.**
- [ ] **Step 3: Render session metadata and availability status, and route session clicks to the existing order page.**
- [ ] **Step 4: Parse home-provided keyword and category query parameters.**
- [ ] **Step 5: Run search UI tests, type check, and H5 build.**

### Task 5: Verify end-to-end behaviour

**Files:**
- Verify: `apps/backend/src/services.ts`
- Verify: `apps/frontend/src/pages/home/index.vue`
- Verify: `apps/frontend/src/pages/search/index.vue`

- [ ] **Step 1: Run all backend tests and Prisma validation.**
- [ ] **Step 2: Run all frontend smoke tests, type check, and H5 build.**
- [ ] **Step 3: Verify the running H5 home has the search entry and at most two available-session cards.**
- [ ] **Step 4: Search a known script keyword in the session category and verify the result is directly actionable.**
