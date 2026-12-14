<template>
  <view  class="page-shell" data-testid="dm-settings-page">
    <view class="panel hero-card"><view class="hero-title">DM 排班与演绎配置</view><view class="muted">先配置剧本的演绎角色和 DM 能力，再安排每月可预约日期。</view><button v-if="isMerchant" class="ghost-btn" @click="openOverview">查看排班总览</button></view>
    <view v-if="!store.isLoggedIn" class="panel empty-state">请先登录商家账号。</view>
    <view v-else-if="!isMerchant" class="panel empty-state">当前账号没有商家管理权限。</view>
    <view v-else-if="loading" class="panel empty-state">正在读取排班配置…</view>
    <view v-else-if="loadError" class="panel form-card"><view class="error-text">{{ loadError }}</view><button class="ghost-btn" @click="loadSettings">重新加载</button></view>
    <template v-else-if="settings">
      <picker v-if="settings.stores.length" class="scope-picker" :range="settings.stores" range-key="name" :value="storeIndex" :disabled="!!saving" @change="pickStore"><view class="picker-field" aria-label="选择配置门店">当前门店 {{ selectedStore?.name }} <text>⌄</text></view></picker>
      <view class="tabs"><button v-for="item in tabs" :key="item.value" class="tab" :class="{ active: tab === item.value }" @click="tab = item.value">{{ item.label }}</button></view>

      <view v-show="tab === 'script'" class="section">
        <view class="panel form-card">
          <view class="section-title__main">剧本大纲与 DM 能力</view><view class="muted">各门店共用剧本演绎角色。下方可为当前门店的 DM 配置能力。</view>
          <picker :range="settings.scripts" range-key="title" :value="scriptIndex" @change="pickScript"><view class="picker-field" aria-label="选择配置剧本">{{ selectedScript?.title || '选择剧本' }} <text>⌄</text></view></picker>
          <view class="field-label">剧本时长（分钟，600–720）</view><input v-model="durationText" class="field" type="number" aria-label="剧本时长分钟" :disabled="saving === 'script'" />
          <view v-for="(role, index) in performanceRoles" :key="role.id" class="role-editor">
            <input v-model="role.name" class="field" :placeholder="`演绎角色 ${index + 1} 名称`" :aria-label="`演绎角色 ${index + 1} 名称`" data-testid="dm-role-name" :disabled="saving === 'script'" />
            <textarea v-model="role.summary" class="field summary-field" placeholder="大纲 / 角色简介" :aria-label="`演绎角色 ${index + 1} 大纲`" :disabled="saving === 'script'" />
            <button class="ghost-btn" :disabled="saving === 'script'" @click="removeRole(role.id)">删除此演绎角色</button>
          </view>
          <button class="ghost-btn" :disabled="saving === 'script'" @click="addRole">添加演绎角色</button>
          <view class="section-title__main">配置 DM 可演角色</view>
          <view class="muted">先选择 DM，再勾选角色。切换 DM 会保留已选内容，最后统一保存。</view>
          <view v-if="!storeDms.length" class="muted">本店暂无 DM。</view>
          <template v-else>
            <picker :range="storeDms" range-key="name" :value="capabilityDmIndex" :disabled="!!saving" data-testid="capability-dm-picker" @change="pickCapabilityDm">
              <view class="picker-field" aria-label="选择配置 DM">{{ selectedCapabilityDm?.name || '选择 DM' }} <text>⌄</text></view>
            </picker>
            <view v-if="selectedCapabilityDm" class="capability-card">
              <view class="capability-heading"><view class="field-label">{{ selectedCapabilityDm.name }} · {{ selectedCapabilityDm.residentStoreName }}</view><view class="muted">已选 {{ capabilityRoleIds(selectedCapabilityDm.id).length }} / {{ performanceRoles.length }} 个角色</view></view>
              <view v-if="!performanceRoles.length" class="muted">请先添加演绎角色，再为 DM 选择。</view>
              <view v-else class="capability-role-list">
                <button v-for="role in performanceRoles" :key="role.id" class="capability-role" :class="{ active: capabilityRoleIds(selectedCapabilityDm.id).includes(role.id) }" :disabled="!!saving" role="checkbox" :aria-label="`${selectedCapabilityDm.name}可演${role.name || '未命名角色'}`" :aria-checked="capabilityRoleIds(selectedCapabilityDm.id).includes(role.id)" data-testid="capability-role" @click="toggleCapability(selectedCapabilityDm.id, role.id)">
                  <view class="capability-check" aria-hidden="true">{{ capabilityRoleIds(selectedCapabilityDm.id).includes(role.id) ? '✓' : '' }}</view><view class="capability-role-name">{{ role.name || '未命名角色' }}</view>
                </button>
              </view>
              <view v-if="performanceRoles.length && !capabilityRoleIds(selectedCapabilityDm.id).length" class="muted">尚未允许此 DM 接本剧本。</view>
            </view>
          </template>
          <view v-if="!storeDms.some(item => capabilityRoleIds(item.id).length)" class="muted">当前门店暂无可预约演绎 DM。已有有效预约的能力不能移除。</view>
          <view v-if="scriptError" class="error-text" role="alert">{{ scriptError }}</view><view v-if="scriptSuccess" class="success-text" role="status">{{ scriptSuccess }}</view>
          <button class="primary-btn" data-testid="save-script-config" :loading="saving === 'script'" :disabled="!!saving || !selectedScriptId" @click="saveScript">保存剧本与 DM 能力</button>
        </view>
      </view>

      <view v-show="tab === 'calendar'" class="section">
        <view class="panel form-card">
          <view class="section-title__main">DM 月度日历</view><view class="muted">没有勾选的日期与场别不可预约。已占用时段会继续保留。</view>
          <picker :range="storeDms" range-key="name" :value="dmIndex" :disabled="!!saving || !storeDms.length" @change="pickDm"><view class="picker-field" aria-label="选择排班 DM">{{ selectedDm?.alias || selectedDm?.name || '本店暂无 DM' }} <text v-if="storeDms.length">⌄</text></view></picker>
          <view class="month-nav"><button class="ghost-btn" aria-label="上个月" :disabled="!!saving" @click="changeMonth(-1)">‹</button><view class="month-title">{{ month }} · {{ selectedDm?.alias || selectedDm?.name }}</view><button class="ghost-btn" aria-label="下个月" :disabled="!!saving" @click="changeMonth(1)">›</button></view>
          <view class="calendar" data-testid="dm-calendar"><view v-for="weekday in weekdays" :key="weekday" class="weekday">{{ weekday }}</view><template v-for="(date, index) in calendar" :key="date || `blank-${index}`"><button v-if="date" class="calendar-day" :class="{ selected: selectedDate === date, scheduled: daySlots(date).length, occupied: bookingsOn(date).length }" :aria-label="`${date} ${daySlots(date).length ? '已排班' : '休息'}${bookingsOn(date).length ? '，有预约' : ''}`" @click="selectedDate = date"><text>{{ Number(date.slice(-2)) }}</text><text class="calendar-indicator">{{ daySlots(date).includes('noon') ? '午' : '' }}{{ daySlots(date).includes('evening') ? '晚' : '' }}{{ bookingsOn(date).length ? ' ·' : '' }}</text></button><view v-else /></template></view>
          <view class="day-editor">
            <view class="field-label">{{ selectedDate }} · {{ daySlots(selectedDate).length ? '工作日' : '休息日' }}</view>
            <view class="choice-grid"><button v-for="slot in slotChoices" :key="slot.value" class="choice-btn" :class="{ active: daySlots(selectedDate).includes(slot.value) }" :disabled="!!saving || !selectedDmId" :aria-pressed="daySlots(selectedDate).includes(slot.value)" :aria-label="`${selectedDate}${slot.label}可预约`" @click="toggleDaySlot(slot.value)">{{ daySlots(selectedDate).includes(slot.value) ? '✓ ' : '' }}{{ slot.label }}</button></view>
            <view v-for="booking in bookingsOn(selectedDate)" :key="booking.id" class="booking-line">
              <view>{{ booking.sessionTitle || '已预约场次' }} · {{ formatTime(booking.startsAt) }}</view>
              <view>{{ booking.status === 'fixed' ? '历史固定 DM 场次' : `${booking.roleName} · ${booking.status === 'held' ? '临时锁定' : '已确认'}` }}</view>
            </view>
          </view>
          <view v-if="selectedDmId && month >= today.slice(0, 7)" class="day-editor">
            <button class="ghost-btn" :aria-expanded="weeklyOpen" @click="weeklyOpen = !weeklyOpen">{{ weeklyOpen ? '收起每周快捷排班' : '每周快捷排班' }}</button>
            <template v-if="weeklyOpen">
              <view class="field-label">每周工作日 · 休 {{ 7 - weeklyWorkdays.length }} 天</view>
              <view class="weekly-days">
                <button v-for="(weekday, index) in weekdays" :key="weekday" class="choice-btn" :class="{ active: weeklyWorkdays.includes(index) }" :aria-pressed="weeklyWorkdays.includes(index)" :aria-label="`周${weekday}工作`" :disabled="!!saving" @click="toggleWeeklyWorkday(index)">{{ weekday }}</button>
              </view>
              <view v-if="weeklyWorkdays.length" class="choice-grid">
                <button v-for="slot in slotChoices" :key="slot.value" class="choice-btn" :class="{ active: weeklySlots.includes(slot.value) }" :aria-pressed="weeklySlots.includes(slot.value)" :aria-label="`工作日${slot.label}可预约`" :disabled="!!saving" @click="toggleWeeklySlot(slot.value)">{{ slot.label }}</button>
              </view>
              <view class="muted">覆盖本月从今天起的日期安排，保留有效预约。应用后可继续逐日调整，再保存本月排班。</view>
              <button class="ghost-btn" data-testid="apply-weekly-plan" :disabled="!!saving || (weeklyWorkdays.length > 0 && !weeklySlots.length)" @click="applyWeeklyPlan">应用到本月草稿</button>
            </template>
          </view>
          <view class="field-label">月预约上限</view><input v-model="maxBookingsText" class="field" type="number" aria-label="月预约上限" :disabled="saving === 'plan'" /><view class="muted">本月已占用 {{ monthlyUsed }} 次（含历史固定 DM 场次与未过期临时锁定），剩余 {{ Math.max(0, Number(maxBookingsText) - monthlyUsed) }} 次。</view>
          <view v-if="planError" class="error-text" role="alert">{{ planError }}</view><view v-if="planSuccess" class="success-text" role="status">{{ planSuccess }}</view>
          <button class="primary-btn" data-testid="save-month-plan" :loading="saving === 'plan'" :disabled="!!saving || !selectedDmId" @click="savePlan">保存本月排班</button>
        </view>
        <view class="panel form-card reservations">
          <view class="section-title__main">{{ selectedDm?.alias || selectedDm?.name }} 的即将到来预约</view>
          <view v-if="!upcomingBookings.length" class="muted">暂无有效预约。</view>
          <view v-for="booking in upcomingBookings" :key="booking.id" class="reservation">
            <view class="field-label">{{ booking.sessionTitle || '已预约场次' }}</view>
            <view class="muted">{{ formatTime(booking.startsAt) }} – {{ formatTime(booking.endsAt) }}</view>
            <view v-if="booking.status === 'fixed'" class="muted">历史固定 DM 场次</view>
            <view v-else class="muted">{{ booking.roleName }} · {{ booking.status === 'held' ? '临时锁定，等待支付' : '已支付确认' }}</view>
          </view>
          <button class="ghost-btn" :loading="refreshingBookings" @click="refreshBookings">刷新预约</button>
        </view>
      </view>

      <view v-show="tab === 'store'" class="section">
        <view class="panel form-card">
          <view class="section-title__main">门店午晚场设置</view>
          <view class="muted">发布场次时使用这里的开始时间，结束时间按剧本时长计算。</view>
          <view class="field-label">门店地图位置</view>
          <view class="muted">{{ locationPoint ? '已选择位置，保存后供玩家导航' : '尚未设置地图位置' }}。请在门店现场定位，或在安卓地图上准确选点。</view>
          <view class="choice-grid"><button class="ghost-btn" :disabled="!!saving" @click="chooseStorePoint(true)">使用当前位置</button><button class="ghost-btn" :disabled="!!saving" @click="chooseStorePoint(false)">地图选点</button></view>
          <view class="field-label">门店地址</view><input v-model="locationAddress" class="field" maxlength="200" :disabled="!!saving" placeholder="核对门店详细地址" />
          <view class="field-label">门店城市</view><input v-model="locationCity" class="field" maxlength="40" :disabled="!!saving" placeholder="例如上海" />
          <view v-if="locationError" class="error-text" role="alert">{{ locationError }}</view><view v-if="locationSuccess" class="success-text" role="status">{{ locationSuccess }}</view>
          <button class="ghost-btn" :disabled="!!saving || !locationPoint" @click="previewStorePoint">预览位置</button>
          <button class="primary-btn" data-testid="save-store-location" :disabled="!!saving || !selectedStoreId" @click="saveLocation">{{ saving === 'location' ? '保存中…' : '保存门店位置' }}</button>
          <view class="field-label">午间开始（HH:mm）</view>
          <input v-model="noonStartsAt" class="field" placeholder="12:00" aria-label="午间开始时间" :disabled="saving === 'store'" />
          <view class="field-label">晚间开始（HH:mm）</view>
          <input v-model="eveningStartsAt" class="field" placeholder="18:00" aria-label="晚间开始时间" :disabled="saving === 'store'" />
          <view v-if="storeError" class="error-text" role="alert">{{ storeError }}</view>
          <view v-if="storeSuccess" class="success-text" role="status">{{ storeSuccess }}</view>
          <button class="primary-btn" :loading="saving === 'store'" :disabled="!!saving || !selectedStoreId" @click="saveStore">保存门店场别时间</button>
        </view>
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import { usePageRecovery } from "../../lib/use-page-recovery";
usePageRecovery(() => settings.value ? refreshBookings() : loadSettings());
import { computed, ref } from "vue";
import { onLoad, onShow } from "@dcloudio/uni-app";
import { api } from "../../lib/api";
import { locateCurrent, pickStoreLocation, openStoreMap, validatePoint } from "../../lib/amap";
import { formatTime } from "../../lib/format";
import { resolveMerchantStoreId, setCurrentMerchantStoreId } from "../../lib/merchant-store";
import { useAppStore } from "../../stores/app";
import type { DmSettings, DmScriptConfig, DmSlot } from "../../types";
import { applyDmWeeklyPlan, createMonthCalendar, getDmCalendarCommitments, getDmMonthlyUsage, shiftMonth } from "./dm-calendar";

