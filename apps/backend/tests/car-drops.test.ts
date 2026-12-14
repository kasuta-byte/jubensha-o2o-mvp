import assert from "node:assert/strict";
import test from "node:test";
import { buildApp } from "../src/app.js";
import { hashPassword } from "../src/auth.js";
import { createSeedState } from "../src/seed.js";
import { JubenService } from "../src/services.js";
import { InMemoryStateStore } from "../src/store.js";
import { RealtimeGateway } from "../src/realtime.js";

function fixture() {
  const state = createSeedState();
  state.sessions = []; state.carGroups = []; state.orders = []; state.locks = [];
  state.reminders = []; state.dmBookings = [];
  state.dms.push({ ...state.dms[0], id: "dm-other", name: "云", userId: "user-other" });
  state.dmScriptConfigs = [{ id: "config", merchantId: "merchant-mist", scriptId: "script-qian-dao-1", durationMinutes: 720,
    roles: [{ id: "npc", name: "向导", summary: "帮大家入场" }],
    capabilities: state.dms.map(dm => ({ dmId: dm.id, roleIds: ["npc"] })) }];
  state.dmMonthlyPlans = state.dms.map(dm => ({ id: "plan-" + dm.id, dmId: dm.id, month: "2099-09", maxBookings: 3,
    days: [{ date: "2099-09-06", slots: ["noon"] }] }));
  const service = new JubenService(state);
  const session = service.publishSession({ operatorUserId: "user-merchant", scriptId: "script-qian-dao-1", storeId: "store-mist", dmSelectionMode: "leader",
    date: "2099-09-06", slot: "noon", dmCandidateIds: ["dm-river", "dm-other"], price: 188, vipEnabled: false,
    publicWindowStartsAt: "2000-01-01T00:00:00Z", grabEndsAt: "2099-09-05T12:00:00+08:00", carpoolEndsAt: "2099-09-06T11:00:00+08:00",
    roles: [{ name: "阿南", summary: "玩家角色" }, { name: "小雨", summary: "玩家角色" }] });
  const input = { operatorUserId: "user-merchant", sessionId: session.id, scope: "public" as const, expectedCarCount: 1 };
  const watch = { sessionId: session.id, userId: "user-aurora", enabled: true };
  return { state, service, session, input, watch };
}

test("a session with just enough DMs for its original cars never offers an impossible watch", () => {
  const { state, service, watch } = fixture();
  state.sessions[0].dmCandidateIds = ["dm-river"];
  assert.equal(service.search({ userId: watch.userId, type: "session" })[0].canWatchDrops, false);
  assert.throws(() => service.setDropWatch(watch), /候选 DM|加开/);
  assert.equal(state.reminders.length, 0);
});

test("script, venue and nearby venue pages consistently scope targeted cars to the viewer", async () => {
  const { state, service, session, input } = fixture();
  Object.assign(state.stores.find(s => s.id === session.storeId)!, { latitude: 31.3, longitude: 120.6 });
  const { car } = service.releaseDrop({ ...input, scope: "targeted", recipientIds: ["user-aurora", "user-caden"] });
  const app = await buildApp(new InMemoryStateStore(state), { demoAuth: true });
  try {
    for (const userId of ["user-aurora", "user-nova", "user-merchant"]) {
      const paths = ["/api/scripts/" + session.scriptId + "?", "/api/stores/" + session.storeId + "?",
        "/api/stores/nearby?latitude=31.3&longitude=120.6&radiusKm=3&"];
      for (const path of paths) {
        const result = await app.inject({ url: path + "userId=" + userId });
        assert.equal(result.statusCode, 200, path + " " + result.body.slice(0, 80));
        const detail = result.json();
        const row = (detail.nearbySessions || detail.sessions || detail.items[0].sessions)[0];
        assert.equal(row.carGroups.some((c: { id: string }) => c.id === car.id), userId !== "user-nova", path + userId);
        assert.ok(!result.body.includes("dropRecipientIds"));
        assert.ok(result.headers["cache-control"]?.includes("no-store"));
      }
    }
    assert.equal(service.search({ userId: "user-aurora", type: "session" })[0].drop?.carGroupId, car.id);
  } finally { await app.close(); }
});

