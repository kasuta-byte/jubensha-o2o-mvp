# Script Library MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a homepage script library where merchants can add scripts and players can rate them.

**Architecture:** Reuse the existing runtime `scripts` collection and `Review` model. Add backend service methods and API routes for merchant-created scripts and user reviews, then expose them through uni-app homepage, merchant creation page, and script detail rating controls.

**Tech Stack:** TypeScript, Fastify, zod, uni-app Vue 3, Pinia-backed current user state, existing in-memory/Prisma state store.

---

### Task 1: Backend Script Creation And Rating

**Files:**
- Modify: `apps/backend/src/types.ts`
- Modify: `apps/backend/src/services.ts`
- Modify: `apps/backend/src/app.ts`
- Test: `apps/backend/tests/app.test.ts`

- [ ] Add `CreateScriptInput` and `RateScriptInput` types.
- [ ] Add tests that POST `/api/workbench/merchant/scripts` and `/api/scripts/:id/reviews`.
- [ ] Implement merchant validation, script creation, one-review-per-user update behavior, and average rating recalculation.
- [ ] Run `npm --prefix apps/backend run test`.

### Task 2: Frontend Script Library UI

**Files:**
- Modify: `apps/frontend/src/types.ts`
- Modify: `apps/frontend/src/lib/api.ts`
- Modify: `apps/frontend/src/pages.json`
- Modify: `apps/frontend/src/pages/home/index.vue`
- Create: `apps/frontend/src/pages/merchant/script-create.vue`
- Modify: `apps/frontend/src/pages/detail/index.vue`
- Test: `apps/frontend/scripts/check-script-library-ui.cjs`
- Modify: `apps/frontend/package.json`

- [ ] Add frontend payload types and API methods.
- [ ] Add smoke test requiring homepage `剧本库`, merchant `添加剧本`, script creation route, and detail rating controls.
- [ ] Add homepage script library section with merchant-only create entry.
- [ ] Add merchant script creation page.
- [ ] Add script detail rating form for logged-in users.
- [ ] Run frontend smoke tests, type-check, and H5 build.

### Task 3: Manual Runtime Check

**Files:**
- No additional files.

- [ ] Verify API creation and rating with app injection or HTTP.
- [ ] Refresh `http://localhost:5173/` and confirm homepage shows the script library entry.
