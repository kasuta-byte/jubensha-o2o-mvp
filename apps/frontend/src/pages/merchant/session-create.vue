<template>
  <view  class="page-shell">
    <view class="panel hero-card">
      <view class="hero-card__title">发布固定场次</view>
      <view class="hero-card__sub">选择日期与午晚场，允许首位买家为每辆车选择 DM 和演绎角色。发布后玩家可在首页抢车或拼车补位。</view>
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
          <view class="time-field"><view class="time-field__label">场次日期</view><picker mode="date" :value="sessionDate" :start="minimumSceneDate" @change="sessionDate = $event.detail.value"><view class="date-select" aria-label="场次日期">{{ sessionDate }} ⌄</view></picker><view class="slot-row"><button class="ghost-btn" :class="{ 'slot-active': sessionSlot === 'noon' }" :aria-pressed="sessionSlot === 'noon'" @click="sessionSlot = 'noon'">午间场 {{ selectedStore?.noonStartsAt || '12:00' }}</button><button class="ghost-btn" :class="{ 'slot-active': sessionSlot === 'evening' }" :aria-pressed="sessionSlot === 'evening'" @click="sessionSlot = 'evening'">晚间场 {{ selectedStore?.eveningStartsAt || '18:00' }}</button></view><view class="time-field__value">{{ displayTime(startsAt) }} – {{ displayTime(dmOptions?.endsAt || '') }}</view><view v-if="dmOptions" class="choice-card__sub">剧本时长 {{ dmOptions.durationMinutes }} 分钟</view></view>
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
            v-for="script in dmSettings?.scripts"
            :key="script.id"
            class="panel choice-card"
            :class="{ 'choice-card--active': selectedScriptId === script.id }"
            @click="selectedScriptId = script.id"
          >
            <view class="choice-card__title">{{ script.title }}</view>
            <view class="choice-card__sub">{{ script.type }} · {{ script.publisher }} · {{ ratingStars(script.rating) }} {{ script.rating || "暂无评分" }}</view>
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
            @click="selectStore(item.id)"
          >
            <view class="choice-card__title">{{ item.name }}</view>
            <view class="choice-card__sub">{{ item.address }}</view>
          </view>
          <view class="section-title__sub">选择本场允许预约的 DM；至少需要 {{ carCount }} 位可用 DM 对应 {{ carCount }} 辆车。</view>
          <view v-if="availabilityLoading" class="panel empty-state">正在检查 DM 排班与预约…</view>
          <view v-else-if="availabilityError" class="panel form-card"><view class="time-errors">{{ availabilityError }}</view><button class="ghost-btn" @click="goDmSettings">配置本剧本与 DM 排班</button><button class="ghost-btn" @click="loadAvailability(false)">重新检查</button></view>
          <template v-else><button v-for="dm in dmOptions?.candidates" :key="dm.dmId" class="panel choice-card dm-candidate" :class="{ 'choice-card--active': dmCandidateIds.includes(dm.dmId), 'choice-card--disabled': !dm.available }" data-testid="publish-dm-candidate" :disabled="!dm.available || submitting" :aria-pressed="dmCandidateIds.includes(dm.dmId)" @click="toggleDmCandidate(dm.dmId)"><view class="choice-card__title">{{ dmCandidateIds.includes(dm.dmId) ? '✓ ' : '' }}DM {{ dm.name }}</view><view class="choice-card__sub">{{ dm.available ? `可预约 · 本月 ${dm.monthlyUsed}/${dm.maxBookings} 次` : dm.reason || '不可预约' }}</view><view class="choice-card__sub">可演：{{ dm.roles.map(role => role.name).join('、') }}</view></button><view v-if="!dmOptions?.candidates.length" class="panel form-card"><view class="choice-card__sub">本剧本暂无可演绎的 DM，请先配置能力和月度排班。</view><button class="ghost-btn" @click="goDmSettings">前往 DM 配置</button></view><view v-else-if="selectedAvailableDmCount < carCount" class="time-errors">可用候选不足：已选 {{ selectedAvailableDmCount }} 位，需要 {{ carCount }} 位。请调整候选或车数。</view></template>
        </view>
      </view>

      <view class="section">
        <view class="section-title">
          <view>
            <view class="section-title__main">角色与玩家数</view>
            <view class="section-title__sub">角色模板已从所选剧本的玩家角色自动载入；DM 演绎角色使用已保存配置。</view>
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
              <view class="switch-row__sub">首轮仅具备本门店 VIP 首轮资格的会员和本场白名单玩家可抢</view>
            </view>
            <view class="switch-pill" :class="{ 'switch-pill--active': vipEnabled }">{{ vipEnabled ? "开" : "关" }}</view>
          </view>
          <view v-if="vipEnabled" class="time-field"><view class="time-field__label">VIP 开始时间</view><picker-view class="wheel-picker" :value="vipWindowWheel" @change="changeWheel('vipWindowStartsAt', $event)"><picker-view-column><view v-for="option in wheelDates" :key="option.value">{{ option.label }}</view></picker-view-column><picker-view-column><view v-for="option in wheelHours" :key="option.value">{{ option.label }} 时</view></picker-view-column><picker-view-column><view v-for="option in wheelMinutes" :key="option.value">{{ option.label }} 分</view></picker-view-column></picker-view><view class="time-field__value">{{ displayTime(vipWindowStartsAt) }}</view></view>
          <view class="time-field"><view class="time-field__label">公开抢车开始时间</view><picker-view class="wheel-picker" :value="publicWindowWheel" @change="changeWheel('publicWindowStartsAt', $event)"><picker-view-column><view v-for="option in wheelDates" :key="option.value">{{ option.label }}</view></picker-view-column><picker-view-column><view v-for="option in wheelHours" :key="option.value">{{ option.label }} 时</view></picker-view-column><picker-view-column><view v-for="option in wheelMinutes" :key="option.value">{{ option.label }} 分</view></picker-view-column></picker-view><view class="time-field__value">{{ displayTime(publicWindowStartsAt) }}</view></view>
          <view class="time-field"><view class="time-field__label">抢车结束，转拼车时间</view><picker-view class="wheel-picker" :value="grabEndsWheel" @change="changeWheel('grabEndsAt', $event)"><picker-view-column><view v-for="option in wheelDates" :key="option.value">{{ option.label }}</view></picker-view-column><picker-view-column><view v-for="option in wheelHours" :key="option.value">{{ option.label }} 时</view></picker-view-column><picker-view-column><view v-for="option in wheelMinutes" :key="option.value">{{ option.label }} 分</view></picker-view-column></picker-view><view class="time-field__value">{{ displayTime(grabEndsAt) }}</view></view>
          <view class="time-field"><view class="time-field__label">拼车截止时间</view><picker-view class="wheel-picker" :value="carpoolEndsWheel" @change="changeWheel('carpoolEndsAt', $event)"><picker-view-column><view v-for="option in wheelDates" :key="option.value">{{ option.label }}</view></picker-view-column><picker-view-column><view v-for="option in wheelHours" :key="option.value">{{ option.label }} 时</view></picker-view-column><picker-view-column><view v-for="option in wheelMinutes" :key="option.value">{{ option.label }} 分</view></picker-view-column></picker-view><view class="time-field__value">{{ displayTime(carpoolEndsAt) }}</view></view>
          <view v-if="timeErrors.length" class="time-errors"><view v-for="error in timeErrors" :key="error">{{ error }}</view></view>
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

      <button class="primary-btn publish-btn" :loading="submitting" :disabled="!canPublish" @click="submit">发布场次</button>
    </template>
  </view>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { onLoad, onShow, onUnload } from "@dcloudio/uni-app";
