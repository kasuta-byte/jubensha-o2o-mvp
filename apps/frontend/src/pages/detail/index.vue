<template>
  <view class="page-shell">
    <view v-if="loadError" class="panel detail-card">
      <view class="detail-copy">{{ loadError }}</view>
      <button v-if="detailId" class="ghost-btn" @click="loadDetail">重新加载</button>
    </view>
    <view v-else-if="loading && !scriptDetail && !storeDetail && !dmDetail" class="empty-state">正在加载详情…</view>
    <view v-if="detailType === 'script' && scriptDetail" class="card-stack">
      <image class="cover-image panel" :src="scriptDetail.cover" mode="aspectFill" />
      <view class="panel detail-card">
        <view class="detail-title">{{ scriptDetail.title }}</view>
        <view class="detail-sub">{{ scriptDetail.type }}<template v-if="scriptDetail.subType"> · {{ scriptDetail.subType }}</template></view>
        <view class="score-line">
          <text class="score-line__value score-line__stars">{{ ratingStars(scriptDetail.rating) }}</text>
          <text class="score-line__number">{{ scriptDetail.rating ? `${scriptDetail.rating}/10` : "暂无评分" }}</text>
          <text class="score-line__label">剧本库评分</text>
        </view>
        <view class="detail-copy">{{ scriptDetail.detail || scriptDetail.intro }}</view>
        <view v-if="scriptDetail.characters.length" class="pill-row">
          <view v-for="character in scriptDetail.characters" :key="character.id" class="pill">{{ character.name }}</view>
        </view>
        <view class="session-rule-summary">
          <view class="session-rule-summary__title">入局规则先说清楚</view>
          <view class="session-rule-summary__copy">VIP 首轮可能优先开放；抢车成功后由 leader 邀请同车玩家。未满车会在截止后转为拼车补位，拼车仍未满则由商家或 DM 取消。</view>
        </view>
      </view>

      <view class="panel detail-card">
        <view class="section-title__main">剧本资料</view>
        <view class="metadata-grid">
          <view v-for="field in scriptFields" :key="field.label" class="metadata-field">
            <view class="detail-sub">{{ field.label }}</view>
            <view>{{ field.value || '暂无资料' }}</view>
          </view>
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
            {{ reviewRating >= star ? "★" : "☆" }}
          </view>
        </view>
        <textarea v-model="reviewExcerpt" class="review-textarea" placeholder="写一句你对这个本的感受，例如：情绪线稳定，适合情感本玩家。" />
        <button class="ghost-btn spoiler-toggle" :disabled="reviewSubmitting" @click="reviewHasSpoilers = !reviewHasSpoilers">{{ reviewHasSpoilers ? '已标记含剧透' : '标记含剧透' }}</button>
        <button class="primary-btn review-btn" :disabled="reviewSubmitting" :loading="reviewSubmitting" @click="submitScriptReview">提交评分</button>
      </view>

      <view class="panel detail-card">
        <view class="section-title__main">剧评</view>
        <view v-if="scriptDetail.reviews.length" class="card-stack">
          <view v-for="review in scriptDetail.reviews" :key="review.id" class="review-inline">
            <view class="review-inline__top">
              <text>{{ review.nickname }}</text>
              <text class="review-inline__rating">{{ ratingStars(review.rating, 5) }}</text>
            </view>
            <button v-if="review.spoilerLevel === 'spoiler' && !revealedReviewIds.includes(review.id)" class="ghost-btn spoiler-toggle" @click="revealedReviewIds.push(review.id)">短评含剧透，点击查看</button>
            <view v-else class="review-inline__copy">{{ review.excerpt }}</view>
          </view>
        </view>
        <view v-else class="empty-state">还没有评分，来当第一个写短评的人。</view>
      </view>

      <view class="panel detail-card">
        <view class="section-title__main">剧本社区</view>
        <view v-for="section in communitySections" :key="section.label" class="community-section">
          <view class="community-section__title">{{ section.label }}</view>
          <view v-if="!section.posts.length" class="detail-sub">{{ section.empty }}</view>
          <button v-for="post in section.posts" :key="post.id" class="community-link" @click="goPost(post.id)">
            <view class="session-inline__title">{{ post.spoilerLevel === 'spoiler' ? '含剧透帖子 · 点击查看提示' : post.title }}</view>
            <view class="detail-sub">{{ post.nickname }} · {{ post.likesCount }} 赞 · {{ post.commentsCount }} 评论</view>
          </button>
        </view>
        <button class="ghost-btn spoiler-toggle" @click="composeDiscussion">讨论这个剧本</button>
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
        <view class="map-actions">
          <button v-if="validatePoint(storeDetail)" class="ghost-btn" :disabled="openingMap" @click="showStoreMap()">查看地图</button>
          <button v-if="validatePoint(storeDetail)" class="ghost-btn" :disabled="openingMap" @click="showStoreMap('route')">在高德规划路线</button>
          <button class="ghost-btn" :disabled="openingMap" @click="showStoreMap('address')">在高德搜索地址</button>
        </view>
        <view v-if="!validatePoint(storeDetail)" class="detail-sub">商家尚未设置地图位置。请核对高德搜索结果后再导航。</view>
        <view class="detail-copy">营业 {{ storeDetail.openHours }} · 人均 ¥{{ storeDetail.averagePrice }} · 电话 {{ storeDetail.phone }}</view>
      </view>
      <view class="panel detail-card">
        <view class="section-title__main">门店本单 · {{ storeDetail.scripts?.length ?? 0 }} 部</view>
        <view v-if="!storeDetail.scripts?.length" class="empty-state">门店暂未添加剧本。</view>
        <button v-for="script in storeDetail.scripts" :key="script.id" class="store-script" @click="goScript(script.id)">
          <image class="store-script__cover" :src="script.cover" mode="aspectFill" />
          <view class="store-script__copy">
            <view class="session-inline__title">{{ script.title }}</view>
            <view class="detail-sub">{{ script.type }}<template v-if="script.rating"> · {{ script.rating }}/10</template></view>
          </view>
          <text class="store-script__arrow">›</text>
        </button>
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
  </view>
