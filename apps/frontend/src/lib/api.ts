import type {
  DmAvailabilityOptions, DmSettings, DmScriptConfig, DmMonthlyPlan, DmCalendarData,
  ChatThread,
  ChatSummary,
  CommunityComment,
  CommunityActivity,
  MyCommunityActivityFeed,
  MyCommunityActivityKind,
  CommunityFeed,
  CommunityLocation,
  NearbyStoresFeed,
  CommunityPost,
  CommunityPostDetail,
  CarInvitationRecord,
  CarGroupCandidate,
  CarGroupCard,
  DropAlert,
  OrderGuides,
  CreateScriptPayload,
  DmDetail,
  DirectChatView,
  DirectMessage,
  FriendRequestView,
  FriendUser,
  InvitableSession,
  AuthResponse,
  HomeFeed,
  MerchantWorkbench,
  OrderRecord,
  RoleLock,
  MyInvitationRecord,
  PublishSessionPayload,
  ProfileData,
  PublicProfileData,
  FriendLookupUser,
  RateScriptPayload,
  ScriptDetail,
  SearchResult,
  SearchType,
  ScriptCatalogResponse,
  SessionCard,
  StoreDetail,
  StoreMembershipLevel,
  StoreMembershipWorkbench
} from "../types";

import { sessionSnapshot, isCurrentSession, clearSession } from './session';
import { apiBaseUrl, normalizeMedia } from './cloud-runtime';
import type { ScriptRankingQuery, ScriptRankingResponse } from './script-rankings';
import type { FriendSuggestion } from './friend-suggestions';

const BASE_URL = apiBaseUrl(import.meta.env.VITE_API_BASE_URL);

function resolveMediaUrl(url: string) {
  return url.startsWith("/") ? `${BASE_URL}${url}` : url;
}

