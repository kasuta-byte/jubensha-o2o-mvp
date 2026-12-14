import assert from "node:assert/strict";
import test from "node:test";
import { createSeedState } from "../src/seed.js";
import { JubenService } from "../src/services.js";

function scene() {
  const state = createSeedState();
  state.sessions = [];
  state.carGroups = [];
  state.orders = [];
  state.locks = [];
  state.dms.push({ ...state.dms[0], id: "dm-second", userId: "user-second-dm", name: "第二位DM" });
  state.dmScriptConfigs = [{ id: "config-test", merchantId: "merchant-mist", scriptId: "script-qian-dao-1", durationMinutes: 720,
    roles: [{ id: "npc-guide", name: "引路人", summary: "由DM演绎" }],
    capabilities: state.dms.map((dm) => ({ dmId: dm.id, roleIds: ["npc-guide"] })) }];
  state.dmMonthlyPlans = state.dms.map((dm) => ({ id: `plan-${dm.id}`, dmId: dm.id, month: "2099-09", maxBookings: 10,
    days: [{ date: "2099-09-06", slots: ["noon", "evening"] }, { date: "2099-09-07", slots: ["noon", "evening"] }] }));
  state.dmBookings = [];
  const service = new JubenService(state);
  const input = { operatorUserId: "user-merchant", scriptId: "script-qian-dao-1", storeId: "store-mist", dmSelectionMode: "leader" as const,
    date: "2099-09-06", slot: "noon" as const, dmCandidateIds: ["dm-river", "dm-second"], price: 268, vipEnabled: false,
    publicWindowStartsAt: "2000-01-01T00:00:00+08:00", grabEndsAt: "2099-09-05T12:00:00+08:00", carpoolEndsAt: "2099-09-06T11:00:00+08:00",
    roles: [{ name: "玩家甲", summary: "玩家角色" }, { name: "玩家乙", summary: "玩家角色" }] };
  return { state, service, input };
}

test("leader publish snapshots store time and duration without occupying a DM or player seat", () => {
  const { state, service, input } = scene();
  const session = service.publishSession({ ...input, carCount: 2 });
  assert.equal(session.dmId, undefined);
  assert.equal(session.startsAt, "2099-09-06T04:00:00.000Z");
  assert.equal(session.endsAt, "2099-09-06T16:00:00.000Z");
  assert.equal(session.durationMinutes, 720);
  assert.equal(session.dmRating, 0);
  assert.equal(session.carGroups.length, 2);
  assert.equal(session.carGroups[0].roles.length, 2);
  assert.equal(state.dmBookings.length, 0);
});

test("first buyer must select DM and NPC before a joint hold is created", () => {
  const { state, service, input } = scene();
  const session = service.publishSession(input);
  const car = session.carGroups[0];
  assert.throws(() => service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: "user-aurora", roleId: car.roles[0].id }), /选择.*DM|DM.*选择/);
  assert.equal(state.orders.length, 0);
  const { lock, order } = service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: "user-aurora", roleId: car.roles[0].id, dmId: "dm-river", dmRoleId: "npc-guide" });
  assert.equal(state.dmBookings[0].orderId, order.id);
  assert.equal(state.dmBookings[0].status, "held");
  assert.equal(state.dmBookings[0].expiresAt, lock.expiresAt);
  assert.throws(() => service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: "user-caden", roleId: car.roles[1].id, dmId: "dm-second", dmRoleId: "npc-guide" }), /首位|占用|锁定/);
  assert.equal(state.orders.length, 1);
});

test("payment confirms DM and leader while followers cannot replace the DM", () => {
  const { state, service, input } = scene();
  const session = service.publishSession(input);
  const car = session.carGroups[0];
  const first = service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: "user-aurora", roleId: car.roles[0].id, dmId: "dm-river", dmRoleId: "npc-guide" });
  service.payOrder({ orderId: first.order.id, userId: "user-aurora" });
  assert.equal(state.dmBookings[0].status, "confirmed");
  assert.equal(state.carGroups[0].leaderUserId, "user-aurora");
  assert.equal(service.getSessionDetail(session.id, "user-aurora").carGroups[0].dmBooking?.dmName, state.dms[0].name);
  state.carGroups[0].grabEndsAt = "2000-01-01T00:00:00Z";
  assert.throws(() => service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: "user-caden", roleId: car.roles[1].id, dmId: "dm-second", dmRoleId: "npc-guide" }), /DM.*不能|不能.*DM|不可.*DM/);
  service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: "user-caden", roleId: car.roles[1].id });
  assert.equal(state.dmBookings.length, 1);
});

