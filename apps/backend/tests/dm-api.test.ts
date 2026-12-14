import assert from "node:assert/strict";
import test from "node:test";
import { buildApp } from "../src/app.js";
import { createSeedState } from "../src/seed.js";
import { InMemoryStateStore } from "../src/store.js";

process.env.REALTIME_ENABLED = "false";

test("calendar scopes merchant and DM data, includes cross-month occupancy and validates requests", async () => {
  const state = createSeedState();
  const dm = state.dms[0];
  state.dms.push({ ...dm, id: "calendar-second", name: "第二位DM" });
  state.stores.push({ ...state.stores[0], id: "other-store", merchantId: "other-merchant" });
  state.dms.push({ ...dm, id: "calendar-foreign", name: "外店DM", residentStoreId: "other-store" });
  state.dmMonthlyPlans = state.dms.map(entry => ({ id: `plan-${entry.id}`, dmId: entry.id, month: "2099-11", maxBookings: 10, days: [{ date: "2099-11-01", slots: ["noon"] }] }));
  const template = state.sessions[0];
  state.sessions = [
    { ...template, id: "cross", dmId: dm.id, startsAt: "2099-10-31T18:00:00+08:00", endsAt: "2099-11-01T06:00:00+08:00" },
    { ...template, id: "midnight", dmId: dm.id, startsAt: "2099-10-31T12:00:00+08:00", endsAt: "2099-11-01T00:00:00+08:00" },
    { ...template, id: "own", dmId: dm.id, startsAt: "2099-11-02T12:00:00+08:00", endsAt: "2099-11-03T00:00:00+08:00" },
    { ...template, id: "second", dmId: "calendar-second", startsAt: "2099-11-03T12:00:00+08:00", endsAt: "2099-11-04T00:00:00+08:00" },
    { ...template, id: "foreign", storeId: "other-store", merchantId: "other-merchant", dmId: "calendar-foreign", startsAt: "2099-11-01T12:00:00+08:00", endsAt: "2099-11-02T00:00:00+08:00" },
    { ...template, id: "cancelled", status: "cancelled", dmId: dm.id, startsAt: "2099-11-04T12:00:00+08:00", endsAt: "2099-11-05T00:00:00+08:00" }
  ];
  const app = await buildApp(new InMemoryStateStore(state), { demoAuth: true });
  const get = (userId: string, view: string, month = "2099-11", extra = "") => app.inject({ method: "GET", url: `/api/workbench/dm-calendar?userId=${userId}&view=${view}&month=${month}${extra}` });
  try {
    const merchant = await get("user-merchant", "merchant");
    assert.equal(merchant.statusCode, 200, merchant.body);
    assert.deepEqual(merchant.json().dms.map((item: any) => item.id).sort(), [dm.id, "calendar-second"].sort());
    assert.deepEqual(merchant.json().commitments.map((item: any) => item.sessionId).sort(), ["cross", "own", "second"]);
    assert.equal(merchant.json().monthlyUsage.find((item: any) => item.dmId === dm.id).count, 1, "carry-over is not charged twice");
    const self = await get("user-dm", "dm", "2099-11", "&dmId=calendar-second");
    assert.equal(self.statusCode, 200, self.body);
    assert.deepEqual(self.json().dms.map((item: any) => item.id), [dm.id]);
    assert.deepEqual(self.json().plans.map((item: any) => item.dmId), [dm.id]);
    assert.deepEqual(self.json().commitments.map((item: any) => item.sessionId).sort(), ["cross", "own"]);
    assert.ok(!JSON.stringify(self.json()).includes("calendar-second"));
    for (const args of [["user-aurora", "dm"], ["user-dm", "merchant"], ["user-merchant", "dm"], ["missing", "dm"], ["user-merchant", "merchant", "2099-13"], ["user-merchant", "merchant", "oops"], ["user-merchant", "unknown"]]) {
      assert.equal((await get(args[0], args[1], args[2])).statusCode, 400, args.join(" "));
    }
  } finally { await app.close(); }
});

test("calendar excludes released, expired and cancelled reservations and returns only display fields", async () => {
  const state = createSeedState();
  const template = state.sessions[0];
  const car = state.carGroups[0];
  state.sessions = [{ ...template, id: "calendar-session", dmId: undefined, dmSelectionMode: "leader", slot: "evening", startsAt: "2099-11-30T18:00:00+08:00", endsAt: "2099-12-01T06:00:00+08:00" }];
  const statuses = ["confirmed", "held", "held", "released", "confirmed"] as const;
  state.carGroups = statuses.map((_, index) => ({ ...car, id: `calendar-car-${index}`, sessionId: "calendar-session", status: index === 4 ? "cancelled" : car.status }));
  state.dmBookings = statuses.map((status, index) => ({ id: `calendar-booking-${index}`, dmId: state.dms[0].id, carGroupId: `calendar-car-${index}`, orderId: `calendar-order-${index}`, dmRoleId: "npc", roleName: "引路人", roleSummary: "private story", startsAt: state.sessions[0].startsAt, endsAt: state.sessions[0].endsAt!, status, expiresAt: new Date(Date.now() + (index === 2 ? -60000 : 600000)).toISOString() }));
  state.orders = state.dmBookings.map(item => ({ ...state.orders[0], id: item.orderId, sessionId: "calendar-session", carGroupId: item.carGroupId, status: "pending_payment" }));
  const app = await buildApp(new InMemoryStateStore(state), { demoAuth: true });
  try {
    const response = await app.inject({ method: "GET", url: "/api/workbench/dm-calendar?userId=user-dm&view=dm&month=2099-12" });
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json().commitments.map((item: any) => item.id).sort(), ["calendar-booking-0", "calendar-booking-1"]);
    assert.equal(response.json().monthlyUsage[0].count, 0);
    assert.equal(response.json().commitments[0].roleName, "引路人");
    assert.equal(response.json().commitments[0].carLabel, `${car.carNumber}号车`);
    assert.equal(response.json().commitments[0].orderId, undefined);
    assert.equal(response.json().commitments[0].roleSummary, undefined);
    assert.equal(response.json().dms[0].userId, undefined);
  } finally { await app.close(); }
});

