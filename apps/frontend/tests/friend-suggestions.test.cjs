const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vue = require("vue");
const { parse } = require("@vue/compiler-sfc");
const { renderToString } = require("vue/server-renderer");
const { pageRuntime } = require("./p0-interactions.test.cjs");

function friendsPage(api, names = []) {
  const store = vue.reactive({ currentUserId: "tester", token: "active", ensureLogin: () => !!store.token });
  const session = {
    sessionSnapshot: () => ({ userId: store.currentUserId, token: store.token }),
    isCurrentSession: snapshot => snapshot.userId === store.currentUserId && snapshot.token === store.token
  };
  const page = pageRuntime("friends/index.vue", ["suggestions", "friends", "loading", "loadError", ...names], { listFriends: async () => [], ...api }, {
    vue, "../../stores/app": { useAppStore: () => store }, "../../lib/session": session
  });
  return { ...page, store };
}

test("suggestions refresh on entry and return from the selected public profile", async () => {
  const calls = [];
  const card = { id: "u 2", nickname: "星河", reasons: ["same_session"] };
  const { state, callbacks, events } = friendsPage({
    listFriendSuggestions: async id => { calls.push(id); return calls.length === 1 ? [card] : []; }
  }, ["openProfile"]);
  await callbacks.onShow();
  assert.deepEqual(calls, ["tester"]);
  assert.deepEqual(state.suggestions.value, [card]);
  state.openProfile(card.id);
  assert.deepEqual(events, [{ navigateTo: "/pages/profile/public?userId=u%202" }]);
  await callbacks.onShow();
  assert.deepEqual(calls, ["tester", "tester"]);
  assert.deepEqual(state.suggestions.value, []);
});

test("suggestions render only with evidence and expose a reason, a profile action and more results", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../src/pages/friends/index.vue"), "utf8");
  const { descriptor } = parse(source);
  const render = vue.compile(descriptor.template.content, { isCustomElement: tag => tag === "view" || tag === "image" });
  const { state } = friendsPage({}, [
    "suggestionText", "visibleSuggestions", "showAllSuggestions", "openProfile",
    "username", "lookingUp", "lookup", "lookupError", "matchedUser", "searchedUsername", "goRequests"
  ]);
  const html = () => renderToString(vue.createSSRApp({ setup: () => state, render }));
  const empty = await html();
  assert.doesNotMatch(empty, /好友推荐/);
  assert.match(empty, /还没有好友/);
  state.suggestions.value = ["甲", "乙", "丙", "丁"].map(id => ({
    id, nickname: "玩家" + id, reasons: ["same_session", "mutual_friend", "similar_taste"]
  }));
  const preview = await html();
  assert.match(preview, /好友推荐/);
  assert.match(preview, /一起玩过 · 有共同好友 · 剧本喜好相近/);
  assert.equal(preview.match(/查看并申请/g).length, 3);
  assert.doesNotMatch(preview, /玩家丁|去社区或同场玩家/);
  state.showAllSuggestions.value = true;
  assert.match(await html(), /玩家丁/);
});

test("suggestions and friends ignore out-of-order responses after returning from a profile", async () => {
  let finishSuggestions, finishFriends;
  const { state, callbacks } = friendsPage({
    listFriendSuggestions: () => finishSuggestions ? [] : new Promise(resolve => { finishSuggestions = resolve; }),
    listFriends: () => finishFriends ? [{ id: "new" }] : new Promise(resolve => { finishFriends = resolve; })
  });
  const old = callbacks.onShow();
  await callbacks.onShow();
  finishSuggestions([{ id: "old" }]);
  finishFriends([{ id: "old" }]);
  await old;
  assert.deepEqual(state.suggestions.value, []);
  assert.deepEqual(state.friends.value, [{ id: "new" }]);
});

test("suggestions, friends and the last lookup are cleared immediately when the account changes", async () => {
  const lookups = [];
  const { store, state, callbacks } = friendsPage({
    listFriendSuggestions: async id => [{ id: "suggestion-" + id }],
    listFriends: async id => [{ id: "friend-" + id }],
    lookupFriend: async query => { lookups.push(query); return { user: { id: "old-match" } }; }
  }, ["username", "lookup", "matchedUser"]);
  await callbacks.onShow();
  state.username.value = "previous-account-query";
  await state.lookup();
  assert.equal(state.matchedUser.value.id, "old-match");
  store.currentUserId = "new";
  assert.deepEqual(state.suggestions.value, []);
  assert.deepEqual(state.friends.value, []);
  assert.equal(state.username.value, "");
  assert.equal(state.matchedUser.value, null);
  await callbacks.onShow();
  assert.deepEqual(state.suggestions.value, [{ id: "suggestion-new" }]);
  assert.deepEqual(lookups, ["previous-account-query"]);
  store.token = "";
  assert.deepEqual(state.suggestions.value, []);
});

test("unavailable or slow suggestions never prevent the existing friend list from loading", async () => {
  let fail;
  const { state, callbacks } = friendsPage({
    listFriendSuggestions: () => new Promise((_, reject) => { fail = reject; }),
    listFriends: async () => [{ id: "friend" }]
  });
  const pending = callbacks.onShow();
  await Promise.resolve();
  assert.deepEqual(state.friends.value, [{ id: "friend" }]);
  assert.equal(state.loading.value, false);
  fail(new Error("offline"));
  await pending;
  assert.equal(state.loadError.value, "");
  assert.deepEqual(state.suggestions.value, []);
});
