<template>
  <view  class="page-shell">
    <view class="panel hero-card">
      <view class="hero-card__title">添加剧本</view>
      <view class="hero-card__sub">把店里可开的情感本、推理本录入剧本库。新增后玩家能在首页看到，也能进入详情评分。</view>
    </view>

    <view v-if="!store.isLoggedIn" class="panel empty-state">请先登录商家账号。</view>
    <view v-else-if="!isMerchant" class="panel empty-state">当前账号不是商家账号，不能添加剧本。</view>

    <template v-else>
      <view class="section">
        <view class="section-title">
          <view class="section-title__main">基础信息</view>
        </view>
        <view class="panel form-card">
          <input v-model="title" class="field" placeholder="剧本名称，例如《长夜邮局》" />
          <input v-model="type" class="field" placeholder="类型，例如 情感 / 推理 / 欢乐" />
          <input v-model="subType" class="field" placeholder="子类型，例如 沉浸 / 还原 / 机制" />
          <input v-model="publisher" class="field" placeholder="发行方 / 工作室" />
          <input v-model="releaseDate" class="field" placeholder="发行日期：2030-10-01" />
          <input v-model="cover" class="field" placeholder="封面 URL，可不填" />
          <picker :range="merchantStores" range-key="name" :value="storeIndex" @change="selectStore">
            <view class="field store-picker">{{ merchantStores[storeIndex]?.name || '选择录入本单的门店' }}</view>
          </picker>
        </view>
      </view>

      <view class="section">
        <view class="section-title"><view class="section-title__main">剧本资料（选填）</view></view>
        <view class="panel form-card">
          <input v-model="author" class="field" maxlength="100" placeholder="作者" />
          <input v-model="releaseFormat" class="field" maxlength="100" placeholder="发行方式，例如盒装、城限" />
          <input v-model="scriptTags" class="field" placeholder="题材标签，用逗号分隔" />
          <input v-model="difficulty" class="field" placeholder="难度，例如新手、进阶" />
          <input v-model="audience" class="field" placeholder="适合人群，用逗号分隔" />
          <input v-model="durationMin" class="field" type="number" placeholder="建议时长（分钟）" />
          <input v-model="durationMax" class="field" type="number" placeholder="最长时长（分钟，区间选填）" />
        </view>
      </view>

      <view class="section">
        <view class="section-title">
          <view class="section-title__main">内容简介</view>
        </view>
        <view class="panel form-card">
          <textarea v-model="intro" class="textarea" placeholder="一句话介绍，显示在首页剧本库卡片" />
          <textarea v-model="detail" class="textarea textarea--large" placeholder="详情介绍，显示在剧本详情页" />
          <textarea v-model="relationshipMap" class="textarea" placeholder="人物关系说明，可不填" />
        </view>
      </view>

      <view class="section">
        <view class="section-title">
          <view>
            <view class="section-title__main">角色列表</view>
            <view class="section-title__sub">至少 2 个角色，后续发布场次时可按这些角色建座位</view>
          </view>
          <button class="ghost-btn compact-btn" @click="addCharacter">加角色</button>
        </view>

        <view class="card-stack">
          <view v-for="(character, index) in characters" :key="index" class="panel role-card">
            <input v-model="character.name" class="field" :placeholder="`角色 ${index + 1} 名称`" />
            <input v-model="character.summary" class="field" placeholder="角色简介 / 情绪定位" />
            <button v-if="characters.length > 2" class="ghost-btn compact-btn" @click="removeCharacter(index)">删除</button>
          </view>
        </view>
      </view>

      <view v-if="createdScriptId" class="panel form-card"><view class="section-title__main">剧本已保存</view><view class="hero-card__sub">继续设置本剧本的 DM 演绎角色与能力，再安排可预约日期。</view><button class="primary-btn" @click="goDmConfig">配置 DM 演绎角色</button><button class="ghost-btn" @click="goScriptDetail">查看剧本详情</button></view>
      <button v-else class="primary-btn submit-btn" :loading="submitting" @click="submit">保存到剧本库</button>
    </template>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onShow } from "@dcloudio/uni-app";
import { api } from "../../lib/api";
import { resolveMerchantStoreId } from "../../lib/merchant-store";
import { useAppStore } from "../../stores/app";
import type { StoreDetail } from "../../types";

const store = useAppStore();
const submitting = ref(false);
const createdScriptId = ref("");
function goDmConfig() { uni.navigateTo({ url: `/pages/merchant/dm-settings?scriptId=${encodeURIComponent(createdScriptId.value)}` }); }
function goScriptDetail() { uni.navigateTo({ url: `/pages/detail/index?type=script&id=${encodeURIComponent(createdScriptId.value)}` }); }

const title = ref("《长夜邮局》");
const type = ref("情感");
const subType = ref("沉浸");
const publisher = ref("迷雾发行");
const releaseDate = ref("2030-10-01");
const merchantStores = ref<StoreDetail[]>([]);
const storeIndex = ref(0);
const author = ref("");
const releaseFormat = ref("");
const scriptTags = ref("");
const difficulty = ref("");
const audience = ref("");
const durationMin = ref("");
const durationMax = ref("");
const cover = ref("");
const intro = ref("写给旧人的信，会在长夜之后抵达。");
const detail = ref("玩家回到一间只在雨夜营业的邮局，把没有寄出的信交还给过去的人。");
const relationshipMap = ref("旧友重逢，每个人都保存着一封没有寄出的信。");
const characters = ref([
  { name: "星", summary: "保存第一封信的人" },
  { name: "河", summary: "一直没有署名的人" },
  { name: "灯", summary: "替别人守夜的人" }
]);

