import { defineStore } from "pinia";
import { api } from "../lib/api";
import type { ChatSummary, CommunityActivity, ProfileData } from "../types";

import { USER_ID_KEY, TOKEN_KEY, saveSession, clearSession, onSessionChange, sessionSnapshot, isCurrentSession } from "../lib/session";

const defineAppStore = defineStore("app", {
  state: () => ({
    currentUserId: (uni.getStorageSync(USER_ID_KEY) as string) || "",
    token: (uni.getStorageSync(TOKEN_KEY) as string) || "",
    profile: null as ProfileData | null,
    profileRevision: 0,
    chats: [] as ChatSummary[],
    communityActivities: [] as CommunityActivity[],
    loading: false
  }),
  getters: {
    isLoggedIn: (state) => !!state.currentUserId && !!state.token
  },
  actions: {
    setSession(token: string, profile: ProfileData) {
      saveSession(token, profile.id);
      this.profile = profile;
    },
    async loginWithPassword(username: string, password: string) {
      const result = await api.passwordLogin({ username, password });
      this.setSession(result.token, result.user);
      await this.refreshProfile();
    },
    logout() {
      // Capture/send the old token before local invalidation. Never retry revocation.
      if (this.token) void api.logout().catch(() => undefined);
      clearSession();
    },
    resetSessionState() {
      const session = sessionSnapshot();
      this.currentUserId = session.userId;
      this.token = session.token;
      this.profile = null; this.chats = []; this.communityActivities = []; this.loading = false;
      uni.removeTabBarBadge({ index: 2, fail: () => undefined });
    },
    ensureLogin() {
      if (!this.isLoggedIn) {
        uni.navigateTo({ url: "/pages/login/index" });
        return false;
      }
      return true;
    },
    async refreshProfile() {
      if (!this.currentUserId) return;
      const session = sessionSnapshot();
      const revision = this.profileRevision;
      this.loading = true;
      try {
        const [profile, communityActivities] = await Promise.all([api.getProfile(this.currentUserId), api.listCommunityActivities(this.currentUserId)]);
        if (!isCurrentSession(session) || revision !== this.profileRevision) return;
        this.profile = profile;
        this.chats = this.profile.chats;
        this.communityActivities = communityActivities;
        this.syncMessageBadge();
      } finally {
        if (isCurrentSession(session)) this.loading = false;
      }
    },
    async saveProfile(changes: Omit<Parameters<typeof api.updateProfile>[0], 'userId'>) {
      const session = sessionSnapshot();
      const revision = ++this.profileRevision;
      const profile = await api.updateProfile({ ...changes, userId: this.currentUserId });
      if (isCurrentSession(session) && revision === this.profileRevision) {
        this.profile = profile;
        // Also invalidate reads that started while this save was in flight.
        this.profileRevision++;
      }
    },
    async refreshChats() {
      if (!this.currentUserId) return;
      const session = sessionSnapshot();
      const chats = await api.listChats(this.currentUserId);
      if (!isCurrentSession(session)) return;
      this.chats = chats;
      this.syncMessageBadge();
    },
    async refreshCommunityActivities() {
      if (!this.currentUserId) return;
      const session = sessionSnapshot();
      const activities = await api.listCommunityActivities(this.currentUserId);
      if (!isCurrentSession(session)) return;
      this.communityActivities = activities;
      this.syncMessageBadge();
    },
    syncMessageBadge() {
      const unreadCount = this.chats.reduce((count, chat) => count + chat.unreadCount, 0) + this.communityActivities.filter((activity) => !activity.readAt).length;
      if (unreadCount > 0) {
        uni.setTabBarBadge({ index: 2, text: unreadCount > 99 ? "99+" : String(unreadCount), fail: () => undefined });
        return;
      }
      uni.removeTabBarBadge({ index: 2, fail: () => undefined });
    }
  }
});

const boundStores = new WeakSet<object>();
export function useAppStore() {
  const store = defineAppStore();
  if (!boundStores.has(store)) {
    boundStores.add(store);
    onSessionChange(() => store.resetSessionState());
  }
  return store;
}
