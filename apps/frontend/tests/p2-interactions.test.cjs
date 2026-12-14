const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const vue = require("vue");

function page(name, fields, api) {
  const store = {
    isLoggedIn: true, currentUserId: "p1", ensureLogin: () => true,
    refreshChats: async () => {}, refreshCommunityActivities: async () => {},
    chats: [], communityActivities: [], profile: { id: "p1", roles: ["merchant"] }
  };
  const hooks = {};
  for (const key of ["onLoad","onShow","onHide","onUnload","onPullDownRefresh"]) hooks[key] = fn => { hooks[key + "Callback"] = fn; };
  const events = [];
  const uni = {
    getStorageSync: () => "", setStorageSync() {}, stopPullDownRefresh() {},
    showToast: e => events.push(e), navigateTo: e => events.push(e), showModal: e => { events.push(e); e.success?.({ confirm: true }); }
  };
  const requireMock = id => {
    if (id === "vue") return vue;
    if (id === "@dcloudio/uni-app") return hooks;
    if (id.endsWith("/app")) return { useAppStore: () => store };
    if (id.endsWith("/api")) return { api };
    if (id.endsWith("/session")) return { sessionSnapshot: () => store.currentUserId, isCurrentSession: value => value === store.currentUserId };
    if (id.endsWith("/use-page-recovery")) return { usePageRecovery() {} };
    if (id.endsWith("/realtime")) return { createRealtimeClient: async () => { throw Error("offline"); } };
    if (id.endsWith("/user-events")) return {
      listenUserEvents(fn) { hooks.userEvent = fn; return () => { delete hooks.userEvent; }; },
      connectUserEvents: async () => {}
    };
    if (id.endsWith("/session-discovery")) return { isSession: item => item.type === "grab", sessionStatusLabel: v => v };
    if (id.endsWith("/merchant-store")) return { resolveMerchantStoreId: (_, shops, requested) => requested || shops[0].id };
    if (id.endsWith("/format")) return { formatTime: x => x };
    if (id.endsWith("/profile-display")) return { displaysProfileBackground: () => true };
    if (id.endsWith("/session-calendar") || id.endsWith(".vue")) return {};
    throw Error("Missing mock " + id);
  };
  const src = fs.readFileSync(path.join(__dirname, "../src/pages", name + ".vue"), "utf8").match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1];
  const js = ts.transpileModule(src + "\nreturn {" + fields + "};", { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const state = new Function("exports", "require", "uni", js)({}, requireMock, uni);
  return { state, store, hooks, events };
}

test("search can watch once despite repeat taps, cancel and deep-link to the selected car", async () => {
  const writes = [];
  const { state, events } = page("search/index", "results,visibleResults,scope,toggleDropWatch,openDrop", {
    setDropWatch: async (...args) => { writes.push(args); return { enabled: args[2] }; }
  });
  state.results.value = [{ type: "grab", id: "s?", canWatchDrops: true, status: "formed" }, { type: "grab", id: "only" }];
  const item = state.results.value[0];
  await Promise.all([state.toggleDropWatch(item), state.toggleDropWatch(item)]);
  assert.deepEqual(writes, [["s?", "p1", true]]);
  assert.equal(item.dropWatching, true);
  state.scope.value = "drops";
  assert.equal(state.visibleResults.value.length, 1);
  await state.toggleDropWatch(item);
  assert.equal(state.visibleResults.value.length, 0);
  item.drop = { carGroupId: "car&2" };
  assert.equal(state.visibleResults.value.length, 1);
  state.openDrop(item);
  assert.equal(events.at(-1).url, "/pages/order/index?sessionId=s%3F&carGroupId=car%262");
});

test("the shared session tag filter uses published labels for both drops and watches", () => {
  const { state } = page("search/index", "results,scope,scriptType,scriptTypes,visibleResults", {});
  state.results.value = [
    { id: "a", type: "grab", scriptTags: ["情感", "救赎"], drop: { carGroupId: "c1" } },
    { id: "b", type: "grab", scriptTags: ["情感", "暗恋"], dropWatching: true },
    { id: "c", type: "grab", scriptType: "推理", title: "救赎", dropWatching: true }
  ];
  state.scope.value = "drops";
  assert.ok(state.scriptTypes.value.includes("救赎"));
  for (const [tag, ids] of [["救赎", ["a"]], ["情感", ["a", "b"]], ["推理", ["c"]], ["", ["a", "b", "c"]]]) {
    state.scriptType.value = tag;
    assert.deepEqual(state.visibleResults.value.map(item => item.id), ids);
  }
});

test("merchant drop page scopes by store and refuses short lists and double submits", async () => {
  const calls = [];
  const active = { storeId: "shop1", title: "A", status: "public_grabbing", id: "s", startsAt: "2099-04-05", carpoolEndsAt: "2099-04-04",
    publicWindowStartsAt: "2000-01-01", price: 100, roles: [{}, {}], dmSelectionMode: "leader", carGroups: [{ capacity: 2 }] };
  const { state, hooks } = page("merchant/drop-create", "sessions,scope,recipientIds,canSubmit,submit,releaseResult,load", {
    getMerchantWorkbench: async () => ({ stores: [{ id: "shop1" }, { id: "shop2" }], sessions: [active, { ...active, id: "other", storeId: "shop2" }, { ...active, id: "done", status: "cancelled" }],
      orders: [], availablePlayers: [{ id: "p2" }, { id: "p3" }] }),
    releaseDrop: async (...args) => { calls.push(args); return { carNumber: 2, id: "new" }; }
  });
  await hooks.onLoadCallback({ storeId: "shop1" });
  assert.deepEqual(state.sessions.value.map(s => s.id), ["s"]);
  state.scope.value = "targeted";
  state.recipientIds.value = ["p2"];
  assert.equal(state.canSubmit.value, false);
  state.recipientIds.value = ["p2", "p3"];
  assert.equal(state.canSubmit.value, true);
  await Promise.all([state.submit(), state.submit()]);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], ["s", { operatorUserId: "p1", scope: "targeted", expectedCarCount: 1, recipientIds: ["p2", "p3"] }]);
  assert.equal(state.releaseResult.value.carNumber, 2);
  assert.equal(state.canSubmit.value, false);
});

