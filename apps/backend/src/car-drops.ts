import type { DmScheduling } from "./dm-scheduling.js";
import type { CarGroup, CarGroupView, RuntimeState, Session, SessionView } from "./types.js";

export interface DropRequest {
  sessionId: string;
  operatorUserId: string;
  expectedCarCount: number;
  scope: "public" | "targeted";
  recipientIds?: string[];
}

export function canReceiveDrop(car: CarGroup, userId?: string) {
  return car.dropScope !== "targeted" || !!userId && !!car.dropRecipientIds?.includes(userId);
}

export function withinDropPeriod(session: Session | SessionView, now: Date) {
  return session.dmSelectionMode === "leader" && !!session.dmCandidateIds?.length &&
    !["draft", "in_progress", "registration_closed", "cancelled", "finished"].includes(session.status) &&
    now.getTime() < Date.parse(session.carpoolEndsAt) && now.getTime() < Date.parse(session.startsAt);
}

export function hasSeat(state: RuntimeState, sessionId: string, userId: string) {
  return state.orders.some(order => order.userId === userId && order.sessionId === sessionId &&
    ["pending_payment", "paid", "completed"].includes(order.status));
}

// Only use the viewer's visible cars here: the watch button must not disclose private releases.
// An already released public car can reopen after its leader's temporary hold expires.
export function canWatchPublicDrop(view: SessionView) {
  const active = view.carGroups.filter(car => car.status !== "cancelled");
  return (view.carGroups.length < 20 && active.length < new Set(view.dmCandidateIds).size) ||
    active.some(car => car.dropScope === "public" && !car.leaderUserId);
}

// An extra car must not consume the last DM needed by an already listed, unassigned car.
export function checkDropCapacity(scheduling: DmScheduling, session: Session, cars: CarGroup[], now: Date) {
  const unassigned = cars.filter(car => car.status !== "cancelled" && !scheduling.activeCarBooking(car.id, now)).length;
  const free = scheduling.sessionOptions(session).candidates.filter(candidate => candidate.available);
  if (free.length < unassigned + 1) throw new Error("可用 DM 不足，请检查原场次候选 DM 的排班、冲突和月接车上限");
}

export function dropAudience(state: RuntimeState, session: Session, input: DropRequest) {
  const ids = input.recipientIds ?? [];
  if (input.scope === "public") {
    if (ids.length) throw new Error("公开放车无需指定玩家");
    return [];
  }
  if (input.scope !== "targeted" || ids.length < session.roles.length || ids.length > 50 || new Set(ids).size !== ids.length) {
    throw new Error(`定向放车需选择 ${session.roles.length} 至 50 位不同的玩家`);
  }
  const players = new Set(state.users.filter(user => user.roles.includes("player")).map(user => user.id));
  if (ids.some(id => !players.has(id) || id === input.operatorUserId || hasSeat(state, session.id, id) ||
    state.userBlocks.some(block => (block.blockerUserId === id && block.blockedUserId === input.operatorUserId) ||
      (block.blockedUserId === id && block.blockerUserId === input.operatorUserId)))) {
    throw new Error("名单中有已报名或不可邀请的玩家，请检查后重试");
  }
  return [...ids];
}

// A public watch covers empty cars. Named recipients also need a way back after their leader pays.
export function availableDrops(scheduling: DmScheduling, view: SessionView, now: Date) {
  if (!withinDropPeriod(view, now) || !view.currentUserCanGrab) return [];
  let freeDm: boolean | undefined;
  function eligible(car: CarGroupView) {
    if (!car.dropScope || !car.currentUserCanEnter || !car.remainingSeats || !car.availableRoleCount) return false;
    if (car.leaderUserId) return car.dropScope === "targeted" && car.dmBooking?.status === "confirmed";
    if (car.dmBooking || car.remainingSeats !== car.capacity) return false;
    if (freeDm === undefined) {
      try {
        freeDm = scheduling.sessionOptions(view).candidates.some(dm => dm.available);
      } catch {
        // A removed script configuration must not break other search results.
        freeDm = false;
      }
    }
    return freeDm;
  }
  return view.carGroups.filter(eligible).map(car => ({
    carGroupId: car.id, carNumber: car.carNumber, scope: car.dropScope!, remainingSeats: car.remainingSeats,
    empty: !car.leaderUserId, releasedAt: car.createdAt
  })).sort((a, b) => Date.parse(b.releasedAt) - Date.parse(a.releasedAt) || b.carNumber - a.carNumber);
}
