<template>
  <scroll-view
    scroll-y
    class="page-shell"
    :refresher-enabled="true"
    :refresher-triggered="refreshing"
    @refresherrefresh="refreshHome"
  >
    <view class="hero panel">
      <view class="hero__meta">定位 {{ home?.hero.city || "广州" }}</view>
      <view class="hero__headline">今晚能上的车，都在这里</view>
      <view class="hero__sub">首页直接看可抢场次和缺人补位，不用先翻剧本详情。选中场次后进入同一个下单页选角色、支付、进群。</view>
      <button class="primary-btn hero__btn" @click="goSearch()">搜索抢车 / 拼车 / 剧本 / 店家 / DM</button>
    </view>

    <view class="hero__quick panel">
      <view class="hero__quick-label">快速找局</view>
      <view class="hero__quick-list">
        <view class="hero__quick-item" @click="goSearch('grab')">找抢车</view>
        <view class="hero__quick-item" @click="goSearch('carpool')">找补位</view>
        <view class="hero__quick-item" @click="goSearch('script')">挑剧本</view>
        <view class="hero__quick-item" @click="goSearch('store')">找店家</view>
      </view>
    </view>

    <view v-if="loading && !home" class="panel home-state">
      <view class="home-state__title">正在找今晚可进的场次…</view>
      <view class="home-state__sub">场次、车次和社区动态正在同步。</view>
    </view>
    <view v-else-if="loadError && !home" class="panel home-state">
      <view class="home-state__title">首页暂时没有打开</view>
      <view class="home-state__sub">{{ loadError }}</view>
      <button class="ghost-btn" @click="retryLoad">重新加载</button>
    </view>
    <view v-else>
    <view class="home-entry-board">
      <view class="section-title">
        <view>
          <view class="section-title__main">今日可进场次</view>
          <view class="section-title__sub">玩家首页的主入口：先看能不能上车，再决定看不看剧本详情</view>
        </view>
      </view>

      <view class="entry-tabs panel">
        <view class="entry-tabs__item">
          <view class="entry-tabs__num">{{ visibleGrabSessions.length }}</view>
          <view class="entry-tabs__label">可抢车</view>
        </view>
        <view class="entry-tabs__divider" />
        <view class="entry-tabs__item">
          <view class="entry-tabs__num">{{ visibleCarpoolSessions.length }}</view>
          <view class="entry-tabs__label">可补位</view>
        </view>
      </view>
    </view>

    <view class="section">
      <view class="section-title">
        <view>
          <view class="section-title__main">抢车专场</view>
          <view class="section-title__sub">固定场次开放后可直接抢座，VIP 首轮会在卡片上标明</view>
        </view>
      </view>
      <view class="pill-row section__pills">
        <view
          v-for="option in sortOptions"
          :key="option.value"
          class="pill"
          :class="{ 'pill--active': grabSort === option.value }"
          @click="changeGrabSort(option.value)"
        >
          {{ option.label }}
        </view>
      </view>
      <view v-if="visibleGrabSessions.length" class="card-stack">
        <view v-for="session in visibleGrabSessions" :key="session.id" class="session-card session-card--grab panel">
          <view class="session-card__top">
            <view class="session-card__main">
              <view class="session-card__tag">抢车专场</view>
              <view class="session-card__title">{{ session.title }}</view>
              <view class="session-card__meta">
                <text>{{ formatTime(session.startsAt) }}</text>
                <text>{{ session.location }}</text>
                <text>{{ session.distanceKm }} km</text>
              </view>
            </view>
            <view class="session-card__price">¥{{ session.price }}</view>
          </view>

          <view class="session-card__status-row">
            <view class="session-card__status" :class="{ 'session-card__status--vip': session.isVipOnlyNow }">
              {{ sessionStatusText(session) }}
            </view>
            <view class="session-card__seats">剩余 {{ remainingSeatText(session) }}</view>
          </view>

          <view class="car-group-list">
            <view v-for="car in session.carGroups" :key="car.id" class="car-group-chip">
              <view class="car-group-chip__title">车次 {{ car.carNumber }}</view>
              <view class="car-group-chip__sub">{{ carStatusText(car) }} · 剩余 {{ car.remainingSeats }} 位</view>
            </view>
          </view>

          <view class="session-card__roles">
            <text v-for="role in availableRoles(session).slice(0, 4)" :key="role.id" class="role-chip">{{ role.name }}</text>
            <text v-if="availableRoles(session).length > 4" class="role-chip role-chip--more">+{{ availableRoles(session).length - 4 }}</text>
          </view>

          <view class="session-card__stats">
            <text>剧本 {{ session.scriptRating }}</text>
            <text>店家 {{ session.storeRating }}</text>
            <text>DM {{ session.dmRating }}</text>
          </view>

          <view class="session-card__cta-row">
            <button class="primary-btn session-card__btn" @click="goOrder(session.id)">选择车次</button>
          </view>
        </view>
      </view>
      <view v-else class="panel empty-state">当前没有可抢车的场次。</view>
    </view>

    <view class="section">
      <view class="section-title">
        <view>
          <view class="section-title__main">拼车补位</view>
          <view class="section-title__sub">缺人场次直接锁角色，下单后自动进入群聊</view>
        </view>
      </view>
      <view class="pill-row section__pills">
        <view
          v-for="option in sortOptions"
          :key="option.value"
          class="pill"
          :class="{ 'pill--active': carpoolSort === option.value }"
          @click="changeCarpoolSort(option.value)"
        >
          {{ option.label }}
        </view>
      </view>
      <view v-if="visibleCarpoolSessions.length" class="card-stack">
        <view v-for="session in visibleCarpoolSessions" :key="session.id" class="session-card session-card--carpool panel">
          <view class="session-card__top">
            <view class="session-card__main">
              <view class="session-card__tag session-card__tag--mint">拼车补位</view>
              <view class="session-card__title">{{ session.title }}</view>
              <view class="session-card__meta">
                <text>{{ formatTime(session.startsAt) }}</text>
                <text>{{ session.location }}</text>
                <text>{{ session.distanceKm }} km</text>
              </view>
            </view>
            <view class="session-card__price">差 {{ session.remainingSeats }} 位</view>
          </view>

          <view class="session-card__status-row">
            <view class="session-card__status session-card__status--carpool">{{ sessionStatusText(session) }}</view>
            <view class="session-card__seats">可选 {{ remainingSeatText(session) }}</view>
          </view>

          <view class="car-group-list">
            <view v-for="car in session.carGroups" :key="car.id" class="car-group-chip car-group-chip--mint">
              <view class="car-group-chip__title">车次 {{ car.carNumber }}</view>
              <view class="car-group-chip__sub">{{ carStatusText(car) }} · 剩余 {{ car.remainingSeats }} 位</view>
            </view>
          </view>

          <view class="session-card__roles">
            <text v-for="role in availableRoles(session).slice(0, 4)" :key="role.id" class="role-chip">{{ role.name }}</text>
            <text v-if="availableRoles(session).length > 4" class="role-chip role-chip--more">+{{ availableRoles(session).length - 4 }}</text>
          </view>

          <view class="session-card__stats">
            <text>{{ session.scriptType }}</text>
            <text>{{ session.scriptPublisher }}</text>
            <text>热度 {{ session.popularity }}</text>
          </view>

          <view class="session-card__cta-row">
            <button class="primary-btn session-card__btn" @click="goOrder(session.id)">去补位</button>
          </view>
        </view>
      </view>
      <view v-else class="panel empty-state">当前没有可拼车补位的场次。</view>
    </view>

    <view class="section community-preview">
      <view class="section-title">
        <view>
          <view class="section-title__main">同频社区</view>
          <view class="section-title__sub">组局灵感和情感本余韵，先看看同城玩家正在聊什么</view>
        </view>
        <button class="ghost-btn compact-btn" @click="goCommunity">进入社区</button>
      </view>
      <view v-if="home?.communityHighlights.length" class="community-preview__list">
        <view v-for="post in home.communityHighlights" :key="post.id" class="community-preview__card panel" @click="goCommunityPost(post.id)">
          <view class="community-preview__meta">
            <text>{{ post.channel === "local" ? "同城组局" : "剧本讨论" }}</text>
            <text>{{ post.author.nickname }} · {{ post.city }}</text>
          </view>
          <view class="community-preview__title">{{ post.title }}</view>
          <view class="community-preview__body" :class="{ 'community-preview__body--spoiler': post.spoilerLevel === 'spoiler' }">{{ communityBody(post) }}</view>
          <view class="community-preview__footer">{{ post.commentsCount }} 条评论 · {{ post.likesCount }} 人共鸣</view>
        </view>
      </view>
      <view v-else class="panel empty-state community-preview__empty" @click="goCommunity">社区正在等第一段故事，去发布一条动态。</view>
    </view>

    <view v-if="home?.communityTopics.length" class="section community-topics panel">
      <view class="section-title">
        <view>
          <view class="section-title__main">同城热聊</view>
          <view class="section-title__sub">从广州玩家正在讨论的话题开始，找到同频的人。</view>
        </view>
      </view>
      <view class="community-topics__list">
        <view v-for="topic in home.communityTopics" :key="topic.name" class="community-topics__item" @click="exploreCommunityTopic(topic.name)">
          <text>#{{ topic.name }}</text>
          <text class="community-topics__count">{{ topic.count }}</text>
        </view>
      </view>
    </view>

    <view class="section script-library">
      <view class="section-title">
        <view>
          <view class="section-title__main">剧本库</view>
          <view class="section-title__sub">先收藏想哭的本，再等商家发车。玩家可进详情评分。</view>
        </view>
        <button v-if="isMerchant" class="ghost-btn compact-btn" @click="goCreateScript">添加剧本</button>
      </view>
      <view class="script-rail">
        <view v-for="script in home?.scripts" :key="script.id" class="script-card panel" @click="goDetail('script', script.id)">
          <image class="script-card__cover" :src="script.cover" mode="aspectFill" />
          <view class="script-card__body">
            <view class="script-card__title">{{ script.title }}</view>
            <view class="script-card__meta">{{ script.type }} · {{ script.publisher }}</view>
            <view class="script-card__intro">{{ script.intro }}</view>
            <view class="script-card__footer">
              <text class="script-card__rating">评分 {{ script.rating || "暂无" }}</text>
              <text class="script-card__action">去评分</text>
            </view>
          </view>
        </view>
      </view>
    </view>

    <view class="section grid-section">
      <view class="section-title">
        <view>
          <view class="section-title__main">店家 / DM</view>
          <view class="section-title__sub">想先看口碑和主持风格，也可以从这里进入详情</view>
        </view>
      </view>
      <view class="grid-two">
        <view v-for="store in home?.stores" :key="store.id" class="info-card panel" @click="goDetail('store', store.id)">
          <image class="info-card__avatar" :src="store.logo" mode="aspectFill" />
          <view class="info-card__main">
            <view class="info-card__title">{{ store.name }}</view>
            <view class="info-card__sub">{{ store.address }}</view>
            <view class="info-card__sub">热评：{{ store.hotComment }}</view>
          </view>
        </view>
      </view>
      <view class="grid-two">
        <view v-for="dm in home?.dms" :key="dm.id" class="info-card panel" @click="goDetail('dm', dm.id)">
          <image class="info-card__avatar" :src="dm.avatar" mode="aspectFill" />
          <view class="info-card__main">
            <view class="info-card__title">{{ dm.alias }}</view>
            <view class="info-card__sub">{{ dm.residentStoreName }}</view>
            <view class="info-card__sub">热评：{{ dm.hotComment }}</view>
          </view>
        </view>
      </view>
    </view>
    </view>
  </scroll-view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onShow } from "@dcloudio/uni-app";
