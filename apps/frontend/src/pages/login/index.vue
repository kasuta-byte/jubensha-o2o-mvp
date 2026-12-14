<template>
  <view  class="page-shell auth-page">
    <view class="panel hero-card">
      <view class="hero-card__eyebrow">剧局即刻账号</view>
      <view class="hero-card__title">登录，开启下一场故事</view>
      <view class="hero-card__sub">使用邀请时收到的账号和密码登录。</view>
    </view>
    <view class="panel auth-card form-stack">
      <input v-model="username" class="field" placeholder="账号" :disabled="loading" />
      <input v-model="password" class="field" password placeholder="密码" :disabled="loading" @confirm="submitPassword" />
      <button class="primary-btn" :loading="loading" :disabled="loading || !username.trim() || !password" @click="submitPassword">账号密码登录</button>
    </view>
  </view>
</template>
<script setup lang="ts">
import { ref } from "vue";
import { useAppStore } from "../../stores/app";
const store = useAppStore();
const username = ref("");
const password = ref("");
const loading = ref(false);
async function submitPassword() {
  if (loading.value || !username.value.trim() || !password.value) return;
  loading.value = true;
  try {
    await store.loginWithPassword(username.value.trim(), password.value);
    password.value = "";
    uni.switchTab({ url: "/pages/profile/index" });
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "登录失败，请检查网络后重试", icon: "none" });
  } finally { loading.value = false; }
}
</script>
<style scoped>
.page-shell { color: var(--text-primary); font-family: inherit; font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
.auth-page {
  padding-bottom: 72rpx;
}
.hero-card,
.auth-card {
  padding: 30rpx;
  margin-bottom: 24rpx;
}
.hero-card {
  background: var(--surface);
}
.hero-card__eyebrow {
  color: var(--accent);
  font-size: 24rpx;
  font-weight: 700;
}
.hero-card__title {
  margin-top: 12rpx;
  color: var(--accent-deep);
  font-size: 44rpx;
  font-weight: 800;
  line-height: 1.18;
}
.hero-card__sub {
  margin-top: 16rpx;
  color: var(--text-soft);
  font-size: 26rpx;
  line-height: 1.6;
}
.mode-tabs {
  display: flex;
  gap: 12rpx;
  padding: 8rpx;
  margin-bottom: 24rpx;
  border-radius: 24rpx;
  background: var(--primary-soft);
}
.mode-tab {
  flex: 1;
  padding: 18rpx 8rpx;
  border-radius: 18rpx;
  color: var(--text-soft);
  text-align: center;
  font-size: 25rpx;
  font-weight: 700;
}
.mode-tab--active {
  background: var(--accent-deep);
  color: #fff;
}
.form-stack {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}
.field {
  min-height: 86rpx;
  padding: 0 24rpx;
  border: 1px solid var(--midnight-line);
  border-radius: 22rpx;
  background: var(--surface);
  color: var(--text-main);
  font-size: 28rpx;
}
.quick-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18rpx;
}
.quick-card {
  padding: 22rpx;
}
.quick-card__role {
  color: var(--accent);
  font-size: 24rpx;
  font-weight: 700;
}
.quick-card__name {
  margin-top: 8rpx;
  color: var(--text-main);
  font-size: 30rpx;
  font-weight: 800;
}
.quick-card__desc {
  margin-top: 8rpx;
  color: var(--text-soft);
  font-size: 24rpx;
  line-height: 1.5;
}
.hero-card,
.auth-card,
.quick-card { background: var(--midnight-panel); }
.hero-card__title,
.quick-card__name { color: var(--midnight-ink); font-family: inherit; }
.mode-tabs,
.field { border-color: var(--midnight-line); background: var(--midnight-panel-soft); }
.mode-tab--active { background: var(--midnight-coral); color: #fff; }

.hero-card__title { font-size: 44rpx; line-height: 1.35; }
.hero-card__sub { font-size: 30rpx; }
.mode-tabs { background: var(--midnight-bg); }
.field { box-sizing: border-box; min-height: 96rpx; background: var(--surface); font-size: 30rpx; }
.quick-card__desc { line-height: 1.6; }
</style>
