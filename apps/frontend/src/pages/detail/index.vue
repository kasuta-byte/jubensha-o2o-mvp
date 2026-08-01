<template>
  <scroll-view scroll-y class="page-shell">
    <view v-if="detailType === 'script' && scriptDetail" class="card-stack">
      <image class="cover-image panel" :src="scriptDetail.cover" mode="aspectFill" />
      <view class="panel detail-card">
        <view class="detail-title">{{ scriptDetail.title }}</view>
        <view class="detail-sub">{{ scriptDetail.type }} · {{ scriptDetail.subType }} · {{ scriptDetail.publisher }}</view>
        <view class="score-line">
          <text class="score-line__value">{{ scriptDetail.rating || "暂无评分" }}</text>
          <text class="score-line__label">剧本库评分</text>
        </view>
        <view class="detail-copy">{{ scriptDetail.detail }}</view>
        <view class="pill-row">
          <view v-for="character in scriptDetail.characters" :key="character.id" class="pill">{{ character.name }}</view>
        </view>
      </view>

      <view class="panel detail-card">
        <view class="section-title__main">给这个剧本评分</view>
        <view class="rating-row">
          <view
            v-for="star in [1, 2, 3, 4, 5]"
            :key="star"
            class="rating-star"
            :class="{ 'rating-star--active': reviewRating >= star }"
            @click="reviewRating = star"
          >
            {{ star }}星
          </view>
        </view>
        <textarea v-model="reviewExcerpt" class="review-textarea" placeholder="写一句你对这个本的感受，例如：情绪线稳定，适合情感本玩家。" />
        <button class="primary-btn review-btn" :loading="reviewSubmitting" @click="submitScriptReview">提交评分</button>
      </view>

      <view class="panel detail-card">
        <view class="section-title__main">玩家短评</view>
        <view v-if="scriptDetail.reviews.length" class="card-stack">
          <view v-for="review in scriptDetail.reviews" :key="review.id" class="review-inline">
            <view class="review-inline__top">
              <text>{{ review.nickname }}</text>
              <text>{{ review.rating }}星</text>
            </view>
            <view class="review-inline__copy">{{ review.excerpt }}</view>
          </view>
        </view>
        <view v-else class="empty-state">还没有评分，来当第一个写短评的人。</view>
      </view>

      <view class="panel detail-card">
        <view class="section-title__main">相关场次</view>
        <view class="card-stack">
          <view v-for="session in scriptDetail.nearbySessions" :key="session.id" class="session-inline">
            <view>
              <view class="session-inline__title">{{ session.title }}</view>
              <view class="session-inline__sub">{{ formatTime(session.startsAt) }} · {{ session.location }}</view>
            </view>
            <button class="primary-btn mini-btn" @click="goOrder(session.id)">去下单</button>
          </view>
        </view>
      </view>
    </view>

    <view v-if="detailType === 'store' && storeDetail" class="card-stack">
      <image class="cover-image panel" :src="storeDetail.heroImage" mode="aspectFill" />
      <view class="panel detail-card">
        <view class="detail-title">{{ storeDetail.name }}</view>
        <view class="detail-sub">{{ storeDetail.address }}</view>
        <view class="detail-copy">营业 {{ storeDetail.openHours }} · 人均 ¥{{ storeDetail.averagePrice }} · 电话 {{ storeDetail.phone }}</view>
      </view>
      <view class="panel detail-card">
        <view class="section-title__main">可玩场次</view>
        <view class="card-stack">
          <view v-for="session in storeDetail.sessions" :key="session.id" class="session-inline">
            <view>
              <view class="session-inline__title">{{ session.title }}</view>
              <view class="session-inline__sub">{{ formatTime(session.startsAt) }} · {{ session.scriptType }}</view>
            </view>
            <button class="primary-btn mini-btn" @click="goOrder(session.id)">去下单</button>
          </view>
        </view>
      </view>
    </view>

    <view v-if="detailType === 'dm' && dmDetail" class="card-stack">
      <image class="avatar-hero panel" :src="dmDetail.avatar" mode="aspectFill" />
      <view class="panel detail-card">
        <view class="detail-title">{{ dmDetail.alias }}</view>
        <view class="detail-sub">{{ dmDetail.name }} · 常驻 {{ dmDetail.residentStoreName }}</view>
        <view class="pill-row">
          <view v-for="specialty in dmDetail.specialties" :key="specialty" class="pill">{{ specialty }}</view>
        </view>
      </view>
      <view class="panel detail-card">
        <view class="section-title__main">主持场次</view>
        <view class="card-stack">
          <view v-for="session in dmDetail.sessions" :key="session.id" class="session-inline">
            <view>
              <view class="session-inline__title">{{ session.title }}</view>
              <view class="session-inline__sub">{{ formatTime(session.startsAt) }} · {{ session.location }}</view>
            </view>
            <button class="primary-btn mini-btn" @click="goOrder(session.id)">去下单</button>
          </view>
        </view>
      </view>
    </view>
  </scroll-view>
</template>

