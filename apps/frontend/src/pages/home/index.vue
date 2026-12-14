<template>
  <view class="page-shell">
    <view v-if="store.isLoggedIn && !isMerchant && loading && !home" class="panel home-state">
      <view class="home-state__title">正在找今晚可进的场次…</view>
      <view class="home-state__sub">场次、车次和社区动态正在同步。</view>
    </view>
    <view v-else-if="store.isLoggedIn && !isMerchant && loadError && !home" class="panel home-state">
      <view class="home-state__title">首页暂时没有打开</view>
      <view class="home-state__sub">{{ loadError }}</view>
      <button class="ghost-btn" @click="retryLoad">重新加载</button>
    </view>
    <view v-else-if="isMerchant" class="merchant-dashboard">
      <view class="panel merchant-dashboard__hero">
        <view class="eyebrow">商家首页</view>
        <view class="merchant-dashboard__title">{{ primaryStore?.name || merchantWorkbench?.merchant?.name || "我的店铺" }}</view>
        <picker v-if="merchantStores.length > 1" :range="merchantStores" range-key="name" :value="storeIndex" @change="switchStore">
          <view class="current-store">切换门店 ⌄</view>
        </picker>
        <view class="merchant-dashboard__sub">{{ primaryStore?.city || "" }} · {{ primaryStore?.address || "暂无门店地址" }}</view>
        <view class="merchant-dashboard__stats">
          <view><b>{{ merchantScripts.length }}</b><text>本店剧本</text></view>
          <view><b>{{ merchantDms.length }}</b><text>DM</text></view>
          <view><b>{{ merchantSessions.length }}</b><text>本店场次</text></view>
        </view>
      </view>

      <view class="merchant-actions">
        <button class="primary-btn" @click="goMerchantPublish">发布场次</button>
        <button class="ghost-btn" @click="goDrop">临时放车</button>
        <button class="ghost-btn" @click="goCreateScript">添加剧本</button>
        <button class="ghost-btn" @click="goMerchantSessions">查看全部场次</button>
        <button class="ghost-btn" @click="goSchedule('merchant')">排班日历</button>
        <button class="ghost-btn" @click="goMemberships">会员管理</button>
      </view>

      <view class="section merchant-section">
        <view class="section-title"><view><view class="section-title__main">正在进行</view><view class="section-title__sub">抢车、拼车或已经开始的场次</view></view></view>
        <view v-if="activeMerchantSessions.length" class="merchant-session-list"><view v-for="session in activeMerchantSessions.slice(0, 3)" :key="session.id" class="panel merchant-session-card"><view><view class="merchant-session-card__title">{{ session.title }}</view><view class="merchant-session-card__meta">{{ formatTime(session.startsAt) }} · {{ session.type === "grab" ? "抢车" : "拼车" }} · {{ merchantOrderCount(session.id) }} 人已报名</view></view><view class="merchant-session-card__status">{{ sessionStatusLabel(session) }}</view><button class="ghost-btn" v-if="session.carGroups.length" @click="goMerchantCarGroups(session)">查看车次</button></view></view>
        <view v-else class="panel merchant-empty">当前没有正在进行的场次。</view>
      </view>

      <view class="section merchant-section">
        <view class="section-title"><view><view class="section-title__main">未开始</view><view class="section-title__sub">已发布、等待开场的场次</view></view></view>
        <view v-if="upcomingMerchantSessions.length" class="merchant-session-list"><view v-for="session in upcomingMerchantSessions.slice(0, 3)" :key="session.id" class="panel merchant-session-card"><view><view class="merchant-session-card__title">{{ session.title }}</view><view class="merchant-session-card__meta">{{ formatTime(session.startsAt) }} · {{ session.type === "grab" ? "抢车" : "拼车" }} · {{ merchantOrderCount(session.id) }} 人已报名</view></view><view class="merchant-session-card__status">{{ session.carGroups?.length || 0 }} 个车次</view><button class="ghost-btn" v-if="session.carGroups.length" @click="goMerchantCarGroups(session)">查看车次</button></view></view>
        <view v-else class="panel merchant-empty">当前没有未开始的场次。</view>
      </view>
      <view class="section merchant-section">
        <view class="section-title"><view class="section-title__main">本店剧本</view><button v-if="primaryStore" class="ghost-btn" @click="goDetail('store', primaryStore.id)">查看门店本单</button></view>
        <view v-if="merchantScripts.length" class="merchant-rail">
          <view v-for="script in merchantScripts.slice(0, 4)" :key="script.id" class="panel merchant-script-card" @click="goDetail('script', script.id)">
            <image :src="script.cover" mode="aspectFill" />
            <view class="merchant-script-card__title">{{ script.title }}</view>
            <view class="merchant-script-card__meta">{{ script.type }} · {{ script.characters?.length || 0 }} 个角色 · {{ script.rating ? `${ratingStars(script.rating)} ${script.rating}` : "☆☆☆☆☆ 暂无评分" }}</view>
          </view>
        </view>
        <view v-else class="panel merchant-empty">还没有本店剧本 <button class="ghost-btn" @click="goCreateScript">去添加</button></view>
      </view>

      <view class="section merchant-section">
        <view class="section-title"><view><view class="section-title__main">本店 DM</view><view class="section-title__sub">查看主持人和擅长类型</view></view><button class="ghost-btn merchant-dm-manage" @click="goMerchantDm">管理 DM</button></view>
        <view v-if="merchantDms.length" class="merchant-dm-list">
          <view v-for="dm in merchantDms.slice(0, 4)" :key="dm.id" class="panel merchant-dm-card" @click="goDetail('dm', dm.id)">
            <image :src="dm.avatar" mode="aspectFill" />
            <view><view class="merchant-dm-card__name">{{ dm.alias || dm.name }}</view><view class="merchant-dm-card__meta">{{ ratingStars(dm.rating) }} {{ dm.rating || "暂无评分" }} · {{ dm.specialties?.slice?.(0, 2)?.join(" / ") || "暂无擅长类型" }}</view><view class="merchant-dm-card__status">{{ dm.sessions?.length ? `已主持 ${dm.sessions.length} 场` : "暂无排期" }}</view></view>
          </view>
        </view>
        <view v-else class="panel merchant-empty">还没有关联 DM，请先在门店中配置。</view>
      </view>
    </view>
    <view v-else class="player-discovery-page">
      <view v-if="store.profile?.roles?.includes('dm')" class="panel dm-schedule-entry"><view><view class="section-title__main">我的排班</view><view class="section-title__sub">查看本月安排与接车记录</view></view><button class="ghost-btn" @click="goSchedule('dm')">查看日历</button></view>
      <view class="discovery-topbar">
        <view class="discovery-topbar__identity">
          <view class="discovery-topbar__mark">局</view>
          <view class="discovery-topbar__brand">入局</view>
          <button class="discovery-topbar__city" aria-label="切换场次浏览城市" @click="goBrowseCity">{{ browsingCity || "全部城市" }} ⌄</button>
        </view>
        <view class="discovery-search" @click="goCommunitySearch">
          <text class="discovery-search__icon">⌕</text>
          <input
            v-model="homeKeyword"
            placeholder="搜索场次、剧本、门店或 DM"
            confirm-type="search"
            @click.stop
            @confirm="goCommunitySearch"
          />
          <text class="discovery-search__action">搜索</text>
        </view>
      </view>

      <scroll-view scroll-x class="quick-entry-rail" :show-scrollbar="false">
        <view class="quick-entry-rail__inner">
          <view class="quick-entry" @click="goAllSessions"><view class="quick-entry__icon quick-entry__icon--rose">车</view><text>抢车 / 拼车</text></view>
          <view class="quick-entry" @click="goScriptLibrary"><view class="quick-entry__icon quick-entry__icon--amber">本</view><text>剧本库</text></view>
          <view class="quick-entry" @click="goCommunity"><view class="quick-entry__icon quick-entry__icon--blue">圈</view><text>社区</text></view>
          <view class="quick-entry" @click="goSearch('store')"><view class="quick-entry__icon quick-entry__icon--slate">店</view><text>找门店</text></view>
        </view>
      </scroll-view>

      <view v-if="!store.isLoggedIn" class="home-entry-board discovery-session-section">
        <view class="discovery-section-heading"><view class="discovery-section-heading__title">场次预览</view><button class="ghost-btn" @click="store.ensureLogin()">登录</button></view>
        <view v-if="loading" class="compact-session-empty">正在读取场次…</view>
        <view v-else-if="loadError" class="compact-session-empty">{{ loadError }} <button class="ghost-btn" @click="retryLoad">重试</button></view>
        <view v-for="item in guestPreviews" :key="item.id" class="compact-session-card">
          <view class="compact-session-card__title">{{ item.title }}</view>
          <view class="compact-session-card__meta"><text>{{ formatTime(item.startsAt || '') }}</text><text>{{ item.city }}</text></view>
        </view>
        <button class="ghost-btn" @click="goAllCitiesSessions">查看全部场次</button>
      </view>
      <view v-else class="home-entry-board discovery-session-section">
        <view class="discovery-section-heading">
          <view><view class="discovery-section-heading__title">{{ browsingCity ? "同城拼本" : "近期可报名" }}</view><view class="discovery-section-heading__sub">优先展示当前可以报名的场次</view></view>
          <view class="discovery-section-heading__action" @click="goAllSessions">查看全部</view>
        </view>
        <view v-if="recommendedSessions.length" class="compact-session-list">
          <view v-for="session in recommendedSessions" :key="session.id" class="compact-session-card">
            <view class="compact-session-card__top">
              <view class="compact-session-card__tag" :class="{ 'compact-session-card__tag--carpool': session.type === 'carpool' }">{{ session.type === "grab" ? "抢车" : "拼车" }}</view>
              <view v-if="session.isVipOnlyNow" class="compact-session-card__tag">VIP 首轮</view>
              <view class="compact-session-card__title">{{ session.title }}</view>
            </view>
            <view class="compact-session-card__meta"><text>{{ formatTime(session.startsAt) }}</text><text>{{ session.location }} · {{ session.distanceKm }} km</text><text>{{ compactSeatText(session) }} · ¥{{ session.price }}/人</text></view>
            <view class="compact-session-card__bottom">
              <view class="compact-session-card__roles"><text>可选角色</text><text v-for="role in availableRoles(session).slice(0, 2)" :key="role.id" class="compact-role">{{ role.name }}</text><text v-if="availableRoles(session).length > 2" class="compact-role">+{{ availableRoles(session).length - 2 }}</text></view>
              <button class="primary-btn compact-session-card__btn" @click="goOrder(session.id)">{{ session.type === "grab" ? "立即抢车" : "立即补位" }}</button>
            </view>
          </view>
        </view>
        <view v-else class="compact-session-empty"><view>当前没有可进入的场次</view><button class="ghost-btn compact-session-empty__btn" @click="goAllCitiesSessions">查看全部场次</button></view>
      </view>

      <view v-if="store.isLoggedIn" class="home-library">
        <view class="discovery-section-heading"><view class="discovery-section-heading__title">剧本库</view><view class="discovery-section-heading__action" @click="goScriptLibrary">查看全部</view></view>
        <scroll-view scroll-x :show-scrollbar="false" class="home-library__rail">
          <view class="home-library__items">
            <view v-for="script in home?.scripts.slice(0, 6)" :key="script.id" class="home-library__book" @click="goDetail('script', script.id)">
              <image :src="script.cover" mode="aspectFill" />
              <view class="home-library__title">{{ script.title }}</view>
              <view class="home-library__meta">{{ script.type }} · {{ script.rating ? `${ratingStars(script.rating)} ${script.rating}` : '暂无评分' }}</view>
            </view>
          </view>
        </scroll-view>
        <view v-if="!home?.scripts.length" class="home-library__meta">暂无剧本，进入剧本库查看更新。</view>
      </view>

    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onPullDownRefresh, onShow } from "@dcloudio/uni-app";
