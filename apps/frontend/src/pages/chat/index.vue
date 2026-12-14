<template>
  <view class="page-shell chat-page">
    <view v-if="loading && !chat" class="panel chat-state">正在连接群聊...</view>
    <view v-else-if="loadError && !chat" class="panel chat-state">
      <view>{{ loadError }}</view>
      <button class="ghost-btn chat-state__retry" @click="retryLoad">重新加载</button>
    </view>

    <view v-else-if="chat" class="panel chat-header">
      <view class="chat-header__top">
        <view class="chat-header__title">{{ chat.title }}</view>
        <view class="chat-header__session" @click="goSession">查看场次</view>
      </view>
      <view class="pill-row">
        <view class="pill" :class="{ 'pill--active': currentIdentity === 'self', 'pill--disabled': switchingIdentity }" @click="switchIdentity('self')">真实身份</view>
        <view class="pill" :class="{ 'pill--active': currentIdentity === 'role', 'pill--disabled': switchingIdentity }" @click="switchIdentity('role')">角色身份</view>
      </view>
    </view>

    <scroll-view scroll-y class="chat-list panel">
      <view v-if="chat" class="card-stack">
        <view v-for="message in chat.messages" :key="message.id" :class="['message-item', { 'message-item--mine': message.senderUserId === store.currentUserId }]">
          <view class="message-item__name">
            {{ message.senderName }}
            <text v-if="message.senderRoleName"> · {{ message.senderRoleName }}</text>
          </view>
          <view class="message-item__bubble">{{ message.content }}</view>
          <view class="message-item__time">{{ formatTime(message.sentAt) }}</view>
        </view>
      </view>
    </scroll-view>

    <view class="panel composer">
      <textarea v-model="draft" class="composer__input" maxlength="300" :disabled="sending" placeholder="在群里说点什么，系统会记录当前身份" />
      <view class="composer__footer">
        <text>{{ draft.length }}/300</text>
        <button class="primary-btn" :disabled="sending || !draft.trim()" @click="sendMessage">{{ sending ? "发送中..." : "发送消息" }}</button>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { usePageRecovery } from "../../lib/use-page-recovery";
usePageRecovery(async () => { await Promise.allSettled([loadChat(), connectRealtime()]); });
import { onLoad, onUnload } from "@dcloudio/uni-app";
import { computed, ref } from "vue";
import { api } from "../../lib/api";
import { createRealtimeClient, subscribeRealtime } from "../../lib/realtime";
import { useAppStore } from "../../stores/app";
import type { ChatThread } from "../../types";

const store = useAppStore();
const chat = ref<ChatThread | null>(null);
const chatId = ref("");
const draft = ref("");
const loading = ref(false);
const loadError = ref("");
const sending = ref(false);
const switchingIdentity = ref(false);
let realtimeClient: Awaited<ReturnType<typeof createRealtimeClient>> | null = null;

const currentIdentity = computed(() => {
  const identity = chat.value?.memberIdentities.find((entry) => entry.userId === store.currentUserId);
  return identity?.activeMode || "self";
});

async function loadChat() {
  if (!chatId.value) {
    loadError.value = "缺少群聊参数";
    return;
  }

  loading.value = true;
  loadError.value = "";
  try {
    chat.value = await api.getChat(chatId.value, store.currentUserId);
    await store.refreshChats();
  } catch (error) {
    loadError.value = (error as Error).message || "群聊加载失败";
  } finally {
    loading.value = false;
  }
}

async function switchIdentity(mode: "self" | "role") {
  if (switchingIdentity.value || currentIdentity.value === mode) return;
  switchingIdentity.value = true;
  try {
    await api.switchIdentity(chatId.value, { userId: store.currentUserId, mode });
    await loadChat();
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "身份切换失败", icon: "none" });
  } finally {
    switchingIdentity.value = false;
  }
}

async function sendMessage() {
  const content = draft.value.trim();
  if (!content || sending.value) return;

  sending.value = true;
  try {
    await api.sendMessage(chatId.value, { userId: store.currentUserId, content });
    draft.value = "";
    await loadChat();
    await store.refreshChats();
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "消息发送失败", icon: "none" });
  } finally {
    sending.value = false;
  }
}

function retryLoad() {
  loadChat().catch(() => undefined);
}

function goSession() {
  if (!chat.value) return;
  const car = chat.value.carGroupId ? `&carGroupId=${encodeURIComponent(chat.value.carGroupId)}` : "";
  uni.navigateTo({ url: `/pages/order/index?sessionId=${encodeURIComponent(chat.value.sessionId)}${car}` });
}

