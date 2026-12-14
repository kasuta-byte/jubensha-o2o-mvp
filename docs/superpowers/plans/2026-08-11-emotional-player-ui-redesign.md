# Emotional Player UI Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rework the uni-app player-facing surfaces into the approved B / Midnight Letter visual direction while preserving the existing authentication, merchant publishing, role selection, car-group leader, carpool, community, and PostgreSQL/Prisma behavior.

**Architecture:** Keep the current Vue 3 + uni-app + Pinia page structure. Add a small pure UI helper module for mood labels and session state copy, centralize the new visual tokens in the existing global styles, then update the home, community, messages, detail, and supporting pages without changing API contracts. Existing API calls and business guards remain the source of truth; the redesign only changes presentation, derived display state, and navigation context.

**Tech Stack:** Vue 3 `<script setup>`, uni-app H5/Android-compatible CSS, TypeScript, Pinia, existing Node source-level UI smoke checks, Vite/uni build.

---

## File Map

- Create: `apps/frontend/src/lib/player-ui.ts` for pure mood/status presentation helpers.
- Create: `apps/frontend/scripts/check-emotional-ui.cjs` for the redesign acceptance checks.
- Modify: `apps/frontend/src/App.vue`, `apps/frontend/src/uni.scss`, and `apps/frontend/src/pages.json` for shared tokens, page background, safe-area spacing, and dark tab/navigation chrome.
- Modify: `apps/frontend/src/pages/home/index.vue` for the emotional entry hero, mood filters, direct grab/carpool list, and community preview.
- Modify: `apps/frontend/src/pages/community/index.vue`, `apps/frontend/src/pages/community/detail.vue`, `apps/frontend/src/pages/community/create.vue`, and `apps/frontend/src/pages/community/favorites.vue` for the midnight community hierarchy and intent topics.
- Modify: `apps/frontend/src/pages/messages/index.vue` and `apps/frontend/src/pages/chat/index.vue` for action-first message grouping, status cards, and session context.
- Modify: `apps/frontend/src/pages/detail/index.vue`, `apps/frontend/src/pages/order/index.vue`, and `apps/frontend/src/pages/car-group/index.vue` for role-first session decision making and visible car-group rules.
- Modify: `apps/frontend/src/pages/profile/index.vue`, `apps/frontend/src/pages/login/index.vue`, `apps/frontend/src/pages/search/index.vue`, `apps/frontend/src/pages/merchant/session-create.vue`, and `apps/frontend/src/pages/merchant/script-create.vue` so supporting and merchant flows use the same token system without changing their behavior.
- Modify: `apps/frontend/package.json` to register the new smoke check.
- Test: `apps/frontend/scripts/check-emotional-ui.cjs`, then the existing frontend smoke scripts, `type-check`, and H5 build.

## Task 1: Add Presentation Helpers and a Failing Acceptance Check

**Files:**
- Create: `apps/frontend/src/lib/player-ui.ts`
- Create: `apps/frontend/scripts/check-emotional-ui.cjs`
- Modify: `apps/frontend/package.json`

- [ ] **Step 1: Add the failing source-level check before implementation**

Create a check that requires the new helper, theme tokens, mood filter, direct session board, community intent topics, message grouping, and role rule summary. Keep existing business-hook checks untouched.

```js
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const app = read("src/App.vue");
const home = read("src/pages/home/index.vue");
const community = read("src/pages/community/index.vue");
const messages = read("src/pages/messages/index.vue");
const detail = read("src/pages/detail/index.vue");
const helper = read("src/lib/player-ui.ts");

assert(app.includes("--midnight-bg"), "midnight theme tokens missing");
assert(home.includes("mood-filter"), "home mood filter missing");
assert(home.includes("player-session-board"), "home direct session board missing");
assert(home.includes("getSessionMoodTags"), "home should use shared mood helper");
assert(community.includes("community-intent-topics"), "community intent topics missing");
assert(messages.includes("message-action-groups"), "message action groups missing");
assert(detail.includes("session-rule-summary"), "session rule summary missing");
assert(helper.includes("getSessionMoodTags"), "shared mood helper missing");
assert(helper.includes("getSessionStateCopy"), "shared state helper missing");

console.log("emotional player UI smoke check passed");
```

- [ ] **Step 2: Register and run the failing check**

Add `"test:emotional-ui": "node scripts/check-emotional-ui.cjs"` to `apps/frontend/package.json`, then run:

```powershell
cd C:\Users\Developer\Documents\jubensha project\apps\frontend
npm run test:emotional-ui
```

Expected result before implementation: FAIL because the new tokens and hooks do not exist.

- [ ] **Step 3: Implement the pure display helper**

