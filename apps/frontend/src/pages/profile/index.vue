<template>
  <view  class="page-shell profile-page">
    <view class="profile-topbar">
      <view class="profile-topbar__row">
        <view class="profile-topbar__identity">
          <view class="profile-topbar__mark">我</view>
          <view class="profile-topbar__brand">我的</view>
        </view>
        <view class="profile-topbar__state">{{ store.isLoggedIn ? "已登录" : "未登录" }}</view>
      </view>
      <view v-if="!store.isLoggedIn" class="profile-topbar__title">登录你的剧局账号</view>
      <view v-if="!store.isLoggedIn" class="profile-topbar__sub">登录后管理账号、订单和邀请</view>
    </view>

    <view v-if="!store.isLoggedIn" class="panel login-card">
      <view class="login-card__tag">未登录</view>
      <view class="login-card__title">登录后管理账号、订单、邀请和群聊</view>
      <button class="primary-btn login-card__btn" @click="goLogin">账号密码登录</button>
    </view>

    <template v-else>
      <view v-if="store.profile" class="panel profile-card">
        <image v-if="displayBackground && store.profile.backgroundImageUrl" class="profile-background" :src="store.profile.backgroundImageUrl" mode="aspectFill" />
        <view class="profile-card__top">
          <view class="profile-card__identity">
            <view class="profile-card__name">{{ store.profile.nickname }}</view>
            <view class="profile-card__meta">Lv.{{ store.profile.level }} · {{ store.profile.city }} · {{ roleText }}</view>
            <view class="profile-card__signature">{{ store.profile.signature || "还没有填写个性签名" }}</view>
          </view>
          <image v-if="store.profile.avatarUrl" class="avatar avatar--image" :src="store.profile.avatarUrl" mode="aspectFill" />
          <view v-else class="avatar">{{ store.profile.nickname.slice(0, 1) }}</view>
        </view>
        <view class="profile-summary">
          <view class="profile-summary__item"><view class="profile-summary__value">{{ store.profile.orders.length }}</view><view class="profile-summary__label">我的订单</view></view>
          <view class="profile-summary__item"><view class="profile-summary__value">{{ store.profile.aiEntries.length }}</view><view class="profile-summary__label">AI角色</view></view>
          <view class="profile-summary__item"><view class="profile-summary__value">{{ store.profile.badges.length }}</view><view class="profile-summary__label">身份标签</view></view>
        </view>
        <view class="pill-row profile-card__pills">
          <view v-for="badge in store.profile.badges" :key="badge" class="pill pill--active">{{ badge }}</view>
          <view v-if="store.profile.username" class="pill">账号 {{ store.profile.username }}</view>
          <view class="pill">账号编号 {{ store.profile.id }}</view>
          <view v-for="item in store.profile.preferredScriptTypes || []" :key="`type-${item}`" class="pill" data-testid="preferred-type">喜欢 {{ item }}</view>
          <view v-for="item in store.profile.preferredEmotions || []" :key="`emotion-${item}`" class="pill">偏好 {{ item }}</view>
        </view>
        <view class="leader-hint">抢车成功后，车主可在车次管理中邀请好友组车。</view>
        <view class="profile-menu-grid">
          <button v-if="store.profile.roles?.includes('dm')" class="ghost-btn" @click="goSchedule('dm')">我的排班</button>
          <button v-if="store.profile.roles?.includes('merchant')" class="ghost-btn" @click="goSchedule('merchant')">排班日历</button>
          <button class="ghost-btn" @click="goFriends">我的好友</button>
          <button class="ghost-btn" @click="goActivity">我的动态</button>
          <button class="ghost-btn" @click="goFavorites">我的收藏</button>
          <button class="ghost-btn" @click="goProfileEdit">编辑资料</button>
          <button class="ghost-btn" @click="goPreferences">组局偏好</button>
          <button class="ghost-btn" @click="goSettings">设置</button>
          <button class="ghost-btn" @click="goPublicProfile">查看公开主页</button>
        </view>
      </view>
    </template>

    <view v-if="store.profile?.storeMemberships?.length" class="section profile-section">
      <view class="section-title__main">门店会员</view>
      <view class="card-stack">
        <view v-for="membership in store.profile.storeMemberships" :key="membership.storeId" class="panel order-card">
          <view class="order-card__title">{{ membership.storeName }} · {{ membership.name }}</view>
          <view class="membership-detail">{{ membership.benefits }}</view>
          <view class="membership-detail">{{ membership.vipEarlyAccess ? "可参加该门店 VIP 首轮抢车" : "按公开时段抢车" }}</view>
        </view>
      </view>
    </view>

    <view class="section profile-section">
      <view class="section-title__main">我的订单</view>
      <view class="section-title__sub">{{ store.profile?.orders.length || 0 }} 条</view>
      <view v-if="store.profile?.orders.length" class="card-stack">
        <view v-for="order in store.profile.orders" :key="order.id" class="panel order-card">
          <view class="order-card__title">{{ orderTitle(order) }}</view>
          <view class="order-card__sub">
            <text>角色 {{ order.roleName || "待选择" }}</text>
            <text>状态 {{ orderStatusLabel(order.status) }}</text>
            <text v-if="order.session?.status">场次 {{ sessionStatusLabel(order.session.status) }}</text>
          </view>
          <view class="order-card__actions">
            <button v-if="order.status === 'pending_payment'" class="primary-btn" @click="resumeOrder(order)">继续支付 / 查看锁定</button>
            <button v-if="order.carGroupId" class="ghost-btn" @click="openCarGroup(order)">{{ order.dropScope === 'targeted' ? '查看定向车次' : '管理车次 / 邀请玩家' }}</button>
            <button v-if="['paid','completed'].includes(order.status) && order.session?.status !== 'cancelled'" class="ghost-btn" @click="openGuides(order.id)">打本准备与攻略</button>
            <button v-if="order.chatId" class="ghost-btn" @click="openChat(order.chatId)">进入群聊</button>
            <button v-if="order.session?.startsAt && ['paid','completed','active'].includes(order.status) && order.session.status !== 'cancelled'" class="ghost-btn" @click="saveSessionCalendar(order.session)">加入日历</button>
            <button v-if="order.status === 'paid'" class="primary-btn" :disabled="!!completingOrderId" @click="completeOrder(order.id)">{{ completingOrderId === order.id ? '处理中…' : '完结并开启 AI' }}</button>
          </view>
        </view>
      </view>
      <view v-else class="panel empty-state">暂无订单。</view>
    </view>

    <view class="section profile-section">
      <view class="section-title__main">AI 角色聊天</view>
      <view v-if="store.profile?.aiEntries.length" class="card-stack">
        <view v-for="entry in store.profile.aiEntries" :key="entry.id" class="panel ai-card">
          <view class="ai-card__title">{{ entry.roleName }}</view>
          <view class="ai-card__sub">{{ entry.prompt }}</view>
        </view>
      </view>
      <view v-else class="panel empty-state">订单完结后会出现角色聊天入口。</view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onPullDownRefresh, onShow } from "@dcloudio/uni-app";
