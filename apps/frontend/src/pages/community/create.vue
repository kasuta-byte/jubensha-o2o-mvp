<template>
  <view  class="page-shell create-page">
    <view class="create-head">
      <view class="eyebrow">SHARE A FEELING</view>
      <view class="page-title">把想说的话，留在今晚</view>
      <view class="page-subtitle">真实身份、认证标签和一张好照片，会让同频的人更容易找到你。</view>
    </view>

    <view class="form-panel panel">
      <view class="form-label">发布到</view>
      <view v-if="linkedScriptId" class="picker-value">
        <view>剧本讨论</view>
        <view v-if="linkedScriptTitle" class="form-help">关联剧本 {{ linkedScriptTitle }}</view>
        <button v-else-if="linkedScriptError" class="location-button" @click="loadLinkedScript">重试加载关联剧本</button>
        <view v-else class="form-help">正在加载关联剧本…</view>
      </view>
      <view v-else class="choice-row">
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

      <view class="form-label">添加地点 <text class="form-help">可选，随动态公开</text></view>
      <view class="location-actions">
        <button class="location-button" :disabled="locationBusy || publishing" @click="useCurrentLocation">使用当前位置</button>
        <button class="location-button" :disabled="locationBusy || publishing" @click="selectLocation">地图选点</button>
        <button v-if="postLocation" class="location-button" :disabled="locationBusy || publishing" @click="clearLocation">清除地点</button>
      </view>
      <view v-if="locationBusy" class="form-help">正在获取地点，请稍候…</view>
      <view v-if="postLocation" class="location-fields">
        <view class="form-help">请核对上方城市和下方地点。发布时会再次确认公开地点。</view>
        <input v-model="postLocation.name" class="text-input" :disabled="publishing" maxlength="100" placeholder="地点名称（必填）" />
        <input v-model="postLocation.address" class="text-input" :disabled="publishing" maxlength="300" placeholder="详细地址（可选）" />
        <view class="form-help">已选坐标：{{ postLocation.latitude.toFixed(5) }}，{{ postLocation.longitude.toFixed(5) }}</view>
      </view>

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
  </view>
</template>

<script setup lang="ts">
import { onLoad, onShow, onUnload } from "@dcloudio/uni-app";
import { computed, ref, watch } from "vue";
import { api } from "../../lib/api";
import { locateCurrent, pickStoreLocation, validatePoint } from "../../lib/amap";
import { useAppStore } from "../../stores/app";
import type { CommunityChannel, CommunityPost, CommunitySpoilerLevel, SessionCard } from "../../types";

type CommunityDraft = {
  channel: CommunityChannel;
  title: string;
  body: string;
  city: string;
  topicsInput: string;
  images: string[];
  spoilerLevel: CommunitySpoilerLevel;
  selectedSessionIndex: number;
  location?: CommunityPost["location"];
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
const postLocation = ref<CommunityPost["location"] | null>(null);
const locationBusy = ref(false);
let loadedDraftKey = "";
let disposed = false;
const draftRecoveryNotice = ref(false);
const spoilerLevel = ref<CommunitySpoilerLevel>("no_spoiler");
const sessions = ref<SessionCard[]>([]);
const linkedScriptId = ref("");
const linkedScriptTitle = ref("");
const linkedScriptError = ref(false);
const selectedSessionIndex = ref(0);
const channelOptions = [
  { value: "local" as const, label: "同城组局", hint: "找搭子 / 约场" },
  { value: "script" as const, label: "剧本讨论", hint: "复盘 / 共鸣" }
];
const sessionPickerLabels = computed(() => ["不关联场次", ...sessions.value.map((session) => session.title)]);
const selectedSessionLabel = computed(() => sessionPickerLabels.value[selectedSessionIndex.value] || "不关联场次");
const canPublish = computed(() => (!linkedScriptId.value || !!linkedScriptTitle.value) && title.value.trim().length >= 2 && body.value.trim().length >= 10 && !!city.value.trim() && !uploading.value && !publishing.value && !locationBusy.value && (!postLocation.value || (validatePoint(postLocation.value) && !!postLocation.value.name.trim())));
const publishHint = computed(() => {
  if (linkedScriptId.value && !linkedScriptTitle.value) return "请先载入要关联的剧本";
  if (title.value.trim().length < 2) return "标题至少需要 2 个字符";
  if (body.value.trim().length < 10) return "正文至少需要 10 个字符";
  if (!city.value.trim()) return "请填写城市";
  if (locationBusy.value) return "请等待地点获取完成";
  if (postLocation.value && (!validatePoint(postLocation.value) || !postLocation.value.name.trim())) return "请填写地点名称并选择有效坐标，或清除地点";
  return "内容已准备好，发布后会同步到社区";
});

function draftKey() {
  const key = `${COMMUNITY_DRAFT_PREFIX}:${store.currentUserId || "guest"}`;
  return linkedScriptId.value ? `${key}:script:${linkedScriptId.value}` : key;
}

async function loadLinkedScript() {
  linkedScriptError.value = false;
  try {
    const script = await api.getScriptDetail(linkedScriptId.value);
    if (!disposed) {
      linkedScriptTitle.value = script.title;
      sessions.value = script.nearbySessions;
    }
  } catch {
    if (!disposed) linkedScriptError.value = true;
  }
}

function hasDraftContent() {
  return !!(title.value.trim() || body.value.trim() || topicsInput.value.trim() || images.value.length || postLocation.value);
}

function saveDraft() {
  if (disposed || publishing.value || loadedDraftKey !== draftKey()) return;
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
    selectedSessionIndex: selectedSessionIndex.value,
    location: postLocation.value ? { ...postLocation.value } : undefined
  };
  uni.setStorageSync(draftKey(), draft);
}

