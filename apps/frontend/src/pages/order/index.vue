<template>
  <scroll-view scroll-y class="page-shell">
    <view v-if="session" class="card-stack">
      <view class="panel order-head">
        <view class="order-head__badge">{{ session.type === "grab" ? "抢车下单页" : "拼车下单页" }}</view>
        <view class="order-head__title">{{ session.title }}</view>
        <view class="order-head__sub">{{ formatTime(session.startsAt) }} · {{ session.location }} · ¥{{ session.price }}</view>
      </view>

      <view class="panel detail-box">
        <view class="detail-box__line">剧本：{{ session.script?.title }}</view>
        <view class="detail-box__line">店家：{{ session.store?.name }}</view>
        <view class="detail-box__line">DM：{{ session.dm?.alias || session.dm?.name }}</view>
        <view v-if="session.type === 'grab'" class="detail-box__line">公开抢车：{{ formatTime(session.publicWindowStartsAt) }}</view>
        <view v-if="session.grabEndsAt" class="detail-box__line">抢车截止：{{ formatTime(session.grabEndsAt) }}</view>
      </view>

      <view class="panel detail-box">
        <view class="section-title__main">先选车次</view>
        <view class="detail-box__line">首位支付者成为该车 leader；私有组车阶段需要 leader 邀请并接受后才能进入。</view>
        <view class="car-grid">
          <view
            v-for="car in session.carGroups"
            :key="car.id"
            class="car-card"
            :class="{ 'car-card--selected': selectedCarGroupId === car.id, 'car-card--disabled': !canSelectCar(car) }"
            @click="pickCar(car.id)"
          >
            <view class="car-card__title">车次 {{ car.carNumber }}</view>
            <view class="car-card__sub">{{ carStatusText(car) }}</view>
            <view class="car-card__sub">剩余 {{ car.remainingSeats }} / {{ car.capacity }} 位</view>
            <view v-if="car.status === 'private_inviting' && !isInvited(car)" class="car-card__hint">仅 leader 邀请可进入</view>
          </view>
        </view>
      </view>

      <view class="panel detail-box">
        <view class="section-title__main">选择角色</view>
        <view v-if="!selectedCar" class="empty-state">请先选择一个可进入的车次。</view>
        <view v-else-if="selectedCar.status === 'private_inviting' && !isInvited(selectedCar)" class="empty-state">该车次正在 leader 组车，你需要先接受邀请。</view>
        <view v-else class="role-grid">
          <view
            v-for="role in selectedCar.roles"
            :key="role.id"
            class="role-chip"
            :class="{
              'role-chip--selected': selectedRoleId === role.id,
              'role-chip--disabled': !!role.claimedByOrderId || !!role.lockedByLockId
            }"
            @click="pickRole(role.id, !!role.claimedByOrderId || !!role.lockedByLockId)"
          >
            <view class="role-chip__name">{{ role.name }}</view>
            <view class="role-chip__summary">{{ role.summary }}</view>
          </view>
        </view>
      </view>

      <button v-if="!createdOrder" class="primary-btn" @click="submitOrder">{{ selectedCar?.status === "carpooling" ? "确认拼车并锁定角色" : "确认抢车并锁定角色" }}</button>

      <view v-if="createdOrder" class="panel success-box">
        <view class="success-box__title">已锁定车次 {{ selectedCar?.carNumber }}</view>
        <view class="success-box__sub">角色：{{ selectedRoleName }}</view>
        <view v-if="createdOrder.carGroupId === selectedCarGroupId" class="success-box__sub">支付成功后，首位玩家会成为本车 leader。</view>
        <button v-if="createdOrder.chatId" class="primary-btn" @click="enterChat(createdOrder.chatId)">进入场次群聊</button>
      </view>
    </view>
  </scroll-view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { api } from "../../lib/api";
import { formatTime } from "../../lib/format";
import { useAppStore } from "../../stores/app";
import type { CarGroupCard, DmDetail, OrderRecord, ScriptDetail, SessionCard, StoreDetail } from "../../types";

const store = useAppStore();
const session = ref<(SessionCard & { script?: ScriptDetail; store?: StoreDetail; dm?: DmDetail }) | null>(null);
const selectedCarGroupId = ref("");
const selectedRoleId = ref("");
const createdOrder = ref<OrderRecord | null>(null);

const selectedCar = computed(() => session.value?.carGroups.find((car) => car.id === selectedCarGroupId.value));
const selectedRoleName = computed(() => selectedCar.value?.roles.find((role) => role.id === selectedRoleId.value)?.name || "");