import { api } from "../../lib/api";
import { orderStatusLabel, roleLabel } from "../../lib/format";
import { sessionStatusLabel } from "../../lib/session-discovery";
import { saveSessionCalendar } from "../../lib/session-calendar";
import { displaysProfileBackground } from "../../lib/profile-display";
import { useAppStore } from "../../stores/app";
import type { OrderRecord } from "../../types";

const store = useAppStore();
const completingOrderId = ref("");
const displayBackground = ref(true);
function resumeOrder(order: OrderRecord) { uni.navigateTo({ url: `/pages/order/index?sessionId=${encodeURIComponent(order.sessionId)}${order.carGroupId ? `&carGroupId=${encodeURIComponent(order.carGroupId)}` : ''}` }); }
const roleText = computed(() => (store.profile?.roles || []).map((role) => roleLabel(role)).join(" / ") || "玩家");

function orderTitle(order: OrderRecord) {
  return order.type === "carpool" ? "拼车订单" : order.type === "grab" ? "抢车订单" : "场次订单";
}

function goLogin() { uni.navigateTo({ url: "/pages/login/index" }); }
function goSchedule(view: "merchant" | "dm") { uni.navigateTo({ url: `/pages/schedule/index?view=${view}` }); }
function goProfileEdit() { uni.navigateTo({ url: "/pages/profile/edit" }); }
function goFriends() { uni.navigateTo({ url: "/pages/friends/index" }); }
function goActivity() { uni.navigateTo({ url: "/pages/profile/activity" }); }
function goFavorites() { uni.navigateTo({ url: "/pages/community/favorites" }); }
function goPreferences() { uni.navigateTo({ url: "/pages/profile/preferences" }); }
function goSettings() { uni.navigateTo({ url: "/pages/profile/settings" }); }
function goPublicProfile() { if (store.currentUserId) uni.navigateTo({ url: `/pages/profile/public?userId=${store.currentUserId}` }); }
function openChat(chatId: string) { uni.navigateTo({ url: `/pages/chat/index?chatId=${chatId}` }); }
function openGuides(orderId: string) {
  uni.navigateTo({ url: `/pages/order/guides?orderId=${encodeURIComponent(orderId)}` });
}

