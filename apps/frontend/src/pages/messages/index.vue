<template>
  <view class="page-shell messages-page">
    <view class="messages-topbar">
      <view class="messages-topbar__row">
        <view class="messages-topbar__brand">消息</view>
        <view class="section-title__action" @click="goFriends">我的好友</view>
      </view>
      <view class="conversation-search">
        <input v-model="conversationKeyword" class="conversation-search__input" maxlength="80" placeholder="搜索好友或场次群聊" confirm-type="search" />
        <view v-if="conversationKeyword" class="section-title__action" @click="conversationKeyword = ''">清除</view>
      </view>
    </view>

    <view v-if="invitationFeedback" class="invitation-feedback">{{ invitationFeedback }}</view>

    <view v-if="loading && !hasContent" class="panel message-state">
      <view class="message-state__title">正在加载消息...</view>
      <view class="message-state__sub">请稍候，正在获取邀请与会话。</view>
    </view>
    <view v-else-if="loadError && !hasContent" class="panel message-state">
      <view class="message-state__title">消息加载失败</view>
      <view class="message-state__sub">{{ loadError }}</view>
      <button class="ghost-btn message-state__retry" @click="retryLoad">重新加载</button>
    </view>

    <template v-else>
      <view v-if="loadError" class="panel message-state">
        <view class="message-state__sub">{{ loadError }}</view>
        <button class="ghost-btn message-state__retry" @click="retryLoad">重试更新</button>
      </view>

      <view v-if="dropAlerts.length || dropError" class="pending-actions drop-alerts">
        <view class="section-title__main">放车提醒</view>
        <view v-if="dropError" class="panel message-state">
          <view class="message-state__sub">{{ dropError }}</view>
          <button class="ghost-btn message-state__retry" @click="loadDropAlerts">重试提醒</button>
        </view>
        <view v-for="item in dropAlerts" :key="item.carGroupId" class="panel invitation-card">
          <view class="invitation-card__title">{{ item.scope === 'targeted' ? '定向放车' : '空车捡漏' }} · {{ item.title }}</view>
          <view class="invitation-card__sub">{{ item.storeName }} · {{ formatSessionTime(item.startsAt) }}</view>
          <view class="invitation-card__time">{{ item.carNumber }} 号车 · 余 {{ item.remainingSeats }} 座 · {{ formatSessionTime(item.carpoolEndsAt) }} 截止</view>
          <view class="invitation-card__actions"><button class="primary-btn" @click="openDropAlert(item)">查看车次并选角</button></view>
        </view>
      </view>
      <view v-if="messageActionGroups.needsAction.length" class="pending-actions message-action-groups">
        <view class="section-title">
          <view class="section-title__main">待处理</view>
          <view class="pending-actions__count">{{ messageActionGroups.needsAction.length + pendingFriendRequestCount }}</view>
        </view>
        <view class="section-title__sub">{{ pendingInvitationCount }} 条待接受邀请 · {{ pendingFriendRequestCount }} 条好友申请<text v-if="messageActionGroups.needsAction.length > pendingInvitationCount"> · {{ messageActionGroups.needsAction.length - pendingInvitationCount }} 条待选角邀请</text></view>

        <view v-for="item in messageActionGroups.needsAction" :key="item.invitation.id" class="panel invitation-card">
          <view class="invitation-card__title">车次 {{ item.carGroup.carNumber }} · {{ invitationStatusText(item.invitation.status) }}</view>
          <view class="invitation-card__sub">{{ invitationDescription(item) }}</view>
          <view class="invitation-card__time">收到于 {{ formatTime(item.invitation.createdAt) }}</view>
          <view class="invitation-card__actions">
            <button v-if="item.invitation.status === 'pending'" class="ghost-btn" :disabled="!!actionInvitationId" @click="reject(item.invitation.id)">拒绝</button>
            <button v-if="item.invitation.status === 'pending'" class="primary-btn" :disabled="!!actionInvitationId" @click="accept(item.invitation.id)">{{ actionInvitationId === item.invitation.id ? "处理中…" : "接受邀请" }}</button>
            <button v-else class="primary-btn" @click="openCarGroup(item)">进入车次选角</button>
          </view>
        </view>


      </view>

      <view id="friend-requests" class="section" data-testid="friend-requests">
        <view class="section-title__main">好友申请</view>
        <view v-if="!messageActionGroups.friendRequests.length" class="panel empty-state">暂无待处理的好友申请。</view>
        <view v-for="request in messageActionGroups.friendRequests" :key="request.id" class="panel friend-request-card">
          <view class="friend-request-card__top">
            <view class="friend-request-card__copy" @click="openFriendProfile(request.user.id)">
              <view class="friend-request-card__name">{{ request.user.nickname }}</view>
              <view class="friend-request-card__meta">好友申请 · Lv.{{ request.user.level }} · {{ request.user.city }}</view>
            </view>
            <view class="friend-request-card__source">{{ request.source === 'same_session' ? '同场玩家' : request.source === 'community' ? '社区' : '公开主页' }}</view>
          </view>
          <view v-if="request.reason" class="friend-request-card__reason">{{ request.reason }}</view>
          <view class="invitation-card__actions">
            <button class="ghost-btn" :disabled="!!actionFriendId" @click="rejectFriend(request.id)">拒绝</button>
            <button class="primary-btn" :disabled="!!actionFriendId" @click="acceptFriend(request.id)">接受</button>
          </view>
        </view>
      </view>

      <view v-if="messageActionGroups.communityActivity.length" class="section message-group--community">
        <view class="community-entry" @click="showCommunityActivities = !showCommunityActivities">
          <view class="conversation-avatar conversation-avatar--group">回</view>
          <view class="community-entry__copy">
            <view class="community-entry__title">社区回应</view>
            <view class="community-entry__sub">查看评论与点赞通知</view>
          </view>
          <view v-if="unreadCommunityActivityCount" class="chat-card__unread">{{ unreadCommunityActivityCount > 99 ? "99+" : unreadCommunityActivityCount }}</view>
          <view class="community-entry__toggle">{{ showCommunityActivities ? "收起" : "展开" }}</view>
        </view>
        <view v-if="showCommunityActivities" class="card-stack">
          <view v-if="unreadCommunityActivityCount" class="section-title__action community-read-action" @click="clearCommunityActivities">回应全部已读</view>
          <view v-for="activity in messageActionGroups.communityActivity" :key="activity.id" class="panel activity-card" :class="{ 'activity-card--unread': !activity.readAt }" @click="goCommunityActivity(activity)">
            <view class="activity-card__top">
              <view class="activity-card__title">{{ activity.actor.nickname }}{{ activityLabel(activity.type) }}</view>
              <view class="activity-card__kind" :class="{ 'activity-card__kind--comment': activity.type === 'comment' }">{{ activityTypeHint(activity.type) }}</view>
            </view>
            <view class="activity-card__time">{{ formatTime(activity.createdAt) }}</view>
            <view class="activity-card__post">{{ activity.post.title }}</view>
            <view v-if="activity.type === 'comment'" class="activity-card__excerpt">{{ activity.excerpt }}</view>
          </view>
        </view>
      </view>

      <view v-if="recentConversations.length || conversationKeyword" class="section message-group--conversations">
        <view class="section-title">
          <view class="section-title__main">最近会话</view>
          <view v-if="unreadChatCount" class="section-title__action intro__unread-action" @click="clearUnreadChats">群聊已读</view>
        </view>
        <view v-if="filteredConversations.length" class="panel conversation-list">
          <view v-for="conversation in filteredConversations" :key="conversation.key" class="conversation-row" @click="openConversation(conversation)">
            <image v-if="conversation.avatarUrl" class="conversation-avatar" :src="conversation.avatarUrl" mode="aspectFill" />
            <view v-else class="conversation-avatar" :class="{ 'conversation-avatar--group': conversation.kind === 'group' }">{{ conversation.kind === 'group' ? '局' : conversation.title.slice(0, 1) }}</view>
            <view class="conversation-copy">
              <view class="conversation-row__top">
                <view class="conversation-title">{{ conversation.title }}</view>
                <view class="chat-card__time">{{ formatTime(conversation.sentAt) }}</view>
              </view>
              <view class="conversation-row__preview">
                <view class="conversation-preview">{{ conversation.preview }}</view>
                <view v-if="conversation.unreadCount" class="chat-card__unread">{{ conversation.unreadCount > 99 ? "99+" : conversation.unreadCount }}</view>
              </view>
              <view class="chat-card__footer">
                <text>{{ conversation.identityLabel || '好友私信' }}</text>
                <text v-if="conversation.sessionId" class="chat-card__session" @click.stop="goSession(conversation.sessionId)">查看场次 ›</text>
              </view>
            </view>
          </view>
        </view>
        <view v-else class="conversation-empty">没有找到相关会话，试试其他关键词。</view>
      </view>

      <view v-if="messageActionGroups.invitationHistory.length || messageActionGroups.friendRequestHistory.length" class="section">
        <view class="history-toggle" @click="showHistory = !showHistory">
          <text>邀请与申请记录</text>
          <text>{{ showHistory ? '收起' : '展开' }}</text>
        </view>
        <view v-if="showHistory" class="card-stack">
          <view v-for="item in messageActionGroups.invitationHistory" :key="item.invitation.id" class="panel invitation-card">
            <view class="invitation-card__title">车次 {{ item.carGroup.carNumber }} · {{ invitationStatusText(item.invitation.status) }}</view>
            <view class="invitation-card__sub">{{ invitationDescription(item) }}</view>
            <view class="invitation-card__time">收到于 {{ formatTime(item.invitation.createdAt) }}</view>
            <view class="invitation-card__actions"><button class="ghost-btn" @click="openCarGroup(item)">查看车次</button></view>
          </view>
          <view v-for="request in messageActionGroups.friendRequestHistory" :key="request.id" class="panel friend-request-card">
            <view class="friend-request-card__name">{{ request.user.nickname }}</view>
            <view class="friend-request-card__meta">{{ request.recipientUserId === store.currentUserId ? '收到的申请' : '发出的申请' }} · {{ friendRequestStatusText(request.status) }} · {{ formatTime(request.createdAt) }}</view>
            <view v-if="request.reason" class="friend-request-card__reason">{{ request.reason }}</view>
          </view>
        </view>
      </view>

      <view v-if="!hasContent && !conversationKeyword" class="panel message-empty-guide">
        <view class="message-empty-guide__title">暂无消息</view>
        <view class="message-empty-guide__sub">加入场次或添加好友后，可以在这里查看邀请与会话。</view>
        <button class="primary-btn message-empty-guide__action" @click="goHome">去找场次</button>
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import { usePageRecovery } from "../../lib/use-page-recovery";
usePageRecovery(async () => { await Promise.allSettled([loadMessages(), connectUserEvents()]); });
import { computed, ref, nextTick } from "vue";
import { onHide, onPullDownRefresh, onShow, onUnload } from "@dcloudio/uni-app";
import { api } from "../../lib/api";
import { formatTime as formatSessionTime } from "../../lib/format";
import { connectUserEvents, listenUserEvents } from "../../lib/user-events";
import { useAppStore } from "../../stores/app";
import type { CommunityActivity, DirectChatView, FriendRequestView, MyInvitationRecord, DropAlert } from "../../types";

