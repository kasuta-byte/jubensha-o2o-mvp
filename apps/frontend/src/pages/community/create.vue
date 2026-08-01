<template>
  <scroll-view scroll-y class="page-shell create-page">
    <view class="create-head">
      <view class="eyebrow">SHARE A FEELING</view>
      <view class="page-title">把想说的话，留在今晚</view>
      <view class="page-subtitle">真实身份、认证标签和一张好照片，会让同频的人更容易找到你。</view>
    </view>

    <view class="form-panel panel">
      <view class="form-label">发布到</view>
      <view class="choice-row">
        <view v-for="option in channelOptions" :key="option.value" class="choice" :class="{ 'choice--active': channel === option.value }" @click="channel = option.value">
          <view class="choice__title">{{ option.label }}</view>
          <view class="choice__sub">{{ option.hint }}</view>
        </view>
      </view>

      <view class="form-label form-label--row"><text>标题</text><text class="form-help">{{ title.length }}/60</text></view>
      <input v-model="title" class="text-input" maxlength="60" placeholder="例如：周末找两位情感本玩家" />

      <view class="form-label form-label--row"><text>正文</text><text class="form-help">{{ body.length }}/2000</text></view>
      <textarea v-model="body" class="text-area" maxlength="2000" placeholder="写下你想发起的组局、刚结束的情绪，或一段不剧透的感受" />

      <view class="form-label">城市</view>
      <input v-model="city" class="text-input" maxlength="40" placeholder="例如：广州" />

      <view class="form-label">话题</view>
      <input v-model="topicsInput" class="text-input" maxlength="80" placeholder="用空格分隔，例如：情感本 广州组局" />

      <view class="form-label form-label--row"><text>图片</text><text class="form-help">最多 9 张</text></view>
      <view class="upload-grid">
        <view v-for="(image, index) in images" :key="image" class="upload-grid__item" @click="previewImage(image)">
          <image class="upload-grid__image" :src="image" mode="aspectFill" />
          <view class="upload-grid__remove" @click.stop="removeImage(index)">×</view>
        </view>
        <view v-if="images.length < 9" class="upload-grid__add" @click="chooseImages">＋</view>
      </view>
      <view v-if="uploading" class="upload-status">正在上传图片，请稍候…</view>

      <view class="form-label">关联场次 <text class="form-help">可选</text></view>
      <picker :range="sessionPickerLabels" @change="selectSession">
        <view class="picker-value">{{ selectedSessionLabel }}</view>
      </picker>

      <view class="form-label form-label--row"><text>剧透设置</text><text class="form-help">情感本请尊重未读玩家</text></view>
      <view class="spoiler-choice">
        <view class="spoiler-choice__item" :class="{ 'spoiler-choice__item--active': spoilerLevel === 'no_spoiler' }" @click="spoilerLevel = 'no_spoiler'">无剧透</view>
        <view class="spoiler-choice__item" :class="{ 'spoiler-choice__item--active': spoilerLevel === 'spoiler' }" @click="spoilerLevel = 'spoiler'">含剧透</view>
      </view>

      <view v-if="draftRecoveryNotice" class="draft-recovery-notice">
        本次未完成操作，但已填写的内容仍保存在本机草稿中。
      </view>
      <view class="publish-hint" :class="{ 'publish-hint--ready': canPublish }">{{ publishHint }}</view>
      <button class="primary-btn publish-btn" :disabled="uploading || publishing || !canPublish" @click="publish">{{ publishing ? "正在发布…" : "发布动态" }}</button>
    </view>
  </scroll-view>
</template>

<script setup lang="ts">
import { onShow } from "@dcloudio/uni-app";
import { computed, ref, watch } from "vue";
import { api } from "../../lib/api";
import { useAppStore } from "../../stores/app";
import type { CommunityChannel, CommunitySpoilerLevel, SessionCard } from "../../types";

type CommunityDraft = {
  channel: CommunityChannel;
  title: string;
  body: string;
  city: string;
  topicsInput: string;
  images: string[];
  spoilerLevel: CommunitySpoilerLevel;
  selectedSessionIndex: number;
};

