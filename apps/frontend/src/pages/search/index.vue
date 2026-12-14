<template>
  <view class="page-shell">
    <view class="panel search-box">
      <view class="search-input-row">
        <text class="search-icon">⌕</text>
        <input class="search-box__input" v-model="keyword" placeholder="搜索场次、剧本、门店或 DM" maxlength="80" confirm-type="search" @confirm="runSearch" />
        <button class="ghost-btn search-action" @click="runSearch">搜索</button>
      </view>
      <view class="category-tabs">
        <button v-for="item in categoryOptions" :key="item.value" class="category-tab" :class="{ active: category === item.value }" @click="selectCategory(item.value)">{{ item.label }}</button>
      </view>
      <view v-if="category === 'session'" class="session-mode-tabs">
        <button v-for="item in modes" :key="item.value" class="session-mode" :class="{ active: sessionMode === item.value }" @click="sessionMode = item.value">{{ item.label }}</button>
      </view>
      <view v-if="category === 'session'" class="scope-tabs">
        <button v-for="item in scopes" :key="item.value" class="availability-option" :class="{ active: scope === item.value }" @click="selectScope(item.value)">{{ item.label }}</button>
      </view>
      <view v-if="category === 'session' || category === 'store'" class="search-filters">
        <picker :range="['全部城市', ...cities]" :value="city ? cities.indexOf(city) + 1 : 0" @change="changeCity">
          <view class="filter-control">{{ city || '全部城市' }} ⌄</view>
        </picker>
        <template v-if="category === 'session'">
          <picker mode="date" :value="date" @change="date = String($event.detail.value)"><view class="filter-control">{{ date || '场次日期' }} ⌄</view></picker>
          <input v-model="maxPrice" class="filter-control" type="digit" placeholder="最高价格" aria-label="最高价格" />
          <input v-model="area" class="filter-control" placeholder="区域或地址" aria-label="区域或地址" />
          <picker :range="['全部门店', ...storeOptions.map(item => item.label)]" @change="storeFilter = storeOptions[Number($event.detail.value) - 1]?.id || ''"><view class="filter-control">{{ storeOptions.find(item => item.id === storeFilter)?.label || '全部门店' }} ⌄</view></picker>
          <picker :range="['全部剧本标签', ...scriptTypes]" @change="scriptType = scriptTypes[Number($event.detail.value) - 1] || ''"><view class="filter-control">{{ scriptType || '全部剧本标签' }} ⌄</view></picker>
        </template>
        <button v-if="city || date || maxPrice || area || storeFilter || scriptType" class="ghost-btn" @click="resetFilters">清除筛选</button>
      </view>
      <view v-if="category === 'store' && initials.length" class="scope-tabs">
        <button class="availability-option" :class="{ active: !initial }" @click="initial = ''">全部首字母</button>
        <button v-for="letter in initials" :key="letter" class="availability-option" :class="{ active: initial === letter }" @click="initial = letter">{{ letter }}</button>
      </view>
    </view>
    <view class="result-heading">
      <view class="result-heading__title">{{ categoryLabel }}</view>
      <view v-if="hasSearched" class="result-heading__count">{{ visibleResults.length }} 条结果</view>
    </view>
    <view v-if="category === 'session' && scope === 'drops'" class="drop-note">
      <view>这里显示可捡漏的车和你蹲守的场次。到「全部场次」选择蹲守，新放出的空车会在消息页提醒。</view>
      <button class="ghost-btn" :disabled="loading" @click="runSearch">刷新</button>
    </view>
    <view v-if="loading" class="panel empty-state">正在搜索{{ categoryLabel }}…</view>
    <view v-else-if="loadError" class="panel empty-state empty-state--error">
      <text>{{ loadError }}</text><button class="ghost-btn" @click="runSearch">重新搜索</button>
    </view>
    <view v-else-if="visibleResults.length" class="card-stack">
      <view v-for="item in visibleResults" :key="`${item.type}-${item.id}`" class="panel result-card">
        <view class="result-card__top" @click="openResult(item)">
          <view class="result-card__title">{{ item.title }}</view>
          <view v-if="isSession(item)" class="result-card__status" :class="{ carpool: item.status === 'carpooling' }">{{ sessionStatusLabel(item.status) }}</view>
        </view>
        <view class="result-card__sub">{{ item.subtitle }}</view>
        <view v-if="isSession(item)" class="result-card__meta">
          <text v-if="item.startsAt">{{ formatTime(item.startsAt) }}</text>
          <text v-if="item.city">{{ item.city }}</text>
          <text v-if="item.price !== undefined">¥{{ item.price }}/人</text>
          <text v-if="item.storeName">{{ item.storeName }}</text>
        </view>
        <view v-if="item.drop" class="drop-note">
          <view>{{ item.drop.scope === 'targeted' ? '定向放车' : '空车捡漏' }} · {{ item.drop.carNumber }} 号车 · 余 {{ item.drop.remainingSeats }} 座</view>
          <button class="primary-btn" @click="openDrop(item)">去选角</button>
        </view>
        <view class="search-card-actions">
          <button class="ghost-btn" @click="openResult(item)">{{ isSession(item) ? '查看场次' : '查看详情' }}</button>
          <button v-if="store.isLoggedIn && item.storeId" class="ghost-btn" @click="openDetail('store', item.storeId)">门店本单</button>
          <button v-if="store.isLoggedIn && item.scriptId" class="ghost-btn" @click="openDetail('script', item.scriptId)">查看剧本</button>
          <button v-if="item.type === 'store'" class="ghost-btn" @click="toggleFollow(item.id)">{{ followedStores.includes(item.id) ? '取消关注' : '关注门店' }}</button>
          <button v-if="isSession(item) && item.status === 'scheduled' && item.publicWindowStartsAt" class="ghost-btn" @click="setReminder(item)">开抢提醒</button>
          <button v-if="store.isLoggedIn && item.canWatchDrops" class="ghost-btn" :disabled="!!watchingId" @click="toggleDropWatch(item)">{{ watchingId === item.id ? '更新中…' : item.dropWatching ? '取消蹲守' : '蹲守空车' }}</button>
          <button v-if="isSession(item) && item.booked && item.startsAt && item.status !== 'cancelled'" class="ghost-btn" @click="saveSessionCalendar(item)">加入日历</button>
        </view>
      </view>
    </view>
    <view v-else class="panel empty-state">{{ scope === 'followed' && !followedStores.length ? '关注门店后即可在这里查看场次。' : '暂无匹配结果，可调整筛选或关键词。' }}</view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad, onShow } from "@dcloudio/uni-app";
