<template>
  <scroll-view
    scroll-y
    class="page-shell"
    :refresher-enabled="true"
    :refresher-triggered="refreshing"
    @refresherrefresh="refreshMessages"
  >
    <view class="panel intro">
      <view class="intro__top"><view class="section-title__main">消息中心</view><view class="intro__counts"><view v-if="pendingInvitationCount" class="intro__count">{{ pendingInvitationCount }} 个待处理</view><view v-if="unreadChatCount + unreadCommunityActivityCount" class="intro__count intro__count--unread">{{ unreadChatCount + unreadCommunityActivityCount }} 条未读</view></view></view>
      <view class="intro__sub">群聊和车次邀请都集中在这里。</view>
    </view>

    <button v-if="unreadChatCount" class="ghost-btn intro__unread-action" @click="clearUnreadChats">群聊已读</button>

    <view v-if="invitationFeedback" class="invitation-feedback">{{ invitationFeedback }}</view>

    <view v-if="loading && !hasContent" class="panel message-state">
      <view class="message-state__title">正在同步你的消息...</view>
      <view class="message-state__sub">车次邀请和场次群聊会一起更新。</view>
    </view>
    <view v-else-if="loadError && !hasContent" class="panel message-state">
      <view class="message-state__title">消息暂时没有打开</view>
      <view class="message-state__sub">{{ loadError }}</view>
      <button class="ghost-btn message-state__retry" @click="retryLoad">重新加载</button>
    </view>

    <template v-else>
    <view v-if="!hasContent" class="panel message-empty-guide">
      <view class="message-empty-guide__title">从一场同频的故事开始</view>
      <view class="message-empty-guide__sub">进入首页看看现在可抢的车和可补的位，加入后这里会同步车次邀请与群聊。</view>
      <button class="primary-btn message-empty-guide__action" @click="goHome">去找场次</button>
    </view>

    <view class="section">
      <view class="section-title section-title--row"><view><view class="section-title__main">社区回应</view><view class="section-title__sub">有人评论或共鸣你的动态时，会在这里出现。</view></view><view v-if="unreadCommunityActivityCount" class="section-title__action" @click="clearCommunityActivities">全部已读</view></view>
      <view v-if="store.communityActivities.length" class="card-stack">
        <view v-for="activity in store.communityActivities" :key="activity.id" class="panel activity-card" :class="{ 'activity-card--unread': !activity.readAt }" @click="goCommunityActivity(activity)">
          <view class="activity-card__top"><view class="activity-card__title">{{ activity.actor.nickname }}{{ activityLabel(activity.type) }}</view><view class="activity-card__top-right"><view class="activity-card__kind" :class="{ 'activity-card__kind--comment': activity.type === 'comment' }">{{ activityTypeHint(activity.type) }}</view><view class="activity-card__time">{{ formatTime(activity.createdAt) }}</view></view></view>
          <view class="activity-card__post">{{ activity.post.title }}</view>
          <view v-if="activity.type === 'comment'" class="activity-card__excerpt">{{ activity.excerpt }}</view>
        </view>
      </view>
      <view v-else class="panel empty-state">暂时还没有新的社区回应。</view>
    </view>

    <view class="section">
      <view class="section-title__main">车次邀请</view>
      <view class="section-title__sub">接受后才能进入选角和支付</view>
      <view v-if="invitations.length" class="card-stack">
        <view v-for="item in invitations" :key="item.invitation.id" class="panel invitation-card">
          <view class="invitation-card__title">车次 {{ item.carGroup.carNumber }} · {{ invitationStatusText(item.invitation.status) }}</view>
          <view class="invitation-card__sub">{{ invitationDescription(item) }}</view>
          <view class="invitation-card__time">收到于 {{ formatTime(item.invitation.createdAt) }}</view>
          <view class="invitation-card__actions">
            <button v-if="item.invitation.status === 'pending'" class="ghost-btn" :disabled="!!actionInvitationId" @click="reject(item.invitation.id)">拒绝</button>
            <button v-if="item.invitation.status === 'pending'" class="primary-btn" :disabled="!!actionInvitationId" @click="accept(item.invitation.id)">{{ actionInvitationId === item.invitation.id ? "处理中…" : "接受邀请" }}</button>
            <button v-else class="primary-btn" @click="openCarGroup(item)">进入车次</button>
          </view>
        </view>
      </view>
      <view v-else class="panel empty-state">暂无待处理车次邀请。</view>
    </view>

    <view class="section">
      <view class="section-title__main">场次群聊</view>
      <view v-if="store.chats.length" class="card-stack">
        <view v-for="chat in store.chats" :key="chat.id" class="panel chat-card" @click="openChat(chat.id)">
          <view class="chat-card__top"><view class="chat-card__title">{{ chat.title }}</view><view class="chat-card__top-right"><view v-if="chat.unreadCount" class="chat-card__unread">{{ chat.unreadCount > 99 ? "99+" : chat.unreadCount }}</view><view class="chat-card__time">{{ formatTime(chat.latestMessage.sentAt) }}</view></view></view>
          <view class="chat-card__sub">{{ chat.latestMessage.senderName }}：{{ chat.latestMessage.content }}</view>
          <view class="chat-card__footer"><text>{{ chat.latestMessage.senderIdentityMode === "role" ? `角色 · ${chat.latestMessage.senderRoleName || "未知"}` : "真实身份" }}</text><text class="chat-card__session" @click.stop="goSession(chat.sessionId)">查看场次 ›</text></view>
        </view>
      </view>
      <view v-else class="panel empty-state">还没有群聊。先完成一个抢车或拼车订单。</view>
    </view>
    </template>
  </scroll-view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onShow, onUnload } from "@dcloudio/uni-app";
