<template>
  <view  class="page-shell">
    <view v-if="session" class="card-stack">
      <view class="panel order-head">
        <view class="order-head__badge">{{ sessionStatusLabel(session.status) }}</view>
        <view class="order-head__title">{{ session.title }}</view>
        <view class="order-head__sub">{{ formatTime(session.startsAt) }} · {{ session.location }} · ¥{{ session.price }}</view>
      </view>

      <view class="panel detail-box">
        <view class="detail-box__line">剧本：{{ session.script?.title }}</view>
        <view class="detail-box__line">店家：{{ session.store?.name }}</view>
        <view class="detail-box__line">DM：{{ session.dmSelectionMode === 'leader' ? (selectedCar?.dmBooking?.dmName || '由每辆车的首位买家选择') : session.dm?.alias || session.dm?.name }}</view>
        <view v-if="session.type === 'grab'" class="detail-box__line">公开抢车：{{ formatTime(session.publicWindowStartsAt) }}</view>
        <view v-if="session.grabEndsAt" class="detail-box__line">抢车截止：{{ formatTime(session.grabEndsAt) }}</view>
        <view v-if="session.carpoolEndsAt" class="detail-box__line">拼车截止：{{ formatTime(session.carpoolEndsAt) }}</view>
        <button v-if="createdOrder && ['paid','active','completed'].includes(createdOrder.status)" class="ghost-btn" @click="saveSessionCalendar({ ...session, address: session.location })">加入日历</button>
      </view>

      <view class="panel detail-box">
        <view class="section-title__main">先选车次</view>
        <view class="detail-box__line">首位支付者成为该车 leader。好友优先车需要先接受邀请，定向车只限商家指定的玩家报名。</view>
        <view class="car-grid">
          <view
            v-for="car in session.carGroups"
            :key="car.id"
            class="car-card"
            :class="{ 'car-card--selected': selectedCarGroupId === car.id, 'car-card--disabled': !canSelectCar(car) }"
            @click="pickCar(car.id)"
          >
            <view class="car-card__title">车次 {{ car.carNumber }}</view>
            <view v-if="car.dropScope" class="car-card__hint">{{ car.dropScope === 'targeted' ? '定向放车' : '临时加开' }}</view>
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

      <view v-if="session.dmSelectionMode === 'leader' && selectedCar" class="panel detail-box" data-testid="order-dm-section">
        <view class="section-title__main">本车 DM 与演绎角色</view>
        <template v-if="selectedCar.dmBooking"><view class="detail-box__line">DM：{{ selectedCar.dmBooking.dmName }} · 演绎 {{ selectedCar.dmBooking.roleName }}</view><view class="detail-box__line">{{ selectedCar.dmBooking.roleSummary }}</view><view v-if="selectedCar.dmBooking.status === 'held'" class="hold-notice">{{ heldByOther ? '首位买家正在临时锁定本车，请等待支付或释放。' : '你已临时锁定本车 DM，支付后确认。' }}<view>锁定截止 {{ formatTime(selectedCar.dmBooking.expiresAt || '') }} · 剩余 {{ holdCountdown }}</view><button v-if="heldByOther" class="ghost-btn" :disabled="refreshing" @click="refreshCurrentSession">刷新车次状态</button></view><view v-else class="detail-box__line">本车 DM 已支付确认，后续玩家使用此安排。</view></template>
        <template v-else-if="requiresDmSelection"><view class="detail-box__line">首位买家需先选择一位 DM 和其可演绎的 NPC 角色，与玩家角色一起锁定 10 分钟。</view><view v-if="dmLoading" class="empty-state">正在刷新 DM 候选…</view><view v-else class="dm-candidates"><button v-for="candidate in dmOptions?.candidates" :key="candidate.dmId" class="dm-option" :class="{ active: selectedDmId === candidate.dmId }" :disabled="!candidate.available || submitting" :aria-pressed="selectedDmId === candidate.dmId" data-testid="order-dm-candidate" @click="pickDm(candidate.dmId)"><view class="role-chip__name">{{ candidate.name }}</view><view class="role-chip__summary">{{ candidate.available ? `可预约 · 本月 ${candidate.monthlyUsed}/${candidate.maxBookings} 次` : candidate.reason || '不可预约' }}</view></button></view><view v-if="selectedDm" class="role-grid"><button v-for="role in selectedDm.roles" :key="role.id" class="dm-option" :class="{ active: selectedDmRoleId === role.id }" :disabled="!selectedDm.available || submitting" :aria-pressed="selectedDmRoleId === role.id" data-testid="order-dm-role" @click="selectedDmRoleId = role.id"><view class="role-chip__name">演绎 {{ role.name }}</view><view class="role-chip__summary">{{ role.summary }}</view></button></view><view v-if="!dmLoading && !dmOptions?.candidates.some(candidate => candidate.available)" class="detail-box__line">本场暂时没有可预约 DM，请刷新或查看其他已发布日期。</view><button class="ghost-btn" :disabled="dmLoading || submitting" @click="loadDmOptions">刷新可选 DM</button></template>
        <view v-if="dmError" class="error-notice" role="alert">{{ dmError }}</view>
      </view>

      <view class="panel detail-box" data-testid="other-dates">
        <view class="section-title__main">其他已发布日期场次</view>
        <view v-if="createdOrder?.status === 'pending_payment'" class="detail-box__line">请先支付或释放当前锁定，再选择其他场次。</view>
        <view v-if="alternativesError" class="error-notice" role="alert">{{ alternativesError }}</view>
        <button v-if="!createdOrder || createdOrder.status !== 'pending_payment'" class="ghost-btn" :loading="alternativesLoading" @click="findOtherDates">查看其他已发布日期场次</button><view v-if="alternativesSearched"><view v-if="!alternatives.length" class="detail-box__line">暂未找到其他日期的可报名场次。</view><button v-for="item in alternatives" :key="item.id" class="dm-option" @click="openAlternative(item.id)"><view class="role-chip__name">{{ item.title }}</view><view class="role-chip__summary">{{ formatTime(item.startsAt || '') }} · {{ item.subtitle }}</view></button></view>
      </view>
      <view v-if="orderError" class="panel error-notice" role="alert">{{ orderError }}</view>
      <button v-if="!createdOrder" class="primary-btn" :disabled="!canSubmitOrder" :loading="submitting" @click="submitOrder">{{ selectedCar?.status === "carpooling" ? "确认拼车并锁定角色" : "确认抢车并锁定角色" }}</button>

      <view v-if="createdOrder" class="panel success-box">
        <view class="success-box__title">{{ createdOrder.status === "pending_payment" ? "已锁定" : orderStatusLabel(createdOrder.status) }} · 车次 {{ selectedCar?.carNumber }}</view>
        <view class="success-box__sub">角色：{{ selectedRoleName }}</view>
        <view v-if="createdOrder.status === 'pending_payment'" class="success-box__sub">当前订单待模拟支付，剩余 {{ paymentCountdown }}。支付确认后，首位玩家成为本车 leader，后续玩家加入本车。</view>
        <view v-else-if="createdOrder.status === 'paid' || createdOrder.status === 'active' || createdOrder.status === 'completed'" class="success-box__sub">{{ selectedCar?.dropScope === 'targeted' ? '支付成功。此车只限商家指定的玩家加入。' : selectedCar?.leaderUserId === store.currentUserId ? '支付成功，你是本车 leader，可进入车次管理。' : '支付成功，你已加入本车。' }}</view>
        <view v-if="selectedCar?.dmBooking" class="success-box__sub">本车 DM：{{ selectedCar.dmBooking.dmName }} · 演绎 {{ selectedCar.dmBooking.roleName }}</view>
        <button v-if="createdOrder.status === 'pending_payment'" class="primary-btn test-payment-btn" :disabled="paying || releasing || paymentSeconds <= 0" @click="simulatePay">{{ paying ? "处理中…" : "模拟支付（测试）" }}</button>
        <button v-if="createdOrder.status === 'pending_payment'" class="ghost-btn" :disabled="paying || releasing" @click="releaseHold">{{ releasing ? '释放中…' : '释放锁定并重新选择' }}</button>
        <button v-if="createdOrder.chatId" class="primary-btn" @click="enterChat(createdOrder.chatId)">进入场次群聊</button>
        <button v-if="['paid', 'completed'].includes(createdOrder.status) && session.status !== 'cancelled'" class="ghost-btn" @click="openGuides(createdOrder.id)">打本准备与攻略</button>
      </view>

      <view v-if="sameSessionPlayers.length" class="panel same-session-box">
        <view class="section-title__main">同场玩家</view>
        <view class="section-title__sub">这场结束后，和一起完成剧本的玩家保持联系。</view>
        <view v-for="player in sameSessionPlayers" :key="player.id" class="same-session-player">
          <view class="same-session-player__identity" @click="openPublicProfile(player.id)"><view class="same-session-player__avatar">{{ player.nickname.slice(0, 1) }}</view><view><view class="same-session-player__name">{{ player.nickname }}</view><view class="same-session-player__meta">Lv.{{ player.level }} · {{ player.city }}</view></view></view>
          <button v-if="player.friendStatus === 'none'" class="ghost-btn" @click="addSameSessionFriend(player)">加好友</button>
          <view v-else class="same-session-player__status">{{ friendStatusLabel(player.friendStatus) }}</view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { usePageRecovery } from "../../lib/use-page-recovery";
