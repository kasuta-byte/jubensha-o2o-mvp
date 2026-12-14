import assert from "node:assert/strict";
import test from "node:test";
import { createSeedState } from "../src/seed.js";
import { InMemoryStateStore } from "../src/store.js";
import { getScriptRankings } from "../src/script-rankings.js";
import type { Order, Review, Script } from "../src/types.js";

function registration(id: string, overrides: Partial<Order> = {}): Order {
  return {
    id, status: "paid", sessionId: "session-mirror", userId: "user-aurora",
    roleId: "role-lan", roleName: "岚", createdAt: "2026-07-10T10:00:00Z", ...overrides
  };
}

function review(rating: number, userId = "user-aurora"): Review {
  return { id: `review-${userId}`, userId, rating, nickname: "玩家", excerpt: "不应公开的剧透" };
}

test("popularity counts paid and completed registrations only for valid sessions and cars, with no state changes", () => {
  const state = createSeedState();
  state.sessions.push(
    { ...state.sessions[0], id: "cancelled", status: "cancelled" },
    { ...state.sessions[0], id: "draft", status: "draft" },
    { ...state.sessions[0], id: "finished", status: "finished" }
  );
  const car = state.carGroups[0];
  state.carGroups.push({ ...car, id: "cancelled-car", status: "cancelled" });
  state.orders = [
    registration("one", { carGroupId: car.id }),
    registration("two", { status: "completed", sessionId: "finished" }),
    registration("three", { sessionId: "session-ash" }),
    registration("missing-car", { carGroupId: "missing" }),
    registration("cancelled-car", { carGroupId: "cancelled-car" }),
    registration("mismatched-car", { carGroupId: state.carGroups[1].id }),
    ...["cancelled", "draft", "missing"].map(sessionId => registration(sessionId, { sessionId })),
    ...(["pending_payment", "cancelled", "refunded", "refund_pending"] as const).map(status => registration(status, { status }))
  ];
  const before = structuredClone(state);
  const result = getScriptRankings(state, { board: "popular" });
  assert.deepEqual(result.items.map(item => [item.rank, item.id, item.paidCount, item.rating]), [
    [1, "script-mirror", 2, 9], [2, "script-ash", 1, 10]
  ]);
  assert.doesNotMatch(JSON.stringify(result), /userId|reviews|excerpt|yearRank|seasonRank|roles|orderId/);
  assert.deepEqual(state, before);
  state.orders[0].status = "refund_pending";
  assert.equal(getScriptRankings(state, { board: "popular" }).items[0].id, "script-ash");
});

test("exhibition popularity needs a real exhibition label or release format plus an eligible registration", () => {
  const state = createSeedState();
  const [first, second] = state.scripts;
  first.intro = "展会首发，展会爆款";
  first.metadata = { releaseFormat: "城限", tags: ["非展会"] };
  second.metadata = { releaseFormat: "展会首发" };
  state.orders = [registration("one")];
  const exhibitionIds = () => getScriptRankings(state, { board: "exhibition" }).items.map(item => item.id);
  assert.deepEqual(exhibitionIds(), []);
  state.orders.push(registration("two", { sessionId: "session-ash" }));
  assert.deepEqual(exhibitionIds(), [second.id]);
  first.metadata.tags = ["展会"];
  state.orders.push(registration("three", { userId: "user-caden" }));
  assert.deepEqual(exhibitionIds(), [first.id, second.id]);
});

test("exact popularity ties use titles consistently and do not treat 非硬核 as a hardcore category", () => {
  const state = createSeedState();
  const [first, second] = state.scripts;
  Object.assign(first, { title: "B", subType: "非硬核", reviews: [] });
  Object.assign(second, { title: "A", subType: "硬核推理", reviews: [] });
  state.orders = [registration("one"), registration("two", { sessionId: "session-ash" })];
  for (const scripts of [state.scripts, [...state.scripts].reverse()]) {
    const board = getScriptRankings({ ...state, scripts }, { board: "popular" });
    assert.deepEqual(board.items.map(item => item.id), [second.id, first.id]);
  }
  const filtered = getScriptRankings(state, { board: "popular", type: "硬核" });
  assert.deepEqual(filtered.items.map(item => item.id), [second.id]);
});

test("hardcore threshold is applied before rounding", () => {
  const state = createSeedState();
  const script = state.scripts[0];
  script.type = "硬核";
  script.reviews = Array.from({ length: 41 }, (_, index) => review(index ? 4 : 3, "user-" + index));
  assert.ok(!getScriptRankings(state, { board: "hardcore" }).items.some(item => item.id === script.id));
});