import { api } from "../../lib/api";
import { ratingStars } from "../../lib/format";
import { resolveMerchantStoreId, setCurrentMerchantStoreId } from "../../lib/merchant-store";
import { useAppStore } from "../../stores/app";
import type { DmAvailabilityOptions, DmSettings, DmSlot, MerchantWorkbench } from "../../types";
import { createWheelDateOptions, createWheelHourOptions, createWheelTimeOptions, serializeWheelDateTime, validatePublishTimeOrder } from "../../lib/wheel-time";

const store = useAppStore();
const dmSettings = ref<DmSettings | null>(null);
const dmOptions = ref<DmAvailabilityOptions | null>(null);
const dmCandidateIds = ref<string[]>([]);
const availabilityLoading = ref(false), availabilityError = ref("");
let availabilityVersion = 0;
let requestedStoreId = "";
const workbench = ref<MerchantWorkbench | null>(null);
const submitting = ref(false);

const sessionType = ref<"grab" | "carpool">("grab");
const title = ref("《镜海潮生》情感专场");
const priceText = ref("268");
const carCountText = ref("1");
const vipEnabled = ref(true);
const selectedScriptId = ref("");
const selectedStoreId = ref("");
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
const sessionDate = ref(localIsoAfter(2, 12).slice(0, 10));
const sessionSlot = ref<DmSlot>("evening");
const vipWindowStartsAt = ref(localIsoAfter(2, 10));
const publicWindowStartsAt = ref(localIsoAfter(2, 11));
const grabEndsAt = ref(localIsoAfter(2, 17));
const carpoolEndsAt = ref(localIsoAfter(2, 19));
const wheelDateAnchor = new Date();
const minimumSceneDate = createWheelDateOptions(0, wheelDateAnchor)[0].value;
const wheelDates = computed(() => createWheelDateOptions(90, wheelDateAnchor, [sessionDate.value, vipWindowStartsAt.value, publicWindowStartsAt.value, grabEndsAt.value, carpoolEndsAt.value]));
const wheelHours = createWheelHourOptions();
const wheelMinutes = createWheelTimeOptions();

