<template>
  <view  class="page-shell">
    <view v-if="!ready" class="panel form-panel">
      <view>{{ loadError || "正在加载资料…" }}</view>
      <button v-if="loadError" class="ghost-btn" @click="loadDraft">重新加载</button>
    </view>
    <view v-else class="panel form-panel">
      <view class="avatar-row" @click="chooseAvatar">
        <image v-if="pendingAvatarPath || avatarUrl" class="avatar avatar--image" :src="pendingAvatarPath || avatarUrl" mode="aspectFill" />
        <view v-else class="avatar">{{ nickname.slice(0, 1) || "我" }}</view>
        <view><view class="field-title">头像</view><view class="field-help">{{ pendingAvatarPath ? '新头像预览，保存后生效' : '点击更换头像' }}</view></view>
      </view>
      <view v-if="store.profile?.username" class="field-title">账号</view>
      <view v-if="store.profile?.username" class="account-row">
        <text selectable>{{ store.profile.username }}</text>
        <button class="ghost-btn" @click="copyAccount(store.profile.username)">复制账号</button>
      </view>
      <view v-if="store.profile?.id" class="field-title">账号编号</view>
      <view v-if="store.profile?.id" class="account-row">
        <text selectable>{{ store.profile.id }}</text>
        <button class="ghost-btn" @click="copyAccount(store.profile.id)">复制编号</button>
      </view>
      <view class="field-help">账号和账号编号仅本人可在此查看，可按需分享给好友或门店。</view>
      <view class="field-title">昵称 <text class="field-help">必填</text></view>
      <input v-model="nickname" class="text-input" maxlength="30" placeholder="请输入昵称" :disabled="saving" />
      <view class="field-title">个性签名</view>
      <textarea v-model="signature" class="text-area" maxlength="80" placeholder="介绍一下你喜欢的故事类型" :disabled="saving" />
      <view class="field-title">常用城市 <text class="field-help">必填</text></view>
      <input v-model="city" class="text-input" maxlength="40" placeholder="例如：广州" :disabled="saving || locatingCity" />
      <button class="ghost-btn" :disabled="locatingCity || saving || choosingAvatar" @click="detectCity">{{ locatingCity ? '正在定位…' : '定位当前城市' }}</button>
      <view class="field-help">定位仅在点击时请求，确认并保存资料后才会更新常用城市。</view>
      <view class="field-title">性别 <text class="field-help">选填 · 仅自己可见</text></view>
      <picker mode="selector" :range="genderOptions" range-key="label" :value="genderIndex" :disabled="saving" @change="selectGender">
        <view class="picker-value">{{ genderOptions[genderIndex].label }}</view>
      </picker>
      <view class="field-title">生日 <text class="field-help">选填 · 仅自己可见</text></view>
      <view class="account-row">
        <picker mode="date" start="1900-01-01" :end="today" :value="birthday || '2000-01-01'" :disabled="saving" @change="selectBirthday">
          <view class="picker-value">{{ birthday ? `${birthday} · ${age} 岁` : "选择生日" }}</view>
        </picker>
        <button v-if="birthday" class="ghost-btn" :disabled="saving" @click="birthday = ''">清除</button>
      </view>
      <view class="field-title">背景图 <text class="field-help">选填 · 展示在自己的「我的」页面</text></view>
      <image v-if="backgroundPreview" class="background-preview" :src="backgroundPreview" mode="aspectFill" />
      <view class="account-row image-actions">
        <button class="ghost-btn" :disabled="saving || choosingAvatar || locatingCity" @click="chooseImage('background')">{{ backgroundPreview ? "更换背景图" : "选择背景图" }}</button>
        <button v-if="backgroundPreview" class="ghost-btn" :disabled="saving || choosingAvatar" @click="removeBackground">移除背景图</button>
      </view>
      <view class="save-hint">{{ draftChanged ? "有未保存的修改" : "公开主页开启后会展示头像、昵称、签名和城市。" }}</view>
      <button class="primary-btn" :disabled="!draftChanged || saving || choosingAvatar || locatingCity" @click="save">{{ saving ? "保存中…" : "保存资料" }}</button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { onShow } from "@dcloudio/uni-app";
import { computed, ref } from "vue";
import { api } from "../../lib/api";
import { useAppStore } from "../../stores/app";
import { locateCurrent } from "../../lib/amap";
import { isCurrentSession, sessionSnapshot } from "../../lib/session";
import type { ProfileData } from "../../types";

