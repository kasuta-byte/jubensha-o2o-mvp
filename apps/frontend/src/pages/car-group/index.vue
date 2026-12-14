<template>
  <view  class="page-shell">
    <view v-if="carGroup" class="card-stack">
      <view class="panel hero-card">
        <view class="hero-card__eyebrow">车次 {{ carGroup.carNumber }}</view>
        <view v-if="carGroup.dropScope === 'targeted'" class="hero-card__sub">定向放车 · 仅商家指定玩家可报名，拼车阶段仍保留此限制。</view>
        <view class="hero-card__title">{{ statusText }}</view>
        <view class="hero-card__sub">已预留 {{ carGroup.capacity - carGroup.remainingSeats }} / {{ carGroup.capacity }} 位 · 剩余角色 {{ carGroup.availableRoleCount }}</view>
      </view>

      <view v-if="carGroup.dmBooking" class="panel section-card" data-testid="car-dm-assignment"><view class="section-title__main">本车 DM 与演绎角色</view><view class="hero-card__sub">DM {{ carGroup.dmBooking.dmName }} · {{ carGroup.dmBooking.roleName }}</view><view class="hero-card__sub">{{ carGroup.dmBooking.roleSummary }}</view><view class="hero-card__sub">{{ carGroup.dmBooking.status === 'confirmed' ? '已支付确认' : '临时锁定，等待首位买家支付' }}</view></view>

      <view class="panel section-card">
        <view class="section-title__main">车次角色</view>
        <view class="role-grid">
          <view v-for="role in carGroup.roles" :key="role.id" class="role-card" :class="{ 'role-card--taken': !!role.claimedByOrderId || !!role.lockedByLockId }">
            <view class="role-card__name">{{ role.name }}</view>
            <view class="role-card__sub">{{ role.claimedByOrderId ? "已支付" : role.lockedByLockId ? "待支付" : "可选" }}</view>
          </view>
        </view>
      </view>

      <view v-if="canEditAccess" class="panel section-card">
        <view class="section-title__main">车次加入权限</view>
        <view class="section-title__sub">好友优先保留至 {{ formatTime(carGroup.grabEndsAt) }}。到期后空位开放拼车，未使用的邀请释放。</view>
        <view class="access-actions">
          <button class="ghost-btn" :disabled="changingAccess || carGroup.accessMode === 'public'" @click="changeAccess('public')">公开车</button>
          <button class="ghost-btn" :disabled="changingAccess || carGroup.accessMode !== 'public'" @click="changeAccess('friends_first')">好友优先车</button>
        </view>
      </view>
      <view v-if="canEditAccess && carGroup.status === 'private_inviting'" class="panel section-card">
        <view class="section-title__main">邀请好友</view>
        <view class="section-title__sub">这里只显示你的好友。发送邀请会占用一个车位，对方接受后才能选角色和支付。</view>
        <view v-if="candidates.length" class="candidate-list">
          <view v-for="candidate in candidates" :key="candidate.id" class="candidate-row">
            <view>
              <view class="candidate-row__name">{{ candidate.nickname }}</view>
              <view class="candidate-row__sub">Lv.{{ candidate.level }} · {{ candidate.city }}</view>
            </view>
            <button class="ghost-btn compact-btn" :disabled="carGroup.remainingSeats <= 0" @click="invite(candidate.id)">邀请</button>
          </view>
        </view>
        <view v-else class="empty-state">暂无可邀请好友，请先添加好友。</view>
      </view>

      <view v-if="carGroup.dropScope !== 'targeted'" class="panel section-card">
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
  </view>
</template>

<script setup lang="ts">
import { usePageRecovery } from "../../lib/use-page-recovery";
usePageRecovery(async () => {
  if (requestedCarId && sessionId.value) await Promise.allSettled([load(requestedCarId, sessionId.value), connectRealtime(requestedCarId)]);
});
import { computed, ref } from "vue";
import { onLoad, onShow, onHide, onUnload } from "@dcloudio/uni-app";
import { api } from "../../lib/api";
import { formatTime } from "../../lib/format";
import { createRealtimeClient, subscribeRealtime } from "../../lib/realtime";
import { useAppStore } from "../../stores/app";
import type { CarGroupCandidate, CarGroupCard, CarInvitationRecord } from "../../types";

const store = useAppStore();
const carGroup = ref<CarGroupCard | null>(null);
const invitations = ref<CarInvitationRecord[]>([]);
const candidates = ref<CarGroupCandidate[]>([]);
const sessionId = ref("");
let requestedCarId = "";
let realtimeClient: Awaited<ReturnType<typeof createRealtimeClient>> | null = null;

