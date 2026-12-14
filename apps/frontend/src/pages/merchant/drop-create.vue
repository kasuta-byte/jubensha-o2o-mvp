<template>
  <view class="page-shell drop-page">
    <view v-if="loading" class="panel drop-panel">正在核对场次和 DM 排班…</view>
    <view v-else-if="releaseResult" class="panel drop-panel" role="status">
      <view class="section-title__main">已加开 {{ releaseResult.carNumber }} 号车</view>
      <view>{{ selected?.title }} · {{ releaseResult.dropScope === 'targeted' ? '定向放车' : '公开放车' }}</view>
      <view class="drop-meta">共 {{ releaseResult.capacity }} 个座位。首位玩家锁定角色时选择 DM，支付成功后确认。</view>
      <button class="primary-btn" @click="viewCar">查看车次</button>
      <button class="ghost-btn" @click="load">返回放车列表</button>
    </view>
    <template v-else>
      <view class="panel drop-panel">
        <view class="drop-store">{{ storeName || "当前门店" }}</view>
        <view class="section-title__main">选择临时加开的场次</view>
        <view class="drop-meta">单次放出一辆空车，沿用原场次的角色、价格、候选 DM 和报名截止时间。</view>
        <view v-if="loadError" class="drop-error" role="alert">{{ loadError }}</view>
        <view v-else-if="!sessions.length" class="drop-meta">暂无可加车的场次。仅支持已普通开抢、未截止且由首位玩家选 DM 的场次。</view>
        <picker v-else :range="sessionLabels" :value="index" :disabled="saving" @change="changeSession">
          <view class="drop-picker">{{ sessionLabels[index] }} ⌄</view>
        </picker>
        <template v-if="selected">
          <view>已有 {{ selected.carGroups.length }} 辆车 · 每车 {{ selected.roles.length }} 人 · ¥{{ selected.price }}/人</view>
          <view class="drop-meta">报名截止 {{ formatTime(selected.carpoolEndsAt || '') }}</view>
          <view v-if="blocked" class="drop-error" role="alert">{{ blocked }}</view>
        </template>
        <button class="ghost-btn" :disabled="saving" @click="load">刷新场次和排班</button>
      </view>
      <view v-if="selected && !blocked" class="panel drop-panel">
        <view class="section-title__main">放车范围</view>
        <view class="drop-options">
          <button v-for="option in scopeOptions" :key="option.value" :disabled="saving" :class="scope === option.value ? 'primary-btn' : 'ghost-btn'" @click="changeScope(option.value)">{{ option.label }}</button>
        </view>
        <view v-if="scope === 'public'" class="drop-meta">所有符合报名条件的玩家均可抢车。已蹲守此场次的玩家可在消息页看到空车提醒。</view>
        <template v-else>
          <view class="drop-meta">仅名单内的玩家可报名，直到拼车截止。至少选择 {{ selected.roles.length }} 人，上限 50 人。名额按实际锁座顺序分配。</view>
          <view class="drop-query">
            <input :key="recipientIds.length" v-model="account" class="drop-input" :disabled="saving" maxlength="128" placeholder="完整账号或玩家 ID" confirm-type="search" @confirm="addRecipient" />
            <button class="ghost-btn" :disabled="saving || !account.trim()" @click="addRecipient">添加</button>
          </view>
          <view>已选 {{ recipientIds.length }} 人</view>
          <view v-for="player in chosen" :key="player.id" class="drop-player">
            <view>{{ player.nickname }} <text class="drop-meta">{{ player.username || player.id }}</text></view>
            <button class="ghost-btn" :disabled="saving" @click="removeRecipient(player.id)">移除</button>
          </view>
        </template>
        <view v-if="error" class="drop-error" role="alert">{{ error }}</view>
        <button class="primary-btn" :disabled="!canSubmit" @click="submit">{{ saving ? '正在确认…' : '确认加开一辆' }}</button>
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad, onUnload } from "@dcloudio/uni-app";
import { api } from "../../lib/api";
import { formatTime } from "../../lib/format";
import { resolveMerchantStoreId } from "../../lib/merchant-store";
import { isCurrentSession, sessionSnapshot } from "../../lib/session";
import { useAppStore } from "../../stores/app";
import type { CarGroupCard, MerchantWorkbench } from "../../types";