const store = useAppStore();
const COMMUNITY_DRAFT_PREFIX = "jubensha.communityDraft";
const channel = ref<CommunityChannel>("local");
const title = ref("");
const body = ref("");
const city = ref(store.profile?.city || "广州");
const topicsInput = ref("");
const images = ref<string[]>([]);
const uploading = ref(false);
const publishing = ref(false);
const draftRecoveryNotice = ref(false);
const spoilerLevel = ref<CommunitySpoilerLevel>("no_spoiler");
const sessions = ref<SessionCard[]>([]);
const selectedSessionIndex = ref(0);
const channelOptions = [
  { value: "local" as const, label: "同城组局", hint: "找搭子 / 约场" },
  { value: "script" as const, label: "剧本讨论", hint: "复盘 / 共鸣" }
];
const sessionPickerLabels = computed(() => ["不关联场次", ...sessions.value.map((session) => session.title)]);
const selectedSessionLabel = computed(() => sessionPickerLabels.value[selectedSessionIndex.value] || "不关联场次");
const canPublish = computed(() => title.value.trim().length >= 2 && body.value.trim().length >= 10 && !!city.value.trim() && !uploading.value && !publishing.value);
const publishHint = computed(() => {
  if (title.value.trim().length < 2) return "标题至少需要 2 个字符";
  if (body.value.trim().length < 10) return "正文至少需要 10 个字符";
  if (!city.value.trim()) return "请填写城市";
  return "内容已准备好，发布后会同步到社区";
});

function draftKey() {
  return `${COMMUNITY_DRAFT_PREFIX}:${store.currentUserId || "guest"}`;
}

function hasDraftContent() {
  return !!(title.value.trim() || body.value.trim() || topicsInput.value.trim() || images.value.length);
}

function saveDraft() {
  if (publishing.value) return;
  if (!hasDraftContent()) {
    clearDraft();
    return;
  }
  const draft: CommunityDraft = {
    channel: channel.value,
    title: title.value,
    body: body.value,
    city: city.value,
    topicsInput: topicsInput.value,
    images: [...images.value],
    spoilerLevel: spoilerLevel.value,
    selectedSessionIndex: selectedSessionIndex.value
  };
  uni.setStorageSync(draftKey(), draft);
}

function clearDraft() {
  uni.removeStorageSync(draftKey());
  draftRecoveryNotice.value = false;
}

function notifyDraftRecovery() {
  if (hasDraftContent()) draftRecoveryNotice.value = true;
}

function restoreDraft() {
  const draft = uni.getStorageSync(draftKey()) as Partial<CommunityDraft>;
  if (!draft || typeof draft !== "object" || !(draft.title || draft.body || draft.topicsInput || draft.images?.length)) return;
  if (draft.channel === "local" || draft.channel === "script") channel.value = draft.channel;
  if (typeof draft.title === "string") title.value = draft.title;
  if (typeof draft.body === "string") body.value = draft.body;
  if (typeof draft.city === "string") city.value = draft.city;
  if (typeof draft.topicsInput === "string") topicsInput.value = draft.topicsInput;
  if (Array.isArray(draft.images)) images.value = draft.images.filter((image): image is string => typeof image === "string");
  if (draft.spoilerLevel === "no_spoiler" || draft.spoilerLevel === "spoiler") spoilerLevel.value = draft.spoilerLevel;
  if (typeof draft.selectedSessionIndex === "number") selectedSessionIndex.value = Math.max(0, draft.selectedSessionIndex);
}

watch([channel, title, body, city, topicsInput, images, spoilerLevel, selectedSessionIndex], saveDraft, { deep: true });

async function chooseImages() {
  if (!store.ensureLogin() || uploading.value || publishing.value) return;
  const result = await new Promise<UniApp.ChooseImageSuccessCallbackResult>((resolve, reject) => {
    uni.chooseImage({ count: 9 - images.value.length, sourceType: ["album", "camera"], success: resolve, fail: reject });
  });
  uploading.value = true;
  try {
    const paths = Array.isArray(result.tempFilePaths) ? result.tempFilePaths : [result.tempFilePaths];
    const uploaded = await Promise.all(paths.map((path: string) => api.uploadCommunityImage(store.currentUserId, path)));
    images.value.push(...uploaded.map((item) => item.url));
  } catch (error) {
    notifyDraftRecovery();
    uni.showToast({ title: (error as Error).message || "图片上传失败", icon: "none" });
  } finally {
    uploading.value = false;
  }
}

function removeImage(index: number) {
  if (uploading.value || publishing.value) return;
  images.value.splice(index, 1);
}

function previewImage(current: string) {
  uni.previewImage({ current, urls: images.value });
}

function selectSession(event: { detail: { value: string | number } }) {
  selectedSessionIndex.value = Number(event.detail.value);
}

