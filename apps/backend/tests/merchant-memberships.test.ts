import assert from "node:assert/strict";
import test from "node:test";
import { buildApp } from "../src/app.js";
import { createSeedState } from "../src/seed.js";
import { InMemoryStateStore } from "../src/store.js";
import { JubenService } from "../src/services.js";

const base = "/api/workbench/merchant/memberships";
const operatorUserId = "user-merchant";
const storeId = "store-mist";

test("custom membership levels scope the VIP window to one store and preserve the session whitelist", async () => {
  const state = createSeedState();
  const primary = state.stores.find(item => item.id === storeId)!;
  state.stores.push({ ...primary, id: "second-store", name: "分店" });
  const firstSession = state.sessions.find(item => item.id === "session-mirror")!;
  state.sessions.push({ ...firstSession, id: "second-store-session", storeId: "second-store" });
  const store = new InMemoryStateStore(state);
  const app = await buildApp(store, { demoAuth: true });
  try {
    const payload = { operatorUserId, storeId, name: "月光会员", benefits: "剧本交流活动", vipEarlyAccess: true };
    const level = await app.inject({ method: "POST", url: `${base}/levels`, payload });
    assert.equal(level.statusCode, 200, level.body);
    const levelId = level.json().id;
    const lookup = await app.inject(`${base}?userId=${operatorUserId}&storeId=${storeId}&accountId=user-caden`);
    assert.equal(lookup.statusCode, 200, lookup.body);
    assert.deepEqual(lookup.json().player, { id: "user-caden", nickname: "Caden" });
    assert.ok(!lookup.body.includes('"password"') && !lookup.body.includes('"phone"'));
    const assign = await app.inject({ method: "POST", url: `${base}/assign`, payload: { operatorUserId, storeId, targetUserId: "user-caden", levelId } });
    assert.equal(assign.statusCode, 200, assign.body);
    const second = await app.inject(`${base}?userId=${operatorUserId}&storeId=second-store`);
    assert.deepEqual(second.json().levels, []);
    assert.deepEqual(second.json().members, []);
    const invalid = await app.inject({ method: "POST", url: `${base}/assign`, payload: { operatorUserId, storeId: "second-store", targetUserId: "user-caden", levelId } });
    assert.equal(invalid.statusCode, 400, invalid.body);

    const current = new JubenService(await store.load());
    const duringVip = new Date(Date.parse(firstSession.vipWindowStartsAt!) + 60_000).toISOString();
    assert.equal(current.getSessionDetail(firstSession.id, "user-caden", duringVip)?.currentUserCanGrab, true);
    assert.equal(current.getSessionDetail("second-store-session", "user-caden", duringVip)?.currentUserCanGrab, false);
    assert.equal(current.getSessionDetail(firstSession.id, "user-aurora", duringVip)?.currentUserCanGrab, true);

    const remove = await app.inject({ method: "POST", url: `${base}/assign`, payload: { operatorUserId, storeId, targetUserId: "user-nova", levelId: null } });
    assert.equal(remove.statusCode, 200, remove.body);
    const update = await app.inject({ method: "POST", url: `${base}/levels`, payload: { ...payload, levelId, vipEarlyAccess: false } });
    assert.equal(update.statusCode, 200, update.body);
    const currentAfterUpdate = new JubenService(await store.load());
    assert.equal(currentAfterUpdate.getSessionDetail(firstSession.id, "user-nova", duringVip)?.currentUserCanGrab, true);
    assert.equal(currentAfterUpdate.getSessionDetail(firstSession.id, "user-caden", duringVip)?.currentUserCanGrab, false);
  } finally {
    await app.close();
  }
});

test("a merchant can only read and write membership data for their own stores", async () => {
  const state = createSeedState();
  const primary = state.stores.find(item => item.id === storeId)!;
  state.merchants.push({ id: "other-merchant", name: "隔壁店", ownerUserId: "user-other" });
  state.stores.push({ ...primary, id: "other-store", merchantId: "other-merchant" });
  const app = await buildApp(new InMemoryStateStore(state), { demoAuth: true });
  try {
    const read = await app.inject(`${base}?userId=${operatorUserId}&storeId=other-store`);
    assert.equal(read.statusCode, 400, read.body);
    const write = await app.inject({ method: "POST", url: `${base}/levels`, payload: {
      operatorUserId, storeId: "other-store", name: "意外权限", benefits: "", vipEarlyAccess: true
    } });
    assert.equal(write.statusCode, 400, write.body);
  } finally {
    await app.close();
  }
});
