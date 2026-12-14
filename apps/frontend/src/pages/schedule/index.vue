<template>
  <view  class="page-shell schedule-page" data-testid="schedule-page">
    <view class="panel schedule-heading">
      <view class="eyebrow">{{ view === 'merchant' ? '商家工作台' : 'DM 工作台' }}</view>
      <view class="schedule-title">{{ view === 'merchant' ? '排班日历' : '我的排班' }}</view>
      <view class="muted">{{ view === 'merchant' ? '一起看清每天的主持安排' : '查看商家安排与自己的接车记录' }}</view>
    </view>
    <view v-if="!store.isLoggedIn" class="panel state-card">请先登录后查看排班。<button class="ghost-btn" @click="login">去登录</button></view>
    <template v-else>
      <view class="panel calendar-panel">
        <view class="month-nav"><button class="ghost-btn month-arrow" aria-label="上个月" @click="changeMonth(-1)">‹</button><view class="month-title">{{ month.replace('-', ' 年 ') }} 月</view><button class="ghost-btn month-arrow" aria-label="下个月" @click="changeMonth(1)">›</button></view>
        <view class="calendar-toolbar"><button class="ghost-btn" @click="goToday">回到今天</button><button class="ghost-btn" :loading="loading" @click="loadCalendar">刷新</button></view>
        <view v-if="data && view === 'merchant'" class="filters">
          <picker :range="storeOptions" range-key="name" :value="storeIndex" :disabled="!storeOptions.length" @change="pickStore"><view class="filter-field" aria-label="切换当前门店">{{ storeOptions[storeIndex] ? `当前门店 ${storeOptions[storeIndex].name} ⌄` : '暂无门店' }}</view></picker>
          <picker :range="dmOptions" range-key="name" :value="dmIndex" @change="pickDm"><view class="filter-field" aria-label="筛选 DM">{{ dmOptions[dmIndex].name }} ⌄</view></picker>
        </view>
        <view v-if="error" class="error-card" role="alert"><view>{{ data ? '刷新失败，以下为上次读取的排班。' : '排班读取失败。' }}{{ error }}</view><button class="ghost-btn" @click="loadCalendar">重试</button></view>
        <view v-if="loading && !data" class="muted loading-state">正在读取本月排班…</view>
        <template v-if="data">
          <view v-if="view === 'dm'" class="usage-card"><view>本月接车 <text class="usage-number">{{ ownUsage }}</text> / {{ ownLimit === undefined ? '未设置上限' : `${ownLimit} 次` }}</view><view class="muted">含未过期锁定，跨日场次仅按开始月份计一次。</view></view>
          <view class="calendar-grid" data-testid="schedule-calendar"><view v-for="day in weekdays" :key="day" class="weekday">{{ day }}</view><template v-for="(cell, index) in calendar" :key="cell.date || `blank-${index}`"><button v-if="cell.date" class="date-cell" :class="{ selected: selectedDate === cell.date, today: today === cell.date }" :aria-label="`${cell.date}，${cell.rows.length} 位 DM`" :aria-pressed="selectedDate === cell.date" @click="selectedDate = cell.date"><text class="date-number">{{ Number(cell.date.slice(-2)) }}</text><view v-for="row in cell.rows.slice(0, 2)" :key="row.dm.id" class="dm-chip" :class="{ occupied: row.commitments.length }"><text class="chip-name">{{ row.dm.name }}</text><text class="chip-hint">{{ slotShort(row.slots) }}{{ row.commitments.length ? '·占' : '' }}</text></view><text v-if="cell.rows.length > 2" class="more-dms">另 {{ cell.rows.length - 2 }} 人</text></button><view v-else class="blank-cell" /></template></view>
          <view class="legend"><text>午 / 晚：已排班</text><text class="occupied-legend">·占：有场次占用</text><text>日期描边：已选</text></view>
          <view class="muted calendar-note">已排班仅表示商家安排了可接场别，实际可预约情况由剧本能力、冲突及月度额度共同决定。时间均为 UTC+8。</view>
        </template>
      </view>
      <view v-if="data" class="day-section" data-testid="schedule-details">
        <view class="details-heading"><view class="section-title__main">{{ selectedDate }} 的安排</view><view class="muted">{{ selectedRows.length }} 位 DM</view></view>
        <view v-if="view === 'merchant' ? dmOptions.length <= 1 : !data.dms.length" class="panel state-card">{{ view === 'merchant' ? '当前门店暂无 DM。' : '当前账号暂无关联 DM。' }}</view>
        <view v-else-if="!selectedRows.length" class="panel state-card">这一天暂无排班或场次占用。<button v-if="view === 'merchant' && dmFilter" class="ghost-btn" @click="editDm(dmFilter)">安排此 DM</button></view>
        <view v-for="row in selectedRows" :key="row.dm.id" class="panel dm-detail">
          <view class="dm-heading"><view><view class="dm-name">{{ row.dm.name }}</view><view class="muted">{{ row.storeName }}</view></view><button v-if="view === 'merchant'" class="ghost-btn edit-btn" :aria-label="`编辑${row.dm.name}排班`" @click="editDm(row.dm.id)">编辑排班</button></view>
          <view class="plan-label">商家安排：{{ row.slots.length ? row.slots.map(slot => slot === 'noon' ? '午场' : '晚场').join('、') : '当天未排班' }}</view>
          <view v-if="!row.commitments.length" class="muted">暂无场次占用</view>
          <view v-for="entry in row.commitments" :key="entry.id" class="commitment">
            <view class="entry-heading"><view class="entry-title">{{ entry.sessionTitle }}</view><text class="status-tag" :class="entry.status">{{ statusLabels[entry.status] }}</text></view>
            <view class="muted">{{ formatCalendarTime(entry.startsAt) }} – {{ formatCalendarTime(entry.endsAt) }}</view>
            <view v-if="entry.carLabel || entry.roleName" class="entry-meta">{{ [entry.carLabel, entry.roleName ? `演绎：${entry.roleName}` : ''].filter(Boolean).join(' · ') }}</view>
            <view v-if="entry.status === 'held' && entry.expiresAt" class="muted">锁定至 {{ formatCalendarTime(entry.expiresAt) }}</view>
          </view>
        </view>
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import { usePageRecovery } from "../../lib/use-page-recovery";
usePageRecovery(() => loadCalendar());
import { computed, ref, watch } from "vue";
import { onLoad, onShow, onHide, onUnload } from "@dcloudio/uni-app";
import { useAppStore } from "../../stores/app";
import { api } from "../../lib/api";
import { resolveMerchantStoreId, setCurrentMerchantStoreId } from "../../lib/merchant-store";
import type { DmCalendarData, DmSlot } from "../../types";
import { calendarToday, createMonthCalendar, formatCalendarTime, projectCalendarDay, shiftMonth } from "./calendar-model";

