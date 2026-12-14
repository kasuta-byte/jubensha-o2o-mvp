<template>
  <view class="page-shell library-page">
    <view class="library-heading">
      <view class="library-heading__eyebrow">MIDNIGHT CATALOG</view>
      <view class="library-heading__title">剧本库</view>
      <view class="library-heading__sub">按题材找剧本，也可以看看大家都在玩什么。</view>
    </view>

    <view class="board-tabs">
      <button class="board-tab" :class="{ 'board-tab--active': !activeBoard }" @click="selectBoard('')">全部剧本</button>
      <button v-for="board in rankingBoards" :key="board.value" class="board-tab"
        :class="{ 'board-tab--active': selectedBoard === board.value }" @click="selectBoard(board.value)">
        {{ board.label }}
      </button>
    </view>
    <view v-if="activeBoard" class="board-info">
      <view class="board-info__header">
        <text>{{ updatedTime ? updatedTime + " 更新" : "每次打开时更新" }}</text>
        <view class="board-info__actions">
          <button class="board-action" @click="showRules = !showRules">{{ showRules ? "收起规则" : "榜单规则" }}</button>
          <button class="board-action" :disabled="loading" @click="refresh">刷新</button>
        </view>
      </view>
      <view>{{ activeBoard.rule }}</view>
      <view v-if="showRules" class="board-info__detail">
        <view>统计站内全部历史记录。已支付或已完成的订单每笔计 1 次报名，退款中、已退款、场次或车次已取消的订单不计。</view>
        <view>同一玩家对每部剧本只计 1 票。平均星级乘以 2，满分 10 分。每次请求重新统计，筛选保留全榜名次。</view>
      </view>
    </view>

    <view class="panel catalog-search">
      <view class="catalog-search__bar">
        <text class="catalog-search__icon">⌕</text>
        <input v-model="keyword" class="catalog-search__input" placeholder="搜索剧本、作者、发行方或标签" confirm-type="search" @confirm="runSearch" />
        <text v-if="keyword" class="catalog-search__clear" @click="clearKeyword">清除</text>
      </view>
      <scroll-view scroll-x class="type-scroll">
        <view class="type-row">
          <view v-for="option in typeOptions" :key="option.value || 'all'" class="type-pill" :class="{ 'type-pill--active': selectedType === option.value }" @click="selectType(option.value)">
            {{ option.label }}
          </view>
        </view>
      </scroll-view>
    </view>

    <view class="catalog-toolbar">
      <view class="catalog-toolbar__count">{{ loadError ? "加载失败" : loading && !items.length ? "正在加载" : `找到 ${total} 部` }}</view>
      <view class="catalog-toolbar__hint">{{ activeBoard ? "筛选保留全榜名次" : "可评分 · 可查看附近场次" }}</view>
    </view>

    <view v-if="loadError" class="panel empty-state empty-state--error">
      <view>{{ loadError }}</view>
      <button class="ghost-btn" @click="refresh">重新加载</button>
    </view>
    <view v-else-if="loading && !items.length" class="catalog-grid">
      <view v-for="index in 4" :key="index" class="panel catalog-skeleton" />
    </view>
    <view v-else-if="activeBoard && items.length" class="panel ranking-list">
      <view v-for="script in items" :key="script.id" class="ranking-row" @click="openScript(script.id)">
        <text class="ranking-row__place" :class="{ 'ranking-row__place--top': script.rank && script.rank <= 3 }">{{ script.rank }}</text>
        <image class="ranking-row__cover" :src="script.cover" mode="aspectFill" />
        <view class="ranking-row__body">
          <view class="ranking-row__title">{{ script.title }}</view>
          <view class="ranking-row__tags">{{ script.metadata?.tags?.join(' · ') || script.subType || script.type }}</view>
          <view class="ranking-row__metrics">
            <text :class="{ 'ranking-row__focus': selectedBoard !== 'hardcore' }">{{ script.paidCount }} 次报名</text>
            <text :class="{ 'ranking-row__focus': selectedBoard === 'hardcore' }">{{ script.reviewCount ? script.rating.toFixed(1) + ' 分 · ' + script.reviewCount + ' 人评分' : '待评分' }}</text>
          </view>
        </view>
      </view>
    </view>
    <view v-else-if="items.length" class="catalog-grid">
      <view v-for="script in items" :key="script.id" class="panel catalog-card" @click="openScript(script.id)">
        <image class="catalog-card__cover" :src="script.cover" mode="aspectFill" />
        <view class="catalog-card__body">
          <view class="catalog-card__topline">
            <text class="catalog-card__type">{{ script.type }}</text>
            <text class="catalog-card__rating">{{ script.rating ? `${ratingStars(script.rating)} ${script.rating}` : "☆☆☆☆☆ 待评分" }}</text>
          </view>
          <view class="catalog-card__title">{{ script.title }}</view>
          <view class="catalog-card__meta">{{ script.metadata?.tags?.join(' · ') || script.subType }}</view>
          <view v-if="script.metadata?.author" class="catalog-card__publisher">作者 {{ script.metadata.author }}</view>
          <view class="catalog-card__publisher">{{ script.publisher }}</view>
          <view class="catalog-card__intro">{{ script.intro }}</view>
        </view>
      </view>
    </view>
    <view v-else-if="activeBoard" class="panel empty-state board-empty">
      <view>{{ hasFilters ? "榜单中没有符合当前筛选条件的剧本。" : activeBoard.empty }}</view>
      <button v-if="hasFilters" class="ghost-btn" @click="clearFilters">清除筛选</button>
      <button v-else class="ghost-btn" @click="showCatalogue">查看全部剧本</button>
    </view>
    <view v-else class="panel empty-state">没有找到匹配的剧本，换个关键词试试。</view>

    <button v-if="hasMore && !loading" class="ghost-btn load-more" @click="loadMore">加载更多</button>
    <view v-else-if="loading && items.length" class="catalog-loading">正在加载下一页...</view>
    <view v-else-if="items.length" class="catalog-end">已经看到这里了</view>
  </view>
