# Community MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a persisted, real-time image-and-text community with city game-planning and spoiler-aware script discussions.

**Architecture:** Extend the existing state-first Fastify service so community entities are represented in `RuntimeState` and fully mapped by `PrismaStateStore`. Add focused `JubenService` methods and HTTP routes, then publish feed and post-detail invalidations through the existing Centrifugo gateway. The uni-app client receives typed APIs and renders a community feed, composer, post detail, and favorites list.

**Tech Stack:** uni-app/Vue 3/Pinia, Fastify/Zod, PostgreSQL/Prisma, Centrifugo, `@fastify/multipart`, `@fastify/static`, TypeScript node:test.

---

### Task 1: Model Community State And Prisma Persistence

**Files:**
- Modify: `apps/backend/src/types.ts`
- Modify: `apps/backend/prisma/schema.prisma`
- Modify: `apps/backend/src/prisma-store.ts`
- Modify: `apps/backend/src/seed.ts`
- Test: `apps/backend/tests/prisma-store.test.ts`

- [ ] **Step 1: Write a failing Prisma round-trip test**

```ts
test("PrismaStateStore preserves community posts and interactions", async () => {
  const state = createSeedState();
  state.communityPosts.push({ id: "post-test", authorUserId: "user-aurora", channel: "local", title: "Test", body: "A community test post.", images: [], topics: ["组局"], city: "广州", spoilerLevel: "no_spoiler", createdAt: "2030-01-01T00:00:00.000Z", updatedAt: "2030-01-01T00:00:00.000Z" });
  state.communityLikes.push({ postId: "post-test", userId: "user-caden" });
  await store.save(state);
  const loaded = await store.load();
  assert.equal(loaded.communityPosts[0].id, "post-test");
  assert.deepEqual(loaded.communityLikes[0], { postId: "post-test", userId: "user-caden" });
});
```

- [ ] **Step 2: Run the focused test and verify it fails because community collections do not exist**

Run: `npm run test:prisma-store`

Expected: TypeScript or assertion failure referencing `communityPosts`.

- [ ] **Step 3: Add runtime and Prisma models**

Add `CommunityChannel`, `SpoilerLevel`, `CommunityPost`, `CommunityComment`, `CommunityLike`, `CommunityFavorite`, and `CommunityReport` interfaces. Add matching Prisma models with unique indexes for likes, favorites, and reports. Extend `RuntimeState` with the five collections and seed two posts, including one spoiler post.

- [ ] **Step 4: Map community collections in `PrismaStateStore`**

Load posts, comments, likes, favorites, and reports with `findMany`; serialize timestamp fields with `toISOString`. In `save`, delete dependent rows before posts, then recreate posts before comments and interactions.

- [ ] **Step 5: Verify the test and schema**

Run: `npm run test:prisma-store; npm run prisma:validate`

Expected: one Prisma store test passes and schema validation succeeds.

### Task 2: Implement Community Service Behavior

**Files:**
- Modify: `apps/backend/src/services.ts`
- Test: `apps/backend/tests/service.test.ts`

- [ ] **Step 1: Write failing service tests**

```ts
test("community posts filter by channel and expose viewer interaction flags", () => {
  const service = new JubenService(createSeedState());
  const localPosts = service.listCommunityPosts({ channel: "local", userId: "user-aurora" });
  assert.ok(localPosts.every((post) => post.channel === "local"));
  assert.equal(localPosts[0].liked, false);
});

test("community post supports toggled likes and chronological comments", () => {
  const service = new JubenService(createSeedState());
  const post = service.createCommunityPost({ authorUserId: "user-aurora", channel: "script", title: "After the ending", body: "I am still thinking about the final choice.", images: [], topics: ["情感本"], city: "广州", spoilerLevel: "no_spoiler" });
  assert.equal(service.toggleCommunityLike(post.id, "user-caden").liked, true);
  service.createCommunityComment(post.id, { authorUserId: "user-caden", content: "Same here." });
  assert.equal(service.getCommunityPost(post.id, "user-caden").comments[0].content, "Same here.");
});
```

- [ ] **Step 2: Run service tests and verify the new tests fail**

Run: `npm run test:service`

Expected: missing community service method failures.

- [ ] **Step 3: Implement normalized view builders and mutations**

Implement `listCommunityPosts`, `getCommunityPost`, `createCommunityPost`, `toggleCommunityLike`, `toggleCommunityFavorite`, `listCommunityFavorites`, `createCommunityComment`, and `reportCommunityPost`. Derive author fields from `findUser`, sort posts and comments newest-first and oldest-first respectively, validate linked sessions, and enforce the documented content limits.

- [ ] **Step 4: Verify service behavior**

Run: `npm run test:service`

Expected: all service tests pass.

### Task 3: Add API, Upload, And Real-Time Delivery

**Files:**
- Modify: `apps/backend/package.json`
- Modify: `apps/backend/src/realtime.ts`
- Modify: `apps/backend/src/app.ts`
- Modify: `apps/backend/.env.example`
- Modify: `E:\JubenSha\centrifugo\centrifugo.json`
- Create: `apps/backend/src/community-uploads.ts`
- Test: `apps/backend/tests/app.test.ts`

- [ ] **Step 1: Write failing API tests**