import { api } from "../../lib/api";
import { createRealtimeClient, subscribeRealtime } from "../../lib/realtime";
import { useAppStore } from "../../stores/app";
import type { CommunityActivity, MyInvitationRecord } from "../../types";

const store = useAppStore();
const invitations = ref<MyInvitationRecord[]>([]);
const actionInvitationId = ref("");
const invitationFeedback = ref("");
const loading = ref(false);
const refreshing = ref(false);
const loadError = ref("");
let realtimeClient: Awaited<ReturnType<typeof createRealtimeClient>> | null = null;
let messageLoadPromise: Promise<void> | null = null;
let realtimeRefreshTimer: ReturnType<typeof setTimeout> | null = null;

const pendingInvitationCount = computed(() => invitations.value.filter((item) => item.invitation.status === "pending").length);
const unreadChatCount = computed(() => store.chats.reduce((count, chat) => count + chat.unreadCount, 0));
const unreadCommunityActivityCount = computed(() => store.communityActivities.filter((activity) => !activity.readAt).length);
const hasContent = computed(() => invitations.value.length > 0 || store.chats.length > 0 || store.communityActivities.length > 0);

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
  return `${date.getMonth() + 1}月${date.getDate()}日 ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

async function loadInvitations() {
  if (!store.currentUserId) return;
  invitations.value = await api.listMyInvitations(store.currentUserId);
}

async function loadMessages() {
  if (!store.currentUserId) return;
  if (messageLoadPromise) return messageLoadPromise;

  messageLoadPromise = (async () => {
    loading.value = true;
    loadError.value = "";
    try {
      await Promise.all([loadInvitations(), store.refreshChats(), store.refreshCommunityActivities()]);
    } catch (error) {
      loadError.value = (error as Error).message || "消息加载失败";
    } finally {
      loading.value = false;
    }
  })();

  try {
    await messageLoadPromise;
  } finally {
    messageLoadPromise = null;
  }
}

async function refreshMessages() {
  refreshing.value = true;
  try {
    await loadMessages();
  } finally {
    refreshing.value = false;
  }
}

function retryLoad() {
  loadMessages().catch(() => undefined);
}

function scheduleRealtimeRefresh() {
  if (realtimeRefreshTimer) return;
  realtimeRefreshTimer = setTimeout(() => {
    realtimeRefreshTimer = null;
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

async function connectRealtime() {
  if (!store.currentUserId || realtimeClient) return;
  realtimeClient = await createRealtimeClient(store.currentUserId);
  await subscribeRealtime(realtimeClient, store.currentUserId, `user:${store.currentUserId}`, () => {
    scheduleRealtimeRefresh();
  });
}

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

onShow(() => {
  connectRealtime().catch(() => undefined);
  loadMessages().catch(() => undefined);
});
onUnload(() => {
  if (realtimeRefreshTimer) clearTimeout(realtimeRefreshTimer);
  realtimeRefreshTimer = null;
  realtimeClient?.disconnect();
  realtimeClient = null;
});
</script>

<style scoped>
.intro {
  padding: 28rpx;
}

.intro__top,
.chat-card__top,
.chat-card__footer {
  display: flex;
  justify-content: space-between;
  gap: 16rpx;
  align-items: center;
}

.intro__counts,
.chat-card__top-right {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.intro__count {
  padding: 7rpx 12rpx;
  color: #fff8ef;
  background: var(--accent);
  border-radius: 999rpx;
  font-size: 21rpx;
  font-weight: 700;
}

.intro__count--unread,
.chat-card__unread {
  background: var(--mint);
}

.chat-card__unread {
  min-width: 34rpx;
  padding: 4rpx 9rpx;
  color: #fff8ef;
  border-radius: 999rpx;
  text-align: center;
  font-size: 19rpx;
  font-weight: 800;
}

.intro__sub,
.section-title__sub,
.chat-card__sub,
.invitation-card__sub {
  margin-top: 10rpx;
  color: var(--text-soft);
  font-size: 24rpx;
}

.section {
  margin-top: 28rpx;
}

.intro__unread-action {
  align-self: flex-end;
  min-height: 58rpx;
  margin: 18rpx 0 0;
  padding: 0 20rpx;
  font-size: 22rpx;
}

.section-title--row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.section-title__action {
  flex-shrink: 0;
  color: var(--accent);
  font-size: 22rpx;
  font-weight: 700;
}

.chat-card,
.invitation-card {
  padding: 22rpx;
}

.activity-card {
  padding: 22rpx;
}

.activity-card--unread {
  border: 1px solid rgba(126, 188, 164, 0.45);
  background: rgba(126, 188, 164, 0.1);
}

.activity-card__top {
  display: flex;
  justify-content: space-between;
  gap: 14rpx;
}

.activity-card__top-right {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.activity-card__kind {
  padding: 4rpx 10rpx;
  color: #276b57;
  background: rgba(126, 188, 164, 0.18);
  border-radius: 999rpx;
  font-size: 19rpx;
  font-weight: 700;
}

.activity-card__kind--comment {
  color: var(--accent-deep);
  background: rgba(208, 96, 58, 0.12);
}

.activity-card__title,
.activity-card__post {
  color: var(--text-main);
  font-size: 26rpx;
  font-weight: 700;
}

.activity-card__time,
.activity-card__excerpt {
  color: var(--text-soft);
  font-size: 21rpx;
}

.activity-card__post,
.activity-card__excerpt {
  margin-top: 10rpx;
}

.chat-card__title,
.invitation-card__title {
  font-size: 29rpx;
  font-weight: 800;
}

.chat-card__time,
.invitation-card__time,
.chat-card__footer {
  margin-top: 12rpx;
  color: var(--text-soft);
  font-size: 21rpx;
}

.chat-card__session {
  color: var(--accent);
  font-weight: 700;
}

.invitation-card__actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14rpx;
  margin-top: 18rpx;
}

.message-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 64rpx 30rpx;
  margin-top: 28rpx;
  text-align: center;
}

.invitation-feedback {
  padding: 14rpx 18rpx;
  margin-top: 18rpx;
  color: #276b57;
  background: rgba(126, 188, 164, 0.14);
  border-radius: 14rpx;
  font-size: 22rpx;
}

.message-state__title {
  color: var(--accent-deep);
  font-size: 29rpx;
  font-weight: 700;
}

.message-state__sub {
  margin-top: 12rpx;
  color: var(--text-soft);
  font-size: 23rpx;
}

.message-state__retry {
  width: 220rpx;
  margin-top: 22rpx;
}

.message-empty-guide {
  padding: 32rpx 28rpx;
  margin-top: 28rpx;
  background: linear-gradient(135deg, rgba(126, 188, 164, 0.18), rgba(255, 248, 239, 0.88));
}

.message-empty-guide__title {
  color: var(--accent-deep);
  font-size: 30rpx;
  font-weight: 800;
}

.message-empty-guide__sub {
  margin-top: 12rpx;
  color: var(--text-soft);
  font-size: 23rpx;
  line-height: 1.6;
}

.message-empty-guide__action {
  width: 230rpx;
  margin: 24rpx 0 0;
}
</style>