</template>

<script setup lang="ts">
import { onLoad } from "@dcloudio/uni-app";
import { computed, ref } from "vue";
import { api } from "../../lib/api";
import { ratingStars } from "../../lib/format";
import { formatRankingTime, rankingBoards, type LibraryItem, type ScriptBoard } from "../../lib/script-rankings";
import { usePageRecovery } from "../../lib/use-page-recovery";
import { useAppStore } from "../../stores/app";

const PAGE_SIZE = 8;
const store = useAppStore();
const keyword = ref("");
const activeKeyword = ref("");
const selectedType = ref("");
const selectedBoard = ref<ScriptBoard | "">("");
const activeBoard = computed(() => rankingBoards.find(board => board.value === selectedBoard.value));
const hasFilters = computed(() => Boolean(activeKeyword.value || selectedType.value));
const showRules = ref(false);
const updatedTime = ref("");
const items = ref<LibraryItem[]>([]);
const total = ref(0);
const page = ref(1);
const hasMore = ref(false);
const loading = ref(false);
const loadError = ref("");
let requestVersion = 0;

const typeOptions = [
  { label: "全部", value: "" },
  { label: "情感", value: "情感" },
  { label: "推理", value: "推理" },
  { label: "硬核", value: "硬核" },
  { label: "新手", value: "新手" },
  { label: "现代", value: "现代" },
  { label: "欢乐", value: "欢乐" }
];

async function loadPage(nextPage: number): Promise<void> {
  if (!store.ensureLogin()) return;
  const version = ++requestVersion;
  loading.value = true;
  loadError.value = "";
  const first = nextPage === 1;
  if (first) {
    items.value = [];
    total.value = 0;
    hasMore.value = false;
    updatedTime.value = "";
  }
  try {
    const query = { keyword: activeKeyword.value, type: selectedType.value, page: nextPage, pageSize: PAGE_SIZE };
    const result = selectedBoard.value
      ? await api.getScriptRankings({ ...query, board: selectedBoard.value })
      : await api.listScripts(query);
    if (version !== requestVersion) return;
    if (selectedBoard.value && !first) {
      const visible = new Set(items.value.map(item => item.id));
      if (result.total !== total.value || result.items.some(item => visible.has(item.id))) {
        uni.showToast({ title: "榜单已更新，已返回第一页", icon: "none" });
        return loadPage(1);
      }
    }
    if (selectedBoard.value && "updatedAt" in result && typeof result.updatedAt === "string") {
      updatedTime.value = formatRankingTime(result.updatedAt);
    }
    items.value = first ? result.items : [...items.value, ...result.items];
    page.value = nextPage;
    total.value = result.total;
    hasMore.value = result.hasMore;
  } catch (error) {
    if (version !== requestVersion) return;
    const message = (error as Error).message || "加载失败，请重试";
    if (first) loadError.value = message;
    else uni.showToast({ title: message, icon: "none" });
  } finally {
    if (version === requestVersion) loading.value = false;
  }
}