test("hardcore uses explicit script metadata and one valid vote per player on a 10-point scale", () => {
  const state = createSeedState();
  const base = state.scripts[0];
  const make = (id: string, overrides: Partial<Script>): Script => ({
    ...base, id, title: id, rating: 10, reviews: [review(4)], ...overrides
  });
  state.scripts = [
    make("tag", { metadata: { tags: ["硬核"] }, reviews: [review(4), review(5, "user-caden")] }),
    make("type", { type: "硬核", reviews: [review(4.5)] }),
    make("difficulty", { metadata: { difficulty: ["硬核"] }, reviews: [review(5), review(5), review(0, "user-caden"), review(6, "user-nova")] }),
    make("subtype", { subType: "现代 硬核推理 · 6人" }),
    make("low", { type: "硬核", reviews: [review(3)] }),
    make("empty", { type: "硬核", reviews: [] }),
    make("words", { type: "推理", intro: "硬核推理", metadata: { tags: ["非硬核"], difficulty: ["困难"] } })
  ];
  const result = getScriptRankings(state, { board: "hardcore" });
  assert.deepEqual(result.items.map(item => [item.id, item.rating, item.reviewCount]), [
    ["difficulty", 10, 1], ["tag", 9, 2], ["type", 9, 1], ["subtype", 8, 1]
  ]);
});

test("ranking restores legacy metadata, filters and pages without renumbering global places", () => {
  const state = structuredClone(createSeedState());
  const legacy = state.scripts.find(script => script.id === "script-qian-dao-8")!;
  legacy.metadata = undefined;
  legacy.subType = "";
  legacy.reviews = [review(4)];
  state.scripts[0].metadata = { tags: ["硬核", "现代"] };
  const first = getScriptRankings(state, { board: "hardcore", type: "现代", pageSize: 1 });
  assert.deepEqual([first.items[0]?.rank, first.total, first.hasMore], [1, 2, true]);
  const second = getScriptRankings(state, { board: "hardcore", type: "现代", pageSize: 1, page: 2 });
  assert.deepEqual([second.items[0]?.id, second.items[0]?.rank, second.hasMore], [legacy.id, 2, false]);
  const filtered = getScriptRankings(state, { board: "hardcore", keyword: " 王鑫 ", type: "推理" });
  assert.deepEqual([filtered.items[0]?.metadata?.author, filtered.items[0]?.rank, filtered.total], ["峤然、王鑫", 2, 1]);
});

test("rankings require login just like the catalogue", async () => {
  const { buildApp } = await import("../src/app.js");
  const app = await buildApp(new InMemoryStateStore());
  try {
    assert.equal((await app.inject({ url: "/api/scripts/rankings?board=popular" })).statusCode, 401);
  } finally {
    await app.close();
  }
});

test("a catalogue with no reviews or registrations returns real empty boards and rejects invalid queries", async () => {
  const { buildApp } = await import("../src/app.js");
  const app = await buildApp(new InMemoryStateStore(createSeedState({ includeAiExamples: false })), { demoAuth: true });
  try {
    for (const board of ["popular", "exhibition", "hardcore"]) {
      const result = await app.inject({ url: `/api/scripts/rankings?board=${board}` });
      assert.equal(result.statusCode, 200, result.body);
      const { updatedAt, ...body } = result.json();
      assert.ok(Number.isFinite(Date.parse(updatedAt)));
      assert.deepEqual(body, { board, items: [], total: 0, page: 1, pageSize: 8, hasMore: false });
    }
    for (const query of ["", "board=yearRank", "board=popular&page=0", "board=popular&pageSize=25"]) {
      assert.equal((await app.inject({ url: `/api/scripts/rankings?${query}` })).statusCode, 400, query);
    }
  } finally {
    await app.close();
  }
});

test("the next request reflects new and edited player ratings without exposing reviews", async () => {
  const { buildApp } = await import("../src/app.js");
  const app = await buildApp(new InMemoryStateStore(createSeedState({ includeAiExamples: false })), { demoAuth: true });
  try {
    const scriptId = "script-qian-dao-8";
    for (const rating of [5, 4, 3]) {
      const saved = await app.inject({
        method: "POST", url: `/api/scripts/${scriptId}/reviews`,
        payload: { userId: "user-aurora", rating, excerpt: "不应公开的剧透", spoilerLevel: "spoiler" }
      });
      assert.equal(saved.statusCode, 200, saved.body);
      const result = await app.inject({ url: "/api/scripts/rankings?board=hardcore&pageSize=1" });
      assert.equal(result.statusCode, 200, result.body);
      assert.equal(result.headers["cache-control"], "no-store");
      assert.doesNotMatch(result.body, /user-aurora|不应公开的剧透/);
      assert.equal(result.json().total, rating >= 4 ? 1 : 0);
      if (rating >= 4) {
        const first = result.json().items[0];
        assert.deepEqual([first.id, first.rating, first.reviewCount], [scriptId, rating * 2, 1]);
      }
    }
  } finally {
    await app.close();
  }
});
