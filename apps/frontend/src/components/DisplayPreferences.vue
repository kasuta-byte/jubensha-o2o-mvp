<template>
  <view class="appearance">
    <view class="appearance-hint">本机所有账号共用以下设置，点选后自动保存。</view>
    <view class="appearance-preview">
      <view class="preview-caption">效果预览</view>
      <view class="preview-title">周六 19:30 · 城市书房</view>
      <view>组局成功，记得提前十分钟到店。</view>
    </view>

    <view class="appearance-label">颜色主题</view>
    <view class="appearance-options">
      <button
        v-for="theme in themes" :key="theme.id"
        class="appearance-option" :class="{ selected: current.theme === theme.id }"
        :aria-pressed="current.theme === theme.id"
        @click="updateDisplay({ theme: theme.id })"
      >
        <text class="theme-swatch" :style="{ backgroundColor: theme.color }">{{ current.theme === theme.id ? '✓' : '' }}</text>
        <text>{{ theme.title }}</text>
      </button>
    </view>

    <view class="appearance-label">字体</view>
    <view class="appearance-options">
      <button
        v-for="font in fonts" :key="font.id"
        class="appearance-option" :class="{ selected: current.font === font.id }"
        :aria-pressed="current.font === font.id"
        @click="updateDisplay({ font: font.id })"
      >{{ font.title }}</button>
    </view>
    <view v-if="current.font === 'serif'" class="appearance-hint font-hint">部分设备会用系统字体显示缺少的字形。</view>

    <view class="appearance-label">字号</view>
    <view class="appearance-options">
      <button
        v-for="size in sizes" :key="size.id"
        class="appearance-option" :class="{ selected: current.size === size.id }"
        :aria-pressed="current.size === size.id"
        @click="updateDisplay({ size: size.id })"
      >{{ size.title }}</button>
    </view>
    <button class="ghost-btn appearance-reset" :disabled="isDefault" @click="updateDisplay(defaultDisplay)">
      恢复默认显示
    </button>
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { defaultDisplay, displayPreferences as current, fonts, sizes, themes, updateDisplay } from "../lib/display-preferences";

const isDefault = computed(() =>
  current.value.theme === defaultDisplay.theme &&
  current.value.font === defaultDisplay.font &&
  current.value.size === defaultDisplay.size
);
</script>

<style scoped>
.appearance { padding-bottom: 24rpx; border-bottom: 1px solid var(--line); }
.appearance-hint { color: var(--text-secondary); font-size: 24rpx; }
.appearance-preview { margin-top: 18rpx; padding: 22rpx; border-radius: 16rpx; background: var(--surface-soft); font-size: 28rpx; }
.preview-caption { color: var(--text-secondary); font-size: 24rpx; }
.preview-title { margin: 6rpx 0; color: var(--primary); font-size: 32rpx; font-weight: 700; }
.appearance-label { margin: 24rpx 0 12rpx; font-weight: 700; }
.appearance-options { display: flex; flex-wrap: wrap; gap: 12rpx; }
.appearance-option {
  display: flex;
  flex: 1 1 158rpx;
  align-items: center;
  justify-content: center;
  gap: 10rpx;
  min-height: 88rpx;
  padding: 12rpx 8rpx;
  margin: 0;
  border: 1px solid var(--line);
  border-radius: 16rpx;
  font-size: 26rpx;
  line-height: 1.5;
  color: var(--text-primary);
  background: var(--surface);
  white-space: normal;
}
.appearance-option::after { border: 0; }
.appearance-option.selected { border-color: var(--primary); color: var(--primary); background: var(--primary-soft); font-weight: 700; }
.theme-swatch { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 34rpx; height: 34rpx; border-radius: 50%; color: white; font-size: 20rpx; line-height: 1; }
.font-hint { margin-top: 12rpx; }
.appearance-reset { width: 100%; margin: 24rpx 0 0; line-height: 1.5; }
</style>