const store = useAppStore();
const nickname = ref("");
const signature = ref("");
const city = ref("");
const avatarUrl = ref("");
const genderOptions = [
  { value: undefined, label: "暂不填写" },
  { value: "female", label: "女" },
  { value: "male", label: "男" },
  { value: "other", label: "其他" }
] as const;
const gender = ref<ProfileData["gender"]>();
const genderIndex = computed(() => Math.max(0, genderOptions.findIndex(item => item.value === gender.value)));
const birthday = ref("");
const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
const age = computed(() => Number(today.slice(0, 4)) - Number(birthday.value.slice(0, 4))
  - (today.slice(5) < birthday.value.slice(5) ? 1 : 0));
const backgroundImageUrl = ref("");
const pendingBackgroundPath = ref("");
const backgroundPreview = computed(() => pendingBackgroundPath.value || backgroundImageUrl.value);
const saving = ref(false);
const choosingAvatar = ref(false);
const pendingAvatarPath = ref("");
const locatingCity = ref(false);
const ready = ref(false);
const loadError = ref("");
const original = ref<{ nickname: string; signature: string; city: string; gender?: ProfileData["gender"]; birthday: string; backgroundImageUrl: string }>({
  nickname: "", signature: "", city: "", birthday: "", backgroundImageUrl: ""
});
const draftChanged = computed(() => !!pendingAvatarPath.value || nickname.value !== original.value.nickname
  || signature.value !== original.value.signature || city.value !== original.value.city
  || gender.value !== original.value.gender || birthday.value !== original.value.birthday
  || !!pendingBackgroundPath.value || backgroundImageUrl.value !== original.value.backgroundImageUrl);
let draftSession: ReturnType<typeof sessionSnapshot> | undefined;
let stagedAvatarUrl = "";
let stagedBackgroundPath = "";

async function detectCity() {
  if (locatingCity.value || saving.value || choosingAvatar.value) return;
  const session = sessionSnapshot();
  locatingCity.value = true;
  try {
    const point = await locateCurrent();
    if (!isCurrentSession(session)) return;
    if (!point.city) throw new Error('已获得位置，但未识别城市，请手动填写');
    const confirmed = await new Promise<boolean>(resolve => uni.showModal({ title: '使用定位城市', content: `将常用城市填写为 ${point.city}？保存资料后生效。`, success: result => resolve(result.confirm), fail: () => resolve(false) }));
    if (confirmed && isCurrentSession(session)) city.value = point.city;
  } catch (error) { uni.showToast({ title: (error as Error).message || '定位失败，请手动填写城市', icon: 'none' }); }
  finally { locatingCity.value = false; }
}

function syncProfile() {
  const profile = store.profile;
  if (!profile || profile.id !== store.currentUserId) return;
  nickname.value = profile.nickname;
  signature.value = profile.signature || "";
  city.value = profile.city;
  avatarUrl.value = profile.avatarUrl || "";
  gender.value = profile.gender;
  birthday.value = profile.birthday || "";
  backgroundImageUrl.value = profile.backgroundImageUrl || "";
  original.value = { nickname: nickname.value, signature: signature.value, city: city.value, gender: gender.value,
    birthday: birthday.value, backgroundImageUrl: backgroundImageUrl.value };
  pendingAvatarPath.value = "";
  pendingBackgroundPath.value = "";
  stagedAvatarUrl = "";
  stagedBackgroundPath = "";
  draftSession = sessionSnapshot();
  ready.value = true;
}

function chooseAvatar() {
  chooseImage("avatar");
}

function chooseImage(kind: "avatar" | "background") {
  if (!ready.value || choosingAvatar.value || saving.value || locatingCity.value) return;
  if (!store.ensureLogin()) return;
  const session = sessionSnapshot();
  choosingAvatar.value = true;
  uni.chooseImage({ count: 1, sourceType: ["album", "camera"], success: (result) => {
    const path = result.tempFilePaths[0];
    if (!path || !isCurrentSession(session)) return;
    if (kind === "avatar") {
      pendingAvatarPath.value = path;
      stagedAvatarUrl = "";
    } else {
      pendingBackgroundPath.value = path;
      stagedBackgroundPath = "";
    }
  }, complete: () => { choosingAvatar.value = false; } });
}

function removeBackground() {
  pendingBackgroundPath.value = "";
  stagedBackgroundPath = "";
  backgroundImageUrl.value = "";
}

function selectGender(event: Event) {
  const value = (event as CustomEvent<{ value: string | number }>).detail.value;
  gender.value = genderOptions[Number(value)]?.value;
}

function selectBirthday(event: Event) {
  birthday.value = (event as CustomEvent<{ value: string }>).detail.value;
}

