<template>
  <view  class="page-shell detail-page">
    <view v-if="detail" class="detail-content">
      <view class="detail-topline">
        <view class="back-action" @click="goBack">‹ 社区</view>
        <view class="detail-more" @click="report">{{ detail.post.reported ? "已举报" : "举报" }}</view>
      </view>

      <view class="post-card panel">
        <view class="post-card__author-row">
          <view class="author-mark" @click="goPublicProfile">{{ detail.post.author.nickname.slice(0, 1) }}</view>
          <view class="author-copy" @click="goPublicProfile">
            <view class="author-name-row">
              <text class="author-name">{{ detail.post.author.nickname }}</text>
              <text class="verified-tag">{{ roleLabel(detail.post.author.activeRole) }}</text>
            </view>
            <view class="author-meta">Lv.{{ detail.post.author.level }} · {{ detail.post.city }} · {{ formatTime(detail.post.createdAt) }}</view>
          </view>
        </view>
        <view class="post-title">{{ detail.post.spoilerLevel === 'spoiler' && !revealed ? '含剧透帖子' : detail.post.title }}</view>
        <view class="topic-row"><text v-for="topic in detail.post.topics" :key="topic" class="topic topic--interactive" @click="exploreTopic(topic)">#{{ topic }}</text></view>

        <view v-if="detail.post.spoilerLevel === 'spoiler' && !revealed" class="spoiler-block" @click="revealed = true">
          <view class="spoiler-block__icon">◌</view>
          <view class="spoiler-block__title">帖子含剧透</view>
          <view class="spoiler-block__sub">确认看过剧本后点击展开</view>
        </view>
        <view v-else class="post-content">
          <view class="post-body">{{ detail.post.body }}</view>
          <view v-if="detail.post.images.length" class="image-grid">
            <image v-for="image in detail.post.images" :key="image" class="image-grid__image" :src="image" mode="aspectFill" />
          </view>
        </view>

        <view v-if="detail.post.scriptId" class="linked-session" @click="goScript(detail.post.scriptId)">
          <view class="linked-session__copy">查看关联剧本</view>
          <view class="linked-session__arrow">›</view>
        </view>
        <view v-if="detail.post.session" class="linked-session" @click="goSession(detail.post.session.id)">
          <view class="linked-session__icon">↗</view>
          <view class="linked-session__copy">
            <view class="linked-session__label">关联场次</view>
            <view class="linked-session__title">{{ detail.post.session.title }}</view>
          </view>
          <view class="linked-session__arrow">›</view>
        </view>

        <view v-if="detail.post.location" class="post-location">
          <view class="post-location__name">{{ detail.post.location.name }}</view>
          <view v-if="detail.post.location.address" class="post-location__address">{{ detail.post.location.address }}</view>
          <button class="location-map-button" :disabled="mapBusy" @click="viewLocation">{{ mapBusy ? "正在打开…" : "查看地图" }}</button>
        </view>

        <view class="post-actions">
          <view class="post-actions__item" :class="{ 'post-actions__item--active': detail.post.liked, 'post-actions__item--busy': actionBusy }" @click="toggleLike">♡ {{ detail.post.likesCount }}</view>
          <view class="post-actions__item" :class="{ 'post-actions__item--active': detail.post.favorited, 'post-actions__item--busy': actionBusy }" @click="toggleFavorite">☆ {{ detail.post.favoritesCount }}</view>
          <view class="post-actions__item">◌ {{ detail.post.commentsCount }}</view>
        </view>
      </view>

      <view class="comment-section">
        <view class="section-heading"><text>评论</text><text class="section-heading__count">{{ detail.comments.length }}</text></view>
        <view v-if="detail.comments.length" class="comment-list">
          <view v-for="comment in detail.comments" :key="comment.id" class="comment-row">
            <view class="comment-mark">{{ comment.author.nickname.slice(0, 1) }}</view>
            <view class="comment-copy">
              <view class="comment-meta"><text class="comment-author">{{ comment.author.nickname }}</text><text>Lv.{{ comment.author.level }}</text></view>
              <view class="comment-content">{{ comment.content }}</view>
              <view class="comment-time">{{ formatTime(comment.createdAt) }}</view>
            </view>
          </view>
        </view>
        <view v-else class="comment-empty">还没有评论，留下第一句共鸣。</view>
      </view>

      <view class="comment-composer panel">
        <input v-model="commentText" class="comment-input" maxlength="300" :disabled="sendingComment" placeholder="写下你的共鸣…" @confirm="sendComment" />
        <view class="comment-counter">{{ commentText.length }}/300</view>
        <button class="send-btn" :disabled="sendingComment || !commentText.trim()" @click="sendComment">{{ sendingComment ? "发送中" : "发送" }}</button>
      </view>
    </view>
    <view v-else-if="loading" class="panel loading-state">正在打开这段故事…</view>
    <view v-else class="panel loading-state">
      <view>{{ loadError || "这段故事暂时无法打开" }}</view>
      <button class="retry-btn" @click="retryLoad">重新加载</button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { onLoad, onUnload } from "@dcloudio/uni-app";