const store = useAppStore();
const actionFriendId = ref("");
function openFriendProfile(id: string) { uni.navigateTo({ url: `/pages/profile/public?userId=${encodeURIComponent(id)}` }); }
const invitations = ref<MyInvitationRecord[]>([]);
const dropAlerts = ref<DropAlert[]>([]);
const dropError = ref("");
let dropViewer = "";
let dropVersion = 0;
let pageVisible = true;
let dropRefreshTimer: ReturnType<typeof setTimeout> | undefined;
const friendRequests = ref<FriendRequestView[]>([]);
const directChats = ref<DirectChatView[]>([]);
const conversationKeyword = ref("");
const showCommunityActivities = ref(false);
const showHistory = ref(false);

interface ConversationRow {
  key: string;
  id: string;
  kind: "direct" | "group";
  title: string;
  preview: string;
  sentAt: string;
  avatarUrl?: string;
  targetUserId?: string;
  sessionId?: string;
  identityLabel?: string;
  unreadCount?: number;
}
const actionInvitationId = ref("");
const invitationFeedback = ref("");
const loading = ref(false);
const loadError = ref("");
let disposed = false;
let messageVersion = 0;
let refreshPending = false;
let messageLoadPromise: Promise<void> | null = null;
let realtimeRefreshTimer: ReturnType<typeof setTimeout> | null = null;

