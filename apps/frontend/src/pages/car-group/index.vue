<template>
  <scroll-view scroll-y class="page-shell">
    <view v-if="carGroup" class="card-stack">
      <view class="panel hero-card">
        <view class="hero-card__eyebrow">车次 {{ carGroup.carNumber }}</view>
        <view class="hero-card__title">{{ statusText }}</view>
        <view class="hero-card__sub">已预留 {{ carGroup.capacity - carGroup.remainingSeats }} / {{ carGroup.capacity }} 位 · 剩余角色 {{ carGroup.availableRoleCount }}</view>
      </view>

      <view class="panel section-card">
        <view class="section-title__main">车次角色</view>
        <view class="role-grid">
          <view v-for="role in carGroup.roles" :key="role.id" class="role-card" :class="{ 'role-card--taken': !!role.claimedByOrderId || !!role.lockedByLockId }">
            <view class="role-card__name">{{ role.name }}</view>
            <view class="role-card__sub">{{ role.claimedByOrderId ? "已支付" : role.lockedByLockId ? "待支付" : "可选" }}</view>
          </view>
        </view>
      </view>

      <view v-if="isLeader" class="panel section-card">
        <view class="section-title__main">邀请玩家</view>
        <view class="section-title__sub">发送邀请会立即占用一个车位，玩家接受后才能选角色和支付。</view>
        <view v-if="candidates.length" class="candidate-list">
          <view v-for="candidate in candidates" :key="candidate.id" class="candidate-row">
            <view>
              <view class="candidate-row__name">{{ candidate.nickname }}</view>
              <view class="candidate-row__sub">Lv.{{ candidate.level }} · {{ candidate.city }}</view>
            </view>
            <button class="ghost-btn compact-btn" :disabled="carGroup.remainingSeats <= 0" @click="invite(candidate.id)">邀请</button>
          </view>
        </view>
        <view v-else class="empty-state">暂无可邀请玩家。</view>
      </view>

      <view class="panel section-card">
        <view class="section-title__main">邀请记录</view>
        <view v-if="invitations.length" class="candidate-list">
          <view v-for="invitation in invitations" :key="invitation.id" class="candidate-row">
            <view>
              <view class="candidate-row__name">{{ invitation.invitee?.nickname || invitation.inviteeUserId }}</view>
              <view class="candidate-row__sub">{{ invitationStatusText(invitation.status) }}</view>
            </view>
            <button v-if="isLeader && invitation.status === 'pending'" class="ghost-btn compact-btn" @click="revoke(invitation.id)">撤回</button>
          </view>
        </view>
        <view v-else class="empty-state">还没有邀请记录。</view>
      </view>

      <button v-if="canEnter" class="primary-btn" @click="goOrder">进入选角和支付</button>
    </view>
    <view v-else class="panel empty-state">车次信息加载中。</view>
  </scroll-view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad, onUnload } from "@dcloudio/uni-app";
import { api } from "../../lib/api";
import { createRealtimeClient, subscribeRealtime } from "../../lib/realtime";
import { useAppStore } from "../../stores/app";
import type { CarGroupCandidate, CarGroupCard, CarInvitationRecord } from "../../types";

const store = useAppStore();
const carGroup = ref<CarGroupCard | null>(null);
const invitations = ref<CarInvitationRecord[]>([]);
const candidates = ref<CarGroupCandidate[]>([]);
const sessionId = ref("");
let realtimeClient: Awaited<ReturnType<typeof createRealtimeClient>> | null = null;

const isLeader = computed(() => carGroup.value?.leaderUserId === store.currentUserId);
const canEnter = computed(() => carGroup.value?.currentUserCanEnter === true);
const statusText = computed(() => {
  if (!carGroup.value) return "车次加载中";
  if (carGroup.value.status === "formed") return "已满车";
  if (carGroup.value.status === "carpooling") return "公开拼车中";
  if (carGroup.value.status === "private_inviting") return "leader 组车中";
  if (carGroup.value.status === "cancelled") return "车次已取消";
  return "抢车中";
});