function clearDraft() {
  if (disposed) return;
  uni.removeStorageSync(draftKey());
  draftRecoveryNotice.value = false;
}

function notifyDraftRecovery() {
  if (disposed) return;
  if (hasDraftContent()) draftRecoveryNotice.value = true;
}

function restoreDraft() {
  const draft = uni.getStorageSync(draftKey()) as Partial<CommunityDraft>;
  if (!draft || typeof draft !== "object") return;
  if (draft.channel === "local" || draft.channel === "script") channel.value = draft.channel;
  if (typeof draft.title === "string") title.value = draft.title;
  if (typeof draft.body === "string") body.value = draft.body;
  if (typeof draft.city === "string") city.value = draft.city;
  if (typeof draft.topicsInput === "string") topicsInput.value = draft.topicsInput;
  if (Array.isArray(draft.images)) images.value = draft.images.filter((image): image is string => typeof image === "string");
  if (draft.spoilerLevel === "no_spoiler" || draft.spoilerLevel === "spoiler") spoilerLevel.value = draft.spoilerLevel;
  if (typeof draft.selectedSessionIndex === "number") selectedSessionIndex.value = Math.max(0, draft.selectedSessionIndex);
  if (validatePoint(draft.location)) {
    const location = draft.location as NonNullable<CommunityPost["location"]>;
    postLocation.value = { latitude: location.latitude, longitude: location.longitude, name: typeof location.name === "string" ? location.name : "", address: typeof location.address === "string" ? location.address : "" };
  }
}

watch([channel, title, body, city, topicsInput, images, spoilerLevel, selectedSessionIndex, postLocation], saveDraft, { deep: true });

async function updateLocation(mode: "current" | "map") {
  if (disposed || !store.ensureLogin() || locationBusy.value || publishing.value) return;
  const owner = store.currentUserId;
  locationBusy.value = true;
  try {
    if (mode === "current") {
      const point = await locateCurrent();
      if (disposed || store.currentUserId !== owner) return;
      if (!validatePoint(point)) throw new Error("定位返回的坐标无效，请重试");
      postLocation.value = { latitude: point.latitude, longitude: point.longitude, name: point.address || "", address: point.address || "" };
      if (point.city) city.value = point.city;
    } else {
      const point = await pickStoreLocation(postLocation.value || undefined);
      if (disposed || store.currentUserId !== owner) return;
      if (!validatePoint(point)) throw new Error("选点返回的坐标无效，请重试");
      postLocation.value = { latitude: point.latitude, longitude: point.longitude, name: "", address: "" };
    }
    saveDraft();
  } catch (error) {
    if (!disposed && store.currentUserId === owner) uni.showToast({ title: (error as Error).message || "获取地点失败，请重试", icon: "none" });
  } finally {
    if (!disposed) locationBusy.value = false;
  }
}

function useCurrentLocation() { return updateLocation("current"); }
function selectLocation() { return updateLocation("map"); }
function clearLocation() {
  if (disposed || locationBusy.value || publishing.value) return;
  postLocation.value = null;
  saveDraft();
}