const store = useAppStore();
const loading = ref(false);
const saving = ref(false);
const loadError = ref("");
const error = ref("");
const storeName = ref("");
const sessions = ref<MerchantWorkbench["sessions"]>([]);
const players = ref<Array<{ id: string; nickname: string; username?: string }>>([]);
const orders = ref<MerchantWorkbench["orders"]>([]);
const index = ref(0);
const selected = computed(() => sessions.value[index.value]);
const sessionLabels = computed(() => sessions.value.map(s => `${s.title} · ${formatTime(s.startsAt)}`));
const scopeOptions = [{ value: "public", label: "公开放车" }, { value: "targeted", label: "定向放车" }] as const;
const scope = ref<"public" | "targeted">("public");
const account = ref("");
const recipientIds = ref<string[]>([]);
const chosen = computed(() => players.value.filter(p => recipientIds.value.includes(p.id)));
const releaseResult = ref<CarGroupCard>();
const blocked = computed(() => selected.value?.carGroups.length >= 20 ? "本场次已达到 20 辆车上限" : selected.value?.dropUnavailableReason);
const canSubmit = computed(() => !!selected.value && !saving.value && !loading.value && !blocked.value && !releaseResult.value &&
  (scope.value === "public" || (recipientIds.value.length >= selected.value.roles.length && recipientIds.value.length <= 50)));
let requestedStoreId = "";
let disposed = false;
let loadedFor = "";

function resetAudience() {
  account.value = "";
  recipientIds.value = [];
  error.value = "";
}
function changeSession(event: { detail: { value: number | string } }) {
  index.value = Number(event.detail.value);
  resetAudience();
}
function changeScope(value: "public" | "targeted") {
  if (scope.value === value) return;
  scope.value = value;
  resetAudience();
}
function addRecipient() {
  if (saving.value || !selected.value || !account.value.trim()) return;
  const key = account.value.trim();
  const matches = players.value.filter(p => p.id === key || p.username === key);
  if (matches.length !== 1 || matches[0].id === store.currentUserId) {
    error.value = "未能匹配可邀请的玩家，请核对完整账号或玩家 ID。";
    return;
  }
  const id = matches[0].id;
  if (recipientIds.value.includes(id)) { error.value = "该玩家已在名单中"; return; }
  if (recipientIds.value.length >= 50) { error.value = "名单最多 50 人"; return; }
  if (orders.value.some(o => o.sessionId === selected.value.id && o.userId === id && ["pending_payment", "paid", "completed"].includes(o.status))) {
    error.value = "该玩家已在本场次锁座或报名"; return;
  }
  recipientIds.value = [...recipientIds.value, id];
  account.value = error.value = "";
}
function removeRecipient(id: string) {
  recipientIds.value = recipientIds.value.filter(value => value !== id);
  error.value = "";
}