const isMerchant = computed(() => !!store.profile?.roles?.includes("merchant"));

function selectStore(event: { detail: { value: number | string } }) {
  storeIndex.value = Number(event.detail.value);
}

function splitTags(value: string) {
  return value.split(/[,，、]/).map((tag) => tag.trim()).filter(Boolean);
}

function addCharacter() {
  characters.value.push({ name: "", summary: "" });
}

function removeCharacter(index: number) {
  characters.value.splice(index, 1);
}

async function submit() {
  if (submitting.value || !store.ensureLogin() || !isMerchant.value) return;
  if (!title.value.trim() || !type.value.trim() || !publisher.value.trim()) {
    uni.showToast({ title: "请填写剧本名称、类型和发行方", icon: "none" });
    return;
  }
  const storeId = merchantStores.value[storeIndex.value]?.id;
  if (!storeId) {
    uni.showToast({ title: "请选择录入本单的门店", icon: "none" });
    return;
  }
  const min = Number(durationMin.value);
  const max = durationMax.value ? Number(durationMax.value) : min;
  if ((durationMin.value || durationMax.value) && (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max > 1440 || max < min)) {
    uni.showToast({ title: "请填写 1–1440 分钟的有效时长", icon: "none" });
    return;
  }
  const cleanCharacters = characters.value
    .map((character) => ({ name: character.name.trim(), summary: character.summary.trim() }))
    .filter((character) => character.name);
  if (cleanCharacters.length < 2) {
    uni.showToast({ title: "至少需要 2 个角色", icon: "none" });
    return;
  }

  submitting.value = true;
  try {
    const script = await api.createMerchantScript({
      operatorUserId: store.currentUserId,
      storeId,
      metadata: {
        author: author.value.trim() || undefined,
        releaseFormat: releaseFormat.value.trim() || undefined,
        tags: splitTags(scriptTags.value),
        difficulty: splitTags(difficulty.value),
        audience: splitTags(audience.value),
        durationMinutes: min ? { min, max } : undefined
      },
      title: title.value.trim(),
      cover: cover.value.trim() || undefined,
      type: type.value.trim(),
      subType: subType.value.trim(),
      publisher: publisher.value.trim(),
      releaseDate: releaseDate.value.trim(),
      intro: intro.value.trim(),
      detail: detail.value.trim(),
      relationshipMap: relationshipMap.value.trim(),
      characters: cleanCharacters
    });
    uni.showToast({ title: "添加成功", icon: "success" });
    createdScriptId.value = script.id;
  } catch (error) {
    uni.showToast({ title: (error as Error).message || "添加失败", icon: "none" });
  } finally {
    submitting.value = false;
  }
}

onShow(() => {
  if (!store.ensureLogin()) return;
  store.refreshProfile().then(async () => {
    if (!isMerchant.value) return;
    const previous = merchantStores.value[storeIndex.value]?.id;
    const workbench = await api.getMerchantWorkbench(store.currentUserId);
    merchantStores.value = workbench.stores;
    const selected = resolveMerchantStoreId(store.currentUserId, workbench.stores, previous);
    storeIndex.value = Math.max(0, workbench.stores.findIndex((entry) => entry.id === selected));
  }).catch((error) => {
    uni.showToast({ title: error.message || "加载失败", icon: "none" });
  });
});
</script>

<style scoped>
.store-picker { display: flex; align-items: center; }
.page-shell { color: var(--text-primary); font-family: inherit; font-size: 30rpx; line-height: 1.6; }
.panel { box-shadow: none; }
.hero-card,
.form-card,
.role-card {
  padding: 28rpx;
}
.hero-card {
  margin-bottom: 28rpx;
  background: var(--surface);
}
.hero-card__title {
  color: var(--accent-deep);
  font-size: 48rpx;
  font-weight: 800;
}
.hero-card__sub {
  margin-top: 14rpx;
  color: var(--text-soft);
  font-size: 26rpx;
  line-height: 1.6;
}
.section {
  margin-bottom: 30rpx;
}
.form-card,
.role-card {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}
.field,
.textarea {
  width: 100%;
  min-height: 82rpx;
  padding: 0 22rpx;
  border: 1px solid var(--midnight-line);
  border-radius: 20rpx;
  background: var(--surface);
  color: var(--text-main);
  font-size: 26rpx;
}
.textarea {
  min-height: 130rpx;
  padding-top: 20rpx;
  line-height: 1.5;
}
.textarea--large {
  min-height: 190rpx;
}
.compact-btn {
  min-height: 64rpx;
  padding: 0 22rpx;
  font-size: 24rpx;
}
.submit-btn {
  margin: 8rpx 0 52rpx;
}
.hero-card,
.form-card,
.role-card { background: var(--midnight-panel); }
.hero-card__title { color: var(--midnight-ink); font-family: inherit; }
.field,
.textarea { border-color: var(--midnight-line); background: var(--surface); color: var(--midnight-ink); }

.hero-card__title { font-size: 44rpx; }
.hero-card__sub { font-size: 30rpx; }
.field, .textarea { box-sizing: border-box; background: var(--surface); font-size: 30rpx; }
.field { min-height: 96rpx; }
.compact-btn { flex-shrink: 0; min-height: 88rpx; }
</style>
