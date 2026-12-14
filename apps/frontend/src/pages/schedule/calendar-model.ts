import type { DmCalendarData, DmCalendarEntry, DmSlot } from "../../types";
export { createMonthCalendar, shiftMonth } from "../merchant/dm-calendar";

export interface CalendarDayDm {
  dm: DmCalendarData["dms"][number];
  storeName: string;
  slots: DmSlot[];
  commitments: DmCalendarEntry[];
}

export function calendarToday(now = new Date()): string {
  return new Date(now.getTime() + 8 * 3600000).toISOString().slice(0, 10);
}

export function formatCalendarTime(iso: string): string {
  return new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(5, 16).replace("T", " ");
}

/** Daily display only: actual booking eligibility remains owned by the API. */
export function projectCalendarDay(data: DmCalendarData, date: string, filters: { storeId?: string; dmId?: string } = {}, now = Date.now()): CalendarDayDm[] {
  const start = Date.parse(`${date}T00:00:00+08:00`), end = start + 86400000;
  return data.dms.filter(dm => (!filters.storeId || dm.storeId === filters.storeId) && (!filters.dmId || dm.id === filters.dmId)).map(dm => {
    const plan = data.plans.find(item => item.dmId === dm.id && item.month === date.slice(0, 7));
    const slots = plan?.days.find(day => day.date === date)?.slots || [];
    const commitments = data.commitments.filter(item => item.dmId === dm.id
      && (!filters.storeId || item.storeId === filters.storeId)
      && Date.parse(item.startsAt) < end && Date.parse(item.endsAt) > start
      && (item.status !== "held" || Date.parse(item.expiresAt || "") > now))
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    return { dm, storeName: data.stores.find(store => store.id === dm.storeId)?.name || "", slots, commitments };
  }).filter(row => row.slots.length || row.commitments.length);
}