test("release gives back DM and first buyer claim", () => {
  const { state, service, input } = scene();
  const session = service.publishSession(input);
  const car = session.carGroups[0];
  const first = service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: "user-aurora", roleId: car.roles[0].id, dmId: "dm-river", dmRoleId: "npc-guide" });
  service.releaseLock({ lockId: first.lock.id, userId: "user-aurora" });
  assert.equal(state.dmBookings[0].status, "released");
  service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: "user-caden", roleId: car.roles[1].id, dmId: "dm-river", dmRoleId: "npc-guide" });
  assert.equal(state.dmBookings[1].status, "held");
});

test("merchant settings include platform scripts and validate capability input atomically", () => {
  const { state, service } = scene();
  assert.ok(service.getDmSettings("user-merchant").scripts.some((script) => script.id === "script-qian-dao-1"));
  const before = structuredClone(state.dmScriptConfigs);
  assert.throws(() => service.saveDmScriptConfig({ operatorUserId: "user-merchant", scriptId: "script-qian-dao-1", durationMinutes: 600,
    roles: [{ id: "npc-new", name: "新NPC", summary: "简介" }], capabilities: [{ dmId: "dm-river", roleIds: ["unknown"] }] }), /角色|NPC/);
  assert.deepEqual(state.dmScriptConfigs, before);
});

test("editing one store's DM capabilities preserves capabilities assigned at another store", () => {
  const { state, service, input } = scene();
  const store = state.stores.find(item => item.id === input.storeId)!;
  state.stores.push({ ...store, id: "other-owned-store" });
  state.dms.find(item => item.id === "dm-second")!.residentStoreId = "other-owned-store";
  const config = service.saveDmScriptConfig({
    operatorUserId: input.operatorUserId, storeId: input.storeId, scriptId: input.scriptId,
    durationMinutes: 720, roles: state.dmScriptConfigs[0].roles, capabilities: []
  });
  assert.deepEqual(config.capabilities, [{ dmId: "dm-second", roleIds: ["npc-guide"] }]);
  assert.throws(() => service.saveDmScriptConfig({
    operatorUserId: input.operatorUserId, storeId: input.storeId, scriptId: input.scriptId,
    durationMinutes: 720, roles: config.roles, capabilities: config.capabilities
  }), /当前门店/);
});

test("monthly absence and zero quota are readable availability reasons", () => {
  const { state, service } = scene();
  state.dmMonthlyPlans[0].maxBookings = 0;
  state.dmMonthlyPlans[1].days = [];
  const options = service.getMerchantDmAvailability({ operatorUserId: "user-merchant", scriptId: "script-qian-dao-1", storeId: "store-mist", date: "2099-09-06", slot: "noon" });
  assert.equal(options.candidates[0].available, false);
  assert.match(options.candidates[0].reason!, /上限|额度/);
  assert.equal(options.candidates[1].available, false);
  assert.match(options.candidates[1].reason!, /排班|时段/);
});

test("store time and script duration affect future publish only", () => {
  const { state, service, input } = scene();
  const existing = service.publishSession(input);
  service.saveDmStoreSettings({ operatorUserId: "user-merchant", storeId: "store-mist", noonStartsAt: "11:30", eveningStartsAt: "18:30" });
  service.saveDmScriptConfig({ operatorUserId: "user-merchant", scriptId: input.scriptId, durationMinutes: 600, roles: state.dmScriptConfigs[0].roles, capabilities: state.dmScriptConfigs[0].capabilities });
  const next = service.publishSession({ ...input, date: "2099-09-07" });
  assert.equal(existing.startsAt, "2099-09-06T04:00:00.000Z");
  assert.equal(existing.durationMinutes, 720);
  assert.equal(next.startsAt, "2099-09-07T03:30:00.000Z");
  assert.equal(next.endsAt, "2099-09-07T13:30:00.000Z");
});

