import assert from "node:assert/strict";
import test from "node:test";
import { applyDmWeeklyPlan, createMonthCalendar, getDmCalendarCommitments, getDmMonthlyUsage, shiftMonth } from "../src/pages/merchant/dm-calendar";
import type { DmSettings } from "../src/types";

test("October 2026 starts on Thursday and preserves every real date", () => {
  const days = createMonthCalendar("2026-10");
  assert.equal(days.length, 35);
  assert.deepEqual(days.slice(0, 4), [null, null, null, null]);
  assert.equal(days[4], "2026-10-01");
  assert.equal(days.filter(Boolean).length, 31);
  assert.equal(days[34], "2026-10-31");
});

test("calendar uses leap-year February without leaking adjacent months", () => {
  const days = createMonthCalendar("2028-02");
  assert.equal(days.filter(Boolean).length, 29);
  assert.equal(days.filter(Boolean).at(-1), "2028-02-29");
  assert.equal(days.length % 7, 0);
  assert.equal(createMonthCalendar("2027-02").filter(Boolean).length, 28);
});

test("month navigation crosses year boundaries", () => {
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2027-01", -1), "2026-12");
});

function schedulingSettings(): DmSettings {
  const confirmed = { id: "new-1", dmId: "dm-1", carGroupId: "car-1", orderId: "order-1", dmRoleId: "npc-1", roleName: "船长", roleSummary: "守护港口", startsAt: "2026-10-16T04:00:00Z", endsAt: "2026-10-16T16:00:00Z", date: "2026-10-16", slot: "noon" as const, status: "confirmed" as const, sessionTitle: "新排班场次" };
  return {
    stores: [], scripts: [], dms: [], configs: [], plans: [],
    bookings: [confirmed, { ...confirmed, id: "expired", status: "held", expiresAt: "2026-10-14T01:00:00Z" }, { ...confirmed, id: "released", status: "released" }, { ...confirmed, id: "pending", status: "held", expiresAt: "2026-10-14T03:00:00Z" }],
    legacyAssignments: [{ id: "fixed-1", dmId: "dm-1", sessionTitle: "旧固定 DM 场次", startsAt: "2026-10-15T10:00:00Z", endsAt: "2026-10-15T22:00:00Z", date: "2026-10-15", slot: "evening", status: "fixed" }]
  };
}

test("calendar occupancy includes fixed scenes and excludes expired or released holds", () => {
  const commitments = getDmCalendarCommitments(schedulingSettings(), new Date("2026-10-14T02:00:00Z"));
  assert.deepEqual(commitments.map(item => item.id).sort(), ["fixed-1", "new-1", "pending"]);
  const fixed = commitments.find(item => item.status === "fixed")!;
  assert.equal(fixed.date, "2026-10-15");
  assert.equal(fixed.slot, "evening");
  assert.equal(fixed.roleName, undefined, "legacy assignment must not invent an NPC role");
});

test("monthly quota uses server usage and falls back to all visible commitments", () => {
  const settings = schedulingSettings();
  const now = new Date("2026-10-14T02:00:00Z");
  assert.equal(getDmMonthlyUsage(settings, "dm-1", "2026-10", now), 3);
  assert.equal(getDmMonthlyUsage(settings, "dm-2", "2026-10", now), 0);
  assert.equal(getDmMonthlyUsage(settings, "dm-1", "2026-11", now), 0);
  settings.monthlyUsage = [{ dmId: "dm-1", month: "2026-10", count: 7 }];
  assert.equal(getDmMonthlyUsage(settings, "dm-1", "2026-10", now), 7);
});

test("the weekly shortcut fills current and future dates in the selected month only", () => {
  const draft = { "2026-11-02": ["evening"] as const, "2026-11-09": ["evening"] as const, "2026-11-08": ["noon"] as const };
  const result = applyDmWeeklyPlan({
    month: "2026-11", fromDate: "2026-11-08", draft,
    workdays: [1], slots: ["noon"], occupied: []
  });
  assert.deepEqual(result.days, {
    "2026-11-02": ["evening"], "2026-11-09": ["noon"], "2026-11-16": ["noon"],
    "2026-11-23": ["noon"], "2026-11-30": ["noon"]
  });
  assert.equal(result.retainedSlots, 0);
  assert.deepEqual(draft["2026-11-09"], ["evening"]);
});

test("a fully resting week keeps every occupied slot required by monthly validation", () => {
  const result = applyDmWeeklyPlan({
    month: "2026-11", fromDate: "2026-11-08", draft: {}, workdays: [], slots: ["noon"],
    occupied: [
      { date: "2026-11-07", slot: "noon" },
      { date: "2026-11-08", slot: "evening" },
      { date: "2026-11-08", slot: "evening" },
      { date: "2026-12-01", slot: "noon" }
    ]
  });
  assert.deepEqual(result.days, { "2026-11-07": ["noon"], "2026-11-08": ["evening"] });
  assert.equal(result.retainedSlots, 1);
});
