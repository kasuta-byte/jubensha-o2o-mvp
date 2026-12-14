<template>
  <view class="page-shell community-page">
    <view class="community-topbar">
      <view class="community-topbar__row">
        <view class="community-topbar__identity">
          <view class="community-topbar__brand">社区</view>
          <view class="community-topbar__city" role="button" aria-label="切换社区城市" @click="goCity">{{ allCities ? "全部城市" : city || "广州" }} ⌄</view>
        </view>
        <view class="community-topbar__actions">
          <view class="community-topbar__action" aria-label="查看附近动态与门店" @click="goNearby">附近</view>
          <view class="community-topbar__action" aria-label="我的收藏" @click="goFavorites">收藏</view>
          <view class="community-topbar__action community-topbar__action--publish" aria-label="发布动态" @click="goCreate">发布</view>
        </view>
      </view>
      <view class="community-search community-search--topbar">
        <input
          v-model="keyword"
          class="community-search__input"
          maxlength="80"
          placeholder="搜索剧本、话题或玩家"
          confirm-type="search"
          @confirm="searchPosts"
        />
        <view v-if="keyword" class="community-search__clear" @click="clearKeyword">清除</view>
        <view class="community-search__action" @click="searchPosts">搜索</view>
      </view>
    </view>

    <view class="channel-switch panel community-channel-tabs">
      <view
        v-for="option in channelOptions"
        :key="option.value"
        class="channel-switch__item"
        :class="{ 'channel-switch__item--active': channel === option.value }"
        @click="changeChannel(option.value)"
      >
        <view class="channel-switch__label">{{ option.label }}</view>
      </view>
    </view>

    <view class="community-intent-topics" aria-label="社区内容意图">
      <view
        v-for="topic in communityIntentTopics"
        :key="topic"
        class="community-intent-topics__item"
        :class="{ 'community-intent-topics__item--active': activeIntentTopic === topic }"
        @click="chooseIntentTopic(topic)"
      >
        {{ topic }}
      </view>
    </view>

    <view v-if="hasKeywordSearch" class="community-search-context panel">
      <view class="community-search-context__copy">正在查看“{{ activeKeyword }}”的动态</view>
      <view class="community-search-context__clear" @click="clearKeyword">回到全部</view>
    </view>

    <view class="pill-row"><button class="ghost-btn" :disabled="loading" @click="allCities ? showMyCity() : showAllCities()">{{ allCities ? `返回常用城市 ${store.profile?.city || '广州'}` : "查看全部城市动态" }}</button><button v-if="explicitCity && !allCities" class="ghost-btn" :disabled="loading" @click="showMyCity">返回常用城市</button></view>
    <view class="feed-toolbar">
      <view class="feed-toolbar__count">{{ feed.total }} 条动态</view>
      <view class="feed-toolbar__city">{{ allCities ? "全部城市" : city || "广州" }} · 最新发布</view>
    </view>

    <view v-if="loading && !feed.items.length" class="feed-state panel">
      <view class="feed-state__title">正在加载动态…</view>
      <view class="feed-state__sub">请稍候，正在获取社区内容。</view>
    </view>
    <view v-else-if="loadError && !feed.items.length" class="feed-state panel">
      <view class="feed-state__title">动态加载失败</view>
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
        </view>

        <view v-if="post.spoilerLevel !== 'spoiler' || revealed[post.id]" class="post-card__title" @click="goDetail(post.id)">{{ post.title }}</view>
        <view v-if="post.spoilerLevel !== 'spoiler' || revealed[post.id]" class="topic-row">
          <text v-for="topic in post.topics" :key="topic" class="topic">#{{ topic }}</text>
        </view>

        <view v-if="post.spoilerLevel === 'spoiler' && !revealed[post.id]" class="spoiler-block" @click="reveal(post.id)">
          <view class="spoiler-block__icon">◌</view>
          <view class="spoiler-block__title">这是一条含剧透动态</view>
          <view class="spoiler-block__sub">标题、正文与图片已隐藏 · 点击展开</view>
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
          <view class="post-actions__item" :class="{ 'post-actions__item--active': post.liked, 'post-actions__item--busy': actionPostIds[post.id] }" @click="toggleLike(post)">点赞 {{ post.likesCount }}</view>
          <view class="post-actions__item" :class="{ 'post-actions__item--active': post.favorited, 'post-actions__item--busy': actionPostIds[post.id] }" @click="toggleFavorite(post)">收藏 {{ post.favoritesCount }}</view>
          <view class="post-actions__item" @click="goDetail(post.id)">评论 {{ post.commentsCount }}</view>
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
      <view>当前{{ allCities ? "全部城市" : city }}与频道筛选下暂无动态，内容不会因修改资料而被删除。</view><button v-if="!allCities" class="secondary-btn" @click="showAllCities">查看全部城市动态</button>
      <view class="empty-state__mark">○</view>
      <view class="empty-state__title">暂无动态</view>
      <view class="empty-state__sub">可以调整搜索条件，或在顶部发布动态</view>
    </view>

  </view>