<script setup lang="ts">
import { onLoad } from "@dcloudio/uni-app";
import { ref } from "vue";
import { api } from "../../lib/api";
import { formatTime } from "../../lib/format";
import { useAppStore } from "../../stores/app";
import type { DmDetail, ScriptDetail, StoreDetail } from "../../types";

const store = useAppStore();
const detailType = ref<"script" | "store" | "dm">("script");
const detailId = ref("");
const scriptDetail = ref<ScriptDetail | null>(null);
const storeDetail = ref<StoreDetail | null>(null);
const dmDetail = ref<DmDetail | null>(null);
const reviewRating = ref(5);
const reviewExcerpt = ref("");
const reviewSubmitting = ref(false);

async function loadDetail(type: "script" | "store" | "dm", id: string) {
  detailType.value = type;
  detailId.value = id;
  const detail = await api.getDetail(type, id);
  if (type === "script") scriptDetail.value = detail as ScriptDetail;
  if (type === "store") storeDetail.value = detail as StoreDetail;
  if (type === "dm") dmDetail.value = detail as DmDetail;
}

async function submitScriptReview() {
  if (!scriptDetail.value) return;
  if (!store.ensureLogin()) return;
  if (!reviewExcerpt.value.trim()) {
    uni.showToast({ title: "请写一句短评", icon: "none" });
    return;
  }

  reviewSubmitting.value = true;
  try {
    scriptDetail.value = await api.rateScript(scriptDetail.value.id, {
      userId: store.currentUserId,
      rating: reviewRating.value,
      excerpt: reviewExcerpt.value.trim()
    });
    reviewExcerpt.value = "";
    uni.showToast({ title: "评分成功", icon: "success" });
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "评分失败", icon: "none" });
  } finally {
    reviewSubmitting.value = false;
  }
}

function goOrder(sessionId: string) {
  uni.navigateTo({ url: `/pages/order/index?sessionId=${sessionId}` });
}

onLoad((query) => {
  if (!query?.type || !query.id) {
    uni.showToast({ title: "参数缺失", icon: "none" });
    return;
  }
  loadDetail(query.type as "script" | "store" | "dm", query.id as string).catch((error) => {
    uni.showToast({ title: error.message || "加载失败", icon: "none" });
  });
});
</script>

<style scoped>
.cover-image,
.avatar-hero {
  width: 100%;
  height: 360rpx;
  border-radius: 28rpx;
}

.avatar-hero {
  height: 420rpx;
}

.detail-card {
  padding: 24rpx;
}

.detail-title {
  font-size: 38rpx;
  font-weight: 700;
  color: var(--accent-deep);
}

.detail-sub {
  margin-top: 10rpx;
  color: var(--text-soft);
  font-size: 24rpx;
}

.score-line {
  display: flex;
  align-items: baseline;
  gap: 12rpx;
  margin-top: 18rpx;
}

.score-line__value {
  color: var(--accent-deep);
  font-size: 46rpx;
  font-weight: 800;
}

.score-line__label {
  color: var(--text-soft);
  font-size: 23rpx;
}

.detail-copy {
  margin: 16rpx 0 18rpx;
  line-height: 1.7;
  font-size: 25rpx;
}

.rating-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 18rpx;
}

.rating-star {
  padding: 12rpx 18rpx;
  border-radius: 999rpx;
  background: rgba(16, 32, 51, 0.07);
  color: var(--text-soft);
  font-size: 24rpx;
  font-weight: 700;
}

.rating-star--active {
  background: rgba(216, 169, 95, 0.28);
  color: var(--accent-deep);
}

.review-textarea {
  width: 100%;
  min-height: 150rpx;
  margin-top: 18rpx;
  padding: 20rpx;
  border: 1px solid rgba(16, 32, 51, 0.12);
  border-radius: 20rpx;
  background: rgba(255, 255, 255, 0.72);
  color: var(--text-main);
  font-size: 25rpx;
  line-height: 1.5;
}

.review-btn {
  margin-top: 18rpx;
  width: 100%;
}

.review-inline {
  padding: 18rpx 0;
  border-bottom: 1px solid rgba(16, 32, 51, 0.06);
}

.review-inline:last-child {
  border-bottom: none;
}

.review-inline__top {
  display: flex;
  justify-content: space-between;
  color: var(--accent-deep);
  font-size: 25rpx;
  font-weight: 800;
}

.review-inline__copy {
  margin-top: 8rpx;
  color: var(--text-soft);
  font-size: 24rpx;
  line-height: 1.5;
}

.session-inline {
  display: flex;
  justify-content: space-between;
  gap: 18rpx;
  padding: 18rpx 0;
  border-bottom: 1px solid rgba(16, 32, 51, 0.06);
}

.session-inline:last-child {
  border-bottom: none;
}

.session-inline__title {
  font-size: 28rpx;
  font-weight: 700;
}

.session-inline__sub {
  margin-top: 8rpx;
  color: var(--text-soft);
  font-size: 23rpx;
}

.mini-btn {
  min-width: 180rpx;
  min-height: 72rpx;
  font-size: 24rpx;
}
</style>