async function load() {
  if (!store.ensureLogin() || loading.value || saving.value) return;
  const current = sessionSnapshot();
  const previous = selected.value?.id;
  loading.value = true;
  releaseResult.value = undefined;
  loadError.value = "";
  resetAudience();
  sessions.value = [];
  players.value = [];
  orders.value = [];
  try {
    const workbench = await api.getMerchantWorkbench(store.currentUserId);
    if (disposed || !isCurrentSession(current)) return;
    const storeId = resolveMerchantStoreId(store.currentUserId, workbench.stores, requestedStoreId);
    if (!storeId || (requestedStoreId && requestedStoreId !== storeId)) throw new Error("当前账号无法管理该门店，请返回商家首页切换门店。");
    loadedFor = store.currentUserId;
    storeName.value = workbench.stores.find(s => s.id === storeId)?.name || "";
    const now = Date.now();
    sessions.value = workbench.sessions.filter(s => s.storeId === storeId && s.dmSelectionMode === "leader" &&
      ["public_grabbing", "carpooling", "formed"].includes(s.status || "") && s.carGroups.length > 0 &&
      Date.parse(s.publicWindowStartsAt) <= now && Date.parse(s.carpoolEndsAt || "") > now && Date.parse(s.startsAt) > now)
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    index.value = Math.max(0, sessions.value.findIndex(s => s.id === previous));
    players.value = workbench.availablePlayers.map(({ id, nickname, username }) => ({ id, nickname, username }));
    orders.value = workbench.orders;
  } catch (cause) {
    if (!disposed && isCurrentSession(current)) loadError.value = (cause as Error).message || "场次读取失败，请刷新重试";
  } finally { loading.value = false; }
}

async function submit() {
  if (!canSubmit.value || loadedFor !== store.currentUserId || !store.ensureLogin()) return;
  const current = sessionSnapshot();
  const target = selected.value;
  const data = { operatorUserId: store.currentUserId, expectedCarCount: target.carGroups.length, scope: scope.value,
    ...(scope.value === "targeted" ? { recipientIds: [...recipientIds.value] } : {}) };
  saving.value = true;
  error.value = "";
  try {
    const ok = await new Promise<boolean>(resolve => uni.showModal({
      title: data.scope === "public" ? "确认公开放车" : "确认定向放车",
      content: `${storeName.value} · ${target.title}\n${formatTime(target.startsAt)}\n加开 1 辆，共 ${target.roles.length} 个座位。${data.scope === "public" ? "所有符合条件的玩家可报名。" : "仅名单内 " + recipientIds.value.length + " 位玩家可报名，发布后不能修改名单。"}`,
      confirmText: "确认放车", cancelText: "再检查", success: result => resolve(result.confirm), fail: () => resolve(false)
    }));
    if (!ok || disposed || !isCurrentSession(current)) return;
    const car = await api.releaseDrop(target.id, data);
    if (!disposed && isCurrentSession(current)) releaseResult.value = car;
  } catch (cause) {
    if (!disposed && isCurrentSession(current)) error.value = (cause as Error).message || "放车结果未确认，请刷新场次核对车数。";
  } finally { saving.value = false; }
}
function viewCar() {
  if (releaseResult.value) uni.navigateTo({ url: `/pages/car-group/index?sessionId=${encodeURIComponent(releaseResult.value.sessionId)}&carGroupId=${encodeURIComponent(releaseResult.value.id)}` });
}
onLoad(query => {
  requestedStoreId = String(query?.storeId || "");
  return load();
});
onUnload(() => { disposed = true; });
</script>

<style scoped>
.drop-page, .drop-panel { display: flex; flex-direction: column; gap: 20rpx; }
.drop-panel { padding: 28rpx; font-size: 28rpx; line-height: 1.6; overflow-wrap: anywhere; }
.drop-store { color: var(--accent-deep); font-weight: 700; }
.drop-meta { color: var(--text-secondary); font-size: 26rpx; }
.drop-picker, .drop-input { background: var(--primary-soft); border-radius: 18rpx; }
.drop-picker { padding: 18rpx 20rpx; }
.drop-input { min-width: 0; flex: 1; height: 88rpx; min-height: 42px; padding: 0 18rpx; font-size: 28rpx; line-height: 1.4; }
.drop-options { display: grid; grid-template-columns: 1fr 1fr; gap: 12rpx; }
.drop-options button, .drop-panel > button { margin: 0; width: 100%; min-width: 0; }
.drop-player, .drop-query { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; }
.drop-player button, .drop-query button { margin: 0; flex: none; }
.drop-error { color: var(--accent-deep); font-weight: 600; }
</style>