test("merchant DM APIs enforce ownership and atomically reject competing car bookings", async () => {
  const state = createSeedState();
  const merchant = state.users.find((user) => user.roles.includes("merchant"))!;
  const dm = state.dms.find((entry) => state.stores.some((store) => store.id === entry.residentStoreId && store.merchantId === merchant.merchantId))!;
  state.dms.push({ ...dm, id: "dm-test-second", name: "第二位主持", alias: "第二位主持" });
  const store = new InMemoryStateStore(state);
  const app = await buildApp(store, { demoAuth: true });
  const post = (url: string, payload: object) => app.inject({ method: "POST", url, payload });
  try {
    const settings = await app.inject({ method: "GET", url: `/api/workbench/merchant/dm-settings?userId=${merchant.id}` });
    assert.equal(settings.statusCode, 200, settings.body);
    const rejected = await post("/api/workbench/merchant/dm-settings/store", {
      operatorUserId: state.users[0].id, storeId: dm.residentStoreId, noonStartsAt: "12:00", eveningStartsAt: "18:00"
    });
    assert.equal(rejected.statusCode, 400);
    const config = await post("/api/workbench/merchant/dm-settings/script", {
      operatorUserId: merchant.id, scriptId: state.scripts[0].id, durationMinutes: 720,
      roles: [{ id: "api-npc", name: "叙事人", summary: "演绎大纲角色" }],
      capabilities: [{ dmId: dm.id, roleIds: ["api-npc"] }, { dmId: "dm-test-second", roleIds: ["api-npc"] }]
    });
    assert.equal(config.statusCode, 200, config.body);
    for (const dmId of [dm.id, "dm-test-second"]) {
      const plan = await post("/api/workbench/merchant/dm-settings/plan", { operatorUserId: merchant.id, dmId,
        month: "2030-11", maxBookings: 2, days: [{ date: "2030-11-01", slots: ["noon", "evening"] }] });
      assert.equal(plan.statusCode, 200, plan.body);
    }
    const badSlot = await post("/api/workbench/merchant/dm-availability", { operatorUserId: merchant.id,
      scriptId: state.scripts[0].id, storeId: dm.residentStoreId, date: "2030-11-01", slot: "midnight" });
    assert.equal(badSlot.statusCode, 400);
    const published = await post("/api/workbench/merchant/sessions", { operatorUserId: merchant.id, type: "grab",
      scriptId: state.scripts[0].id, storeId: dm.residentStoreId, dmSelectionMode: "leader", date: "2030-11-01", slot: "noon",
      dmCandidateIds: [dm.id, "dm-test-second"], price: 100, vipEnabled: false, carCount: 2,
      publicWindowStartsAt: new Date(Date.now() - 3600000).toISOString(), grabEndsAt: new Date(Date.now() + 3600000).toISOString(),
      carpoolEndsAt: "2030-11-01T10:00:00+08:00", roles: state.scripts[0].characters.map(({ name, summary }) => ({ name, summary })) });
    assert.equal(published.statusCode, 200, published.body);
    const session = published.json();
    const templateRole = await post("/api/orders", { sessionId: session.id, carGroupId: session.carGroups[0].id,
      userId: state.users[0].id, selectedRoleId: session.roles[0].id, dmId: dm.id, dmRoleId: "api-npc" });
    assert.equal(templateRole.statusCode, 400, "session templates cannot replace actual car seats");
    assert.equal((await store.load()).dmBookings.length, 0);
    const responses = await Promise.all(session.carGroups.map((car: any, index: number) => post("/api/orders", {
      sessionId: session.id, carGroupId: car.id, userId: state.users[index].id,
      selectedRoleId: car.roles[0].id, dmId: dm.id, dmRoleId: "api-npc"
    })));
    assert.deepEqual(responses.map((response) => response.statusCode).sort(), [200, 400]);
    const successful = responses.find((response) => response.statusCode === 200)!.json();
    const paid = await post(`/api/orders/${successful.order.id}/pay`, { userId: successful.order.userId });
    assert.equal(paid.statusCode, 200, paid.body);
  } finally { await app.close(); }
});