</template>

<script setup lang="ts">
import { openStoreMap, openStoreRoute, searchStoreAddress, validatePoint } from "../../lib/amap";
import { onLoad, onShow } from "@dcloudio/uni-app";
import { computed, ref } from "vue";
import { api } from "../../lib/api";
import { formatTime, ratingStars } from "../../lib/format";
import { useAppStore } from "../../stores/app";
import type { DmDetail, ScriptDetail, StoreDetail } from "../../types";

const store = useAppStore();
const detailType = ref<"script" | "store" | "dm">("script");
const detailId = ref("");
const scriptDetail = ref<ScriptDetail | null>(null);
const storeDetail = ref<StoreDetail | null>(null);
const dmDetail = ref<DmDetail | null>(null);
const loading = ref(false);
const loadError = ref("");
const openingMap = ref(false);
async function showStoreMap(action: "map" | "route" | "address" = "map") {
  if (!storeDetail.value || openingMap.value) return;
  openingMap.value = true;
  try {
    if (action === "route") await openStoreRoute(storeDetail.value);
    else if (action === "address" || !validatePoint(storeDetail.value)) await searchStoreAddress(storeDetail.value);
    else await openStoreMap(storeDetail.value);
  }
  catch (error) { uni.showToast({ title: (error as Error).message || '地图打开失败，请重试', icon: 'none' }); }
  finally { openingMap.value = false; }
}
const reviewRating = ref(5);
const reviewExcerpt = ref("");
const reviewHasSpoilers = ref(false);
const revealedReviewIds = ref<string[]>([]);
const reviewSubmitting = ref(false);
const scriptFields = computed(() => {
  const script = scriptDetail.value;
  const metadata = script?.metadata;
  const duration = metadata?.durationMinutes;
  const durationLabel = duration && (duration.min === duration.max ? `${duration.min} 分钟` : `${duration.min}–${duration.max} 分钟`);
  return [
    { label: "作者", value: metadata?.author },
    { label: "发行方", value: script?.publisher === "千岛剧本库收录" ? undefined : script?.publisher },
    { label: "发行方式", value: metadata?.releaseFormat },
    { label: "发行日期", value: /^\d{4}-\d{2}-\d{2}$/.test(script?.releaseDate ?? "") ? script?.releaseDate : undefined },
    { label: "题材风格", value: metadata?.tags?.join("、") || script?.subType },
    { label: "难度", value: metadata?.difficulty?.join("、") },
    { label: "适合人群", value: metadata?.audience?.join("、") },
    { label: "建议时长", value: durationLabel }
  ];
});
const communitySections = computed(() => [
  { label: "热门帖", posts: scriptDetail.value?.hotPosts ?? [], empty: "暂时没有热门帖。" },
  { label: "普通讨论", posts: scriptDetail.value?.discussionPosts ?? [], empty: "暂时没有讨论。" }
]);

async function loadDetail() {
  if (!detailId.value || loading.value) return;
  const type = detailType.value;
  loading.value = true;
  loadError.value = "";
  try {
    const detail = await api.getDetail(type, detailId.value);
    if (type === "script") scriptDetail.value = detail as ScriptDetail;
    if (type === "store") storeDetail.value = detail as StoreDetail;
    if (type === "dm") dmDetail.value = detail as DmDetail;
  } catch (error) {
    loadError.value = (error as Error).message || "详情暂时无法打开";
  } finally {
    loading.value = false;
  }
}

async function submitScriptReview() {
  if (!scriptDetail.value || reviewSubmitting.value) return;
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
      excerpt: reviewExcerpt.value.trim(),
      spoilerLevel: reviewHasSpoilers.value ? "spoiler" : "no_spoiler"
    });
    reviewExcerpt.value = "";
    reviewHasSpoilers.value = false;
    revealedReviewIds.value = [];
    uni.showToast({ title: "评分成功", icon: "success" });
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "评分失败", icon: "none" });
  } finally {
    reviewSubmitting.value = false;
  }
}

