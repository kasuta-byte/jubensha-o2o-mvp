# Community Discovery Home Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task with verification checkpoints.

**Goal:** Rebuild the player home screen as a community-first discovery feed inspired by the approved A layout while preserving direct access to grab sessions, carpool sessions, scripts, friends, messages, and the existing merchant dashboard.

**Architecture:** Keep the existing `pages/home/index.vue` as the route and data boundary. Add a player-only discovery shell around the existing `HomeFeed` data, derive the visible community cards locally from `home.communityHighlights`, and route all actions through existing search, community, script, detail, and merchant pages. Keep merchant rendering on its current branch so the redesign cannot change merchant workflows.

**Tech Stack:** uni-app, Vue 3 `<script setup>`, TypeScript, Pinia, scoped page CSS, existing H5 UI smoke scripts.

---

## File Map

- Modify: `apps/frontend/src/pages/home/index.vue`
  - Replace the player-only hero/session-first block with the approved community discovery shell.
  - Keep the existing merchant dashboard branch unchanged in behavior.
  - Add local feed-tab state, community-card derivation, search routing, quick-entry routing, and publish-button routing.
  - Add page-scoped responsive styles for the dark top bar, quick-entry rail, tabs, two-column feed, cards, loading/error/empty states, and floating action button.
- Modify: `apps/frontend/scripts/check-home-session-entry-ui.cjs`
  - Add source-level smoke assertions for the approved A layout and its direct actions.
- Create: `docs/superpowers/plans/2026-09-23-community-discovery-home.md`
  - This implementation plan.

No backend, Prisma, database, route registration, tabBar, or merchant workflow changes are needed.

## Task 1: Lock the Approved Player Home Contract

**Files:**
- Modify: `apps/frontend/scripts/check-home-session-entry-ui.cjs`
- Test: `apps/frontend/scripts/check-home-session-entry-ui.cjs`

- [ ] **Step 1: Add failing assertions for the discovery shell.**

Append these assertions before the existing merchant assertions:

```js
assert(homePage.includes("player-discovery-page"), "player home should use the community discovery shell");
assert(homePage.includes("discovery-topbar"), "player home should expose the dark discovery top bar");
assert(homePage.includes("discovery-search"), "player home should expose the primary search field");
assert(homePage.includes("quick-entry-rail"), "player home should expose quick entry actions");
assert(homePage.includes("feed-tabs"), "player home should expose following recommended and local tabs");
assert(homePage.includes("community-feed-grid"), "player home should render a two-column community feed");
assert(homePage.includes("visibleCommunityPosts"), "player home should derive visible community posts locally");
assert(homePage.includes("floating-publish"), "player home should expose a floating publish action");
assert(homePage.includes("feedTab"), "player home should keep the selected feed tab in local state");
assert(homePage.includes("goCommunitySearch"), "player home search should route to the existing search flow");
assert(homePage.includes("goCommunityCreate"), "player home publish action should route to community creation");
assert(homePage.includes("goSearch('grab')"), "grab quick entry should route to existing grab search");
assert(homePage.includes("goSearch('carpool')"), "carpool quick entry should route to existing carpool search");
```

- [ ] **Step 2: Run the focused smoke test and confirm it fails because the new shell is absent.**

Run from `apps/frontend`:

```powershell
node scripts/check-home-session-entry-ui.cjs
```

Expected: FAIL on `player home should use the community discovery shell` before the page implementation exists.

## Task 2: Implement the Player Discovery Structure and State

**Files:**
- Modify: `apps/frontend/src/pages/home/index.vue`

- [ ] **Step 1: Keep the existing loading, error, merchant, and player branches, replacing only the player branch.**

The top-level branch must remain structurally equivalent to:

```vue
<view v-if="!isMerchant && loading && !home" class="panel home-state">...</view>
<view v-else-if="!isMerchant && loadError && !home" class="panel home-state">...</view>
<view v-else-if="isMerchant" class="merchant-dashboard">...</view>
<view v-else class="player-discovery-page">...</view>
```

The merchant branch continues to call `api.getMerchantWorkbench(store.currentUserId)` and must not be routed through player feed state.

- [ ] **Step 2: Add the approved top bar and quick-entry rail markup.**

Use this structure in the player branch:

```vue
<view class="discovery-topbar">
  <view class="discovery-topbar__status">{{ home?.hero.city || "广州" }} · 剧局</view>
  <view class="discovery-topbar__row">
    <view class="discovery-brand">剧局</view>
    <view class="discovery-search" @click="goCommunitySearch">
      <text class="discovery-search__icon">⌕</text>
      <input v-model="homeKeyword" placeholder="搜索剧本、场次、玩家" @click.stop @confirm="goCommunitySearch" />
      <text class="discovery-search__action">搜索</text>
    </view>
  </view>
</view>

<scroll-view scroll-x class="quick-entry-rail" :show-scrollbar="false">
  <view class="quick-entry" @click="goSearch('grab')"><view class="quick-entry__icon quick-entry__icon--grab">抢</view><text>抢车</text></view>
  <view class="quick-entry" @click="goSearch('carpool')"><view class="quick-entry__icon quick-entry__icon--carpool">拼</view><text>拼车</text></view>
  <view class="quick-entry" @click="goScriptLibrary"><view class="quick-entry__icon quick-entry__icon--script">本</view><text>剧本库</text></view>
  <view class="quick-entry" @click="goCommunity"><view class="quick-entry__icon quick-entry__icon--match">约</view><text>找同频</text></view>
  <view class="quick-entry" @click="goSearch('store')"><view class="quick-entry__icon quick-entry__icon--store">店</view><text>门店</text></view>
</scroll-view>
```

The search field is a navigation affordance, not a second search implementation. Its confirm and click actions use `goCommunitySearch()`.

- [ ] **Step 3: Add the feed-tab state and visible-post computed value.**

Add these types and computed state near the existing `homeKeyword` refs:

```ts
type DiscoveryFeedTab = "following" | "recommended" | "local";

const feedTab = ref<DiscoveryFeedTab>("recommended");

const visibleCommunityPosts = computed(() => {
  const posts = home.value?.communityHighlights || [];
  if (feedTab.value === "local") {
    const city = home.value?.hero.city || store.profile?.city;
    return city ? posts.filter((post) => post.city === city) : posts;
  }
  if (feedTab.value === "following") return [];
  return posts;
});
```

Keep `recommendedSessions` and its existing direct-entry behavior available below the feed; the home redesign must not remove access to real session data. Use a compact “今晚可进” strip after the first community content section when `recommendedSessions.length` is non-zero.

- [ ] **Step 4: Add the feed actions.**

Add these functions next to the existing navigation helpers:

```ts
function goCommunitySearch() {
  const keyword = homeKeyword.value.trim();
  uni.navigateTo({ url: `/pages/search/index${keyword ? `?keyword=${encodeURIComponent(keyword)}` : ""}` });
}

function goCommunityCreate() {
  uni.navigateTo({ url: "/pages/community/create" });
}
```

Use the existing `goCommunityPost`, `goDetail`, `goSearch`, `goScriptLibrary`, and `goCommunity` functions for all other actions. Do not add a new API method or a new route.

- [ ] **Step 5: Add the player-only content hierarchy.**

The player branch must render in this order:

1. `discovery-topbar`.
2. `quick-entry-rail`.
3. `feed-tabs` with `关注`, `推荐`, `同城`.
4. `community-feed-grid` using `visibleCommunityPosts`.
5. Compact directly enterable session strip using the existing `recommendedSessions` and `goOrder`.
6. `floating-publish` button.

Each community card must retain the existing post route and show `post.title`, `post.author.nickname`, `post.city`, `post.likesCount`, and `post.spoilerLevel`. If a post has an image, use its first image; otherwise render the compact text-card variant. The card body must use `communityBody(post)` to avoid exposing spoiler content by default.

For the following tab, render a non-error empty state explaining that followed-player content will appear here. For the local tab with no matches, show an empty state with a button routed to `goCommunity()`.

## Task 3: Implement Page-Scoped Visual System and Responsive Layout

**Files:**
- Modify: `apps/frontend/src/pages/home/index.vue`

- [ ] **Step 1: Add player-page background and top-bar styles.**

Add page-scoped tokens and styles so only the player home uses the reference structure:

```css
.player-discovery-page {
  min-height: 100vh;
  margin: -28rpx -24rpx 0;
  padding-bottom: calc(140rpx + env(safe-area-inset-bottom));
  color: #2b233a;
  background: #faf8fc;
}

.discovery-topbar {
  padding: 24rpx 24rpx 18rpx;
  color: #fff8f0;
  background: #2b233a;
}

.discovery-topbar__row {
  display: flex;
  align-items: center;
  gap: 18rpx;
  margin-top: 18rpx;
}

.discovery-brand {
  flex: 0 0 auto;
  font-size: 42rpx;
  font-weight: 900;
}

.discovery-search {
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 0;
  gap: 10rpx;
  height: 68rpx;
  padding: 0 16rpx;
  border-radius: 16rpx;
  color: #b8aeb7;
  background: #514563;
}

.discovery-search input {
  flex: 1;
  min-width: 0;
  height: 54rpx;
  color: #fff8f0;
  font-size: 23rpx;
}
```

- [ ] **Step 2: Add horizontal shortcuts, tabs, and two-column feed styles.**

Use fixed dimensions and overflow rules to prevent mobile layout shifts:

