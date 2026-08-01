<template>
  <scroll-view
    scroll-y
    class="page-shell community-page"
    :refresher-enabled="true"
    :refresher-triggered="refreshing"
    @refresherrefresh="refreshFeed"
    @scrolltolower="loadMore"
  >
    <view class="community-head">
      <view>
        <view class="eyebrow">情绪同频 / COMMUNITY</view>
        <view class="page-title">把今晚的故事，交给同频的人</view>
        <view class="page-subtitle">同城组局、情感复盘和剧本灵感，都在这里慢慢展开。</view>
      </view>
      <view class="head-actions">
        <view class="icon-action" @click="goFavorites">☆</view>
        <view class="icon-action icon-action--solid" @click="goCreate">＋</view>
      </view>
    </view>

    <view class="channel-switch panel">
      <view
        v-for="option in channelOptions"
        :key="option.value"
        class="channel-switch__item"
        :class="{ 'channel-switch__item--active': channel === option.value }"
        @click="changeChannel(option.value)"
      >
        <view class="channel-switch__label">{{ option.label }}</view>
        <view class="channel-switch__hint">{{ option.hint }}</view>
      </view>
    </view>

    <view class="community-search panel">
      <input
        v-model="keyword"
        class="community-search__input"
        maxlength="80"
        placeholder="搜索剧本、话题或同频瞬间"
        confirm-type="search"
        @confirm="searchPosts"
      />
      <view v-if="keyword" class="community-search__clear" @click="clearKeyword">清除</view>
      <view class="community-search__action" @click="searchPosts">搜索</view>
    </view>

    <view v-if="hasKeywordSearch" class="community-search-context panel">
      <view class="community-search-context__copy">正在查看“{{ activeKeyword }}”的动态</view>
      <view class="community-search-context__clear" @click="clearKeyword">回到全部</view>
    </view>

    <view class="feed-toolbar">
      <view class="feed-toolbar__count">{{ feed.total }} 条动态</view>
      <view class="feed-toolbar__city">{{ city || "广州" }} · 最新发布</view>
    </view>

    <view v-if="loading && !feed.items.length" class="feed-state panel">
      <view class="feed-state__title">正在收集新的故事…</view>
      <view class="feed-state__sub">请稍候，社区正在同步最新动态。</view>
    </view>
    <view v-else-if="loadError && !feed.items.length" class="feed-state panel">
      <view class="feed-state__title">这段故事暂时没打开</view>
      <view class="feed-state__sub">{{ loadError }}</view>
      <button class="secondary-btn" @click="retryLoad">重新加载</button>
    </view>
    <view v-else-if="feed.items.length" class="feed-list">
      <view v-for="post in feed.items" :key="post.id" class="post-card panel">
        <view class="post-card__author-row">
          <view class="author-mark">{{ post.author.nickname.slice(0, 1) }}</view>
          <view class="author-copy">
            <view class="author-name-row">
              <text class="author-name">{{ post.author.nickname }}</text>
              <text class="verified-tag">{{ roleLabel(post.author.activeRole) }}</text>
            </view>
            <view class="author-meta">Lv.{{ post.author.level }} · {{ formatTime(post.createdAt) }} · {{ post.city }}</view>
          </view>
          <view class="post-more">•••</view>
        </view>

        <view class="post-card__title" @click="goDetail(post.id)">{{ post.title }}</view>
        <view class="topic-row">
          <text v-for="topic in post.topics" :key="topic" class="topic">#{{ topic }}</text>
        </view>

        <view v-if="post.spoilerLevel === 'spoiler' && !revealed[post.id]" class="spoiler-block" @click="reveal(post.id)">
          <view class="spoiler-block__icon">◌</view>
          <view class="spoiler-block__title">这是一条含剧透动态</view>
          <view class="spoiler-block__sub">确认看过剧本后，点击展开</view>
        </view>
        <view v-else class="post-content" @click="goDetail(post.id)">
          <view class="post-content__body">{{ post.body }}</view>
          <view v-if="post.images.length" class="image-grid">
            <image v-for="image in post.images" :key="image" class="image-grid__image" :src="image" mode="aspectFill" />
          </view>
        </view>

        <view v-if="post.session" class="linked-session" @click="goSession(post.session.id)">
          <view class="linked-session__icon">↗</view>
          <view class="linked-session__copy">
            <view class="linked-session__label">关联场次</view>
            <view class="linked-session__title">{{ post.session.title }}</view>
          </view>
          <view class="linked-session__arrow">›</view>
        </view>

        <view class="post-actions">
          <view class="post-actions__item" :class="{ 'post-actions__item--active': post.liked, 'post-actions__item--busy': actionPostIds[post.id] }" @click="toggleLike(post)">♡ {{ post.likesCount }}</view>
          <view class="post-actions__item" :class="{ 'post-actions__item--active': post.favorited, 'post-actions__item--busy': actionPostIds[post.id] }" @click="toggleFavorite(post)">☆ {{ post.favoritesCount }}</view>
          <view class="post-actions__item" @click="goDetail(post.id)">◌ {{ post.commentsCount }}</view>
        </view>
      </view>

      <view class="feed-footer">
        <view v-if="loadingMore" class="feed-footer__text">正在加载更多动态…</view>
        <view v-else-if="loadError" class="feed-footer__retry" @click="retryLoad">加载更多失败，点击重试</view>
        <view v-else-if="!feed.hasMore" class="feed-footer__text">已看到全部动态</view>
        <view v-else class="feed-footer__text">继续下滑，发现更多同频故事</view>
      </view>
    </view>
    <view v-else class="empty-state panel">
      <view class="empty-state__mark">○</view>
      <view class="empty-state__title">还没有新的故事</view>
      <view class="empty-state__sub">成为第一个分享今晚灵感的人</view>
      <button class="primary-btn" @click="goCreate">发布第一条动态</button>
    </view>
  </scroll-view>