function goOrder(sessionId: string) {
  uni.navigateTo({ url: `/pages/order/index?sessionId=${encodeURIComponent(sessionId)}` });
}

function goScript(scriptId: string) {
  uni.navigateTo({ url: `/pages/detail/index?type=script&id=${encodeURIComponent(scriptId)}` });
}

function goPost(postId: string) {
  uni.navigateTo({ url: `/pages/community/detail?id=${encodeURIComponent(postId)}` });
}

function composeDiscussion() {
  if (!scriptDetail.value || !store.ensureLogin()) return;
  uni.navigateTo({ url: `/pages/community/create?scriptId=${encodeURIComponent(scriptDetail.value.id)}` });
}

onLoad((query) => {
  if (!query?.id || (query.type !== "script" && query.type !== "store" && query.type !== "dm")) {
    loadError.value = "没有找到对应的详情";
    return;
  }
  detailType.value = query.type;
  detailId.value = query.id;
  void loadDetail();
});

onShow(() => {
  if (scriptDetail.value && !reviewSubmitting.value) void loadDetail();
});
</script>

<style scoped>
.page-shell { color: var(--text-primary); font-family: inherit; font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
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
.score-line__stars {
  letter-spacing: 2rpx;
  font-size: 34rpx;
}
.score-line__number {
  color: var(--midnight-muted);
  font-size: 24rpx;
}
.score-line__label {
  color: var(--text-soft);
  font-size: 24rpx;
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
  padding: 2rpx 4rpx;
  background: transparent;
  color: var(--text-soft);
  font-size: 44rpx;
  line-height: 1;
  font-weight: 700;
}
.rating-star--active {
  background: transparent;
  color: var(--accent-deep);
}
.review-textarea {
  width: 100%;
  min-height: 150rpx;
  margin-top: 18rpx;
  padding: 20rpx;
  border: 1px solid var(--midnight-line);
  border-radius: 20rpx;
  background: var(--surface);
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
  border-bottom: 1px solid var(--midnight-line);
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
  border-bottom: 1px solid var(--midnight-line);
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
  font-size: 24rpx;
}
.mini-btn {
  min-width: 180rpx;
  min-height: 72rpx;
  font-size: 24rpx;
}
.detail-card,
.cover-image,
.avatar-hero {
  background: var(--midnight-panel);
}
.detail-title,
.section-title__main,
.session-inline__title {
  color: var(--midnight-ink);
  font-family: inherit;
}
.score-line__value,
.review-inline__top {
  color: var(--midnight-rose);
}
.rating-star,
.review-textarea {
  border-color: var(--midnight-line);
  background: var(--midnight-panel-soft);
  color: var(--midnight-ink);
}
.rating-star {
  border: 0;
  background: transparent;
  color: var(--midnight-muted);
}
.rating-star--active {
  border: 0;
  background: transparent;
  color: var(--midnight-rose);
}
.review-inline__rating {
  color: var(--midnight-rose);
  letter-spacing: 1rpx;
}
.session-rule-summary {
  margin-top: 22rpx;
  padding: 18rpx;
  border-left: 6rpx solid var(--midnight-coral);
  border-radius: 0 16rpx 16rpx 0;
  background: var(--midnight-panel-soft);
}
.session-rule-summary__title {
  color: var(--midnight-rose);
  font-size: 25rpx;
  font-weight: 800;
}
.session-rule-summary__copy {
  margin-top: 8rpx;
  color: var(--midnight-muted);
  font-size: 24rpx;
  line-height: 1.55;
}

.detail-copy, .review-inline__copy { color: var(--text-primary); font-size: 30rpx; overflow-wrap: anywhere; }
.review-textarea { box-sizing: border-box; background: var(--surface); font-size: 30rpx; }
.session-inline { align-items: center; }
.session-inline > view { flex: 1; min-width: 0; }
.session-inline__title { font-size: 30rpx; overflow-wrap: anywhere; }
.mini-btn { flex-shrink: 0; min-height: 88rpx; }
.score-line { flex-wrap: wrap; }
.detail-copy { white-space: pre-line; }
.metadata-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12rpx 24rpx; }
.metadata-field { overflow-wrap: anywhere; }
.map-actions { display: flex; flex-wrap: wrap; gap: 12rpx; margin-top: 16rpx; }
.map-actions button { margin: 0; }
.community-section { margin: 18rpx 0; }
.community-section__title { font-weight: 700; }
.community-link, .store-script { width: 100%; margin: 0; padding: 16rpx 0; border-bottom: 1px solid var(--midnight-line); background: transparent; text-align: left; color: var(--text-primary); }
.community-link::after, .store-script::after { border: 0; }
.community-link:last-child, .store-script:last-child { border-bottom: 0; }
.spoiler-toggle { margin: 14rpx 0 0; }
.store-script { display: flex; align-items: center; gap: 18rpx; }
.store-script__cover { flex: 0 0 96rpx; width: 96rpx; height: 108rpx; border-radius: 12rpx; background: var(--midnight-panel-soft); }
.store-script__copy { flex: 1; min-width: 0; }
.store-script__arrow { color: var(--text-soft); font-size: 40rpx; }
</style>