const pendingInvitationCount = computed(() => invitations.value.filter((item) => item.invitation.status === "pending").length);
const pendingFriendRequestCount = computed(() => friendRequests.value.filter((item) => item.recipientUserId === store.currentUserId && item.status === "pending").length);
const unreadChatCount = computed(() => store.chats.reduce((count, chat) => count + chat.unreadCount, 0));
const unreadCommunityActivityCount = computed(() => store.communityActivities.filter((activity) => !activity.readAt).length);
const hasContent = computed(() => !!dropAlerts.value.length || !!dropError.value || invitations.value.length > 0 || friendRequests.value.length > 0 || directChats.value.length > 0 || store.chats.length > 0 || store.communityActivities.length > 0);
const messageActionGroups = computed(() => ({
  needsAction: invitations.value.filter((item) => item.invitation.status === "pending" || item.invitation.status === "accepted"),
  invitationHistory: invitations.value.filter((item) => item.invitation.status !== "pending" && item.invitation.status !== "accepted"),
  friendRequests: friendRequests.value.filter((item) => item.recipientUserId === store.currentUserId && item.status === "pending"),
  friendRequestHistory: friendRequests.value.filter((item) => item.recipientUserId !== store.currentUserId || item.status !== "pending"),
  communityActivity: store.communityActivities
}));