</template>

<script setup lang="ts">
import { onShow, onUnload } from "@dcloudio/uni-app";
import { computed, reactive, ref } from "vue";
import { api } from "../../lib/api";
import { communityFeedChannel, createRealtimeClient, subscribeRealtime } from "../../lib/realtime";
import { roleLabel } from "../../lib/format";
import { useAppStore } from "../../stores/app";
import type { CommunityChannel, CommunityFeed, CommunityPost } from "../../types";

const store = useAppStore();
const COMMUNITY_KEYWORD_KEY = "jubensha.communityKeyword";
const channel = ref<CommunityChannel>("local");
const city = ref(store.profile?.city || "广州");
const keyword = ref("");
const activeKeyword = ref("");
const feed = reactive<CommunityFeed>({ items: [], page: 1, pageSize: 20, total: 0, hasMore: false });
const revealed = reactive<Record<string, boolean>>({});
const loading = ref(false);
const loadingMore = ref(false);
const refreshing = ref(false);
const loadError = ref("");
const actionPostIds = reactive<Record<string, boolean>>({});
const channelOptions = [
  { value: "local" as const, label: "同城组局", hint: "找搭子 · 约场 · 拼车" },
  { value: "script" as const, label: "剧本讨论", hint: "复盘 · 共鸣 · 灵感" }
];
const hasKeywordSearch = computed(() => !!activeKeyword.value);
let realtimeClient: Awaited<ReturnType<typeof createRealtimeClient>> | null = null;
let feedRequestVersion = 0;

async function load(options: { reset?: boolean } = {}) {
  const reset = options.reset ?? true;
  if (!reset && (loading.value || loadingMore.value || !feed.hasMore)) return;

  if (reset) loading.value = true;
  else loadingMore.value = true;
  loadError.value = "";
  const requestVersion = ++feedRequestVersion;

  try {
    const result = await api.listCommunityPosts({
      channel: channel.value,
      city: city.value,
      keyword: keyword.value.trim() || undefined,
      page: reset ? 1 : feed.page + 1,
      pageSize: feed.pageSize,
      userId: store.currentUserId || undefined
    });
    if (requestVersion !== feedRequestVersion) return;
    if (reset) {
      Object.assign(feed, result);
      activeKeyword.value = keyword.value.trim();
      return;
    }
    const knownIds = new Set(feed.items.map((post) => post.id));
    Object.assign(feed, { ...result, items: [...feed.items, ...result.items.filter((post) => !knownIds.has(post.id))] });
  } catch (error) {
    if (requestVersion === feedRequestVersion) loadError.value = (error as Error).message || "加载失败";
  } finally {
    if (requestVersion === feedRequestVersion) {
      loading.value = false;
      loadingMore.value = false;
    }
  }
}

async function connectRealtime() {
  if (!store.currentUserId || realtimeClient) return;
  realtimeClient = await createRealtimeClient(store.currentUserId);
  await subscribeRealtime(realtimeClient, store.currentUserId, communityFeedChannel, () => load({ reset: true }).catch(() => undefined));
}

function changeChannel(value: CommunityChannel) {
  channel.value = value;
  load({ reset: true });
}

function searchPosts() {
  load({ reset: true });
}

function clearKeyword() {
  keyword.value = "";
  load({ reset: true });
}

function applyCommunityKeywordShortcut() {
  const shortcutKeyword = uni.getStorageSync(COMMUNITY_KEYWORD_KEY) as string;
  if (!shortcutKeyword?.trim()) return;
  keyword.value = shortcutKeyword.trim();
  uni.removeStorageSync(COMMUNITY_KEYWORD_KEY);
}