test("monthly edits cannot remove held availability or lower quota below valid bookings", () => {
  const { state, service, input } = scene();
  const session = service.publishSession(input);
  const car = session.carGroups[0];
  service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: "user-aurora", roleId: car.roles[0].id, dmId: "dm-river", dmRoleId: "npc-guide" });
  const plan = structuredClone(state.dmMonthlyPlans[0]);
  assert.throws(() => service.saveDmMonthlyPlan({ ...plan, operatorUserId: "user-merchant", maxBookings: 0 }), /上限.*有效预约/);
  assert.throws(() => service.saveDmMonthlyPlan({ ...plan, operatorUserId: "user-merchant", days: [] }), /预约.*不能移除/);
  assert.deepEqual(state.dmMonthlyPlans[0], plan);
  const updated = service.saveDmMonthlyPlan({ ...plan, operatorUserId: "user-merchant", maxBookings: 1 });
  assert.equal(updated.maxBookings, 1);
});

test("active DM capability cannot be removed and NPC names preserve historical booking snapshots", () => {
  const { state, service, input } = scene();
  const session = service.publishSession(input);
  const car = session.carGroups[0];
  const held = service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: "user-aurora", roleId: car.roles[0].id, dmId: "dm-river", dmRoleId: "npc-guide" });
  service.payOrder({ orderId: held.order.id, userId: "user-aurora" });
  const config = structuredClone(state.dmScriptConfigs[0]);
  assert.throws(() => service.saveDmScriptConfig({ ...config, operatorUserId: "user-merchant", capabilities: [] }), /有效预约/);
  service.saveDmScriptConfig({ ...config, operatorUserId: "user-merchant", roles: [{ ...config.roles[0], name: "新版引路人" }] });
  assert.equal(state.dmBookings[0].roleName, "引路人");
});

test("overlap blocks same DM across cars while interval endpoints may abut", () => {
  const { service, input } = scene();
  const session = service.publishSession({ ...input, slot: "evening", carCount: 2 });
  const first = session.carGroups[0];
  service.lockRole({ sessionId: session.id, carGroupId: first.id, userId: "user-aurora", roleId: first.roles[0].id, dmId: "dm-river", dmRoleId: "npc-guide" });
  const second = session.carGroups[1];
  assert.throws(() => service.lockRole({ sessionId: session.id, carGroupId: second.id, userId: "user-caden", roleId: second.roles[0].id, dmId: "dm-river", dmRoleId: "npc-guide" }), /时间冲突/);
  const noon = service.getMerchantDmAvailability({ operatorUserId: "user-merchant", scriptId: input.scriptId, storeId: input.storeId, date: "2099-09-07", slot: "noon" });
  assert.equal(noon.candidates[0].available, true);
});

test("expired holds release DM and client clock cannot extend or expire new-mode holds", () => {
  const { state, service, input } = scene();
  const session = service.publishSession(input);
  const car = session.carGroups[0];
  const held = service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: "user-aurora", roleId: car.roles[0].id, dmId: "dm-river", dmRoleId: "npc-guide", nowIso: "2099-09-01T00:00:00Z" });
  assert.ok(Math.abs(new Date(held.lock.expiresAt).getTime() - Date.now() - 600_000) < 5_000);
  service.getSessionDetail(session.id, "user-aurora", "2199-01-01T00:00:00Z");
  assert.equal(state.dmBookings[0].status, "held");
  state.locks[0].expiresAt = "2000-01-01T00:00:00Z";
  state.dmBookings[0].expiresAt = state.locks[0].expiresAt;
  assert.throws(() => service.payOrder({ orderId: held.order.id, userId: "user-aurora", nowIso: "1999-01-01T00:00:00Z" }), /超时/);
  assert.equal(state.dmBookings[0].status, "released");
  assert.equal(service.getCarDmOptions(car.id, "user-caden").candidates[0].monthlyUsed, 0);
});

