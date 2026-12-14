<template>
  <view  class="page-shell">
    <view v-if="!ready" class="panel settings-panel">
      <view>{{ loadError || "正在加载设置…" }}</view>
      <button v-if="loadError" class="ghost-btn" @click="loadSettings">重新加载</button>
    </view>
    <view v-else class="panel settings-panel">
      <view class="page-title">提醒与隐私</view>
      <view v-for="item in notificationItems" :key="item.key" class="toggle-row">
        <view><view class="toggle-title">{{ item.label }}</view><text>{{ item.hint }}</text></view>
        <switch :checked="!!notifications[item.key]" :disabled="saving" @change="setNotification($event, item.key)" />
      </view>
      <view class="toggle-row">
        <view><view class="toggle-title">公开我的玩家主页</view><text>允许按完整账号找到你，查看公开资料和近期发布。</text></view>
        <switch :checked="publicEnabled" :disabled="saving" @change="setPublicEnabled" />
      </view>
      <button class="primary-btn" :disabled="saving" @click="save">{{ saving ? "保存中…" : "保存设置" }}</button>
    </view>
    <view class="panel settings-panel account-panel">
      <view class="section-title">显示设置</view>
      <DisplayPreferences />
      <view v-if="ready" class="toggle-row">
        <view><view class="toggle-title">显示个人中心背景图</view><text>仅影响本机当前账号的「我的」页面。</text></view>
        <switch :checked="displayBackground" @change="setDisplayBackground" />
      </view>
    </view>
    <view class="panel settings-panel account-panel">
      <view class="section-title">帮助与反馈</view>
      <view v-for="(faq, index) in questions" :key="faq.question" class="faq-row">
        <button class="ghost-btn faq-question" @click="openQuestion = openQuestion === index ? -1 : index">
          <text>{{ faq.question }}</text><text>{{ openQuestion === index ? "−" : "+" }}</text>
        </button>
        <view v-if="openQuestion === index" class="page-subtitle faq-answer">{{ faq.answer }}</view>
      </view>
      <view class="section-title feedback-title">问题反馈</view>
      <view class="page-subtitle">请写下发生问题的页面和操作步骤。复制后发给向你提供内测账号的联系人。</view>
      <textarea v-model="feedback" class="feedback-input" maxlength="600" placeholder="填写问题和重现步骤" />
      <button class="ghost-btn" :disabled="!feedback.trim()" @click="copyFeedback">复制反馈</button>
    </view>
    <view class="panel settings-panel account-panel">
      <view v-if="ready" class="connection">
        <view class="section-title">网络诊断</view>
        <view class="page-subtitle">查看服务器识别到的本次连接 IP，方便排查切换网络后的连接问题。仅自己可见，离开页面后清除。</view>
        <view v-if="connection" class="connection-ip">{{ connection.ip }}</view>
        <view v-if="connection" class="page-subtitle">查询于 {{ checkedTime(connection.checkedAt) }}</view>
        <view v-if="connectionError" class="page-subtitle">{{ connectionError }}</view>
        <view class="account-actions">
          <button class="ghost-btn" :disabled="checking" @click="checkConnection">{{ checking ? "正在查询…" : connection ? "重新查询" : "查看当前 IP" }}</button>
          <button v-if="connection" class="ghost-btn" @click="hideConnection">隐藏</button>
        </view>
      </view>
      <view class="section-title">账号操作</view>
      <view class="account-actions">
        <button class="ghost-btn" @click="goLogin">切换账号</button>
        <button v-if="store.isLoggedIn" class="ghost-btn account-logout" @click="logout">退出登录</button>
      </view>
    </view>
  </view>
</template>
<script setup lang="ts">
import { onHide, onShow, onUnload } from "@dcloudio/uni-app";
import { ref, watch } from "vue";
import { api } from "../../lib/api";
import DisplayPreferences from "../../components/DisplayPreferences.vue";
import { isCurrentSession, sessionSnapshot } from "../../lib/session";
import { displaysProfileBackground, saveProfileBackgroundDisplay } from "../../lib/profile-display";
import { useAppStore } from "../../stores/app";

