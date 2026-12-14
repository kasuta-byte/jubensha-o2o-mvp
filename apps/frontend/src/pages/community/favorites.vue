<template>
  <view  class="page-shell favorites-page">
    <view class="favorites-head">
      <input v-model="keyword" class="search-input" maxlength="80" placeholder="搜索标题、话题、作者或城市" confirm-type="search" />
      <view class="favorite-filters">
        <button
          v-for="filter in filters"
          :key="filter.value"
          class="ghost-btn"
          :class="{ 'filter-active': channel === filter.value }"
          @click="channel = filter.value"
        >{{ filter.label }}</button>
      </view>
    </view>

    <view v-if="loading" class="empty-state panel">正在加载收藏…</view>
    <view v-else-if="loadError" class="empty-state panel">
      <view>{{ loadError }}</view>
      <button class="ghost-btn" @click="load">重新加载</button>
    </view>
    <view v-else-if="visiblePosts.length" class="favorite-list">
      <view v-for="post in visiblePosts" :key="post.id" class="favorite-card panel" @click="goDetail(post.id)">
        <view class="favorite-card__top">
          <view class="favorite-card__channel">{{ post.channel === "local" ? "同城组局" : "剧本讨论" }}</view>
          <view class="favorite-card__date">{{ formatTime(post.updatedAt) }}</view>
        </view>
        <view class="favorite-card__title">{{ post.title }}</view>
        <view class="favorite-card__meta">{{ post.city }} · {{ post.author.nickname }} · {{ post.commentsCount }} 条评论</view>
      </view>
    </view>
    <view v-else-if="posts.length" class="empty-state panel">
      <view>没有符合当前条件的收藏</view>
      <button class="ghost-btn" @click="clearFilters">清除筛选</button>
    </view>
    <view v-else class="empty-state panel">
      <view>还没有收藏</view>
      <button class="primary-btn" @click="goCommunity">去社区</button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { onShow } from "@dcloudio/uni-app";
import { computed, ref } from "vue";
import { api } from "../../lib/api";
import { isCurrentSession, sessionSnapshot } from "../../lib/session";
import { useAppStore } from "../../stores/app";
import type { CommunityChannel, CommunityPost } from "../../types";

const store = useAppStore();
const posts = ref<CommunityPost[]>([]);
const loading = ref(false);
const loadError = ref("");
const keyword = ref("");
const channel = ref<CommunityChannel | "">("");
const filters = [
  { value: "", label: "全部" },
  { value: "local", label: "同城组局" },
  { value: "script", label: "剧本讨论" }
] as const;
const visiblePosts = computed(() => {
  const query = keyword.value.trim().toLowerCase();
  return posts.value.filter((post) => {
    if (channel.value && channel.value !== post.channel) return false;
    const fields = [post.title, post.author.nickname, post.city, ...post.topics];
    return !query || fields.some((field) => field?.toLowerCase().includes(query));
  });
});
let requestId = 0;

async function load() {
  const id = ++requestId;
  posts.value = [];
  loadError.value = "";
  loading.value = false;
  if (!store.ensureLogin()) return;
  const session = sessionSnapshot();
  loading.value = true;
  try {
    const result = await api.listCommunityFavorites(store.currentUserId);
    if (id === requestId && isCurrentSession(session)) posts.value = result;
  } catch (error) {
    if (id === requestId && isCurrentSession(session)) loadError.value = (error as Error).message || "加载失败";
  } finally {
    if (id === requestId) loading.value = false;
  }
}

function clearFilters() {
  keyword.value = "";
  channel.value = "";
}

function goDetail(postId: string) {
  uni.navigateTo({ url: `/pages/community/detail?id=${encodeURIComponent(postId)}` });
}

function goCommunity() {
  uni.switchTab({ url: "/pages/community/index" });
}

function formatTime(value: string) {
  const date = new Date(value);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

onShow(load);
</script>

<style scoped>
.page-shell { color: var(--text-primary); font-family: inherit; font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
.favorites-head { margin-bottom: 28rpx; }
.search-input { box-sizing: border-box; width: 100%; height: 88rpx; padding: 0 20rpx; border: 1px solid var(--line); border-radius: 16rpx; background: var(--surface); }
.favorite-filters { display: flex; gap: 12rpx; margin-top: 16rpx; }
.favorite-filters button { flex: 1; min-width: 0; margin: 0; }
.favorite-filters .filter-active { color: var(--primary); border-color: var(--primary); background: var(--primary-soft); }
.favorite-list { display: flex; flex-direction: column; gap: 16rpx; }
.favorite-card { padding: 24rpx; }
.favorite-card__top { display: flex; justify-content: space-between; color: var(--text-soft); font-size: 24rpx; }
.favorite-card__channel { color: var(--accent); font-weight: 700; }
.favorite-card__title { margin-top: 16rpx; color: var(--accent-deep); font-size: 29rpx; font-weight: 700; }
.favorite-card__meta { margin-top: 10rpx; color: var(--text-soft); font-size: 24rpx; }
.empty-state { display: flex; flex-direction: column; align-items: center; gap: 18rpx; padding: 50rpx 30rpx; }

.favorite-card__title { color: var(--text-primary); font-family: inherit; }
.favorite-card__title { font-size: 32rpx; line-height: 1.5; overflow-wrap: anywhere; }
.favorite-card__top { flex-wrap: wrap; gap: 8rpx; }
</style>