import { api } from "../../lib/api";
import { formatTime, ratingStars } from "../../lib/format";
import { resolveMerchantStoreId, setCurrentMerchantStoreId } from "../../lib/merchant-store";
import { useAppStore } from "../../stores/app";
import type { HomeFeed, MerchantWorkbench, SearchResult, SessionCard, SessionRole } from "../../types";

const store = useAppStore();
const home = ref<HomeFeed | null>(null);
const merchantWorkbench = ref<MerchantWorkbench | null>(null);
function goSchedule(view: "merchant" | "dm") { uni.navigateTo({ url: `/pages/schedule/index?view=${view}` }); }
const grabSessions = ref<SessionCard[]>([]);
const carpoolSessions = ref<SessionCard[]>([]);
const homeKeyword = ref("");
const guestSessions = ref<SearchResult[]>([]);
const guestPreviews = computed(() => guestSessions.value.filter(item => !browsingCity.value || item.city === browsingCity.value).slice(0, 3));
const cityChoice = ref<{ kind: "city"; city: string } | { kind: "all" | "profile" }>();
const browsingCity = computed(() => {
  if (cityChoice.value?.kind === "all") return "";
  if (cityChoice.value?.kind === "city") return cityChoice.value.city;
  return store.profile?.city || (store.isLoggedIn ? home.value?.hero.city || "广州" : "");
});
function goBrowseCity() {
  uni.navigateTo({ url: "/pages/community/city?scope=session" });
}
const loading = ref(false);
const loadError = ref("");