function invitationStatusText(status: CarInvitationRecord["status"]) {
  if (status === "pending") return "等待接受";
  if (status === "accepted") return "已接受，等待选角支付";
  if (status === "fulfilled") return "已完成入车";
  if (status === "rejected") return "已拒绝";
  return "已撤回";
}

async function load(carGroupId: string, currentSessionId: string) {
  const session = await api.getOrderSession(currentSessionId, store.currentUserId);
  sessionId.value = currentSessionId;
  carGroup.value = session.carGroups.find((car) => car.id === carGroupId) || null;
  if (!carGroup.value) return;
  if (isLeader.value) {
    [invitations.value, candidates.value] = await Promise.all([
      api.listCarGroupInvitations(carGroupId, store.currentUserId),
      api.listCarGroupCandidates(carGroupId, store.currentUserId)
    ]);
  }
}

async function connectRealtime(carGroupId: string) {
  if (!store.currentUserId || realtimeClient) return;
  realtimeClient = await createRealtimeClient(store.currentUserId);
  await subscribeRealtime(realtimeClient, store.currentUserId, `car:${carGroupId}`, () => {
    load(carGroupId, sessionId.value).catch(() => undefined);
  });
}

async function invite(inviteeUserId: string) {
  if (!carGroup.value) return;
  try {
    await api.createInvitation(carGroup.value.id, { inviterUserId: store.currentUserId, inviteeUserId });
    await load(carGroup.value.id, sessionId.value);
    uni.showToast({ title: "邀请已发送", icon: "none" });
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "邀请失败", icon: "none" });
  }
}

async function revoke(invitationId: string) {
  try {
    await api.revokeInvitation(invitationId, store.currentUserId);
    if (carGroup.value) await load(carGroup.value.id, sessionId.value);
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "撤回失败", icon: "none" });
  }
}

function goOrder() {
  if (!carGroup.value) return;
  uni.navigateTo({ url: `/pages/order/index?sessionId=${sessionId.value}&carGroupId=${carGroup.value.id}` });
}

onLoad((query) => {
  if (!query?.carGroupId || !query?.sessionId) return;
  if (!store.ensureLogin()) return;
  connectRealtime(query.carGroupId as string).catch(() => undefined);
  load(query.carGroupId as string, query.sessionId as string).catch((error) => {
    uni.showToast({ title: error.message || "加载失败", icon: "none" });
  });
});

onUnload(() => {
  realtimeClient?.disconnect();
  realtimeClient = null;
});
</script>

<style scoped>
.hero-card,
.section-card {
  padding: 26rpx;
}

.hero-card {
  background: linear-gradient(135deg, rgba(116, 45, 29, 0.98), rgba(208, 96, 58, 0.88));
  color: #fff8ef;
}

.hero-card__eyebrow {
  font-size: 23rpx;
  opacity: 0.82;
}

.hero-card__title {
  margin-top: 16rpx;
  font-size: 44rpx;
  font-weight: 800;
}

.hero-card__sub {
  margin-top: 10rpx;
  font-size: 24rpx;
  opacity: 0.9;
}

.role-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14rpx;
  margin-top: 18rpx;
}

.role-card {
  padding: 18rpx;
  border-radius: 18rpx;
  background: rgba(126, 188, 164, 0.14);
}

.role-card--taken {
  background: rgba(116, 45, 29, 0.08);
}

.role-card__name,
.candidate-row__name {
  font-size: 27rpx;
  font-weight: 800;
}

.role-card__sub,
.candidate-row__sub {
  margin-top: 6rpx;
  color: var(--text-soft);
  font-size: 22rpx;
}

.candidate-list {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
  margin-top: 18rpx;
}

.candidate-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16rpx;
  padding: 16rpx;
  border-radius: 18rpx;
  background: rgba(255, 255, 255, 0.7);
}

.compact-btn {
  min-height: 60rpx;
  padding: 0 20rpx;
  font-size: 23rpx;
}
</style>