test("new-mode assigned DM may cancel only its own car and merchant cancellation releases holds", () => {
  const { state, service, input } = scene();
  const session = service.publishSession({ ...input, carCount: 2 });
  const car = session.carGroups[0];
  const held = service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: "user-aurora", roleId: car.roles[0].id, dmId: "dm-river", dmRoleId: "npc-guide" });
  service.payOrder({ orderId: held.order.id, userId: "user-aurora" });
  state.carGroups.forEach((group) => { group.carpoolEndsAt = "2000-01-01T00:00:00Z"; });
  assert.throws(() => service.cancelSession({ sessionId: session.id, operatorUserId: "user-dm" }), /权限/);
  assert.throws(() => service.cancelCarGroup({ carGroupId: session.carGroups[1].id, operatorUserId: "user-dm" }), /权限/);
  service.cancelCarGroup({ carGroupId: car.id, operatorUserId: "user-dm" });
  assert.equal(state.dmBookings[0].status, "released");
  service.cancelSession({ sessionId: session.id, operatorUserId: "user-merchant" });
  assert.equal(state.sessions[0].status, "cancelled");
});

test("car options report its held booking in monthly usage", () => {
  const { service, input } = scene();
  const session = service.publishSession(input);
  const car = session.carGroups[0];
  service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: "user-aurora", roleId: car.roles[0].id, dmId: "dm-river", dmRoleId: "npc-guide" });
  assert.equal(service.getCarDmOptions(car.id, "user-aurora").candidates[0].monthlyUsed, 1);
});

test("new-mode views and cancellation ignore injected client clock", () => {
  const { state, service, input } = scene();
  const session = service.publishSession(input);
  const car = session.carGroups[0];
  const held = service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: "user-aurora", roleId: car.roles[0].id, dmId: "dm-river", dmRoleId: "npc-guide" });
  service.payOrder({ orderId: held.order.id, userId: "user-aurora", nowIso: "2199-01-01T00:00:00Z" });
  const view = service.getSessionDetail(session.id, "user-aurora", "2199-01-01T00:00:00Z");
  assert.equal(view.carGroups[0].status, "private_inviting");
  assert.throws(() => service.cancelCarGroup({ carGroupId: car.id, operatorUserId: "user-dm", nowIso: "2199-01-01T00:00:00Z" }), /截止前/);
  assert.equal(state.dmBookings[0].status, "confirmed");
});

test("new-mode DM workbench lists assigned cars without unrelated car orders", () => {
  const { state, service, input } = scene();
  const session = service.publishSession({ ...input, carCount: 2 });
  for (const [index, car] of session.carGroups.entries()) {
    const held = service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: index ? "user-caden" : "user-aurora", roleId: car.roles[0].id, dmId: index ? "dm-second" : "dm-river", dmRoleId: "npc-guide" });
    service.payOrder({ orderId: held.order.id, userId: held.order.userId });
  }
  const workbench = service.getDmWorkbench("user-dm");
  assert.equal(workbench.sessions.length, 1);
  assert.equal(workbench.sessions[0].carGroups.length, 1);
  assert.equal(workbench.orders.length, 1);
  assert.equal(workbench.orders[0].carGroupId, state.carGroups[0].id);
});

test("cross-month overlap counts booking in the local start month and permits exact endpoints", () => {
  const { state, service, input } = scene();
  state.dmMonthlyPlans.forEach((plan) => { plan.days.push({ date: "2099-09-30", slots: ["evening"] }); });
  state.dmMonthlyPlans.push({ id: "oct-river", dmId: "dm-river", month: "2099-10", maxBookings: 2, days: [{ date: "2099-10-01", slots: ["noon"] }] });
  const session = service.publishSession({ ...input, date: "2099-09-30", slot: "evening" });
  const car = session.carGroups[0];
  const held = service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: "user-aurora", roleId: car.roles[0].id, dmId: "dm-river", dmRoleId: "npc-guide" });
  service.payOrder({ orderId: held.order.id, userId: "user-aurora" });
  const query = { operatorUserId: "user-merchant", scriptId: input.scriptId, storeId: input.storeId, date: "2099-10-01", slot: "noon" as const };
  service.saveDmStoreSettings({ operatorUserId: "user-merchant", storeId: input.storeId, noonStartsAt: "05:59", eveningStartsAt: "18:00" });
  const overlapping = service.getMerchantDmAvailability(query).candidates[0];
  assert.equal(overlapping.monthlyUsed, 0);
  assert.equal(overlapping.available, false);
  assert.match(overlapping.reason!, /时间冲突/);
  service.saveDmStoreSettings({ operatorUserId: "user-merchant", storeId: input.storeId, noonStartsAt: "06:00", eveningStartsAt: "18:00" });
  assert.equal(service.getMerchantDmAvailability(query).candidates[0].available, true);
});