const isMerchant = computed(() => !!store.profile?.roles?.includes("merchant"));
const visibleGrabSessions = computed(() =>
  grabSessions.value.filter((session) => canEnterSession(session) && (!browsingCity.value || session.city === browsingCity.value))
);
const visibleCarpoolSessions = computed(() =>
  carpoolSessions.value.filter((session) => canEnterSession(session) && (!browsingCity.value || session.city === browsingCity.value))
);
const recommendedSessions = computed(() =>
  [
    visibleGrabSessions.value[0],
    visibleCarpoolSessions.value[0],
    ...visibleGrabSessions.value.slice(1),
    ...visibleCarpoolSessions.value.slice(1)
  ].filter((session): session is SessionCard => !!session).slice(0, 2)
);
const merchantStores = computed(() => merchantWorkbench.value?.stores || []);
const selectedStoreId = ref("");
const storeIndex = computed(() => Math.max(0, merchantStores.value.findIndex(item => item.id === selectedStoreId.value)));
const primaryStore = computed(() => merchantStores.value[storeIndex.value]);
const inCurrentStore = (id?: string) => id ? id === selectedStoreId.value : merchantStores.value.length === 1;
const merchantSessions = computed(() => (merchantWorkbench.value?.sessions || []).filter(session => inCurrentStore(session.storeId)));
const merchantScripts = computed(() => (merchantWorkbench.value?.scripts || []).filter(script => inCurrentStore(script.storeId)));
const merchantDms = computed(() => (merchantWorkbench.value?.dms || []).filter(dm => inCurrentStore(dm.residentStoreId)));
const activeMerchantSessions = computed(() => merchantSessions.value.filter((session) => ["vip_grabbing", "public_grabbing", "carpooling", "in_progress"].includes(session.status || "")));
const upcomingMerchantSessions = computed(() => merchantSessions.value.filter((session) => ["scheduled", "registration_closed", "formed"].includes(session.status || "")));
function switchStore(event: { detail: { value: number | string } }) {
  const id = merchantStores.value[Number(event.detail.value)]?.id;
  if (!id) return;
  selectedStoreId.value = id;
  setCurrentMerchantStoreId(store.currentUserId, id);
}

async function loadHome() {
  loading.value = true;
  loadError.value = "";
  try {
    if (!store.isLoggedIn) {
      guestSessions.value = await api.browseDiscovery("", "session");
      return;
    }
    if (store.currentUserId && !store.profile) await store.refreshProfile();
    if (isMerchant.value) {
      merchantWorkbench.value = await api.getMerchantWorkbench(store.currentUserId);
      selectedStoreId.value = resolveMerchantStoreId(store.currentUserId, merchantStores.value);
      return;
    }
    const [homeFeed, grabs, carpools] = await Promise.all([
      api.getHome(store.currentUserId),
      api.listSessions("grab", "popularity", store.currentUserId),
      api.listSessions("carpool", "popularity", store.currentUserId)
    ]);
    home.value = homeFeed;
    grabSessions.value = grabs;
    carpoolSessions.value = carpools;
  } catch (error) {
    loadError.value = (error as Error).message || "加载失败";
  } finally {
    loading.value = false;
  }
}

function merchantOrderCount(sessionId: string) {
  return merchantWorkbench.value?.orders.filter((order) => order.sessionId === sessionId && !["cancelled", "refunded"].includes(order.status)).length || 0;
}

function sessionStatusLabel(session: SessionCard) {
  if (session.status === "carpooling") return "拼车中";
  if (session.status === "in_progress") return "进行中";
  if (session.status === "vip_grabbing") return "VIP 抢车";
  if (session.status === "public_grabbing") return "公开抢车";
  return "已发布";
}

async function refreshHome() {
  try {
    await loadHome();
  } finally {
    uni.stopPullDownRefresh();
  }
}