Create `apps/frontend/src/lib/player-ui.ts` with no API calls or reactive state:

```ts
import type { SessionCard } from "../types";

export const EMOTION_FILTERS = ["全部", "遗憾", "救赎", "暗恋", "高共鸣", "慢热友好", "新手可"] as const;

export function getSessionMoodTags(session: Pick<SessionCard, "title" | "scriptType" | "popularity">): string[] {
  const text = `${session.title} ${session.scriptType}`;
  const moods = ["遗憾", "救赎", "暗恋", "高共鸣", "慢热友好", "新手可"];
  const index = (session.title.length + session.scriptType.length + session.popularity) % moods.length;
  const generatedMood = moods[index];
  if (/情感|爱情|情感本/.test(text)) return Array.from(new Set(["高共鸣", "慢热友好", generatedMood]));
  return Array.from(new Set([generatedMood, session.popularity >= 80 ? "高共鸣" : "新手可"]));
}

export function getSessionStateCopy(session: Pick<SessionCard, "type" | "isVipOnlyNow" | "currentUserCanGrab" | "remainingSeats" | "availableRoleCount">): string {
  if (session.type === "grab" && session.isVipOnlyNow && !session.currentUserCanGrab) return "VIP 首轮开放";
  if (session.type === "grab") return `${session.availableRoleCount ?? session.remainingSeats} 个角色可选`;
  return `${session.remainingSeats} 个拼车位置`;
}

export function matchesEmotion(session: Pick<SessionCard, "title" | "scriptType" | "popularity">, emotion: string): boolean {
  return emotion === "全部" || getSessionMoodTags(session).includes(emotion);
}
```

- [ ] **Step 4: Run the helper check again**

Run `npm run test:emotional-ui`. Expected result: FAIL only on the page hooks, proving the helper and test are wired before page edits.

## Task 2: Establish the Midnight Letter Shell

**Files:**
- Modify: `apps/frontend/src/App.vue`
- Modify: `apps/frontend/src/uni.scss`
- Modify: `apps/frontend/src/pages.json`

- [ ] **Step 1: Replace the existing warm global tokens with the approved midnight tokens**

Keep the existing shared class names (`panel`, `primary-btn`, `ghost-btn`, `pill`, `empty-state`) so pages can be migrated incrementally. Set page background to `#17151C`, panel background to `#24202A`, coral action to `#EC765C`, rose emphasis to `#EFB79F`, violet info to `#BCA5D9`, and line color to `#403747`. Remove the current radial/linear background gradients and the gradient fill from `.primary-btn`.

- [ ] **Step 2: Add mobile-safe layout primitives**

In `uni.scss`, add `.page-shell` bottom padding using `env(safe-area-inset-bottom)`, `.page-content` max-width and horizontal padding, `.section-title` typography, `.surface-divider`, and a 44px minimum touch target for interactive controls. Use `rpx` for uni-app layout and avoid negative letter spacing.

- [ ] **Step 3: Restyle the tab bar and navigation chrome**

Update `pages.json` tab bar colors to the midnight background/panel and coral/rose selected color. Keep the four existing routes and ordering. Update global navigation background and title color without changing route names.

- [ ] **Step 4: Run the shell build check**

Run:

```powershell
npm run type-check
npm run build:h5
```

Expected result: both commands pass before page-specific changes.

## Task 3: Rebuild the Home Player Entry Surface

**Files:**
- Modify: `apps/frontend/src/pages/home/index.vue`

- [ ] **Step 1: Preserve the existing feed loading and refresh contract**

Keep the existing `loadHome`, `refreshHome`, `visibleGrabSessions`, `visibleCarpoolSessions`, `communityHighlights`, `communityTopics`, and navigation methods. Do not replace the API response with local demo data. Import `EMOTION_FILTERS`, `getSessionMoodTags`, `getSessionStateCopy`, and `matchesEmotion` from `../../lib/player-ui`.

- [ ] **Step 2: Add reactive mood filtering**

Add `const selectedEmotion = ref<(typeof EMOTION_FILTERS)[number]>("全部")`, and derive the two visible session lists by applying `matchesEmotion` after the existing business eligibility filters. Reset the emotion to `全部` in `refreshHome` only when the page is first initialized, not on pull-to-refresh.

- [ ] **Step 3: Replace the hero order with emotional discovery**

Render a `midnight-hero` containing city/time context, the headline “今晚，写进谁的故事？”, the supporting copy, and a horizontal `mood-filter` list. Each filter is a button-like view with an explicit active state; keep search and existing shortcuts available below the first session board rather than above it.

- [ ] **Step 4: Add the direct player session board**