async function refreshFeed() {
  refreshing.value = true;
  try {
    await load({ reset: true });
  } finally {
    refreshing.value = false;
  }
}

function loadMore() {
  load({ reset: false });
}

function retryLoad() {
  load({ reset: !feed.items.length });
}

function reveal(postId: string) {
  revealed[postId] = true;
}

async function toggleLike(post: CommunityPost) {
  if (!store.ensureLogin() || actionPostIds[post.id]) return;
  actionPostIds[post.id] = true;
  try {
    const updated = await api.toggleCommunityLike(post.id, store.currentUserId);
    const index = feed.items.findIndex((item) => item.id === post.id);
    if (index >= 0) feed.items[index] = updated;
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "点赞失败", icon: "none" });
  } finally {
    delete actionPostIds[post.id];
  }
}

async function toggleFavorite(post: CommunityPost) {
  if (!store.ensureLogin() || actionPostIds[post.id]) return;
  actionPostIds[post.id] = true;
  try {
    const updated = await api.toggleCommunityFavorite(post.id, store.currentUserId);
    const index = feed.items.findIndex((item) => item.id === post.id);
    if (index >= 0) feed.items[index] = updated;
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "收藏失败", icon: "none" });
  } finally {
    delete actionPostIds[post.id];
  }
}

function goCreate() {
  if (!store.ensureLogin()) return;
  uni.navigateTo({ url: "/pages/community/create" });
}

function goFavorites() {
  if (!store.ensureLogin()) return;
  uni.navigateTo({ url: "/pages/community/favorites" });
}

function goDetail(postId: string) {
  uni.navigateTo({ url: `/pages/community/detail?id=${encodeURIComponent(postId)}` });
}

function goSession(sessionId: string) {
  uni.navigateTo({ url: `/pages/order/index?sessionId=${encodeURIComponent(sessionId)}` });
}