function retryLoad() {
  loadHome();
}

function canEnterSession(session: SessionCard) {
  if (session.remainingSeats <= 0 || session.currentUserCanGrab === false) return false;
  if (!["vip_grabbing", "public_grabbing", "carpooling"].includes(session.status || "")) return false;
  return Date.parse(session.carpoolEndsAt || session.startsAt) > Date.now();
}

function availableRoles(session: SessionCard): SessionRole[] {
  return session.roles.filter((role) => !role.claimedByOrderId);
}

function compactSeatText(session: SessionCard) {
  const count = session.availableRoleCount ?? availableRoles(session).length ?? session.remainingSeats;
  return session.type === "grab" ? `剩 ${count} 位` : `还差 ${count} 人`;
}

function goSearch(type?: "grab" | "carpool" | "script" | "store") {
  const searchType = type === "store" || type === "script" ? `?category=${type}` : type ? `?type=${type}` : "";
  uni.navigateTo({ url: `/pages/search/index${searchType}` });
}

function goOrder(sessionId: string) {
  uni.navigateTo({ url: `/pages/order/index?sessionId=${sessionId}` });
}

function goAllSessions() {
  uni.navigateTo({ url: `/pages/search/index?category=session&city=${encodeURIComponent(browsingCity.value)}` });
}

function goAllCitiesSessions() {
  uni.navigateTo({ url: "/pages/search/index?category=session&availability=all" });
}

function goCommunitySearch() {
  const keyword = homeKeyword.value.trim();
  uni.navigateTo({ url: `/pages/search/index?category=session&city=${encodeURIComponent(browsingCity.value)}&keyword=${encodeURIComponent(keyword)}` });
}

function goCreateScript() {
  uni.navigateTo({ url: "/pages/merchant/script-create" });
}

function goMerchantPublish() {
  uni.navigateTo({ url: "/pages/merchant/session-create" });
}

function goMerchantSessions() {
  uni.navigateTo({ url: `/pages/search/index?category=session&availability=all&storeId=${encodeURIComponent(selectedStoreId.value)}` });
}
function goDrop() { uni.navigateTo({ url: `/pages/merchant/drop-create?storeId=${encodeURIComponent(selectedStoreId.value)}` }); }
function goMemberships() { uni.navigateTo({ url: `/pages/merchant/memberships?storeId=${encodeURIComponent(selectedStoreId.value)}` }); }

function goMerchantDm() {
  uni.navigateTo({ url: "/pages/merchant/dm-settings" });
}

function goMerchantCarGroups(session: SessionCard) {
  const carGroup = session.carGroups[0];
  if (carGroup) uni.navigateTo({ url: `/pages/car-group/index?sessionId=${session.id}&carGroupId=${carGroup.id}` });
}

function goScriptLibrary() {
  uni.navigateTo({ url: store.isLoggedIn ? "/pages/script-library/index" : "/pages/search/index?category=script" });
}

function goCommunity() {
  if (!store.ensureLogin()) return;
  uni.switchTab({ url: "/pages/community/index" });
}

function goDetail(type: "script" | "store" | "dm", id: string) {
  uni.navigateTo({ url: `/pages/detail/index?type=${type}&id=${id}` });
}

onPullDownRefresh(refreshHome);
onShow(() => {
  cityChoice.value = uni.getStorageSync(`jubensha.sessionBrowseCity:${store.currentUserId || "guest"}`) || undefined;
  loadHome();
});
</script>

<style scoped>
.dm-schedule-entry { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; padding: 22rpx; margin: 18rpx 0; }
.dm-schedule-entry button { flex-shrink: 0; margin: 0; }
.merchant-dashboard { padding-top: calc(18rpx + env(safe-area-inset-top)); padding-bottom: 80rpx; }
.merchant-dashboard__hero { padding: 28rpx; background: var(--midnight-panel); }
.merchant-dashboard__title { margin-top: 10rpx; color: var(--midnight-ink); font: 700 44rpx Georgia, "Noto Serif SC", serif; }
.merchant-dashboard__sub { margin-top: 8rpx; color: var(--midnight-muted); font-size: 23rpx; }
.current-store { display: inline-flex; margin-top: 10rpx; padding: 10rpx 14rpx; border: 1px solid var(--line); border-radius: 12rpx; color: var(--primary); font-size: 24rpx; }
.merchant-dashboard__stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10rpx; margin-top: 24rpx; padding-top: 20rpx; border-top: 1px solid var(--midnight-line); }
.merchant-dashboard__stats view { text-align: center; }
.merchant-dashboard__stats b, .merchant-dashboard__stats text { display: block; }
.merchant-dashboard__stats b { color: var(--midnight-rose); font-size: 34rpx; }
.merchant-dashboard__stats text { margin-top: 4rpx; color: var(--midnight-muted); font-size: 20rpx; }
.merchant-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 12rpx; margin: 18rpx 0 28rpx; }
.merchant-actions button { width: 100%; min-width: 0; }
.merchant-section { margin-bottom: 28rpx; }
.merchant-rail { display: flex; gap: 14rpx; overflow-x: auto; padding-bottom: 6rpx; }
.merchant-script-card { flex: 0 0 245rpx; overflow: hidden; background: var(--midnight-panel); }
.merchant-script-card image { width: 100%; height: 190rpx; }
.merchant-script-card__title { padding: 14rpx 14rpx 0; color: var(--midnight-ink); font-size: 25rpx; font-weight: 800; }
.merchant-script-card__meta { padding: 8rpx 14rpx 16rpx; color: var(--midnight-muted); font-size: 20rpx; line-height: 1.45; }
.merchant-dm-list, .merchant-session-list { display: flex; flex-direction: column; gap: 12rpx; }
.merchant-dm-manage { flex-shrink: 0; min-height: 88rpx; margin: 0; padding: 0 20rpx; }
.merchant-dm-card { display: flex; align-items: center; gap: 14rpx; padding: 16rpx; background: var(--midnight-panel); }
.merchant-dm-card image { flex: 0 0 auto; width: 76rpx; height: 76rpx; border-radius: 24rpx; }
.merchant-dm-card__name, .merchant-session-card__title { color: var(--midnight-ink); font-size: 26rpx; font-weight: 800; }
.merchant-dm-card__meta, .merchant-dm-card__status, .merchant-session-card__meta { margin-top: 6rpx; color: var(--midnight-muted); font-size: 21rpx; }
.merchant-session-card { display: grid; grid-template-columns: 1fr auto; gap: 10rpx 14rpx; align-items: center; padding: 18rpx; background: var(--midnight-panel); }
.merchant-session-card__status { justify-self: end; padding: 7rpx 10rpx; border-radius: 999rpx; color: var(--midnight-rose); background: rgba(236, 118, 92, .14); font-size: 20rpx; }
.merchant-session-card button { grid-column: 1 / -1; justify-self: start; margin: 0; }
.merchant-empty { display: flex; align-items: center; justify-content: space-between; padding: 22rpx; color: var(--midnight-muted); background: var(--midnight-panel); font-size: 23rpx; }
.merchant-empty button { margin: 0; }

