import { defineStore } from "pinia";
import { api } from "../lib/api";
import type { ChatSummary, CommunityActivity, ProfileData } from "../types";

const USER_ID_KEY = "jubensha.currentUserId";
const TOKEN_KEY = "jubensha.token";

export const useAppStore = defineStore("app", {
  state: () => ({
    currentUserId: (uni.getStorageSync(USER_ID_KEY) as string) || "",
    token: (uni.getStorageSync(TOKEN_KEY) as string) || "",
    profile: null as ProfileData | null,
    chats: [] as ChatSummary[],
    communityActivities: [] as CommunityActivity[],
    loading: false
  }),
  getters: {
    isLoggedIn: (state) => !!state.currentUserId
  },
  actions: {
    setSession(token: string, profile: ProfileData) {
      this.token = token;
      this.currentUserId = profile.id;
      this.profile = profile;
      uni.setStorageSync(TOKEN_KEY, token);
      uni.setStorageSync(USER_ID_KEY, profile.id);
    },
    async loginWithPassword(username: string, password: string) {
      const result = await api.passwordLogin({ username, password });
      this.setSession(result.token, result.user);
      await this.refreshProfile();
    },
    async loginWithSms(phone: string, code: string) {
      const result = await api.smsLogin({ phone, code });
      this.setSession(result.token, result.user);
      await this.refreshProfile();
    },
    async register(payload: { username: string; password: string; phone: string; nickname: string }) {
      const result = await api.register(payload);
      this.setSession(result.token, result.user);
      await this.refreshProfile();
    },
    logout() {
      this.currentUserId = "";
      this.token = "";
      this.profile = null;
      this.chats = [];
      this.communityActivities = [];
      uni.removeStorageSync(TOKEN_KEY);
      uni.removeStorageSync(USER_ID_KEY);
      uni.removeTabBarBadge({ index: 2 });
    },
    ensureLogin() {
      if (!this.currentUserId) {
        uni.navigateTo({ url: "/pages/login/index" });
        return false;
      }
      return true;
    },
    async refreshProfile() {
      if (!this.currentUserId) return;
      this.loading = true;
      try {
        const [profile, communityActivities] = await Promise.all([api.getProfile(this.currentUserId), api.listCommunityActivities(this.currentUserId)]);
        this.profile = profile;
        this.chats = this.profile.chats;
        this.communityActivities = communityActivities;
        this.syncMessageBadge();
      } finally {
        this.loading = false;
      }
    },
    async refreshChats() {
      if (!this.currentUserId) return;
      this.chats = await api.listChats(this.currentUserId);
      this.syncMessageBadge();
    },
    async refreshCommunityActivities() {
      if (!this.currentUserId) return;
      this.communityActivities = await api.listCommunityActivities(this.currentUserId);
      this.syncMessageBadge();
    },
    syncMessageBadge() {
      const unreadCount = this.chats.reduce((count, chat) => count + chat.unreadCount, 0) + this.communityActivities.filter((activity) => !activity.readAt).length;
      if (unreadCount > 0) {
        uni.setTabBarBadge({ index: 2, text: unreadCount > 99 ? "99+" : String(unreadCount) });
        return;
      }
      uni.removeTabBarBadge({ index: 2 });
    }
  }
});