import { api } from "../../lib/api";
import { formatTime } from "../../lib/format";
import { browseDay, chineseInitial, isSession, sessionStatusLabel } from "../../lib/session-discovery";
import { chooseReminder, saveSessionCalendar } from "../../lib/session-calendar";
import { useAppStore } from "../../stores/app";
import type { SearchResult, SearchType } from "../../types";

type Category = "session" | "script" | "store" | "dm";
type Scope = "available" | "upcoming" | "booked" | "ended" | "followed" | "drops" | "all";
const store = useAppStore();
const modes = [{ label: "全部", value: "all" }, { label: "抢车", value: "grab" }, { label: "拼车", value: "carpool" }] as const;
const categoryOptions = computed<Array<{ label: string; value: Category }>>(() => [
  { label: "场次", value: "session" }, { label: "剧本", value: "script" }, { label: "门店", value: "store" },
  ...(store.isLoggedIn ? [{ label: "DM", value: "dm" as const }] : [])
]);
const scopes = computed<Array<{ label: string; value: Scope }>>(() => [
  { label: "可报名", value: "available" }, { label: "待开抢", value: "upcoming" },
  ...(store.isLoggedIn ? [{ label: "捡漏", value: "drops" as const }, { label: "已报名", value: "booked" as const }, { label: "关注门店", value: "followed" as const }, { label: "已结束", value: "ended" as const }] : []),
  { label: "全部场次", value: "all" }
]);
const keyword = ref("");
const category = ref<Category>("session");
const sessionMode = ref<(typeof modes)[number]["value"]>("all");
const scope = ref<Scope>("available");
const city = ref("");
const date = ref("");
const maxPrice = ref("");
const area = ref("");
const storeFilter = ref("");
const scriptType = ref("");
const initial = ref("");
const followedStores = ref<string[]>([]);
const results = ref<SearchResult[]>([]);
const extraCities = ref<string[]>([]);
const loading = ref(false);
const loadError = ref("");
const hasSearched = ref(false);
const watchingId = ref("");
let shown = false;
let lastViewer = "";
let requestVersion = 0;
const categoryLabel = computed(() => categoryOptions.value.find(item => item.value === category.value)?.label || "场次");
const cities = computed(() => [...new Set([city.value, ...extraCities.value, ...results.value.map(item => item.city)].filter((value): value is string => !!value))].sort((a, b) => a.localeCompare(b, "zh-CN")));
const scopedCityResults = computed(() => results.value.filter(item => !city.value || item.city === city.value));
const storeOptions = computed(() => [...new Map(scopedCityResults.value.flatMap(item => item.storeId && item.storeName ? [[item.storeId, { id: item.storeId, label: item.storeName }] as const] : [])).values()]);
const resultTags = (item: SearchResult) => item.scriptTags || (item.scriptType ? [item.scriptType] : []);
const scriptTypes = computed(() => [...new Set(scopedCityResults.value.flatMap(resultTags))].sort());
const initials = computed(() => [...new Set(scopedCityResults.value.map(item => chineseInitial(item.title)))].sort());
const followKey = computed(() => `jubensha.followedStores:${store.currentUserId || 'guest'}`);
const visibleResults = computed(() => {
  if (category.value === "store") {
    return scopedCityResults.value.filter(item => !initial.value || chineseInitial(item.title) === initial.value)
      .slice().sort((left, right) => chineseInitial(left.title).localeCompare(chineseInitial(right.title)) || left.title.localeCompare(right.title, "zh-CN"));
  }
  if (category.value !== "session") return results.value;
  return scopedCityResults.value.filter(item => {
    if (sessionMode.value !== "all" && item.type !== sessionMode.value) return false;
    if (date.value && browseDay(item.startsAt) !== date.value) return false;
    if (maxPrice.value.trim() && (item.price === undefined || item.price > Number(maxPrice.value))) return false;
    if (area.value.trim() && !(item.address || item.subtitle).includes(area.value.trim())) return false;
    if (storeFilter.value && item.storeId !== storeFilter.value) return false;
    if (scriptType.value && !resultTags(item).includes(scriptType.value)) return false;
    if (scope.value === "drops") return !!item.drop || item.dropWatching;
    if (scope.value === "booked") return item.booked;
    if (scope.value === "upcoming") return item.status === "scheduled";
    if (scope.value === "ended") return ["finished", "cancelled", "registration_closed"].includes(item.status || "");
    if (scope.value === "followed") return !!item.storeId && followedStores.value.includes(item.storeId);
    if (scope.value === "all") return true;
    return item.currentUserCanGrab !== false && (item.remainingSeats ?? 0) > 0 &&
      Date.parse(item.carpoolEndsAt || item.startsAt || "") > Date.now() &&
      ["vip_grabbing", "public_grabbing", "carpooling"].includes(item.status || "");
  });
});

