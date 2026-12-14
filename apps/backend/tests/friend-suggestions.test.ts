import assert from "node:assert/strict";
import test from "node:test";
import { suggestFriends } from "../src/friend-suggestions.js";
import { createSeedState } from "../src/seed.js";
import type { OrderStatus, RuntimeState } from "../src/types.js";

function fixture(...others: string[]) {
  const state = createSeedState();
  state.users = ["me", ...others].map(id => ({
    ...state.users[0], id, nickname: "昵称-" + id, username: "账号-" + id
  }));
  return state;
}

const createdAt = "2026-10-04T12:00:00Z";
function befriend(state: RuntimeState, userAId: string, userBId: string, deletedAt?: string) {
  state.friendships.push({ userAId, userBId, createdAt, deletedAt, id: "friend-" + state.friendships.length });
}

function play(state: RuntimeState, userId: string, sessionId: string, carGroupId?: string, status: OrderStatus = "completed") {
  if (!state.sessions.some(s => s.id === sessionId)) state.sessions.push({ ...state.sessions[0], id: sessionId, status: "finished" });
  if (carGroupId && !state.carGroups.some(c => c.id === carGroupId)) state.carGroups.push({ ...state.carGroups[0], id: carGroupId, sessionId });
  state.orders.push({ userId, sessionId, carGroupId, status, createdAt, id: "order-" + state.orders.length, roleId: "private", roleName: "角色" });
}

test("cancelled sessions, cancelled cars and unrelated car IDs cannot establish a recommendation", () => {
  const state = fixture("other");
  play(state, "me", "s", "car");
  play(state, "other", "s", "car");
  const session = state.sessions.find(s => s.id === "s")!;
  const car = state.carGroups.find(c => c.id === "car")!;
  assert.equal(suggestFriends(state, "me").length, 1);
  session.status = "cancelled";
  assert.deepEqual(suggestFriends(state, "me"), []);
  session.status = "finished";
  car.status = "cancelled";
  assert.deepEqual(suggestFriends(state, "me"), []);
  car.status = "formed";
  car.sessionId = "another";
  assert.deepEqual(suggestFriends(state, "me"), []);
});

test("matching public script preferences return only public card fields and no private details", () => {
  const state = fixture("target", "other");
  const [viewer, target, other] = state.users;
  viewer.preferredScriptTypes = ["推理"];
  target.preferredScriptTypes = ["推理", "恐怖"];
  target.avatarUrl = "/uploads/avatars/player.png";
  target.preferredArea = "天河";
  other.preferredScriptTypes = ["欢乐"];
  assert.deepEqual(suggestFriends(state, viewer.id), [{
    id: target.id, nickname: target.nickname, avatarUrl: target.avatarUrl, reasons: ["similar_taste"]
  }]);
});

test("no strangers are suggested without a signal, for unknown users, or for a private viewer", () => {
  const state = fixture("other");
  for (const user of state.users) {
    user.preferredScriptTypes = ["", " "];
    user.preferredArea = "天河";
    user.preferredEmotions = ["高共鸣"];
  }
  assert.deepEqual(suggestFriends(state, "me"), []);
  assert.deepEqual(suggestFriends(state, "missing"), []);
  play(state, "me", "s");
  play(state, "other", "s");
  state.users[0].publicProfileEnabled = false;
  assert.deepEqual(suggestFriends(state, "me"), []);
});

test("only active public mutual friendships contribute and no mutual identities are returned", () => {
  const state = fixture("mutual", "other", "former");
  befriend(state, "mutual", "me");
  befriend(state, "other", "mutual");
  befriend(state, "mutual", "former", createdAt);
  assert.deepEqual(JSON.parse(JSON.stringify(suggestFriends(state, "me"))), [
    { id: "other", nickname: "昵称-other", reasons: ["mutual_friend"] }
  ]);
  state.users[1].publicProfileEnabled = false;
  assert.deepEqual(suggestFriends(state, "me"), []);
  state.users[1].publicProfileEnabled = true;
  state.userBlocks.push({ id: "blocked", blockerUserId: "other", blockedUserId: "mutual", createdAt });
  assert.deepEqual(suggestFriends(state, "me"), []);
});

test("same-session evidence requires completed participation on both sides and respects distinct tables", () => {
  const state = fixture("tablemate", "other-table", "other-session", "paid", "refunded", "legacy");
  play(state, "me", "s", "car-1");
  play(state, "tablemate", "s", "car-1");
  play(state, "other-table", "s", "car-2");
  play(state, "other-session", "s2", "car-1");
  play(state, "me", "s2", "car-1", "paid");
  play(state, "paid", "s", "car-1", "paid");
  play(state, "refunded", "s", "car-1", "refunded");
  play(state, "me", "legacy");
  play(state, "legacy", "legacy");
  const result = suggestFriends(state, "me");
  assert.deepEqual(result.map(card => card.id).sort(), ["legacy", "tablemate"]);
  assert.ok(result.every(card => card.reasons.length === 1 && card.reasons[0] === "same_session"));
});

test("privacy, blocks, existing and former friends, all request histories and nonplayers override a match", () => {
  const state = fixture("private", "blocked", "blocker", "friend", "former", "incoming", "outgoing", "rejected", "deleted", "accepted", "shop", "visible");
  for (const user of state.users) user.preferredScriptTypes = ["推理"];
  state.users.find(user => user.id === "private")!.publicProfileEnabled = false;
  state.users.find(user => user.id === "shop")!.roles = ["merchant"];
  state.userBlocks.push(
    { id: "a", blockerUserId: "me", blockedUserId: "blocked", createdAt },
    { id: "b", blockerUserId: "blocker", blockedUserId: "me", createdAt }
  );
  befriend(state, "friend", "me");
  befriend(state, "me", "former", createdAt);
  for (const id of ["incoming", "outgoing", "rejected", "deleted", "accepted"] as const) {
    state.friendRequests.push({
      id, createdAt, reason: "私密申请", source: "profile",
      requesterUserId: id === "incoming" ? id : "me", recipientUserId: id === "incoming" ? "me" : id,
      status: id === "incoming" || id === "outgoing" ? "pending" : id
    });
  }
  assert.deepEqual(suggestFriends(state, "me").map(card => card.id), ["visible"]);
});

test("multiple signals rank first, repeated matches are merged, and six cards are stable without mutating state", () => {
  const state = fixture("mutual", "a", "b", "c", "d", "e", "f", "g", "z");
  for (const user of state.users) user.preferredScriptTypes = ["推理", "情感"];
  befriend(state, "me", "mutual");
  befriend(state, "mutual", "z");
  for (const session of ["s1", "s2"]) {
    play(state, "me", session);
    play(state, "z", session);
  }
  const before = structuredClone(state);
  const result = suggestFriends(state, "me");
  assert.equal(result.length, 6);
  assert.equal(result[0].id, "z");
  assert.deepEqual([...result[0].reasons].sort(), ["mutual_friend", "same_session", "similar_taste"]);
  assert.equal(new Set(result.map(card => card.id)).size, 6);
  assert.deepEqual(state, before);
  state.users.reverse();
  assert.deepEqual(suggestFriends(state, "me"), result);
});
