import type { RuntimeState } from "./types.js";
import { registrationLookup } from "./registrations.js";

type SuggestionReason = "mutual_friend" | "same_session" | "similar_taste";
type FriendSuggestion = {
  id: string;
  nickname: string;
  avatarUrl?: string;
  reasons: SuggestionReason[];
};

function completedTogether(orders: RuntimeState["orders"], userId: string) {
  // A session can run several tables. Older orders may have no car group on either side.
  const tables = new Map<string, Set<string | undefined>>();
  for (const order of orders) {
    if (order.userId !== userId || order.status !== "completed") continue;
    const groups = tables.get(order.sessionId) ?? new Set<string | undefined>();
    groups.add(order.carGroupId);
    tables.set(order.sessionId, groups);
  }
  const players = new Set<string>();
  for (const order of orders) {
    if (order.status === "completed" && tables.get(order.sessionId)?.has(order.carGroupId)) {
      players.add(order.userId);
    }
  }
  return players;
}

export function suggestFriends(state: RuntimeState, userId: string): FriendSuggestion[] {
  const players = state.users.filter(user => user.publicProfileEnabled !== false && user.roles.includes("player"));
  const viewer = players.find(user => user.id === userId);
  if (!viewer) return [];

  const excluded = new Set([userId]);
  function excludePair(a: string, b: string) {
    if (a === userId) excluded.add(b);
    if (b === userId) excluded.add(a);
  }
  const blocks = new Map<string, Set<string>>();
  for (const { blockerUserId, blockedUserId } of state.userBlocks) {
    excludePair(blockerUserId, blockedUserId);
    const blocked = blocks.get(blockerUserId) ?? new Set<string>();
    blocked.add(blockedUserId);
    blocks.set(blockerUserId, blocked);
  }
  // Suppress every prior request or friendship, even after rejection or deletion.
  for (const request of state.friendRequests) excludePair(request.requesterUserId, request.recipientUserId);
  const publicIds = new Set(players.map(user => user.id));
  function isPublicPair(a: string, b: string) {
    return publicIds.has(a) && publicIds.has(b) && !blocks.get(a)?.has(b) && !blocks.get(b)?.has(a);
  }
  const friends = new Set<string>();
  for (const { userAId: a, userBId: b, deletedAt } of state.friendships) {
    if (a !== userId && b !== userId) continue;
    excludePair(a, b);
    if (!deletedAt && isPublicPair(a, b)) friends.add(a === userId ? b : a);
  }
  const mutuals = new Set<string>();
  for (const { userAId: a, userBId: b, deletedAt } of state.friendships) {
    if (deletedAt || !isPublicPair(a, b)) continue;
    if (friends.has(a)) mutuals.add(b);
    if (friends.has(b)) mutuals.add(a);
  }

  const lookup = registrationLookup(state);
  const tablemates = completedTogether(state.orders.filter(order => order.status === "completed" && lookup(order)), userId);
  const types = new Set(viewer.preferredScriptTypes?.filter(type => type.trim()));
  const results: FriendSuggestion[] = [];
  for (const { id, nickname, avatarUrl, preferredScriptTypes } of players) {
    if (excluded.has(id)) continue;
    const reasons: SuggestionReason[] = [];
    if (tablemates.has(id)) reasons.push("same_session");
    if (mutuals.has(id)) reasons.push("mutual_friend");
    if (preferredScriptTypes?.some(type => types.has(type))) reasons.push("similar_taste");
    if (reasons.length) results.push({ id, nickname, avatarUrl, reasons });
  }
  return results.sort((a, b) =>
    b.reasons.length - a.reasons.length ||
    Number(tablemates.has(b.id)) - Number(tablemates.has(a.id)) ||
    Number(mutuals.has(b.id)) - Number(mutuals.has(a.id)) ||
    a.id.localeCompare(b.id)
  ).slice(0, 6);
}