const recentConversations = computed<ConversationRow[]>(() => {
  const privateRows: ConversationRow[] = directChats.value.map((chat) => ({
    key: `direct:${chat.id}`,
    id: chat.id,
    kind: "direct",
    title: chat.user.nickname,
    avatarUrl: chat.user.avatarUrl,
    targetUserId: chat.user.id,
    preview: chat.latestMessage?.content || "开始聊天",
    sentAt: chat.latestMessage?.sentAt || chat.updatedAt || chat.createdAt
  }));
  const groupRows: ConversationRow[] = store.chats.map((chat) => ({
    key: `group:${chat.id}`,
    id: chat.id,
    kind: "group",
    title: chat.title,
    preview: `${chat.latestMessage.senderName}：${chat.latestMessage.content}`,
    sentAt: chat.latestMessage.sentAt,
    sessionId: chat.sessionId,
    unreadCount: chat.unreadCount,
    identityLabel: chat.latestMessage.senderIdentityMode === "role" ? `角色 · ${chat.latestMessage.senderRoleName || "未知"}` : "场次群聊 · 真实身份"
  }));
  return [...privateRows, ...groupRows].sort((a, b) => (Date.parse(b.sentAt) || 0) - (Date.parse(a.sentAt) || 0));
});
const filteredConversations = computed(() => {
  const keyword = conversationKeyword.value.trim().toLocaleLowerCase();
  return recentConversations.value.filter((conversation) => !keyword || `${conversation.title} ${conversation.preview}`.toLocaleLowerCase().includes(keyword));
});

function openConversation(conversation: ConversationRow) {
  if (conversation.kind === "direct" && conversation.targetUserId) {
    openDirectChat(conversation.targetUserId);
  } else if (conversation.kind === "group") {
    openChat(conversation.id);
  }
}

function friendRequestStatusText(status: FriendRequestView["status"]) {
  if (status === "pending") return "申请中";
  if (status === "accepted") return "已同意";
  if (status === "rejected") return "已拒绝";
  return "已删除";
}

function invitationStatusText(status: MyInvitationRecord["invitation"]["status"]) {
  if (status === "pending") return "等待接受";
  if (status === "accepted") return "已接受，等待选角";
  if (status === "fulfilled") return "已完成入车";
  return "邀请已结束";
}

function invitationDescription(item: MyInvitationRecord) {
  if (item.invitation.status === "pending") return `剩余 ${item.carGroup.remainingSeats} 位，leader 已为你预留位置`;
  if (item.invitation.status === "accepted") return "已接受邀请，请进入车次完成选角和支付";
  if (item.invitation.status === "fulfilled") return "你已成功入车，可以进入车次查看成员";
  return "该邀请已不再有效";
}

function formatTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getMonth() + 1}月${date.getDate()}日 ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

async function loadInvitations() {
  if (!store.currentUserId) return;
  const version = messageVersion;
  const items = await api.listMyInvitations(store.currentUserId);
  if (version === messageVersion) invitations.value = items;
}

async function loadFriends() {
  if (!store.currentUserId) return;
  const version = messageVersion;
  const lists = await Promise.all([api.listFriendRequests(store.currentUserId), api.listDirectChats(store.currentUserId)]);
  if (version === messageVersion) [friendRequests.value, directChats.value] = lists;
}

function clearDropRefresh() {
  if (dropRefreshTimer !== undefined) clearTimeout(dropRefreshTimer);
  dropRefreshTimer = undefined;
}

function scheduleDropRefresh(delay: number) {
  clearDropRefresh();
  if (!pageVisible || disposed) return;
  // Delays above the native timer limit cause an immediate retry on some devices.
  dropRefreshTimer = setTimeout(() => { void loadDropAlerts(); }, Math.min(delay, 2147483647));
}

async function loadDropAlerts() {
  clearDropRefresh();
  const user = store.currentUserId;
  const version = ++dropVersion;
  if (dropViewer !== user) dropAlerts.value = [];
  dropViewer = user;
  dropError.value = "";
  if (!user) return;
  try {
    const { items, refreshAfterMs } = await api.listDropAlerts(user);
    if (disposed || version !== dropVersion || user !== store.currentUserId) return;
    dropAlerts.value = items;
    if (refreshAfterMs && refreshAfterMs > 0) scheduleDropRefresh(refreshAfterMs);
  } catch {
    if (!disposed && version === dropVersion && user === store.currentUserId) {
      dropAlerts.value = [];
      dropError.value = "放车提醒暂时无法更新";
    }
  }
}

function openDropAlert(item: DropAlert) {
  if (dropViewer !== store.currentUserId || !store.ensureLogin()) return;
  if (Date.parse(item.carpoolEndsAt) <= Date.now() || Date.parse(item.startsAt) <= Date.now()) {
    uni.showToast({ title: "本场报名已截止", icon: "none" });
    void loadDropAlerts();
    return;
  }
  uni.navigateTo({ url: `/pages/order/index?sessionId=${encodeURIComponent(item.sessionId)}&carGroupId=${encodeURIComponent(item.carGroupId)}` });
}

async function loadMessages() {
  if (!store.currentUserId || disposed) return;
  if (messageLoadPromise) return messageLoadPromise;
  const version = messageVersion;
  messageLoadPromise = (async () => {
    loading.value = true;
    loadError.value = "";
    try {
      await Promise.all([loadInvitations(), loadFriends(), store.refreshChats(), store.refreshCommunityActivities(), loadDropAlerts()]);
    } catch (error) {
      if (version === messageVersion) loadError.value = (error as Error).message || "消息加载失败";
    } finally {
      if (version === messageVersion) loading.value = false;
    }
  })();

  try {
    await messageLoadPromise;
  } finally {
    if (version === messageVersion) {
      messageLoadPromise = null;
      if (refreshPending) {
        refreshPending = false;
        scheduleRealtimeRefresh();
      }
    }
  }
}

async function refreshMessages() {
  try {
    await loadMessages();
  } finally {
    uni.stopPullDownRefresh();
  }
}

function retryLoad() {
  loadMessages().catch(() => undefined);
}

function scheduleRealtimeRefresh() {
  if (disposed || realtimeRefreshTimer) return;
  realtimeRefreshTimer = setTimeout(() => {
    realtimeRefreshTimer = null;
    if (messageLoadPromise) { refreshPending = true; return; }
    loadMessages().catch(() => undefined);
  }, 240);
}

async function clearUnreadChats() {
  const unreadChats = store.chats.filter((chat) => chat.unreadCount > 0);
  if (!unreadChats.length || !store.currentUserId) return;
  try {
    await Promise.all(unreadChats.map((chat) => api.markChatRead(chat.id, store.currentUserId)));
    await store.refreshChats();
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "标记已读失败", icon: "none" });
  }
}

