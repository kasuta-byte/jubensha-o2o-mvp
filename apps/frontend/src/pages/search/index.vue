<template>
  <view class="page-shell">
    <view class="panel search-box">
      <input
        v-model="keyword"
        class="search-box__input"
        placeholder="输入剧本、店家、DM 或场次关键词"
        confirm-type="search"
        @confirm="runSearch"
      />
      <view class="pill-row">
        <view
          v-for="option in typeOptions"
          :key="option.value"
          class="pill"
          :class="{ 'pill--active': searchType === option.value }"
          @click="selectSearchType(option.value)"
        >
          {{ option.label }}
        </view>
      </view>
      <button class="primary-btn" :disabled="loading" @click="runSearch">
        {{ loading ? "搜索中..." : "开始搜索" }}
      </button>
    </view>

    <scroll-view scroll-y class="results">
      <view v-if="loading" class="panel empty-state">正在整理匹配的场次、剧本与店家...</view>
      <view v-else-if="loadError" class="panel empty-state empty-state--error">
        <text>{{ loadError }}</text>
        <button class="secondary-btn" @click="retrySearch">重新搜索</button>
      </view>
      <view v-else-if="results.length" class="card-stack">
        <view
          v-for="item in results"
          :key="`${item.type}-${item.id}`"
          class="panel result-card"
          @click="openResult(item.type, item.id)"
        >
          <view class="result-card__title">{{ item.title }}</view>
          <view class="result-card__sub">{{ item.subtitle }}</view>
        </view>
      </view>
      <view v-else-if="hasSearched" class="panel empty-state">
        暂时没有匹配结果，换个关键词或筛选条件试试。
      </view>
      <view v-else class="panel empty-state">试试搜索“镜海”“迷雾”或“River”。</view>
    </scroll-view>
  </view>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { api } from "../../lib/api";
import type { SearchResult, SearchType } from "../../types";

const keyword = ref("");
const searchType = ref<SearchType>("all");
const results = ref<SearchResult[]>([]);
const loading = ref(false);
const loadError = ref("");
const hasSearched = ref(false);
const requestVersion = ref(0);

const typeOptions: Array<{ label: string; value: SearchType }> = [
  { label: "全部", value: "all" },
  { label: "抢车", value: "grab" },
  { label: "拼车", value: "carpool" },
  { label: "剧本", value: "script" },
  { label: "店家", value: "store" },
  { label: "DM", value: "dm" }
];

function applySearchType(type?: string) {
  const matchedType = typeOptions.find((option) => option.value === type)?.value;
  if (!matchedType) return false;
  searchType.value = matchedType;
  return true;
}

async function runSearch() {
  if (loading.value) return;

  const version = ++requestVersion.value;
  loading.value = true;
  loadError.value = "";
  hasSearched.value = true;

  try {
    const nextResults = await api.search(keyword.value.trim(), searchType.value);
    if (version === requestVersion.value) results.value = nextResults;
  } catch {
    if (version === requestVersion.value) loadError.value = "搜索暂时不可用，请检查网络后重试。";
  } finally {
    if (version === requestVersion.value) loading.value = false;
  }
}

function retrySearch() {
  runSearch();
}

function selectSearchType(type: SearchType) {
  if (searchType.value === type) return;
  searchType.value = type;
  if (hasSearched.value) runSearch();
}

onLoad((query) => {
  if (applySearchType(query?.type)) runSearch();
});

function openResult(type: SearchType, id: string) {
  if (type === "grab" || type === "carpool") {
    uni.navigateTo({ url: `/pages/order/index?sessionId=${id}` });
    return;
  }

  if (type === "script" || type === "store" || type === "dm") {
    uni.navigateTo({ url: `/pages/detail/index?type=${type}&id=${id}` });
  }
}
</script>

<style scoped>
.search-box {
  padding: 24rpx;
  margin-bottom: 24rpx;
}

.search-box__input {
  height: 88rpx;
  padding: 0 22rpx;
  margin-bottom: 18rpx;
  border-radius: 20rpx;
  background: rgba(255, 255, 255, 0.78);
  border: 1px solid var(--line);
}

.results {
  max-height: calc(100vh - 280rpx);
}

.result-card {
  padding: 22rpx;
}

.result-card__title {
  font-size: 28rpx;
  font-weight: 700;
}

.result-card__sub {
  margin-top: 8rpx;
  color: var(--text-soft);
  font-size: 24rpx;
}

.empty-state--error {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 18rpx;
  color: var(--danger, #b44b42);
}

.secondary-btn {
  margin: 0;
  border: 1px solid var(--line);
  border-radius: 999rpx;
  background: transparent;
  color: var(--text);
  font-size: 24rpx;
}
</style>