```ts
test("community API creates a post and toggles a favorite", async () => {
  const app = await buildApp();
  const created = await app.inject({ method: "POST", url: "/api/community/posts", payload: { authorUserId: "user-aurora", channel: "local", title: "Friday emotional game", body: "Looking for two players for a gentle emotional script.", images: [], topics: ["广州"], city: "广州", spoilerLevel: "no_spoiler" } });
  assert.equal(created.statusCode, 200, created.body);
  const post = JSON.parse(created.body);
  const favorite = await app.inject({ method: "POST", url: `/api/community/posts/${post.id}/favorites`, payload: { userId: "user-caden" } });
  assert.equal(JSON.parse(favorite.body).favorited, true);
  await app.close();
});
```

- [ ] **Step 2: Run the API test and verify it fails on the missing route**

Run: `npx tsx --test --test-name-pattern="community API" tests/app.test.ts`

Expected: 404 or missing route assertion.

- [ ] **Step 3: Implement routes and local upload storage**

Install `@fastify/multipart` and `@fastify/static`. Register both in `buildApp`, serve the `uploads/community` directory at `/uploads/community/`, and implement a `saveCommunityImage` helper which validates MIME type and five-megabyte limit before generating a UUID filename. Add the post, detail, favorite, like, comment, report, favorites, and upload routes with Zod schemas.

- [ ] **Step 4: Add community real-time channels**

Extend `RealtimeChannel` with `community:feed` and `community:post:${string}`. Authorize those channels for known users, publish `community.updated` after every community mutation, and add a `community` namespace with `allow_subscribe_for_client: true` to Centrifugo. Do not enable client-side publish.

- [ ] **Step 5: Verify API and build**

Run: `npm run test; npm run build; npm run prisma:validate`

Expected: backend suite and TypeScript build pass.

### Task 4: Build Uni-App Community Screens

**Files:**
- Modify: `apps/frontend/src/types.ts`
- Modify: `apps/frontend/src/lib/api.ts`
- Modify: `apps/frontend/src/lib/realtime.ts`
- Modify: `apps/frontend/src/pages.json`
- Modify: `apps/frontend/src/pages/community/index.vue`
- Create: `apps/frontend/src/pages/community/create.vue`
- Create: `apps/frontend/src/pages/community/detail.vue`
- Create: `apps/frontend/src/pages/community/favorites.vue`
- Create: `apps/frontend/scripts/check-community-ui.cjs`

- [ ] **Step 1: Write a failing UI smoke check**

```js
assert.match(read("src/pages/community/index.vue"), /同城组局/);
assert.match(read("src/pages/community/index.vue"), /剧本讨论/);
assert.match(read("src/pages/community/create.vue"), /spoilerLevel/);
assert.match(read("src/pages/community/detail.vue"), /toggleLike/);
assert.match(read("src/pages/community/favorites.vue"), /favorites/);
```

- [ ] **Step 2: Run the smoke check and verify it fails before new screens exist**

Run: `node scripts/check-community-ui.cjs`

Expected: missing page or assertion failure.

- [ ] **Step 3: Add typed client APIs and real-time subscription helper**

Add post-list, detail, create, upload, toggle, comment, report, and favorites API calls. Add `communityFeedChannel` and `communityPostChannel` helpers, then subscribe from feed and detail screens to reload current data on publications.

- [ ] **Step 4: Replace the placeholder community tab with the feed**

Use the project’s existing warm operational styling. Render fixed channel controls, cards with author labels and topics, spoiler concealment, image grid, interaction icons, and a compact publish command. Let linked local-game posts navigate to the existing session detail page.

- [ ] **Step 5: Implement composer, post detail, and favorites**

Use `uni.chooseImage` for up to nine images; upload each image before creating the post. Disable publishing during uploads. The detail view reveals spoilers only after a local confirmation, supports comments, likes, favorites, and report actions. The favorites page lists the current user’s saved posts.

- [ ] **Step 6: Verify UI checks and compile**

Run: `npm run test:community-ui; npm run type-check; npm run build:h5`

Expected: community smoke check, type check, and H5 build pass.

### Task 5: Apply Database Changes And Validate Two-User Updates

**Files:**
- Modify: `apps/backend/src/prisma-seed.ts`
- Test: `apps/backend/tests/prisma-store.test.ts`

- [ ] **Step 1: Apply the database schema and reseed development data**

Run: `npm run db:push; npm run db:seed`

Expected: Prisma reports the database is synchronized and seed completes.

- [ ] **Step 2: Run full verification**

Run: `npm run test; npm run test:prisma-store; npm run build`

Run: `npm run type-check; npm run build:h5; npm run test:auth-ui; npm run test:merchant-publish-ui; npm run test:home-session-entry-ui; npm run test:script-library-ui; npm run test:car-group-ui; npm run test:community-ui`

Expected: no failures.

- [ ] **Step 3: Run two-user live check**

Use `user-aurora` to create a `local` post and `user-caden` to like and comment. Verify the second user’s feed and post-detail Centrifugo subscriptions receive `community.updated`; verify the spoiler post hides body and images until manually revealed.

- [ ] **Step 4: Commit implementation**

```powershell
git add apps/backend apps/frontend docs/superpowers/plans/2026-07-31-community-mvp.md
git commit -m "feat: add community MVP"
```