test("legacy future fixed DM sessions block interval and consume quota without data rewrite", () => {
  const { state, service, input } = scene();
  const legacy = service.publishSession({ ...input, dmSelectionMode: "fixed", dmId: "dm-river", startsAt: "2099-09-06T18:00:00+08:00" });
  const before = structuredClone(state.sessions[0]);
  const options = service.getMerchantDmAvailability({ operatorUserId: "user-merchant", scriptId: input.scriptId, storeId: input.storeId, date: "2099-09-06", slot: "evening" });
  assert.equal(options.candidates[0].monthlyUsed, 1);
  assert.equal(options.candidates[0].available, false);
  assert.match(options.candidates[0].reason!, /时间冲突/);
  assert.deepEqual(state.sessions[0], before);
  assert.equal(state.dmBookings.length, 0);
  service.cancelSession({ sessionId: legacy.id, operatorUserId: "user-dm" });
  assert.equal(service.getMerchantDmAvailability({ operatorUserId: "user-merchant", scriptId: input.scriptId, storeId: input.storeId, date: "2099-09-06", slot: "evening" }).candidates[0].monthlyUsed, 0);
});

test("finished confirmed bookings retain monthly quota and canceled cars give it back", () => {
  const { state, service, input } = scene();
  state.dmMonthlyPlans[0].maxBookings = 1;
  const session = service.publishSession(input);
  const car = session.carGroups[0];
  const held = service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: "user-aurora", roleId: car.roles[0].id, dmId: "dm-river", dmRoleId: "npc-guide" });
  service.payOrder({ orderId: held.order.id, userId: "user-aurora" });
  state.sessions[0].status = "finished";
  state.orders[0].status = "completed";
  const query = { operatorUserId: "user-merchant", scriptId: input.scriptId, storeId: input.storeId, date: "2099-09-07", slot: "noon" as const };
  const used = service.getMerchantDmAvailability(query).candidates[0];
  assert.equal(used.monthlyUsed, 1);
  assert.match(used.reason!, /上限/);
  service.cancelSession({ sessionId: session.id, operatorUserId: "user-merchant" });
  assert.equal(service.getMerchantDmAvailability(query).candidates[0].monthlyUsed, 0);
});

test("publication rejects duplicate, foreign and insufficient free candidate pools", () => {
  const { state, service, input } = scene();
  assert.throws(() => service.publishSession({ ...input, dmCandidateIds: ["dm-river", "dm-river"] }), /不重复/);
  assert.throws(() => service.publishSession({ ...input, dmCandidateIds: ["missing"] }), /候选DM/);
  assert.throws(() => service.publishSession({ ...input, carCount: 3 }), /不足/);
  assert.equal(state.sessions.length, 0);
  assert.equal(state.dmBookings.length, 0);
});

test("new booking can select only the published candidate pool and configured NPC combinations", () => {
  const { state, service, input } = scene();
  const session = service.publishSession({ ...input, dmCandidateIds: ["dm-river"] });
  const car = session.carGroups[0];
  assert.equal(service.getCarDmOptions(car.id, "user-aurora").candidates.length, 1);
  assert.throws(() => service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: "user-aurora", roleId: car.roles[0].id, dmId: "dm-second", dmRoleId: "npc-guide" }), /候选池/);
  assert.throws(() => service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: "user-aurora", roleId: car.roles[0].id, dmId: "dm-river", dmRoleId: car.roles[0].id }), /NPC/);
  assert.equal(state.orders.length, 0);
  assert.equal(state.dmBookings.length, 0);
});

test("DM account missing a profile cannot manage unassigned leader-mode session", () => {
  const { state, service, input } = scene();
  state.users.push({ ...state.users.find((user) => user.id === "user-dm")!, id: "dm-without-profile", dmId: undefined });
  const session = service.publishSession(input);
  assert.throws(() => service.cancelSession({ sessionId: session.id, operatorUserId: "dm-without-profile" }), /权限/);
  assert.equal(state.sessions[0].status, "public_grabbing");
});