function refresh() {
  return loadPage(1);
}

function runSearch() {
  activeKeyword.value = keyword.value.trim();
  return refresh();
}

function loadMore() {
  if (loading.value || !hasMore.value) return;
  return loadPage(page.value + 1);
}

function selectBoard(board: ScriptBoard | "") {
  if (selectedBoard.value === board) return;
  selectedBoard.value = board;
  showRules.value = false;
  return runSearch();
}

function selectType(type: string) {
  if (selectedType.value === type) return;
  selectedType.value = type;
  return runSearch();
}

function clearKeyword() {
  keyword.value = "";
  return runSearch();
}

function clearFilters() {
  selectedType.value = "";
  return clearKeyword();
}

function showCatalogue() {
  selectedBoard.value = "";
  showRules.value = false;
  return clearFilters();
}

function openScript(scriptId: string) {
  if (!store.ensureLogin()) return;
  uni.navigateTo({ url: `/pages/detail/index?type=script&id=${encodeURIComponent(scriptId)}` });
}

usePageRecovery(refresh);
onLoad((query) => {
  selectedBoard.value = rankingBoards.find(board => board.value === query?.board)?.value ?? "";
  if (query?.keyword) keyword.value = query.keyword;
  if (query?.type && typeOptions.some((option) => option.value === query.type)) selectedType.value = query.type;
  return runSearch();
});
</script>