import { ref } from "vue";
import { api } from "../../lib/api";
import { openStoreMap } from "../../lib/amap";
import { communityPostChannel, createRealtimeClient, subscribeRealtime } from "../../lib/realtime";
import { roleLabel } from "../../lib/format";
import { useAppStore } from "../../stores/app";
import type { CommunityPostDetail } from "../../types";

const store = useAppStore();
const postId = ref("");
const detail = ref<CommunityPostDetail | null>(null);
const revealed = ref(false);
const commentText = ref("");
const loading = ref(false);
const loadError = ref("");
const sendingComment = ref(false);
const actionBusy = ref(false);
const mapBusy = ref(false);
let realtimeClient: Awaited<ReturnType<typeof createRealtimeClient>> | null = null;

async function viewLocation() {
  const location = detail.value?.post.location;
  if (!location || mapBusy.value) return;
  mapBusy.value = true;
  try {
    await openStoreMap({ ...location, address: location.address || "" });
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "无法打开地图，请重试", icon: "none" });
  } finally {
    mapBusy.value = false;
  }
}

async function load() {
  if (!postId.value) {
    loadError.value = "缺少动态编号";
    return;
  }
  loading.value = true;
  loadError.value = "";
  try {
    detail.value = await api.getCommunityPost(postId.value, store.currentUserId || undefined);
  } catch (error) {
    loadError.value = (error as Error).message || "加载失败";
  } finally {
    loading.value = false;
  }
}

async function connectRealtime() {
  if (!store.currentUserId || !postId.value || realtimeClient) return;
  realtimeClient = await createRealtimeClient(store.currentUserId);
  await subscribeRealtime(realtimeClient, store.currentUserId, communityPostChannel(postId.value), () => load());
}

async function toggleLike() {
  if (!detail.value || !store.ensureLogin() || actionBusy.value) return;
  actionBusy.value = true;
  try {
    detail.value.post = await api.toggleCommunityLike(detail.value.post.id, store.currentUserId);
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "点赞失败", icon: "none" });
  } finally {
    actionBusy.value = false;
  }
}

async function toggleFavorite() {
  if (!detail.value || !store.ensureLogin() || actionBusy.value) return;
  actionBusy.value = true;
  try {
    detail.value.post = await api.toggleCommunityFavorite(detail.value.post.id, store.currentUserId);
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "收藏失败", icon: "none" });
  } finally {
    actionBusy.value = false;
  }
}

async function sendComment() {
  if (!detail.value || !store.ensureLogin() || sendingComment.value) return;
  const content = commentText.value.trim();
  if (!content) return;
  const activeDetail = detail.value;
  sendingComment.value = true;
  try {
    const comment = await api.createCommunityComment(activeDetail.post.id, { authorUserId: store.currentUserId, content });
    if (detail.value?.post.id === activeDetail.post.id) {
      detail.value.comments.push(comment);
      detail.value.post.commentsCount += 1;
    }
    commentText.value = "";
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "评论失败", icon: "none" });
  } finally {
    sendingComment.value = false;
  }
}

function report() {
  if (!detail.value || !store.ensureLogin()) return;
  if (detail.value.post.reported) {
    uni.showToast({ title: "已举报，等待处理", icon: "none" });
    return;
  }
  uni.showActionSheet({ itemList: ["广告或刷屏", "剧透未标记", "骚扰或攻击", "其他"], success: async ({ tapIndex }) => {
    const reasons = ["spam", "spoiler", "harassment", "other"] as const;
    try {
      await api.reportCommunityPost(detail.value!.post.id, { reporterUserId: store.currentUserId, reason: reasons[tapIndex] });
      detail.value!.post.reported = true;
      uni.showToast({ title: "已收到举报", icon: "none" });
    } catch (error) {
      uni.showToast({ title: (error as Error).message || "举报失败", icon: "none" });
    }
  } });
}