async function chooseImages() {
  if (disposed || !store.ensureLogin() || uploading.value || publishing.value || locationBusy.value) return;
  const owner = store.currentUserId;
  uploading.value = true;
  try {
    const result = await new Promise<UniApp.ChooseImageSuccessCallbackResult>((resolve, reject) => {
      uni.chooseImage({ count: 9 - images.value.length, sourceType: ["album", "camera"], success: resolve, fail: reject });
    });
    if (disposed || store.currentUserId !== owner) return;
    const paths = Array.isArray(result.tempFilePaths) ? result.tempFilePaths : [result.tempFilePaths];
    const uploaded = await Promise.all(paths.map((path: string) => api.uploadCommunityImage(owner, path)));
    if (disposed || store.currentUserId !== owner) return;
    images.value.push(...uploaded.map((item) => item.url));
  } catch (error) {
    if (disposed || store.currentUserId !== owner) return;
    notifyDraftRecovery();
    uni.showToast({ title: (error as Error).message || "图片上传失败", icon: "none" });
  } finally {
    if (!disposed) uploading.value = false;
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
  if (disposed || !store.ensureLogin() || uploading.value || publishing.value || locationBusy.value) return;
  if (!canPublish.value) {
    uni.showToast({ title: publishHint.value, icon: "none" });
    return;
  }
  const owner = store.currentUserId;
  publishing.value = true;
  try {
    const location = postLocation.value ? { latitude: postLocation.value.latitude, longitude: postLocation.value.longitude, name: postLocation.value.name.trim(), address: postLocation.value.address?.trim() || undefined } : undefined;
    if (location) {
      const confirmation = await new Promise<UniApp.ShowModalRes>((resolve, reject) => {
        uni.showModal({ title: "确认公开地点", content: `城市：${city.value}\n地点：${location.name}\n地址：${location.address || "未填写"}\n该地点及坐标将随动态公开。`, success: resolve, fail: reject });
      });
      if (disposed || !confirmation.confirm || store.currentUserId !== owner) return;
    }
    if (spoilerLevel.value === "spoiler") {
      const confirmation = await new Promise<UniApp.ShowModalRes>((resolve) => {
        uni.showModal({ title: "确认包含剧透", content: "正文和图片会被标记为含剧透，确定要发布吗？", success: resolve });
      });
      if (disposed || !confirmation.confirm || store.currentUserId !== owner) return;
    }
    const selectedSession = selectedSessionIndex.value > 0 ? sessions.value[selectedSessionIndex.value - 1] : undefined;
    await api.createCommunityPost({
      authorUserId: owner,
      channel: channel.value,
      title: title.value,
      body: body.value,
      images: images.value,
      topics: topicsInput.value.split(/\s+/).filter(Boolean),
      city: city.value,
      spoilerLevel: spoilerLevel.value,
      sessionId: selectedSession?.id,
      scriptId: linkedScriptId.value || undefined,
      location
    });
    if (disposed || store.currentUserId !== owner) return;
    clearDraft();
    uni.showToast({ title: "发布成功", icon: "success" });
    setTimeout(() => {
      if (!disposed && store.currentUserId === owner) uni.navigateBack();
    }, 450);
  } catch (error) {
    if (disposed || store.currentUserId !== owner) return;
    notifyDraftRecovery();
    uni.showToast({ title: (error as Error).message || "发布失败", icon: "none" });
  } finally {
    if (!disposed) publishing.value = false;
  }
}

onLoad((query) => {
  if (query?.scriptId) {
    linkedScriptId.value = query.scriptId;
    void loadLinkedScript();
  }
});

onShow(() => {
  if (disposed || !store.ensureLogin()) return;
  if (loadedDraftKey !== draftKey()) {
    // Only restore on first entry or account change. A native picker returns via onShow.
    loadedDraftKey = draftKey();
    channel.value = "local";
    title.value = "";
    body.value = "";
    city.value = store.profile?.city || "广州";
    topicsInput.value = "";
    images.value = [];
    spoilerLevel.value = "no_spoiler";
    selectedSessionIndex.value = 0;
    postLocation.value = null;
    draftRecoveryNotice.value = false;
    restoreDraft();
    if (linkedScriptId.value) channel.value = "script";
  }
  if (linkedScriptId.value) return;
  const owner = store.currentUserId;
  api.listSessions("grab", "popularity", owner).then((result) => {
    if (!disposed && store.currentUserId === owner) sessions.value = result;
  }).catch(() => undefined);
});

onUnload(() => {
  disposed = true;
});
</script>

<style scoped>
.page-shell { color: var(--text-primary); font-family: inherit; font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
.create-page { padding-bottom: 100rpx; }
.create-head { margin-bottom: 26rpx; }
.eyebrow { color: var(--accent); font-size: 24rpx; letter-spacing: 2rpx; font-weight: 700; }
.page-title { margin-top: 10rpx; color: var(--accent-deep); font-size: 42rpx; font-weight: 700; }
.page-subtitle { margin-top: 12rpx; color: var(--text-soft); font-size: 24rpx; line-height: 1.6; }
.form-panel { padding: 26rpx; }
.form-label { margin: 24rpx 0 12rpx; color: var(--accent-deep); font-size: 25rpx; font-weight: 700; }
.form-label:first-child { margin-top: 0; }
.form-label--row { display: flex; justify-content: space-between; align-items: center; }
.form-help { color: var(--text-soft); font-size: 24rpx; font-weight: 400; }
.choice-row { display: flex; gap: 12rpx; }
.choice { flex: 1; padding: 18rpx; border: 1px solid var(--line); border-radius: 18rpx; }
.choice--active { color: #fff; background: var(--accent-deep); border-color: var(--accent-deep); }
.choice__title { font-size: 27rpx; font-weight: 700; }
.choice__sub { margin-top: 6rpx; color: var(--text-soft); font-size: 24rpx; }
.choice--active .choice__sub { color: var(--surface); }
.text-input, .text-area, .picker-value { width: 100%; padding: 20rpx; color: var(--text-main); background: var(--surface); border: 1px solid var(--line); border-radius: 16rpx; font-size: 25rpx; }
.text-input :deep(.uni-input-input) { min-height: 72rpx; height: 72rpx; line-height: 72rpx; box-sizing: border-box; }
.text-area { height: 250rpx; line-height: 1.6; }
.picker-value { min-height: 74rpx; }
.upload-grid { display: flex; flex-wrap: wrap; gap: 12rpx; }
.upload-grid__item, .upload-grid__add { width: 30.9%; height: 180rpx; border-radius: 16rpx; }
.upload-grid__item { position: relative; overflow: hidden; }
.upload-grid__image { width: 100%; height: 100%; border-radius: 16rpx; }
.upload-grid__add { display: flex; align-items: center; justify-content: center; color: var(--accent); background: var(--primary-soft); font-size: 52rpx; }
.upload-grid__remove { position: absolute; top: 8rpx; right: 8rpx; width: 38rpx; height: 38rpx; display: flex; align-items: center; justify-content: center; color: #fff; background: rgba(54, 28, 22, 0.78); border-radius: 50%; font-size: 28rpx; line-height: 1; }
.upload-status { margin-top: 10rpx; color: var(--accent); font-size: 24rpx; }
.spoiler-choice { display: flex; gap: 12rpx; }
.spoiler-choice__item { flex: 1; padding: 18rpx; color: var(--text-soft); text-align: center; background: var(--surface); border: 1px solid var(--line); border-radius: 16rpx; font-size: 24rpx; }
.spoiler-choice__item--active { color: var(--accent-deep); background: var(--primary-soft); border-color: var(--primary); font-weight: 700; }
.publish-hint { margin-top: 28rpx; color: var(--text-soft); font-size: 24rpx; text-align: center; }
.publish-hint--ready { color: var(--success); }
.draft-recovery-notice { padding: 16rpx 18rpx; margin-top: 24rpx; color: var(--success); background: var(--success-soft); border-radius: 16rpx; font-size: 24rpx; line-height: 1.5; }
.publish-btn { width: 100%; margin-top: 12rpx; }
.location-actions { display: flex; flex-wrap: wrap; gap: 12rpx; }
.location-button { margin: 0; padding: 0 18rpx; color: var(--accent-deep); background: var(--primary-soft); border: 1px solid var(--line); border-radius: 16rpx; font-size: 26rpx; }
.location-fields { display: flex; flex-direction: column; gap: 12rpx; margin-top: 14rpx; }
.page-title,
.form-label { color: var(--midnight-ink); font-family: inherit; }
.form-panel { background: var(--midnight-panel); }
.choice,
.text-input,
.text-area,
.picker-value,
.spoiler-choice__item { border-color: var(--midnight-line); background: var(--midnight-panel-soft); color: var(--midnight-ink); }
.choice--active,
.spoiler-choice__item--active { border-color: var(--midnight-coral); background: var(--primary-soft); color: #fff; }
.draft-recovery-notice { background: var(--midnight-panel-soft); color: var(--midnight-rose); }

.choice--active, .spoiler-choice__item--active { border-color: var(--primary); background: var(--primary); color: #fff; }
.choice--active .choice__sub { color: #fff; }
.form-label, .choice__title { font-size: 30rpx; }
.form-label--row { flex-wrap: wrap; gap: 8rpx; }
.text-input, .text-area, .picker-value { box-sizing: border-box; background: var(--surface); font-size: 30rpx; }
.text-input { height: 96rpx; padding: 0 20rpx; }
.text-input :deep(.uni-input-input) { min-height: 94rpx; height: 94rpx; line-height: 94rpx; }
.upload-grid__add { background: var(--primary-soft); color: var(--primary); border: 1px dashed var(--primary); }
.publish-hint--ready { color: var(--success); }
</style>