const store = useAppStore();
const settings = ref<DmSettings | null>(null);
const loading = ref(false), loadError = ref(""), refreshingBookings = ref(false);
const tab = ref("script"), saving = ref("");
const tabs = [{ value: "script", label: "剧本能力" }, { value: "calendar", label: "月度排班" }, { value: "store", label: "门店设置" }];
const weekdays = ["日", "一", "二", "三", "四", "五", "六"];
const slotChoices: Array<{ value: DmSlot; label: string }> = [{ value: "noon", label: "午间" }, { value: "evening", label: "晚间" }];
const selectedScriptId = ref(""), selectedDmId = ref(""), selectedStoreId = ref("");
const capabilityDmId = ref("");
const durationText = ref("720"), performanceRoles = ref<DmScriptConfig["roles"]>([]), capabilities = ref<DmScriptConfig["capabilities"]>([]);
const scriptError = ref(""), planError = ref(""), storeError = ref("");
const scriptSuccess = ref(""), planSuccess = ref(""), storeSuccess = ref("");
const month = ref(localDate(new Date().toISOString()).slice(0, 7)), selectedDate = ref(`${month.value}-01`);
const maxBookingsText = ref("20"), plannedDays = ref<Record<string, DmSlot[]>>({});
const today = ref(localDate(new Date().toISOString()));
const weeklyOpen = ref(false), weeklyWorkdays = ref([1, 2, 3, 4, 5]), weeklySlots = ref<DmSlot[]>(["noon", "evening"]);
const noonStartsAt = ref("12:00"), eveningStartsAt = ref("18:00");
const locationPoint = ref<{ latitude: number; longitude: number } | null>(null);
const locationAddress = ref(""), locationCity = ref(""), locationError = ref(""), locationSuccess = ref("");
let locationBaseline = "";
function locationSnapshot() { return JSON.stringify([locationPoint.value, locationAddress.value, locationCity.value]); }
async function chooseStorePoint(current: boolean) {
  if (saving.value || !selectedStoreId.value) return;
  saving.value = "location-select"; locationError.value = ""; locationSuccess.value = "";
  try {
    if (current) {
      const point = await locateCurrent();
      locationPoint.value = { latitude: point.latitude, longitude: point.longitude };
      if (point.address) locationAddress.value = point.address;
      if (point.city) locationCity.value = point.city;
    } else locationPoint.value = await pickStoreLocation(locationPoint.value || undefined);
    locationSuccess.value = "位置已选，请核对门店地址并保存；地图选点不会自动解析文字地址。";
  } catch (error) { locationError.value = (error as Error).message || "位置选择失败"; }
  finally { saving.value = ""; }
}
async function previewStorePoint() {
  if (!selectedStore.value) return;
  try { await openStoreMap({ ...selectedStore.value, ...(locationPoint.value || {}), address: locationAddress.value }); }
  catch (error) { locationError.value = (error as Error).message || "地图打开失败"; }
}
async function saveLocation() {
  if (saving.value || !store.ensureLogin() || !isMerchant.value || !selectedStoreId.value) return;
  locationError.value = ""; locationSuccess.value = "";
  if (!validatePoint(locationPoint.value) || !locationAddress.value.trim() || !locationCity.value.trim()) { locationError.value = "请先选择门店位置，并填写门店地址与城市"; return; }
  saving.value = "location";
  try {
    const updated = await api.saveStoreLocation({ operatorUserId: store.currentUserId, storeId: selectedStoreId.value, latitude: locationPoint.value.latitude, longitude: locationPoint.value.longitude, address: locationAddress.value.trim(), city: locationCity.value.trim() });
    if (selectedStore.value) Object.assign(selectedStore.value, updated);
    locationBaseline = locationSnapshot(); locationSuccess.value = "门店位置已保存，玩家可查看地图与导航。";
  } catch (error) { locationError.value = (error as Error).message || "位置保存失败，选择已保留"; }
  finally { saving.value = ""; }
}
let requestedScriptId = "", requestedDmId = "", requestedStoreId = "", requestedDate = "", scriptBaseline = "", planBaseline = "", storeBaseline = "";
const isMerchant = computed(() => !!store.profile?.roles?.includes("merchant"));
const selectedScript = computed(() => settings.value?.scripts.find((item) => item.id === selectedScriptId.value));
const storeDms = computed(() => settings.value?.dms.filter(item => item.residentStoreId === selectedStoreId.value) || []);
const selectedDm = computed(() => storeDms.value.find((item) => item.id === selectedDmId.value));
const selectedCapabilityDm = computed(() => storeDms.value.find((item) => item.id === capabilityDmId.value));
const capabilityDmIndex = computed(() => Math.max(0, storeDms.value.findIndex((item) => item.id === capabilityDmId.value)));
const selectedStore = computed(() => settings.value?.stores.find((item) => item.id === selectedStoreId.value));
const scriptIndex = computed(() => Math.max(0, settings.value?.scripts.findIndex((item) => item.id === selectedScriptId.value) ?? 0));
const dmIndex = computed(() => Math.max(0, storeDms.value.findIndex((item) => item.id === selectedDmId.value)));
const storeIndex = computed(() => Math.max(0, settings.value?.stores.findIndex((item) => item.id === selectedStoreId.value) ?? 0));
const calendar = computed(() => createMonthCalendar(month.value));
const calendarCommitments = computed(() => settings.value ? getDmCalendarCommitments(settings.value) : []);
const monthBookings = computed(() => calendarCommitments.value.filter((item) => item.dmId === selectedDmId.value && item.date.startsWith(`${month.value}-`)));
const monthlyUsed = computed(() => settings.value ? getDmMonthlyUsage(settings.value, selectedDmId.value, month.value) : 0);
const upcomingBookings = computed(() => calendarCommitments.value.filter((item) => item.dmId === selectedDmId.value && new Date(item.endsAt).getTime() > Date.now()).sort((a, b) => a.startsAt.localeCompare(b.startsAt)));
function localDate(iso: string) { return new Date(new Date(iso).getTime() + 8 * 3600000).toISOString().slice(0, 10); }
function scriptSnapshot() { return JSON.stringify([durationText.value, performanceRoles.value, capabilities.value]); }
function planSnapshot() { return JSON.stringify([maxBookingsText.value, plannedDays.value]); }
function storeSnapshot() { return JSON.stringify([noonStartsAt.value, eveningStartsAt.value]); }
function mayDiscard(dirty: boolean) { return dirty ? new Promise<boolean>((resolve) => uni.showModal({ title: "保留尚未保存的修改？", content: "切换后将放弃当前草稿。可以先取消切换并保存。", confirmText: "放弃并切换", cancelText: "继续编辑", success: (result) => resolve(result.confirm), fail: () => resolve(false) })) : Promise.resolve(true); }
function loadScriptDraft() { const config = settings.value?.configs.find((item) => item.scriptId === selectedScriptId.value); durationText.value = String(config?.durationMinutes || 720); performanceRoles.value = config ? config.roles.map((item) => ({ ...item })) : []; capabilities.value = config ? config.capabilities.map((item) => ({ dmId: item.dmId, roleIds: [...item.roleIds] })) : []; scriptError.value = ""; scriptSuccess.value = ""; scriptBaseline = scriptSnapshot(); }
function loadPlanDraft() { const plan = settings.value?.plans.find((item) => item.dmId === selectedDmId.value && item.month === month.value); maxBookingsText.value = String(plan?.maxBookings ?? 20); plannedDays.value = Object.fromEntries((plan?.days || []).map((item) => [item.date, [...item.slots]])); selectedDate.value = `${month.value}-01`; planError.value = ""; planSuccess.value = ""; planBaseline = planSnapshot(); }
function loadStoreDraft() { locationPoint.value = validatePoint(selectedStore.value) ? { latitude: selectedStore.value!.latitude!, longitude: selectedStore.value!.longitude! } : null; locationAddress.value = selectedStore.value?.address || ""; locationCity.value = selectedStore.value?.city || ""; locationError.value = ""; locationSuccess.value = ""; locationBaseline = locationSnapshot();  noonStartsAt.value = selectedStore.value?.noonStartsAt || "12:00"; eveningStartsAt.value = selectedStore.value?.eveningStartsAt || "18:00"; storeError.value = ""; storeSuccess.value = ""; storeBaseline = storeSnapshot(); }
async function pickScript(event: { detail: { value: string | number } }) { const next = settings.value?.scripts[Number(event.detail.value)]?.id; if (!next || next === selectedScriptId.value || saving.value || !await mayDiscard(scriptSnapshot() !== scriptBaseline)) return; selectedScriptId.value = next; loadScriptDraft(); }
async function pickDm(event: { detail: { value: string | number } }) { const next = storeDms.value[Number(event.detail.value)]?.id; if (!next || next === selectedDmId.value || saving.value || !await mayDiscard(planSnapshot() !== planBaseline)) return; selectedDmId.value = next; loadPlanDraft(); }
function restrictStoreDrafts(next: string, dmId?: string) {
  selectedStoreId.value = next;
  setCurrentMerchantStoreId(store.currentUserId, next);
  selectedDmId.value = storeDms.value.find(item => item.id === dmId)?.id || storeDms.value[0]?.id || "";
  capabilityDmId.value = selectedDmId.value;
  loadScriptDraft();
  loadPlanDraft();
  loadStoreDraft();
}
async function switchStore(next?: string) {
  if (!next || next === selectedStoreId.value || saving.value) return;
  const dirty = scriptSnapshot() !== scriptBaseline || planSnapshot() !== planBaseline || storeSnapshot() !== storeBaseline || locationSnapshot() !== locationBaseline;
  if (await mayDiscard(dirty)) restrictStoreDrafts(next);
}
function pickStore(event: { detail: { value: string | number } }) { void switchStore(settings.value?.stores[Number(event.detail.value)]?.id); }
async function changeMonth(offset: number) { if (saving.value || !await mayDiscard(planSnapshot() !== planBaseline)) return; month.value = shiftMonth(month.value, offset); loadPlanDraft(); }
function addRole() { performanceRoles.value.push({ id: `npc-${selectedScriptId.value}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name: "", summary: "" }); scriptSuccess.value = ""; }
function removeRole(roleId: string) { performanceRoles.value = performanceRoles.value.filter((item) => item.id !== roleId); capabilities.value = capabilities.value.map((item) => ({ ...item, roleIds: item.roleIds.filter((id) => id !== roleId) })).filter((item) => item.roleIds.length); }
function capabilityRoleIds(dmId: string) { return capabilities.value.find((item) => item.dmId === dmId)?.roleIds || []; }
function pickCapabilityDm(event: { detail: { value: string | number } }) { if (saving.value) return; const next = storeDms.value[Number(event.detail.value)]?.id; if (next) capabilityDmId.value = next; }
function toggleCapability(dmId: string, roleId: string) { if (saving.value) return; const ids = capabilityRoleIds(dmId); const nextIds = ids.includes(roleId) ? ids.filter((id) => id !== roleId) : [...ids, roleId]; capabilities.value = capabilities.value.filter((item) => item.dmId !== dmId); if (nextIds.length) capabilities.value.push({ dmId, roleIds: nextIds }); scriptSuccess.value = ""; }
function daySlots(date: string) { return plannedDays.value[date] || []; }
function bookingsOn(date: string) { return monthBookings.value.filter((item) => item.date === date); }
function toggleDaySlot(slot: DmSlot) { if (saving.value || !selectedDmId.value) return; const ids = daySlots(selectedDate.value); if (ids.includes(slot) && bookingsOn(selectedDate.value).some((item) => item.slot === slot)) { planError.value = "已有有效预约的场别不能移除。"; return; } plannedDays.value = { ...plannedDays.value, [selectedDate.value]: ids.includes(slot) ? ids.filter((item) => item !== slot) : [...ids, slot] }; planSuccess.value = ""; planError.value = ""; }
function toggleWeeklyWorkday(day: number) {
  weeklyWorkdays.value = weeklyWorkdays.value.includes(day) ? weeklyWorkdays.value.filter(item => item !== day) : [...weeklyWorkdays.value, day];
}
function toggleWeeklySlot(slot: DmSlot) {
  weeklySlots.value = weeklySlots.value.includes(slot) ? weeklySlots.value.filter(item => item !== slot) : [...weeklySlots.value, slot];
}
function applyWeeklyPlan() {
  today.value = localDate(new Date().toISOString());
  if (saving.value || !selectedDmId.value || month.value < today.value.slice(0, 7) || (weeklyWorkdays.value.length && !weeklySlots.value.length)) return;
  const { days, retainedSlots } = applyDmWeeklyPlan({
    month: month.value, fromDate: today.value, draft: plannedDays.value,
    occupied: monthBookings.value, workdays: weeklyWorkdays.value, slots: weeklySlots.value
  });
  plannedDays.value = days;
  planError.value = "";
  planSuccess.value = retainedSlots ? `已更新草稿，保留 ${retainedSlots} 个已有预约的场别。` : "已更新本月排班草稿。";
}
async function loadSettings() {
  if (loading.value || !store.ensureLogin()) return;
  loading.value = true;
  loadError.value = "";
  try {
    await store.refreshProfile();
    if (!isMerchant.value) return;
    settings.value = await api.getDmSettings(store.currentUserId);
    selectedScriptId.value = settings.value.scripts.find(item => item.id === requestedScriptId)?.id || settings.value.scripts[0]?.id || "";
    const dmStoreId = settings.value.dms.find(item => item.id === requestedDmId)?.residentStoreId;
    restrictStoreDrafts(resolveMerchantStoreId(store.currentUserId, settings.value.stores, requestedStoreId || dmStoreId), requestedDmId);
    if (requestedDate && createMonthCalendar(month.value).includes(requestedDate)) selectedDate.value = requestedDate;
  } catch (error) {
    loadError.value = (error as Error).message || "配置读取失败";
  } finally {
    loading.value = false;
  }
}
async function refreshBookings() { if (refreshingBookings.value) return; refreshingBookings.value = true; try { const next = await api.getDmSettings(store.currentUserId); if (settings.value) { settings.value.bookings = next.bookings; settings.value.legacyAssignments = next.legacyAssignments; settings.value.monthlyUsage = next.monthlyUsage; } } catch (error) { planError.value = (error as Error).message || "预约刷新失败"; } finally { refreshingBookings.value = false; } }
async function saveScript() {
  if (!settings.value || !selectedStoreId.value || saving.value || !store.ensureLogin() || !isMerchant.value) return;
  scriptError.value = "";
  scriptSuccess.value = "";
  const duration = Number(durationText.value);
  if (!Number.isInteger(duration) || duration < 600 || duration > 720) { scriptError.value = "剧本时长必须为 600 至 720 分钟的整数。"; return; }
  if (!performanceRoles.value.length || performanceRoles.value.some(item => !item.name.trim())) { scriptError.value = "请至少添加一个演绎角色，并填写每个角色名称。"; return; }
  saving.value = "script";
  try {
    const config = await api.saveDmScriptConfig({
      operatorUserId: store.currentUserId, storeId: selectedStoreId.value, scriptId: selectedScriptId.value, durationMinutes: duration,
      roles: performanceRoles.value.map(item => ({ ...item, name: item.name.trim(), summary: item.summary.trim() })),
      capabilities: capabilities.value.filter(item => storeDms.value.some(dm => dm.id === item.dmId))
    });
    settings.value.configs = [...settings.value.configs.filter(item => item.scriptId !== config.scriptId), config];
    loadScriptDraft();
    scriptSuccess.value = "剧本演绎角色与 DM 能力已保存。";
  } catch (error) {
    scriptError.value = (error as Error).message || "保存失败，草稿已保留。";
  } finally {
    saving.value = "";
  }
}
async function savePlan() { if (!settings.value || saving.value || !store.ensureLogin() || !isMerchant.value) return; planError.value = ""; planSuccess.value = ""; const maxBookings = Number(maxBookingsText.value); if (!Number.isInteger(maxBookings) || maxBookings < monthlyUsed.value || maxBookings < 0 || !maxBookingsText.value.trim()) { planError.value = `月预约上限应为非负整数，且不低于已有 ${monthlyUsed.value} 次有效预约。`; return; } saving.value = "plan"; try { const plan = await api.saveDmMonthlyPlan({ operatorUserId: store.currentUserId, dmId: selectedDmId.value, month: month.value, maxBookings, days: Object.entries(plannedDays.value).filter(([, slots]) => slots.length).map(([date, slots]) => ({ date, slots: [...slots] })).sort((a, b) => a.date.localeCompare(b.date)) }); settings.value.plans = [...settings.value.plans.filter((item) => !(item.dmId === plan.dmId && item.month === plan.month)), plan]; planBaseline = planSnapshot(); planSuccess.value = "本月排班已保存。其他月份的排班保持原样。"; await refreshBookings(); } catch (error) { planError.value = (error as Error).message || "保存失败，草稿已保留。"; } finally { saving.value = ""; } }
async function saveStore() { if (!settings.value || saving.value || !store.ensureLogin() || !isMerchant.value) return; storeError.value = ""; storeSuccess.value = ""; const validTime = /^([01]\d|2[0-3]):[0-5]\d$/; if (!validTime.test(noonStartsAt.value) || !validTime.test(eveningStartsAt.value) || noonStartsAt.value >= eveningStartsAt.value) { storeError.value = "请输入 HH:mm 格式，且午间开始时间应早于晚间。"; return; } saving.value = "store"; try { await api.saveDmStoreSettings({ operatorUserId: store.currentUserId, storeId: selectedStoreId.value, noonStartsAt: noonStartsAt.value, eveningStartsAt: eveningStartsAt.value }); if (selectedStore.value) Object.assign(selectedStore.value, { noonStartsAt: noonStartsAt.value, eveningStartsAt: eveningStartsAt.value }); storeBaseline = storeSnapshot(); storeSuccess.value = "门店午晚场开始时间已保存。"; } catch (error) { storeError.value = (error as Error).message || "保存失败，草稿已保留。"; } finally { saving.value = ""; } }
function openOverview() { uni.navigateTo({ url: `/pages/schedule/index?view=merchant&storeId=${encodeURIComponent(selectedStoreId.value)}` }); }
onLoad((query) => { requestedScriptId = String(query?.scriptId || ""); requestedDmId = String(query?.dmId || ""); requestedStoreId = String(query?.storeId || ""); if (query?.tab === "calendar") tab.value = "calendar"; if (query?.tab === "store") tab.value = "store"; const date = String(query?.date || ""); if (/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(date) && createMonthCalendar(date.slice(0, 7)).includes(date)) { requestedDate = date; month.value = date.slice(0, 7); } });
onShow(() => {
  today.value = localDate(new Date().toISOString());
  if (!settings.value) void loadSettings();
  else void switchStore(resolveMerchantStoreId(store.currentUserId, settings.value.stores));
});
</script>

<style scoped>
.page-shell { color: var(--text-primary); font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
.hero-card, .form-card { padding: 28rpx; background: var(--surface); }
.hero-card { margin-bottom: 24rpx; }
.scope-picker { margin-bottom: 24rpx; }
.hero-title { font-size: 40rpx; font-weight: 800; }
.muted { color: var(--text-secondary); font-size: 26rpx; overflow-wrap: anywhere; }
.tabs { display: flex; gap: 8rpx; margin-bottom: 24rpx; }
.tab { flex: 1; min-height: 88rpx; padding: 12rpx 6rpx; border-radius: 16rpx; font-size: 26rpx; color: var(--text-secondary); background: var(--surface); }
.tab.active, .choice-btn.active { color: var(--primary); background: var(--primary-soft); border-color: var(--primary); }
.form-card { display: flex; flex-direction: column; gap: 18rpx; }
.field-label { font-size: 28rpx; font-weight: 700; }
.field, .picker-field { box-sizing: border-box; width: 100%; min-height: 96rpx; padding: 12rpx 20rpx; border: 1px solid var(--midnight-line); border-radius: 16rpx; color: var(--text-primary); background: var(--surface); font-size: 30rpx; }
.picker-field { display: flex; align-items: center; justify-content: space-between; }
.summary-field { height: 150rpx; }
.role-editor, .capability-card { display: flex; flex-direction: column; gap: 14rpx; padding-top: 18rpx; border-top: 1px solid var(--midnight-line); }
.capability-heading { display: flex; flex-direction: column; gap: 6rpx; }
.capability-role-list { display: flex; flex-direction: column; gap: 12rpx; }
.capability-role { display: flex; align-items: center; gap: 20rpx; box-sizing: border-box; width: 100%; min-height: 96rpx; margin: 0; padding: 18rpx 22rpx; border: 1px solid var(--midnight-line); border-radius: 16rpx; color: var(--text-primary); background: var(--surface); text-align: left; line-height: 1.5; }
.capability-role.active { border-color: var(--primary); background: var(--primary-soft); }
.capability-check { display: flex; align-items: center; justify-content: center; flex: 0 0 36rpx; box-sizing: border-box; width: 36rpx; height: 36rpx; border: 1px solid var(--text-secondary); border-radius: 8rpx; color: var(--surface); font-size: 26rpx; line-height: 1; }
.capability-role.active .capability-check { border-color: var(--primary); background: var(--primary); }
.capability-role-name { flex: 1; min-width: 0; font-size: 28rpx; overflow-wrap: anywhere; }
.choice-grid { display: flex; flex-wrap: wrap; gap: 12rpx; }
.choice-btn { flex: 1; min-width: 180rpx; min-height: 88rpx; padding: 12rpx 18rpx; border: 1px solid var(--midnight-line); border-radius: 16rpx; background: var(--surface); color: var(--text-secondary); font-size: 28rpx; line-height: 1.5; }
.error-text { color: var(--danger); font-size: 28rpx; }
.success-text { color: var(--success); font-size: 28rpx; }
.month-nav { display: flex; align-items: center; gap: 12rpx; }
.month-nav button { flex: 0 0 88rpx; padding: 0; margin: 0; min-height: 88rpx; }
.month-title { flex: 1; text-align: center; font-weight: 700; font-size: 26rpx; }
.calendar { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4rpx; }
.weekday { text-align: center; font-size: 24rpx; color: var(--text-secondary); }
.calendar-day { display: flex; flex-direction: column; align-items: center; justify-content: center; box-sizing: border-box; width: 100%; min-height: 88rpx; margin: 0; padding: 2rpx; border-radius: 12rpx; border: 1px solid transparent; background: var(--surface); font-size: 26rpx; line-height: 1.25; color: var(--text-primary); }
.calendar-day.scheduled { background: var(--primary-soft); }
.calendar-day.selected { border-color: var(--primary); }
.calendar-day.occupied { font-weight: 800; }
.calendar-indicator { min-height: 24rpx; color: var(--primary); font-size: 20rpx; }
.day-editor { display: flex; flex-direction: column; gap: 14rpx; padding: 18rpx; border: 1px solid var(--midnight-line); border-radius: 16rpx; }
.weekly-days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 8rpx; }
.weekly-days .choice-btn { min-width: 0; width: 100%; padding-inline: 0; margin: 0; }
.booking-line { font-size: 24rpx; color: var(--primary); }
.reservations { margin-top: 24rpx; }
.reservation { padding-top: 16rpx; border-top: 1px solid var(--midnight-line); }
.ghost-btn, .primary-btn { min-height: 88rpx; }
</style>
