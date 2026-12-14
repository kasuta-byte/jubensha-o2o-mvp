<template>
  <view class="page-shell activity-page">
    <view class="activity-filters">
      <button
        v-for="category in categories"
        :key="category.value"
        class="ghost-btn"
        :class="{ 'filter-active': kind === category.value }"
        @click="selectKind(category.value)"
      >{{ category.label }}</button>
    </view>
    <view class="activity-search">
      <input v-model="draftKeyword" class="search-input" maxlength="80" confirm-type="search" :placeholder="kind === 'comments' ? '搜索标题或评论内容' : '搜索标题、话题、作者或城市'" @confirm="search" />
      <button class="ghost-btn" @click="search">搜索</button>
      <button v-if="keyword" class="ghost-btn" @click="clearSearch">清除</button>
    </view>
    <view v-if="items.length" class="activity-list">
      <view v-for="item in items" :key="item.id" class="panel activity-card" @click="openPost(item.post.id)">
        <view class="activity-meta">
          <text>{{ item.post.channel === "local" ? "同城组局" : "剧本讨论" }} · {{ item.post.city }} · {{ item.post.author.nickname }}</text>
          <text v-if="item.createdAt">{{ formatTime(item.createdAt) }}</text>
        </view>
        <view class="activity-title">{{ item.post.title }}</view>
        <view v-if="item.comment" class="activity-comment">{{ item.comment }}</view>
      </view>
    </view>
    <view v-if="loading" class="panel activity-state">正在加载动态…</view>
    <view v-else-if="loadError" class="panel activity-state">
      <view>{{ loadError }}</view>
      <button class="ghost-btn" @click="load(page + 1)">重试</button>
    </view>
    <view v-else-if="!items.length" class="panel activity-state">{{ keyword ? "没有符合关键词的动态" : emptyText[kind] }}</view>
    <button v-else-if="hasMore" class="ghost-btn load-more" @click="load(page + 1)">加载更多</button>
  </view>
</template>

<script setup lang="ts">
import { onShow } from "@dcloudio/uni-app";
import { ref } from "vue";
import { api } from "../../lib/api";
import { formatTime } from "../../lib/format";
import { isCurrentSession, sessionSnapshot } from "../../lib/session";
import { useAppStore } from "../../stores/app";
import type { MyCommunityActivity, MyCommunityActivityKind } from "../../types";

const store = useAppStore();
const categories = [
  { value: "posts", label: "发布" },
  { value: "likes", label: "点赞" },
  { value: "comments", label: "评论" }
] as const;
const emptyText = { posts: "你还没有发布动态", likes: "你还没有点赞动态", comments: "你还没有评论动态" };
const kind = ref<MyCommunityActivityKind>("posts");
const draftKeyword = ref("");
const keyword = ref("");
const items = ref<MyCommunityActivity[]>([]);
const page = ref(0);
const hasMore = ref(false);
const loading = ref(false);
const loadError = ref("");
let requestId = 0;

async function load(nextPage = 1) {
  const id = ++requestId;
  if (nextPage === 1) {
    items.value = [];
    page.value = 0;
    hasMore.value = false;
  }
  loadError.value = "";
  if (!store.ensureLogin()) return;
  const session = sessionSnapshot();
  loading.value = true;
  try {
    const result = await api.listMyCommunityActivity({ userId: store.currentUserId, kind: kind.value, keyword: keyword.value || undefined, page: nextPage });
    if (id !== requestId || !isCurrentSession(session)) return;
    const previous = new Set(items.value.map((item) => item.id));
    items.value = [...items.value, ...result.items.filter((item) => !previous.has(item.id))];
    page.value = result.page;
    hasMore.value = result.hasMore;
  } catch (error) {
    if (id === requestId && isCurrentSession(session)) loadError.value = (error as Error).message || "动态加载失败";
  } finally {
    if (id === requestId) loading.value = false;
  }
}

function selectKind(value: MyCommunityActivityKind) {
  if (value === kind.value) return;
  kind.value = value;
  void load();
}

function search() {
  keyword.value = draftKeyword.value.trim();
  void load();
}

function clearSearch() {
  draftKeyword.value = "";
  search();
}

function openPost(postId: string) {
  uni.navigateTo({ url: `/pages/community/detail?id=${encodeURIComponent(postId)}` });
}

onShow(() => load());
</script>

<style scoped>
.activity-page { display: flex; flex-direction: column; gap: 18rpx; }
.activity-filters, .activity-search { display: flex; align-items: center; gap: 12rpx; }
.activity-filters button { flex: 1; min-width: 0; }
.activity-filters button, .activity-search button { margin: 0; }
.activity-filters .filter-active { color: var(--primary); border-color: var(--primary); background: var(--primary-soft); }
.search-input { box-sizing: border-box; flex: 1; min-width: 0; height: 88rpx; padding: 0 20rpx; border: 1px solid var(--line); border-radius: 16rpx; background: var(--surface); font-size: 27rpx; }
.activity-list { display: flex; flex-direction: column; gap: 16rpx; }
.activity-card, .activity-state { padding: 24rpx; }
.activity-meta { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8rpx; color: var(--text-secondary); font-size: 23rpx; }
.activity-title { margin-top: 10rpx; font-size: 32rpx; font-weight: 700; overflow-wrap: anywhere; }
.activity-comment { margin-top: 8rpx; color: var(--text-secondary); font-size: 27rpx; white-space: pre-wrap; overflow-wrap: anywhere; }
.activity-state { text-align: center; color: var(--text-secondary); }
.activity-state button { margin: 14rpx 0 0; }
.load-more { margin: 0; }
</style>