const store = useAppStore();
const today = ref(calendarToday()), month = ref(today.value.slice(0, 7)), selectedDate = ref(today.value);
const view = ref<"merchant" | "dm">("dm"), data = ref<DmCalendarData | null>(null);
const loading = ref(false), error = ref(""), storeFilter = ref(""), dmFilter = ref("");
const now = ref(Date.now());
const weekdays = ["日", "一", "二", "三", "四", "五", "六"];
const statusLabels = { fixed: "固定 DM 场次", held: "临时锁定", confirmed: "已确认" };
let visible = false, requestVersion = 0, requestedView: "merchant" | "dm" | undefined;
let requestedStoreId = "";
let expiryTimer: ReturnType<typeof setTimeout> | undefined;
const storeOptions = computed(() => data.value?.stores || []);
const dmOptions = computed(() => [{ id: "", name: "全部 DM" }, ...(data.value?.dms.filter(dm => !storeFilter.value || dm.storeId === storeFilter.value) || [])]);
const storeIndex = computed(() => Math.max(0, storeOptions.value.findIndex(item => item.id === storeFilter.value)));
const dmIndex = computed(() => Math.max(0, dmOptions.value.findIndex(item => item.id === dmFilter.value)));
const filters = computed(() => view.value === "merchant" ? { storeId: storeFilter.value, dmId: dmFilter.value } : {});
const calendar = computed(() => createMonthCalendar(month.value).map(date => ({ date, rows: date && data.value ? projectCalendarDay(data.value, date, filters.value, now.value) : [] })));
const selectedRows = computed(() => data.value ? projectCalendarDay(data.value, selectedDate.value, filters.value, now.value) : []);
const ownUsage = computed(() => data.value?.monthlyUsage.find(item => item.dmId === data.value?.dms[0]?.id && item.month === month.value)?.count || 0);
const ownLimit = computed(() => data.value?.plans.find(item => item.dmId === data.value?.dms[0]?.id && item.month === month.value)?.maxBookings);
function slotShort(slots: DmSlot[]) { return slots.map(slot => slot === "noon" ? "午" : "晚").join(""); }
function clearTimer() { if (expiryTimer) clearTimeout(expiryTimer); expiryTimer = undefined; }
function scheduleExpiry() {
  clearTimer();
  const expiries = (data.value?.commitments || []).filter(item => item.status === "held").map(item => Date.parse(item.expiresAt || "")).filter(value => Number.isFinite(value));
  if (!visible || !expiries.length) return;
  const delay = Math.max(1000, Math.min(...expiries) - Date.now() + 100);
  expiryTimer = setTimeout(() => { now.value = Date.now(); void loadCalendar(); }, Math.min(delay, 2147483647));
}
async function loadCalendar() {
  clearTimer();
  const version = ++requestVersion, userId = store.currentUserId, requestedMonth = month.value;
  if (!visible || !userId) { data.value = null; loading.value = false; return; }
  const current = () => visible && version === requestVersion && userId === store.currentUserId && requestedMonth === month.value;
  loading.value = true; error.value = ""; now.value = Date.now();
  try {
    const profile = await api.getProfile(userId);
    if (!current()) return;
    const nextView = requestedView || (profile.roles?.includes("merchant") ? "merchant" : "dm");
    view.value = nextView;
    uni.setNavigationBarTitle({ title: nextView === "dm" ? "我的排班" : "排班日历" });
    if (!profile.roles?.includes(nextView) || (nextView === "dm" && !profile.dmId)) { data.value = null; throw new Error("当前账号没有对应的排班查看权限。"); }
    const result = await api.getDmCalendar(userId, requestedMonth, nextView);
    if (!current()) return;
    data.value = result;
    if (nextView === "merchant") {
      storeFilter.value = resolveMerchantStoreId(userId, result.stores, requestedStoreId);
      requestedStoreId = "";
      setCurrentMerchantStoreId(userId, storeFilter.value);
    }
    if (!dmOptions.value.some(item => item.id === dmFilter.value)) dmFilter.value = "";
    scheduleExpiry();
  } catch (reason) {
    if (current()) { error.value = (reason as Error).message || "请检查网络后重试。"; if (data.value?.commitments.some(item => item.status === "held")) expiryTimer = setTimeout(() => void loadCalendar(), 30000); }
  } finally { if (current()) loading.value = false; }
}
function changeMonth(offset: number) { month.value = shiftMonth(month.value, offset); selectedDate.value = `${month.value}-01`; data.value = null; void loadCalendar(); }
function goToday() { today.value = calendarToday(); month.value = today.value.slice(0, 7); selectedDate.value = today.value; data.value = null; void loadCalendar(); }
function pickStore(event: { detail: { value: string | number } }) {
  const next = storeOptions.value[Number(event.detail.value)]?.id;
  if (!next || next === storeFilter.value) return;
  storeFilter.value = next;
  setCurrentMerchantStoreId(store.currentUserId, next);
  dmFilter.value = "";
}
function pickDm(event: { detail: { value: string | number } }) { dmFilter.value = dmOptions.value[Number(event.detail.value)]?.id || ""; }
function editDm(dmId: string) { if (view.value === "merchant") uni.navigateTo({ url: `/pages/merchant/dm-settings?tab=calendar&storeId=${encodeURIComponent(storeFilter.value)}&dmId=${encodeURIComponent(dmId)}&date=${selectedDate.value}` }); }
function login() { store.ensureLogin(); }
function hide() { visible = false; requestVersion++; clearTimer(); data.value = null; error.value = ""; loading.value = false; }
watch(() => store.currentUserId, () => { requestVersion++; data.value = null; storeFilter.value = ""; dmFilter.value = ""; if (visible) void loadCalendar(); });
onLoad(query => { requestedStoreId = String(query?.storeId || ""); if (query?.view === "merchant" || query?.view === "dm") { requestedView = query.view; view.value = query.view; } });
onShow(() => { visible = true; today.value = calendarToday(); void loadCalendar(); });
onHide(hide);
onUnload(hide);
</script>