function wheelValue(iso: string) {
  const match = iso.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/);
  const dateIndex = Math.max(0, wheelDates.value.findIndex((option) => option.value === match?.[1]));
  const hourIndex = Math.max(0, wheelHours.findIndex((option) => option.value === Number(match?.[2])));
  const minuteIndex = Math.max(0, wheelMinutes.findIndex((option) => option.value === Number(match?.[3])));
  return [dateIndex, hourIndex, minuteIndex];
}

const vipWindowWheel = ref(wheelValue(vipWindowStartsAt.value));
const publicWindowWheel = ref(wheelValue(publicWindowStartsAt.value));
const grabEndsWheel = ref(wheelValue(grabEndsAt.value));
const carpoolEndsWheel = ref(wheelValue(carpoolEndsAt.value));
function syncWheelIndexes() {
  vipWindowWheel.value = wheelValue(vipWindowStartsAt.value);
  publicWindowWheel.value = wheelValue(publicWindowStartsAt.value);
  grabEndsWheel.value = wheelValue(grabEndsAt.value);
  carpoolEndsWheel.value = wheelValue(carpoolEndsAt.value);
}
watch(wheelDates, syncWheelIndexes);

const isMerchant = computed(() => !!store.profile?.roles?.includes("merchant"));
const selectedScript = computed(() => dmSettings.value?.scripts.find(script => script.id === selectedScriptId.value));
const selectedStore = computed(() => workbench.value?.stores.find(item => item.id === selectedStoreId.value));
const carCount = computed(() => Math.max(1, Math.min(20, Number(carCountText.value) || 1)));
const timeErrors = computed(() => validatePublishTimeOrder({ startsAt: startsAt.value, vipWindowStartsAt: vipEnabled.value ? vipWindowStartsAt.value : undefined, publicWindowStartsAt: publicWindowStartsAt.value, grabEndsAt: grabEndsAt.value, carpoolEndsAt: carpoolEndsAt.value }));
const selectedAvailableDmCount = computed(() => dmOptions.value?.candidates.filter(dm => dm.available && dmCandidateIds.value.includes(dm.dmId)).length || 0);
const canPublish = computed(() => !submitting.value && !availabilityLoading.value && !!dmOptions.value && !availabilityError.value && selectedAvailableDmCount.value >= carCount.value && !timeErrors.value.length && Number.isInteger(Number(carCountText.value)) && Number(carCountText.value) >= 1 && Number(carCountText.value) <= 20 && Number(priceText.value) > 0);