const store = useAppStore();
const ready = ref(false);
const loadError = ref("");
const publicEnabled = ref(true);
const saving = ref(false);
const notifications = ref<Record<string, boolean>>({});
const openQuestion = ref(-1);
const feedback = ref("");
const displayBackground = ref(true);
const connection = ref<{ ip: string; checkedAt: string }>();
const connectionError = ref("");
const checking = ref(false);
let connectionRequest = 0;

function hideConnection() {
  connectionRequest++;
  connection.value = undefined;
  connectionError.value = "";
  checking.value = false;
}

function checkedTime(iso: string) {
  const date = new Date(iso);
  return [date.getHours(), date.getMinutes(), date.getSeconds()].map(v => String(v).padStart(2, "0")).join(":");
}

async function checkConnection() {
  if (!ready.value || checking.value || !store.ensureLogin()) return;
  hideConnection();
  const requestId = connectionRequest;
  const session = sessionSnapshot();
  checking.value = true;
  try {
    const result = await api.getConnection();
    if (requestId === connectionRequest && isCurrentSession(session)) connection.value = result;
  } catch {
    if (requestId === connectionRequest && isCurrentSession(session)) connectionError.value = "本次查询失败，请检查网络后重试。";
  } finally {
    if (requestId === connectionRequest) checking.value = false;
  }
}

watch(() => store.currentUserId, hideConnection);
onHide(hideConnection);
onUnload(hideConnection);
let draftSession: ReturnType<typeof sessionSnapshot> | undefined;

const notificationItems = [
  { key: "grabOpening", label: "抢车开放提醒", hint: "抢车窗口开始时提醒" },
  { key: "vipOpening", label: "VIP 首轮提醒", hint: "VIP 首轮开放时提醒" },
  { key: "carpoolDeadline", label: "拼车截止提醒", hint: "拼车即将截止时提醒" },
  { key: "invitation", label: "邀请提醒", hint: "收到商家、DM 或玩家邀请时提醒" },
  { key: "sessionStarting", label: "场次开始提醒", hint: "场次开始前提醒" },
  { key: "community", label: "社区回应提醒", hint: "有人评论或共鸣你的动态时提醒" }
];
const questions = [
  { question: "在哪里查看我的订单？", answer: "在「我的」页面向下滑到「我的订单」，可以继续支付、查看锁定或进入已付款的车次群聊。" },
  { question: "怎么释放暂时锁定的座位？", answer: "打开待支付的订单，点「释放锁定并重新选择」。完成后会回到角色选择。" },
  { question: "在哪里处理好友申请？", answer: "打开「消息」中的「好友申请」，点申请人的头像或昵称可查看主页，也可直接接受或拒绝申请。" },
  { question: "为什么同城社区暂时没有动态？", answer: "在社区顶部查看当前城市，尝试切换城市或选择全部城市。" }
];

function setNotification(event: Event, key: string) {
  notifications.value[key] = (event as CustomEvent<{ value: boolean }>).detail.value;
}

function setPublicEnabled(event: Event) {
  publicEnabled.value = (event as CustomEvent<{ value: boolean }>).detail.value;
}

function setDisplayBackground(event: Event) {
  const displayed = (event as CustomEvent<{ value: boolean }>).detail.value;
  try {
    saveProfileBackgroundDisplay(store.currentUserId, displayed);
    displayBackground.value = displayed;
  } catch {
    uni.showToast({ title: "显示设置保存失败", icon: "none" });
  }
}