const isLeader = computed(() => carGroup.value?.leaderUserId === store.currentUserId);
const changingAccess = ref(false);
const clockNow = ref(Date.now());
let phaseTimer: ReturnType<typeof setInterval> | undefined;
const canEditAccess = computed(() => isLeader.value && !!carGroup.value && carGroup.value.dropScope !== "targeted" && ["private_inviting", "grabbing"].includes(carGroup.value.status) && Date.parse(carGroup.value.grabEndsAt) > clockNow.value);
async function changeAccess(mode: "public" | "friends_first") {
  if (!carGroup.value || changingAccess.value) return;
  changingAccess.value = true;
  try {
    if (mode === "public") {
      const accepted = await new Promise<boolean>(resolve => uni.showModal({
        title: "开放车次",
        content: "尚未使用的好友邀请将释放，空座向符合当前报名条件的玩家开放。",
        success: result => resolve(result.confirm),
        fail: () => resolve(false)
      }));
      if (!accepted) return;
    }
    const id = carGroup.value.id;
    await api.updateCarAccess(id, store.currentUserId, mode);
    await load(id, sessionId.value);
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "车次权限更新失败", icon: "none" });
  } finally {
    changingAccess.value = false;
  }
}
const canEnter = computed(() => carGroup.value?.currentUserCanEnter === true && clockNow.value < Date.parse(carGroup.value.carpoolEndsAt));
const statusText = computed(() => {
  if (!carGroup.value) return "车次加载中";
  if (carGroup.value.status === "formed") return "已成车";
  if (Date.parse(carGroup.value.carpoolEndsAt) <= clockNow.value && carGroup.value.status !== "cancelled") return "报名已截止";
  if (carGroup.value.status !== "cancelled" && (carGroup.value.status === "carpooling" || clockNow.value >= Date.parse(carGroup.value.grabEndsAt))) return "拼车中";
  if (carGroup.value.status === "private_inviting") return "好友优先";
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
  if (isLeader.value && carGroup.value.dropScope !== "targeted") {
    [invitations.value, candidates.value] = await Promise.all([
      api.listCarGroupInvitations(carGroupId, store.currentUserId),
      api.listCarGroupCandidates(carGroupId, store.currentUserId)
    ]);
  }
}

let connectingRealtime = false, disposed = false;
async function connectRealtime(carGroupId: string) {
  if (!store.currentUserId || realtimeClient || connectingRealtime || disposed) return;
  connectingRealtime = true;
  let next: Awaited<ReturnType<typeof createRealtimeClient>> | null = null;
  try {
    next = await createRealtimeClient(store.currentUserId);
    if (disposed) { next.disconnect(); return; }
    realtimeClient = next;
    await subscribeRealtime(next, store.currentUserId, `car:${carGroupId}`, () => {
      load(carGroupId, sessionId.value).catch(() => undefined);
    });
  } catch (error) {
    next?.disconnect();
    if (realtimeClient === next) realtimeClient = null;
  } finally { connectingRealtime = false; }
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
  requestedCarId = query.carGroupId as string;
  sessionId.value = query.sessionId as string;
  connectRealtime(query.carGroupId as string).catch(() => undefined);
  load(query.carGroupId as string, query.sessionId as string).catch((error) => {
    uni.showToast({ title: error.message || "加载失败", icon: "none" });
  });
});

function updatePhaseClock() {
  const previous = clockNow.value;
  clockNow.value = Date.now();
  const car = carGroup.value;
  if (car && [car.grabEndsAt, car.carpoolEndsAt].some(value => previous < Date.parse(value) && clockNow.value >= Date.parse(value))) {
    void load(car.id, sessionId.value).catch(() => undefined);
  }
}
function stopPhaseClock() {
  if (phaseTimer) clearInterval(phaseTimer);
  phaseTimer = undefined;
}
onShow(() => {
  updatePhaseClock();
  if (!phaseTimer) phaseTimer = setInterval(updatePhaseClock, 1000);
});
onHide(stopPhaseClock);
onUnload(() => {
  stopPhaseClock();
  disposed = true;
  realtimeClient?.disconnect();
  realtimeClient = null;
});
</script>

<style scoped>
.page-shell { color: var(--text-primary); font-family: inherit; font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
.hero-card,
.section-card {
  padding: 26rpx;
}
.hero-card {
  background: var(--surface);
  color: #fff;
}
.hero-card__eyebrow {
  font-size: 24rpx;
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
  background: var(--success-soft);
}
.role-card--taken {
  background: var(--primary-soft);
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
  font-size: 24rpx;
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
  background: var(--surface);
}
.compact-btn {
  min-height: 60rpx;
  padding: 0 20rpx;
  font-size: 24rpx;
}
.hero-card { background: var(--midnight-panel-soft); color: var(--midnight-ink); }
.hero-card__title,
.role-card__name,
.candidate-row__name { color: var(--midnight-ink); font-family: inherit; }
.role-card,
.candidate-row { background: var(--midnight-panel); border: 1px solid var(--midnight-line); }
.role-card--taken { background: var(--primary-soft); }

.hero-card { background: var(--surface); }
.hero-card__eyebrow { color: var(--primary); opacity: 1; }
.hero-card__sub { color: var(--text-secondary); opacity: 1; }
.role-card__name, .candidate-row__name { font-size: 30rpx; overflow-wrap: anywhere; }
.role-card--taken { background: var(--midnight-bg); }
.candidate-row > view { flex: 1; min-width: 0; }
.compact-btn { flex-shrink: 0; min-height: 88rpx; }
</style>