function displayTime(iso: string) {
  if (!iso || Number.isNaN(new Date(iso).getTime())) return "等待排班检查";
  const local = new Date(new Date(iso).getTime() + 8 * 3600000).toISOString();
  const match = local.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]} ${match[4]}:${match[5]}` : "请选择时间";
}

function changeWheel(field: "vipWindowStartsAt" | "publicWindowStartsAt" | "grabEndsAt" | "carpoolEndsAt", event: { detail: { value: number[] } }) {
  const indexes = event.detail.value;
  const value = serializeWheelDateTime({ date: wheelDates.value[indexes[0]]?.value || wheelDates.value[0].value, hour: wheelHours[indexes[1]]?.value || 0, minute: wheelMinutes[indexes[2]]?.value || 0 });
  if (field === "vipWindowStartsAt") { vipWindowStartsAt.value = value; vipWindowWheel.value = indexes; }
  if (field === "publicWindowStartsAt") { publicWindowStartsAt.value = value; publicWindowWheel.value = indexes; }
  if (field === "grabEndsAt") { grabEndsAt.value = value; grabEndsWheel.value = indexes; }
  if (field === "carpoolEndsAt") { carpoolEndsAt.value = value; carpoolEndsWheel.value = indexes; }
}

function suggestWindows(start: string) {
  function before(hours: number) { const local = new Date(new Date(start).getTime() - hours * 3600000 + 8 * 3600000).toISOString(); return `${local.slice(0, 16)}:00+08:00`; }
  vipWindowStartsAt.value = before(10); publicWindowStartsAt.value = before(9); grabEndsAt.value = before(3); carpoolEndsAt.value = before(1);
  syncWheelIndexes();
}
function selectStore(storeId: string) {
  selectedStoreId.value = storeId;
  setCurrentMerchantStoreId(store.currentUserId, storeId);
}
function goDmSettings() { uni.navigateTo({ url: `/pages/merchant/dm-settings?storeId=${encodeURIComponent(selectedStoreId.value)}&scriptId=${encodeURIComponent(selectedScriptId.value)}` }); }
function toggleDmCandidate(dmId: string) { if (!dmOptions.value?.candidates.some(dm => dm.dmId === dmId && dm.available)) return; dmCandidateIds.value = dmCandidateIds.value.includes(dmId) ? dmCandidateIds.value.filter(id => id !== dmId) : [...dmCandidateIds.value, dmId]; }
async function loadAvailability(resetSelection = false) {
  const version = ++availabilityVersion; availabilityError.value = ""; dmOptions.value = null;
  if (!selectedScriptId.value || !selectedStoreId.value || !dmSettings.value) return;
  availabilityLoading.value = true;
  try { const options = await api.getMerchantDmAvailability({ operatorUserId: store.currentUserId, scriptId: selectedScriptId.value, storeId: selectedStoreId.value, date: sessionDate.value, slot: sessionSlot.value }); if (version !== availabilityVersion) return; dmOptions.value = options; if (resetSelection && new Date(startsAt.value).getTime() !== new Date(options.startsAt).getTime()) suggestWindows(options.startsAt); startsAt.value = options.startsAt; const availableIds = options.candidates.filter(dm => dm.available).map(dm => dm.dmId); dmCandidateIds.value = resetSelection ? availableIds : dmCandidateIds.value.filter(id => availableIds.includes(id)); }
  catch (error) { if (version === availabilityVersion) availabilityError.value = (error as Error).message || "DM 排班检查失败"; }
  finally { if (version === availabilityVersion) availabilityLoading.value = false; }
}
watch(selectedScriptId, () => {
  const script = selectedScript.value;
  if (script) roles.value = script.characters.map(role => ({ name: role.name, summary: role.summary }));
});
watch([selectedScriptId, selectedStoreId, sessionDate, sessionSlot], () => { const time = sessionSlot.value === "noon" ? selectedStore.value?.noonStartsAt || "12:00" : selectedStore.value?.eveningStartsAt || "18:00"; startsAt.value = `${sessionDate.value}T${time}:00+08:00`; suggestWindows(startsAt.value); void loadAvailability(true); });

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
  const [settingsData, workbenchData] = await Promise.all([api.getDmSettings(store.currentUserId), api.getMerchantWorkbench(store.currentUserId)]);
  const previousScriptId = selectedScriptId.value;
  const previousStoreId = selectedStoreId.value;
  dmSettings.value = settingsData;
  workbench.value = workbenchData;
  selectedScriptId.value ||= settingsData.scripts[0]?.id || "";
  selectStore(resolveMerchantStoreId(store.currentUserId, workbenchData.stores, requestedStoreId));
  requestedStoreId = "";
  // Let actual selection changes initialize their defaults. Returning from
  // configuration only refreshes availability and keeps the current draft.
  await nextTick();
  if (selectedScriptId.value === previousScriptId && selectedStoreId.value === previousStoreId) {
    await loadAvailability(false);
  }
}

async function submit() {
  if (!store.ensureLogin() || !isMerchant.value || submitting.value) return;
  if (!canPublish.value) {
    uni.showToast({ title: availabilityError.value || timeErrors.value[0] || "请检查车数、价格和可用 DM 候选", icon: "none" });
    return;
  }
  const cleanRoles = roles.value.map((role) => ({ name: role.name.trim(), summary: role.summary.trim() })).filter((role) => role.name);
  if (cleanRoles.length < 2) {
    uni.showToast({ title: "至少需要 2 个角色", icon: "none" });
    return;
  }
  if (timeErrors.value.length) {
    uni.showToast({ title: timeErrors.value[0], icon: "none" });
    return;
  }
  submitting.value = true;
  try {
    await api.publishMerchantSession({
      operatorUserId: store.currentUserId,
      type: sessionType.value,
      scriptId: selectedScriptId.value,
      storeId: selectedStoreId.value,
      dmSelectionMode: "leader",
      date: sessionDate.value,
      slot: sessionSlot.value,
      dmCandidateIds: dmCandidateIds.value,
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
    uni.switchTab({ url: "/pages/home/index" });
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "发布失败", icon: "none" });
    await loadAvailability();
  } finally {
    submitting.value = false;
  }
}

onLoad(query => { requestedStoreId = String(query?.storeId || ""); });
onShow(() => {
  loadData().catch((error) => {
    uni.showToast({ title: error.message || "加载失败", icon: "none" });
  });
});
onUnload(() => { ++availabilityVersion; });
</script>

<style scoped>
.page-shell { color: var(--text-primary); font-family: inherit; font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
.hero-card,
.form-card,
.role-card {
  padding: 28rpx;
}
.capacity-preview {
  padding: 18rpx 20rpx;
  border-radius: 18rpx;
  background: var(--success-soft);
  color: var(--success);
  font-size: 24rpx;
  font-weight: 700;
}
.hero-card {
  margin-bottom: 28rpx;
  background: var(--surface);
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
  background: var(--surface);
  color: var(--text-soft);
  font-size: 24rpx;
  font-weight: 700;
}
.step-pill--active,
.template-chip {
  background: var(--accent-deep);
  color: #fff;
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
  border-color: var(--midnight-line);
}
.type-card--active,
.choice-card--active,
.player-card--active {
  border-color: var(--primary);
  background: var(--primary-soft);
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
  border: 1px solid var(--midnight-line);
  border-radius: 20rpx;
  background: var(--surface);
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
  font-size: 24rpx;
}
.switch-pill {
  min-width: 88rpx;
  padding: 14rpx 18rpx;
  border-radius: 999rpx;
  background: var(--midnight-line);
  color: var(--text-soft);
  text-align: center;
  font-size: 24rpx;
  font-weight: 800;
}
.switch-pill--active {
  background: var(--accent-deep);
  color: #fff;
}
.publish-btn {
  margin: 8rpx 0 52rpx;
}
.hero-card,
.form-card,
.role-card,
.type-card,
.choice-card,
.player-card { background: var(--midnight-panel); border-color: var(--midnight-line); }
.hero-card__title,
.type-card__title,
.choice-card__title,
.player-card__name,
.switch-row__title { color: var(--midnight-ink); font-family: inherit; }
.field,
.switch-pill { border-color: var(--midnight-line); background: var(--midnight-panel-soft); color: var(--midnight-ink); }
.time-field { padding: 18rpx; border: 1px solid var(--midnight-line); border-radius: 18rpx; background: var(--midnight-panel-soft); }
.time-field__label { color: var(--midnight-ink); font-size: 25rpx; font-weight: 800; }
.wheel-picker { width: 100%; height: 190rpx; margin-top: 8rpx; }
.wheel-picker view { height: 64rpx; color: var(--midnight-muted); text-align: center; font-size: 24rpx; line-height: 64rpx; }
.time-field__value { padding-top: 10rpx; color: var(--midnight-rose); font-size: 24rpx; text-align: center; font-weight: 800; }
.time-errors { padding: 12rpx 14rpx; margin-top: 12rpx; border-radius: 12rpx; color: var(--danger); background: var(--primary-soft); font-size: 24rpx; line-height: 1.55; }
.type-card--active,
.choice-card--active,
.player-card--active,
.switch-pill--active { border-color: var(--midnight-coral); background: var(--primary-soft); color: var(--midnight-rose); }

.hero-card__title { font-size: 44rpx; }
.hero-card__sub { font-size: 30rpx; }
.type-card__title, .choice-card__title, .player-card__name, .switch-row__title { font-size: 30rpx; }
.type-card--active, .choice-card--active, .player-card--active { border-color: var(--primary); background: var(--primary-soft); }
.field { box-sizing: border-box; min-height: 96rpx; background: var(--surface); font-size: 30rpx; }
.time-field { background: var(--surface); }
.switch-pill--active, .step-pill--active { color: #fff; background: var(--primary); }
.switch-pill { flex-shrink: 0; }
.template-chip { color: var(--primary); border: 1px solid var(--primary); background: var(--primary-soft); }
.compact-btn { flex-shrink: 0; min-height: 88rpx; }
.date-select { display: flex; align-items: center; min-height: 88rpx; font-size: 30rpx; }
.slot-row { display: flex; flex-wrap: wrap; gap: 12rpx; }
.slot-row button { flex: 1; margin: 0; min-height: 88rpx; padding: 12rpx; font-size: 26rpx; }
.slot-row .slot-active { background: var(--primary-soft); border-color: var(--primary); color: var(--primary); }
.dm-candidate { width: 100%; margin: 0; text-align: left; line-height: 1.6; min-height: 88rpx; }
.choice-card--disabled { border-style: dashed; background: var(--midnight-bg); color: var(--text-secondary); }
.publish-btn[disabled] { opacity: .65; }
</style>
