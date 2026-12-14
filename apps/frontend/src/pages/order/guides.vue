<template>
  <view class="page-shell guide-page">
    <view v-if="loading" class="panel guide-panel">正在读取本场准备信息…</view>
    <view v-else-if="error" class="panel guide-panel" role="alert">
      <view>{{ error }}</view>
      <button class="ghost-btn" @click="load">重新加载</button>
    </view>
    <template v-else-if="guides">
      <view class="panel guide-panel">
        <view class="guide-tag">打本准备</view>
        <view class="section-title__main">{{ guides.scriptTitle }}</view>
        <view>我的角色 · {{ guides.roleName }}</view>
        <view class="guide-muted">建议先向门店确认服装和道具是否提供，再决定要带什么。{{ guides.durationMinutes ? '本场预计 ' + duration + '，记得预留返程时间。' : '出发前确认集合时间和返程安排。' }}</view>
        <button class="ghost-btn" @click="openScript">查看剧本与角色介绍</button>
      </view>
      <view class="panel guide-panel">
        <view class="section-title__main">同本分享</view>
        <view class="guide-muted">只收录作者标注为无剧透的帖子。打开帖子后，评论可能涉及剧情。</view>
        <view v-if="guides.items.length" class="guide-list">
          <button v-for="item in guides.items" :key="item.id" class="guide-link" @click="openPost(item.id)">
            <view class="guide-tag">{{ item.category }} · {{ item.nickname }}</view>
            <view class="guide-title">{{ item.title }}</view>
          </button>
        </view>
        <view v-else class="guide-muted">还没有符合条件的分享。发帖时添加「穿搭」「伴手礼」「攻略」或「选角测试」话题，并选择无剧透，方便同本玩家找到。</view>
        <button class="primary-btn" @click="writePost">分享我的准备经验</button>
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad, onShow, onHide, onUnload } from "@dcloudio/uni-app";
import { api } from "../../lib/api";
import { isCurrentSession, sessionSnapshot } from "../../lib/session";
import { useAppStore } from "../../stores/app";
import type { OrderGuides } from "../../types";

const store = useAppStore();
let orderId = "";
let version = 0;
const guides = ref<OrderGuides>();
const loading = ref(true);
const error = ref("");
const duration = computed(() => {
  const minutes = guides.value?.durationMinutes || 0;
  return [minutes >= 60 ? Math.floor(minutes / 60) + " 小时" : "", minutes % 60 ? minutes % 60 + " 分钟" : ""].filter(Boolean).join(" ");
});

function reset() {
  version++;
  guides.value = undefined;
  error.value = "";
}
async function load() {
  reset();
  loading.value = true;
  if (!orderId) { error.value = "订单信息不完整，请从我的订单重新打开。"; loading.value = false; return; }
  if (!store.ensureLogin()) return;
  const current = sessionSnapshot();
  const request = version;
  try {
    const data = await api.getOrderGuides(orderId, store.currentUserId);
    if (version === request && isCurrentSession(current)) guides.value = data;
  } catch (cause) {
    if (version === request && isCurrentSession(current)) error.value = (cause as Error).message || "暂时无法读取攻略，请稍后重试";
  } finally {
    if (version === request) loading.value = false;
  }
}
function openPost(id: string) {
  uni.navigateTo({ url: `/pages/community/detail?id=${encodeURIComponent(id)}` });
}
function openScript() {
  if (guides.value) uni.navigateTo({ url: `/pages/detail/index?type=script&id=${encodeURIComponent(guides.value.scriptId)}` });
}
function writePost() {
  if (guides.value) uni.navigateTo({ url: `/pages/community/create?scriptId=${encodeURIComponent(guides.value.scriptId)}` });
}
onLoad(query => { orderId = String(query?.orderId || ""); });
onShow(load);
onHide(reset);
onUnload(reset);
</script>

<style scoped>
.guide-page, .guide-panel, .guide-list { display: flex; flex-direction: column; gap: 20rpx; }
.guide-panel { padding: 28rpx; font-size: 28rpx; line-height: 1.65; overflow-wrap: anywhere; }
.guide-panel button { margin: 0; width: 100%; min-width: 0; }
.guide-muted { font-size: 26rpx; color: var(--text-secondary); }
.guide-tag { font-size: 26rpx; font-weight: 700; color: var(--accent-deep); }
.guide-link { text-align: left; border: none; border-radius: 18rpx; padding: 20rpx; color: var(--text-primary); background: var(--primary-soft); white-space: normal; line-height: 1.55; }
.guide-title { font-weight: 600; font-size: 30rpx; margin-top: 6rpx; }
</style>
