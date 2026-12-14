# Compact Home Session Entry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the oversized home session sections with a two-item compact recommendation list that sends users directly to the existing car-group and role selection flow.

**Architecture:** Keep session loading and eligibility logic in `pages/home/index.vue`. Add a derived `recommendedSessions` list that places one eligible grab session ahead of one eligible carpool session, with sensible fallbacks when either category is empty. The existing `pages/order/index.vue` continues to own car and role selection.

**Tech Stack:** uni-app, Vue 3 composition API, TypeScript, existing Node smoke checks.

---

### Task 1: Lock the compact home contract with a smoke test

**Files:**
- Modify: `apps/frontend/scripts/check-home-session-entry-ui.cjs`
- Test: `apps/frontend/scripts/check-home-session-entry-ui.cjs`

- [x] **Step 1: Add failing assertions for the compact list contract**

```js
assert(homePage.includes("recommendedSessions"), "home page should derive a compact recommended session list");
assert(homePage.includes("slice(0, 2)"), "home page should limit recommendations to two sessions");
assert(homePage.includes("goAllSessions"), "home page should link compact recommendations to the full session search");
assert(homePage.includes("compact-session-card"), "home page should render compact session cards");
```

- [x] **Step 2: Run the smoke test and verify it fails**

Run: `npm run test:home-session-entry-ui`

Expected: fails because the compact recommendation contract is not present.

### Task 2: Implement compact recommendations and direct order entry

**Files:**
- Modify: `apps/frontend/src/pages/home/index.vue`
- Test: `apps/frontend/scripts/check-home-session-entry-ui.cjs`

- [x] **Step 1: Add `recommendedSessions`**

```ts
const recommendedSessions = computed(() => {
  const grab = visibleGrabSessions.value[0];
  const carpool = visibleCarpoolSessions.value[0];
  return [grab, carpool, ...visibleGrabSessions.value.slice(1), ...visibleCarpoolSessions.value.slice(1)]
    .filter((session): session is SessionCard => !!session)
    .slice(0, 2);
});
```

- [x] **Step 2: Replace the large grab/carpool blocks with compact cards**

Render `recommendedSessions`, show only type, status, title, time, location, remaining seats, selectable roles, and a state-specific button. Use `goOrder(session.id)` for the button.

- [x] **Step 3: Add complete-list and no-session paths**

Add `goAllSessions()` to navigate to `/pages/search/index?type=all`. Render a compact empty state when no eligible recommendation exists.

- [x] **Step 4: Run the smoke test and verify it passes**

Run: `npm run test:home-session-entry-ui`

Expected: `home session entry ui smoke check passed`.

### Task 3: Verify application integrity and real page behaviour

**Files:**
- Verify: `apps/frontend/src/pages/home/index.vue`

- [x] **Step 1: Run type checking**

Run: `npm run type-check`

Expected: exit code 0.

- [x] **Step 2: Build H5**

Run: `npm run build:h5`

Expected: exit code 0.

- [x] **Step 3: Inspect the running H5 page**

Verify that the page contains at most two `compact-session-card` elements, the “查看更多场次” action exists, and clicking a card action navigates to `/pages/order/index?sessionId=...`.
