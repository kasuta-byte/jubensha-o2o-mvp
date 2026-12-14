<template>
  <view  class="page-shell invite-page">
    <view class="panel invite-head"><view class="page-title">邀请好友进场</view><view class="page-subtitle">先选场次，再选 leader 车次和角色。发送后，对方会在消息中心接受邀请。</view><view class="target">好友：{{ target?.nickname || "加载中…" }}</view></view>
    <view v-if="loading" class="panel empty-state">正在读取可邀请车次…</view>
    <view v-else-if="!sessions.length" class="panel empty-state">暂无可邀请的 leader 车次。只有你已成为 leader 且仍在组车阶段的车次可以邀请好友。</view>
    <template v-else>
      <view class="section"><view class="section-title__main">选择场次</view><view class="choice-list"><view v-for="item in sessions" :key="item.id" class="panel choice-card" :class="{active:selectedSessionId===item.id}" @click="selectSession(item.id)"><view class="choice-title">{{ item.title }}</view><view class="choice-sub">{{ formatTime(item.startsAt) }} · {{ item.location }}</view></view></view></view>
      <view v-if="selectedSession" class="section"><view class="section-title__main">选择车次</view><view class="choice-list"><view v-for="car in selectedSession.carGroups" :key="car.id" class="panel choice-card" :class="{active:selectedCarId===car.id}" @click="selectCar(car.id)"><view class="choice-title">车次 {{ car.carNumber }}</view><view class="choice-sub">剩余 {{ car.remainingSeats }} 位 · {{ car.roles.length }} 个可选角色</view></view></view></view>
      <view v-if="selectedCar" class="section"><view class="section-title__main">选择角色</view><view class="choice-list"><view v-for="role in selectedCar.roles" :key="role.id" class="panel choice-card" :class="{active:selectedRoleId===role.id}" @click="selectedRoleId=role.id"><view class="choice-title">{{ role.name }}</view><view class="choice-sub">{{ role.summary }}</view></view></view></view>
      <button class="primary-btn" :disabled="sending || !selectedCarId || !selectedRoleId" @click="sendInvite">{{ sending ? "发送中…" : "发送进场邀请" }}</button>
    </template>
  </view>
</template>
<script setup lang="ts">
import { computed, ref } from "vue"; import { onLoad } from "@dcloudio/uni-app"; import { api } from "../../lib/api"; import type { FriendUser, InvitableSession } from "../../types"; import { useAppStore } from "../../stores/app";
const store=useAppStore(); const sessions=ref<InvitableSession[]>([]); const target=ref<FriendUser|null>(null); const selectedSessionId=ref(""); const selectedCarId=ref(""); const selectedRoleId=ref(""); const loading=ref(true); const sending=ref(false); const selectedSession=computed(()=>sessions.value.find((item)=>item.id===selectedSessionId.value)); const selectedCar=computed(()=>selectedSession.value?.carGroups.find((item)=>item.id===selectedCarId.value));
import { formatTime } from "../../lib/format";
function selectSession(id:string){selectedSessionId.value=id;selectedCarId.value="";selectedRoleId.value="";} function selectCar(id:string){selectedCarId.value=id;selectedRoleId.value="";}
async function sendInvite(){if(!target.value||!selectedCarId.value||!selectedRoleId.value||sending.value)return;sending.value=true;try{await api.inviteFriendToSession(target.value.id,{inviterUserId:store.currentUserId,carGroupId:selectedCarId.value,roleId:selectedRoleId.value});uni.showToast({title:"邀请已发送",icon:"success"});setTimeout(()=>uni.navigateBack(),450);}catch(error){uni.showToast({title:(error as Error).message||"邀请失败",icon:"none"});}finally{sending.value=false;}}
onLoad(async(query)=>{try{if(!store.ensureLogin()||!query?.userId)return;const userId=query.userId as string;const [publicProfile,invitable]=await Promise.all([api.getPublicProfile(userId,store.currentUserId),api.listInvitableSessions(userId,store.currentUserId)]);target.value=publicProfile as FriendUser;sessions.value=invitable;if(sessions.value.length)selectSession(sessions.value[0].id);}catch(error){uni.showToast({title:(error as Error).message||"加载失败",icon:"none"});}finally{loading.value=false;}});
</script>
<style scoped>
.page-shell { color: var(--text-primary); font-family: inherit; font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
.invite-head{padding:26rpx;background:var(--midnight-panel)}
.page-title{color:var(--midnight-ink);font-weight: 700; font-size: 38rpx; font-family: inherit}
.page-subtitle,.target{margin-top:10rpx;color:var(--midnight-muted);font-size: 24rpx;line-height:1.5}
.target{color:var(--midnight-rose);font-weight:700}
.section{margin-top:22rpx}
.section-title__main{margin-bottom:12rpx;color:var(--midnight-ink);font-size: 27rpx;font-weight:800}
.choice-list{display:flex;flex-direction:column;gap:10rpx}
.choice-card{padding:18rpx;background:var(--midnight-panel);border:1px solid var(--midnight-line)}
.choice-card.active{border-color:var(--midnight-coral);background:var(--primary-soft)}
.choice-title{color:var(--midnight-ink);font-size: 25rpx;font-weight:800}
.choice-sub{margin-top:6rpx;color:var(--midnight-muted);font-size: 24rpx}
.invite-page>button{margin-top:28rpx}

.choice-card.active { border-color: var(--primary); background: var(--primary-soft); }
.choice-title { color: var(--text-primary); font-size: 30rpx; }
.choice-sub { color: var(--text-secondary); line-height: 1.6; overflow-wrap: anywhere; }
</style>