```css
.quick-entry-rail {
  display: flex;
  gap: 22rpx;
  padding: 20rpx 24rpx 16rpx;
  white-space: nowrap;
  background: #faf8fc;
}

.quick-entry {
  flex: 0 0 92rpx;
  color: #655d70;
  font-size: 21rpx;
  text-align: center;
}

.quick-entry__icon {
  display: grid;
  place-items: center;
  width: 72rpx;
  height: 72rpx;
  margin: 0 auto 8rpx;
  border-radius: 18rpx;
  color: #fff;
  font-size: 30rpx;
  font-weight: 800;
}

.quick-entry__icon--grab { background: #f58f75; }
.quick-entry__icon--carpool { background: #65c9b5; }
.quick-entry__icon--script { background: #8b6cff; }
.quick-entry__icon--match { background: #e6b65e; }
.quick-entry__icon--store { background: #6b7dd9; }

.feed-tabs {
  display: flex;
  gap: 30rpx;
  padding: 18rpx 24rpx 13rpx;
  background: #fff;
  border-bottom: 1px solid #eeeaf1;
}

.feed-tab {
  position: relative;
  padding: 0 2rpx 10rpx;
  color: #8e879a;
  font-size: 28rpx;
}

.feed-tab--active {
  color: #2b233a;
  font-weight: 800;
}

.feed-tab--active::after {
  content: "";
  position: absolute;
  right: 20%;
  bottom: 0;
  left: 20%;
  height: 6rpx;
  border-radius: 999rpx;
  background: #8b6cff;
}

.community-feed-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12rpx;
  padding: 16rpx 16rpx 0;
}

.community-feed-card {
  overflow: hidden;
  border: 1px solid #eeeaf1;
  border-radius: 16rpx;
  background: #fff;
  box-shadow: 0 8rpx 22rpx rgba(50, 36, 66, .06);
}

.community-feed-card__image {
  display: block;
  width: 100%;
  height: 250rpx;
  background: #e8e1f1;
}

.community-feed-card__body { padding: 14rpx; }
.community-feed-card__title { color: #2b233a; font-size: 25rpx; font-weight: 800; line-height: 1.4; }
.community-feed-card__meta { display: flex; justify-content: space-between; gap: 8rpx; margin-top: 10rpx; color: #8e879a; font-size: 19rpx; }
.community-feed-card__tag { margin-top: 9rpx; color: #8b6cff; font-size: 19rpx; }
```

- [ ] **Step 3: Add floating publish and responsive safeguards.**

The floating button must sit above the native tabBar without covering cards:

```css
.floating-publish {
  position: fixed;
  right: 28rpx;
  bottom: calc(112rpx + env(safe-area-inset-bottom));
  z-index: 5;
  width: 98rpx;
  height: 98rpx;
  border: 0;
  border-radius: 50%;
  color: #fff;
  background: #8b6cff;
  box-shadow: 0 14rpx 30rpx rgba(139, 108, 255, .28);
  font-size: 34rpx;
  font-weight: 800;
}

@media (min-width: 700px) {
  .player-discovery-page { max-width: 980px; margin-right: auto; margin-left: auto; }
  .community-feed-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); padding-right: 24rpx; padding-left: 24rpx; }
}
```

The page must use `overflow: hidden` only on card media and text, not on the entire feed, so `scroll-view` can continue to scroll vertically.

## Task 4: Verify Behavior, Build, and Visual Layout

**Files:**
- Verify: `apps/frontend/src/pages/home/index.vue`
- Verify: `apps/frontend/scripts/check-home-session-entry-ui.cjs`

- [ ] **Step 1: Run the focused UI smoke test.**

```powershell
cd 'C:\Users\Developer\Documents\jubensha project\apps\frontend'
node scripts/check-home-session-entry-ui.cjs
```

Expected: `home session entry ui smoke check passed`.

- [ ] **Step 2: Run frontend type checking and all existing frontend UI checks.**

```powershell
npm run type-check
npm run test:home-session-entry-ui
npm run test:community-ui
npm run test:script-library-ui
npm run test:messages-ui
npm run test:emotional-ui
```

Expected: every command exits with code 0.

- [ ] **Step 3: Build the H5 bundle.**

```powershell
npm run build:h5
```

Expected: uni build completes successfully and writes the H5 output directory.

- [ ] **Step 4: Verify the visible page at mobile and desktop widths.**

Open the running frontend at `http://localhost:5173/#/` and verify:

- 375px width: top bar, quick-entry rail, tabs, two-column cards, floating button, and native tabBar do not overlap.
- Desktop H5: page remains centered, cards stay readable, and the dark top bar does not become a full marketing hero.
- Click `抢车`, `拼车`, `剧本库`, `找同频`, the search field, a post card, and the floating publish button; each must use the existing route.
- Log in as `merchant` and confirm the merchant dashboard is unchanged.

- [ ] **Step 5: Run final diff checks and commit the implementation.**

```powershell
cd 'C:\Users\Developer\Documents\jubensha project'
git diff --check
git status --short
git add -- apps/frontend/src/pages/home/index.vue apps/frontend/scripts/check-home-session-entry-ui.cjs
git commit -m "feat: redesign player home as community discovery feed"
```

Only the player home and its focused UI smoke assertions should be included in this commit.
