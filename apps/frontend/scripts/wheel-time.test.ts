import assert from "node:assert/strict";
import test from "node:test";
import { createWheelDateOptions, createWheelTimeOptions, roundUpToQuarterHour, serializeWheelDateTime, validatePublishTimeOrder } from "../src/lib/wheel-time";

test("rounds device time up to the next quarter hour", () => {
  const value = roundUpToQuarterHour(new Date("2026-09-03T10:07:00+08:00"));
  assert.equal(value.getHours(), 10);
  assert.equal(value.getMinutes(), 15);
});

test("serializes a wheel selection using local date and time", () => {
  const value = serializeWheelDateTime({ date: "2026-09-05", hour: 20, minute: 15 });
  assert.equal(value, "2026-09-05T20:15:00+08:00");
});

test("validates publish time order and creates quarter-hour options", () => {
  assert.deepEqual(createWheelTimeOptions().map((entry) => entry.value), [0, 15, 30, 45]);
  assert.deepEqual(validatePublishTimeOrder({
    startsAt: "2026-09-05T20:00:00+08:00",
    vipWindowStartsAt: "2026-09-05T10:00:00+08:00",
    publicWindowStartsAt: "2026-09-05T11:00:00+08:00",
    grabEndsAt: "2026-09-05T17:00:00+08:00",
    carpoolEndsAt: "2026-09-05T19:00:00+08:00",
    now: new Date("2026-09-03T10:00:00+08:00")
  }), []);
});

test("date wheel extends beyond its initial range to include the selected scene and windows", () => {
  const now = new Date("2026-10-14T10:00:00+08:00");
  const original = createWheelDateOptions(90, now);
  assert.equal(original.at(-1)?.value, "2027-01-12");
  const dates = createWheelDateOptions(90, now, ["2027-03-01", "2027-03-01T08:00:00+08:00", "2027-03-03T17:00:00+08:00"]);
  assert.ok(dates.some(item => item.value === "2027-03-01"));
  assert.equal(dates.at(-1)?.value, "2027-03-03");
});

test("editing only the minute keeps a future window on its selected date", () => {
  const windowDate = "2027-03-01";
  const dates = createWheelDateOptions(90, new Date("2026-10-14T10:00:00+08:00"), [windowDate]);
  const selectedDateIndex = Math.max(0, dates.findIndex(item => item.value === windowDate));
  const edited = serializeWheelDateTime({ date: dates[selectedDateIndex].value, hour: 8, minute: 15 });
  assert.equal(edited, "2027-03-01T08:15:00+08:00");
});

test("covering an earlier saved window retains today's label and the default future range", () => {
  const dates = createWheelDateOptions(90, new Date("2026-10-14T10:00:00+08:00"), ["2026-10-13T23:00:00+08:00"]);
  assert.equal(dates[0].value, "2026-10-13");
  assert.equal(dates.find(item => item.value === "2026-10-14")?.label, "今天");
  assert.equal(dates.at(-1)?.value, "2027-01-12");
});