</template>

<script setup lang="ts">
import { onPullDownRefresh, onReachBottom, onShow, onUnload } from "@dcloudio/uni-app";
import { computed, reactive, ref, watch } from "vue";
import { api } from "../../lib/api";
import { communityFeedChannel, createRealtimeClient, subscribeRealtime } from "../../lib/realtime";
import { roleLabel } from "../../lib/format";
import { useAppStore } from "../../stores/app";
import type { CommunityChannel, CommunityFeed, CommunityPost } from "../../types";

const store = useAppStore();
const COMMUNITY_KEYWORD_KEY = "jubensha.communityKeyword";
const channel = ref<CommunityChannel>("local");
const city = ref(store.profile?.city || "广州");
const allCities = ref(false);
const explicitCity = ref(false);
let browseUserId = store.currentUserId;
function browseCityKey() { return `jubensha.communityBrowseCity:${store.currentUserId || 'guest'}`; }
function applyBrowseCity() {
  if (browseUserId !== store.currentUserId) {
    browseUserId = store.currentUserId; explicitCity.value = false; allCities.value = false;
    city.value = store.profile?.city || '广州';
  }
  const choice = uni.getStorageSync(browseCityKey());
  if (!choice || typeof choice !== 'object') return;
  if (choice.kind === 'city' && typeof choice.city === 'string' && choice.city.trim() && choice.city.length <= 40) {
    city.value = choice.city.trim(); explicitCity.value = true; allCities.value = false;
  } else if (choice.kind === 'all') { explicitCity.value = true; allCities.value = true; }
  else if (choice.kind === 'profile') { explicitCity.value = false; allCities.value = false; city.value = store.profile?.city || '广州'; }
}
let profileCity = store.profile?.city || "";
function syncCommunityCity() {
  const next = store.profile?.city || "广州";
  if (next !== profileCity) { profileCity = next; if (!explicitCity.value) { city.value = next; allCities.value = false; } }
}
async function showAllCities() { explicitCity.value = true; allCities.value = true; uni.setStorageSync(browseCityKey(), {kind:'all'}); await load({ reset: true }); }
async function showMyCity() { explicitCity.value = false; allCities.value = false; city.value = store.profile?.city || '广州'; uni.setStorageSync(browseCityKey(),{kind:'profile'}); syncCommunityCity(); await load({ reset: true }); }
watch(() => store.profile?.city, () => { syncCommunityCity(); void load({ reset: true }); });
const keyword = ref("");
const activeKeyword = ref("");
const activeIntentTopic = ref("");
const feed = reactive<CommunityFeed>({ items: [], page: 1, pageSize: 20, total: 0, hasMore: false });
const revealed = reactive<Record<string, boolean>>({});
const loading = ref(false);
const loadingMore = ref(false);
const loadError = ref("");
const actionPostIds = reactive<Record<string, boolean>>({});
const channelOptions = [
  { value: "local" as const, label: "同城组局", hint: "找搭子 · 约场 · 拼车" },
  { value: "script" as const, label: "剧本讨论", hint: "复盘 · 共鸣 · 灵感" }
];
const communityIntentTopics = ["余韵", "找同频", "约车", "真实评价"];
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
      city: allCities.value ? undefined : city.value,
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
  activeIntentTopic.value = communityIntentTopics.includes(keyword.value.trim()) ? keyword.value.trim() : "";
  load({ reset: true });
}

function chooseIntentTopic(topic: string) {
  activeIntentTopic.value = topic;
  keyword.value = topic;
  searchPosts();
}

function clearKeyword() {
  keyword.value = "";
  activeIntentTopic.value = "";
  load({ reset: true });
}