test("public drop watch is idempotent, persists until cancelled, and follows DM hold, release and payment", () => {
  const { state, service, session, input, watch } = fixture();
  service.setDropWatch(watch);
  service.setDropWatch(watch);
  assert.equal(state.reminders.length, 1);
  assert.deepEqual(service.listDropAlerts(watch.userId), []);
  const { car, notifyUserIds } = service.releaseDrop(input);
  assert.deepEqual(notifyUserIds, [watch.userId]);
  assert.equal(car.carNumber, 2);
  assert.equal(car.roles.length, session.roles.length);
  assert.equal(car.dropScope, "public");
  assert.equal(state.dmBookings.length, 0);
  assert.deepEqual(service.listDropAlerts("user-caden"), []);
  assert.equal(service.listDropAlerts(watch.userId)[0].carGroupId, car.id);
  const row = service.search({ userId: watch.userId, type: "session" })[0];
  assert.equal(row.dropWatching, true);
  assert.equal(row.drop?.carGroupId, car.id);
  service.setDropWatch({ ...watch, enabled: false });
  assert.deepEqual(service.listDropAlerts(watch.userId), []);
  service.setDropWatch(watch);
  const order = { sessionId: session.id, userId: "user-caden", carGroupId: car.id, roleId: car.roles[0].id, dmId: "dm-river", dmRoleId: "npc" };
  const first = service.lockRole(order);
  assert.equal(service.listDropAlerts(watch.userId).length, 0);
  service.releaseLock({ lockId: first.lock.id, userId: order.userId });
  assert.equal(service.listDropAlerts(watch.userId).length, 1);
  const second = service.lockRole(order);
  service.payOrder({ orderId: second.order.id, userId: order.userId });
  assert.equal(service.listDropAlerts(watch.userId).length, 0);
  assert.throws(() => service.lockRole({ ...order, dmId: "dm-other", roleId: session.carGroups[0].roles[0].id, carGroupId: session.carGroups[0].id }), /已在|加入/);
  assert.equal(service.getDmWorkbench("user-dm").sessions[0].carGroups[0].id, car.id);
});

test("targeted seats are hidden from non-recipients, including when the leader has paid and carpooling starts", () => {
  const { state, service, session, input } = fixture();
  const recipientIds = ["user-aurora", "user-caden"];
  service.setDropWatch({ sessionId: session.id, userId: "user-nova", enabled: true });
  const { car, notifyUserIds } = service.releaseDrop({ ...input, scope: "targeted", recipientIds });
  assert.deepEqual(notifyUserIds, recipientIds);
  assert.ok(!JSON.stringify(car).includes("dropRecipientIds"));
  for (const userId of [undefined, "user-nova"]) {
    const view = service.getSessionDetail(session.id, userId);
    assert.equal(view.carGroups.length, 1);
    assert.equal(view.remainingSeats, 2);
    assert.equal(service.search({ type: "session", userId })[0].drop, undefined);
    assert.throws(() => service.getCarGroupDetail(car.id, userId));
  }
  assert.deepEqual(service.listDropAlerts("user-nova"), []);
  assert.throws(() => service.getCarDmOptions(car.id, "user-nova"), /不存在|定向/);
  assert.throws(() => service.canSubscribeToCar(car.id, "user-nova"));
  assert.equal(service.getMerchantWorkbench("user-merchant").sessions[0].carGroups.length, 2);
  assert.equal(service.listDropAlerts("user-aurora").length, 1);
  const target = service.getSessionDetail(session.id, "user-aurora");
  assert.equal(target.carGroups.length, 2);
  assert.ok(!JSON.stringify(target).includes("dropRecipientIds"));
  const order = { sessionId: session.id, carGroupId: car.id, roleId: car.roles[0].id, dmId: "dm-river", dmRoleId: "npc" };
  assert.throws(() => service.lockRole({ ...order, userId: "user-nova" }), /定向|不存在/);
  const first = service.lockRole({ ...order, userId: "user-aurora" });
  service.payOrder({ orderId: first.order.id, userId: "user-aurora" });
  assert.throws(() => service.createInvitation({ inviterUserId: "user-aurora", inviteeUserId: "user-nova", carGroupId: car.id }), /定向/);
  assert.throws(() => service.setCarAccess({ operatorUserId: "user-aurora", carGroupId: car.id, accessMode: "public" }), /定向/);
  state.carGroups[1].grabEndsAt = state.sessions[0].grabEndsAt = "2001-01-01T00:00:00Z";
  assert.equal(service.listDropAlerts("user-caden").length, 1);
  const follower = { sessionId: session.id, carGroupId: car.id, roleId: car.roles[1].id };
  assert.throws(() => service.lockRole({ ...follower, userId: "user-nova" }), /定向|不存在/);
  const second = service.lockRole({ ...follower, userId: "user-caden" });
  service.payOrder({ orderId: second.order.id, userId: "user-caden" });
  assert.equal(service.listDropAlerts("user-caden").length, 0);
});

