# Community Experience Enhancement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the community feed, post detail, and publishing flow resilient and complete for the first public player workflow.

**Architecture:** Reuse the existing community API and realtime publications. The frontend owns feed pagination, refresh/loading state, in-flight action guards, local comment updates, and publishing form validation; no Prisma schema or backend route changes are needed.

**Tech Stack:** uni-app, Vue 3 Composition API, Pinia, TypeScript, existing Node smoke checks.

---

### Task 1: Lock the community UX contract with a frontend smoke test

**Files:**
- Modify: `apps/frontend/scripts/check-community-ui.cjs`
- Test: `apps/frontend/scripts/check-community-ui.cjs`

- [ ] **Step 1: Write the failing test**

Add assertions that the feed declares `refresher-enabled`, `@scrolltolower`, `loadMore`, and a retry action; the detail declares `sendingComment`; and the create page declares `removeImage`, `publishing`, and counters.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:community-ui` from `apps/frontend`.

Expected: FAIL because the existing community pages do not yet expose pagination, duplicate-submit guards, or image removal hooks.

- [ ] **Step 3: Keep the assertions as the acceptance contract**

```js
if (!/refresher-enabled/.test(index)) throw new Error("community refresh missing");
if (!/@scrolltolower/.test(index) || !/loadMore/.test(index)) throw new Error("community pagination missing");
if (!/retryLoad/.test(index)) throw new Error("community retry missing");
if (!/sendingComment/.test(detail)) throw new Error("community comment guard missing");
if (!/removeImage/.test(create) || !/publishing/.test(create)) throw new Error("community publish guard missing");
```

- [ ] **Step 4: Re-run after implementation**

Run: `npm run test:community-ui` from `apps/frontend`.

Expected: PASS with `community ui smoke check passed`.

### Task 2: Implement feed pagination, refresh, retries, and action guards

**Files:**
- Modify: `apps/frontend/src/pages/community/index.vue`
- Test: `apps/frontend/scripts/check-community-ui.cjs`

- [ ] **Step 1: Write the failing test**

Use Task 1's feed assertions and run the smoke check before modifying the page.

- [ ] **Step 2: Implement minimal feed state**

Add `loading`, `loadingMore`, `refreshing`, `loadError`, and `actionPostIds`. Change `load` to accept `{ reset?: boolean }`, request `page: 1` on reset, append unique post IDs on later pages, and preserve existing posts when a later page fails. Attach `refresher-enabled`, `@refresherrefresh`, and `@scrolltolower` to the `scroll-view`.

- [ ] **Step 3: Implement explicit feed states**

Render an initial loading panel, error panel with `retryLoad`, bottom loader, next-page retry footer, and a terminal "已看到全部动态" footer. Use per-channel empty copy while keeping the existing create action.

- [ ] **Step 4: Guard interactions**

Reject like/favorite clicks while a post ID is in `actionPostIds`; catch errors and show a toast; always clear the guard in `finally`.

- [ ] **Step 5: Run smoke verification**

Run: `npm run test:community-ui` from `apps/frontend`.

Expected: PASS.

### Task 3: Improve post detail interaction feedback

**Files:**
- Modify: `apps/frontend/src/lib/api.ts`
- Modify: `apps/frontend/src/pages/community/detail.vue`
- Test: `apps/frontend/scripts/check-community-ui.cjs`

- [ ] **Step 1: Write the failing test**

Use Task 1's `sendingComment` assertion and run the smoke check before modifying the detail page.

- [ ] **Step 2: Return the created comment with a typed API contract**

Import `CommunityComment` in `api.ts` and return `request<CommunityComment>` from `createCommunityComment`.

- [ ] **Step 3: Implement minimal detail state**

Add `loading`, `loadError`, `sendingComment`, and `actionBusy`. Render a retryable error state. Disable duplicate likes/favorites while `actionBusy` is true and keep the previous post when a request fails.

- [ ] **Step 4: Append comments locally**

On a successful send, append the returned comment to `detail.comments`, increment `detail.post.commentsCount`, clear the composer, and display `{{ commentText.length }}/300`. Disable the send button during submission.

- [ ] **Step 5: Run smoke verification**

Run: `npm run test:community-ui` from `apps/frontend`.

Expected: PASS.

### Task 4: Complete publishing form feedback

**Files:**
- Modify: `apps/frontend/src/pages/community/create.vue`
- Test: `apps/frontend/scripts/check-community-ui.cjs`

- [ ] **Step 1: Write the failing test**

Use Task 1's `removeImage` and `publishing` assertions and run the smoke check before modifying the create page.

- [ ] **Step 2: Add form guards**

Add `publishing`, a `canPublish` computed value, and client checks for title length, body length, and city before the request. Disable publishing during uploads or publication.

- [ ] **Step 3: Add image management and counters**

Overlay a remove control on each selected image, implement `removeImage(index)`, show title/body counters, and use `uni.previewImage` when an image is tapped.

- [ ] **Step 4: Preserve failure recovery**

Set `publishing` in a `try/finally`, retain entered form values on failure, and keep the existing spoiler confirmation.

- [ ] **Step 5: Run smoke verification**

Run: `npm run test:community-ui` from `apps/frontend`.

Expected: PASS.

### Task 5: Verify the complete community flow

**Files:**
- Verify: `apps/frontend/src/pages/community/index.vue`
- Verify: `apps/frontend/src/pages/community/detail.vue`
- Verify: `apps/frontend/src/pages/community/create.vue`
- Verify: `apps/backend/src/app.ts`

- [ ] **Step 1: Run frontend checks**

Run from `apps/frontend`: `npm run type-check`, `npm run build:h5`, and every `test:*-ui` script.

Expected: every command exits with code 0.

- [ ] **Step 2: Run backend regression checks**

Run from `apps/backend`: `npm run test`, `npm run test:service`, and `npm run build`.

Expected: every command exits with code 0.

- [ ] **Step 3: Check the running H5 demo**

Open `http://localhost:5173/#/pages/community/index`, switch both channels, refresh the feed, open a post, submit one comment using a test user, and open the publish page to verify counters and image controls.

- [ ] **Step 4: Commit focused changes**

Run `git add` for the five modified community frontend files, the smoke check, and this plan; then commit with message `feat: improve community interaction flow`.