function formatTime(value: string) {
  const date = new Date(value);
  return `${date.getMonth() + 1}月${date.getDate()}日 ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

let connectingRealtime = false, disposed = false;
async function connectRealtime() {
  if (!store.currentUserId || !chatId.value || realtimeClient || connectingRealtime || disposed) return;
  connectingRealtime = true;
  let next: Awaited<ReturnType<typeof createRealtimeClient>> | null = null;
  try {
    next = await createRealtimeClient(store.currentUserId);
    if (disposed) { next.disconnect(); return; }
    realtimeClient = next;
    await subscribeRealtime(next, store.currentUserId, `chat:${chatId.value}`, () => {
      loadChat().catch(() => undefined);
    });
  } catch (error) {
    next?.disconnect();
    if (realtimeClient === next) realtimeClient = null;
  } finally { connectingRealtime = false; }
}

onLoad((query) => {
  if (!store.ensureLogin()) return;
  if (!query?.chatId) {
    loadError.value = "缺少群聊参数";
    return;
  }
  chatId.value = query.chatId as string;
  connectRealtime().catch(() => undefined);
  loadChat().catch(() => undefined);
  // Mark read only on explicit entry; recovery and resubscription only fetch.
  api.markChatRead(chatId.value, store.currentUserId).then(() => store.refreshChats()).catch(() => undefined);
});

onUnload(() => {
  disposed = true;
  realtimeClient?.disconnect();
  realtimeClient = null;
});
</script>

<style scoped>
.page-shell { color: var(--text-primary); font-family: inherit; font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
.chat-page {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}
.chat-header,
.composer {
  padding: 20rpx;
}
.chat-header__title {
  font-size: 30rpx;
  font-weight: 700;
}
.chat-header__top,
.composer__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}
.chat-header__session {
  color: var(--accent);
  font-size: 24rpx;
  font-weight: 700;
}
.pill--disabled {
  opacity: 0.55;
  pointer-events: none;
}
.chat-list {
  flex: 1;
  min-height: 58vh;
  padding: 20rpx;
}
.message-item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  margin-bottom: 18rpx;
}
.message-item--mine {
  align-items: flex-end;
}
.message-item__name {
  font-size: 24rpx;
  color: var(--text-soft);
}
.message-item__bubble {
  display: inline-flex;
  margin-top: 8rpx;
  padding: 18rpx 20rpx;
  border-radius: 22rpx 22rpx 22rpx 8rpx;
  background: var(--surface);
  font-size: 25rpx;
  line-height: 1.6;
}
.message-item--mine .message-item__bubble {
  border-radius: 22rpx 22rpx 8rpx 22rpx;
  color: #fff;
  background: var(--accent);
}
.message-item__time {
  margin-top: 6rpx;
  color: var(--text-soft);
  font-size: 24rpx;
}
.composer__input {
  width: 100%;
  min-height: 160rpx;
  padding: 18rpx;
  margin-bottom: 12rpx;
  border-radius: 20rpx;
  background: var(--surface);
  border: 1px solid var(--line);
}
.composer__footer {
  color: var(--text-soft);
  font-size: 24rpx;
}
.chat-state {
  padding: 32rpx;
  color: var(--text-soft);
  text-align: center;
}
.chat-state__retry {
  width: 220rpx;
  margin-top: 20rpx;
}
.chat-header,
.composer,
.chat-list { background: var(--midnight-panel); }
.chat-header__title { color: var(--midnight-ink); font-family: inherit; }
.chat-header__session { color: var(--midnight-rose); }
.message-item__bubble,
.composer__input { color: var(--midnight-ink); border-color: var(--midnight-line); background: var(--midnight-panel-soft); }
.message-item--mine .message-item__bubble { background: var(--midnight-coral); color: #fff; }

.chat-header__title { flex: 1; min-width: 0; font-size: 36rpx; overflow-wrap: anywhere; }
.chat-header__session { flex-shrink: 0; }
.chat-list { background: var(--midnight-bg); }
.message-item__bubble { max-width: 88%; border: 1px solid var(--midnight-line); background: var(--surface); font-size: 30rpx; white-space: pre-wrap; overflow-wrap: anywhere; }
.message-item--mine .message-item__bubble { border-color: var(--primary); background: var(--primary); color: #fff; }
.composer__input { box-sizing: border-box; color: var(--text-primary); background: var(--surface); font-size: 30rpx; }
.pill--active { color: #fff; background: var(--primary); border-color: var(--primary); }
.pill--disabled { opacity: 1; }
</style>