Render a `player-session-board` before script/store/DM modules. Use one reusable `player-session-card` shape for both grab and carpool entries. The card must show: session type, VIP/first-round state, title, start time, store/location, distance, current player count or remaining seats, mood tags, deadline copy, and one direct CTA. Use `getSessionStateCopy` instead of duplicating state text in the template.

- [ ] **Step 5: Keep community as the post-discovery continuation**

Render up to two `communityHighlights` after session cards with spoiler-safe preview, script/session context, and a direct `goCommunityPost` action. Keep the existing script library and merchant “add script” entry after the community rail so business functions remain discoverable without taking over the player first viewport.

- [ ] **Step 6: Add focused home styles**

Replace warm hero/card styles with the midnight tokens, use 12px or smaller card radii, keep a fixed bottom navigation clearance, and ensure the session CTA and mood chips do not wrap into overlapping text at 375px.

- [ ] **Step 7: Run home and emotional checks**

Run `npm run test:home-session-entry-ui`, `npm run test:emotional-ui`, and `npm run type-check`. Expected result: PASS.

## Task 4: Reframe Community Around Afterglow and Same-Frequency Players

**Files:**
- Modify: `apps/frontend/src/pages/community/index.vue`
- Modify: `apps/frontend/src/pages/community/detail.vue`
- Modify: `apps/frontend/src/pages/community/create.vue`
- Modify: `apps/frontend/src/pages/community/favorites.vue`

- [ ] **Step 1: Add the four intent topics without changing the API channel contract**

Add `const communityIntentTopics = ["余韵", "找同频", "约车", "真实评价"]` and an `activeIntentTopic` ref. Keep existing local/script channel switching and keyword search. Selecting an intent topic should pass its text through the existing keyword/filter navigation rather than inventing a new backend endpoint.

- [ ] **Step 2: Restyle the feed hierarchy**

Use a dark title block, channel switch, intent topic rail, search field, and post feed. Keep pagination, pull-to-refresh, retry, spoiler masking, like/favorite, realtime refresh, and linked session behavior unchanged. Add visible script/session context and mood topic chips to each post card.

- [ ] **Step 3: Restyle detail and publishing states**

Keep the current comment, like, favorite, report, topic navigation, draft recovery, image removal, and publish guards. Make the post title, author identity, spoiler state, and linked session card the primary hierarchy. The create page must visibly retain script/session association, topic selection, spoiler control, draft recovery notice, and one coral publish action.

- [ ] **Step 4: Run community checks**

Run `npm run test:community-ui` and `npm run type-check`. Expected result: PASS.

## Task 5: Make Messages and Chat Action-First

**Files:**
- Modify: `apps/frontend/src/pages/messages/index.vue`
- Modify: `apps/frontend/src/pages/chat/index.vue`

- [ ] **Step 1: Derive three message groups from existing data**

Keep invitation, chat, and community activity API data. Add a computed `messageActionGroups` structure with `needsAction`, `sessionProgress`, and `communityActivity`, and render it in a `message-action-groups` container; do not add a new persistence model. Place pending invitations and role/car-group confirmations first, then session progress, then community responses.

- [ ] **Step 2: Render state cards with explicit next actions**

Each card must show what happened, which script/session it belongs to, the time/deadline, and the next button. Preserve single-flight invitation guards, retry/loading/error states, unread chat counts, clear unread actions, community read persistence, and coalesced realtime refresh.

- [ ] **Step 3: Add session context to chat**

Keep `markChatRead`, message sending guards, current-user alignment, sender identity, timestamp, and retry behavior. Add a compact header status with script/session title, car-group or role context, and a direct `goSession` action. Keep the composer and messages usable on a 375px viewport.

- [ ] **Step 4: Run message checks**

Run `npm run test:messages-ui` and `npm run type-check`. Expected result: PASS.

## Task 6: Make Role Selection and Rules Visible Before Commitment

**Files:**
- Modify: `apps/frontend/src/pages/detail/index.vue`
- Modify: `apps/frontend/src/pages/order/index.vue`
- Modify: `apps/frontend/src/pages/car-group/index.vue`

- [ ] **Step 1: Add role-first detail hierarchy**

Keep existing script detail, rating submission, nearby sessions, and navigation. Reorder the view so script identity, emotional tags, DM/store trust signals, selectable roles, and linked session entry appear before long description content. Preserve `submitScriptReview` and existing rating validation.

- [ ] **Step 2: Add a visible session rule summary**

Render a `session-rule-summary` in the session/order path using current fields: VIP first-round status, public opening, grab deadline, carpool deadline, leader invitation rule, role deadline, and merchant/DM cancellation when the group is not full. Do not change order creation or role-lock API calls.

- [ ] **Step 3: Restyle order and car-group progression**

