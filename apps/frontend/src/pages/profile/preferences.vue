<template>
  <view  class="page-shell">
    <view class="panel preference-panel">
      <view class="page-title">组局偏好</view><view class="page-subtitle">用于首页和搜索推荐，不影响 VIP 资格和抢车结果。</view>
      <view class="field-title">喜欢的剧本类型</view><view class="chips"><view v-for="item in scriptTypes" :key="item" class="chip" :class="{active: selectedTypes.includes(item)}" @click="toggle(selectedTypes, item)">{{ item }}</view></view>
      <view class="field-title">情绪偏好</view><view class="chips"><view v-for="item in emotions" :key="item" class="chip" :class="{active: selectedEmotions.includes(item)}" @click="toggle(selectedEmotions, item)">{{ item }}</view></view>
      <view class="field-title">常用区域</view><input v-model="area" class="text-input" maxlength="40" placeholder="例如：天河" />
      <view class="field-title">可接受距离</view><view class="chips"><view v-for="item in distances" :key="item" class="chip" :class="{active: distance === item}" @click="distance = item">{{ item ? `${item} km 内` : "不限" }}</view></view>
      <view class="toggle-row" @click="acceptLastMinute = !acceptLastMinute"><view><b>接受临时拼车</b><text>允许推荐临近开场的补位场次</text></view><view class="switch" :class="{active: acceptLastMinute}">{{ acceptLastMinute ? "开" : "关" }}</view></view>
      <view class="toggle-row" @click="preferVip = !preferVip"><view><b>优先推荐 VIP 抢车</b><text>有资格时优先显示 VIP 首轮场次</text></view><view class="switch" :class="{active: preferVip}">{{ preferVip ? "开" : "关" }}</view></view>
      <button class="primary-btn" :disabled="saving" @click="save">{{ saving ? "保存中…" : "保存偏好" }}</button>
    </view>
  </view>
</template>
<script setup lang="ts">
import { onShow } from "@dcloudio/uni-app";
import { ref } from "vue";
import { api } from "../../lib/api";
import { useAppStore } from "../../stores/app";
const store = useAppStore();
const scriptTypes = ["情感", "欢乐", "推理", "恐怖", "开放"];
const emotions = ["遗憾", "救赎", "暗恋", "高共鸣", "慢热友好", "新手可"];
const distances = [0, 3, 5, 10];
const selectedTypes = ref<string[]>([]); const selectedEmotions = ref<string[]>([]); const area = ref(""); const distance = ref(0); const acceptLastMinute = ref(true); const preferVip = ref(false); const saving = ref(false);
function toggle(list: string[], value: string) { const index = list.indexOf(value); if (index >= 0) list.splice(index, 1); else list.push(value); }
function sync() { const p = store.profile; if (!p) return; selectedTypes.value = [...(p.preferredScriptTypes || [])]; selectedEmotions.value = [...(p.preferredEmotions || [])]; area.value = p.preferredArea || ""; distance.value = p.maxDistanceKm || 0; acceptLastMinute.value = p.acceptLastMinuteCarpool !== false; preferVip.value = p.preferVipSessions === true; }
async function save() { if (!store.ensureLogin() || saving.value) return; saving.value = true; try { await store.saveProfile({ preferredScriptTypes: selectedTypes.value, preferredEmotions: selectedEmotions.value, preferredArea: area.value, maxDistanceKm: distance.value || undefined, acceptLastMinuteCarpool: acceptLastMinute.value, preferVipSessions: preferVip.value }); uni.showToast({title:"偏好已保存",icon:"success"}); } catch (error) { uni.showToast({title:(error as Error).message || "保存失败",icon:"none"}); } finally { saving.value = false; } }
onShow(async () => { if (!store.ensureLogin()) return; if (!store.profile) { try { await store.refreshProfile(); } catch { uni.showToast({ title: "偏好读取失败，请返回重试", icon: "none" }); return; } } sync(); });
</script>
<style scoped>
.page-shell { color: var(--text-primary); font-family: inherit; font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
.preference-panel{padding:28rpx;background:var(--midnight-panel)}
.page-title{color:var(--midnight-ink);font-weight: 700; font-size: 40rpx; font-family: inherit}
.page-subtitle{margin-top:10rpx;color:var(--midnight-muted);font-size: 24rpx;line-height:1.5}
.field-title{margin:26rpx 0 12rpx;color:var(--midnight-ink);font-size: 26rpx;font-weight:800}
.chips{display:flex;flex-wrap:wrap;gap:12rpx}
.chip{padding:12rpx 18rpx;border:1px solid var(--midnight-line);border-radius:999rpx;color:var(--midnight-muted);font-size: 24rpx}
.chip.active{border-color:var(--midnight-coral);color:var(--midnight-rose);background:var(--primary-soft)}
.text-input{box-sizing:border-box;width:100%;min-height:74rpx;padding:20rpx;border:1px solid var(--midnight-line);border-radius:16rpx;color:var(--midnight-ink);background:var(--midnight-panel-soft);font-size: 25rpx}
.toggle-row{display:flex;justify-content:space-between;align-items:center;gap:16rpx;margin-top:18rpx;padding:18rpx 0;border-top:1px solid var(--midnight-line)}
.toggle-row b,.toggle-row text{display:block}
.toggle-row b{color:var(--midnight-ink);font-size: 25rpx}
.toggle-row text{margin-top:6rpx;color:var(--midnight-muted);font-size: 24rpx}
.switch{padding:8rpx 14rpx;border-radius:999rpx;color:var(--midnight-muted);background:var(--midnight-panel-soft);font-size: 24rpx}
.switch.active{color:#fff;background:var(--midnight-coral)}button{margin-top:24rpx}

.field-title, .toggle-row b { font-size: 30rpx; }
.chip.active { color: #fff; border-color: var(--primary); background: var(--primary); }
.text-input { height: 96rpx; padding: 0 20rpx; background: var(--surface); font-size: 30rpx; }
.toggle-row > view:first-child { flex: 1; min-width: 0; }
.switch { flex-shrink: 0; }
</style>
