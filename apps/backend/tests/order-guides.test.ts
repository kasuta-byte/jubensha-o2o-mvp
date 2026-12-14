import assert from "node:assert/strict";
import test from "node:test";
import { buildApp } from "../src/app.js";
import { hashPassword } from "../src/auth.js";
import { createSeedState } from "../src/seed.js";
import { JubenService } from "../src/services.js";
import { InMemoryStateStore } from "../src/store.js";

function setup() {
  const state = createSeedState();
  const session = state.sessions[0];
  const userId = state.users[0].id;
  state.orders.push({ id: "paid-guide", sessionId: session.id, roleId: session.roles[0].id, roleName: "甲",
    userId, createdAt: session.startsAt, status: "paid", paidAt: session.startsAt });
  const base = { ...state.communityPosts[0], authorUserId: "user-caden", topics: ["攻略"] };
  state.communityPosts = [
    { ...base, id: "guide-1" },
    { ...base, id: "guide-2", sessionId: undefined, scriptId: session.scriptId, topics: ["#穿搭"] },
    { ...base, id: "guide-3", topics: ["伴手礼"] },
    { ...base, id: "guide-4", topics: ["选角测试"] },
    { ...base, id: "unrelated", scriptId: "other" },
    { ...base, id: "spoiler", spoilerLevel: "spoiler" },
    { ...base, id: "not-a-guide", topics: ["攻略剧透"] },
    { ...base, id: "blocked", authorUserId: "user-nova" },
    { ...base, id: "reported" }
  ];
  state.userBlocks.push({ id: "block", blockerUserId: "user-nova", blockedUserId: userId, createdAt: session.startsAt });
  state.communityReports.push({ id: "hide", postId: "reported", reporterUserId: userId, reason: "spam", createdAt: session.startsAt });
  return { state, userId, session, service: new JubenService(state) };
}

test("order prep only links explicitly tagged no-spoiler posts for the same script, with a minimal projection", () => {
  const { service, userId, state, session } = setup();
  const guides = service.getOrderGuides("paid-guide", userId);
  assert.equal(guides.scriptId, session.scriptId);
  assert.equal(guides.roleName, "甲");
  assert.deepEqual(guides.items.map(item => item.id).sort(), ["guide-1","guide-2","guide-3","guide-4"]);
  for (const item of guides.items) assert.deepEqual(Object.keys(item).sort(), ["category", "id", "nickname", "title"]);
  assert.throws(() => service.getOrderGuides("paid-guide", "user-nova"));
  state.orders[0].status = "pending_payment";
  assert.throws(() => service.getOrderGuides("paid-guide", userId));
  state.orders[0].status = "completed";
  state.orders[0].carGroupId = "gone";
  assert.throws(() => service.getOrderGuides("paid-guide", userId));
  state.orders[0].carGroupId = state.carGroups.find(c => c.sessionId !== session.id)!.id;
  assert.throws(() => service.getOrderGuides("paid-guide", userId));
  delete state.orders[0].carGroupId;
  session.status = "draft";
  assert.throws(() => service.getOrderGuides("paid-guide", userId));
  session.status = "finished";
  state.communityPosts = [];
  assert.deepEqual(service.getOrderGuides("paid-guide", userId).items, []);
  session.status = "cancelled";
  assert.throws(() => service.getOrderGuides("paid-guide", userId));
});

test("order guides HTTP endpoint refuses missing session, forged user and other people's orders", async () => {
  const { state } = setup();
  const password = "local-order-guides";
  state.users[0].password = await hashPassword(password);
  state.orders.push({ ...state.orders[0], id: "foreign", userId: "user-nova" });
  const app = await buildApp(new InMemoryStateStore(state));
  try {
    const url = "/api/orders/paid-guide/guides";
    assert.equal((await app.inject({ url })).statusCode, 401);
    const login = await app.inject({ method: "POST", url: "/api/auth/password", payload: { username: state.users[0].username, password } });
    const headers = { authorization: "Bearer " + login.json().token };
    const result = await app.inject({ url, headers });
    assert.equal(result.statusCode, 200);
    assert.equal(result.headers["cache-control"], "no-store");
    assert.equal(result.json().items.length, 4);
    for (const path of [url + "?userId=user-nova", "/api/orders/foreign/guides", "/api/orders/unknown/guides"]) {
      assert.equal((await app.inject({ url: path, headers })).statusCode, 403);
    }
  } finally { await app.close(); }
});
