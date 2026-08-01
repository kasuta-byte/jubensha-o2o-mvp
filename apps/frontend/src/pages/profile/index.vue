<template>
  <scroll-view scroll-y class="page-shell">
    <view v-if="!store.isLoggedIn" class="panel login-card">
      <view class="login-card__tag">未登录</view>
      <view class="login-card__title">登录后管理账号、订单、邀请和群聊</view>
      <button class="primary-btn login-card__btn" @click="goLogin">登录 / 注册</button>
    </view>

    <template v-else>
      <view v-if="store.profile" class="panel profile-card">
        <view class="profile-card__top">
          <view>
            <view class="profile-card__name">{{ store.profile.nickname }}</view>
            <view class="profile-card__meta">Lv.{{ store.profile.level }} · {{ store.profile.city }} · {{ roleText }}</view>
          </view>
          <view class="avatar">{{ store.profile.nickname.slice(0, 1) }}</view>
        </view>
        <view class="pill-row profile-card__pills">
          <view v-for="badge in store.profile.badges" :key="badge" class="pill pill--active">{{ badge }}</view>
          <view class="pill">账号 {{ store.profile.username || store.profile.id }}</view>
        </view>
        <view v-if="isMerchant" class="merchant-panel">
          <view>
            <view class="merchant-panel__title">商家工作台</view>
            <view class="merchant-panel__sub">发布固定场次并配置多辆车次。</view>
          </view>
          <button class="primary-btn merchant-panel__btn" @click="goMerchantPublish">发布场次</button>
        </view>
        <view class="leader-hint">抢车成功后，你可能成为某个车次的 leader；进入订单中的车次管理即可邀请玩家组车。</view>
        <view class="profile-actions">
          <button class="ghost-btn" @click="goLogin">切换账号</button>
          <button class="ghost-btn ghost-btn--danger" @click="logout">退出登录</button>
        </view>
      </view>
    </template>

    <view class="section">
      <view class="section-title__main">我的订单</view>
      <view class="section-title__sub">{{ store.profile?.orders.length || 0 }} 条</view>
      <view v-if="store.profile?.orders.length" class="card-stack">
        <view v-for="order in store.profile.orders" :key="order.id" class="panel order-card">
          <view class="order-card__title">{{ orderTitle(order) }} · {{ order.sessionId }}</view>
          <view class="order-card__sub">
            <text>角色 {{ order.roleName || "待选择" }}</text>
            <text>状态 {{ orderStatusLabel(order.status) }}</text>
          </view>
          <view class="order-card__actions">
            <button v-if="order.carGroupId" class="ghost-btn" @click="openCarGroup(order)">管理车次 / 邀请玩家</button>
            <button v-if="order.chatId" class="ghost-btn" @click="openChat(order.chatId)">进入群聊</button>
            <button v-if="order.status === 'paid'" class="primary-btn" @click="completeOrder(order.id)">完结并开启 AI</button>
          </view>
        </view>
      </view>
      <view v-else class="panel empty-state">暂无订单。</view>
    </view>

    <view class="section">
      <view class="section-title__main">AI 角色聊天</view>
      <view v-if="store.profile?.aiEntries.length" class="card-stack">
        <view v-for="entry in store.profile.aiEntries" :key="entry.id" class="panel ai-card">
          <view class="ai-card__title">{{ entry.roleName }}</view>
          <view class="ai-card__sub">{{ entry.prompt }}</view>
        </view>
      </view>
      <view v-else class="panel empty-state">订单完结后会出现角色聊天入口。</view>
    </view>
  </scroll-view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { onShow } from "@dcloudio/uni-app";
import { api } from "../../lib/api";
import { orderStatusLabel, roleLabel } from "../../lib/format";
import { useAppStore } from "../../stores/app";
import type { OrderRecord } from "../../types";

const store = useAppStore();
const isMerchant = computed(() => !!store.profile?.roles?.includes("merchant"));
const roleText = computed(() => (store.profile?.roles || []).map((role) => roleLabel(role)).join(" / ") || "玩家");

function orderTitle(order: OrderRecord) {
  return order.type === "carpool" ? "拼车订单" : order.type === "grab" ? "抢车订单" : "场次订单";
}

function goLogin() { uni.navigateTo({ url: "/pages/login/index" }); }
function goMerchantPublish() { uni.navigateTo({ url: "/pages/merchant/session-create" }); }
function openChat(chatId: string) { uni.navigateTo({ url: `/pages/chat/index?chatId=${chatId}` }); }
function openCarGroup(order: OrderRecord) {
  if (order.carGroupId) uni.navigateTo({ url: `/pages/car-group/index?sessionId=${order.sessionId}&carGroupId=${order.carGroupId}` });
}
function logout() { store.logout(); uni.showToast({ title: "已退出登录", icon: "none" }); }

async function completeOrder(orderId: string) {
  await api.completeOrder(orderId);
  await store.refreshProfile();
  uni.showToast({ title: "已生成 AI 入口", icon: "none" });
}

onShow(() => {
  if (store.isLoggedIn) store.refreshProfile().catch((error) => uni.showToast({ title: error.message || "加载失败", icon: "none" }));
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
.profile-card__top { display: flex; justify-content: space-between; align-items: center; gap: 20rpx; }
.profile-card__meta,
.order-card__sub,
.ai-card__sub { margin-top: 10rpx; color: var(--text-soft); font-size: 24rpx; }
.avatar { display: grid; place-items: center; width: 88rpx; height: 88rpx; border-radius: 28rpx; background: var(--accent); color: #fff8ef; font-size: 38rpx; font-weight: 800; }
.profile-card__pills { margin-top: 18rpx; }
.merchant-panel { display: grid; grid-template-columns: 1fr auto; gap: 16rpx; align-items: center; margin-top: 20rpx; padding: 18rpx; border-radius: 18rpx; background: rgba(116, 45, 29, 0.08); }
.merchant-panel__title { font-size: 28rpx; font-weight: 800; }
.merchant-panel__sub { margin-top: 6rpx; color: var(--text-soft); font-size: 23rpx; }
.leader-hint { margin-top: 18rpx; padding: 16rpx; border-radius: 18rpx; background: rgba(216, 169, 95, 0.15); color: var(--accent-deep); font-size: 23rpx; line-height: 1.5; }
.profile-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 14rpx; margin-top: 20rpx; }
.ghost-btn--danger { color: #a33124; }
.section { margin-top: 28rpx; }
.order-card__title,
.ai-card__title { font-size: 28rpx; font-weight: 800; }
.order-card__sub { display: flex; gap: 16rpx; flex-wrap: wrap; }
.order-card__actions { display: flex; flex-direction: column; gap: 12rpx; margin-top: 18rpx; }
</style>