.hero {
  padding: 34rpx;
  margin-bottom: 28rpx;
  background:
    radial-gradient(circle at 82% 12%, rgba(216, 169, 95, 0.46), transparent 24%),
    linear-gradient(135deg, rgba(116, 45, 29, 0.98), rgba(208, 96, 58, 0.9)),
    #742d1d;
  color: #fff8ef;
}

.hero__meta {
  font-size: 24rpx;
  letter-spacing: 2rpx;
  opacity: 0.84;
}

.hero__headline {
  margin-top: 18rpx;
  font-size: 56rpx;
  font-weight: 800;
  line-height: 1.12;
}

.hero__sub {
  margin-top: 16rpx;
  line-height: 1.62;
  font-size: 26rpx;
  opacity: 0.92;
}

.hero__btn {
  margin-top: 30rpx;
  background: #fff8ef;
  color: #742d1d;
}

.home-session-search {
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding: 12rpx 18rpx;
  margin-top: 24rpx;
  border-radius: 18rpx;
  color: var(--midnight-muted);
  background: var(--midnight-panel-soft);
  font-size: 22rpx;
}

.home-session-search input { flex: 1; min-width: 0; height: 54rpx; color: var(--midnight-ink); font-size: 22rpx; }
.home-session-search text:last-child { color: var(--midnight-rose); font-weight: 800; }

.hero__quick {
  display: flex;
  align-items: center;
  gap: 18rpx;
  padding: 20rpx 24rpx;
  margin-bottom: 28rpx;
}

.hero__quick-label {
  flex: 0 0 auto;
  color: var(--accent-deep);
  font-size: 24rpx;
  font-weight: 800;
}

.hero__quick-list {
  display: flex;
  flex: 1;
  gap: 12rpx;
  overflow-x: auto;
}

.hero__quick-item {
  flex: 0 0 auto;
  padding: 10rpx 16rpx;
  border-radius: 999rpx;
  background: rgba(208, 96, 58, 0.1);
  color: var(--accent-deep);
  font-size: 23rpx;
  font-weight: 700;
}

.home-entry-board {
  margin-bottom: 28rpx;
}

.compact-session-list {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.compact-session-card {
  position: relative;
  overflow: hidden;
  padding: 20rpx 22rpx;
}

.compact-session-card::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  width: 6rpx;
  height: 100%;
  background: var(--midnight-coral);
}

.compact-session-card__top,
.compact-session-card__meta,
.compact-session-card__bottom,
.compact-session-card__roles {
  display: flex;
  align-items: center;
}

.compact-session-card__top {
  gap: 10rpx;
}

.compact-session-card__tag {
  flex: 0 0 auto;
  padding: 5rpx 10rpx;
  border-radius: 8rpx;
  color: var(--midnight-rose);
  background: rgba(236, 118, 92, 0.14);
  font-size: 20rpx;
  font-weight: 800;
}

.compact-session-card__tag--carpool {
  color: #85d5ba;
  background: rgba(126, 188, 164, 0.14);
}

.compact-session-card__title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--midnight-ink);
  font-size: 30rpx;
  font-weight: 800;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.compact-session-card__meta {
  flex-wrap: wrap;
  gap: 8rpx 18rpx;
  margin-top: 13rpx;
  color: var(--midnight-muted);
  font-size: 21rpx;
}

.compact-session-card__bottom {
  justify-content: space-between;
  gap: 14rpx;
  margin-top: 14rpx;
  padding-top: 12rpx;
  border-top: 1px solid var(--midnight-line);
}

.compact-session-card__roles {
  flex: 1;
  min-width: 0;
  flex-wrap: wrap;
  gap: 7rpx;
  color: var(--midnight-muted);
  font-size: 20rpx;
}

.compact-role {
  padding: 5rpx 9rpx;
  border-radius: 7rpx;
  color: var(--midnight-rose);
  background: rgba(188, 165, 217, 0.14);
}

.compact-session-card__btn {
  flex: 0 0 auto;
  min-width: 150rpx;
  margin: 0;
  padding: 0 20rpx;
  font-size: 22rpx;
}

.compact-session-empty {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18rpx;
  padding: 24rpx;
  color: var(--midnight-muted);
  font-size: 23rpx;
}

.compact-session-empty__btn {
  flex: 0 0 auto;
  margin: 0;
}