function openCarGroup(order: OrderRecord) {
  if (order.carGroupId) uni.navigateTo({ url: `/pages/car-group/index?sessionId=${order.sessionId}&carGroupId=${order.carGroupId}` });
}

async function completeOrder(orderId: string) {
  if (completingOrderId.value) return;
  completingOrderId.value = orderId;
  try {
    await api.completeOrder(orderId);
    await store.refreshProfile();
    uni.showToast({ title: "已生成 AI 入口", icon: "none" });
  } catch (error) { uni.showToast({ title: (error as Error).message || "完结失败，请刷新订单后重试", icon: "none" }); }
  finally { completingOrderId.value = ""; }
}

async function refreshProfilePage() {
  try { if (store.isLoggedIn) await store.refreshProfile(); }
  catch (error) { uni.showToast({ title: (error as Error).message || "资料刷新失败，请重试", icon: "none" }); }
  finally { uni.stopPullDownRefresh(); }
}
onPullDownRefresh(refreshProfilePage);
onShow(() => {
  displayBackground.value = displaysProfileBackground(store.currentUserId);
  return refreshProfilePage();
});
</script>

<style scoped>
.login-card,
.profile-card,
.order-card,
.ai-card {
  padding: 26rpx;
}

.login-card__title,
.profile-card__name {
  color: var(--accent-deep);
  font-size: 40rpx;
  font-weight: 800;
}