Use a timeline/status-card layout for selected role, selected car group, payment/order state, invitation status, and carpool transition. Preserve `createCarGroupOrder`, `createInvitation`, `revokeInvitation`, lock expiration, and invite authorization behavior.

- [ ] **Step 4: Run role and car-group checks**

Run `npm run test:script-library-ui`, `npm run test:car-group-ui`, and `npm run type-check`. Expected result: PASS.

## Task 7: Apply the Theme to Supporting and Merchant Surfaces

**Files:**
- Modify: `apps/frontend/src/pages/profile/index.vue`
- Modify: `apps/frontend/src/pages/login/index.vue`
- Modify: `apps/frontend/src/pages/search/index.vue`
- Modify: `apps/frontend/src/pages/merchant/session-create.vue`
- Modify: `apps/frontend/src/pages/merchant/script-create.vue`

- [ ] **Step 1: Restyle profile and login without changing auth behavior**

Keep `goLogin`, `logout`, `store.isLoggedIn`, role switching, merchant/DM entry visibility, and account state. Use the midnight panel hierarchy and make the current role, account state, and upcoming orders easy to scan.

- [ ] **Step 2: Restyle search empty/loading/error states**

Keep `requestVersion`, valid search type handling, retry, disabled duplicate submission, and result routing. Add emotional search type hints and a no-match copy that points to mood filters or session discovery.

- [ ] **Step 3: Restyle merchant publishing screens**

Keep script/session creation payloads and validation. Group form fields into identity, timing/price, VIP first round, car capacity, role templates, and whitelist sections. Make preview status cards use the same tokens while retaining every existing input hook required by `test:merchant-publish-ui` and `test:script-library-ui`.

- [ ] **Step 4: Run supporting checks**

Run `npm run test:auth-ui`, `npm run test:merchant-publish-ui`, `npm run test:search-ui`, and `npm run type-check`. Expected result: PASS.

## Task 8: Verify the Full Redesign in H5 and Mobile Viewports

**Files:**
- Modify: `apps/frontend/scripts/check-emotional-ui.cjs` only if a verified hook needs to be corrected.
- Modify: `docs/autonomous-iteration-log.md` with the completed redesign decisions and verification evidence.

- [ ] **Step 1: Run the complete frontend verification set**

From `apps/frontend`, run:

```powershell
npm run type-check
npm run build:h5
npm run test:auth-ui
npm run test:merchant-publish-ui
npm run test:home-session-entry-ui
npm run test:script-library-ui
npm run test:car-group-ui
npm run test:community-ui
npm run test:messages-ui
npm run test:search-ui
npm run test:emotional-ui
```

Expected result: all commands exit with code 0.

- [ ] **Step 2: Run the local H5 app and inspect the primary routes**

Start the existing H5 dev command on an unused port if `5173` is occupied. Inspect `/`, `#/pages/community/index`, `#/pages/messages/index`, and a script/session detail route. Verify the live data still renders and no API calls are replaced with mock data.

- [ ] **Step 3: Capture responsive evidence**

Use the in-app browser at a desktop viewport and a 375px mobile viewport. Capture screenshots for home, community, messages, and detail. Check that text does not overlap, horizontal scroll is absent, fixed navigation does not cover content, and primary actions remain visible. Use `view_image` for the saved screenshots and record any correction in the iteration log before claiming completion.

- [ ] **Step 4: Verify the core business loop manually**

Use the existing seeded accounts and runtime data to verify: a merchant session remains publishable, a player sees directly enterable grab/carpool sessions, role selection still works, a grab order still respects VIP/leader rules, carpool transition remains visible, community post creation remains available, and the message center links back to the session.

- [ ] **Step 5: Commit the implementation as focused changes**

Use separate commits for shared theme/helpers, player surfaces, supporting/merchant surfaces, and verification/docs. Before each commit run `git diff --check` and `git status --short`; do not include `.env`, runtime logs, `node_modules`, or brainstorm server state.

## Self-Review

- **Spec coverage:** The approved spec sections map to Tasks 2-7: color/typography to Task 2, home to Task 3, community to Task 4, messages to Task 5, detail/rules to Task 6, supporting and merchant boundaries to Task 7, responsive/acceptance criteria to Task 8.
- **Placeholder scan:** Every implementation step names its files, behavior, commands, and acceptance evidence; the new helper signatures and test hooks are defined in Task 1.
- **Type consistency:** `getSessionMoodTags`, `getSessionStateCopy`, and `matchesEmotion` are defined once in `player-ui.ts` and imported by home; existing `SessionCard` fields are used without changing the API type contract.
- **Business safety:** No Prisma models, API endpoints, order semantics, leader authorization, or invitation transitions are changed by this plan.
