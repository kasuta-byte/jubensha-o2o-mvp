<template>
  <view class="page-shell nearby-page">
    <view class="panel intro-panel">
      <view class="page-title">发现附近</view>
      <view class="muted">{{ point ? `以${point.city ? point.city + ' · ' : ''}本次定位为中心，查看周围 ${radiusKm} 公里` : '定位后查看附近动态与门店' }}</view>
      <button class="primary-btn" :disabled="locating" @click="locate">{{ locating ? '正在定位…' : point ? '重新定位' : '定位查看附近' }}</button>
      <view class="muted small">只在点击时定位。距离为直线估算，不代表导航路程。</view>
      <view v-if="locationError" class="error" role="alert">{{ locationError }}</view>
    </view>
    <view class="filters panel">
      <view class="choice-row"><button class="choice" :class="{active:scope==='posts'}" @click="changeScope('posts')">附近动态</button><button class="choice" :class="{active:scope==='stores'}" @click="changeScope('stores')">附近门店</button></view>
      <view class="choice-row radius-row"><button v-for="radius in [5,10,50]" :key="radius" class="choice" :class="{active:radiusKm===radius}" @click="changeRadius(radius)">{{ radius }} 公里</button></view>
      <view v-if="scope==='posts'" class="choice-row"><button class="choice" :class="{active:sort==='distance'}" @click="changeSort('distance')">距离最近</button><button class="choice" :class="{active:sort==='latest'}" @click="changeSort('latest')">最新发布</button></view>
    </view>
    <view v-if="error" class="panel state-panel error" role="alert">{{ error }}<button class="ghost-btn" :disabled="loading" @click="retry">重新加载</button></view>
    <view v-if="point && loading && !activeFeed.items.length" class="panel state-panel muted">正在查询附近{{ scope==='posts' ? '动态' : '门店' }}…</view>
    <view v-if="point && !loading && !error && !activeFeed.items.length" class="panel state-panel">
      <view>附近 {{ radiusKm }} 公里暂无{{ scope==='posts' ? '附带地点的动态' : '已设置位置的门店' }}。</view>
      <view class="muted">可扩大范围；未附位置的内容仍可在社区普通列表查看。</view>
      <button v-if="radiusKm<50" class="ghost-btn" @click="changeRadius(radiusKm===5?10:50)">扩大范围</button>
    </view>
    <template v-if="scope==='posts'">
      <view v-for="post in postFeed.items" :key="post.id" class="panel result-card" @click="openPost(post.id)">
        <view class="card-heading"><view class="card-title">{{ post.spoilerLevel==='spoiler' ? '含剧透动态' : post.title }}</view><text class="distance">{{ distanceLabel(post.distanceMeters) }}</text></view>
        <view class="muted">{{ post.author.nickname }} · {{ post.city }}</view>
        <view class="excerpt">{{ post.spoilerLevel==='spoiler' ? '内容已隐藏，进入详情后确认查看' : post.body }}</view>
        <view v-if="post.location" class="location-name">⌖ {{ post.location.name }}</view>
      </view>
    </template>
    <template v-else>
      <view v-for="shop in storeFeed.items" :key="shop.id" class="panel result-card" @click="openStore(shop.id)">
        <view class="card-heading"><view class="card-title">{{ shop.name }}</view><text class="distance">{{ distanceLabel(shop.distanceMeters) }}</text></view>
        <view class="muted">{{ shop.city }} · {{ shop.address }}</view>
        <view class="location-name">查看门店与导航 ›</view>
      </view>
    </template>
    <view v-if="point && activeFeed.items.length" class="list-footer muted">{{ loadingMore ? '正在加载…' : activeFeed.hasMore ? '上拉加载更多' : `共 ${activeFeed.total} 条结果` }}</view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { onPullDownRefresh, onReachBottom, onUnload } from '@dcloudio/uni-app';
import { useAppStore } from '../../stores/app';
import { api } from '../../lib/api';
import { locateCurrent } from '../../lib/amap';
import type { CurrentLocation } from '../../lib/amap';
import type { CommunityFeed, NearbyStoresFeed } from '../../types';

const store=useAppStore();
const point=ref<CurrentLocation|null>(null);
const scope=ref<'posts'|'stores'>('posts');
const radiusKm=ref(5);
const sort=ref<'distance'|'latest'>('distance');
const locating=ref(false),loading=ref(false),loadingMore=ref(false);
const error=ref(''),locationError=ref('');
const empty=()=>({items:[],page:1,pageSize:20,total:0,hasMore:false});
const postFeed=ref<CommunityFeed>(empty());
const storeFeed=ref<NearbyStoresFeed>(empty());
const activeFeed=computed(()=>scope.value==='posts'?postFeed.value:storeFeed.value);
let requestVersion=0,disposed=false;

