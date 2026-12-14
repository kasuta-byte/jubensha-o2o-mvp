<template>
  <view class="page-shell membership-page">
    <view v-if="!store.isLoggedIn" class="panel form-card"><button class="primary-btn" @click="store.ensureLogin()">登录商家账号</button></view>
    <view v-else-if="error && !locations.length" class="panel form-card"><view role="alert">{{ error }}</view><button class="ghost-btn" @click="loadStores">重新加载</button></view>
    <view v-else-if="!locations.length" class="panel form-card">{{ starting ? '正在读取门店…' : '该账号暂无可管理门店。' }}</view>
    <template v-else>
      <view class="panel form-card">
        <picker :range="locations" range-key="name" :value="storeIndex" :disabled="!!saving" @change="pickStore">
          <view class="field current-store" aria-label="切换当前门店">当前门店 {{ locations[storeIndex]?.name }} ⌄</view>
        </picker>
        <view v-if="error" class="error" role="alert">{{ error }}</view>
        <view v-if="notice" class="muted" role="status">{{ notice }}</view>
        <button v-if="error && !workbench" class="ghost-btn" @click="loadMemberships()">重新读取会员</button>
      </view>
      <view v-if="loading && !workbench" class="panel form-card">正在读取门店会员…</view>
      <template v-if="workbench">
        <view class="panel form-card">
          <view class="section-title__main">会员等级</view>
          <view class="muted">会员等级属于当前门店。开启 VIP 首轮后，该等级会员可在公开开抢前参与本门店的 VIP 场次。玩家、商家和 DM 等平台身份由平台管理。</view>
          <view v-for="level in workbench.levels" :key="level.id" class="list-item">
            <view><view class="field-label">{{ level.name }}</view><view class="muted">{{ level.vipEarlyAccess ? '含 VIP 首轮' : '公开开抢时参与' }}</view><view v-if="level.benefits" class="muted">{{ level.benefits }}</view></view>
            <button class="ghost-btn compact" :disabled="!!saving" @click="editLevel(level)">编辑</button>
          </view>
          <view class="field-label">{{ editedLevelId ? '编辑等级' : '添加等级' }}</view>
          <input v-model="name" class="field" maxlength="30" placeholder="等级名称" aria-label="等级名称" :disabled="!!saving" />
          <textarea v-model="benefits" class="field benefits" maxlength="300" placeholder="门店提供的其他权益（选填）" aria-label="门店权益说明" :disabled="!!saving" />
          <view class="list-item"><view>可参加 VIP 首轮</view><switch color="#842d23" :checked="vipEarlyAccess" :disabled="!!saving" @change="changeVipAccess" /></view>
          <button class="primary-btn" :disabled="!!saving || loading || !name.trim()" :loading="saving === 'level'" @click="saveLevel">保存会员等级</button>
          <button v-if="editedLevelId" class="ghost-btn" :disabled="!!saving" @click="resetLevel">取消编辑</button>
        </view>
        <view id="membership-player" class="panel form-card">
          <view class="section-title__main">查找玩家与设置等级</view>
          <view class="muted">使用玩家在个人中心查看的账号编号。</view>
          <input v-model="accountId" class="field" maxlength="100" placeholder="输入完整账号编号" aria-label="账号编号" :disabled="!!saving" @confirm="lookupPlayer" />
          <button class="ghost-btn" :loading="loading" :disabled="loading || !!saving || !accountId.trim()" @click="lookupPlayer">查找玩家</button>
          <template v-if="workbench.player">
            <view class="field-label">{{ workbench.player.nickname }} · {{ workbench.player.id }}</view>
            <view class="muted">当前等级 {{ currentMember?.levelName || '无' }}</view>
            <picker :range="levelOptions" range-key="name" :value="levelIndex" :disabled="!!saving" @change="pickLevel">
              <view class="field current-store" aria-label="选择会员等级">{{ levelOptions[levelIndex]?.name }} ⌄</view>
            </picker>
            <button class="primary-btn" :loading="saving === 'member'" :disabled="!!saving || loading || (!selectedLevelId && !currentMember)" @click="saveAssignment">应用会员等级</button>
          </template>
        </view>
        <view class="panel form-card">
          <view class="section-title__main">本店会员</view>
          <view v-if="!workbench.members.length" class="muted">暂无会员。</view>
          <view v-for="member in workbench.members" :key="member.id" class="list-item">
            <view><view class="field-label">{{ member.nickname }} · {{ member.id }}</view><view class="muted">{{ member.levelName }}{{ member.vipEarlyAccess ? ' · 含 VIP 首轮' : '' }}</view></view>
            <button class="ghost-btn compact" :disabled="loading || !!saving" @click="editMember(member.id)">设置</button>
          </view>
        </view>
      </template>
    </template>
  </view>
</template>

<script setup lang="ts">
import { onLoad, onShow, onUnload } from "@dcloudio/uni-app";
import { computed, ref } from "vue";
import { api } from "../../lib/api";
import { resolveMerchantStoreId, setCurrentMerchantStoreId } from "../../lib/merchant-store";
import { useAppStore } from "../../stores/app";
import type { StoreMembershipLevel, StoreMembershipWorkbench } from "../../types";

const store = useAppStore();
const locations = ref<Array<{ id: string; name: string }>>([]);
const storeId = ref(""), starting = ref(false), loading = ref(false), error = ref(""), notice = ref(""), saving = ref("");
const workbench = ref<StoreMembershipWorkbench | null>(null);
const editedLevelId = ref(""), name = ref(""), benefits = ref(""), vipEarlyAccess = ref(false);
const accountId = ref(""), selectedLevelId = ref<string | null>(null);
let requestedStoreId = "", loadVersion = 0;