function formatTime(value: string) {
  const date = new Date(value);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

onShow(() => {
  applyCommunityKeywordShortcut();
  load({ reset: true });
  connectRealtime().catch(() => undefined);
});

onUnload(() => {
  realtimeClient?.disconnect();
  realtimeClient = null;
});
</script>

<style scoped>
.community-page { padding-bottom: 120rpx; }
.community-head { display: flex; justify-content: space-between; gap: 20rpx; align-items: flex-start; margin-bottom: 28rpx; }
.eyebrow { color: var(--accent); font-size: 20rpx; letter-spacing: 2rpx; font-weight: 700; }
.page-title { margin-top: 10rpx; max-width: 570rpx; color: var(--accent-deep); font-size: 42rpx; line-height: 1.25; font-weight: 700; }
.page-subtitle { margin-top: 12rpx; max-width: 590rpx; color: var(--text-soft); font-size: 24rpx; line-height: 1.6; }
.head-actions { display: flex; gap: 14rpx; }
.icon-action { width: 72rpx; height: 72rpx; display: flex; align-items: center; justify-content: center; color: var(--accent-deep); border: 1px solid var(--line); border-radius: 22rpx; background: rgba(255, 248, 239, 0.88); font-size: 36rpx; }
.icon-action--solid { color: #fff8ef; background: var(--accent-deep); }
.channel-switch { display: flex; gap: 12rpx; padding: 10rpx; margin-bottom: 26rpx; }
.channel-switch__item { flex: 1; padding: 20rpx; border-radius: 20rpx; }
.channel-switch__item--active { background: var(--accent-deep); color: #fff8ef; }
.channel-switch__label { font-size: 28rpx; font-weight: 700; }
.channel-switch__hint { margin-top: 6rpx; color: var(--text-soft); font-size: 21rpx; }
.channel-switch__item--active .channel-switch__hint { color: rgba(255, 248, 239, 0.75); }
.community-search { display: flex; align-items: center; gap: 12rpx; padding: 12rpx 16rpx 12rpx 22rpx; margin-bottom: 24rpx; }
.community-search__input { flex: 1; min-width: 0; height: 64rpx; color: var(--text-main); font-size: 24rpx; }
.community-search__clear, .community-search__action { flex-shrink: 0; padding: 10rpx 12rpx; color: var(--text-soft); font-size: 22rpx; }
.community-search__action { color: var(--accent); font-weight: 700; }
.community-search-context { display: flex; justify-content: space-between; align-items: center; gap: 16rpx; padding: 16rpx 20rpx; margin-bottom: 18rpx; background: rgba(126, 188, 164, 0.12); }
.community-search-context__copy { flex: 1; min-width: 0; color: var(--text-main); font-size: 23rpx; }
.community-search-context__clear { flex: 0 0 auto; color: #276b57; font-size: 22rpx; font-weight: 700; }
.feed-toolbar { display: flex; justify-content: space-between; align-items: center; padding: 0 6rpx 16rpx; color: var(--text-soft); font-size: 22rpx; }
.feed-toolbar__count { color: var(--accent-deep); font-weight: 700; }
.feed-list { display: flex; flex-direction: column; gap: 20rpx; }
.post-card { padding: 24rpx; }
.post-card__author-row { display: flex; align-items: center; }
.author-mark { width: 64rpx; height: 64rpx; display: flex; align-items: center; justify-content: center; color: #fff8ef; background: var(--accent); border-radius: 50%; font-size: 28rpx; font-weight: 700; }
.author-copy { flex: 1; margin-left: 14rpx; }
.author-name-row { display: flex; align-items: center; gap: 10rpx; }
.author-name { color: var(--text-main); font-size: 27rpx; font-weight: 700; }
.verified-tag { padding: 4rpx 10rpx; color: var(--accent-deep); background: rgba(208, 96, 58, 0.1); border-radius: 8rpx; font-size: 19rpx; }
.author-meta { margin-top: 6rpx; color: var(--text-soft); font-size: 21rpx; }
.post-more { color: var(--text-soft); font-size: 22rpx; letter-spacing: 3rpx; }
.post-card__title { margin-top: 22rpx; color: var(--accent-deep); font-size: 32rpx; line-height: 1.35; font-weight: 700; }
.topic-row { display: flex; flex-wrap: wrap; gap: 10rpx; margin-top: 14rpx; }
.topic { color: var(--accent); font-size: 22rpx; }
.post-content { margin-top: 16rpx; }
.post-content__body { color: var(--text-main); font-size: 27rpx; line-height: 1.65; }
.image-grid { display: flex; flex-wrap: wrap; gap: 10rpx; margin-top: 16rpx; }
.image-grid__image { width: 31.8%; height: 180rpx; border-radius: 16rpx; background: var(--bg-soft); }
.spoiler-block { display: flex; flex-direction: column; align-items: center; padding: 44rpx 20rpx; margin-top: 18rpx; color: var(--text-soft); background: rgba(116, 45, 29, 0.06); border-radius: 18rpx; }
.spoiler-block__icon { color: var(--accent); font-size: 42rpx; }
.spoiler-block__title { margin-top: 10rpx; color: var(--accent-deep); font-size: 26rpx; font-weight: 700; }
.spoiler-block__sub { margin-top: 6rpx; font-size: 22rpx; }
.linked-session { display: flex; align-items: center; gap: 14rpx; padding: 16rpx; margin-top: 18rpx; background: rgba(126, 188, 164, 0.16); border-radius: 16rpx; }
.linked-session__icon { width: 48rpx; height: 48rpx; display: flex; align-items: center; justify-content: center; color: #fff8ef; background: var(--mint); border-radius: 14rpx; }
.linked-session__copy { flex: 1; }
.linked-session__label { color: var(--text-soft); font-size: 20rpx; }
.linked-session__title { margin-top: 4rpx; color: var(--text-main); font-size: 24rpx; font-weight: 700; }
.linked-session__arrow { color: var(--text-soft); font-size: 38rpx; }
.post-actions { display: flex; gap: 34rpx; padding-top: 20rpx; margin-top: 20rpx; border-top: 1px solid var(--line); color: var(--text-soft); font-size: 23rpx; }
.post-actions__item--active { color: var(--accent); font-weight: 700; }
.post-actions__item--busy { opacity: 0.48; }
.feed-state { display: flex; flex-direction: column; align-items: center; padding: 68rpx 34rpx; text-align: center; }
.feed-state__title { color: var(--accent-deep); font-size: 29rpx; font-weight: 700; }
.feed-state__sub { margin: 12rpx 0 24rpx; color: var(--text-soft); font-size: 23rpx; line-height: 1.55; }
.secondary-btn { padding: 0 26rpx; color: var(--accent-deep); background: rgba(208, 96, 58, 0.1); border: none; border-radius: 16rpx; font-size: 23rpx; }
.feed-footer { display: flex; justify-content: center; padding: 10rpx 0 24rpx; }
.feed-footer__text, .feed-footer__retry { color: var(--text-soft); font-size: 22rpx; }
.feed-footer__retry { color: var(--accent); }
.empty-state { display: flex; flex-direction: column; align-items: center; padding: 80rpx 30rpx; }
.empty-state__mark { color: var(--gold); font-size: 70rpx; }
.empty-state__title { margin-top: 16rpx; color: var(--accent-deep); font-size: 30rpx; font-weight: 700; }
.empty-state__sub { margin: 10rpx 0 26rpx; color: var(--text-soft); font-size: 23rpx; }
</style>