function querySuffix(query: Record<string, string | number | undefined>) {
  const encoded = Object.entries(query).filter(([, value]) => value !== undefined && value !== "")
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`).join('&');
  return encoded ? `?${encoded}` : '';
}

function request<T>(options: UniNamespace.RequestOptions) {
  const session = sessionSnapshot();
  const publicRequest = options.url === "/api/auth/password";
  return new Promise<T>((resolve, reject) => {
    uni.request({
      timeout: 12000,
      ...options,
      url: `${BASE_URL}${options.url}`,
      header: { ...options.header, ...(!publicRequest && session.token ? { Authorization: `Bearer ${session.token}` } : {}) },
      success: (response) => {
        if (!isCurrentSession(session)) { reject(new Error("账号已切换，请重新操作")); return; }
        if (response.statusCode === 401 && !publicRequest) clearSession(session, true);
        if (response.statusCode && response.statusCode >= 400) {
          const message = (response.data as { message?: string })?.message ?? "请求失败";
          reject(new Error(message));
          return;
        }
        resolve(normalizeMedia(response.data as T, BASE_URL));
      },
      fail: (error) => reject(error)
    });
  });
}

function upload(url: string, filePath: string, preservePath = false) {
  const session = sessionSnapshot();
  return new Promise<{ url: string }>((resolve, reject) => {
    uni.uploadFile({ url: BASE_URL + url, filePath, name: "file", header: session.token ? { Authorization: 'Bearer ' + session.token } : {}, success: response => {
      if (!isCurrentSession(session)) { reject(new Error("账号已切换，请重新操作")); return; }
      if (response.statusCode === 401) clearSession(session, true);
      if (response.statusCode >= 400) { reject(new Error("图片上传失败，请检查登录状态或网络")); return; }
      try { const data = JSON.parse(response.data); if (!data.url) throw new Error("图片响应无效"); resolve({ url: preservePath ? data.url : resolveMediaUrl(data.url) }); }
      catch (error) { reject(error); }
    }, fail: reject });
  });
}

export const api = {
  getDmCalendar(userId: string, month: string, view: "merchant" | "dm") {
    return request<DmCalendarData>({ url: `/api/workbench/dm-calendar?userId=${encodeURIComponent(userId)}&month=${encodeURIComponent(month)}&view=${view}`, method: "GET" });
  },
  getDmSettings(userId: string) {
    return request<DmSettings>({ url: `/api/workbench/merchant/dm-settings?userId=${encodeURIComponent(userId)}`, method: "GET" });
  },
  getStoreMemberships(userId: string, storeId: string, accountId?: string) {
    return request<StoreMembershipWorkbench>({ url: `/api/workbench/merchant/memberships${querySuffix({ userId, storeId, accountId })}`, method: "GET" });
  },
  saveStoreMembershipLevel(payload: Omit<StoreMembershipLevel, "id"> & { operatorUserId: string; levelId?: string }) {
    return request<StoreMembershipLevel>({ url: "/api/workbench/merchant/memberships/levels", method: "POST", data: payload });
  },
  assignStoreMembership(payload: { operatorUserId: string; storeId: string; targetUserId: string; levelId: string | null }) {
    return request({ url: "/api/workbench/merchant/memberships/assign", method: "POST", data: payload });
  },
  saveStoreLocation(payload: { operatorUserId: string; storeId: string; latitude: number; longitude: number; address: string; city: string }) {
    return request<StoreDetail>({ url: "/api/workbench/merchant/store-location", method: "POST", data: payload });
  },
  saveDmStoreSettings(payload: { operatorUserId: string; storeId: string; noonStartsAt: string; eveningStartsAt: string }) {
    return request({ url: "/api/workbench/merchant/dm-settings/store", method: "POST", data: payload });
  },
  saveDmScriptConfig(payload: Omit<DmScriptConfig, "id" | "merchantId"> & { operatorUserId: string; storeId?: string }) {
    return request<DmScriptConfig>({ url: "/api/workbench/merchant/dm-settings/script", method: "POST", data: payload });
  },
  saveDmMonthlyPlan(payload: Omit<DmMonthlyPlan, "id"> & { operatorUserId: string }) {
    return request<DmMonthlyPlan>({ url: "/api/workbench/merchant/dm-settings/plan", method: "POST", data: payload });
  },
  getMerchantDmAvailability(payload: { operatorUserId: string; scriptId: string; storeId: string; date: string; slot: "noon" | "evening" }) {
    return request<DmAvailabilityOptions>({ url: "/api/workbench/merchant/dm-availability", method: "POST", data: payload });
  },
  getCarDmOptions(carGroupId: string, userId: string) {
    return request<DmAvailabilityOptions>({ url: `/api/car-groups/${encodeURIComponent(carGroupId)}/dm-options?userId=${encodeURIComponent(userId)}`, method: "GET" });
  },
  passwordLogin(payload: { username: string; password: string }) {
    return request<AuthResponse>({
      url: "/api/auth/password",
      method: "POST",
      data: payload
    });
  },
  logout() { return request<{ ok: boolean }>({ url: "/api/auth/logout", method: "POST", data: {} }); },
  getRealtimeToken(userId: string) {
    return request<{ token: string }>({ url: `/api/realtime/token?userId=${encodeURIComponent(userId)}`, method: "GET" });
  },
  getRealtimeSubscriptionToken(userId: string, channel: string) {
    return request<{ token: string }>({ url: `/api/realtime/subscription-token?userId=${encodeURIComponent(userId)}&channel=${encodeURIComponent(channel)}`, method: "GET" });
  },
  getHome(userId?: string) {
    const query = userId ? `?userId=${encodeURIComponent(userId)}` : "";
    return request<HomeFeed>({ url: `/api/home${query}`, method: "GET" });
  },
  listSessions(type: "grab" | "carpool", sort = "popularity", userId?: string) {
    const userQuery = userId ? `&userId=${encodeURIComponent(userId)}` : "";
    return request<SessionCard[]>({ url: `/api/sessions?type=${type}&sort=${sort}&direction=desc${userQuery}`, method: "GET" });
  },
  search(keyword: string, type: SearchType, options: { availableOnly?: boolean; userId?: string } = {}) {
    const availability = options.availableOnly === true ? "&availableOnly=true" : "";
    const account = options.userId ? `&userId=${encodeURIComponent(options.userId)}` : "";
    return request<SearchResult[]>({
      url: `/api/search?keyword=${encodeURIComponent(keyword)}&type=${type}${availability}${account}`,
      method: "GET"
    });
  },
  browseDiscovery(keyword: string, type: SearchType) {
    return request<SearchResult[]>({
      url: `/api/discovery${querySuffix({ keyword, type })}`,
      method: "GET"
    });
  },
  getConnection() {
    return request<{ ip: string; checkedAt: string }>({ url: "/api/me/connection", method: "GET" });
  },
  getScriptRankings(query: ScriptRankingQuery) {
    return request<ScriptRankingResponse>({ url: `/api/scripts/rankings${querySuffix({ ...query })}`, method: "GET" });
  },
  listScripts(query: { keyword?: string; type?: string; page?: number; pageSize?: number } = {}) {
    const suffix = querySuffix(query);
    return request<ScriptCatalogResponse>({ url: `/api/scripts${suffix}`, method: "GET" });
  },
  getDetail(type: "script" | "store" | "dm", id: string) {
    const url = type === "script" ? `/api/scripts/${id}` : type === "store" ? `/api/stores/${id}` : `/api/dms/${id}`;
    return request<ScriptDetail | StoreDetail | DmDetail>({ url, method: "GET" });
  },
  getScriptDetail(id: string) {
    return request<ScriptDetail>({ url: `/api/scripts/${encodeURIComponent(id)}`, method: "GET" });
  },
  getOrderGuides(orderId: string, userId: string) {
    return request<OrderGuides>({ url: `/api/orders/${encodeURIComponent(orderId)}/guides?userId=${encodeURIComponent(userId)}`, method: "GET" });
  },
  setDropWatch(sessionId: string, userId: string, enabled: boolean) {
    return request<{ enabled: boolean }>({ url: `/api/sessions/${encodeURIComponent(sessionId)}/drop-watch`, method: "POST", data: { userId, enabled } });
  },
  listDropAlerts(userId: string) {
    return request<{ items: DropAlert[]; refreshAfterMs?: number }>({ url: `/api/drop-alerts?userId=${encodeURIComponent(userId)}`, method: "GET" });
  },
  releaseDrop(sessionId: string, data: { operatorUserId: string; expectedCarCount: number; scope: "public" | "targeted"; recipientIds?: string[] }) {
    return request<CarGroupCard>({ url: `/api/workbench/merchant/sessions/${encodeURIComponent(sessionId)}/drops`, method: "POST", data });
  },
  getOrderSession(sessionId: string, userId?: string) {
    const query = userId ? `?userId=${encodeURIComponent(userId)}` : "";
    return request<SessionCard & { script?: ScriptDetail; store?: StoreDetail; dm?: DmDetail }>({
      url: `/api/orders/session/${sessionId}${query}`,
      method: "GET"
    });
  },
  createOrder(payload: { sessionId: string; userId: string; selectedRoleId?: string }) {
    return request<OrderRecord>({
      url: "/api/orders",
      method: "POST",
      data: payload
    });
  },
  createCarGroupOrder(payload: { sessionId: string; carGroupId: string; userId: string; selectedRoleId: string; nowIso?: string; dmId?: string; dmRoleId?: string }) {
    return request<{ order: OrderRecord; lock: RoleLock }>({ url: "/api/orders", method: "POST", data: payload });
  },
  releaseOrderLock(lockId: string, userId: string) {
    return request<RoleLock>({ url: `/api/locks/${encodeURIComponent(lockId)}?userId=${encodeURIComponent(userId)}`, method: "DELETE", data: {} });
  },
  payOrder(orderId: string, userId: string) {
    return request<{ order: OrderRecord; chat?: ChatThread }>({ url: `/api/orders/${encodeURIComponent(orderId)}/pay`, method: "POST", data: { userId } });
  },
  selectGrabRole(orderId: string, payload: { roleId: string; userId: string }) {
    return request<OrderRecord>({
      url: `/api/orders/${orderId}/select-role`,
      method: "POST",
      data: payload
    });
  },
  completeOrder(orderId: string) {
    return request<{ id: string; roleName: string; prompt: string }>({
      url: `/api/orders/${orderId}/complete`,
      method: "POST",
      data: {}
    });
  },
  listChats(userId: string) {
    return request<ChatSummary[]>({ url: `/api/chats?userId=${userId}`, method: "GET" });
  },
  getChat(chatId: string, userId: string) {
    return request<ChatThread>({ url: `/api/chats/${chatId}?userId=${userId}`, method: "GET" });
  },
  switchIdentity(chatId: string, payload: { userId: string; mode: "self" | "role" }) {
    return request({
      url: `/api/chats/${chatId}/identity`,
      method: "POST",
      data: payload
    });
  },
  markChatRead(chatId: string, userId: string) {
    return request<{ chatId: string; userId: string; lastReadAt: string }>({
      url: `/api/chats/${chatId}/read`,
      method: "POST",
      data: { userId }
    });
  },
  sendMessage(chatId: string, payload: { userId: string; content: string }) {
    return request({
      url: `/api/chats/${chatId}/messages`,
      method: "POST",
      data: payload
    });
  },
  getProfile(userId: string) {
    return request<ProfileData>({ url: `/api/me/${userId}`, method: "GET" });
  },
  updateProfile(payload: { userId: string; nickname?: string; avatarUrl?: string; gender?: ProfileData["gender"] | null; birthday?: string | null; backgroundImageUrl?: string | null; signature?: string; city?: string; preferredScriptTypes?: string[]; preferredEmotions?: string[]; preferredArea?: string; maxDistanceKm?: number; acceptLastMinuteCarpool?: boolean; preferVipSessions?: boolean; publicProfileEnabled?: boolean; notificationPreferences?: Record<string, boolean> }) {
    return request<ProfileData>({ url: "/api/profile", method: "PATCH" as unknown as UniNamespace.RequestOptions["method"], data: payload });
  },
  uploadProfileAvatar(userId: string, filePath: string) {
    return upload(`/api/profile/avatar?userId=${encodeURIComponent(userId)}`, filePath);
  },
  uploadProfileBackground(userId: string, filePath: string) {
    return upload(`/api/profile/avatar?userId=${encodeURIComponent(userId)}`, filePath, true);
  },
  getPublicProfile(userId: string, viewerUserId?: string) {
    const query = viewerUserId ? `?viewerUserId=${encodeURIComponent(viewerUserId)}` : "";
    return request<PublicProfileData>({ url: `/api/users/${encodeURIComponent(userId)}/public-profile${query}`, method: "GET" });
  },
  getFriendStatus(viewerUserId: string, targetUserId: string) {
    return request<{ status: string }>({ url: `/api/users/${encodeURIComponent(targetUserId)}/friend-status?viewerUserId=${encodeURIComponent(viewerUserId)}`, method: "GET" });
  },
  createFriendRequest(payload: { requesterUserId: string; recipientUserId: string; reason: string; source: "profile" | "community" | "same_session" }) {
    return request<FriendRequestView>({ url: "/api/friends/requests", method: "POST", data: payload });
  },
  listFriendRequests(userId: string) { return request<FriendRequestView[]>({ url: `/api/friends/requests?userId=${encodeURIComponent(userId)}`, method: "GET" }); },
  acceptFriendRequest(requestId: string, userId: string) { return request<FriendRequestView>({ url: `/api/friends/requests/${encodeURIComponent(requestId)}/accept`, method: "POST", data: { userId } }); },
  rejectFriendRequest(requestId: string, userId: string) { return request<FriendRequestView>({ url: `/api/friends/requests/${encodeURIComponent(requestId)}/reject`, method: "POST", data: { userId } }); },
  listFriendSuggestions(userId: string) {
    return request<FriendSuggestion[]>({ url: `/api/friends/suggestions?userId=${encodeURIComponent(userId)}`, method: "GET" });
  },
  listFriends(userId: string) { return request<FriendUser[]>({ url: `/api/friends?userId=${encodeURIComponent(userId)}`, method: "GET" }); },
  lookupFriend(username: string, viewerUserId: string) {
    return request<{ user: FriendLookupUser | null }>({ url: `/api/friends/lookup${querySuffix({ username, viewerUserId })}`, method: "GET" });
  },
  deleteFriend(targetUserId: string, requesterUserId: string) { return request<{ ok: boolean }>({ url: `/api/friends/${encodeURIComponent(targetUserId)}?requesterUserId=${encodeURIComponent(requesterUserId)}`, method: "DELETE" }); },
  blockUser(targetUserId: string, blockerUserId: string) { return request<{ ok: boolean }>({ url: `/api/friends/${encodeURIComponent(targetUserId)}/block`, method: "POST", data: { blockerUserId } }); },
  listInvitableSessions(friendUserId: string, inviterUserId: string) { return request<InvitableSession[]>({ url: `/api/friends/${encodeURIComponent(friendUserId)}/invitable-sessions?inviterUserId=${encodeURIComponent(inviterUserId)}`, method: "GET" }); },
  inviteFriendToSession(friendUserId: string, payload: { inviterUserId: string; carGroupId: string; roleId?: string }) { return request({ url: `/api/friends/${encodeURIComponent(friendUserId)}/invite`, method: "POST", data: payload }); },
  listSameSessionPlayers(sessionId: string, userId: string) { return request<FriendUser[]>({ url: `/api/sessions/${encodeURIComponent(sessionId)}/players?userId=${encodeURIComponent(userId)}`, method: "GET" }); },
  listDirectChats(userId: string) { return request<DirectChatView[]>({ url: `/api/direct-chats?userId=${encodeURIComponent(userId)}`, method: "GET" }); },
  getDirectChat(chatId: string, userId: string) { return request<DirectChatView>({ url: `/api/direct-chats/${encodeURIComponent(chatId)}?userId=${encodeURIComponent(userId)}`, method: "GET" }); },
  createDirectChat(userId: string, targetUserId: string) { return request<DirectChatView>({ url: "/api/direct-chats", method: "POST", data: { userId, targetUserId } }); },
  sendDirectMessage(chatId: string, payload: { userId: string; content: string }) { return request<DirectMessage>({ url: `/api/direct-chats/${encodeURIComponent(chatId)}/messages`, method: "POST", data: payload }); },
  getMerchantWorkbench(userId: string) {
    return request<MerchantWorkbench>({ url: `/api/workbench/merchant?userId=${userId}`, method: "GET" });
  },
  publishMerchantSession(payload: PublishSessionPayload) {
    return request<SessionCard>({
      url: "/api/workbench/merchant/sessions",
      method: "POST",
      data: payload
    });
  },
  updateCarAccess(carGroupId: string, operatorUserId: string, accessMode: "public" | "friends_first") {
    return request<CarGroupCard>({ url: `/api/car-groups/${encodeURIComponent(carGroupId)}/access`, method: "PUT", data: { operatorUserId, accessMode } });
  },
  createInvitation(carGroupId: string, payload: { inviterUserId: string; inviteeUserId: string; nowIso?: string }) {
    return request<CarInvitationRecord>({ url: `/api/car-groups/${carGroupId}/invitations`, method: "POST", data: payload });
  },
  listCarGroupInvitations(carGroupId: string, userId: string) {
    return request<CarInvitationRecord[]>({ url: `/api/car-groups/${carGroupId}/invitations?userId=${encodeURIComponent(userId)}`, method: "GET" });
  },
  listCarGroupCandidates(carGroupId: string, userId: string) {
    return request<CarGroupCandidate[]>({ url: `/api/car-groups/${carGroupId}/candidates?userId=${encodeURIComponent(userId)}`, method: "GET" });
  },
  listMyInvitations(userId: string) {
    return request<MyInvitationRecord[]>({ url: `/api/invitations?userId=${encodeURIComponent(userId)}`, method: "GET" });
  },
  acceptInvitation(invitationId: string, payload: { userId: string; nowIso?: string }) {
    return request<CarInvitationRecord>({ url: `/api/invitations/${invitationId}/accept`, method: "POST", data: payload });
  },
  rejectInvitation(invitationId: string, userId: string) {
    return request<CarInvitationRecord>({ url: `/api/invitations/${invitationId}/reject`, method: "POST", data: { userId } });
  },
  revokeInvitation(invitationId: string, userId: string) {
    return request<CarInvitationRecord>({ url: `/api/invitations/${invitationId}?userId=${encodeURIComponent(userId)}`, method: "DELETE" });
  },
  cancelCarGroup(carGroupId: string, payload: { operatorUserId: string; nowIso?: string }) {
    return request({ url: `/api/car-groups/${carGroupId}/cancel`, method: "POST", data: payload });
  },
  createMerchantScript(payload: CreateScriptPayload) {
    return request<ScriptDetail>({
      url: "/api/workbench/merchant/scripts",
      method: "POST",
      data: payload
    });
  },
  rateScript(scriptId: string, payload: RateScriptPayload) {
    return request<ScriptDetail>({
      url: `/api/scripts/${scriptId}/reviews`,
      method: "POST",
      data: payload
    });
  },
  listCommunityCities() {
    return request<string[]>({ url: "/api/community/cities", method: "GET" });
  },
  listNearbyStores(query: { latitude: number; longitude: number; radiusKm?: number; page?: number; pageSize?: number }) {
    return request<NearbyStoresFeed>({ url: `/api/stores/nearby${querySuffix(query)}`, method: "GET" });
  },
  listCommunityPosts(query: { channel?: "local" | "script"; city?: string; keyword?: string; page?: number; pageSize?: number; userId?: string; latitude?: number; longitude?: number; radiusKm?: number; sort?: "latest" | "distance" } = {}) {
    const suffix = querySuffix(query);
    return request<CommunityFeed>({ url: `/api/community/posts${suffix}`, method: "GET" });
  },
  getCommunityPost(postId: string, userId?: string) {
    const suffix = userId ? `?userId=${encodeURIComponent(userId)}` : "";
    return request<CommunityPostDetail>({ url: `/api/community/posts/${encodeURIComponent(postId)}${suffix}`, method: "GET" });
  },
  createCommunityPost(payload: {
    location?: CommunityLocation;
    authorUserId: string;
    channel: "local" | "script";
    title: string;
    body: string;
    images: string[];
    topics: string[];
    city: string;
    spoilerLevel: "no_spoiler" | "spoiler";
    sessionId?: string;
    scriptId?: string;
  }) {
    return request<CommunityPost>({ url: "/api/community/posts", method: "POST", data: payload });
  },
  uploadCommunityImage(userId: string, filePath: string) {
    return upload(`/api/community/uploads?userId=${encodeURIComponent(userId)}`, filePath);
  },
  toggleCommunityLike(postId: string, userId: string) {
    return request<CommunityPost>({ url: `/api/community/posts/${encodeURIComponent(postId)}/likes`, method: "POST", data: { userId } });
  },
  toggleCommunityFavorite(postId: string, userId: string) {
    return request<CommunityPost>({ url: `/api/community/posts/${encodeURIComponent(postId)}/favorites`, method: "POST", data: { userId } });
  },
  listCommunityFavorites(userId: string) {
    return request<CommunityPost[]>({ url: `/api/community/favorites?userId=${encodeURIComponent(userId)}`, method: "GET" });
  },
  listMyCommunityActivity(query: { userId: string; kind: MyCommunityActivityKind; keyword?: string; page: number }) {
    return request<MyCommunityActivityFeed>({ url: `/api/community/my-activity${querySuffix(query)}`, method: "GET" });
  },
  listCommunityActivities(userId: string) {
    return request<CommunityActivity[]>({ url: `/api/community/activities?userId=${encodeURIComponent(userId)}`, method: "GET" });
  },
  markCommunityActivitiesRead(userId: string, activityIds?: string[]) {
    return request<CommunityActivity[]>({
      url: "/api/community/activities/read",
      method: "POST",
      data: { userId, activityIds }
    });
  },
  createCommunityComment(postId: string, payload: { authorUserId: string; content: string }) {
    return request<CommunityComment>({ url: `/api/community/posts/${encodeURIComponent(postId)}/comments`, method: "POST", data: payload });
  },
  reportCommunityPost(postId: string, payload: { reporterUserId: string; reason: "spam" | "spoiler" | "harassment" | "other" }) {
    return request({ url: `/api/community/posts/${encodeURIComponent(postId)}/reports`, method: "POST", data: payload });
  }
};