function copyAccount(account: string) {
  uni.setClipboardData({ data: account, fail: () => uni.showToast({ title: "复制失败，可以长按上方文字复制", icon: "none" }) });
}

async function save() {
  if (!ready.value || !draftChanged.value || saving.value || choosingAvatar.value || locatingCity.value || !store.ensureLogin()) return;
  if (!nickname.value.trim() || !city.value.trim()) { uni.showToast({ title: "请填写昵称和常用城市", icon: "none" }); return; }
  const session = sessionSnapshot();
  saving.value = true;
  try {
    if (pendingAvatarPath.value && !stagedAvatarUrl) {
      const uploaded = await api.uploadProfileAvatar(store.currentUserId, pendingAvatarPath.value);
      if (!isCurrentSession(session)) return;
      stagedAvatarUrl = uploaded.url;
    }
    if (pendingBackgroundPath.value && !stagedBackgroundPath) {
      const uploaded = await api.uploadProfileBackground(store.currentUserId, pendingBackgroundPath.value);
      if (!isCurrentSession(session)) return;
      stagedBackgroundPath = uploaded.url;
    }
    await store.saveProfile({
      nickname: nickname.value.trim(), signature: signature.value.trim(), city: city.value.trim(),
      ...(pendingAvatarPath.value ? { avatarUrl: stagedAvatarUrl } : {}),
      ...(gender.value !== original.value.gender ? { gender: gender.value || null } : {}),
      ...(birthday.value !== original.value.birthday ? { birthday: birthday.value || null } : {}),
      ...(pendingBackgroundPath.value || backgroundImageUrl.value !== original.value.backgroundImageUrl
        ? { backgroundImageUrl: stagedBackgroundPath || null } : {})
    });
    if (isCurrentSession(session)) {
      syncProfile();
      uni.showToast({ title: "资料已保存", icon: "success" });
    }
  } catch (error) {
    if (isCurrentSession(session)) uni.showToast({ title: (error as Error).message || "保存失败，请重试", icon: "none" });
  }
  finally { saving.value = false; }
}

async function loadDraft() {
  if (draftSession && isCurrentSession(draftSession)) return;
  ready.value = false;
  loadError.value = "";
  if (!store.ensureLogin()) return;
  const session = sessionSnapshot();
  try {
    if (!store.profile) await store.refreshProfile();
    if (!isCurrentSession(session)) return;
    syncProfile();
    if (!ready.value) loadError.value = "资料读取失败，请重新加载";
  } catch (error) {
    if (isCurrentSession(session)) loadError.value = (error as Error).message || "资料读取失败，请重新加载";
  }
}

onShow(loadDraft);
</script>

<style scoped>
.page-shell { color: var(--text-primary); font-family: inherit; font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
.form-panel { padding: 28rpx; background: var(--midnight-panel); }
.avatar-row { display: flex; align-items: center; gap: 18rpx; padding-bottom: 24rpx; border-bottom: 1px solid var(--midnight-line); }
.avatar { display: grid; place-items: center; width: 112rpx; height: 112rpx; border-radius: 34rpx; color: #fff; background: var(--midnight-coral); font-size: 46rpx; font-weight: 800; }
.avatar--image { display: block; object-fit: cover; }
.field-title { margin: 24rpx 0 12rpx; color: var(--midnight-ink); font-size: 26rpx; font-weight: 800; }
.avatar-row .field-title { margin: 0; }
.field-help,.save-hint { color: var(--midnight-muted); font-size: 24rpx; }
.text-input,.text-area { box-sizing: border-box; width: 100%; padding: 20rpx; border: 1px solid var(--midnight-line); border-radius: 16rpx; color: var(--midnight-ink); background: var(--midnight-panel-soft); font-size: 25rpx; }
.text-input { min-height: 74rpx; }
.text-area { height: 180rpx; line-height: 1.6; }
.save-hint { margin: 22rpx 0 12rpx; }
.account-row { display: flex; align-items: center; gap: 16rpx; margin-bottom: 12rpx; }
.account-row text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.account-row button { flex-shrink: 0; margin: 0; }
.account-row picker { flex: 1; min-width: 0; }
.picker-value { padding: 20rpx; border: 1px solid var(--line); border-radius: 16rpx; background: var(--surface); }
.background-preview { display: block; width: 100%; height: 200rpx; border-radius: 16rpx; }
.image-actions { flex-wrap: wrap; margin-top: 12rpx; }

.avatar { flex-shrink: 0; border-radius: 50%; }
.field-title { font-size: 30rpx; }
.text-input, .text-area { background: var(--surface); font-size: 30rpx; }
.text-input { height: 96rpx; padding: 0 20rpx; }
</style>
