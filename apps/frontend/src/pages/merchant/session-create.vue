<template>
  <scroll-view scroll-y class="page-shell">
    <view class="panel hero-card">
      <view class="hero-card__title">发布固定场次</view>
      <view class="hero-card__sub">用三步完成商家发车：定玩法、定角色、定抢车窗口。发布后玩家可在首页抢车或拼车补位。</view>
      <view class="step-row">
        <view class="step-pill step-pill--active">1 场次</view>
        <view class="step-pill">2 角色</view>
        <view class="step-pill">3 规则</view>
      </view>
    </view>

    <view v-if="!store.isLoggedIn" class="panel empty-state">请先登录商家账号。</view>
    <view v-else-if="!isMerchant" class="panel empty-state">当前账号不是商家账号，不能发布场次。</view>

    <template v-else>
      <view class="section">
        <view class="section-title">
          <view>
            <view class="section-title__main">场次类型</view>
            <view class="section-title__sub">抢车场适合热门新本，拼车场适合缺人补位</view>
          </view>
        </view>
        <view class="type-grid">
          <view class="panel type-card" :class="{ 'type-card--active': sessionType === 'grab' }" @click="sessionType = 'grab'">
            <view class="type-card__title">抢车场</view>
            <view class="type-card__sub">可开启 VIP 首轮，之后公开抢座，超时自动进入拼车。</view>
          </view>
          <view class="panel type-card" :class="{ 'type-card--active': sessionType === 'carpool' }" @click="sessionType = 'carpool'">
            <view class="type-card__title">拼车场</view>
            <view class="type-card__sub">直接面向缺人补位，适合临近开场的固定场次。</view>
          </view>
        </view>
      </view>

      <view class="section">
        <view class="section-title">
          <view class="section-title__main">基础信息</view>
        </view>
        <view class="panel form-card">
          <input v-model="title" class="field" placeholder="场次标题，例如《镜海潮生》情感专场" />
          <input v-model="startsAt" class="field" placeholder="开场时间：2030-07-12T20:00:00+08:00" />
          <input v-model="priceText" class="field" type="number" placeholder="单人价格" />
          <input v-model="carCountText" class="field" type="number" placeholder="车次数量，例如：2" />
          <view class="capacity-preview">{{ carCount }} 辆车 × {{ roles.length }} 个角色 = {{ carCount * roles.length }} 个总名额</view>
        </view>
      </view>

      <view class="section">
        <view class="section-title">
          <view class="section-title__main">选择剧本</view>
        </view>
        <view class="choice-list">
          <view
            v-for="script in home?.scripts"
            :key="script.id"
            class="panel choice-card"
            :class="{ 'choice-card--active': selectedScriptId === script.id }"
            @click="selectedScriptId = script.id"
          >
            <view class="choice-card__title">{{ script.title }}</view>
            <view class="choice-card__sub">{{ script.type }} · {{ script.publisher }} · {{ script.rating }}</view>
          </view>
        </view>
      </view>

      <view class="section">
        <view class="section-title">
          <view class="section-title__main">门店与 DM</view>
        </view>
        <view class="choice-list">
          <view
            v-for="item in workbench?.stores"
            :key="item.id"
            class="panel choice-card"
            :class="{ 'choice-card--active': selectedStoreId === item.id }"
            @click="selectedStoreId = item.id"
          >
            <view class="choice-card__title">{{ item.name }}</view>
            <view class="choice-card__sub">{{ item.address }}</view>
          </view>
          <view
            v-for="dm in home?.dms"
            :key="dm.id"
            class="panel choice-card"
            :class="{ 'choice-card--active': selectedDmId === dm.id }"
            @click="selectedDmId = dm.id"
          >
            <view class="choice-card__title">DM {{ dm.alias || dm.name }}</view>
            <view class="choice-card__sub">{{ dm.residentStoreName }} · {{ dm.rating }}</view>
          </view>
        </view>
      </view>

      <view class="section">
        <view class="section-title">
          <view>
            <view class="section-title__main">角色与玩家数</view>
            <view class="section-title__sub">角色数量就是该场玩家数量</view>
          </view>
          <button class="ghost-btn compact-btn" @click="addRole">加角色</button>
        </view>

        <view class="template-row">
          <view
            v-for="template in roleTemplates"
            :key="template.name"
            class="template-chip"
            @click="applyTemplate(template.roles)"
          >
            角色模板：{{ template.name }}
          </view>
        </view>

        <view class="card-stack">
          <view v-for="(role, index) in roles" :key="index" class="panel role-card">
            <input v-model="role.name" class="field" :placeholder="`角色 ${index + 1} 名称`" />
            <input v-model="role.summary" class="field" placeholder="角色简介 / 情绪定位" />
            <button v-if="roles.length > 2" class="ghost-btn compact-btn" @click="removeRole(index)">删除</button>
          </view>
        </view>
      </view>

      <view class="section">
        <view class="section-title">
          <view class="section-title__main">抢车时间窗</view>
        </view>
        <view class="panel form-card">
          <view class="switch-row" @click="vipEnabled = !vipEnabled">
            <view>
              <view class="switch-row__title">开启 VIP 首轮</view>
              <view class="switch-row__sub">首轮仅商家 VIP 和场次白名单可抢</view>
            </view>
            <view class="switch-pill" :class="{ 'switch-pill--active': vipEnabled }">{{ vipEnabled ? "开" : "关" }}</view>
          </view>
          <input v-if="vipEnabled" v-model="vipWindowStartsAt" class="field" placeholder="VIP 开始时间" />
          <input v-model="publicWindowStartsAt" class="field" placeholder="公开抢车开始时间" />
          <input v-model="grabEndsAt" class="field" placeholder="抢车结束，转拼车时间" />
          <input v-model="carpoolEndsAt" class="field" placeholder="拼车截止时间" />
        </view>
      </view>

      <view class="section">
        <view class="section-title">
          <view>
            <view class="section-title__main">首轮白名单</view>
            <view class="section-title__sub">可把普通玩家加入本场 VIP 首轮抢车</view>
          </view>
        </view>
        <view class="player-grid">
          <view
            v-for="player in workbench?.availablePlayers"
            :key="player.id"
            class="panel player-card"
            :class="{ 'player-card--active': whitelistUserIds.includes(player.id) }"
            @click="toggleWhitelist(player.id)"
          >
            <view class="player-card__name">{{ player.nickname }}</view>
            <view class="player-card__sub">Lv.{{ player.level }} · {{ player.city }}</view>
          </view>
        </view>
      </view>

      <button class="primary-btn publish-btn" :loading="submitting" @click="submit">发布场次</button>
    </template>
  </scroll-view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onShow } from "@dcloudio/uni-app";