async function publish() {
  if (!store.ensureLogin() || uploading.value || publishing.value) return;
  if (!canPublish.value) {
    uni.showToast({ title: publishHint.value, icon: "none" });
    return;
  }
  publishing.value = true;
  try {
    if (spoilerLevel.value === "spoiler") {
      const confirmation = await new Promise<UniApp.ShowModalRes>((resolve) => {
        uni.showModal({ title: "确认包含剧透", content: "正文和图片会被标记为含剧透，确定要发布吗？", success: resolve });
      });
      if (!confirmation.confirm) return;
    }
    const selectedSession = selectedSessionIndex.value > 0 ? sessions.value[selectedSessionIndex.value - 1] : undefined;
    await api.createCommunityPost({
      authorUserId: store.currentUserId,
      channel: channel.value,
      title: title.value,
      body: body.value,
      images: images.value,
      topics: topicsInput.value.split(/\s+/).filter(Boolean),
      city: city.value,
      spoilerLevel: spoilerLevel.value,
      sessionId: selectedSession?.id
    });
    clearDraft();
    uni.showToast({ title: "发布成功", icon: "success" });
    setTimeout(() => uni.navigateBack(), 450);
  } catch (error) {
    notifyDraftRecovery();
    uni.showToast({ title: (error as Error).message || "发布失败", icon: "none" });
  } finally {
    publishing.value = false;
  }
}

onShow(() => {
  if (!store.ensureLogin()) return;
  restoreDraft();
  api.listSessions("grab", "popularity", store.currentUserId).then((result) => {
    sessions.value = result;
  }).catch(() => undefined);
});
</script>

<style scoped>
.create-page { padding-bottom: 100rpx; }
.create-head { margin-bottom: 26rpx; }
.eyebrow { color: var(--accent); font-size: 20rpx; letter-spacing: 2rpx; font-weight: 700; }
.page-title { margin-top: 10rpx; color: var(--accent-deep); font-size: 42rpx; font-weight: 700; }
.page-subtitle { margin-top: 12rpx; color: var(--text-soft); font-size: 24rpx; line-height: 1.6; }
.form-panel { padding: 26rpx; }
.form-label { margin: 24rpx 0 12rpx; color: var(--accent-deep); font-size: 25rpx; font-weight: 700; }
.form-label:first-child { margin-top: 0; }
.form-label--row { display: flex; justify-content: space-between; align-items: center; }
.form-help { color: var(--text-soft); font-size: 20rpx; font-weight: 400; }
.choice-row { display: flex; gap: 12rpx; }
.choice { flex: 1; padding: 18rpx; border: 1px solid var(--line); border-radius: 18rpx; }
.choice--active { color: #fff8ef; background: var(--accent-deep); border-color: var(--accent-deep); }
.choice__title { font-size: 27rpx; font-weight: 700; }
.choice__sub { margin-top: 6rpx; color: var(--text-soft); font-size: 20rpx; }
.choice--active .choice__sub { color: rgba(255, 248, 239, 0.76); }
.text-input, .text-area, .picker-value { width: 100%; padding: 20rpx; color: var(--text-main); background: rgba(255, 255, 255, 0.7); border: 1px solid var(--line); border-radius: 16rpx; font-size: 25rpx; }
.text-area { height: 250rpx; line-height: 1.6; }
.picker-value { min-height: 74rpx; }
.upload-grid { display: flex; flex-wrap: wrap; gap: 12rpx; }
.upload-grid__item, .upload-grid__add { width: 30.9%; height: 180rpx; border-radius: 16rpx; }
.upload-grid__item { position: relative; overflow: hidden; }
.upload-grid__image { width: 100%; height: 100%; border-radius: 16rpx; }
.upload-grid__add { display: flex; align-items: center; justify-content: center; color: var(--accent); background: rgba(208, 96, 58, 0.08); font-size: 52rpx; }
.upload-grid__remove { position: absolute; top: 8rpx; right: 8rpx; width: 38rpx; height: 38rpx; display: flex; align-items: center; justify-content: center; color: #fff8ef; background: rgba(54, 28, 22, 0.78); border-radius: 50%; font-size: 28rpx; line-height: 1; }
.upload-status { margin-top: 10rpx; color: var(--accent); font-size: 22rpx; }
.spoiler-choice { display: flex; gap: 12rpx; }
.spoiler-choice__item { flex: 1; padding: 18rpx; color: var(--text-soft); text-align: center; background: rgba(255, 255, 255, 0.7); border: 1px solid var(--line); border-radius: 16rpx; font-size: 24rpx; }
.spoiler-choice__item--active { color: var(--accent-deep); background: rgba(208, 96, 58, 0.12); border-color: rgba(208, 96, 58, 0.35); font-weight: 700; }
.publish-hint { margin-top: 28rpx; color: var(--text-soft); font-size: 22rpx; text-align: center; }
.publish-hint--ready { color: #4d8a72; }
.draft-recovery-notice { padding: 16rpx 18rpx; margin-top: 24rpx; color: #276b57; background: rgba(126, 188, 164, 0.14); border-radius: 16rpx; font-size: 22rpx; line-height: 1.5; }
.publish-btn { width: 100%; margin-top: 12rpx; }
</style>