.login-card__btn { margin-top: 22rpx; }
.profile-background { display: block; width: 100%; height: 190rpx; margin-bottom: 18rpx; border-radius: 14rpx; }
.membership-detail { margin-top: 10rpx; color: var(--text-secondary); font-size: 24rpx; white-space: pre-wrap; overflow-wrap: anywhere; }
.profile-card__top { display: flex; justify-content: space-between; align-items: center; gap: 20rpx; }
.profile-card__meta,
.order-card__sub,
.ai-card__sub { margin-top: 10rpx; color: var(--text-soft); font-size: 24rpx; }
.profile-card__signature { margin-top: 12rpx; color: var(--text-soft); font-size: 23rpx; }
.avatar { display: grid; place-items: center; width: 88rpx; height: 88rpx; border-radius: 28rpx; background: var(--accent); color: #fff8ef; font-size: 38rpx; font-weight: 800; }
.avatar--image { display: block; object-fit: cover; }
.profile-card__pills { margin-top: 18rpx; }
.merchant-panel { display: grid; grid-template-columns: 1fr auto; gap: 16rpx; align-items: center; margin-top: 20rpx; padding: 18rpx; border-radius: 18rpx; background: rgba(116, 45, 29, 0.08); }
.merchant-panel__title { font-size: 28rpx; font-weight: 800; }
.merchant-panel__sub { margin-top: 6rpx; color: var(--text-soft); font-size: 23rpx; }
.leader-hint { margin-top: 18rpx; padding: 16rpx; border-radius: 18rpx; background: rgba(216, 169, 95, 0.15); color: var(--accent-deep); font-size: 23rpx; line-height: 1.5; }
.profile-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 14rpx; margin-top: 20rpx; }
.profile-setting-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12rpx; margin-top: 18rpx; }
.ghost-btn--danger { color: #a33124; }
.section { margin-top: 28rpx; }
.order-card__title,
.ai-card__title { font-size: 28rpx; font-weight: 800; }
.order-card__sub { display: flex; gap: 16rpx; flex-wrap: wrap; }
.order-card__actions { display: flex; flex-direction: column; gap: 12rpx; margin-top: 18rpx; }

.login-card,
.profile-card,
.order-card,
.ai-card { background: var(--midnight-panel); }
.login-card__title,
.profile-card__name,
.order-card__title,
.ai-card__title { color: var(--midnight-ink); font-family: Georgia, "Noto Serif SC", "Songti SC", serif; }
.merchant-panel,
.leader-hint { background: var(--midnight-panel-soft); color: var(--midnight-rose); }
.avatar { background: var(--midnight-coral); color: #fff; }

.profile-page {
  box-sizing: border-box;
  min-height: 100vh;
  padding: 0 0 130rpx;
  margin: -28rpx -24rpx 0;
  background: #f6f3f1;
  color: #282332;
}

.profile-topbar {
  padding: calc(28rpx + env(safe-area-inset-top)) 48rpx 30rpx;
  background: #282332;
  color: #fff;
}

.profile-topbar__row,
.profile-topbar__identity {
  display: flex;
  align-items: center;
}

.profile-topbar__row {
  justify-content: space-between;
  gap: 16rpx;
}

.profile-topbar__identity {
  gap: 12rpx;
}

.profile-topbar__mark {
  width: 42rpx;
  height: 42rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #282332;
  background: #f4cc78;
  border-radius: 14rpx;
  font-size: 22rpx;
  font-weight: 800;
}

.profile-topbar__brand {
  color: #fff;
  font-size: 32rpx;
  font-weight: 800;
}

.profile-topbar__state {
  padding: 7rpx 12rpx;
  color: #c6bdca;
  background: #3a3346;
  border: 1px solid #574766;
  border-radius: 999rpx;
  font-size: 19rpx;
}

.profile-topbar__title {
  margin-top: 32rpx;
  color: #fff;
  font-size: 42rpx;
  line-height: 1.15;
  font-weight: 800;
  letter-spacing: -1rpx;
}

.profile-topbar__sub {
  margin-top: 10rpx;
  color: #c6bdca;
  font-size: 23rpx;
}

.profile-page .login-card,
.profile-page .profile-card,
.profile-page .order-card,
.profile-page .ai-card,
.profile-page .empty-state {
  background: #fff;
  border: 1px solid #ebe5e1;
  border-radius: 20rpx;
  box-shadow: 0 8rpx 22rpx rgba(40, 35, 50, 0.045);
}

.profile-page .login-card,
.profile-page .profile-card {
  margin: 22rpx 32rpx 0;
}

.profile-page .login-card__tag {
  display: inline-flex;
  padding: 7rpx 12rpx;
  color: #8c4e42;
  background: #fff0ed;
  border-radius: 999rpx;
  font-size: 20rpx;
  font-weight: 700;
}

.profile-page .login-card__title,
.profile-page .profile-card__name {
  color: #282332;
  font-family: inherit;
}

.profile-page .login-card__title {
  margin-top: 18rpx;
  font-size: 31rpx;
  line-height: 1.35;
}

.profile-page .login-card__btn {
  color: #282332;
  background: #e56f62;
}

.profile-page .profile-card {
  padding: 22rpx;
}

.profile-page .profile-card__top {
  align-items: flex-start;
}

.profile-page .profile-card__name {
  font-size: 34rpx;
}

.profile-page .profile-card__meta,
.profile-page .profile-card__signature,
.profile-page .order-card__sub,
.profile-page .ai-card__sub {
  color: #8c808f;
}

.profile-page .avatar {
  flex: 0 0 auto;
  width: 94rpx;
  height: 94rpx;
  color: #282332;
  background: #f4cc78;
  border-radius: 30rpx;
}

.profile-page .profile-summary {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10rpx;
  margin-top: 22rpx;
}

.profile-page .profile-summary__item {
  padding: 15rpx 10rpx;
  background: #f7f4f3;
  border-radius: 15rpx;
  text-align: center;
}

.profile-page .profile-summary__value {
  color: #282332;
  font-size: 31rpx;
  line-height: 1;
  font-weight: 800;
}

.profile-page .profile-summary__label {
  margin-top: 8rpx;
  color: #8c808f;
  font-size: 19rpx;
}

.profile-page .profile-card__pills {
  gap: 8rpx;
  margin-top: 16rpx;
}

.profile-page .profile-card__pills .pill {
  padding: 8rpx 12rpx;
  color: #6f6371;
  background: #f1edf3;
  border: none;
  font-size: 19rpx;
}

.profile-page .profile-card__pills .pill--active {
  color: #8c4e42;
  background: #fff0ed;
}

.profile-page .leader-hint {
  padding: 14rpx 16rpx;
  margin-top: 16rpx;
  color: #6f5422;
  background: #fff7df;
  border: 1px solid #f0dfae;
  border-radius: 15rpx;
  font-size: 21rpx;
}

.profile-page .profile-menu-grid,
.profile-page .profile-actions {
  display: grid;
  gap: 10rpx;
}

.profile-page .profile-menu-grid {
  grid-template-columns: repeat(2, 1fr);
  margin-top: 18rpx;
}

.profile-page .profile-actions {
  grid-template-columns: repeat(2, 1fr);
  margin-top: 18rpx;
  padding-top: 18rpx;
  border-top: 1px solid #eee9e6;
}

.profile-page .ghost-btn {
  min-height: 58rpx;
  color: #5f5261;
  background: #f7f4f3;
  border: 1px solid #ebe5e1;
  border-radius: 14rpx;
  font-size: 21rpx;
}

.profile-page .ghost-btn--danger {
  color: #a04d42;
  background: #fff0ed;
  border-color: #f2d3ce;
}

.profile-page .profile-section {
  margin: 26rpx 32rpx 0;
}

.profile-page .profile-section > .section-title__main {
  color: #282332;
  font-family: inherit;
  font-size: 29rpx;
  font-weight: 800;
}

.profile-page .profile-section > .section-title__sub {
  color: #8c808f;
  font-size: 21rpx;
}

.profile-page .order-card,
.profile-page .ai-card {
  padding: 20rpx;
  box-shadow: none;
}

.profile-page .order-card__title,
.profile-page .ai-card__title {
  color: #282332;
  font-family: inherit;
  font-size: 26rpx;
}

.profile-page .order-card__actions {
  gap: 9rpx;
  margin-top: 16rpx;
}

.profile-page .order-card__actions .primary-btn,
.profile-page .order-card__actions .ghost-btn {
  width: 100%;
}

.profile-page .empty-state {
  margin-top: 12rpx;
  padding: 28rpx 20rpx;
  color: #8c808f;
  font-size: 22rpx;
}

/* Final light theme pass for the profile surface. */
.profile-page {
  background: var(--bg-ink);
  color: var(--text-main);
}

.profile-topbar {
  background: var(--surface);
  color: var(--text-main);
  border-bottom: 1px solid var(--line);
}

.profile-topbar__mark {
  color: #fff;
  background: var(--primary);
}

.profile-topbar__brand,
.profile-topbar__title { color: var(--text-main); }
.profile-topbar__state { color: var(--primary); background: var(--primary-soft); border-color: var(--primary-soft); }
.profile-topbar__sub { color: var(--text-secondary); }
.profile-page .login-card__btn { color: #fff; background: var(--primary); }
.profile-page .avatar { color: #fff; background: var(--primary); }
.profile-page .profile-summary__item { background: var(--surface-soft); }
.profile-page .profile-summary__value,
.profile-page .profile-section > .section-title__main,
.profile-page .order-card__title,
.profile-page .ai-card__title { color: var(--text-main); }
.profile-page .profile-card__meta,
.profile-page .profile-card__signature,
.profile-page .order-card__sub,
.profile-page .ai-card__sub,
.profile-page .profile-summary__label,
.profile-page .profile-section > .section-title__sub { color: var(--text-secondary); }
.profile-page .profile-card__pills .pill { color: var(--text-secondary); background: var(--surface-soft); }
.profile-page .profile-card__pills .pill--active { color: var(--primary); background: var(--primary-soft); }
.profile-page .ghost-btn { color: var(--text-main); background: var(--surface); border-color: var(--line); }
.profile-page .ghost-btn--danger { color: var(--danger); background: #fff1f1; border-color: #f0d4d5; }
.profile-page .leader-hint { color: var(--warning); background: var(--warning-soft); border-color: #f0dfae; }
.profile-page .profile-actions { border-top-color: var(--line); }
</style>
