import type { DmSettings, DmSlot } from "../../types";

export interface DmCalendarCommitment {
  id: string; dmId: string; sessionTitle?: string; startsAt: string; endsAt: string;
  date: string; slot?: DmSlot; status: "fixed" | "held" | "confirmed";
  roleName?: string;
}

export function getDmCalendarCommitments(settings: DmSettings, now = new Date()): DmCalendarCommitment[] {
  const bookings = settings.bookings
    .filter(item => item.status === "confirmed" || (item.status === "held" && new Date(item.expiresAt || "").getTime() > now.getTime()))
    .map(item => ({
      id: item.id, dmId: item.dmId, sessionTitle: item.sessionTitle,
      startsAt: item.startsAt, endsAt: item.endsAt,
      date: item.date || new Date(new Date(item.startsAt).getTime() + 8 * 3600000).toISOString().slice(0, 10),
      slot: item.slot, status: item.status as "held" | "confirmed", roleName: item.roleName
    }));
  return [...bookings, ...(settings.legacyAssignments || []).map(item => ({ ...item }))];
}

export function getDmMonthlyUsage(settings: DmSettings, dmId: string, month: string, now = new Date()): number {
  const usage = settings.monthlyUsage?.find(item => item.dmId === dmId && item.month === month);
  return usage?.count ?? getDmCalendarCommitments(settings, now).filter(item => item.dmId === dmId && item.date.startsWith(`${month}-`)).length;
}

function monthParts(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return { year, monthNumber };
}

/** A Sunday-first grid containing only dates from the chosen month. */
export function createMonthCalendar(month: string): Array<string | null> {
  const { year, monthNumber } = monthParts(month);
  const weekday = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const length = Math.ceil((weekday + count) / 7) * 7;
  return Array.from({ length }, (_, index) => {
    const day = index - weekday + 1;
    return day < 1 || day > count ? null : `${month}-${String(day).padStart(2, "0")}`;
  });
}

export function applyDmWeeklyPlan(input: {
  month: string;
  fromDate: string;
  draft: Readonly<Record<string, readonly DmSlot[]>>;
  workdays: readonly number[];
  slots: readonly DmSlot[];
  occupied: ReadonlyArray<Pick<DmCalendarCommitment, "date" | "slot">>;
}) {
  const days: Record<string, DmSlot[]> = {};
  let retainedSlots = 0;
  createMonthCalendar(input.month).forEach((date, index) => {
    if (!date) return;
    const editable = date >= input.fromDate;
    const existing = editable ? (input.workdays.includes(index % 7) ? input.slots : []) : (input.draft[date] || []);
    const slots = new Set(existing);
    for (const occupied of input.occupied) {
      if (occupied.date !== date || !occupied.slot || slots.has(occupied.slot)) continue;
      slots.add(occupied.slot);
      if (editable) retainedSlots++;
    }
    if (slots.size) days[date] = [...slots];
  });
  return { days, retainedSlots };
}

export function shiftMonth(month: string, offset: number) {
  const { year, monthNumber } = monthParts(month);
  const date = new Date(Date.UTC(year, monthNumber - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}