for (const status of ["held", "confirmed"] as const) {
  test(`new fixed publication rejects overlap with ${status} leader DM booking`, () => {
    const { state, service, input } = scene();
    const leader = service.publishSession(input);
    const car = leader.carGroups[0];
    const held = service.lockRole({ sessionId: leader.id, carGroupId: car.id, userId: "user-aurora", roleId: car.roles[0].id, dmId: "dm-river", dmRoleId: "npc-guide" });
    if (status === "confirmed") service.payOrder({ orderId: held.order.id, userId: "user-aurora" });
    assert.throws(() => service.publishSession({ ...input, dmSelectionMode: "fixed", dmId: "dm-river", startsAt: leader.startsAt }), /时间冲突/);
    assert.equal(state.sessions.length, 1);
    assert.equal(state.dmBookings[0].status, status);
  });
}

test("new fixed publications reject existing fixed overlap and allow abutting endpoints", () => {
  const { state, service, input } = scene();
  const fixedInput = { ...input, dmSelectionMode: "fixed" as const, dmId: "dm-river", startsAt: "2099-09-06T12:00:00+08:00" };
  const first = service.publishSession(fixedInput);
  assert.throws(() => service.publishSession({ ...fixedInput, startsAt: "2099-09-06T23:59:00+08:00" }), /时间冲突/);
  assert.equal(state.sessions.length, 1);
  service.publishSession({ ...fixedInput, startsAt: "2099-09-07T00:00:00+08:00" });
  assert.equal(state.sessions.length, 2);
  assert.ok(service.getSessionDetail(first.id));
});

test("leader payment revalidates interval against a fixed commitment introduced after the hold", () => {
  const { state, service, input } = scene();
  const leader = service.publishSession(input);
  const car = leader.carGroups[0];
  const held = service.lockRole({ sessionId: leader.id, carGroupId: car.id, userId: "user-aurora", roleId: car.roles[0].id, dmId: "dm-river", dmRoleId: "npc-guide" });
  // Represents a legacy write that arrived after the buyer acquired the hold.
  state.sessions.push({ ...structuredClone(state.sessions[0]), id: "legacy-race", dmSelectionMode: "fixed", dmId: "dm-river" });
  assert.throws(() => service.payOrder({ orderId: held.order.id, userId: "user-aurora" }), /时间冲突/);
  assert.equal(state.dmBookings[0].status, "held");
  assert.equal(state.orders[0].status, "pending_payment");
  assert.equal(state.locks[0].status, "locked");
  assert.equal(state.carGroups[0].leaderUserId, undefined);
});

test("fixed payment revalidates against a new-mode hold introduced after its own role lock", () => {
  const { state, service, input } = scene();
  const fixed = service.publishSession({ ...input, dmSelectionMode: "fixed", dmId: "dm-river", startsAt: "2099-09-06T12:00:00+08:00" });
  const car = fixed.carGroups[0];
  const held = service.lockRole({ sessionId: fixed.id, carGroupId: car.id, userId: "user-aurora", roleId: car.roles[0].id });
  state.sessions.push({ ...structuredClone(state.sessions[0]), id: "leader-race", dmSelectionMode: "leader", dmId: undefined, endsAt: "2099-09-06T16:00:00.000Z", durationMinutes: 720, slot: "noon", dmCandidateIds: ["dm-river"] });
  state.carGroups.push({ ...structuredClone(state.carGroups[0]), id: "leader-race-car", sessionId: "leader-race" });
  state.orders.push({ ...structuredClone(state.orders[0]), id: "race-order", carGroupId: "leader-race-car", sessionId: "leader-race", userId: "user-caden" });
  state.dmBookings.push({ id: "race-booking", dmId: "dm-river", carGroupId: "leader-race-car", orderId: "race-order", dmRoleId: "npc-guide", roleName: "引路人", roleSummary: "简介", startsAt: fixed.startsAt, endsAt: "2099-09-06T16:00:00.000Z", status: "held", expiresAt: new Date(Date.now() + 600_000).toISOString() });
  assert.throws(() => service.payOrder({ orderId: held.order.id, userId: "user-aurora" }), /时间冲突/);
  assert.equal(state.orders[0].status, "pending_payment");
  assert.equal(state.locks[0].status, "locked");
});

test("every explicitly selected publication candidate must be available even when enough others are free", () => {
  const { state, service, input } = scene();
  state.dmMonthlyPlans[1].maxBookings = 0;
  assert.throws(() => service.publishSession({ ...input, carCount: 1 }), /第二位DM.*上限/);
  assert.equal(state.sessions.length, 0);
  assert.equal(state.carGroups.length, 0);
  assert.equal(state.dmBookings.length, 0);
  assert.equal(service.publishSession({ ...input, dmCandidateIds: ["dm-river"] }).dmCandidateIds?.length, 1);
});