.entry-tabs {
  display: grid;
  grid-template-columns: 1fr 1px 1fr;
  align-items: center;
  padding: 24rpx;
  background:
    linear-gradient(135deg, rgba(255, 248, 239, 0.96), rgba(246, 230, 212, 0.9)),
    #fff8ef;
}

.entry-tabs__item {
  text-align: center;
}

.entry-tabs__num {
  color: var(--accent-deep);
  font-size: 46rpx;
  font-weight: 800;
}

.entry-tabs__label {
  margin-top: 4rpx;
  color: var(--text-soft);
  font-size: 24rpx;
}

.entry-tabs__divider {
  height: 58rpx;
  background: rgba(116, 45, 29, 0.16);
}

.section {
  margin-bottom: 32rpx;
}

.section__pills {
  margin-bottom: 18rpx;
}

.session-card {
  position: relative;
  overflow: hidden;
  padding: 26rpx;
}

.session-card::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  width: 8rpx;
  height: 100%;
  background: var(--accent);
}

.session-card--carpool::before {
  background: var(--mint);
}

.session-card__top {
  display: flex;
  justify-content: space-between;
  gap: 18rpx;
}

.session-card__main {
  flex: 1;
  min-width: 0;
}

.session-card__tag {
  display: inline-flex;
  padding: 7rpx 16rpx;
  border-radius: 999rpx;
  background: rgba(208, 96, 58, 0.14);
  color: #742d1d;
  font-size: 22rpx;
  font-weight: 700;
  margin-bottom: 12rpx;
}

.session-card__tag--mint {
  background: rgba(126, 188, 164, 0.2);
  color: #276b57;
}

.session-card__title {
  color: var(--text-main);
  font-size: 33rpx;
  font-weight: 800;
  line-height: 1.32;
}

.session-card__price {
  flex-shrink: 0;
  color: #742d1d;
  font-size: 30rpx;
  font-weight: 800;
}

.session-card__meta,
.session-card__stats,
.session-card__status-row,
.session-card__cta-row {
  display: flex;
  flex-wrap: wrap;
  gap: 14rpx;
  align-items: center;
}

.car-group-list {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 18rpx;
}

.car-group-chip {
  flex: 1 1 42%;
  min-width: 220rpx;
  padding: 14rpx 16rpx;
  border-radius: 18rpx;
  background: rgba(116, 45, 29, 0.07);
}

.car-group-chip--mint {
  background: rgba(126, 188, 164, 0.13);
}

.car-group-chip__title {
  color: var(--text-main);
  font-size: 24rpx;
  font-weight: 800;
}

.car-group-chip__sub {
  margin-top: 5rpx;
  color: var(--text-soft);
  font-size: 22rpx;
}

.session-card__meta,
.session-card__stats {
  margin-top: 16rpx;
  color: var(--text-soft);
  font-size: 24rpx;
}

.session-card__status-row {
  justify-content: space-between;
  margin-top: 20rpx;
  padding: 18rpx;
  border-radius: 22rpx;
  background: rgba(255, 255, 255, 0.58);
}

.session-card__status {
  padding: 8rpx 16rpx;
  border-radius: 999rpx;
  background: rgba(208, 96, 58, 0.16);
  color: var(--accent-deep);
  font-size: 23rpx;
  font-weight: 800;
}

.session-card__status--vip {
  background: rgba(216, 169, 95, 0.26);
}

.session-card__status--carpool {
  background: rgba(126, 188, 164, 0.2);
  color: #276b57;
}

.session-card__seats {
  color: var(--text-soft);
  font-size: 24rpx;
}

.session-card__roles {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 18rpx;
}

.role-chip {
  padding: 10rpx 16rpx;
  border-radius: 999rpx;
  background: rgba(116, 45, 29, 0.08);
  color: var(--text-main);
  font-size: 23rpx;
  font-weight: 700;
}

.role-chip--more {
  color: var(--text-soft);
}

.session-card__cta-row {
  justify-content: flex-end;
  margin-top: 22rpx;
}

.session-card__btn {
  width: 100%;
}

.compact-btn {
  min-height: 64rpx;
  padding: 0 22rpx;
  font-size: 24rpx;
}

.home-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 76rpx 34rpx;
  text-align: center;
}

.home-state__title {
  color: var(--accent-deep);
  font-size: 30rpx;
  font-weight: 800;
}

.home-state__sub {
  margin: 12rpx 0 26rpx;
  color: var(--text-soft);
  font-size: 23rpx;
  line-height: 1.55;
}

.community-preview__list {
  display: flex;
  gap: 18rpx;
  overflow-x: auto;
  padding-bottom: 8rpx;
}

.community-preview__card {
  flex: 0 0 500rpx;
  padding: 22rpx;
}

.community-preview__meta,
.community-preview__footer {
  display: flex;
  justify-content: space-between;
  gap: 12rpx;
  color: var(--text-soft);
  font-size: 21rpx;
}

.community-preview__meta text:first-child {
  color: var(--accent);
  font-weight: 700;
}

.community-preview__title {
  margin-top: 16rpx;
  color: var(--accent-deep);
  font-size: 29rpx;
  font-weight: 800;
}

.community-preview__body {
  min-height: 68rpx;
  margin-top: 10rpx;
  color: var(--text-main);
  font-size: 24rpx;
  line-height: 1.55;
}

.community-preview__body--spoiler {
  color: var(--text-soft);
}

.community-preview__footer {
  justify-content: flex-start;
  margin-top: 18rpx;
}

.community-preview__empty {
  color: var(--text-soft);
}

.community-topics {
  padding: 24rpx;
}

.community-topics__list {
  display: flex;
  flex-wrap: wrap;
  gap: 14rpx;
  margin-top: 18rpx;
}

.community-topics__item {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding: 12rpx 16rpx;
  color: var(--accent-deep);
  background: rgba(208, 96, 58, 0.1);
  border-radius: 999rpx;
  font-size: 23rpx;
  font-weight: 700;
}