test("connection address is only requested on demand and discarded even if a response arrives after hiding settings", async () => {
  let done;
  let calls = 0;
  const { state, hooks } = page("profile/settings", "connection,checkConnection,ready", { getConnection() { calls++; return new Promise(resolve => { done = resolve; }); } });
  state.ready.value = true;
  assert.equal(calls, 0);
  const first = state.checkConnection();
  hooks.onHideCallback();
  done({ ip: "192.0.2.4", checkedAt: new Date().toISOString() });
  await first;
  assert.equal(state.connection.value, undefined);
  const second = state.checkConnection();
  done({ ip: "192.0.2.5", checkedAt: new Date().toISOString() });
  await second;
  assert.equal(state.connection.value.ip, "192.0.2.5");
  hooks.onUnloadCallback();
  assert.equal(state.connection.value, undefined);
});

test("message drop alerts can fail independently, retry and direct the player to the right car", async () => {
  let offline = true;
  const { state, events } = page("messages/index", "loadMessages,dropAlerts,dropError,loadError,openDropAlert,hasContent", {
    listFriendRequests: async () => [], listDirectChats: async () => [], listMyInvitations: async () => [],
    listDropAlerts: async () => { if (offline) throw Error("offline"); return { items: [{ sessionId: "s", carGroupId: "car" }] }; }
  });
  await state.loadMessages();
  assert.equal(state.loadError.value, "");
  assert.ok(state.dropError.value);
  offline = false;
  await state.loadMessages();
  assert.equal(state.dropError.value, "");
  assert.equal(state.hasContent.value, true);
  state.openDropAlert(state.dropAlerts.value[0]);
  assert.equal(events.at(-1).url, "/pages/order/index?sessionId=s&carGroupId=car");
});

test("switching accounts while a message read is pending discards stale alerts and permits a new read", async () => {
  let finish;
  const { state, hooks, store } = page("messages/index", "loadMessages,dropAlerts,dropError,loading", {
    listFriendRequests: async () => [], listDirectChats: async () => [], listMyInvitations: async () => [],
    listDropAlerts: user => user === "p1" ? new Promise(resolve => { finish = resolve; }) : Promise.resolve({ items: [{ sessionId: "new" }] })
  });
  const first = state.loadMessages();
  store.currentUserId = "p2";
  hooks.userEvent({ type: "session.changed" });
  await state.loadMessages();
  assert.equal(state.dropAlerts.value[0].sessionId, "new");
  finish({ items: [{ sessionId: "old" }] });
  await first;
  assert.equal(state.dropAlerts.value[0].sessionId, "new");
  store.currentUserId = "";
  hooks.userEvent({ type: "session.changed" });
  assert.equal(state.dropAlerts.value.length, 0);
  assert.equal(state.loading.value, false);
  hooks.onUnloadCallback();
  assert.ok(!hooks.userEvent);
});