test("only owner can add a single car in the public window with enough eligible DMs and recipients", () => {
  const { state, service, input, watch } = fixture();
  assert.throws(() => service.releaseDrop({ ...input, operatorUserId: "user-aurora" }), /商家/);
  for (const recipientIds of [[], ["user-aurora"], ["user-aurora","user-aurora"], ["missing","user-caden"]]) {
    assert.throws(() => service.releaseDrop({ ...input, scope: "targeted", recipientIds }));
  }
  assert.throws(() => service.releaseDrop({ ...input, recipientIds: ["user-nova"] }));
  state.sessions[0].publicWindowStartsAt = "2099-08-01T00:00:00Z";
  service.setDropWatch(watch);
  assert.throws(() => service.releaseDrop(input), /未开放|时间|放车/);
  state.sessions[0].publicWindowStartsAt = "2001-01-01T00:00:00Z";
  state.dmMonthlyPlans[0].days = [];
  assert.throws(() => service.releaseDrop(input), /DM/);
  assert.equal(state.carGroups.length, 1);
  state.dmMonthlyPlans[0].days.push({ date: "2099-09-06", slots: ["noon"] });
  service.releaseDrop(input);
  assert.throws(() => service.releaseDrop(input), /刷新|变更/);
  assert.throws(() => service.releaseDrop({ ...input, expectedCarCount: 2 }), /DM/);
  state.sessions[0].carpoolEndsAt = "2002-01-01T00:00:00Z";
  assert.throws(() => service.releaseDrop({ ...input, expectedCarCount: 2 }), /截止|放车/);
  assert.throws(() => service.setDropWatch(watch));
  assert.deepEqual(service.listDropAlerts(watch.userId), []);
  service.setDropWatch({ ...watch, enabled: false });
  assert.equal(state.reminders.length, 0);
});

test("a fully booked session can reopen privately while other users still see it as full", () => {
  const { service, session, input, state } = fixture();
  const car = session.carGroups[0];
  for (const [index, userId] of ["user-aurora", "user-caden"].entries()) {
    const { order } = service.lockRole({ sessionId: session.id, userId, carGroupId: car.id, roleId: car.roles[index].id, ...(index ? {} : { dmId: "dm-other", dmRoleId: "npc" }) });
    service.payOrder({ orderId: order.id, userId });
    if (!index) service.setCarAccess({ operatorUserId: userId, carGroupId: car.id, accessMode: "public" });
  }
  assert.equal(service.getSessionDetail(session.id).status, "formed");
  service.releaseDrop({ ...input, scope: "targeted", recipientIds: ["user-nova","user-dm"] });
  assert.equal(service.getSessionDetail(session.id, "user-nova").status, "public_grabbing");
  assert.equal(service.getSessionDetail(session.id).status, "formed");
  assert.equal(service.getSessionDetail(session.id, "user-caden").remainingSeats, 0);
  state.sessions[0].status = "cancelled";
  assert.equal(service.listDropAlerts("user-nova").length, 0);
});

test("targeted cars have a separate chat, subscriber list and completed-player list", async () => {
  const { state, session, service, input } = fixture();
  const normal = session.carGroups[0];
  const { car: target } = service.releaseDrop({ ...input, scope: "targeted", recipientIds: ["user-aurora", "user-caden"] });
  const book = (userId: string, car: typeof normal, index: number, dmId?: string) => {
    const { order } = service.lockRole({ sessionId: session.id, userId, carGroupId: car.id, roleId: car.roles[index].id,
      ...(dmId ? { dmId, dmRoleId: "npc" } : {}) });
    return service.payOrder({ orderId: order.id, userId });
  };
  const privateLeader = book("user-aurora", target, 0, "dm-river");
  const privateChatId = privateLeader.chat.id;
  service.postChatMessage({ chatId: privateChatId, userId: "user-aurora", content: "仅限本车的信息" });
  const other = book("user-nova", normal, 0, "dm-other");
  const follower = book("user-caden", target, 1);
  assert.notEqual(other.chat.id, privateChatId);
  assert.equal(follower.chat.id, privateChatId);
  assert.equal(follower.chat.memberIdentities.length, 2);
  assert.equal(other.chat.memberIdentities.length, 1);
  assert.ok(!JSON.stringify(other.chat).includes("仅限本车的信息"));
  assert.ok(service.listChats("user-nova").every(chat => chat.id !== privateChatId));
  assert.throws(() => service.getChat(privateChatId, "user-nova"));
  assert.throws(() => service.postChatMessage({ chatId: privateChatId, userId: "user-nova", content: "test" }));
  for (const order of state.orders) service.completeOrder(order.id, order.userId);
  assert.deepEqual(service.listSameSessionPlayers(session.id, "user-nova"), []);
  assert.deepEqual(service.listSameSessionPlayers(session.id, "user-caden").map(user => user.id), ["user-aurora"]);
  const app = await buildApp(new InMemoryStateStore(state), { demoAuth: true });
  try {
    for (const [userId, status] of [["user-aurora", 200], ["user-nova", 400]] as const) {
      const res = await app.inject({ url: "/api/realtime/subscription-token?channel=chat:" + privateChatId + "&userId=" + userId });
      assert.equal(res.statusCode, status);
    }
  } finally { await app.close(); }
});

