<template>
  <view class="page-shell city-page">
    <view class="panel city-panel">
      <view class="title">选择浏览城市</view>
      <view class="muted">{{ scope === 'session' ? '选择首页和场次列表的浏览城市。' : '只切换社区内容，不修改个人常用城市。' }}</view>
      <button class="primary-btn" :disabled="locating" @click="locateCity">{{ locating ? '正在定位…' : '定位当前城市' }}</button>
      <view v-if="error" class="error" role="alert">{{ error }}</view>
      <view class="city-options">
        <button class="ghost-btn" :disabled="locating" @click="selectProfile">常用城市 · {{ store.profile?.city || '广州' }}</button>
        <button class="ghost-btn" :disabled="locating" @click="selectAll">全部城市</button>
      </view>
    </view>
    <view class="panel city-panel">
      <view class="title">已有动态或门店的城市</view>
      <input v-model="keyword" class="search-input" placeholder="搜索城市" maxlength="40" aria-label="搜索城市" />
      <view v-if="initials.length" class="city-index" aria-label="城市首字母">
        <button class="ghost-btn" :aria-pressed="!initial" @click="initial = ''">全部</button>
        <button v-for="letter in initials" :key="letter" class="ghost-btn" :aria-pressed="initial === letter" @click="initial = letter">{{ letter }}</button>
      </view>
      <view v-if="loading" class="muted">正在读取城市…</view>
      <view v-if="loadError" class="error" role="alert">{{ loadError }}<button class="ghost-btn" @click="loadCities">重试</button></view>
      <view class="city-grid"><button v-for="name in filteredCities" :key="name" class="ghost-btn" :disabled="locating" @click="selectCity(name)">{{ name }}</button></view>
      <view v-if="!loading && !loadError && !filteredCities.length" class="muted">暂无匹配城市，可定位当前城市或查看全部城市。</view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import { onLoad, onShow, onUnload } from '@dcloudio/uni-app';
import { useAppStore } from '../../stores/app';
import { api } from '../../lib/api';
import { locateCurrent } from '../../lib/amap';
import { chineseInitial } from '../../lib/session-discovery';

const store = useAppStore();
const scope = ref<'community' | 'session'>('community');
const keyword = ref('');
const initial = ref('');
const cities = ref<string[]>([]);
const locating = ref(false);
const loading = ref(false);
const error = ref('');
const loadError = ref('');
let disposed = false;
const cityOptions = computed(() => [...new Set([...(store.profile?.city ? [store.profile.city] : []), ...cities.value])].sort((a,b) => a.localeCompare(b,'zh-CN')));
const initials = computed(() => [...new Set(cityOptions.value.map(chineseInitial))].sort());
const filteredCities = computed(() => cityOptions.value.filter(city => city.includes(keyword.value.trim()) && (!initial.value || chineseInitial(city) === initial.value)));
function saveChoice(choice: {kind:'city';city:string} | {kind:'all'|'profile'}) {
  if (disposed) return;
  uni.setStorageSync(`jubensha.${scope.value}BrowseCity:${store.currentUserId || 'guest'}`, choice);
  uni.navigateBack();
}
function selectCity(city: string) { if (!locating.value && city.trim()) saveChoice({kind:'city',city:city.trim()}); }
function selectProfile() { if (!locating.value) saveChoice({kind:'profile'}); }
function selectAll() { if (!locating.value) saveChoice({kind:'all'}); }
async function locateCity() {
  if (locating.value || disposed) return;
  locating.value=true;error.value='';const userId=store.currentUserId;
  try {
    const point=await locateCurrent();
    if (disposed || userId!==store.currentUserId) return;
    if (!point.city?.trim()) throw new Error('未识别出当前城市，请选择已有城市');
    saveChoice({kind:'city',city:point.city.trim()});
  } catch (err) { if (!disposed && userId===store.currentUserId) error.value=(err as Error).message || '定位失败，请重试或选择城市'; }
  finally { locating.value=false; }
}
async function loadCities() {
  if (loading.value) return;
  loading.value=true;loadError.value='';
  try {
    const result = store.isLoggedIn ? await api.listCommunityCities()
      : (await api.browseDiscovery("", "store")).flatMap(item => item.city ? [item.city] : []);
    if (!disposed) cities.value = result;
  }
  catch (err) { if (!disposed) loadError.value=(err as Error).message || '城市读取失败'; }
  finally { loading.value=false; }
}
onLoad((query) => {
  scope.value = query?.scope === 'session' ? 'session' : 'community';
});
onShow(() => { void loadCities(); });
onUnload(() => { disposed=true; });
</script>

<style scoped>
.city-panel { padding:28rpx; margin-bottom:24rpx; }
.title { font-size:32rpx; font-weight:700; margin-bottom:14rpx; color:var(--text-primary); }
.muted { font-size:26rpx; color:var(--text-secondary); margin:16rpx 0; }
.primary-btn { margin-top:24rpx; }
.city-options { display:flex; flex-wrap:wrap; gap:14rpx; margin-top:18rpx; }
.city-options button { flex:1; }
.search-input { margin:22rpx 0; border:1px solid var(--line); border-radius:16rpx; padding:16rpx 20rpx; min-height:80rpx; color:var(--text-primary); box-sizing:border-box; }
.city-grid { display:flex; flex-wrap:wrap; gap:14rpx; }
.city-index { display:flex; flex-wrap:wrap; gap:10rpx; margin-bottom:18rpx; }
.city-index button { margin:0; }
.city-index button[aria-pressed="true"] { color:var(--primary); border-color:var(--primary); }
.city-grid button { min-width:130rpx; margin:0; }
.error { color:var(--danger); font-size:26rpx; margin-top:20rpx; }
</style>