async function clearCommunityActivities() {
  if (!unreadCommunityActivityCount.value || !store.currentUserId) return;
  try {
    await api.markCommunityActivitiesRead(store.currentUserId);
    await store.refreshCommunityActivities();
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "标记已读失败", icon: "none" });
  }
}

function activityLabel(type: "comment" | "like") {
  return type === "comment" ? " 评论了你的动态" : " 共鸣了你的动态";
}

function activityTypeHint(type: "comment" | "like") {
  return type === "comment" ? "评论" : "共鸣";
}

function resetMessages() {
  messageVersion++;
  dropVersion++;
  clearDropRefresh();
  if (realtimeRefreshTimer) clearTimeout(realtimeRefreshTimer);
  realtimeRefreshTimer = messageLoadPromise = null;
  refreshPending = loading.value = false;
  dropViewer = loadError.value = dropError.value = "";
  conversationKeyword.value = invitationFeedback.value = "";
  actionInvitationId.value = actionFriendId.value = "";
  dropAlerts.value = [];
  invitations.value = [];
  friendRequests.value = [];
  directChats.value = [];
}

const detachUserEvents = listenUserEvents(event => {
  if (event.type === "session.changed") resetMessages();
  else if (event.type === "car.drop-updated") {
    dropVersion++;
    scheduleDropRefresh(180);
  }
  else scheduleRealtimeRefresh();
});

async function accept(invitationId: string) {
  if (actionInvitationId.value) return;
  actionInvitationId.value = invitationId;
  try {
    await api.acceptInvitation(invitationId, { userId: store.currentUserId });
    await loadInvitations();
    invitationFeedback.value = "邀请已接受，当前状态已同步。";
    uni.showToast({ title: "已接受邀请", icon: "none" });
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "接受失败", icon: "none" });
  } finally {
    actionInvitationId.value = "";
  }
}

async function reject(invitationId: string) {
  if (actionInvitationId.value) return;
  actionInvitationId.value = invitationId;
  try {
    await api.rejectInvitation(invitationId, store.currentUserId);
    await loadInvitations();
    invitationFeedback.value = "邀请已拒绝，车次列表已同步。";
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "拒绝失败", icon: "none" });
  } finally {
    actionInvitationId.value = "";
  }
}

async function acceptFriend(requestId: string) {
  if (actionFriendId.value) return;
  actionFriendId.value = requestId;
  try { await api.acceptFriendRequest(requestId, store.currentUserId); await loadFriends(); uni.showToast({ title: "已添加好友", icon: "success" }); }
  catch (error) { uni.showToast({ title: (error as Error).message || "接受失败", icon: "none" }); }
  finally { actionFriendId.value = ""; }
}

async function rejectFriend(requestId: string) {
  if (actionFriendId.value) return;
  actionFriendId.value = requestId;
  try { await api.rejectFriendRequest(requestId, store.currentUserId); await loadFriends(); }
  catch (error) { uni.showToast({ title: (error as Error).message || "拒绝失败", icon: "none" }); }
  finally { actionFriendId.value = ""; }
}

async function openDirectChat(targetUserId: string) {
  try { const chat = await api.createDirectChat(store.currentUserId, targetUserId); uni.navigateTo({ url: `/pages/direct-chat/index?id=${chat.id}` }); }
  catch (error) { uni.showToast({ title: (error as Error).message || "无法打开私信", icon: "none" }); }
}

function openCarGroup(item: MyInvitationRecord) {
  uni.navigateTo({ url: `/pages/car-group/index?sessionId=${item.carGroup.sessionId}&carGroupId=${item.carGroup.id}` });
}

function openChat(chatId: string) {
  uni.navigateTo({ url: `/pages/chat/index?chatId=${chatId}` });
}

function goSession(sessionId: string) {
  uni.navigateTo({ url: `/pages/order/index?sessionId=${sessionId}` });
}

async function goCommunityActivity(activity: CommunityActivity) {
  if (!activity.readAt && store.currentUserId) {
    try {
      await api.markCommunityActivitiesRead(store.currentUserId, [activity.id]);
      await store.refreshCommunityActivities();
    } catch (error) {
      uni.showToast({ title: (error as Error).message || "已读状态同步失败", icon: "none" });
    }
  }
  goCommunityPost(activity.post.id);
}

