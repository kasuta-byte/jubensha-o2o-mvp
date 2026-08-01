<template>
  <scroll-view scroll-y class="page-shell favorites-page">
    <view class="favorites-head">
      <view class="eyebrow">YOUR SAVED STORIES</view>
      <view class="page-title">收藏的共鸣</view>
      <view class="page-subtitle">把想继续读的组局和复盘，留在自己的小书架。</view>
    </view>

    <view v-if="posts.length" class="favorite-list">
      <view v-for="post in posts" :key="post.id" class="favorite-card panel" @click="goDetail(post.id)">
        <view class="favorite-card__top">
          <view class="favorite-card__channel">{{ post.channel === "local" ? "同城组局" : "剧本讨论" }}</view>
          <view class="favorite-card__date">{{ formatTime(post.updatedAt) }}</view>
        </view>
        <view class="favorite-card__title">{{ post.title }}</view>
        <view class="favorite-card__meta">{{ post.city }} · {{ post.author.nickname }} · {{ post.commentsCount }} 条评论</view>
      </view>
    </view>
    <view v-else class="empty-state panel">
      <view class="empty-state__mark">☆</view>
      <view class="empty-state__title">还没有收藏</view>
      <view class="empty-state__sub">看到让你想起某段故事的动态，就把它留下。</view>
      <button class="primary-btn" @click="goCommunity">回到社区</button>
    </view>
  </scroll-view>
</template>

<script setup lang="ts">
import { onShow } from "@dcloudio/uni-app";
import { ref } from "vue";
import { api } from "../../lib/api";
import { useAppStore } from "../../stores/app";
import type { CommunityPost } from "../../types";

const store = useAppStore();
const posts = ref<CommunityPost[]>([]);

async function load() {
  if (!store.ensureLogin()) return;
  posts.value = await api.listCommunityFavorites(store.currentUserId);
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

onShow(() => {
  load().catch((error) => uni.showToast({ title: error.message || "加载失败", icon: "none" }));
});
</script>

<style scoped>
.favorites-head { margin-bottom: 28rpx; }
.eyebrow { color: var(--accent); font-size: 20rpx; letter-spacing: 2rpx; font-weight: 700; }
.page-title { margin-top: 10rpx; color: var(--accent-deep); font-size: 42rpx; font-weight: 700; }
.page-subtitle { margin-top: 12rpx; color: var(--text-soft); font-size: 24rpx; line-height: 1.6; }
.favorite-list { display: flex; flex-direction: column; gap: 16rpx; }
.favorite-card { padding: 24rpx; }
.favorite-card__top { display: flex; justify-content: space-between; color: var(--text-soft); font-size: 21rpx; }
.favorite-card__channel { color: var(--accent); font-weight: 700; }
.favorite-card__title { margin-top: 16rpx; color: var(--accent-deep); font-size: 29rpx; font-weight: 700; }
.favorite-card__meta { margin-top: 10rpx; color: var(--text-soft); font-size: 22rpx; }
.empty-state { display: flex; flex-direction: column; align-items: center; padding: 80rpx 30rpx; }
.empty-state__mark { color: var(--gold); font-size: 70rpx; }
.empty-state__title { margin-top: 16rpx; color: var(--accent-deep); font-size: 30rpx; font-weight: 700; }
.empty-state__sub { margin: 10rpx 0 26rpx; color: var(--text-soft); font-size: 23rpx; text-align: center; }
</style>
