import assert from "node:assert/strict";
import test from "node:test";
import { createSeedState } from "../src/seed.js";
import { JubenService } from "../src/services.js";
import { InMemoryStateStore } from "../src/store.js";

const newScript = {
  operatorUserId: "user-merchant",
  storeId: "store-mist",
  title: "寄来的第二封信",
  type: "情感",
  subType: "还原",
  publisher: "迷雾发行",
  releaseDate: "2026-12-01",
  intro: "一封信从未来送到今天。",
  detail: "一封信从未来送到今天。",
  characters: [{ name: "星", summary: "写信人" }, { name: "灯", summary: "收信人" }]
};

test("the store catalogue includes its new scripts before their first session", () => {
  const service = new JubenService(createSeedState());
  const script = service.createScript(newScript);
  const detail = service.getStoreDetail(newScript.storeId);
  assert.equal(detail.sessions.some((session) => session.scriptId === script.id), false);
  assert.equal(detail.scripts.some((item) => item.id === script.id), true);
  assert.equal(service.getMerchantWorkbench(newScript.operatorUserId).scripts.some((item) => item.id === script.id), true);
  assert.throws(() => service.createScript({ ...newScript, storeId: "other-store" }), /门店/);
});

test("script metadata is available to both detail readers and catalogue search", () => {
  const service = new JubenService(createSeedState());
  const legacy = service.getScriptDetail("script-qian-dao-8");
  assert.equal(legacy.metadata?.author, "峤然、王鑫");
  assert.deepEqual(legacy.metadata?.durationMinutes, { min: 240, max: 300 });
  const script = service.createScript({ ...newScript, metadata: { author: " 陈某 ", tags: ["都市", "都市"], audience: ["新手玩家"], difficulty: ["入门"], durationMinutes: { min: 180, max: 180 } } });
  assert.deepEqual(service.getScriptDetail(script.id).metadata, { author: "陈某", tags: ["都市"], audience: ["新手玩家"], difficulty: ["入门"], durationMinutes: { min: 180, max: 180 } });
  assert.equal(service.listScripts({ keyword: "新手玩家" }).items[0]?.id, script.id);
  assert.equal(service.listScripts({ keyword: "王鑫" }).items[0]?.id, legacy.id);
  assert.throws(() => service.createScript({ ...newScript, metadata: { durationMinutes: { min: 180, max: 120 } } }), /时长/);
});

test("script community uses explicit associations, prioritizes engagement, and keeps spoiler previews private", () => {
  const state = createSeedState();
  const service = new JubenService(state);
  const session = state.sessions[0];
  const script = state.scripts.find((item) => item.id === session.scriptId)!;
  const input = { authorUserId: "user-caden", channel: "script" as const, title: "讨论一件事", body: "这是一段讨论的正文。", city: "广州", images: [], topics: [], spoilerLevel: "no_spoiler" as const };
  const discussion = service.createCommunityPost({ ...input, title: "场次讨论", sessionId: session.id });
  const spoiler = service.createCommunityPost({ ...input, title: "剧透标题", body: "这是一段涉及剧透的正文。", spoilerLevel: "spoiler", scriptId: script.id });
  service.toggleCommunityLike(spoiler.id, "user-caden");
  const unlinked = service.createCommunityPost({ ...input, title: `讨论${script.title}` });
  const detail = service.getScriptDetail(script.id);
  assert.equal(detail.hotPosts[0]?.id, spoiler.id);
  assert.equal(detail.hotPosts[0]?.title, undefined);
  assert.equal(detail.hotPosts[0]?.spoilerLevel, "spoiler");
  assert.equal(detail.discussionPosts.some((item) => item.id === discussion.id), true);
  assert.equal(detail.discussionPosts.some((item) => item.id === unlinked.id), false);
  assert.throws(() => service.createCommunityPost({ ...input, scriptId: "missing-script" }), /剧本不存在/);
  assert.throws(() => service.createCommunityPost({ ...input, scriptId: "script-qian-dao-8", sessionId: session.id }), /同一剧本/);
});

test("merchant and community HTTP routes preserve the explicit links and review spoiler flag", async () => {
  const { buildApp } = await import("../src/app.js");
  const app = await buildApp(new InMemoryStateStore(), { demoAuth: true });
  try {
    const created = await app.inject({ method: "POST", url: "/api/workbench/merchant/scripts", payload: { ...newScript, metadata: { author: "作者甲", tags: ["都市"] } } });
    assert.equal(created.statusCode, 200, created.body);
    const scriptId: string = created.json().id;
    const catalogue = await app.inject({ method: "GET", url: "/api/stores/store-mist" });
    assert.deepEqual(catalogue.json().scripts.find((item: { id: string }) => item.id === scriptId).metadata, { author: "作者甲", tags: ["都市"] });

    const post = await app.inject({ method: "POST", url: "/api/community/posts", payload: { authorUserId: "user-caden", scriptId, channel: "script", title: "独立讨论", body: "这是一段不依赖场次的讨论。", city: "广州", spoilerLevel: "no_spoiler" } });
    assert.equal(post.statusCode, 200, post.body);
    const review = await app.inject({ method: "POST", url: `/api/scripts/${scriptId}/reviews`, payload: { userId: "user-caden", rating: 4, excerpt: "涉及情节的剧评", spoilerLevel: "spoiler" } });
    assert.equal(review.statusCode, 200, review.body);
    assert.equal(review.json().reviews[0].spoilerLevel, "spoiler");
    assert.equal(review.json().discussionPosts[0].id, post.json().id);
  } finally {
    await app.close();
  }
});