function applyCommunityKeywordShortcut() {
  const shortcutKeyword = uni.getStorageSync(COMMUNITY_KEYWORD_KEY) as string;
  if (!shortcutKeyword?.trim()) return;
  keyword.value = shortcutKeyword.trim();
  uni.removeStorageSync(COMMUNITY_KEYWORD_KEY);
}

async function refreshFeed() {
  try {
    await load({ reset: true });
  } finally {
    uni.stopPullDownRefresh();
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

function goCity() { uni.navigateTo({ url: '/pages/community/city' }); }
function goNearby() { uni.navigateTo({ url: '/pages/community/nearby' }); }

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

onPullDownRefresh(refreshFeed);
onReachBottom(loadMore);
onShow(async () => {
  if (store.isLoggedIn && !store.profile) {
    try { await store.refreshProfile(); }
    catch (error) { loadError.value = (error as Error).message || "常用城市读取失败，可查看全部城市"; }
  }
  applyBrowseCity();
  syncCommunityCity();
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
.community-page { padding: 24rpx 32rpx calc(48rpx + env(safe-area-inset-bottom)); color: var(--text-primary); }
.community-page .panel { background: var(--surface); border: 1px solid var(--line); border-radius: 24rpx; box-shadow: none; }
.community-topbar { padding: 0 0 20rpx; }
.community-topbar__row, .community-topbar__identity, .community-topbar__actions { display: flex; align-items: center; gap: 16rpx; }
.community-topbar__row { justify-content: space-between; flex-wrap: wrap; }
.community-topbar__brand { font-size: 44rpx; font-weight: 700; }
.community-topbar__city { color: var(--text-secondary); font-size: 24rpx; }
.community-topbar__actions { gap: 8rpx; }
.community-topbar__action { display: flex; align-items: center; justify-content: center; min-width: 88rpx; min-height: 88rpx; padding: 0 18rpx; color: var(--primary); font-size: 26rpx; border-radius: 20rpx; }
.community-topbar__action--publish { min-height: 96rpx; color: var(--surface); background: var(--primary); font-weight: 700; }
.community-search { display: flex; align-items: center; gap: 8rpx; padding: 0 8rpx 0 20rpx; margin-top: 16rpx; background: var(--surface); border: 1px solid var(--line); border-radius: 20rpx; }
.community-search__input { flex: 1; min-width: 0; height: 84rpx; color: var(--text-primary); font-size: 26rpx; }
.community-search__input::placeholder { color: var(--text-secondary); }
.community-search__clear, .community-search__action { display: flex; align-items: center; min-height: 88rpx; padding: 0 12rpx; color: var(--text-secondary); font-size: 24rpx; flex-shrink: 0; }
.community-search__action { color: var(--primary); font-weight: 700; }
.channel-switch { display: flex; gap: 8rpx; padding: 6rpx; margin-bottom: 16rpx; }
.channel-switch__item { display: flex; align-items: center; justify-content: center; flex: 1; min-height: 88rpx; padding: 12rpx; border-radius: 18rpx; color: var(--text-secondary); }
.channel-switch__item--active { background: var(--primary-soft); color: var(--primary); }
.channel-switch__label { font-size: 28rpx; font-weight: 700; }
.community-intent-topics { display: flex; flex-wrap: wrap; gap: 8rpx; margin-bottom: 16rpx; }
.community-intent-topics__item { display: flex; align-items: center; min-height: 88rpx; padding: 12rpx 18rpx; background: var(--surface); border: 1px solid var(--line); border-radius: 999rpx; color: var(--text-secondary); font-size: 24rpx; }
.community-intent-topics__item--active { background: var(--primary-soft); border-color: var(--primary); color: var(--primary); font-weight: 700; }
.community-search-context { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; padding: 0 20rpx; margin-bottom: 16rpx; }
.community-search-context__copy { flex: 1; min-width: 0; overflow-wrap: anywhere; font-size: 26rpx; }
.community-search-context__clear { display: flex; align-items: center; min-height: 88rpx; flex-shrink: 0; color: var(--primary); font-size: 24rpx; }
.feed-toolbar { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8rpx; padding: 0 0 16rpx; color: var(--text-secondary); font-size: 24rpx; }
.feed-toolbar__count { color: var(--text-primary); font-weight: 700; }
.feed-list { display: flex; flex-direction: column; gap: 16rpx; }
.post-card { min-width: 0; padding: 24rpx; }
.post-card__author-row { display: flex; align-items: center; gap: 16rpx; }
.author-mark { flex-shrink: 0; width: 72rpx; height: 72rpx; display: flex; align-items: center; justify-content: center; border-radius: 50%; color: var(--primary); background: var(--primary-soft); font-size: 30rpx; font-weight: 700; }
.author-copy { flex: 1; min-width: 0; }
.author-name-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8rpx; }
.author-name { color: var(--text-primary); font-size: 28rpx; font-weight: 700; overflow-wrap: anywhere; }
.verified-tag { padding: 2rpx 8rpx; color: var(--primary); background: var(--primary-soft); border-radius: 6rpx; font-size: 24rpx; }
.author-meta { margin-top: 6rpx; color: var(--text-secondary); font-size: 24rpx; line-height: 1.5; }
.post-card__title { margin-top: 20rpx; color: var(--text-primary); font-size: 32rpx; line-height: 1.5; font-weight: 700; overflow-wrap: anywhere; }
.topic-row { display: flex; flex-wrap: wrap; gap: 12rpx; margin-top: 12rpx; }
.topic { color: var(--primary); font-size: 24rpx; overflow-wrap: anywhere; }
.post-content { margin-top: 12rpx; }
.post-content__body { display: -webkit-box; overflow: hidden; color: var(--text-primary); font-size: 30rpx; line-height: 1.7; overflow-wrap: anywhere; -webkit-box-orient: vertical; -webkit-line-clamp: 3; }
.image-grid { display: flex; flex-wrap: wrap; gap: 8rpx; margin-top: 16rpx; }
.image-grid__image { width: calc((100% - 16rpx) / 3); height: 180rpx; border-radius: 12rpx; background: var(--bg-soft); }
.spoiler-block { display: flex; flex-direction: column; align-items: center; padding: 24rpx 16rpx; margin-top: 20rpx; color: var(--text-secondary); background: var(--primary-soft); border: 1px dashed var(--line); border-radius: 16rpx; text-align: center; }
.spoiler-block__icon { color: var(--primary); font-size: 36rpx; }
.spoiler-block__title { margin-top: 8rpx; color: var(--text-primary); font-size: 30rpx; font-weight: 700; }
.spoiler-block__sub { margin-top: 8rpx; font-size: 24rpx; line-height: 1.5; }
.linked-session { display: flex; align-items: center; gap: 12rpx; padding: 16rpx; margin-top: 20rpx; background: var(--success-soft); border-radius: 16rpx; }
.linked-session__icon { flex-shrink: 0; color: var(--success); font-size: 32rpx; }
.linked-session__copy { flex: 1; min-width: 0; }
.linked-session__label { color: var(--text-secondary); font-size: 24rpx; }
.linked-session__title { margin-top: 4rpx; color: var(--text-primary); font-size: 28rpx; font-weight: 700; overflow-wrap: anywhere; }
.linked-session__arrow { color: var(--success); font-size: 36rpx; }
.post-actions { display: flex; flex-wrap: wrap; gap: 8rpx; margin-top: 16rpx; border-top: 1px solid var(--line); }
.post-actions__item { display: flex; align-items: center; justify-content: center; min-height: 88rpx; flex: 1; color: var(--text-secondary); font-size: 24rpx; white-space: nowrap; }
.post-actions__item--active { color: var(--primary); font-weight: 700; }
.post-actions__item--busy { opacity: 0.6; }
.feed-state, .empty-state { display: flex; flex-direction: column; align-items: center; padding: 40rpx 24rpx; text-align: center; }
.feed-state__title, .empty-state__title { color: var(--text-primary); font-size: 32rpx; font-weight: 700; }
.feed-state__sub, .empty-state__sub { margin: 12rpx 0 24rpx; color: var(--text-secondary); font-size: 26rpx; line-height: 1.6; }
.empty-state__mark { margin-bottom: 16rpx; color: var(--primary); font-size: 48rpx; }
.secondary-btn { min-height: 88rpx; padding: 0 24rpx; color: var(--primary); background: var(--primary-soft); border: none; border-radius: 16rpx; font-size: 26rpx; }
.feed-footer { display: flex; justify-content: center; padding: 16rpx 0; }
.feed-footer__text, .feed-footer__retry { color: var(--text-secondary); font-size: 24rpx; line-height: 1.6; }
.feed-footer__retry { color: var(--primary); min-height: 88rpx; display: flex; align-items: center; }
</style>