const storeIndex = computed(() => Math.max(0, locations.value.findIndex(item => item.id === storeId.value)));
const currentMember = computed(() => workbench.value?.members.find(item => item.id === workbench.value?.player?.id));
const levelOptions = computed(() => [{ id: null, name: "取消本店会员" }, ...(workbench.value?.levels || [])]);
const levelIndex = computed(() => Math.max(0, levelOptions.value.findIndex(item => item.id === selectedLevelId.value)));

function resetLevel() {
  editedLevelId.value = "";
  name.value = "";
  benefits.value = "";
  vipEarlyAccess.value = false;
}

function editLevel(level: StoreMembershipLevel) {
  editedLevelId.value = level.id;
  name.value = level.name;
  benefits.value = level.benefits;
  vipEarlyAccess.value = level.vipEarlyAccess;
}

async function setStore(next: string) {
  storeId.value = next;
  setCurrentMerchantStoreId(store.currentUserId, next);
  accountId.value = "";
  notice.value = "";
  workbench.value = null;
  resetLevel();
  await loadMemberships();
}

function pickStore(event: { detail: { value: string | number } }) {
  const next = locations.value[Number(event.detail.value)]?.id;
  if (!saving.value && next && next !== storeId.value) void setStore(next);
}

function pickLevel(event: { detail: { value: string | number } }) {
  selectedLevelId.value = levelOptions.value[Number(event.detail.value)]?.id ?? null;
}

function changeVipAccess(event: Event) {
  vipEarlyAccess.value = (event as CustomEvent<{ value: boolean }>).detail.value;
}

async function loadStores() {
  if (!store.isLoggedIn || starting.value) return;
  starting.value = true;
  error.value = "";
  try {
    const { stores } = await api.getMerchantWorkbench(store.currentUserId);
    locations.value = stores;
    const next = resolveMerchantStoreId(store.currentUserId, locations.value, requestedStoreId);
    requestedStoreId = "";
    if (next) await setStore(next);
  } catch (reason) {
    error.value = (reason as Error).message || "门店读取失败。";
  } finally {
    starting.value = false;
  }
}

async function loadMemberships(lookupId?: string) {
  if (!storeId.value) return false;
  const version = ++loadVersion;
  loading.value = true;
  error.value = "";
  try {
    const result = await api.getStoreMemberships(store.currentUserId, storeId.value, lookupId);
    if (version !== loadVersion) return false;
    workbench.value = result;
    selectedLevelId.value = currentMember.value?.levelId ?? null;
    if (lookupId && !result.player) notice.value = "没有找到该账号编号。";
    return true;
  } catch (reason) {
    if (version === loadVersion) error.value = (reason as Error).message || "门店会员读取失败。";
    return false;
  } finally {
    if (version === loadVersion) loading.value = false;
  }
}

function lookupPlayer() {
  if (!accountId.value.trim() || saving.value || loading.value) return;
  notice.value = "";
  if (workbench.value) workbench.value.player = null;
  void loadMemberships(accountId.value.trim());
}

function editMember(userId: string) {
  accountId.value = userId;
  lookupPlayer();
  uni.pageScrollTo({ selector: "#membership-player", duration: 200 });
}

async function saveLevel() {
  if (!name.value.trim() || saving.value || loading.value) return;
  saving.value = "level";
  error.value = "";
  notice.value = "";
  try {
    await api.saveStoreMembershipLevel({ operatorUserId: store.currentUserId, storeId: storeId.value, levelId: editedLevelId.value || undefined, name: name.value, benefits: benefits.value, vipEarlyAccess: vipEarlyAccess.value });
    resetLevel();
    notice.value = "会员等级已保存。";
    await loadMemberships(workbench.value?.player?.id);
  } catch (reason) {
    error.value = (reason as Error).message || "会员等级保存失败。";
  } finally {
    saving.value = "";
  }
}

async function saveAssignment() {
  const player = workbench.value?.player;
  if (!player || saving.value || loading.value) return;
  saving.value = "member";
  error.value = "";
  notice.value = "";
  try {
    await api.assignStoreMembership({ operatorUserId: store.currentUserId, storeId: storeId.value, targetUserId: player.id, levelId: selectedLevelId.value });
    notice.value = "该玩家的本店会员等级已更新。";
    await loadMemberships(player.id);
  } catch (reason) {
    error.value = (reason as Error).message || "会员更新失败。";
  } finally {
    saving.value = "";
  }
}

onLoad(query => { requestedStoreId = String(query?.storeId || ""); });
onShow(() => { if (!locations.value.length) void loadStores(); });
onUnload(() => { loadVersion++; });
</script>

<style scoped>
.membership-page { color: var(--text-primary); }
.form-card { display: flex; flex-direction: column; gap: 16rpx; margin-bottom: 20rpx; padding: 24rpx; }
.field { box-sizing: border-box; width: 100%; min-height: 88rpx; padding: 14rpx 18rpx; border: 1px solid var(--midnight-line); border-radius: 14rpx; color: var(--text-primary); background: var(--surface); font-size: 28rpx; }
.benefits { height: 148rpx; }
.current-store { display: flex; align-items: center; }
.field-label { font-size: 28rpx; font-weight: 700; overflow-wrap: anywhere; }
.list-item { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; padding: 12rpx 0; border-top: 1px solid var(--midnight-line); }
.muted { color: var(--text-secondary); font-size: 25rpx; overflow-wrap: anywhere; }
.compact { flex-shrink: 0; min-height: 72rpx; padding: 0 20rpx; margin: 0; }
.error { color: var(--danger); font-size: 26rpx; }
</style>
