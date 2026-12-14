import type { FriendUser } from "../types";

export type SuggestionReason = "mutual_friend" | "same_session" | "similar_taste";
export type FriendSuggestion = Pick<FriendUser, "id" | "nickname" | "avatarUrl"> & {
  reasons: SuggestionReason[];
};