usePageRecovery(() => session.value ? refreshCurrentSession() : requestedSessionId ? loadSession(requestedSessionId, requestedCarId) : undefined);
let requestedSessionId = "", requestedCarId: string | undefined;
import { computed, ref, watch } from "vue";
import { onLoad, onUnload } from "@dcloudio/uni-app";
import { api } from "../../lib/api";
import { formatTime, orderStatusLabel } from "../../lib/format";
import { sessionStatusLabel } from "../../lib/session-discovery";
import { saveSessionCalendar } from "../../lib/session-calendar";
import { useAppStore } from "../../stores/app";
import type { CarGroupCard, DmAvailabilityOptions, DmDetail, FriendUser, OrderRecord, RoleLock, ScriptDetail, SearchResult, SessionCard, StoreDetail } from "../../types";

const store = useAppStore();
const session = ref<(SessionCard & { script?: ScriptDetail; store?: StoreDetail; dm?: DmDetail }) | null>(null);
const selectedCarGroupId = ref("");
const selectedRoleId = ref("");
const createdOrder = ref<OrderRecord | null>(null);
const sameSessionPlayers = ref<FriendUser[]>([]);
const paying = ref(false);
const submitting = ref(false), releasing = ref(false), refreshing = ref(false);
const orderError = ref(""), dmError = ref(""), dmLoading = ref(false);
const dmOptions = ref<DmAvailabilityOptions | null>(null), selectedDmId = ref(""), selectedDmRoleId = ref("");
const currentLock = ref<Pick<RoleLock, 'id' | 'expiresAt'> | null>(null);
const clockNow = ref(Date.now());
const alternatives = ref<SearchResult[]>([]), alternativesLoading = ref(false), alternativesSearched = ref(false);
const alternativesError = ref("");
let dmRequestVersion = 0, expiryRefreshInFlight = false, lastExpiryRefreshAt = 0;
const countdownTimer = setInterval(() => { clockNow.value = Date.now(); void checkExpiredHold(); }, 1000);

