<template>
  <view  class="page-shell">
    <view v-if="loading" class="panel empty-state">正在加载玩家主页…</view>
    <view v-else-if="loadError" class="panel empty-state">
      <view>{{ loadError }}</view>
      <button class="ghost-btn" @click="load">重新加载</button>
    </view>
    <view v-else-if="profile && profile.publicProfileEnabled === false" class="panel empty-state">该用户暂未公开玩家主页。</view>
    <view v-else-if="profile" class="public-page">
      <view class="panel public-card">
        <view class="public-top">
          <image v-if="profile.avatarUrl" class="avatar avatar--image" :src="profile.avatarUrl" mode="aspectFill"></image>
          <view v-else class="avatar">{{ profile.nickname?.slice(0, 1) }}</view>
          <view class="identity">
            <view class="name">{{ profile.nickname }}</view>
            <view class="meta">Lv.{{ profile.level }} · {{ profile.city }}</view>
            <view class="signature">{{ profile.signature || "这个玩家还没有填写签名" }}</view>
          </view>
        </view>
        <view class="chips">
          <view v-for="item in profile.preferredScriptTypes || []" :key="`type-${item}`" class="chip">喜欢 {{ item }}</view>
          <view v-for="badge in profile.badges || []" :key="badge" class="chip">{{ badge }}</view>
          <view v-for="role in profile.roles || []" :key="role" class="chip">{{ roleLabel(role) }}</view>
        </view>
        <view v-if="profile.id !== store.currentUserId" class="friend-actions">
          <view v-if="profile.friendStatus === 'none'" class="friend-request-box">
            <input v-model="reason" class="reason-input" maxlength="60" placeholder="填写好友申请理由" />
            <button class="primary-btn" :disabled="sending" @click="sendRequest">{{ sending ? "发送中…" : "加好友" }}</button>
          </view>
          <view v-else-if="profile.friendStatus === 'outgoing_pending'" class="friend-status">好友申请已发送，等待对方处理</view>
          <button v-else-if="profile.friendStatus === 'incoming_pending'" class="ghost-btn" @click="openRequests">查看对方的好友申请</button>
          <button v-else-if="profile.friendStatus === 'accepted'" class="primary-btn" @click="openDirectChat">发私信</button>
          <view v-else class="friend-status">暂时无法添加或联系该用户</view>
        </view>
        <view v-if="profile.preferredEmotions?.length" class="block">
          <view class="block-title">情绪偏好</view>
          <view class="chips"><view v-for="item in profile.preferredEmotions" :key="item" class="chip">{{ item }}</view></view>
        </view>
        <view v-if="profile.completedScripts?.length" class="block">
          <view class="block-title">玩过的剧本</view>
          <view v-for="script in profile.completedScripts" :key="script.id" class="list-row"><text>{{ script.title }}</text><text>{{ script.type }}</text></view>
        </view>
        <view v-if="recentPosts.length" class="block">
          <view class="block-title">近期发布</view>
          <button v-for="post in recentPosts" :key="post.id" class="ghost-btn post-link" @click="openPost(post.id)">{{ post.title }}</button>
        </view>
      </view>
    </view>
    <view v-else class="panel empty-state">玩家主页不存在。</view>
  </view>
</template>
<script setup lang="ts">
import { onLoad, onShow } from "@dcloudio/uni-app";
import { computed, ref } from "vue";
import { api } from "../../lib/api";
import { roleLabel } from "../../lib/format";
import { isCurrentSession, sessionSnapshot } from "../../lib/session";
import type { PublicProfileData } from "../../types";
import { useAppStore } from "../../stores/app";

const store = useAppStore();
function openRequests() { uni.setStorageSync("jubensha.messageSection", "friends"); uni.switchTab({ url: "/pages/messages/index" }); }
const profile = ref<PublicProfileData | null>(null);
const loading = ref(true);
const loadError = ref("");
const reason = ref("");
const sending = ref(false);
const recentPosts = computed(() => [...(profile.value?.posts || [])]
  .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
  .slice(0, 3));
let userId = "";
let requestId = 0;

