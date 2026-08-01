import type {
  ChatThread,
  ChatSummary,
  CommunityComment,
  CommunityActivity,
  CommunityFeed,
  CommunityPost,
  CommunityPostDetail,
  CarInvitationRecord,
  CarGroupCandidate,
  CreateScriptPayload,
  DmDetail,
  AuthResponse,
  HomeFeed,
  MerchantWorkbench,
  OrderRecord,
  MyInvitationRecord,
  PublishSessionPayload,
  ProfileData,
  RateScriptPayload,
  ScriptDetail,
  SearchResult,
  SearchType,
  SessionCard,
  StoreDetail
} from "../types";

const BASE_URL = "http://127.0.0.1:4000";

function request<T>(options: UniNamespace.RequestOptions) {
  return new Promise<T>((resolve, reject) => {
    uni.request({
      timeout: 12000,
      ...options,
      url: `${BASE_URL}${options.url}`,
      success: (response) => {
        if (response.statusCode && response.statusCode >= 400) {
          const message = (response.data as { message?: string })?.message ?? "请求失败";
          reject(new Error(message));
          return;
        }
        resolve(response.data as T);
      },
      fail: (error) => reject(error)
    });
  });
}

export const api = {
  passwordLogin(payload: { username: string; password: string }) {
    return request<AuthResponse>({
      url: "/api/auth/password",
      method: "POST",
      data: payload
    });
  },
  smsLogin(payload: { phone: string; code: string }) {
    return request<AuthResponse>({
      url: "/api/auth/sms-login",
      method: "POST",
      data: payload
    });
  },
  register(payload: { username: string; password: string; phone: string; nickname: string }) {
    return request<AuthResponse>({
      url: "/api/auth/register",
      method: "POST",
      data: payload
    });
  },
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
  search(keyword: string, type: SearchType) {
    return request<SearchResult[]>({
      url: `/api/search?keyword=${encodeURIComponent(keyword)}&type=${type}`,
      method: "GET"
    });
  },
  getDetail(type: "script" | "store" | "dm", id: string) {
    const url = type === "script" ? `/api/scripts/${id}` : type === "store" ? `/api/stores/${id}` : `/api/dms/${id}`;
    return request<ScriptDetail | StoreDetail | DmDetail>({ url, method: "GET" });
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
  createCarGroupOrder(payload: { sessionId: string; carGroupId: string; userId: string; selectedRoleId: string; nowIso?: string }) {
    return request<OrderRecord>({ url: "/api/orders", method: "POST", data: payload });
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
      method: "POST"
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
  listCommunityPosts(query: { channel?: "local" | "script"; city?: string; keyword?: string; page?: number; pageSize?: number; userId?: string } = {}) {
    const params = new URLSearchParams();
    if (query.channel) params.set("channel", query.channel);
    if (query.city) params.set("city", query.city);
    if (query.keyword) params.set("keyword", query.keyword);
    if (query.page) params.set("page", String(query.page));
    if (query.pageSize) params.set("pageSize", String(query.pageSize));
    if (query.userId) params.set("userId", query.userId);
    const suffix = params.toString() ? `?${params.toString()}` : "";
    return request<CommunityFeed>({ url: `/api/community/posts${suffix}`, method: "GET" });
  },
  getCommunityPost(postId: string, userId?: string) {
    const suffix = userId ? `?userId=${encodeURIComponent(userId)}` : "";
    return request<CommunityPostDetail>({ url: `/api/community/posts/${encodeURIComponent(postId)}${suffix}`, method: "GET" });
  },
  createCommunityPost(payload: {
    authorUserId: string;
    channel: "local" | "script";
    title: string;
    body: string;
    images: string[];
    topics: string[];
    city: string;
    spoilerLevel: "no_spoiler" | "spoiler";
    sessionId?: string;
  }) {
    return request<CommunityPost>({ url: "/api/community/posts", method: "POST", data: payload });
  },
  uploadCommunityImage(userId: string, filePath: string) {
    return new Promise<{ url: string }>((resolve, reject) => {
      uni.uploadFile({
        url: `${BASE_URL}/api/community/uploads?userId=${encodeURIComponent(userId)}`,
        filePath,
        name: "file",
        success: (response) => {
          if (response.statusCode >= 400) {
            reject(new Error("社区图片上传失败"));
            return;
          }
          try {
            resolve(JSON.parse(response.data) as { url: string });
          } catch {
            reject(new Error("社区图片响应无效"));
          }
        },
        fail: reject
      });
    });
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