async function loadSettings() {
  if (draftSession && isCurrentSession(draftSession)) return;
  ready.value = false;
  loadError.value = "";
  if (!store.ensureLogin()) return;
  const session = sessionSnapshot();
  try {
    if (!store.profile) await store.refreshProfile();
    if (!isCurrentSession(session)) return;
    const profile = store.profile;
    if (!profile || profile.id !== store.currentUserId) throw new Error("设置读取失败，请重新加载");
    publicEnabled.value = profile.publicProfileEnabled !== false;
    notifications.value = { ...profile.notificationPreferences };
    displayBackground.value = displaysProfileBackground(store.currentUserId);
    draftSession = session;
    ready.value = true;
  } catch (error) {
    if (isCurrentSession(session)) loadError.value = (error as Error).message || "设置读取失败，请重新加载";
  }
}

async function save() {
  if (!ready.value || saving.value || !store.ensureLogin()) return;
  const session = sessionSnapshot();
  saving.value = true;
  try {
    await store.saveProfile({ publicProfileEnabled: publicEnabled.value, notificationPreferences: { ...notifications.value } });
    if (isCurrentSession(session)) uni.showToast({ title: "设置已保存", icon: "success" });
  } catch (error) {
    if (isCurrentSession(session)) uni.showToast({ title: (error as Error).message || "保存失败", icon: "none" });
  } finally { saving.value = false; }
}

function copyFeedback() {
  const content = feedback.value.trim();
  if (!content) return;
  uni.setClipboardData({
    data: `剧局即刻问题反馈\n${content}`,
    fail: () => uni.showToast({ title: "复制失败，可以直接选择反馈文字", icon: "none" })
  });
}

function goLogin() { uni.navigateTo({ url: "/pages/login/index" }); }
function logout() {
  store.logout();
  uni.switchTab({ url: "/pages/profile/index" });
  uni.showToast({ title: "已退出登录", icon: "none" });
}
onShow(loadSettings);
</script>
<style scoped>
.page-shell { color: var(--text-primary); font-family: inherit; font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
.settings-panel{padding:28rpx;background:var(--midnight-panel)}
.page-title{color:var(--midnight-ink);font-weight: 700; font-size: 40rpx; font-family: inherit}
.page-subtitle{margin-top:10rpx;color:var(--midnight-muted);font-size: 24rpx;line-height:1.5}
.toggle-row{display:flex;justify-content:space-between;align-items:center;gap:16rpx;padding:20rpx 0;border-bottom:1px solid var(--midnight-line)}
.toggle-title,.toggle-row text{display:block}
.toggle-title{color:var(--midnight-ink);font-weight:700;font-size:30rpx}
.toggle-row text{margin-top:6rpx;color:var(--midnight-muted);font-size: 24rpx}
button { margin-top: 26rpx; }
.toggle-row > view:first-child { flex: 1; min-width: 0; }
switch { flex-shrink: 0; }
.account-panel { margin-top: 24rpx; }
.section-title { font-size: 32rpx; font-weight: 700; }
.faq-row { margin-top: 12rpx; }
.faq-question { display: flex; justify-content: space-between; align-items: center; width: 100%; margin: 0; text-align: left; }
.faq-answer { padding: 0 10rpx; }
.feedback-title { margin-top: 30rpx; }
.feedback-input { box-sizing: border-box; width: 100%; height: 180rpx; margin-top: 16rpx; padding: 18rpx; border: 1px solid var(--line); border-radius: 16rpx; background: var(--surface); }
.account-actions { display: flex; flex-wrap: wrap; gap: 16rpx; margin-top: 24rpx; }
.account-actions button { flex: 1; min-width: 220rpx; min-height: 88rpx; margin: 0; font-size: 30rpx; }
.account-logout { color: var(--danger); border-color: var(--danger); background: var(--surface); }
.connection { display: grid; gap: 16rpx; padding-bottom: 24rpx; border-bottom: 1px solid rgba(128,128,128,.2); }
.connection-ip { font-size: 32rpx; font-weight: 700; word-break: break-all; }
</style>