function retryLoad() {
  load();
}

function exploreTopic(topic: string) {
  const keyword = topic.trim();
  if (!keyword) return;
  uni.setStorageSync("jubensha.communityKeyword", keyword);
  uni.switchTab({ url: "/pages/community/index" });
}

function goSession(sessionId: string) {
  uni.navigateTo({ url: `/pages/order/index?sessionId=${encodeURIComponent(sessionId)}` });
}

function goScript(scriptId: string) {
  uni.navigateTo({ url: `/pages/detail/index?type=script&id=${encodeURIComponent(scriptId)}` });
}

function goBack() {
  uni.navigateBack();
}

function goPublicProfile() {
  if (detail.value?.post.author.id) uni.navigateTo({ url: `/pages/profile/public?userId=${encodeURIComponent(detail.value.post.author.id)}` });
}

function formatTime(value: string) {
  const date = new Date(value);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

onLoad((query) => {
  postId.value = (query ?? {}).id as string;
  load();
  connectRealtime().catch(() => undefined);
});

onUnload(() => {
  realtimeClient?.disconnect();
  realtimeClient = null;
});
</script>

<style scoped>
.page-shell { color: var(--text-primary); font-family: inherit; font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
.detail-page { padding-bottom: calc(180rpx + env(safe-area-inset-bottom)); }
.detail-topline { display: flex; justify-content: space-between; align-items: center; margin-bottom: 18rpx; }
.back-action, .detail-more { color: var(--accent-deep); font-size: 24rpx; }
.detail-more { color: var(--text-soft); }
.post-card { padding: 26rpx; }
.post-card__author-row { display: flex; align-items: center; }
.author-mark, .comment-mark { width: 64rpx; height: 64rpx; display: flex; align-items: center; justify-content: center; color: #fff; background: var(--accent); border-radius: 50%; font-size: 28rpx; font-weight: 700; }
.author-copy { flex: 1; margin-left: 14rpx; }
.author-name-row { display: flex; align-items: center; gap: 10rpx; }
.author-name { font-size: 27rpx; font-weight: 700; }
.verified-tag { padding: 4rpx 10rpx; color: var(--accent-deep); background: var(--primary-soft); border-radius: 8rpx; font-size: 24rpx; }
.author-meta, .comment-meta, .comment-time { margin-top: 6rpx; color: var(--text-soft); font-size: 24rpx; }
.post-title { margin-top: 24rpx; color: var(--accent-deep); font-size: 36rpx; line-height: 1.35; font-weight: 700; }
.topic-row { display: flex; flex-wrap: wrap; gap: 10rpx; margin-top: 14rpx; }
.topic { color: var(--accent); font-size: 24rpx; }
.topic--interactive { padding: 4rpx 8rpx; margin: -4rpx -8rpx; }
.post-body { margin-top: 18rpx; color: var(--text-main); font-size: 28rpx; line-height: 1.7; }
.image-grid { display: flex; flex-wrap: wrap; gap: 10rpx; margin-top: 18rpx; }
.image-grid__image { width: 31.8%; height: 200rpx; border-radius: 16rpx; }
.spoiler-block { display: flex; flex-direction: column; align-items: center; padding: 52rpx 20rpx; margin-top: 20rpx; background: var(--primary-soft); border-radius: 18rpx; }
.spoiler-block__icon { color: var(--accent); font-size: 44rpx; }
.spoiler-block__title { margin-top: 10rpx; color: var(--accent-deep); font-size: 27rpx; font-weight: 700; }
.spoiler-block__sub { margin-top: 6rpx; color: var(--text-soft); font-size: 24rpx; }
.linked-session { display: flex; align-items: center; gap: 14rpx; padding: 16rpx; margin-top: 20rpx; background: var(--success-soft); border-radius: 16rpx; }
.linked-session__icon { width: 48rpx; height: 48rpx; display: flex; align-items: center; justify-content: center; color: #fff; background: var(--mint); border-radius: 14rpx; }
.linked-session__copy { flex: 1; }
.linked-session__label { color: var(--text-soft); font-size: 24rpx; }
.linked-session__title { margin-top: 4rpx; font-size: 24rpx; font-weight: 700; }
.linked-session__arrow { color: var(--text-soft); font-size: 38rpx; }
.post-actions { display: flex; gap: 34rpx; padding-top: 20rpx; margin-top: 22rpx; border-top: 1px solid var(--line); color: var(--text-soft); font-size: 24rpx; }
.post-actions__item--active { color: var(--accent); font-weight: 700; }
.post-actions__item--busy { opacity: 0.48; }
.comment-section { padding: 30rpx 4rpx 18rpx; }
.section-heading { display: flex; align-items: center; gap: 10rpx; color: var(--accent-deep); font-size: 30rpx; font-weight: 700; }
.section-heading__count { color: var(--text-soft); font-size: 24rpx; font-weight: 400; }
.comment-list { margin-top: 18rpx; }
.comment-row { display: flex; gap: 14rpx; padding: 18rpx 0; border-bottom: 1px solid var(--line); }
.comment-mark { width: 52rpx; height: 52rpx; font-size: 24rpx; }
.comment-copy { flex: 1; }
.comment-meta { display: flex; gap: 12rpx; margin-top: 0; }
.comment-author { color: var(--accent-deep); font-weight: 700; }
.comment-content { margin-top: 8rpx; color: var(--text-main); font-size: 25rpx; line-height: 1.5; }
.comment-time { font-size: 24rpx; }
.comment-empty { margin-top: 18rpx; color: var(--text-soft); font-size: 24rpx; }
.comment-composer { display: flex; align-items: center; gap: 12rpx; padding: 12rpx; position: fixed; left: 24rpx; right: 24rpx; bottom: 24rpx; z-index: 4; }
.comment-input { flex: 1; min-width: 0; padding: 16rpx; color: var(--text-main); background: var(--surface); border-radius: 14rpx; font-size: 24rpx; }
.comment-counter { color: var(--text-soft); font-size: 24rpx; white-space: nowrap; }
.send-btn { min-width: 110rpx; padding: 0 18rpx; color: #fff; background: var(--accent-deep); border: none; border-radius: 14rpx; font-size: 24rpx; }
.retry-btn { margin-top: 20rpx; padding: 0 24rpx; color: var(--accent-deep); background: var(--primary-soft); border: none; border-radius: 14rpx; font-size: 24rpx; }
.loading-state { padding: 70rpx 20rpx; color: var(--text-soft); text-align: center; }
.post-card,
.comment-composer { background: var(--midnight-panel); }
.post-title,
.author-name,
.section-heading,
.comment-author { color: var(--midnight-ink); font-family: inherit; }
.verified-tag,
.topic,
.post-actions__item--active { color: var(--midnight-rose); }
.spoiler-block,
.linked-session { background: var(--midnight-panel-soft); border: 1px solid var(--midnight-line); }
.comment-input { background: var(--midnight-panel-soft); color: var(--midnight-ink); }
.send-btn { background: var(--midnight-coral); color: #fff; }

.author-mark, .comment-mark { flex-shrink: 0; }
.author-copy, .comment-copy, .linked-session__copy { min-width: 0; }
.author-name-row { flex-wrap: wrap; }
.author-name, .linked-session__title, .comment-author { font-size: 30rpx; overflow-wrap: anywhere; }
.verified-tag { background: var(--primary-soft); }
.post-body, .comment-content { font-size: 30rpx; white-space: pre-wrap; overflow-wrap: anywhere; }
.comment-composer { bottom: calc(24rpx + env(safe-area-inset-bottom)); flex-wrap: wrap; }
.comment-input { min-width: 180rpx; min-height: 88rpx; border: 1px solid var(--midnight-line); background: var(--surface); font-size: 30rpx; }
.send-btn { min-height: 88rpx; margin: 0; }
.post-actions { flex-wrap: wrap; gap: 24rpx; }
.post-location { margin-top: 24rpx; padding: 20rpx; border: 1px solid var(--line); background: var(--surface); border-radius: 16rpx; }
.post-location__name { color: var(--text-primary); font-size: 30rpx; font-weight: 700; overflow-wrap: anywhere; }
.post-location__address { margin-top: 8rpx; color: var(--text-soft); font-size: 26rpx; overflow-wrap: anywhere; }
.location-map-button { margin: 16rpx 0 0; color: var(--accent-deep); background: var(--primary-soft); border: none; border-radius: 14rpx; font-size: 26rpx; }
.linked-session__icon { flex-shrink: 0; background: var(--success); color: #fff; }
</style>
