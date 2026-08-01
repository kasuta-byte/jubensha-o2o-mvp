<template>
  <scroll-view scroll-y class="page-shell auth-page">
    <view class="panel hero-card">
      <view class="hero-card__eyebrow">剧局即刻账号</view>
      <view class="hero-card__title">登录后才能抢车、拼车和进群</view>
      <view class="hero-card__sub">初版先把玩家、商家、DM 三类角色放在同一个 App 内，后续再拆端。</view>
    </view>

    <view class="panel auth-card">
      <view class="mode-tabs">
        <view
          v-for="item in modes"
          :key="item.value"
          class="mode-tab"
          :class="{ 'mode-tab--active': mode === item.value }"
          @click="mode = item.value"
        >
          {{ item.label }}
        </view>
      </view>

      <view v-if="mode === 'password'" class="form-stack">
        <input v-model="username" class="field" placeholder="用户名，例如 aurora" />
        <input v-model="password" class="field" password placeholder="密码，测试账号为 123456" />
        <button class="primary-btn" :loading="loading" @click="submitPassword">账号密码登录</button>
      </view>

      <view v-else-if="mode === 'sms'" class="form-stack">
        <input v-model="phone" class="field" type="number" placeholder="手机号，例如 13800000001" />
        <input v-model="code" class="field" type="number" placeholder="验证码，测试环境填 123456" />
        <button class="primary-btn" :loading="loading" @click="submitSms">短信验证码登录</button>
      </view>

      <view v-else class="form-stack">
        <input v-model="nickname" class="field" placeholder="昵称" />
        <input v-model="username" class="field" placeholder="用户名" />
        <input v-model="phone" class="field" type="number" placeholder="手机号" />
        <input v-model="password" class="field" password placeholder="密码" />
        <button class="primary-btn" :loading="loading" @click="submitRegister">注册并登录</button>
      </view>
    </view>

    <view class="section">
      <view class="section-title">
        <view class="section-title__main">测试账号</view>
        <view class="section-title__sub">用于验收多用户业务流</view>
      </view>
      <view class="quick-grid">
        <view v-for="account in quickAccounts" :key="account.username" class="panel quick-card" @click="quickLogin(account.username)">
          <view class="quick-card__role">{{ account.role }}</view>
          <view class="quick-card__name">{{ account.name }}</view>
          <view class="quick-card__desc">{{ account.desc }}</view>
        </view>
      </view>
    </view>
  </scroll-view>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useAppStore } from "../../stores/app";

type LoginMode = "password" | "sms" | "register";

const store = useAppStore();
const mode = ref<LoginMode>("password");
const username = ref("aurora");
const password = ref("123456");
const phone = ref("13800000001");
const code = ref("123456");
const nickname = ref("");
const loading = ref(false);

const modes: Array<{ value: LoginMode; label: string }> = [
  { value: "password", label: "密码登录" },
  { value: "sms", label: "短信登录" },
  { value: "register", label: "注册" }
];

const quickAccounts = [
  { username: "aurora", name: "Aurora", role: "VIP 玩家", desc: "可参与 VIP 首轮抢车" },
  { username: "caden", name: "Caden", role: "普通玩家", desc: "验证非 VIP 首轮拦截" },
  { username: "nova", name: "Nova", role: "普通玩家", desc: "用于多人拼车验证" },
  { username: "merchant", name: "谜雾剧社", role: "商家", desc: "发布和管理固定场次" },
  { username: "dmriver", name: "River", role: "DM", desc: "协助管理场次" }
];

async function runLogin(task: () => Promise<void>) {
  if (loading.value) return;
  loading.value = true;
  try {
    await task();
    uni.showToast({ title: "登录成功", icon: "success" });
    uni.switchTab({ url: "/pages/profile/index" });
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "登录失败", icon: "none" });
  } finally {
    loading.value = false;
  }
}

function submitPassword() {
  runLogin(() => store.loginWithPassword(username.value.trim(), password.value));
}

function submitSms() {
  runLogin(() => store.loginWithSms(phone.value.trim(), code.value.trim()));
}

function submitRegister() {
  runLogin(() =>
    store.register({
      username: username.value.trim(),
      password: password.value,
      phone: phone.value.trim(),
      nickname: nickname.value.trim() || username.value.trim()
    })
  );
}

function quickLogin(accountUsername: string) {
  username.value = accountUsername;
  password.value = "123456";
  mode.value = "password";
  submitPassword();
}
</script>

<style scoped>
.auth-page {
  padding-bottom: 72rpx;
}

.hero-card,
.auth-card {
  padding: 30rpx;
  margin-bottom: 24rpx;
}

.hero-card {
  background:
    radial-gradient(circle at top right, rgba(208, 96, 58, 0.18), transparent 34%),
    rgba(255, 248, 239, 0.92);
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
  background: rgba(116, 45, 29, 0.06);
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
  color: #fff8ef;
}

.form-stack {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.field {
  min-height: 86rpx;
  padding: 0 24rpx;
  border: 1px solid rgba(16, 32, 51, 0.12);
  border-radius: 22rpx;
  background: rgba(255, 255, 255, 0.72);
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
  font-size: 22rpx;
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
  font-size: 23rpx;
  line-height: 1.5;
}
</style>