import { api } from "../../lib/api";
import { useAppStore } from "../../stores/app";
import type { HomeFeed, MerchantWorkbench } from "../../types";

const store = useAppStore();
const home = ref<HomeFeed | null>(null);
const workbench = ref<MerchantWorkbench | null>(null);
const submitting = ref(false);

const sessionType = ref<"grab" | "carpool">("grab");
const title = ref("《镜海潮生》情感专场");
const priceText = ref("268");
const carCountText = ref("1");
const vipEnabled = ref(true);
const selectedScriptId = ref("");
const selectedStoreId = ref("");
const selectedDmId = ref("");
const whitelistUserIds = ref<string[]>([]);
const roles = ref([
  { name: "岚", summary: "沉默的返乡者" },
  { name: "汐", summary: "把真相藏在玩笑里的人" },
  { name: "舟", summary: "守着灯塔的人" }
]);

const roleTemplates = [
  {
    name: "3人情感",
    roles: [
      { name: "岚", summary: "沉默的返乡者" },
      { name: "汐", summary: "把真相藏在玩笑里的人" },
      { name: "舟", summary: "守着灯塔的人" }
    ]
  },
  {
    name: "6人沉浸",
    roles: [
      { name: "岚", summary: "沉默的返乡者" },
      { name: "汐", summary: "把真相藏在玩笑里的人" },
      { name: "舟", summary: "守着灯塔的人" },
      { name: "晚", summary: "一直迟到的旧友" },
      { name: "青", summary: "替别人保管秘密的人" },
      { name: "知", summary: "最早离开的人" }
    ]
  }
];

function pad(value: number) {
  return `${value}`.padStart(2, "0");
}

