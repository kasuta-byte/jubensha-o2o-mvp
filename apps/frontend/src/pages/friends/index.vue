<template>
  <view  class="page-shell friends-page">
    <view class="panel friends-head">
      <view class="page-title">添加好友</view>
      <view class="friend-search">
        <input v-model="username" class="search-input" maxlength="64" confirm-type="search" placeholder="输入好友的完整账号" @confirm="lookup" />
        <button class="primary-btn" :disabled="lookingUp || !username.trim()" @click="lookup">{{ lookingUp ? "搜索中…" : "搜索" }}</button>
      </view>
      <template v-if="searchedUsername === username.trim()">
        <view v-if="lookupError" class="page-subtitle">{{ lookupError }}</view>
        <view v-else-if="matchedUser" class="lookup-result">
          <view class="friend-main">
            <image v-if="matchedUser.avatarUrl" :src="matchedUser.avatarUrl" mode="aspectFill" />
            <view v-else class="avatar">{{ matchedUser.nickname.slice(0, 1) }}</view>
            <view><view class="friend-name">{{ matchedUser.nickname }}</view><view class="friend-meta">{{ statusLabel[matchedUser.friendStatus] }}</view></view>
          </view>
          <button class="ghost-btn" @click="openProfile(matchedUser.id)">{{ matchedUser.friendStatus === "none" ? "查看并申请" : "查看主页" }}</button>
        </view>
        <view v-else-if="searchedUsername" class="page-subtitle">未找到可添加的玩家，请核对账号。</view>
      </template>
      <button class="ghost-btn requests-button" @click="goRequests">查看好友申请</button>
    </view>
    <view v-if="suggestions.length" class="panel suggestion-panel">
      <view class="suggestion-header">
        <view class="suggestion-title">好友推荐</view>
        <button v-if="suggestions.length > 3" class="ghost-btn" @click="showAllSuggestions = !showAllSuggestions">
          {{ showAllSuggestions ? "收起" : "查看全部" }}
        </button>
      </view>
      <view v-for="suggestion in visibleSuggestions" :key="suggestion.id" class="suggestion-row">
        <view class="friend-main" @click="openProfile(suggestion.id)">
          <image v-if="suggestion.avatarUrl" :src="suggestion.avatarUrl" mode="aspectFill" />
          <view v-else class="avatar">{{ suggestion.nickname.slice(0, 1) }}</view>
          <view>
            <view class="friend-name">{{ suggestion.nickname }}</view>
            <view class="friend-meta">{{ suggestionText(suggestion.reasons) }}</view>
          </view>
        </view>
        <button class="ghost-btn" @click="openProfile(suggestion.id)">查看并申请</button>
      </view>
    </view>
    <view v-if="loading" class="panel empty-state">正在加载好友…</view>
    <view v-else-if="loadError" class="panel empty-state">
      <view>{{ loadError }}</view>
      <button class="ghost-btn" @click="load">重新加载</button>
    </view>
    <view v-else-if="friends.length" class="friend-list">
      <view v-if="suggestions.length" class="suggestion-title">我的好友</view>
      <view v-for="friend in friends" :key="friend.id" class="panel friend-card">
        <view class="friend-main" @click="openProfile(friend.id)"><image v-if="friend.avatarUrl" :src="friend.avatarUrl" mode="aspectFill" /><view v-else class="avatar">{{ friend.nickname.slice(0, 1) }}</view><view><view class="friend-name">{{ friend.nickname }}</view><view class="friend-meta">Lv.{{ friend.level }} · {{ friend.city }}</view><view class="friend-signature">{{ friend.signature || "暂无签名" }}</view></view></view>
        <view class="friend-actions"><button class="primary-btn" @click="openChat(friend.id)">发私信</button><button class="primary-btn invite" @click="inviteFriend(friend)">邀请进场</button><button class="ghost-btn" @click="removeFriend(friend)">删除</button><button class="ghost-btn danger" @click="blockFriend(friend)">拉黑</button></view>
      </view>
    </view>
    <view v-else-if="!suggestions.length" class="panel empty-state">还没有好友。去社区或同场玩家中认识同频的人。</view>
  </view>