<style scoped>
.page-shell { color: var(--text-primary); font-family: inherit; font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
.library-page { padding-top: 42rpx; }
.library-heading { margin: 0 4rpx 28rpx; }
.library-heading__eyebrow { color: var(--midnight-coral); font-size: 24rpx; font-weight: 800; letter-spacing: 4rpx; }
.library-heading__title { margin-top: 12rpx; color: var(--midnight-ink); font-size: 58rpx; font-weight: 800; }
.library-heading__sub { max-width: 650rpx; margin-top: 12rpx; color: var(--midnight-muted); font-size: 25rpx; line-height: 1.6; }
.board-tabs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6rpx; margin-bottom: 20rpx; padding: 6rpx; background: var(--midnight-panel-soft); border-radius: 18rpx; }
.board-tab, .board-action { min-width: 0; margin: 0; padding: 0; color: var(--midnight-ink); background: transparent; font-size: 26rpx; line-height: 1.4; }
.board-tab::after, .board-action::after { border: none; }
.board-tab { display: flex; align-items: center; justify-content: center; min-height: 82rpx; font-weight: 600; border-radius: 14rpx; }
.board-tab--active { background: var(--midnight-panel); color: var(--midnight-rose); font-weight: 800; }
.board-info { margin: -8rpx 4rpx 22rpx; font-size: 26rpx; color: var(--midnight-muted); }
.board-info__header, .board-info__actions { display: flex; align-items: center; gap: 18rpx; }
.board-info__header { justify-content: space-between; flex-wrap: wrap; }
.board-action { padding: 16rpx 6rpx; color: var(--midnight-rose); font-weight: 600; }
.board-action[disabled] { background: transparent; color: var(--midnight-muted); }
.board-info__detail { margin-top: 12rpx; padding-left: 16rpx; border-left: 4rpx solid var(--midnight-line); }
.board-empty { display: flex; flex-direction: column; align-items: center; gap: 20rpx; }
.ranking-list { padding: 0 22rpx; }
.ranking-row { display: flex; align-items: center; gap: 18rpx; padding: 24rpx 0; }
.ranking-row + .ranking-row { border-top: 1px solid var(--midnight-line); }
.ranking-row__place { flex: none; min-width: 46rpx; font-size: 30rpx; color: var(--midnight-muted); font-weight: 700; text-align: center; }
.ranking-row__place--top { color: var(--midnight-rose); font-size: 38rpx; }
.ranking-row__cover { flex: none; width: 114rpx; height: 150rpx; border-radius: 12rpx; background: var(--midnight-panel-soft); }
.ranking-row__body { flex: 1; min-width: 0; }
.ranking-row__title { font-size: 32rpx; font-weight: 800; line-height: 1.4; overflow-wrap: anywhere; }
.ranking-row__tags, .ranking-row__metrics { color: var(--midnight-muted); font-size: 25rpx; }
.ranking-row__tags { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin: 5rpx 0 9rpx; }
.ranking-row__metrics { display: flex; gap: 4rpx 16rpx; flex-wrap: wrap; }
.ranking-row__focus { order: -1; color: var(--midnight-rose); font-weight: 700; }
.catalog-search { padding: 20rpx; margin-bottom: 26rpx; }
.catalog-search__bar { display: flex; align-items: center; min-height: 82rpx; padding: 0 20rpx; border-radius: 16rpx; background: var(--midnight-panel-soft); }
.catalog-search__icon { margin-right: 12rpx; color: var(--midnight-rose); font-size: 38rpx; }
.catalog-search__input { flex: 1; min-width: 0; color: var(--midnight-ink); font-size: 27rpx; }
.catalog-search__clear { color: var(--midnight-rose); font-size: 24rpx; }
.type-scroll { margin-top: 18rpx; white-space: nowrap; }
.type-row { display: inline-flex; gap: 14rpx; }
.type-pill { padding: 11rpx 20rpx; border: 1px solid var(--midnight-line); border-radius: 999rpx; color: var(--midnight-muted); font-size: 24rpx; }
.type-pill--active { border-color: var(--midnight-coral); background: var(--primary-soft); color: var(--midnight-rose); }
.catalog-toolbar { display: flex; justify-content: space-between; align-items: baseline; margin: 0 4rpx 18rpx; }
.catalog-toolbar__count { color: var(--midnight-ink); font-size: 27rpx; font-weight: 800; }
.catalog-toolbar__hint { color: var(--midnight-muted); font-size: 24rpx; }
.catalog-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18rpx; }
.catalog-card { overflow: hidden; min-width: 0; }
.catalog-card__cover { display: block; width: 100%; height: 300rpx; background: var(--midnight-panel-soft); }
.catalog-card__body { padding: 18rpx; }
.catalog-card__topline { display: flex; justify-content: space-between; gap: 8rpx; align-items: center; }
.catalog-card__type { color: var(--midnight-coral); font-size: 24rpx; font-weight: 800; }
.catalog-card__rating { color: var(--midnight-rose); font-size: 24rpx; }
.catalog-card__title { margin-top: 10rpx; color: var(--midnight-ink); font-size: 28rpx; font-weight: 800; line-height: 1.35; }
.catalog-card__meta, .catalog-card__publisher, .catalog-card__intro { overflow: hidden; color: var(--midnight-muted); font-size: 24rpx; line-height: 1.5; text-overflow: ellipsis; white-space: nowrap; }
.catalog-card__meta { margin-top: 7rpx; }
.catalog-card__publisher { margin-top: 4rpx; }
.catalog-card__intro { display: -webkit-box; margin-top: 12rpx; white-space: normal; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.catalog-skeleton { height: 540rpx; background: linear-gradient(110deg, var(--midnight-panel) 30%, var(--midnight-panel-soft) 45%, var(--midnight-panel) 60%); background-size: 200% 100%; animation: catalog-shimmer 1.2s infinite linear; }
.load-more { width: 100%; margin-top: 24rpx; }
.catalog-loading, .catalog-end { padding: 28rpx 0; color: var(--midnight-muted); text-align: center; font-size: 24rpx; }
.empty-state--error { display: flex; flex-direction: column; align-items: center; gap: 18rpx; }
@keyframes catalog-shimmer { to { background-position: -200% 0; } }
@media (min-width: 700px) { .catalog-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.catalog-card__cover { height: 330rpx; } }

.library-heading__title { font-size: 44rpx; }
.catalog-search__bar { border: 1px solid var(--midnight-line); background: var(--surface); }
.catalog-search__input { min-height: 88rpx; font-size: 30rpx; }
.type-pill--active { color: #fff; background: var(--primary); border-color: var(--primary); }
.catalog-card__topline, .catalog-toolbar { flex-wrap: wrap; row-gap: 8rpx; }
.catalog-card__title { font-size: 32rpx; overflow-wrap: anywhere; }
.catalog-card__intro { font-size: 30rpx; }
@media (prefers-reduced-motion: reduce) { .catalog-skeleton { animation: none; } }
</style>