import { api } from "../../lib/api";
import { formatTime } from "../../lib/format";
import { useAppStore } from "../../stores/app";
import type { CarGroupCard, HomeFeed, SessionCard, SessionRole } from "../../types";

type SortValue = "popularity" | "distance" | "scriptRating";

const store = useAppStore();
const home = ref<HomeFeed | null>(null);
const grabSessions = ref<SessionCard[]>([]);
const carpoolSessions = ref<SessionCard[]>([]);
const grabSort = ref<SortValue>("popularity");
const carpoolSort = ref<SortValue>("popularity");
const loading = ref(false);
const refreshing = ref(false);
const loadError = ref("");
const sorting = ref<"grab" | "carpool" | null>(null);

const sortOptions: Array<{ label: string; value: SortValue }> = [
  { label: "按热度", value: "popularity" },
  { label: "按距离", value: "distance" },
  { label: "按剧本评分", value: "scriptRating" }
];

const isMerchant = computed(() => !!store.profile?.roles?.includes("merchant"));
const visibleGrabSessions = computed(() => grabSessions.value.filter((session) => canEnterSession(session)));
const visibleCarpoolSessions = computed(() => carpoolSessions.value.filter((session) => canEnterSession(session)));

async function loadHome() {
  loading.value = true;
  loadError.value = "";
  try {
    if (store.currentUserId && !store.profile) await store.refreshProfile();
    const [homeFeed, grabs, carpools] = await Promise.all([
      api.getHome(store.currentUserId),
      api.listSessions("grab", grabSort.value, store.currentUserId),
      api.listSessions("carpool", carpoolSort.value, store.currentUserId)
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

async function refreshHome() {
  refreshing.value = true;
  try {
    await loadHome();
  } finally {
    refreshing.value = false;
  }
}

function retryLoad() {
  loadHome();
}

function canEnterSession(session: SessionCard) {
  return session.remainingSeats > 0 && session.status !== "cancelled";
}

function availableRoles(session: SessionCard): SessionRole[] {
  return session.roles.filter((role) => !role.claimedByOrderId);
}

function remainingSeatText(session: SessionCard) {
  const count = session.availableRoleCount ?? availableRoles(session).length ?? session.remainingSeats;
  return `${count} 个角色`;
}

function sessionStatusText(session: SessionCard) {
  if (session.remainingSeats <= 0) return "已满员";
  if (session.type === "carpool" || session.status === "carpooling") return "补位中";
  if (session.isVipOnlyNow) return "VIP 首轮";
  return "开放抢车";
}

function carStatusText(car: CarGroupCard) {
  if (car.status === "formed") return "已满车";
  if (car.status === "cancelled") return "已取消";
  if (car.status === "carpooling") return "公开拼车";
  if (car.status === "private_inviting") return "leader 邀请中";
  return "抢车中";
}

function goSearch(type?: "grab" | "carpool" | "script" | "store") {
  const searchType = type ? `?type=${type}` : "";
  uni.navigateTo({ url: `/pages/search/index${searchType}` });
}

function goOrder(sessionId: string) {
  uni.navigateTo({ url: `/pages/order/index?sessionId=${sessionId}` });
}

function goCreateScript() {
  uni.navigateTo({ url: "/pages/merchant/script-create" });
}

function goCommunity() {
  uni.switchTab({ url: "/pages/community/index" });
}

function goCommunityPost(postId: string) {
  uni.navigateTo({ url: `/pages/community/detail?id=${encodeURIComponent(postId)}` });
}

function exploreCommunityTopic(topic: string) {
  uni.setStorageSync("jubensha.communityKeyword", topic);
  uni.switchTab({ url: "/pages/community/index" });
}

function communityBody(post: HomeFeed["communityHighlights"][number]) {
  return post.spoilerLevel === "spoiler" ? "含剧透内容，进入详情后确认查看。" : post.body;
}

function goDetail(type: "script" | "store" | "dm", id: string) {
  uni.navigateTo({ url: `/pages/detail/index?type=${type}&id=${id}` });
}

async function changeGrabSort(sort: SortValue) {
  if (sorting.value || grabSort.value === sort) return;
  sorting.value = "grab";
  try {
    grabSessions.value = await api.listSessions("grab", sort, store.currentUserId);
    grabSort.value = sort;
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "排序失败", icon: "none" });
  } finally {
    sorting.value = null;
  }
}

async function changeCarpoolSort(sort: SortValue) {
  if (sorting.value || carpoolSort.value === sort) return;
  sorting.value = "carpool";
  try {
    carpoolSessions.value = await api.listSessions("carpool", sort, store.currentUserId);
    carpoolSort.value = sort;
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "排序失败", icon: "none" });
  } finally {
    sorting.value = null;
  }
}

onShow(() => {
  loadHome();
});
</script>

<style scoped>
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
  margin-bottom: 30rpx;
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
</style>