test("authenticated HTTP release is atomic, returns no private recipients and respects actor identity", async () => {
  const { state, session } = fixture();
  const password = "drop-http-test";
  const merchant = state.users.find(u => u.id === "user-merchant")!;
  merchant.password = state.users[0].password = await hashPassword(password);
  const app = await buildApp(new InMemoryStateStore(state));
  try {
    async function signIn(username: string) {
      const login = await app.inject({ method: "POST", url: "/api/auth/password", payload: { username, password } });
      return { authorization: "Bearer " + login.json().token };
    }
    const headers = await signIn(merchant.username);
    const player = await signIn(state.users[0].username);
    const url = "/api/workbench/merchant/sessions/" + session.id + "/drops";
    const payload = { expectedCarCount: 1, scope: "targeted", recipientIds: ["user-aurora", "user-nova"] };
    assert.equal((await app.inject({ method: "POST", url, headers: player, payload })).statusCode, 403);
    assert.equal((await app.inject({ method: "POST", url, headers, payload: { ...payload, scope: "unknown" } })).statusCode, 400);
    const watchUrl = "/api/sessions/" + session.id + "/drop-watch";
    assert.equal((await app.inject({ method: "POST", url: watchUrl, headers: player, payload: { enabled: true, userId: "user-nova" } })).statusCode, 403);
    assert.equal((await app.inject({ method: "POST", url: watchUrl, headers: player, payload: { enabled: true } })).statusCode, 200);
    const results = await Promise.all([1, 2].map(() => app.inject({ method: "POST", url, headers, payload })));
    assert.deepEqual(results.map(r => r.statusCode).sort(), [200, 400]);
    for (const result of results) assert.ok(!result.body.includes("user-nova"));
    const alerts = await app.inject({ url: "/api/drop-alerts", headers: player });
    assert.equal(alerts.json().items.length, 1);
    assert.ok(!alerts.body.includes("user-nova"));
  } finally { await app.close(); }
});

test("only the right audience resyncs after a hold, release, payment and cancellation", async t => {
  const { state, service, session, input } = fixture();
  service.setDropWatch({ userId: "user-nova", sessionId: session.id, enabled: true });
  const recipientIds = ["user-aurora", "user-caden"];
  const { car } = service.releaseDrop({ ...input, scope: "targeted", recipientIds });
  const events: string[] = [];
  t.mock.method(RealtimeGateway.prototype, "publish", async (channel: string, data: { type: string }) => {
    if (data.type === "car.drop-updated") {
      assert.deepEqual(Object.keys(data), ["type"]);
      events.push(channel);
    }
  });
  const app = await buildApp(new InMemoryStateStore(state), { demoAuth: true });
  const checkEvents = () => assert.deepEqual(events.splice(0).sort(), recipientIds.map(id => "user:" + id));
  const feed = async (id = "user-aurora") => (await app.inject({ url: "/api/drop-alerts?userId=" + id })).json();
  const hold = () => app.inject({ method: "POST", url: "/api/sessions/" + session.id + "/locks", payload: {
    userId: "user-caden", roleId: car.roles[0].id, carGroupId: car.id, dmId: "dm-river", dmRoleId: "npc" } });
  try {
    const res = await hold();
    assert.equal(res.statusCode, 200, res.body);
    checkEvents();
    assert.equal((await hold()).statusCode, 400);
    assert.deepEqual(events, []);
    const waiting = await feed();
    assert.deepEqual(waiting.items, []);
    assert.ok(waiting.refreshAfterMs > 0 && waiting.refreshAfterMs <= 600000);
    assert.deepEqual(await feed("user-nova"), { items: [] });
    assert.equal((await app.inject({ method: "DELETE", url: "/api/locks/" + res.json().lock.id + "?userId=user-caden" })).statusCode, 200);
    checkEvents();
    assert.equal((await feed()).items[0].empty, true);
    const second = await hold();
    checkEvents();
    assert.equal((await app.inject({ method: "POST", url: "/api/orders/" + second.json().order.id + "/pay", payload: { userId: "user-caden" } })).statusCode, 200);
    checkEvents();
    assert.equal((await feed()).items[0].empty, false);
    assert.equal((await app.inject({ method: "POST", url: "/api/sessions/" + session.id + "/cancel", payload: { operatorUserId: "user-merchant" } })).statusCode, 200);
    checkEvents();
    assert.deepEqual(await feed(), { items: [] });
  } finally { await app.close(); }
});