function goCommunityPost(postId: string) {
  uni.navigateTo({ url: `/pages/community/detail?id=${encodeURIComponent(postId)}` });
}

function goHome() {
  uni.switchTab({ url: "/pages/home/index" });
}

function goFriends() { uni.navigateTo({ url: "/pages/friends/index" }); }

onPullDownRefresh(refreshMessages);
onShow(async () => {
  pageVisible = true;
  void connectUserEvents();
  await loadMessages().catch(() => undefined);
  if (uni.getStorageSync("jubensha.messageSection") === "friends") {
    uni.removeStorageSync("jubensha.messageSection");
    await nextTick();
    uni.pageScrollTo({ selector: "#friend-requests", duration: 200 });
  }
});
onHide(() => {
  pageVisible = false;
  clearDropRefresh();
});
onUnload(() => {
  disposed = true;
  detachUserEvents();
  resetMessages();
});
</script>

<style scoped>
.messages-page { padding: 24rpx 32rpx calc(48rpx + env(safe-area-inset-bottom)); color: var(--text-primary); }
.messages-page .panel { background: var(--surface); border: 1px solid var(--line); border-radius: 24rpx; box-shadow: none; }
.messages-topbar { margin-bottom: 24rpx; }
.messages-topbar__row, .section-title, .friend-request-card__top, .activity-card__top { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; }
.messages-topbar__brand { font-size: 44rpx; font-weight: 700; }
.section-title { margin-bottom: 12rpx; flex-wrap: wrap; }
.section-title__main { color: var(--text-primary); font-size: 36rpx; font-weight: 700; }
.section-title__sub { color: var(--text-secondary); font-size: 24rpx; line-height: 1.6; }
.section-title__action { display: flex; align-items: center; min-height: 88rpx; color: var(--primary); font-size: 26rpx; flex-shrink: 0; }
.conversation-search { display: flex; align-items: center; gap: 12rpx; margin-top: 12rpx; padding: 0 20rpx; background: var(--surface); border: 1px solid var(--line); border-radius: 20rpx; }
.conversation-search__input { flex: 1; min-width: 0; height: 84rpx; color: var(--text-primary); font-size: 26rpx; }
.conversation-search__input::placeholder { color: var(--text-secondary); }
.section { margin-top: 28rpx; }
.pending-actions { padding: 20rpx; background: var(--primary-soft); border-radius: 24rpx; }
.pending-actions__count { display: flex; align-items: center; justify-content: center; min-width: 48rpx; height: 48rpx; padding: 0 10rpx; background: var(--primary); color: var(--surface); border-radius: 999rpx; font-size: 24rpx; }
.invitation-card, .friend-request-card, .activity-card { padding: 24rpx; }
.pending-actions .invitation-card, .pending-actions .friend-request-card { margin-top: 16rpx; }
.invitation-card__title, .friend-request-card__name { color: var(--text-primary); font-size: 30rpx; line-height: 1.5; font-weight: 700; overflow-wrap: anywhere; }
.invitation-card__sub, .friend-request-card__reason { margin-top: 12rpx; color: var(--text-primary); font-size: 30rpx; line-height: 1.6; overflow-wrap: anywhere; }
.invitation-card__time, .friend-request-card__meta { margin-top: 8rpx; color: var(--text-secondary); font-size: 24rpx; line-height: 1.6; }
.friend-request-card__copy { flex: 1; min-width: 0; }
.friend-request-card__top { flex-wrap: wrap; }
.friend-request-card__source { color: var(--text-secondary); font-size: 24rpx; }
.invitation-card__actions { display: flex; flex-wrap: wrap; gap: 12rpx; margin-top: 20rpx; }
.invitation-card__actions button { flex: 1; min-width: 160rpx; min-height: 96rpx; margin: 0; font-size: 28rpx; }
.invitation-card__actions .primary-btn { background: var(--primary); color: var(--surface); }
.invitation-card__actions .ghost-btn { background: var(--surface); color: var(--text-secondary); border: 1px solid var(--line); }
.invitation-card__actions button[disabled] { background: var(--bg-soft); color: var(--text-secondary); }
.invitation-feedback { padding: 20rpx; margin-bottom: 20rpx; color: var(--success); background: var(--success-soft); border-radius: 16rpx; font-size: 26rpx; line-height: 1.6; }
.community-entry { display: flex; align-items: center; gap: 16rpx; padding: 20rpx 0; border-bottom: 1px solid var(--line); }
.community-entry__copy { flex: 1; min-width: 0; }
.community-entry__title { font-size: 30rpx; font-weight: 700; }
.community-entry__sub { margin-top: 6rpx; color: var(--text-secondary); font-size: 24rpx; }
.community-entry__toggle { color: var(--primary); font-size: 24rpx; flex-shrink: 0; }
.community-read-action { justify-content: flex-end; }
.activity-card__title { flex: 1; min-width: 0; font-size: 28rpx; font-weight: 700; overflow-wrap: anywhere; }
.activity-card__kind { flex-shrink: 0; padding: 4rpx 10rpx; color: var(--success); background: var(--success-soft); border-radius: 8rpx; font-size: 24rpx; }
.activity-card__kind--comment { color: var(--primary); background: var(--primary-soft); }
.activity-card__time { margin-top: 8rpx; color: var(--text-secondary); font-size: 24rpx; }
.activity-card__post, .activity-card__excerpt { margin-top: 12rpx; font-size: 30rpx; line-height: 1.6; overflow-wrap: anywhere; }
.activity-card__excerpt { color: var(--text-secondary); }
.messages-page .activity-card--unread { border-color: var(--primary); }
.conversation-list { overflow: hidden; }
.conversation-row { display: flex; align-items: flex-start; gap: 16rpx; padding: 24rpx 20rpx; border-bottom: 1px solid var(--line); }
.conversation-row:last-child { border-bottom: none; }
.conversation-avatar { display: flex; align-items: center; justify-content: center; flex-shrink: 0; width: 80rpx; height: 80rpx; color: var(--primary); background: var(--primary-soft); border-radius: 50%; font-size: 30rpx; font-weight: 700; }
.conversation-avatar--group { border-radius: 20rpx; background: var(--success-soft); color: var(--success); }
.conversation-copy { flex: 1; min-width: 0; }
.conversation-row__top, .conversation-row__preview { display: flex; justify-content: space-between; align-items: center; gap: 12rpx; }
.conversation-row__top { flex-wrap: wrap; align-items: baseline; }
.conversation-title { flex: 1; min-width: 0; color: var(--text-primary); font-size: 30rpx; line-height: 1.5; font-weight: 700; overflow-wrap: anywhere; }
.chat-card__time { color: var(--text-secondary); font-size: 24rpx; white-space: nowrap; }
.conversation-row__preview { margin-top: 8rpx; }
.conversation-preview { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-secondary); font-size: 26rpx; line-height: 1.6; }
.chat-card__unread { display: flex; align-items: center; justify-content: center; flex-shrink: 0; min-width: 40rpx; height: 40rpx; padding: 0 8rpx; color: var(--surface); background: var(--primary); border-radius: 999rpx; font-size: 24rpx; }
.chat-card__footer { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8rpx; margin-top: 8rpx; color: var(--text-secondary); font-size: 24rpx; }
.chat-card__session { display: flex; align-items: center; min-height: 88rpx; color: var(--primary); }
.history-toggle { display: flex; justify-content: space-between; align-items: center; gap: 16rpx; min-height: 88rpx; border-top: 1px solid var(--line); color: var(--text-secondary); font-size: 26rpx; }
.conversation-empty { padding: 24rpx 0; color: var(--text-secondary); font-size: 26rpx; line-height: 1.6; }
.message-state, .message-empty-guide { padding: 32rpx 24rpx; margin-bottom: 20rpx; text-align: center; }
.message-state__title, .message-empty-guide__title { font-size: 32rpx; font-weight: 700; }
.message-state__sub, .message-empty-guide__sub { margin-top: 12rpx; color: var(--text-secondary); font-size: 26rpx; line-height: 1.6; }
.message-state__retry, .message-empty-guide__action { margin-top: 20rpx; min-height: 96rpx; font-size: 28rpx; }
</style>