.community-topics__count {
  color: var(--text-soft);
  font-size: 20rpx;
}

.script-library {
  padding-top: 4rpx;
}

.script-library__actions {
  display: flex;
  gap: 12rpx;
  align-items: center;
}

.script-rail {
  display: flex;
  gap: 18rpx;
  overflow-x: auto;
  padding-bottom: 8rpx;
}

.script-card {
  flex: 0 0 560rpx;
  overflow: hidden;
}

.script-card__cover {
  width: 100%;
  height: 260rpx;
}

.script-card__body {
  padding: 20rpx;
}

.script-card__title {
  color: var(--text-main);
  font-size: 31rpx;
  font-weight: 800;
}

.script-card__meta,
.script-card__intro {
  margin-top: 8rpx;
  color: var(--text-soft);
  font-size: 23rpx;
  line-height: 1.5;
}

.script-card__intro {
  min-height: 68rpx;
}

.script-card__footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 16rpx;
}

.script-card__rating {
  color: var(--accent-deep);
  font-size: 25rpx;
  font-weight: 800;
}

.script-card__action {
  color: var(--text-soft);
  font-size: 23rpx;
}

.grid-two {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18rpx;
  margin-bottom: 18rpx;
}

.info-card {
  display: flex;
  gap: 16rpx;
  padding: 18rpx;
}

.info-card__avatar {
  width: 92rpx;
  height: 92rpx;
  border-radius: 22rpx;
}

.info-card__main {
  flex: 1;
  min-width: 0;
}

.info-card__title {
  font-size: 28rpx;
  font-weight: 700;
}

.info-card__sub {
  margin-top: 6rpx;
  font-size: 22rpx;
  color: var(--text-soft);
}

.midnight-hero {
  background: #17151c;
  border-color: var(--midnight-line);
}

.hero__meta,
.hero__sub {
  color: var(--midnight-muted);
}

.hero__headline {
  color: var(--midnight-ink);
  font-family: Georgia, "Noto Serif SC", "Songti SC", serif;
}

.mood-filter,
.session-card__moods {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}

.mood-filter {
  margin-top: 24rpx;
}

.mood-filter__item,
.mood-chip {
  padding: 9rpx 16rpx;
  border: 1px solid #574766;
  border-radius: 999rpx;
  color: var(--midnight-rose);
  font-size: 21rpx;
}

.mood-filter__item--active {
  border-color: var(--midnight-coral);
  background: rgba(236, 118, 92, 0.16);
  color: #fff;
}

.hero__btn {
  color: #fff;
  background: var(--midnight-coral);
}

.player-session-board .section-title__main,
.section-title__main,
.session-card__title,
.car-group-chip__title,
.info-card__title {
  color: var(--midnight-ink);
}

.entry-tabs,
.session-card__status-row,
.car-group-chip,
.car-group-chip--mint {
  background: var(--midnight-panel-soft);
}

.entry-tabs__num,
.session-card__price,
.session-card__status,
.community-preview__meta text:first-child,
.community-preview__title,
.community-topics__item,
.script-card__rating {
  color: var(--midnight-rose);
}

.session-card::before {
  background: var(--midnight-coral);
}

.session-card--carpool::before {
  background: var(--midnight-violet);
}

.session-card__tag,
.session-card__tag--mint,
.session-card__status--vip,
.session-card__status--carpool,
.role-chip,
.community-topics__item {
  background: rgba(188, 165, 217, 0.14);
  color: var(--midnight-rose);
}

.session-card__moods {
  margin-top: 18rpx;
}

.script-card,
.community-preview__card,
.info-card {
  background: var(--midnight-panel);
}

.player-discovery-page {
  --discovery-ink: #241f26;
  --discovery-muted: #817981;
  --discovery-paper: #f6f3f1;
  --discovery-card: #ffffff;
  --discovery-line: #ebe5e2;
  --discovery-accent: #e56f62;
  min-height: 100vh;
  margin: -28rpx -24rpx 0;
  padding-bottom: calc(168rpx + env(safe-area-inset-bottom));
  color: var(--discovery-ink);
  background: var(--discovery-paper);
}

.discovery-topbar {
  padding: calc(30rpx + env(safe-area-inset-top)) 24rpx 22rpx;
  background: #282332;
}

.discovery-topbar__identity {
  display: flex;
  align-items: center;
  min-height: 58rpx;
}

.discovery-topbar__mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 50rpx;
  height: 50rpx;
  border-radius: 16rpx 16rpx 6rpx;
  color: #282332;
  background: #fff;
  font: 800 27rpx Georgia, "Noto Serif SC", serif;
  transform: rotate(-5deg);
}

.discovery-topbar__brand {
  margin-left: 12rpx;
  color: #fff;
  font: 800 34rpx Georgia, "Noto Serif SC", serif;
  letter-spacing: 2rpx;
}

.discovery-topbar__city {
  margin: 0 0 0 auto;
  min-height: 76rpx;
  display: flex;
  align-items: center;
  line-height: 1.2;
  padding: 9rpx 15rpx;
  border: 1px solid rgba(255, 255, 255, .14);
  border-radius: 999rpx;
  color: rgba(255, 255, 255, .78);
  font-size: 21rpx;
}
.discovery-topbar__city::after { border: 0; }

.discovery-search {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-top: 18rpx;
  padding: 0 18rpx;
  min-height: 74rpx;
  border: 1px solid rgba(255, 255, 255, .08);
  border-radius: 20rpx;
  color: rgba(255, 255, 255, .6);
  background: #3b3546;
}

.discovery-search input {
  flex: 1;
  min-width: 0;
  height: 70rpx;
  color: #fff;
  font-size: 23rpx;
}

