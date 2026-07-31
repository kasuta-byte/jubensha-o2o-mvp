# Player Surface Autonomous Iteration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a more actionable homepage, community entry, message center, and session group chat without changing existing booking rules.

**Architecture:** The backend extends `getHomeFeed` with a bounded projection of existing community posts. The uni-app frontend consumes this projection and improves presentation/state management in the home, message, and chat pages. Existing realtime channels are reused.

**Tech Stack:** Fastify service layer, TypeScript, uni-app, Vue 3 Composition API, Pinia, Node smoke tests.

---

### Task 1: Define real home community highlights

**Files:**
- Modify: `apps/backend/tests/service.test.ts`
- Modify: `apps/backend/src/services.ts`
- Modify: `apps/frontend/src/types.ts`

- [x] **Step 1: Write the failing service test**

Assert that `service.getHomeFeed("user-aurora")` returns at most two `communityHighlights`, each containing `id`, `channel`, `title`, `city`, `spoilerLevel`, `author`, `body`, and interaction counters.

- [x] **Step 2: Run the targeted test**

Run: `npx tsx --test --test-name-pattern="home feed exposes community highlights" tests/service.test.ts` from `apps/backend`.

Expected: FAIL because `communityHighlights` is absent.

- [x] **Step 3: Implement the bounded projection**

Use the existing `toCommunityPostView` helper in `getHomeFeed`. Filter by the home city, sort newest first, and return the first two records as `communityHighlights`.

- [x] **Step 4: Add the frontend type**

Add `communityHighlights: CommunityPost[]` to `HomeFeed` so the existing API result is typed end-to-end.

- [x] **Step 5: Re-run the targeted test**

Run the command from Step 2.

Expected: PASS.

### Task 2: Improve homepage action and community discovery states

**Files:**
- Modify: `apps/frontend/scripts/check-home-session-entry-ui.cjs`
- Modify: `apps/frontend/src/pages/home/index.vue`

- [x] **Step 1: Write failing UI assertions**

Require `refresher-enabled`, `refreshHome`, `communityHighlights`, `goCommunityPost`, and `loading` in the home page source.

- [x] **Step 2: Run the home smoke check**

Run: `npm run test:home-session-entry-ui` from `apps/frontend`.

Expected: FAIL because the home page has no refresh state or post preview entry.

- [x] **Step 3: Implement feed state**

Add initial loading, retryable error, pull-to-refresh, and sort request guards. Preserve current session sections and sort labels.

- [x] **Step 4: Render the community preview**

Add a compact two-item section between session discovery and the script library. Display city, author, title, spoiler-safe body copy, comment count, and direct detail navigation. Provide a route to the community tab when no highlight exists.

- [x] **Step 5: Re-run the home smoke check**

Run the command from Step 2.

Expected: PASS.

### Task 3: Improve the message center and chat conversation loop

**Files:**
- Modify: `apps/frontend/scripts/check-messages-ui.cjs`
- Modify: `apps/frontend/src/pages/messages/index.vue`
- Modify: `apps/frontend/src/pages/chat/index.vue`

- [x] **Step 1: Write failing UI assertions**

Require `actionInvitationId`, `pendingInvitationCount`, and `formatTime` in the message page; require `sending`, `message-item--mine`, `goSession`, `loadError`, and `formatTime` in the chat page.

- [x] **Step 2: Run the relevant UI smoke checks**

Run: `npm run test:messages-ui` from `apps/frontend`.

Expected: FAIL because the new message and chat hooks are absent.

- [x] **Step 3: Implement message center safeguards and context**

Show pending invitation count, action state, status-specific copy, message times, and direct session entry from chat summaries. Prevent duplicate invitation actions and retain existing realtime refresh.

- [x] **Step 4: Implement chat feedback**

Add loading/error/retry states, group action to open the associated session, current-user message alignment, identity/time labels, a bounded composer counter, and single-flight send/identity requests.

- [x] **Step 5: Re-run the UI smoke checks**

Run `npm run test:messages-ui` from `apps/frontend`.

Expected: PASS.

### Task 4: Verify and record the unattended iteration

**Files:**
- Modify: `docs/autonomous-iteration-log.md`
- Verify: `apps/frontend`
- Verify: `apps/backend`

- [x] **Step 1: Run frontend verification**

Run from `apps/frontend`: `npm run type-check`, `npm run build:h5`, `npm run test:home-session-entry-ui`, `npm run test:community-ui`, `npm run test:auth-ui`, `npm run test:merchant-publish-ui`, `npm run test:script-library-ui`, and `npm run test:car-group-ui`.

- [x] **Step 2: Run backend verification**

Run from `apps/backend`: `npm run test`, `npm run test:service`, and `npm run build`.

- [x] **Step 3: Check running services**

Read `http://localhost:5173/` and `http://127.0.0.1:4000/api/home?userId=user-aurora`; both must return HTTP 200 and the latter must contain `communityHighlights`.

- [x] **Step 4: Update the iteration log**

Append changed surfaces, test results, local runtime checks, and deferred work to `docs/autonomous-iteration-log.md`.