async function load(reset=true) {
  if (!point.value || disposed) return;
  if (!reset && (loading.value || loadingMore.value || !activeFeed.value.hasMore)) return;
  const version=++requestVersion,requestedScope=scope.value,userId=store.currentUserId;
  const page=reset?1:activeFeed.value.page+1;
  if (reset) { loading.value=true; loadingMore.value=false; postFeed.value=empty();storeFeed.value=empty(); }
  else loadingMore.value=true;
  error.value='';
  const query={latitude:point.value.latitude,longitude:point.value.longitude,radiusKm:radiusKm.value,page,pageSize:20};
  try {
    if (requestedScope==='posts') {
      const result=await api.listCommunityPosts({...query,sort:sort.value,userId:userId||undefined});
      if (disposed || version!==requestVersion || userId!==store.currentUserId) return;
      const known=new Set(postFeed.value.items.map(post=>post.id));
      postFeed.value=reset?result:{...result,items:[...postFeed.value.items,...result.items.filter(post=>!known.has(post.id))]};
    } else {
      const result=await api.listNearbyStores(query);
      if (disposed || version!==requestVersion || userId!==store.currentUserId) return;
      const known=new Set(storeFeed.value.items.map(shop=>shop.id));
      storeFeed.value=reset?result:{...result,items:[...storeFeed.value.items,...result.items.filter(shop=>!known.has(shop.id))]};
    }
  } catch (err) { if (!disposed && version===requestVersion) error.value=(err as Error).message||'附近内容加载失败，请重试'; }
  finally { if (version===requestVersion) {loading.value=false;loadingMore.value=false;} }
}
async function locate() {
  if (locating.value || disposed) return;
  locating.value=true;locationError.value='';const userId=store.currentUserId;
  try {
    const located=await locateCurrent();
    if (disposed || userId!==store.currentUserId) return;
    point.value=located;
    await load();
  } catch (err) { if (!disposed) locationError.value=((err as Error).message||'定位失败，请重试')+(point.value?'。当前仍显示上次定位的结果':''); }
  finally { locating.value=false; }
}
async function changeScope(value:'posts'|'stores') { if (scope.value===value) return;scope.value=value;await load(); }
async function changeRadius(value:number) { if (![5,10,50].includes(value)) return;radiusKm.value=value;await load(); }
async function changeSort(value:'distance'|'latest') { sort.value=value;await load(); }
function distanceLabel(meters?:number) { if (meters===undefined || !Number.isFinite(meters)) return '';return meters<1000?`${Math.max(0,Math.round(meters))} 米`:`${(meters/1000).toFixed(1)} 公里`; }
function openPost(id:string) { uni.navigateTo({url:`/pages/community/detail?id=${encodeURIComponent(id)}`}); }
function openStore(id:string) { uni.navigateTo({url:`/pages/detail/index?type=store&id=${encodeURIComponent(id)}`}); }
function retry() { void load(!activeFeed.value.items.length); }
onReachBottom(()=>{void load(false);});
onPullDownRefresh(async()=>{try{await load();}finally{uni.stopPullDownRefresh();}});
onUnload(()=>{disposed=true;requestVersion++;});
</script>

<style scoped>
.intro-panel,.filters,.state-panel,.result-card { padding:26rpx; margin-bottom:22rpx; }
.page-title { font-size:38rpx; font-weight:800; color:var(--text-primary); }
.muted { font-size:25rpx; color:var(--text-secondary); margin-top:14rpx; }
.small { font-size:23rpx; }
.primary-btn { margin-top:24rpx; }
.choice-row { display:flex; gap:12rpx; }
.choice-row+.choice-row { margin-top:16rpx; }
.choice { flex:1; padding:14rpx 8rpx; border:1px solid var(--line); border-radius:14rpx; background:var(--surface); font-size:26rpx; color:var(--text-secondary); }
.choice.active { color:var(--primary); background:var(--primary-soft); border-color:var(--primary); }
.card-heading { display:flex; align-items:flex-start; gap:16rpx; justify-content:space-between; }
.card-title { font-size:31rpx; font-weight:700; color:var(--text-primary); overflow-wrap:anywhere; }
.distance { flex-shrink:0; color:var(--primary); font-size:25rpx; }
.excerpt { margin-top:16rpx; font-size:27rpx; color:var(--text-primary); display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; }
.location-name { margin-top:18rpx; color:var(--primary); font-size:25rpx; }
.error { color:var(--danger); font-size:26rpx; }
.list-footer { text-align:center; padding:16rpx; }
</style>