async function runSearch() {
  const version = ++requestVersion;
  loading.value = true;
  hasSearched.value = true;
  loadError.value = "";
  const type: SearchType = category.value;
  try {
    const next = store.isLoggedIn
      ? await api.search(keyword.value.trim(), type, { userId: store.currentUserId })
      : await api.browseDiscovery(keyword.value.trim(), type);
    if (version === requestVersion) results.value = next;
  } catch (error) {
    if (version === requestVersion) loadError.value = (error as Error).message || "搜索暂时不可用，请重试。";
  } finally {
    if (version === requestVersion) loading.value = false;
  }
}
function selectScope(value: Scope) {
  scope.value = value;
  if (value === "drops") void runSearch();
}
async function toggleDropWatch(item: SearchResult) {
  if (!item.canWatchDrops || watchingId.value || !store.ensureLogin()) return;
  const user = store.currentUserId;
  watchingId.value = item.id;
  try {
    const result = await api.setDropWatch(item.id, user, !item.dropWatching);
    if (user !== store.currentUserId) return;
    const row = results.value.find(entry => entry.id === item.id && entry.type === item.type);
    if (row) row.dropWatching = result.enabled;
    uni.showToast({ title: result.enabled ? "已蹲守，空车提醒见消息页" : "已取消蹲守", icon: "none" });
  } catch (cause) {
    if (user === store.currentUserId) uni.showToast({ title: (cause as Error).message || "蹲守设置失败，请重试", icon: "none" });
  } finally { watchingId.value = ""; }
}
function openDrop(item: SearchResult) {
  if (!item.drop || !store.ensureLogin()) return;
  uni.navigateTo({ url: `/pages/order/index?sessionId=${encodeURIComponent(item.id)}&carGroupId=${encodeURIComponent(item.drop.carGroupId)}` });
}
function selectCategory(value: Category) {
  if (category.value === value) return;
  category.value = value;
  results.value = [];
  initial.value = "";
  void runSearch();
}
function changeCity(event: { detail: { value: number | string } }) {
  city.value = cities.value[Number(event.detail.value) - 1] || "";
  storeFilter.value = "";
  scriptType.value = "";
  initial.value = "";
}
function resetFilters() {
  city.value = date.value = maxPrice.value = area.value = storeFilter.value = scriptType.value = initial.value = "";
}
function openDetail(type: "store" | "script" | "dm", id: string) {
  if (!store.ensureLogin()) return;
  uni.navigateTo({ url: `/pages/detail/index?type=${type}&id=${encodeURIComponent(id)}` });
}
function openResult(item: SearchResult) {
  if (!store.isLoggedIn) {
    uni.showModal({
      title: item.title,
      content: [item.startsAt && formatTime(item.startsAt), item.subtitle].filter(Boolean).join("\n"),
      confirmText: "去登录", cancelText: "继续浏览",
      success: result => { if (result.confirm) store.ensureLogin(); }
    });
    return;
  }
  if (isSession(item)) {
    uni.navigateTo({ url: `/pages/order/index?sessionId=${encodeURIComponent(item.id)}` });
  } else if (item.type === "store" || item.type === "script" || item.type === "dm") {
    openDetail(item.type, item.id);
  }
}
function toggleFollow(id: string) {
  if (!store.ensureLogin()) return;
  followedStores.value = followedStores.value.includes(id)
    ? followedStores.value.filter(value => value !== id) : [...followedStores.value, id];
  uni.setStorageSync(followKey.value, followedStores.value);
}
function setReminder(item: SearchResult) {
  if (store.ensureLogin()) chooseReminder(item, store.currentUserId);
}
function applySearchContext(query: Record<string, unknown>) {
  if (categoryOptions.value.some(item => item.value === query.category)) category.value = query.category as Category;
  if (query.type === "grab" || query.type === "carpool") sessionMode.value = query.type;
  if (query.availability === "all") scope.value = "all";
  if (typeof query.keyword === "string") keyword.value = query.keyword;
  if (typeof query.city === "string") city.value = query.city;
  if (typeof query.storeId === "string") storeFilter.value = query.storeId;
}
onLoad(query => {
  applySearchContext(query || {});
  const cityRequest = store.isLoggedIn ? api.listCommunityCities()
    : api.browseDiscovery("", "store").then(items => items.flatMap(item => item.city ? [item.city] : []));
  void cityRequest.then(value => { extraCities.value = value; }).catch(() => {});
  void runSearch();
});
onShow(() => {
  if (shown && lastViewer !== store.currentUserId) {
    results.value = [];
    scope.value = "available";
    if (!store.isLoggedIn && category.value === "dm") category.value = "session";
    void runSearch();
  } else if (shown && category.value === "session") void runSearch();
  shown = true;
  lastViewer = store.currentUserId;
  const saved = uni.getStorageSync(followKey.value);
  followedStores.value = Array.isArray(saved) ? saved : [];
});
</script>