test("script configuration rejects duplicate trimmed NPC names before any mutation", () => {
  const { state, service, input } = scene();
  const before = structuredClone(state.dmScriptConfigs);
  assert.throws(() => service.saveDmScriptConfig({ operatorUserId: "user-merchant", scriptId: input.scriptId, durationMinutes: 600,
    roles: [{ id: "npc-narrator-a", name: "旁白", summary: "甲" }, { id: "npc-narrator-b", name: " 旁白 ", summary: "乙" }],
    capabilities: [{ dmId: "dm-river", roleIds: ["npc-narrator-a", "npc-narrator-b"] }] }), /角色名称.*重复/);
  assert.deepEqual(state.dmScriptConfigs, before);
});

test("leader-mode hold rejects session template player role ID without creating any reservation", () => {
  const { state, service, input } = scene();
  const session = service.publishSession(input);
  const car = session.carGroups[0];
  assert.throws(() => service.lockRole({ sessionId: session.id, carGroupId: car.id, userId: "user-aurora", roleId: session.roles[0].id, dmId: "dm-river", dmRoleId: "npc-guide" }), /角色不存在/);
  assert.equal(state.orders.length, 0);
  assert.equal(state.locks.length, 0);
  assert.equal(state.dmBookings.length, 0);
  assert.equal(state.carGroups[0].roles.filter((role) => role.lockedByLockId || role.claimedByOrderId).length, 0);
});

test("DM settings project legacy fixed assignments and usage matching availability quota", () => {
  const { state, service, input } = scene();
  const fixed = service.publishSession({ ...input, dmSelectionMode: "fixed", dmId: "dm-river", startsAt: "2099-09-06T18:00:00+08:00" });
  const before = structuredClone(state);
  const settings = service.getDmSettings("user-merchant");
  assert.deepEqual(settings.legacyAssignments, [{ id: fixed.id, dmId: "dm-river", sessionTitle: fixed.title,
    startsAt: fixed.startsAt, endsAt: "2099-09-06T22:00:00.000Z", date: "2099-09-06", slot: "evening", status: "fixed" }]);
  const options = service.getMerchantDmAvailability({ operatorUserId: "user-merchant", scriptId: input.scriptId, storeId: input.storeId, date: "2099-09-07", slot: "noon" });
  assert.equal(settings.monthlyUsage.find((entry) => entry.dmId === "dm-river" && entry.month === "2099-09")?.count, options.candidates[0].monthlyUsed);
  assert.equal(options.candidates[0].monthlyUsed, 1);
  assert.equal(settings.bookings.length, 0);
  assert.deepEqual(state, before);
});

test("DM settings monthly usage counts valid holds and finished confirmations and removes canceled assignments", () => {
  const { state, service, input } = scene();
  const fixed = service.publishSession({ ...input, dmSelectionMode: "fixed", dmId: "dm-river", startsAt: "2099-09-06T12:00:00+08:00" });
  const leader = service.publishSession({ ...input, date: "2099-09-07" });
  const car = leader.carGroups[0];
  const held = service.lockRole({ sessionId: leader.id, carGroupId: car.id, userId: "user-aurora", roleId: car.roles[0].id, dmId: "dm-second", dmRoleId: "npc-guide" });
  const usage = () => service.getDmSettings("user-merchant").monthlyUsage;
  assert.equal(usage().find((entry) => entry.dmId === "dm-second" && entry.month === "2099-09")?.count, 1);
  service.payOrder({ orderId: held.order.id, userId: "user-aurora" });
  state.sessions.find((entry) => entry.id === leader.id)!.status = "finished";
  state.orders[0].status = "completed";
  assert.equal(usage().find((entry) => entry.dmId === "dm-second" && entry.month === "2099-09")?.count, 1);
  service.cancelSession({ sessionId: fixed.id, operatorUserId: "user-merchant" });
  const settings = service.getDmSettings("user-merchant");
  assert.equal(settings.legacyAssignments.length, 0);
  assert.equal(settings.monthlyUsage.some((entry) => entry.dmId === "dm-river"), false);
});