const selectedCar = computed(() => session.value?.carGroups.find((car) => car.id === selectedCarGroupId.value));
const selectedPlayerRole = computed(() => selectedCar.value?.roles.find((role) => role.id === selectedRoleId.value));
const selectedRoleName = computed(() => createdOrder.value?.roleName || createdOrder.value?.selectedRoleName || selectedPlayerRole.value?.name || "");
const selectedDm = computed(() => dmOptions.value?.candidates.find(candidate => candidate.dmId === selectedDmId.value));
const requiresDmSelection = computed(() => session.value?.dmSelectionMode === "leader" && !!selectedCar.value && !selectedCar.value.leaderUserId && !selectedCar.value.dmBooking);
const heldByOther = computed(() => selectedCar.value?.dmBooking?.status === "held" && !store.profile?.orders.some(order => order.id === selectedCar.value?.dmBooking?.orderId));
const paymentSeconds = computed(() => Math.max(0, Math.ceil((new Date(currentLock.value?.expiresAt || "").getTime() - clockNow.value) / 1000)) || 0);
const paymentCountdown = computed(() => countdown(paymentSeconds.value));
const holdCountdown = computed(() => countdown(Math.max(0, Math.ceil((new Date(selectedCar.value?.dmBooking?.expiresAt || "").getTime() - clockNow.value) / 1000)) || 0));
const canSubmitOrder = computed(() => !!selectedCar.value && canSelectCar(selectedCar.value) && !!selectedPlayerRole.value && !selectedPlayerRole.value.lockedByLockId && !selectedPlayerRole.value.claimedByOrderId && selectedCar.value.dmBooking?.status !== 'held' && !submitting.value && !refreshing.value && !dmLoading.value && !heldByOther.value && (!requiresDmSelection.value || (!dmError.value && !!selectedDm.value?.available && selectedDm.value.roles.some(role => role.id === selectedDmRoleId.value))));
function countdown(seconds: number) { return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`; }
function localDate(iso: string) { return new Date(new Date(iso).getTime() + 8 * 3600000).toISOString().slice(0, 10); }
function pickDm(dmId: string) { if (!dmOptions.value?.candidates.some(candidate => candidate.dmId === dmId && candidate.available)) return; if (selectedDmId.value !== dmId) selectedDmRoleId.value = ""; selectedDmId.value = dmId; }
async function loadDmOptions() { const version = ++dmRequestVersion; if (!requiresDmSelection.value || !store.currentUserId) { dmLoading.value = false; dmOptions.value = null; return; } const carId = selectedCarGroupId.value; dmLoading.value = true; dmError.value = ""; try { const options = await api.getCarDmOptions(carId, store.currentUserId); if (version === dmRequestVersion && carId === selectedCarGroupId.value) dmOptions.value = options; } catch (error) { if (version === dmRequestVersion) dmError.value = (error as Error).message || "DM 候选刷新失败，请重试。"; } finally { if (version === dmRequestVersion) dmLoading.value = false; } }
watch([selectedCarGroupId, requiresDmSelection], () => { void loadDmOptions(); });

function isInvited(car: CarGroupCard) {
  return car.currentUserInvitationStatus === "accepted" || car.currentUserInvitationStatus === "fulfilled" || car.currentUserCanEnter === true;
}

function canSelectCar(car: CarGroupCard) {
  if (session.value?.currentUserCanGrab === false || Date.parse(session.value?.carpoolEndsAt || "") <= clockNow.value || Date.parse(car.carpoolEndsAt) <= clockNow.value) return false;
  return car.currentUserCanEnter !== false && car.status !== "formed" && car.status !== "cancelled";
}

function carStatusText(car: CarGroupCard) {
  if (car.status === "formed") return "已成车";
  if (Date.parse(car.carpoolEndsAt) <= clockNow.value && car.status !== "cancelled") return "报名已截止";
  if (car.status === "cancelled") return "已取消";
  if (car.status === "carpooling" || clockNow.value >= Date.parse(car.grabEndsAt)) return "拼车中";
  if (car.status === "private_inviting") return "好友优先";
  return "抢车中";
}

function pickCar(carGroupId: string) {
  if (createdOrder.value?.status === 'pending_payment' || submitting.value || paying.value) { uni.showToast({ title: "请先支付或释放当前锁定", icon: "none" }); return; }
  const car = session.value?.carGroups.find((entry) => entry.id === carGroupId);
  if (!car || !canSelectCar(car)) return;
  selectedCarGroupId.value = carGroupId;
  selectedRoleId.value = "";
  selectedDmId.value = ""; selectedDmRoleId.value = ""; createdOrder.value = null; currentLock.value = null; orderError.value = "";
}

function pickRole(roleId: string, disabled: boolean) {
  if (disabled || createdOrder.value || submitting.value || paying.value) return;
  selectedRoleId.value = roleId;
}

async function loadSession(sessionId: string, preferredCarId?: string) {
  if (!store.ensureLogin()) return;
  await store.refreshProfile();
  session.value = await api.getOrderSession(sessionId, store.currentUserId);
  const pendingCarId = store.profile?.orders.find(order => order.sessionId === sessionId && order.status === 'pending_payment')?.carGroupId;
  const cars = session.value.carGroups;
  const requested = cars.find(car => car.id === preferredCarId);
  if (preferredCarId) {
    selectedCarGroupId.value = requested?.id || "";
    if (!requested || (preferredCarId !== pendingCarId && !canSelectCar(requested))) {
      orderError.value = "该车次已不可报名，请查看其他可选车次。";
    }
  } else {
    selectedCarGroupId.value = cars.find(car => car.id === pendingCarId)?.id || cars.find(canSelectCar)?.id || "";
  }
  restorePendingOrder();
  if (session.value.status === "finished" && store.currentUserId) {
    await store.refreshProfile();
    if (store.profile?.orders.some((order) => order.sessionId === sessionId && order.status === "completed")) {
      sameSessionPlayers.value = await api.listSameSessionPlayers(sessionId, store.currentUserId);
    }
  }
}

function restorePendingOrder() {
  const pending = store.profile?.orders.find(order => order.sessionId === session.value?.id && order.carGroupId === selectedCarGroupId.value && order.status === "pending_payment");
  if (!pending) return;
  const roleId = pending.roleId || pending.selectedRoleId || "";
  const role = selectedCar.value?.roles.find(item => item.id === roleId);
  if (!role?.lockedByLockId || !role.lockExpiresAt) {
    if (createdOrder.value?.id === pending.id && createdOrder.value.status === 'pending_payment') { createdOrder.value = null; currentLock.value = null; }
    return;
  }
  createdOrder.value = pending; selectedRoleId.value = roleId;
  currentLock.value = { id: role.lockedByLockId, expiresAt: role.lockExpiresAt };
}
async function refreshCurrentSession() { if (!session.value || refreshing.value) return; refreshing.value = true; try { const [next] = await Promise.all([api.getOrderSession(session.value.id, store.currentUserId), store.refreshProfile()]); session.value = next; const updatedOrder = createdOrder.value && store.profile?.orders.find(order => order.id === createdOrder.value?.id); if (updatedOrder && updatedOrder.status !== "pending_payment") { createdOrder.value = updatedOrder.status === "cancelled" ? null : updatedOrder; currentLock.value = null; } restorePendingOrder(); await loadDmOptions(); } catch (error) { orderError.value = (error as Error).message || "车次刷新失败，请重试。"; } finally { refreshing.value = false; } }
async function checkExpiredHold() {
  if (expiryRefreshInFlight || refreshing.value || paying.value || releasing.value || clockNow.value - lastExpiryRefreshAt < 5000) return;
  const ownExpired = createdOrder.value?.status === "pending_payment" && currentLock.value && paymentSeconds.value <= 0;
  const booking = selectedCar.value?.dmBooking;
  const otherExpired = booking?.status === "held" && new Date(booking.expiresAt || "").getTime() <= clockNow.value;
  if (!ownExpired && !otherExpired) return;
  expiryRefreshInFlight = true;
  lastExpiryRefreshAt = clockNow.value;
  try {
    // Refresh the server projection before deciding a hold has expired.
    await refreshCurrentSession();
    if (ownExpired && !createdOrder.value) orderError.value = "支付锁定已到期，请重新选择并锁定。";
  } finally { expiryRefreshInFlight = false; }
}
async function releaseHold() {
  if (releasing.value || !currentLock.value || !createdOrder.value) return;
  releasing.value = true;
  try {
    await api.releaseOrderLock(currentLock.value.id, store.currentUserId);
    createdOrder.value = null;
    currentLock.value = null;
    selectedRoleId.value = "";
    selectedDmId.value = "";
    selectedDmRoleId.value = "";
    orderError.value = "锁定已释放，可以重新选择。";
  } catch (error) { orderError.value = (error as Error).message || "释放失败，请刷新重试。"; }
  finally { await refreshCurrentSession(); releasing.value = false; }
}
async function findOtherDates() {
  if (!session.value || alternativesLoading.value) return;
  alternativesLoading.value = true; alternativesSearched.value = false; alternativesError.value = "";
  try {
    if (!session.value.script?.id) throw new Error("场次缺少剧本信息，请刷新后重试");
    const detail = await api.getScriptDetail(session.value.script.id);
    const currentDate = localDate(session.value.startsAt);
    alternatives.value = detail.nearbySessions
      .filter(item => item.id !== session.value?.id && !["draft", "cancelled", "finished", "registration_closed", "formed"].includes(item.status || "") && new Date(item.carpoolEndsAt || item.startsAt).getTime() > Date.now() && localDate(item.startsAt) !== currentDate)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map(item => ({ id: item.id, type: item.type, title: item.title, startsAt: item.startsAt, subtitle: `${item.location} · 剩余 ${item.remainingSeats} 位`, status: item.status }));
    alternativesSearched.value = true;
  } catch (error) { alternativesError.value = (error as Error).message || "其他日期场次读取失败，请重试"; }
  finally { alternativesLoading.value = false; }
}
function openAlternative(sessionId: string) { uni.navigateTo({ url: `/pages/order/index?sessionId=${encodeURIComponent(sessionId)}` }); }

function openPublicProfile(userId: string) { uni.navigateTo({ url: `/pages/profile/public?userId=${encodeURIComponent(userId)}` }); }
function friendStatusLabel(status?: string) { if (status === "accepted") return "已是好友"; if (status === "outgoing_pending") return "申请中"; if (status === "incoming_pending") return "待处理"; if (status === "blocked") return "已拉黑"; return "不可操作"; }
async function addSameSessionFriend(player: FriendUser) {
  try { await api.createFriendRequest({ requesterUserId: store.currentUserId, recipientUserId: player.id, reason: "我们刚刚一起完成了这场剧本，想和你成为好友。", source: "same_session" }); player.friendStatus = "outgoing_pending"; uni.showToast({ title: "申请已发送", icon: "success" }); }
  catch (error) { uni.showToast({ title: (error as Error).message || "申请失败", icon: "none" }); }
}

async function submitOrder() {
  if (!session.value || !store.ensureLogin() || submitting.value || createdOrder.value) return;
  if (!selectedCarGroupId.value) {
    uni.showToast({ title: "请先选择可进入的车次", icon: "none" });
    return;
  }
  if (!selectedRoleId.value) {
    uni.showToast({ title: "请先选择角色", icon: "none" });
    return;
  }
  if (!canSubmitOrder.value) { orderError.value = heldByOther.value ? "首位买家已临时锁定本车，请等待释放。" : requiresDmSelection.value ? "请选择可预约的 DM 及其演绎角色。" : "当前角色或车次不可锁定，请刷新。"; return; }
  submitting.value = true; orderError.value = "";
  try {
    const result = await api.createCarGroupOrder({
      sessionId: session.value.id,
      carGroupId: selectedCarGroupId.value,
      userId: store.currentUserId,
      selectedRoleId: selectedRoleId.value,
      ...(requiresDmSelection.value ? { dmId: selectedDmId.value, dmRoleId: selectedDmRoleId.value } : {})
    });
    createdOrder.value = result.order;
    currentLock.value = result.lock;
    await refreshCurrentSession();
  } catch (error) {
    orderError.value = (error as Error).message || "下单失败，选择已保留。";
    await refreshCurrentSession();
  } finally { submitting.value = false; }
}

async function simulatePay() {
  if (!createdOrder.value || createdOrder.value.status !== "pending_payment" || paying.value || releasing.value || paymentSeconds.value <= 0) return;
  paying.value = true;
  try {
    const result = await api.payOrder(createdOrder.value.id, store.currentUserId);
    createdOrder.value = result.order;
    currentLock.value = null;
    session.value = await api.getOrderSession(session.value?.id || result.order.sessionId, store.currentUserId);
    selectedCarGroupId.value = result.order.carGroupId || selectedCarGroupId.value;
    await store.refreshProfile();
    uni.showToast({ title: selectedCar.value?.leaderUserId === store.currentUserId ? "模拟支付成功，已成为 leader" : "模拟支付成功，已加入本车", icon: "success" });
  } catch (error) { orderError.value = (error as Error).message || "模拟支付失败"; await refreshCurrentSession(); }
  finally { paying.value = false; }
}

function openGuides(orderId: string) {
  uni.navigateTo({ url: `/pages/order/guides?orderId=${encodeURIComponent(orderId)}` });
}

function enterChat(chatId: string) {
  uni.navigateTo({ url: `/pages/chat/index?chatId=${chatId}` });
}

onLoad((query) => {
  if (!query?.sessionId) {
    uni.showToast({ title: "缺少场次参数", icon: "none" });
    return;
  }
  requestedSessionId = query.sessionId as string;
  requestedCarId = query.carGroupId as string | undefined;
  loadSession(requestedSessionId, requestedCarId).catch((error) => {
    uni.showToast({ title: error.message || "加载失败", icon: "none" });
  });
});
onUnload(() => { clearInterval(countdownTimer); ++dmRequestVersion; });
</script>

<style scoped>
.page-shell { color: var(--text-primary); font-family: inherit; font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
.order-head,
.detail-box,
.success-box {
  padding: 24rpx;
}
.same-session-box { padding: 24rpx; background: var(--midnight-panel); }
.same-session-player { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; padding: 16rpx 0; border-top: 1px solid var(--midnight-line); }
.same-session-player__identity { display: flex; align-items: center; gap: 12rpx; min-width: 0; }
.same-session-player__avatar { display: grid; place-items: center; flex: 0 0 auto; width: 68rpx; height: 68rpx; border-radius: 22rpx; color: #fff; background: var(--midnight-coral); font-size: 26rpx; font-weight: 800; }
.same-session-player__name { color: var(--midnight-ink); font-size: 25rpx; font-weight: 800; }
.same-session-player__meta,.same-session-player__status { margin-top: 5rpx; color: var(--midnight-muted); font-size: 24rpx; }
.same-session-player button { margin: 0; }
.order-head__badge {
  display: inline-flex;
  padding: 8rpx 16rpx;
  border-radius: 999rpx;
  background: var(--primary-soft);
  color: var(--accent-deep);
  font-size: 24rpx;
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
  border: 1px solid var(--midnight-line);
  border-radius: 22rpx;
  background: var(--surface);
}
.car-card--selected,
.role-chip--selected {
  border-color: var(--accent-deep);
  background: var(--primary-soft);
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
  font-size: 24rpx;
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

.detail-box__line { font-size: 30rpx; line-height: 1.6; }
.car-card, .role-chip { background: var(--surface); border-color: var(--midnight-line); }
.car-card--selected, .role-chip--selected { border-color: var(--primary); background: var(--primary); color: #fff; }
.car-card--selected .car-card__sub, .car-card--selected .car-card__hint, .role-chip--selected .role-chip__summary { color: #fff; }
.car-card--disabled, .role-chip--disabled { opacity: 1; border-style: dashed; background: var(--midnight-bg); color: var(--text-secondary); }
.car-card--disabled .car-card__sub, .car-card--disabled .car-card__hint, .role-chip--disabled .role-chip__summary { color: var(--text-secondary); }
.car-card__title, .role-chip__name, .same-session-player__name { font-size: 30rpx; overflow-wrap: anywhere; }
.same-session-player__avatar { flex-shrink: 0; border-radius: 50%; }
.same-session-player { flex-wrap: wrap; }
.success-box { border-color: var(--success); }
.success-box__title { color: var(--success); }
.dm-candidates { display: flex; flex-direction: column; gap: 16rpx; margin-top: 18rpx; }
.dm-option { width: 100%; box-sizing: border-box; min-height: 88rpx; padding: 20rpx; margin: 12rpx 0 0; border: 1px solid var(--midnight-line); border-radius: 18rpx; color: var(--text-primary); background: var(--surface); text-align: left; line-height: 1.6; }
.dm-option.active { border-color: var(--primary); background: var(--primary-soft); color: var(--primary); }
.dm-option[disabled] { border-style: dashed; color: var(--text-secondary); background: var(--midnight-bg); }
.hold-notice, .error-notice { margin-top: 18rpx; padding: 18rpx; border-radius: 16rpx; background: var(--primary-soft); color: var(--primary); font-size: 28rpx; }
.error-notice { color: var(--danger); }
.ghost-btn { min-height: 88rpx; margin-top: 18rpx; }
.primary-btn[disabled] { opacity: .65; }
</style>
