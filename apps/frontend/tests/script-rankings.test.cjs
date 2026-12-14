const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pageRuntime } = require("./p0-interactions.test.cjs");
const { runtime } = require("./auth-runtime.test.cjs");

test("rankings expose three boards, data rules and an exit to the full catalogue", () => {
  const page = fs.readFileSync(path.join(__dirname, "../src/pages/script-library/index.vue"), "utf8");
  assert.match(page, /全部剧本/);
  assert.match(page, /榜单规则/);
  assert.match(page, /查看全部剧本/);
  const { rankingBoards, formatRankingTime } = runtime().load("script-rankings");
  assert.deepEqual(rankingBoards.map(board => board.label), ["站内热门", "热门展会", "硬核高分"]);
  for (const board of rankingBoards) {
    assert.ok(board.empty);
    assert.match(board.rule, /报名|评分/);
  }
  assert.match(formatRankingTime("2026-12-12T11:43:20.000Z"), /^\d{2}:\d{2}:\d{2}$/);
  assert.equal(formatRankingTime("invalid"), "");
});

test("rankings API retains the current session and encodes board filters", async () => {
  const r = runtime();
  const pending = r.load("api").api.getScriptRankings({ board: "exhibition", keyword: "夜 & 雨", type: "现代", page: 2 });
  const request = r.requests[0];
  const url = new URL(request.url);
  assert.equal(request.method, "GET");
  assert.equal(url.pathname, "/api/scripts/rankings");
  assert.deepEqual(Object.fromEntries(url.searchParams), { board: "exhibition", keyword: "夜 & 雨", type: "现代", page: "2" });
  assert.equal(request.header.Authorization, "Bearer old-token");
  request.success({ statusCode: 200, data: { board: "exhibition", items: [] } });
  assert.equal((await pending).board, "exhibition");
});

function page(api) {
  const hooks = {};
  const lib = runtime({ "@dcloudio/uni-app": {
    onShow: fn => hooks.show = fn, onHide: fn => hooks.hide = fn, onUnload: fn => hooks.unload = fn
  } });
  const result = pageRuntime("script-library/index.vue", [
    "items", "loading", "keyword", "selectedType", "loadError", "hasMore", "activeBoard", "updatedTime",
    "selectBoard", "selectType", "runSearch", "loadMore", "openScript", "clearFilters", "showCatalogue"
  ], api, {
    "../../lib/script-rankings": lib.load("script-rankings"),
    "../../lib/use-page-recovery": lib.load("use-page-recovery")
  });
  return { ...result, hooks };
}

function result(query) {
  return {
    ...query, updatedAt: "2026-12-12T11:43:20.000Z", pageSize: 8, total: 9, hasMore: query.page === 1,
    items: [{ id: `${query.board || "all"}-${query.page}`, rank: query.page === 1 ? 1 : 9 }]
  };
}

test("rankings keep submitted filters across pages, refresh on return and navigate to the actual detail", async () => {
  const queries = [];
  const r = page({ getScriptRankings: async query => { queries.push(query); return result(query); } });
  const s = r.state;
  await r.callbacks.onLoad({ board: "hardcore", keyword: " 王鑫 ", type: "推理" });
  r.hooks.show();
  assert.equal(s.activeBoard.value.label, "硬核高分");
  assert.equal(queries.length, 1);
  assert.match(s.updatedTime.value, /^\d{2}:\d{2}:\d{2}$/);
  s.keyword.value = "尚未提交";
  await s.loadMore();
  assert.deepEqual(queries[1], { board: "hardcore", keyword: "王鑫", type: "推理", page: 2, pageSize: 8 });
  assert.deepEqual(s.items.value.map(item => item.rank), [1, 9]);
  assert.equal(s.hasMore.value, false);
  s.openScript("script/a");
  assert.equal(r.events.at(-1).navigateTo, "/pages/detail/index?type=script&id=script%2Fa");
  r.hooks.hide();
  r.hooks.show();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(queries[2], queries[0]);
  await s.clearFilters();
  assert.deepEqual(queries.at(-1), { board: "hardcore", keyword: "", type: "", page: 1, pageSize: 8 });
  r.hooks.unload();
});

test("rankings ignore old responses when switching boards, allow retry and restore the unfiltered catalogue", async () => {
  let complete;
  let fail = true;
  const catalogue = [];
  const r = page({
    listScripts: async query => { catalogue.push(query); return result(query); },
    getScriptRankings: async query => {
      if (query.board === "popular") return new Promise(resolve => complete = () => resolve(result(query)));
      if (fail) throw new Error("网络中断");
      return result(query);
    }
  });
  const s = r.state;
  await r.callbacks.onLoad({ board: "unknown" });
  assert.equal(catalogue.length, 1);
  const old = s.selectBoard("popular");
  await s.selectBoard("exhibition");
  assert.equal(s.items.value.length, 0);
  assert.equal(s.loadError.value, "网络中断");
  assert.equal(s.hasMore.value, false);
  fail = false;
  await s.runSearch();
  complete();
  await old;
  assert.equal(s.loadError.value, "");
  assert.equal(s.items.value[0].id, "exhibition-1");
  await s.selectType("现代");
  await s.showCatalogue();
  assert.equal(s.activeBoard.value, undefined);
  assert.equal(s.updatedTime.value, "");
  assert.equal(catalogue.at(-1).type, "");
  assert.equal(s.items.value[0].id, "all-1");
});

test("rankings gate catalogue and board requests synchronously when login is missing", async () => {
  let reads = 0;
  const read = async () => { reads += 1; };
  const r = page({ listScripts: read, getScriptRankings: read });
  r.store.ensureLogin = () => false;
  await r.callbacks.onLoad({});
  await r.state.selectBoard("popular");
  assert.equal(reads, 0);
  assert.equal(r.state.loading.value, false);
});

test("rankings refresh if a live reorder moves an already displayed script onto the next page", async () => {
  const queries = [];
  const r = page({
    getScriptRankings: async query => {
      queries.push(query.page);
      const data = result(query);
      data.items[0].id = queries.length <= 2 ? "moved" : "new-leader";
      return data;
    }
  });
  await r.callbacks.onLoad({ board: "popular" });
  await r.state.loadMore();
  assert.deepEqual(queries, [1, 2, 1]);
  assert.deepEqual(r.state.items.value.map(item => item.id), ["new-leader"]);
  assert.equal(r.state.loading.value, false);
  assert.ok(r.events.some(event => /榜单已更新/.test(event.title)));
});