function localIsoAfter(days: number, hour: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, 0, 0, 0);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:00:00+08:00`;
}

const startsAt = ref(localIsoAfter(2, 20));
const vipWindowStartsAt = ref(localIsoAfter(2, 10));
const publicWindowStartsAt = ref(localIsoAfter(2, 11));
const grabEndsAt = ref(localIsoAfter(2, 17));
const carpoolEndsAt = ref(localIsoAfter(2, 19));

const isMerchant = computed(() => !!store.profile?.roles?.includes("merchant"));
const carCount = computed(() => Math.max(1, Math.min(20, Number(carCountText.value) || 1)));

function addRole() {
  roles.value.push({ name: "", summary: "" });
}

function removeRole(index: number) {
  roles.value.splice(index, 1);
}

function applyTemplate(templateRoles: Array<{ name: string; summary: string }>) {
  roles.value = templateRoles.map((role) => ({ ...role }));
}

function toggleWhitelist(userId: string) {
  if (whitelistUserIds.value.includes(userId)) {
    whitelistUserIds.value = whitelistUserIds.value.filter((entry) => entry !== userId);
    return;
  }
  whitelistUserIds.value = [...whitelistUserIds.value, userId];
}

async function loadData() {
  if (!store.ensureLogin()) return;
  await store.refreshProfile();
  if (!isMerchant.value) return;
  const [homeData, workbenchData] = await Promise.all([api.getHome(), api.getMerchantWorkbench(store.currentUserId)]);
  home.value = homeData;
  workbench.value = workbenchData;
  selectedScriptId.value ||= homeData.scripts[0]?.id || "";
  selectedStoreId.value ||= workbenchData.stores[0]?.id || "";
  selectedDmId.value ||= homeData.dms[0]?.id || "";
}

async function submit() {
  if (!selectedScriptId.value || !selectedStoreId.value || !selectedDmId.value) {
    uni.showToast({ title: "请先选择剧本、门店和 DM", icon: "none" });
    return;
  }
  const cleanRoles = roles.value.map((role) => ({ name: role.name.trim(), summary: role.summary.trim() })).filter((role) => role.name);
  if (cleanRoles.length < 2) {
    uni.showToast({ title: "至少需要 2 个角色", icon: "none" });
    return;
  }
  submitting.value = true;
  try {
    const session = await api.publishMerchantSession({
      operatorUserId: store.currentUserId,
      type: sessionType.value,
      scriptId: selectedScriptId.value,
      storeId: selectedStoreId.value,
      dmId: selectedDmId.value,
      title: title.value.trim(),
      startsAt: startsAt.value.trim(),
      price: Number(priceText.value),
      vipEnabled: vipEnabled.value,
      vipWindowStartsAt: vipEnabled.value ? vipWindowStartsAt.value.trim() : undefined,
      publicWindowStartsAt: publicWindowStartsAt.value.trim(),
      grabEndsAt: grabEndsAt.value.trim(),
      carpoolEndsAt: carpoolEndsAt.value.trim(),
      carCount: carCount.value,
      whitelistUserIds: whitelistUserIds.value,
      roles: cleanRoles
    });
    uni.showToast({ title: "发布成功", icon: "success" });
    uni.navigateTo({ url: `/pages/order/index?sessionId=${session.id}` });
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "发布失败", icon: "none" });
  } finally {
    submitting.value = false;
  }
}

onShow(() => {
  loadData().catch((error) => {
    uni.showToast({ title: error.message || "加载失败", icon: "none" });
  });
});
</script>

<style scoped>
.hero-card,
.form-card,
.role-card {
  padding: 28rpx;
}

.capacity-preview {
  padding: 18rpx 20rpx;
  border-radius: 18rpx;
  background: rgba(126, 188, 164, 0.14);
  color: #276b57;
  font-size: 24rpx;
  font-weight: 700;
}

.hero-card {
  margin-bottom: 28rpx;
  background:
    radial-gradient(circle at top right, rgba(216, 169, 95, 0.26), transparent 38%),
    rgba(255, 248, 239, 0.94);
}

.hero-card__title {
  color: var(--accent-deep);
  font-size: 48rpx;
  font-weight: 800;
}

.hero-card__sub {
  margin-top: 14rpx;
  color: var(--text-soft);
  font-size: 26rpx;
  line-height: 1.6;
}

.step-row,
.template-row {
  display: flex;
  flex-wrap: wrap;
  gap: 14rpx;
  margin-top: 22rpx;
}

.step-pill,
.template-chip {
  padding: 12rpx 18rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.66);
  color: var(--text-soft);
  font-size: 23rpx;
  font-weight: 700;
}

.step-pill--active,
.template-chip {
  background: var(--accent-deep);
  color: #fff8ef;
}

.section {
  margin-bottom: 30rpx;
}

.type-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16rpx;
}

.type-card,
.choice-card,
.player-card {
  padding: 22rpx;
  border-color: rgba(16, 32, 51, 0.08);
}

.type-card--active,
.choice-card--active,
.player-card--active {
  border-color: rgba(116, 45, 29, 0.46);
  background: rgba(255, 244, 232, 0.95);
}

.type-card__title,
.choice-card__title,
.player-card__name {
  color: var(--text-main);
  font-size: 28rpx;
  font-weight: 800;
}

.type-card__sub,
.choice-card__sub,
.player-card__sub {
  margin-top: 8rpx;
  color: var(--text-soft);
  font-size: 24rpx;
  line-height: 1.5;
}

.form-card,
.role-card {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.field {
  min-height: 82rpx;
  padding: 0 22rpx;
  border: 1px solid rgba(16, 32, 51, 0.12);
  border-radius: 20rpx;
  background: rgba(255, 255, 255, 0.72);
  color: var(--text-main);
  font-size: 26rpx;
}

.choice-list,
.player-grid {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.compact-btn {
  min-height: 64rpx;
  padding: 0 22rpx;
  font-size: 24rpx;
}

.switch-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 18rpx;
}

.switch-row__title {
  color: var(--text-main);
  font-size: 28rpx;
  font-weight: 800;
}

.switch-row__sub {
  margin-top: 6rpx;
  color: var(--text-soft);
  font-size: 23rpx;
}

.switch-pill {
  min-width: 88rpx;
  padding: 14rpx 18rpx;
  border-radius: 999rpx;
  background: rgba(16, 32, 51, 0.08);
  color: var(--text-soft);
  text-align: center;
  font-size: 24rpx;
  font-weight: 800;
}

.switch-pill--active {
  background: var(--accent-deep);
  color: #fff8ef;
}

.publish-btn {
  margin: 8rpx 0 52rpx;
}
</style>