<style scoped>
.drop-note { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; margin: 16rpx 0; padding: 18rpx; font-size: 26rpx; line-height: 1.6; border-radius: 18rpx; color: var(--accent-deep); background: var(--primary-soft); }
.drop-note button { margin: 0; flex: none; }
.scope-tabs, .search-card-actions { display: flex; flex-wrap: wrap; gap: 10rpx; margin-top: 18rpx; }
.scope-tabs button, .search-card-actions button, .session-mode-tabs button, .category-tabs button, .search-action { margin: 0; }
.scope-tabs button::after, .session-mode-tabs button::after, .category-tabs button::after { border: 0; }
.search-filters { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12rpx; margin-top: 18rpx; }
.filter-control { width: 100%; box-sizing: border-box; border: 1px solid var(--line); border-radius: 12rpx; padding: 12rpx; min-height: 70rpx; color: var(--text-main); background: var(--surface); font-size: 26rpx; }
</style>

<style scoped>
.page-shell { color: var(--text-primary); font-family: inherit; font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
.search-box{padding:22rpx;margin-bottom:18rpx;background:var(--midnight-panel)}
.search-input-row{display:flex;align-items:center;gap:12rpx;padding:8rpx 14rpx;border:1px solid var(--midnight-line);border-radius:16rpx;background:var(--midnight-panel-soft)}
.search-icon{color:var(--midnight-muted);font-size: 30rpx}
.search-box__input{flex:1;min-width:0;height:64rpx;color:var(--midnight-ink);font-size: 24rpx}
.search-action{color:var(--midnight-rose);font-size: 24rpx;font-weight:800}
.category-tabs,.session-mode-tabs{display:flex;gap:12rpx;margin-top:20rpx}
.category-tab{flex:1;padding:13rpx 8rpx;border-radius:12rpx;color:var(--midnight-muted);text-align:center;font-size: 24rpx}
.category-tab.active{color:#fff;background:var(--midnight-coral);font-weight:800}
.availability-toggle{display:flex;align-items:center;justify-content:space-between;margin-top:18rpx;padding-top:16rpx;border-top:1px solid var(--midnight-line)}
.availability-toggle__label{color:var(--midnight-muted);font-size: 24rpx}
.availability-toggle__options{display:flex;gap:8rpx}
.availability-option,.session-mode{padding:8rpx 12rpx;border-radius:999rpx;color:var(--midnight-muted);background:var(--midnight-panel-soft);font-size: 24rpx}
.availability-option.active,.session-mode.active{color:#fff;background:var(--midnight-coral)}
.session-mode-tabs{margin-top:12rpx}
.session-mode{flex:1;text-align:center}

.result-heading{display:flex;justify-content:space-between;align-items:center;padding:8rpx 4rpx 14rpx}
.result-heading__title{color:var(--midnight-ink);font-size: 30rpx;font-weight:800}
.result-heading__count{color:var(--midnight-muted);font-size: 24rpx}
.result-card{padding:22rpx;background:var(--midnight-panel)}
.result-card__top{display:flex;justify-content:space-between;gap:12rpx;align-items:center}
.result-card__title{flex:1;min-width:0;color:var(--midnight-ink);font-weight: 700; font-size: 29rpx; font-family: inherit}
.result-card__status{padding:6rpx 10rpx;border-radius:999rpx;color:var(--danger);background:var(--primary-soft);font-size: 24rpx}
.result-card__status.carpool{color:var(--success);background:var(--success-soft)}
.result-card__sub{margin-top:10rpx;color:var(--midnight-muted);font-size: 24rpx;line-height:1.5}
.result-card__meta{display:flex;flex-wrap:wrap;gap:12rpx;margin-top:13rpx;color:var(--midnight-ink);font-size: 24rpx}
.result-card__action{margin-top:14rpx;color:var(--midnight-rose);font-size: 24rpx;font-weight:700}
.empty-state--error{display:flex;flex-direction:column;align-items:center;gap:18rpx}
.secondary-btn{margin:0;border:1px solid var(--midnight-line);border-radius:999rpx;background:transparent;color:var(--midnight-ink);font-size: 24rpx}

.search-input-row { background: var(--surface); }
.search-box__input { height: 88rpx; font-size: 30rpx; }
.category-tab, .availability-option, .session-mode { min-height: 88rpx; display: flex; align-items: center; justify-content: center; }
.availability-toggle { flex-wrap: wrap; gap: 12rpx; }
.result-card__title { font-size: 32rpx; line-height: 1.5; overflow-wrap: anywhere; }
.result-card__status { color: var(--primary); background: var(--primary-soft); flex-shrink: 0; }
.result-card__status.carpool { color: var(--success); background: var(--success-soft); }
.result-card__sub { font-size: 30rpx; }
.results { max-height: none; }
</style>