test("a drop notification during a long refresh schedules one additional read", async () => {
  let finish;
  let reads = 0;
  const { state, hooks } = page("messages/index", "loadMessages,dropAlerts", {
    listFriendRequests: async () => [], listDirectChats: async () => [], listMyInvitations: async () => [],
    listDropAlerts: () => ++reads === 1 ? new Promise(resolve => { finish = resolve; }) : Promise.resolve({ items: [{ sessionId: "released" }] })
  });
  const first = state.loadMessages();
  hooks.userEvent({ type: "car.dropped" });
  hooks.userEvent({ type: "car.dropped" });
  await new Promise(resolve => setTimeout(resolve, 300));
  finish({ items: [] });
  await first;
  await new Promise(resolve => setTimeout(resolve, 320));
  assert.equal(reads, 2);
  assert.equal(state.dropAlerts.value[0].sessionId, "released");
  hooks.onUnloadCallback();
});

test("a hold event invalidates a slower response even if it had a later refresh scheduled", async () => {
  let reads = 0, resolveFirst;
  const { state, hooks } = page("messages/index", "loadDropAlerts,dropAlerts", {
    listDropAlerts: async () => ++reads === 1 ? new Promise(resolve => { resolveFirst = resolve; }) : { items: [] }
  });
  try {
    const request = state.loadDropAlerts();
    hooks.userEvent({ type: "car.drop-updated" });
    resolveFirst({ items: [{ sessionId: "stale" }], refreshAfterMs: 600000 });
    await request;
    assert.deepEqual([...state.dropAlerts.value], []);
    await new Promise(resolve => setTimeout(resolve, 280));
    assert.equal(reads, 2);
  } finally { hooks.onUnloadCallback(); }
});

test("when a hold expires the feed recovers without a new publish and stops on unload", async () => {
  let reads = 0;
  const { state, hooks } = page("messages/index", "loadDropAlerts,dropAlerts", {
    listDropAlerts: async () => ({ items: ++reads === 1 ? [] : [{ sessionId: "vacant" }], refreshAfterMs: 40 })
  });
  try {
    await state.loadDropAlerts();
    await new Promise(resolve => setTimeout(resolve, 70));
    assert.equal(state.dropAlerts.value[0].sessionId, "vacant");
  } finally { hooks.onUnloadCallback(); }
  const calls = reads;
  await new Promise(resolve => setTimeout(resolve, 70));
  assert.equal(reads, calls);
});

test("a stale car link never silently selects a different car", async () => {
  const { state, hooks, store } = page("order/index", "loadSession,selectedCarGroupId,orderError,pickCar", {
    getOrderSession: async () => ({ id: "s", carGroups: [{ id: "regular", status: "open", currentUserCanEnter: true }] })
  });
  try {
    store.refreshProfile = async () => {};
    store.profile.orders = [];
    await state.loadSession("s", "no-longer-visible");
    assert.equal(state.selectedCarGroupId.value, "");
    assert.match(state.orderError.value, /车次/);
    state.pickCar("regular");
    assert.equal(state.selectedCarGroupId.value, "regular");
    assert.equal(state.orderError.value, "");
  } finally { hooks.onUnloadCallback(); }
});

test("order guide page refreshes when returning from an article and cannot retain another account's content", async () => {
  let calls = 0;
  const { state, hooks, events, store } = page("order/guides", "guides,openPost,load", {
    getOrderGuides: async (_, user) => { calls++; if (user !== "p1") throw Error("denied"); return { scriptId: "script", items: [{ id: "a&b" }] }; }
  });
  hooks.onLoadCallback({ orderId: "o" });
  await hooks.onShowCallback();
  assert.equal(calls, 1);
  state.openPost(state.guides.value.items[0].id);
  assert.equal(events.at(-1).url, "/pages/community/detail?id=a%26b");
  await hooks.onShowCallback();
  assert.equal(calls, 2);
  store.currentUserId = "another";
  await hooks.onShowCallback();
  assert.ok(!state.guides.value);
});