</template>
<script setup lang="ts">
import { onShow } from "@dcloudio/uni-app";
import { computed, ref, watch } from "vue";
import { api } from "../../lib/api";
import { isCurrentSession, sessionSnapshot } from "../../lib/session";
import type { FriendSuggestion, SuggestionReason } from "../../lib/friend-suggestions";
import type { FriendLookupUser, FriendUser } from "../../types";
import { useAppStore } from "../../stores/app";
const store=useAppStore(); const friends=ref<FriendUser[]>([]); const loading=ref(false);
const loadError = ref("");
const suggestions = ref<FriendSuggestion[]>([]);
const showAllSuggestions = ref(false);
const visibleSuggestions = computed(() => showAllSuggestions.value ? suggestions.value : suggestions.value.slice(0, 3));
const reasonLabels: Record<SuggestionReason, string> = {
  same_session: "一起玩过",
  mutual_friend: "有共同好友",
  similar_taste: "剧本喜好相近"
};
function suggestionText(reasons: SuggestionReason[]) {
  return reasons.map(reason => reasonLabels[reason]).join(" · ");
}
const username = ref("");
const searchedUsername = ref("");
const matchedUser = ref<FriendLookupUser | null>(null);
const lookingUp = ref(false);
const lookupError = ref("");
const statusLabel = {
  self: "这是你的账号",
  none: "可以发送好友申请",
  outgoing_pending: "等待对方处理",
  incoming_pending: "对方已向你发送申请",
  accepted: "已是好友",
  blocked: "暂时无法联系"
};
let loadId = 0;

watch(() => [store.currentUserId, store.token], () => {
  ++loadId;
  friends.value = [];
  suggestions.value = [];
  showAllSuggestions.value = false;
  loading.value = false;
  loadError.value = "";
  username.value = "";
  searchedUsername.value = "";
  matchedUser.value = null;
  lookingUp.value = false;
  lookupError.value = "";
}, { flush: "sync" });

async function lookup() {
  const query = username.value.trim();
  if (!query || lookingUp.value || !store.ensureLogin()) return;
  const session = sessionSnapshot();
  lookingUp.value = true;
  searchedUsername.value = "";
  matchedUser.value = null;
  lookupError.value = "";
  try {
    const result = await api.lookupFriend(query, store.currentUserId);
    if (isCurrentSession(session)) matchedUser.value = result.user;
  } catch (error) {
    if (isCurrentSession(session)) lookupError.value = (error as Error).message || "账号搜索失败";
  } finally {
    if (isCurrentSession(session)) {
      searchedUsername.value = query;
      lookingUp.value = false;
    }
  }
}

async function loadSuggestions(isCurrent: () => boolean) {
  try {
    const result = await api.listFriendSuggestions(store.currentUserId);
    if (isCurrent()) suggestions.value = result;
  } catch {
    // Recommendations are optional. The next page visit retries without disrupting the friend list.
  }
}