<style scoped>
.schedule-page { box-sizing: border-box; padding-bottom: 48rpx; }
.schedule-heading, .calendar-panel, .dm-detail, .state-card { box-sizing: border-box; padding: 24rpx; margin-bottom: 20rpx; }
.schedule-title { margin: 8rpx 0; font-size: 44rpx; font-weight: 800; color: var(--text-main); }
.eyebrow { color: var(--primary); font-size: 22rpx; }
.muted { color: var(--text-secondary); font-size: 23rpx; line-height: 1.6; overflow-wrap: anywhere; }
.month-nav { display: flex; align-items: center; gap: 8rpx; }
.month-title { flex: 1; text-align: center; font-size: 32rpx; font-weight: 750; }
.month-arrow { flex: 0 0 80rpx; width: 80rpx; padding: 0; font-size: 40rpx; }
.ghost-btn { min-height: 80rpx; margin: 0; }
.calendar-toolbar { display: flex; justify-content: space-between; gap: 12rpx; margin: 12rpx 0 20rpx; }
.filters { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12rpx; margin-bottom: 24rpx; }
.filters picker { min-width: 0; }
.filter-field { padding: 18rpx 14rpx; border: 1px solid var(--line); border-radius: 14rpx; background: var(--surface); font-size: 24rpx; white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
.calendar-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 5rpx; }
.weekday { padding: 10rpx 0; text-align: center; color: var(--text-secondary); font-size: 23rpx; }
.date-cell { display: flex; flex-direction: column; align-items: stretch; width: 100%; min-width: 0; min-height: 158rpx; box-sizing: border-box; margin: 0; padding: 7rpx 3rpx; border: 1px solid var(--line); border-radius: 10rpx; background: var(--surface); color: var(--text-main); line-height: 1.3; text-align: left; }
.date-cell::after { border: 0; }
.date-cell.selected { border: 2px solid var(--primary); padding: 5rpx 1rpx; background: var(--primary-soft); }
.date-number { text-align: center; font-size: 25rpx; margin-bottom: 6rpx; }
.date-cell.today .date-number { color: var(--primary); font-weight: 900; text-decoration: underline; }
.dm-chip { display: flex; flex-direction: column; min-width: 0; margin-bottom: 4rpx; padding: 2rpx; border-radius: 5rpx; background: #f1f0ec; font-size: 22rpx; }
.chip-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chip-hint { color: var(--text-secondary); font-size: 20rpx; }
.dm-chip.occupied { background: #f9e8e7; color: #9a3f4c; }
.more-dms { margin-top: auto; font-size: 20rpx; color: var(--text-secondary); text-align: center; }
.legend { display: flex; flex-wrap: wrap; gap: 8rpx 18rpx; margin-top: 20rpx; color: var(--text-secondary); font-size: 20rpx; }
.occupied-legend { color: #9a3f4c; }
.calendar-note { margin-top: 14rpx; font-size: 21rpx; }
.details-heading, .dm-heading, .entry-heading { display: flex; justify-content: space-between; align-items: center; gap: 14rpx; }
.details-heading { margin: 24rpx 0 16rpx; flex-wrap: wrap; }
.dm-heading > view { min-width: 0; }
.dm-name { font-size: 31rpx; font-weight: 800; overflow-wrap: anywhere; }
.edit-btn { flex-shrink: 0; padding: 0 18rpx; font-size: 23rpx; }
.plan-label { margin: 18rpx 0 12rpx; color: var(--primary); font-size: 25rpx; }
.commitment { padding: 18rpx 0; border-top: 1px solid var(--line); }
.entry-heading { align-items: flex-start; margin-bottom: 8rpx; }
.entry-title { min-width: 0; font-size: 27rpx; font-weight: 700; overflow-wrap: anywhere; }
.status-tag { flex-shrink: 0; padding: 5rpx 9rpx; border-radius: 8rpx; background: #edf3ed; color: #46714b; font-size: 20rpx; }
.status-tag.held { background: #fff0dc; color: #926011; }
.status-tag.fixed { background: #f0edf6; color: #71608b; }
.entry-meta { margin-top: 6rpx; font-size: 23rpx; overflow-wrap: anywhere; }
.usage-card { padding: 18rpx; margin-bottom: 20rpx; border-radius: 14rpx; background: var(--primary-soft); font-size: 27rpx; }
.usage-number { color: var(--primary); font-weight: 800; }
.error-card { padding: 16rpx 0; color: var(--danger); font-size: 25rpx; }
.error-card button { margin-top: 12rpx; }
.loading-state { padding: 28rpx 0; text-align: center; }
.state-card { color: var(--text-secondary); font-size: 26rpx; line-height: 1.7; }
.state-card button { margin-top: 18rpx; }
</style>