function isInvited(car: CarGroupCard) {
  return car.currentUserInvitationStatus === "accepted" || car.currentUserInvitationStatus === "fulfilled" || car.currentUserCanEnter === true;
}

function canSelectCar(car: CarGroupCard) {
  return car.currentUserCanEnter !== false && car.status !== "formed" && car.status !== "cancelled";
}

function carStatusText(car: CarGroupCard) {
  if (car.status === "formed") return "已满车";
  if (car.status === "cancelled") return "已取消";
  if (car.status === "carpooling") return "公开拼车";
  if (car.status === "private_inviting") return "leader 邀请中";
  return "抢车中";
}

function pickCar(carGroupId: string) {
  const car = session.value?.carGroups.find((entry) => entry.id === carGroupId);
  if (!car || !canSelectCar(car)) return;
  selectedCarGroupId.value = carGroupId;
  selectedRoleId.value = "";
}

function pickRole(roleId: string, disabled: boolean) {
  if (disabled) return;
  selectedRoleId.value = roleId;
}

async function loadSession(sessionId: string) {
  session.value = await api.getOrderSession(sessionId, store.currentUserId);
  selectedCarGroupId.value = session.value.carGroups.find((car) => canSelectCar(car))?.id || "";
}

async function submitOrder() {
  if (!session.value || !store.ensureLogin()) return;
  if (!selectedCarGroupId.value) {
    uni.showToast({ title: "请先选择可进入的车次", icon: "none" });
    return;
  }
  if (!selectedRoleId.value) {
    uni.showToast({ title: "请先选择角色", icon: "none" });
    return;
  }
  try {
    const result = await api.createCarGroupOrder({
      sessionId: session.value.id,
      carGroupId: selectedCarGroupId.value,
      userId: store.currentUserId,
      selectedRoleId: selectedRoleId.value
    });
    createdOrder.value = (result as unknown as { order?: OrderRecord }).order || result;
    await store.refreshProfile();
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "下单失败", icon: "none" });
  }
}

function enterChat(chatId: string) {
  uni.navigateTo({ url: `/pages/chat/index?chatId=${chatId}` });
}

onLoad((query) => {
  if (!query?.sessionId) {
    uni.showToast({ title: "缺少场次参数", icon: "none" });
    return;
  }
  loadSession(query.sessionId as string).then(() => {
    if (query.carGroupId && session.value?.carGroups.some((car) => car.id === query.carGroupId)) {
      selectedCarGroupId.value = query.carGroupId as string;
    }
  }).catch((error) => {
    uni.showToast({ title: error.message || "加载失败", icon: "none" });
  });
});
</script>

<style scoped>
.order-head,
.detail-box,
.success-box {
  padding: 24rpx;
}

.order-head__badge {
  display: inline-flex;
  padding: 8rpx 16rpx;
  border-radius: 999rpx;
  background: rgba(208, 96, 58, 0.12);
  color: var(--accent-deep);
  font-size: 22rpx;
}

.order-head__title {
  margin-top: 16rpx;
  font-size: 38rpx;
  font-weight: 700;
}

.order-head__sub,
.detail-box__line {
  margin-top: 10rpx;
  color: var(--text-soft);
  font-size: 25rpx;
}

.car-grid,
.role-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16rpx;
  margin-top: 18rpx;
}

.car-card,
.role-chip {
  padding: 18rpx;
  border: 1px solid rgba(16, 32, 51, 0.08);
  border-radius: 22rpx;
  background: rgba(255, 255, 255, 0.72);
}

.car-card--selected,
.role-chip--selected {
  border-color: var(--accent-deep);
  background: rgba(208, 96, 58, 0.08);
}

.car-card--disabled,
.role-chip--disabled {
  opacity: 0.42;
}

.car-card__title,
.role-chip__name {
  font-size: 28rpx;
  font-weight: 700;
}

.car-card__sub,
.car-card__hint,
.role-chip__summary {
  margin-top: 8rpx;
  color: var(--text-soft);
  font-size: 22rpx;
}

.car-card__hint {
  color: var(--accent-deep);
  font-weight: 700;
}

.success-box__title {
  color: var(--accent-deep);
  font-size: 32rpx;
  font-weight: 700;
}

.success-box__sub {
  margin: 12rpx 0;
  color: var(--text-soft);
  font-size: 24rpx;
}
</style>