.discovery-search__icon { font-size: 30rpx; }
.discovery-search__action { color: #f3b0a9; font-size: 22rpx; font-weight: 800; }

.quick-entry-rail {
  width: 100%;
  white-space: nowrap;
  background: #fff;
  border-bottom: 1px solid var(--discovery-line);
}

.quick-entry-rail__inner {
  display: inline-flex;
  min-width: 100%;
  box-sizing: border-box;
  justify-content: space-around;
  gap: 10rpx;
  padding: 22rpx 18rpx 20rpx;
}

.quick-entry {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 9rpx;
  min-width: 104rpx;
  color: #484047;
  font-size: 21rpx;
  font-weight: 700;
}

.quick-entry__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 74rpx;
  height: 74rpx;
  border-radius: 22rpx;
  color: #fff;
  font: 800 28rpx Georgia, "Noto Serif SC", serif;
  box-shadow: 0 8rpx 18rpx rgba(54, 43, 52, .1);
}

.quick-entry__icon--rose { background: #e66f65; }
.quick-entry__icon--amber { background: #e9a74d; }
.quick-entry__icon--blue { background: #668cc8; }
.quick-entry__icon--slate { background: #726b80; }

.discovery-session-section {
  margin: 22rpx 14rpx 0;
  padding: 24rpx 18rpx 18rpx;
  border: 1px solid var(--discovery-line);
  border-radius: 24rpx;
  background: #fff;
}

.discovery-section-heading {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 18rpx;
  margin-bottom: 18rpx;
}

.discovery-section-heading__title { color: var(--discovery-ink); font-size: 29rpx; font-weight: 800; }
.discovery-section-heading__sub { margin-top: 6rpx; color: var(--discovery-muted); font-size: 20rpx; }
.discovery-section-heading__action { flex: 0 0 auto; color: var(--discovery-accent); font-size: 21rpx; font-weight: 800; }

.player-discovery-page .compact-session-list { gap: 12rpx; }
.player-discovery-page .compact-session-card { border: 1px solid #eee8e5; border-radius: 18rpx; background: #fcfaf9; box-shadow: none; }
.player-discovery-page .compact-session-card__title { color: var(--discovery-ink); }
.player-discovery-page .compact-session-card__meta,
.player-discovery-page .compact-session-card__roles { color: var(--discovery-muted); }
.player-discovery-page .compact-session-card__bottom { border-top-color: #ebe5e2; }
.player-discovery-page .compact-session-empty { border: 1px dashed #ded5d1; border-radius: 18rpx; color: var(--discovery-muted); background: #fcfaf9; }

/* Final light theme pass for the discovery and merchant surfaces. */
.player-discovery-page,
.merchant-dashboard {
  background: var(--bg-ink);
  color: var(--text-main);
}

.discovery-topbar {
  background: var(--surface);
  border-bottom: 1px solid var(--line);
}

.discovery-topbar__mark { color: #fff; background: var(--primary); }
.discovery-topbar__brand { color: var(--text-main); }
.discovery-topbar__city { color: var(--text-secondary); border-color: var(--line); background: var(--surface-soft); }
.discovery-search { color: var(--text-secondary); background: var(--surface-soft); border-color: var(--line); }
.discovery-search input { color: var(--text-main); }
.discovery-search__action, .discovery-section-heading__action { color: var(--primary); }
.quick-entry-rail { background: var(--surface); border-color: var(--line); }
.quick-entry { color: var(--text-main); }
.quick-entry__icon { box-shadow: none; }
.quick-entry__icon--rose { background: var(--primary); }
.quick-entry__icon--amber { background: var(--warning); }
.quick-entry__icon--blue { background: #607cae; }
.quick-entry__icon--slate { background: #77717a; }
.discovery-session-section { border-color: var(--line); background: var(--surface); }
.player-discovery-page .compact-session-card { border-color: var(--line); background: #fcfbfa; }
.player-discovery-page .compact-session-card__tag { color: var(--primary); background: var(--primary-soft); }
.player-discovery-page .compact-session-card__tag--carpool { color: var(--success); background: var(--success-soft); }
.player-discovery-page .compact-session-card__bottom { border-top-color: var(--line); }
.player-discovery-page .compact-session-card__btn { background: var(--primary); }

.merchant-dashboard__hero,
.merchant-script-card,
.merchant-dm-card,
.merchant-session-card,
.merchant-empty { background: var(--surface); border-color: var(--line); }
.merchant-dashboard__title,
.merchant-script-card__title,
.merchant-dm-card__name,
.merchant-session-card__title { color: var(--text-main); }
.merchant-dashboard__sub,
.merchant-script-card__meta,
.merchant-dm-card__meta,
.merchant-dm-card__status,
.merchant-session-card__meta { color: var(--text-secondary); }
.merchant-session-card__status { color: var(--success); }
.merchant-actions .primary-btn { background: var(--primary); }
.merchant-actions .ghost-btn,
.merchant-session-card .ghost-btn { color: var(--text-main); background: var(--surface); border-color: var(--line); }

.home-library { margin: 30rpx 24rpx; }
.home-library__rail { white-space: nowrap; width: 100%; }
.home-library__items { display: inline-flex; gap: 20rpx; padding-bottom: 8rpx; }
.home-library__book { width: 196rpx; flex: 0 0 196rpx; white-space: normal; }
.home-library__book image { display: block; width: 196rpx; height: 264rpx; border-radius: 16rpx; background: var(--surface-soft); }
.home-library__title { margin-top: 12rpx; font-size: 28rpx; font-weight: 700; color: var(--text-main); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.home-library__meta { margin-top: 6rpx; font-size: 22rpx; color: var(--text-secondary); line-height: 1.5; }

@media (min-width: 700px) {
  .quick-entry-rail__inner { justify-content: center; gap: 42rpx; }
}
</style>