async function sendRequest() {
  if (!profile.value || !store.ensureLogin() || sending.value) return;
  const session = sessionSnapshot();
  const recipientUserId = profile.value.id;
  sending.value = true;
  try {
    const request = await api.createFriendRequest({ requesterUserId: store.currentUserId, recipientUserId, reason: reason.value.trim() || "想和你成为好友，一起约本。", source: "profile" });
    if (!isCurrentSession(session) || profile.value?.id !== recipientUserId) return;
    profile.value.friendStatus = request.status === "accepted" ? "accepted" : "outgoing_pending";
    uni.showToast({ title: "申请已发送", icon: "success" });
  } catch (error) { uni.showToast({ title: (error as Error).message || "申请失败", icon: "none" }); }
  finally { sending.value = false; }
}

async function openDirectChat() {
  if (!profile.value || !store.ensureLogin()) return;
  try { const chat = await api.createDirectChat(store.currentUserId, profile.value.id); uni.navigateTo({ url: `/pages/direct-chat/index?id=${chat.id}` }); }
  catch (error) { uni.showToast({ title: (error as Error).message || "无法打开私信", icon: "none" }); }
}

function openPost(postId: string) {
  uni.navigateTo({ url: `/pages/community/detail?id=${encodeURIComponent(postId)}` });
}

async function load() {
  const id = ++requestId;
  const session = sessionSnapshot();
  const target = userId || store.currentUserId;
  loadError.value = "";
  loading.value = true;
  try {
    if (target) {
      const result = await api.getPublicProfile(target, store.currentUserId || undefined);
      if (id === requestId && isCurrentSession(session)) profile.value = result;
    }
  } catch (error) {
    if (id === requestId && isCurrentSession(session)) loadError.value = (error as Error).message || "玩家主页加载失败";
  } finally {
    if (id === requestId) loading.value = false;
  }
}

onLoad((query) => {
  userId = typeof query?.userId === "string" ? query.userId : "";
});
onShow(load);
</script>
<style scoped>
.page-shell { color: var(--text-primary); font-family: inherit; font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
.public-card{padding:28rpx;background:var(--midnight-panel)}
.public-top{display:flex;gap:18rpx;align-items:center}
.avatar{display:grid;place-items:center;width:116rpx;height:116rpx;border-radius:34rpx;background:var(--midnight-coral);color:#fff;font-size: 48rpx;font-weight:800}
.avatar--image{display:block;object-fit:cover}
.identity{min-width:0}
.name{color:var(--midnight-ink);font-weight: 700; font-size: 38rpx; font-family: inherit}
.meta,.signature{margin-top:8rpx;color:var(--midnight-muted);font-size: 24rpx}
.signature{line-height:1.5}
.chips{display:flex;flex-wrap:wrap;gap:10rpx;margin-top:18rpx}
.chip{padding:8rpx 12rpx;border-radius:999rpx;color:var(--midnight-rose);background:var(--primary-soft);font-size: 24rpx}
.block{margin-top:28rpx;padding-top:20rpx;border-top:1px solid var(--midnight-line)}
.block-title{color:var(--midnight-ink);font-size: 26rpx;font-weight:800}
.list-row{display:flex;justify-content:space-between;padding:16rpx 0;border-bottom:1px solid var(--midnight-line);color:var(--midnight-ink);font-size: 24rpx}
.list-row text{color:var(--midnight-muted)}
.friend-actions{margin-top:24rpx;padding-top:20rpx;border-top:1px solid var(--midnight-line)}
.friend-request-box{display:flex;gap:12rpx;align-items:center}
.reason-input{flex:1;min-width:0;box-sizing:border-box;padding:16rpx;border:1px solid var(--midnight-line);border-radius:14rpx;color:var(--midnight-ink);background:var(--midnight-panel-soft);font-size: 24rpx}
.friend-request-box button,.friend-actions>button{margin:0}
.friend-status{padding:14rpx;border-radius:14rpx;color:var(--midnight-muted);background:var(--midnight-panel-soft);font-size: 24rpx;line-height:1.5}

.avatar { flex-shrink: 0; border-radius: 50%; }
.identity { flex: 1; }
.name, .signature { overflow-wrap: anywhere; }
.block-title { font-size: 32rpx; }
.list-row { gap: 16rpx; font-size: 30rpx; }
.list-row text:first-child { color: var(--text-primary); }
.list-row text:last-child { flex-shrink: 0; font-size: 24rpx; }
.chip { background: var(--primary-soft); }
.reason-input { height: 96rpx; padding: 0 16rpx; background: var(--surface); font-size: 30rpx; }
.post-link { width: 100%; margin-top: 10rpx; text-align: left; white-space: normal; overflow-wrap: anywhere; }
.empty-state .ghost-btn { margin-top: 14rpx; }
</style>
