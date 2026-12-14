<template>
  <view class="page-shell direct-chat-page"><view v-if="chat" class="panel chat-head"><view class="chat-name">{{ chat.user.nickname }}</view><view class="chat-meta">Lv.{{ chat.user.level }} · {{ chat.user.city }}</view></view><scroll-view scroll-y class="message-list"><view v-for="message in chat?.messages || []" :key="message.id" class="message" :class="{ mine: message.senderUserId === store.currentUserId }"><view>{{ message.content }}</view><text>{{ formatTime(message.sentAt) }}</text></view><view v-if="!chat?.messages.length" class="panel empty-state">成为好友后，发第一条消息吧。</view></scroll-view><view class="composer panel"><input v-model="content" class="message-input" maxlength="500" placeholder="输入消息" :disabled="sending" @confirm="send" /><button class="primary-btn" :disabled="sending || !content.trim()" @click="send">{{ sending ? "发送中" : "发送" }}</button></view></view>
</template>
<script setup lang="ts">
import { onLoad, onShow, onHide, onUnload } from "@dcloudio/uni-app";
import { ref } from "vue";
import { api } from "../../lib/api";
import { createRealtimeClient, subscribeRealtime } from "../../lib/realtime";
import { usePageRecovery } from "../../lib/use-page-recovery";
import type { DirectChatView } from "../../types";
import { useAppStore } from "../../stores/app";
const store = useAppStore();
const chat = ref<DirectChatView | null>(null);
const content = ref("");
const sending = ref(false);
let chatId = "", visible = false, generation = 0;
let client: Awaited<ReturnType<typeof createRealtimeClient>> | null = null;
let connecting = false;
function formatTime(value: string) {
  const date = new Date(value);
  return `${date.getMonth()+1}月${date.getDate()}日 ${String(date.getHours()).padStart(2,"0")}:${String(date.getMinutes()).padStart(2,"0")}`;
}
async function readChat() {
  if (!visible || !chatId || !store.currentUserId) return;
  const version = generation;
  const next = await api.getDirectChat(chatId, store.currentUserId);
  if (visible && version === generation) chat.value = next;
}
async function connect() {
  if (!visible || !chatId || !store.currentUserId || client || connecting) return;
  connecting = true;
  const version = generation;
  let next: Awaited<ReturnType<typeof createRealtimeClient>> | null = null;
  try {
    next = await createRealtimeClient(store.currentUserId);
    if (!visible || version !== generation) { next.disconnect(); return; }
    client = next;
    await subscribeRealtime(next, store.currentUserId, `user:${store.currentUserId}`, event => {
      if (event.type === "resync" || (event.type === "direct.message.created" && event.chatId === chatId)) void readChat().catch(() => undefined);
    });
  } catch (error) {
    next?.disconnect();
    if (client === next) client = null;
  } finally { connecting = false; }
}
async function refresh() { await Promise.allSettled([readChat(), connect()]); }
async function send() {
  if (!chat.value || !content.value.trim() || sending.value) return;
  sending.value = true;
  try {
    await api.sendDirectMessage(chatId, { userId: store.currentUserId, content: content.value });
    content.value = "";
    await readChat();
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "发送失败", icon: "none" });
    // Read after an ambiguous response; never replay the send.
    await readChat().catch(() => undefined);
  } finally { sending.value = false; }
}
usePageRecovery(refresh);
onLoad(query => { if (store.ensureLogin() && query?.id) chatId = query.id as string; });
onShow(() => { visible = true; void refresh(); });
function cleanup() { visible = false; generation++; client?.disconnect(); client = null; }
onHide(cleanup);
onUnload(cleanup);
</script>
<style scoped>
.page-shell { color: var(--text-primary); font-family: inherit; font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
.chat-head{padding:20rpx;background:var(--midnight-panel)}
.chat-name{color:var(--midnight-ink);font-weight: 700; font-size: 32rpx; font-family: inherit}
.chat-meta{margin-top:6rpx;color:var(--midnight-muted);font-size: 24rpx}
.direct-chat-page { display: flex; flex-direction: column; gap: 18rpx; height: 100vh; height: 100dvh; }
.message-list{flex:1;min-height:0;padding:18rpx 0}
.message{max-width:72%;margin:0 0 14rpx;padding:14rpx 16rpx;border-radius:16rpx 16rpx 16rpx 4rpx;color:var(--midnight-ink);background:var(--midnight-panel);font-size: 24rpx;line-height:1.5}
.message text{display:block;margin-top:5rpx;color:var(--midnight-muted);font-size: 24rpx}
.message.mine{margin-left:auto;border-radius:16rpx 16rpx 4rpx 16rpx;background:var(--primary-soft)}
.composer{display:flex;gap:12rpx;align-items:center;padding:14rpx;background:var(--midnight-panel)}
.message-input{flex:1;min-width:0;height:70rpx;padding:0 16rpx;border:1px solid var(--midnight-line);border-radius:14rpx;color:var(--midnight-ink);background:var(--midnight-panel-soft);font-size: 24rpx}
.composer button{margin:0}

.chat-name { font-size: 36rpx; overflow-wrap: anywhere; }
.message { width: fit-content; border: 1px solid var(--midnight-line); font-size: 30rpx; white-space: pre-wrap; overflow-wrap: anywhere; }
.message.mine { color: #fff; border-color: var(--primary); background: var(--primary); }
.message.mine text { color: #fff; }
.message-input { height: 88rpx; background: var(--surface); font-size: 30rpx; }
.chat-head, .composer { flex-shrink: 0; }
</style>