async function load() {
  const id = ++loadId;
  friends.value = [];
  suggestions.value = [];
  loadError.value = "";
  if (!store.ensureLogin()) return;
  const session = sessionSnapshot();
  const isCurrent = () => id === loadId && isCurrentSession(session);
  const suggestionsTask = loadSuggestions(isCurrent);
  loading.value = true;
  try {
    const result = await api.listFriends(store.currentUserId);
    if (isCurrent()) friends.value = result;
  } catch (error) {
    if (isCurrent()) loadError.value = (error as Error).message || "好友加载失败";
  } finally { if (isCurrent()) loading.value = false; }
  await suggestionsTask;
}
function goRequests(){uni.setStorageSync("jubensha.messageSection","friends");uni.switchTab({url:"/pages/messages/index"});} function openProfile(id:string){uni.navigateTo({url:`/pages/profile/public?userId=${encodeURIComponent(id)}`});}
async function openChat(id:string){try{const chat=await api.createDirectChat(store.currentUserId,id);uni.navigateTo({url:`/pages/direct-chat/index?id=${chat.id}`});}catch(error){uni.showToast({title:(error as Error).message||"无法打开私信",icon:"none"});}}
function inviteFriend(friend: FriendUser) { uni.navigateTo({ url: `/pages/friends/invite?userId=${encodeURIComponent(friend.id)}` }); }
function removeFriend(friend:FriendUser){uni.showModal({title:"删除好友",content:`确定删除 ${friend.nickname} 吗？`,success:async(result)=>{if(!result.confirm)return;try{await api.deleteFriend(friend.id,store.currentUserId);await load();}catch(error){uni.showToast({title:(error as Error).message||"删除失败",icon:"none"});}}});}
function blockFriend(friend:FriendUser){uni.showModal({title:"拉黑用户",content:`拉黑后将无法互相申请好友、私信或邀请拼车。确定拉黑 ${friend.nickname} 吗？`,success:async(result)=>{if(!result.confirm)return;try{await api.blockUser(friend.id,store.currentUserId);await load();}catch(error){uni.showToast({title:(error as Error).message||"拉黑失败",icon:"none"});}}});}
onShow(() => {
  if (searchedUsername.value && searchedUsername.value === username.value.trim()) void lookup();
  return load();
});
</script>
<style scoped>
.page-shell { color: var(--text-primary); font-family: inherit; font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
.friends-head{padding:26rpx;background:var(--midnight-panel)}
.page-title{color:var(--midnight-ink);font-weight: 700; font-size: 40rpx; font-family: inherit}
.page-subtitle{margin-top:8rpx;color:var(--midnight-muted);font-size: 24rpx}
.friends-head .requests-button { margin: 20rpx 0 0; }
.friend-search { display: flex; align-items: center; gap: 12rpx; margin-top: 16rpx; }
.friend-search button { flex-shrink: 0; margin: 0; }
.search-input { box-sizing: border-box; flex: 1; min-width: 0; height: 88rpx; padding: 0 20rpx; border: 1px solid var(--line); border-radius: 16rpx; background: var(--surface); font-size: 27rpx; }
.lookup-result { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 14rpx; margin-top: 18rpx; }
.lookup-result button { margin: 0; }
.suggestion-panel { margin-top: 18rpx; padding: 20rpx 26rpx; background: var(--midnight-panel); }
.suggestion-header, .suggestion-row { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; }
.suggestion-title { font-size: 32rpx; font-weight: 700; color: var(--midnight-ink); }
.suggestion-row { padding: 20rpx 0; }
.suggestion-row + .suggestion-row { border-top: 1px solid var(--line); }
.suggestion-row:last-child { padding-bottom: 0; }
.suggestion-row .friend-main { flex: 1; min-width: 0; }
.suggestion-panel button { flex-shrink: 0; margin: 0; font-size: 24rpx; padding: 0 18rpx; }
.friend-list{display:flex;flex-direction:column;gap:14rpx;margin-top:18rpx}
.friend-card{padding:20rpx;background:var(--midnight-panel)}
.friend-main{display:flex;align-items:center;gap:14rpx}
.friend-main image,.avatar{width:84rpx;height:84rpx;border-radius:26rpx}
.avatar{display:grid;place-items:center;color:#fff;background:var(--midnight-coral);font-size: 34rpx;font-weight:800}
.friend-name{color:var(--midnight-ink);font-size: 28rpx;font-weight:800}
.friend-meta,.friend-signature{margin-top:6rpx;color:var(--midnight-muted);font-size: 24rpx}
.friend-actions{display:flex;gap:10rpx;margin-top:16rpx}
.friend-actions button{flex:1;margin:0;font-size: 24rpx}
.danger{color:var(--danger)}

.friend-main > view:last-child { flex: 1; min-width: 0; }
.friend-main image, .avatar { flex-shrink: 0; border-radius: 50%; }
.friend-name { font-size: 32rpx; overflow-wrap: anywhere; }
.friend-signature { overflow-wrap: anywhere; line-height: 1.6; }
.friend-actions { flex-wrap: wrap; }
.friend-actions button { flex: 1 1 calc(50% - 10rpx); min-height: 88rpx; font-size: 26rpx; }
.danger { color: var(--danger); }
.friends-page .empty-state button { margin-top: 16rpx; }
</style>
