import fastifyMultipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { isIP } from "node:net";
import { resolve } from "node:path";
import { z } from "zod";
import { saveCommunityImage } from "./community-uploads.js";
import { saveProfileAvatar } from "./profile-uploads.js";
import { createStateStore } from "./create-store.js";
import { carChannel, chatChannel, communityFeedChannel, communityPostChannel, createConnectionToken, createSubscriptionToken, RealtimeGateway, userChannel, type RealtimeChannel } from "./realtime.js";
import { JubenService } from "./services.js";
import type { StateStore } from "./store.js";
import { installAuth, type AuthOptions } from './auth.js';

function errorMessage(error: unknown, fallback: string) {
  return { message: error instanceof Error ? error.message : fallback };
}

async function runService<T>(store: StateStore, action: (service: JubenService) => T): Promise<T> {
  if (store.mutate) return store.mutate((state) => action(new JubenService(state)));
  const state = await store.load();
  const service = new JubenService(state);
  const result = action(service);
  await store.save(state);
  return result;
}

async function runReadService<T>(store: StateStore, action: (service: JubenService) => T): Promise<T> {
  const state = await store.load();
  return action(new JubenService(state));
}

export async function buildApp(storeOverride?: StateStore, authOptions: AuthOptions = {}) {
  const app = Fastify({ logger: false, trustProxy: '127.0.0.1', bodyLimit: 1024 * 1024 });
  const store = storeOverride ?? (await createStateStore());
  const auth = await installAuth(app, store, authOptions);
  const realtime = new RealtimeGateway();
  const communityUploadRoot = resolve(process.cwd(), "uploads/community");
  const scriptCoverRoot = resolve(process.cwd(), "uploads/script-covers");
  const avatarUploadRoot = resolve(process.cwd(), "uploads/avatars");

  await app.register(fastifyMultipart, { limits: { fileSize: 5 * 1024 * 1024, files: 1, parts: 2 } });
  await app.register(fastifyStatic, { root: communityUploadRoot, prefix: "/uploads/community/", decorateReply: false });
  await app.register(fastifyStatic, { root: scriptCoverRoot, prefix: "/uploads/script-covers/", decorateReply: false });
  await app.register(fastifyStatic, { root: avatarUploadRoot, prefix: "/uploads/avatars/", decorateReply: false });

  const publish = (channel: RealtimeChannel, data: { type: string; [key: string]: unknown }) => {
    void realtime.publish(channel, data);
  };

  // Resolve recipients in the transaction, then invalidate private feeds only after commit.
  const notifyDropChanges = (ids: string[]) => {
    for (const id of ids) publish(userChannel(id), { type: "car.drop-updated" });
  };
  async function changeBooking<T extends { order: { id: string } } | { orderId: string }>(action: (service: JubenService) => T) {
    const { result, recipients } = await runService(store, service => {
      const result = action(service);
      return { result, recipients: service.dropSubscribersForOrder("order" in result ? result.order.id : result.orderId) };
    });
    notifyDropChanges(recipients);
    return result;
  }

  const publishCommunity = (postId: string | undefined, type: string) => {
    publish(communityFeedChannel(), { type, postId });
    if (postId) publish(communityPostChannel(postId), { type, postId });
  };

  app.addHook("onRequest", async (request, reply) => {
    const allowed = (process.env.CORS_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173,http://127.0.0.1:5180').split(',');
    if (request.headers.origin && allowed.includes(request.headers.origin)) reply.header("Access-Control-Allow-Origin", request.headers.origin);
    reply.header('Vary', 'Origin');
    reply.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
    reply.header("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
  });

  app.addHook("onClose", async () => {
    await store.close?.();
  });

  app.options("*", async (_request, reply) => {
    reply.status(204).send();
  });

  app.get("/api/realtime/token", async (request, reply) => {
    try {
      const query = z.object({ userId: z.string() }).parse(request.query);
      await runReadService(store, (service) => service.getProfile(query.userId));
      return { token: await createConnectionToken(query.userId) };
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "实时连接令牌获取失败");
    }
  });

  app.get("/api/realtime/subscription-token", async (request, reply) => {
    try {
      const query = z.object({ userId: z.string(), channel: z.string() }).parse(request.query);
      const channel = query.channel as RealtimeChannel;
      await runReadService(store, (service) => {
        if (channel === "community:feed") {
          service.getProfile(query.userId);
          return;
        }
        if (channel.startsWith("community:post:")) {
          service.getCommunityPost(channel.slice("community:post:".length), query.userId);
          return;
        }
        if (channel.startsWith("user:")) {
          if (channel !== userChannel(query.userId)) throw new Error("不能订阅其他用户通知");
          service.getProfile(query.userId);
          return;
        }
        if (channel.startsWith("chat:")) {
          service.getChat(channel.slice(5), query.userId);
          return;
        }
        if (channel.startsWith("car:")) {
          if (!service.canSubscribeToCar(channel.slice(4), query.userId)) throw new Error("无权订阅该车次");
          return;
        }
        throw new Error("实时频道无效");
      });
      return { token: await createSubscriptionToken(query.userId, channel) };
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "实时频道令牌获取失败");
    }
  });

  // Reject empty strings before coercion; Number('') would otherwise silently become zero.
  const coordinateQuery = z.string().trim().min(1).transform(Number).pipe(z.number().finite());
  const nearbyQueryShape = {
    latitude: coordinateQuery.optional(), longitude: coordinateQuery.optional(),
    radiusKm: coordinateQuery.optional()
  };

  app.get('/api/community/cities', async () => runReadService(store, (service) => service.listCommunityCities()));

  app.get("/api/community/posts", async (request, reply) => {
    try {
      const query = z
        .object({
          channel: z.enum(["local", "script"]).optional(),
          ...nearbyQueryShape,
          sort: z.enum(['latest', 'distance']).optional(),
          city: z.string().optional(),
          keyword: z.string().max(80).optional(),
          page: z.coerce.number().int().positive().optional(),
          pageSize: z.coerce.number().int().positive().max(50).optional(),
          userId: z.string().optional()
        })
        .parse(request.query);
      return await runReadService(store, (service) => service.listCommunityPosts(query));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "社区帖子读取失败");
    }
  });

  app.get("/api/community/posts/:id", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const query = z.object({ userId: z.string().optional() }).parse(request.query);
      return await runReadService(store, (service) => service.getCommunityPost(params.id, query.userId));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "社区帖子读取失败");
    }
  });

  app.post("/api/community/posts", async (request, reply) => {
    try {
      const body = z
        .object({
          authorUserId: z.string(),
          channel: z.enum(["local", "script"]),
          title: z.string(),
          body: z.string(),
          images: z.array(z.string()).max(9).default([]),
          topics: z.array(z.string()).max(5).default([]),
          city: z.string(),
          spoilerLevel: z.enum(["no_spoiler", "spoiler"]),
          sessionId: z.string().optional(),
          scriptId: z.string().min(1).optional(),
          location: z.object({ latitude: z.number().finite(), longitude: z.number().finite(), name: z.string(), address: z.string().optional() }).optional()
        })
        .parse(request.body);
      const result = await runService(store, (service) => service.createCommunityPost(body));
      publishCommunity(result.id, "community.post.created");
      return result;
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "社区帖子发布失败");
    }
  });

  app.post("/api/community/uploads", async (request, reply) => {
    try {
      const query = z.object({ userId: z.string() }).parse(request.query);
      await runReadService(store, (service) => service.getProfile(query.userId));
      const part = await request.file();
      if (!part) throw new Error("请选择图片");
      return { url: await saveCommunityImage(part, communityUploadRoot) };
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "社区图片上传失败");
    }
  });

  app.post("/api/community/posts/:id/likes", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = z.object({ userId: z.string() }).parse(request.body);
      const result = await runService(store, (service) => service.toggleCommunityLike(params.id, body.userId));
      publishCommunity(params.id, "community.like.updated");
      if (result.liked && result.author.id !== body.userId) publish(userChannel(result.author.id), { type: "community.activity.created", postId: params.id });
      return result;
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "社区点赞失败");
    }
  });

  app.post("/api/community/posts/:id/favorites", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = z.object({ userId: z.string() }).parse(request.body);
      const result = await runService(store, (service) => service.toggleCommunityFavorite(params.id, body.userId));
      publishCommunity(params.id, "community.favorite.updated");
      return result;
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "社区收藏失败");
    }
  });

  app.get("/api/community/my-activity", async (request, reply) => {
    try {
      const query = z.object({
        userId: z.string(),
        kind: z.enum(["posts", "likes", "comments"]),
        keyword: z.string().trim().max(80).optional(),
        page: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER).default(1)
      }).parse(request.query);
      return await runReadService(store, (service) => service.listMyCommunityActivity(query));
    } catch (error) {
      return reply.code(400).send(errorMessage(error, "活动读取失败"));
    }
  });

  app.get("/api/community/favorites", async (request, reply) => {
    try {
      const query = z.object({ userId: z.string() }).parse(request.query);
      return await runReadService(store, (service) => service.listCommunityFavorites(query.userId));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "社区收藏读取失败");
    }
  });

  app.get("/api/community/activities", async (request, reply) => {
    try {
      const query = z.object({ userId: z.string() }).parse(request.query);
      return await runReadService(store, (service) => service.listCommunityActivities(query.userId));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "社区动态提醒读取失败");
    }
  });

  app.post("/api/community/activities/read", async (request, reply) => {
    try {
      const body = z.object({ userId: z.string(), activityIds: z.array(z.string()).optional() }).parse(request.body);
      return await runService(store, (service) => service.markCommunityActivitiesRead(body));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "社区动态提醒已读失败");
    }
  });

  app.post("/api/community/posts/:id/comments", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = z.object({ authorUserId: z.string(), content: z.string() }).parse(request.body);
      const result = await runService(store, (service) => service.createCommunityComment(params.id, body));
      publishCommunity(params.id, "community.comment.created");
      if (result.activityRecipientUserId !== body.authorUserId) publish(userChannel(result.activityRecipientUserId), { type: "community.activity.created", postId: params.id });
      return result;
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "社区评论发布失败");
    }
  });

  app.post("/api/community/posts/:id/reports", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = z.object({ reporterUserId: z.string(), reason: z.enum(["spam", "spoiler", "harassment", "other"]) }).parse(request.body);
      const result = await runService(store, (service) => service.reportCommunityPost(params.id, body));
      publishCommunity(params.id, "community.report.created");
      return result;
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "社区举报失败");
    }
  });

  app.post("/api/auth/password", async (request, reply) => {
    try {
      const body = z.object({ username: z.string().min(1).max(64), password: z.string().min(1).max(128) }).parse(request.body);
      if (auth) { const result = await auth.login(body.username, body.password, request.ip); return reply.code(result.status).send(result.data); }
      return await runService(store, (service) => service.passwordLogin(body));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "登录失败");
    }
  });

  app.post("/api/auth/register", async (request, reply) => {
    try {
      const body = z.object({ username: z.string(), password: z.string(), phone: z.string(), nickname: z.string() }).parse(request.body);
      return await runService(store, (service) => service.register(body));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "注册失败");
    }
  });

  app.post("/api/auth/sms-login", async (request, reply) => {
    try {
      const body = z.object({ phone: z.string(), code: z.string() }).parse(request.body);
      return await runService(store, (service) => service.smsLogin(body));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "验证码登录失败");
    }
  });

  app.get("/api/home", async (request) => {
    const query = z.object({ userId: z.string().optional(), nowIso: z.string().optional() }).parse(request.query);
    return runReadService(store, (service) => service.getHomeFeed(query.userId, query.nowIso));
  });

  app.get("/api/sessions", async (request) => {
    const query = z
      .object({
        type: z.enum(["grab", "carpool"]).optional(),
        sort: z.enum(["popularity", "distance", "scriptRating", "storeRating", "dmRating", "yearRank", "seasonRank"]).optional(),
        direction: z.enum(["asc", "desc"]).optional(),
        scriptType: z.string().optional(),
        city: z.string().optional(),
        userId: z.string().optional(),
        nowIso: z.string().optional()
      })
      .parse(request.query);
    return runReadService(store, (service) => service.listSessions(query));
  });

  app.get("/api/sessions/:id", async (request) => {
    const { id } = z.object({ id: z.string() }).parse(request.params);
    const query = z.object({ userId: z.string().optional(), nowIso: z.string().optional() }).parse(request.query);
    return runReadService(store, (service) => service.getSessionDetail(id, query.userId, query.nowIso));
  });

  app.post("/api/sessions/:id/reminders", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = z.object({ userId: z.string(), kind: z.enum(["vip", "public"]), nowIso: z.string().optional() }).parse(request.body);
      return await runService(store, (service) => service.createReminder({ sessionId: params.id, ...body }));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "预约提醒失败");
    }
  });

  app.post("/api/sessions/:id/drop-watch", async (request, reply) => {
    const { id } = z.object({ id: z.string() }).parse(request.params);
    const parsed = z.object({ userId: z.string(), enabled: z.boolean() }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "请选择是否蹲守" });
    try {
      return await runService(store, service => service.setDropWatch({ sessionId: id, ...parsed.data }));
    } catch (error) {
      return reply.code(400).send(errorMessage(error, "蹲守设置失败"));
    }
  });

  app.get("/api/drop-alerts", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const { userId } = z.object({ userId: z.string() }).parse(request.query);
    return runReadService(store, service => service.getDropAlertFeed(userId));
  });

  app.post("/api/sessions/:id/locks", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = z.object({ userId: z.string(), carGroupId: z.string().optional(), roleId: z.string(), nowIso: z.string().optional(), dmId: z.string().optional(), dmRoleId: z.string().optional() }).parse(request.body);
      return await changeBooking(service => service.lockRole({ sessionId: params.id, ...body }));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "抢车失败");
    }
  });

  app.delete("/api/locks/:id", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const query = z.object({ userId: z.string() }).parse(request.query);
      return await changeBooking(service => service.releaseLock({ lockId: params.id, userId: query.userId }));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "释放角色失败");
    }
  });

  app.get("/api/orders/:id/guides", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const { id } = z.object({ id: z.string() }).parse(request.params);
    const { userId } = z.object({ userId: z.string() }).parse(request.query);
    try {
      return await runReadService(store, service => service.getOrderGuides(id, userId));
    } catch (error) {
      return reply.code(403).send({ message: "仅可查看本人已付款且未取消的场次攻略" });
    }
  });

  app.post("/api/orders/:id/pay", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = z.object({ userId: z.string(), nowIso: z.string().optional() }).parse(request.body);
      const result = await changeBooking(service => service.payOrder({ orderId: params.id, ...body }));
      if (result.order.carGroupId) publish(carChannel(result.order.carGroupId), { type: "car.updated", carGroupId: result.order.carGroupId });
      if (result.chat?.id) publish(chatChannel(result.chat.id), { type: "chat.updated", chatId: result.chat.id });
      return result;
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "支付失败");
    }
  });

  app.post("/api/sessions/:id/cancel", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = z.object({ operatorUserId: z.string() }).parse(request.body);
      const { result, recipients } = await runService(store, service => ({
        result: service.cancelSession({ sessionId: params.id, ...body }),
        recipients: service.dropSubscribersForSession(params.id)
      }));
      notifyDropChanges(recipients);
      return result;
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "取消场次失败");
    }
  });

  function loadPublicDiscovery() {
    return runReadService(store, service => [
      ...service.search({ type: "session" }),
      ...service.search({ type: "script" }),
      ...service.search({ type: "store" })
    ]
      .filter(result => result.type === "store" || result.type === "script" ||
        ["scheduled", "vip_grabbing", "public_grabbing", "carpooling"].includes(result.status || ""))
      .map(result => ({
        id: result.id, type: result.type, title: result.title, subtitle: result.subtitle,
        city: result.city, startsAt: result.startsAt, endsAt: result.endsAt,
        publicWindowStartsAt: result.publicWindowStartsAt, carpoolEndsAt: result.carpoolEndsAt,
        status: result.status, price: result.price, storeId: result.storeId, storeName: result.storeName,
        scriptId: result.scriptId, scriptType: result.scriptType, scriptTags: result.scriptTags, address: result.address,
        remainingSeats: result.remainingSeats, availableRoleCount: result.availableRoleCount
      })));
  }
  let discoveryCache: { expiresAt: number; items: Awaited<ReturnType<typeof loadPublicDiscovery>> } | undefined;
  let discoveryLoading: ReturnType<typeof loadPublicDiscovery> | undefined;
  app.get("/api/discovery", async (request, reply) => {
    const query = z.object({
      keyword: z.string().max(80).optional(),
      type: z.enum(["grab", "carpool", "session", "script", "store"]).default("session")
    }).safeParse(request.query);
    if (!query.success) return reply.code(400).send({ message: "请选择可浏览的内容分类" });
    const now = Date.now();
    if (!discoveryCache || discoveryCache.expiresAt <= now) {
      discoveryLoading ??= loadPublicDiscovery().then(items => {
        discoveryCache = { items, expiresAt: Date.now() + 15_000 };
        return items;
      }).finally(() => { discoveryLoading = undefined; });
      await discoveryLoading;
    }
    const { type, keyword } = query.data;
    const term = keyword?.trim().toLowerCase() || "";
    return discoveryCache!.items.filter(item => {
      const matchesType = type === "session" ? item.type === "grab" || item.type === "carpool" : type === item.type;
      return matchesType && (!item.carpoolEndsAt || Date.parse(item.carpoolEndsAt) > Date.now()) &&
        (!term || [item.title, item.subtitle, item.city, item.storeName, ...(item.scriptTags || [])].join(" ").toLowerCase().includes(term));
    }).slice(0, 120);
  });

  app.get("/api/search", async (request) => {
    const query = z.object({ keyword: z.string().optional(), type: z.enum(["all", "grab", "carpool", "session", "script", "store", "dm"]).optional(), availableOnly: z.enum(["true", "false", "1", "0"]).transform(value => value === "true" || value === "1").optional(), nowIso: z.string().optional(), userId: z.string().optional() }).parse(request.query);
    return runReadService(store, (service) => service.search(query));
  });

  const catalogQuery = z.object({
    keyword: z.string().optional(),
    type: z.string().optional(),
    page: z.coerce.number().int().min(1).optional(),
    pageSize: z.coerce.number().int().min(1).max(24).optional()
  });
  app.get("/api/scripts", async (request) => {
    const query = catalogQuery.parse(request.query);
    return runReadService(store, (service) => service.listScripts(query));
  });

  app.get("/api/scripts/rankings", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const parsed = catalogQuery.extend({ board: z.enum(["popular", "exhibition", "hardcore"]) }).safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ message: "请检查榜单类型和分页参数" });
    return runReadService(store, service => service.getScriptRankings(parsed.data));
  });

  app.get("/api/me/connection", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    // Use only the address resolved by the configured trusted proxy chain.
    if (!isIP(request.ip)) return reply.code(503).send({ message: "暂时无法识别当前网络地址" });
    return { ip: request.ip, checkedAt: new Date().toISOString() };
  });

  app.get("/api/scripts/:id", async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const { id } = z.object({ id: z.string() }).parse(request.params);
    const { userId } = z.object({ userId: z.string().optional() }).parse(request.query);
    return runReadService(store, (service) => service.getScriptDetail(id, userId));
  });

  app.post("/api/scripts/:id/reviews", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = z.object({ userId: z.string(), rating: z.number(), excerpt: z.string(), spoilerLevel: z.enum(["no_spoiler", "spoiler"]).optional() }).parse(request.body);
      return await runService(store, (service) => service.rateScript({ scriptId: params.id, ...body }));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "评分失败");
    }
  });

  app.get('/api/stores/nearby', async (request, reply) => {
    try {
      reply.header("Cache-Control", "private, no-store");
      const query = z.object({ ...nearbyQueryShape, userId: z.string().optional(), page: z.coerce.number().int().positive().optional(), pageSize: z.coerce.number().int().positive().max(50).optional() }).parse(request.query);
      return await runReadService(store, (service) => service.listNearbyStores(query));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, '附近门店读取失败');
    }
  });

  app.get("/api/stores/:id", async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const { id } = z.object({ id: z.string() }).parse(request.params);
    const { userId } = z.object({ userId: z.string().optional() }).parse(request.query);
    return runReadService(store, (service) => service.getStoreDetail(id, userId));
  });

  app.get("/api/dms/:id", async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const { id } = z.object({ id: z.string() }).parse(request.params);
    const { userId } = z.object({ userId: z.string().optional() }).parse(request.query);
    return runReadService(store, (service) => service.getDmDetail(id, userId));
  });

  app.get("/api/orders/session/:id", async (request) => {
    const { id } = z.object({ id: z.string() }).parse(request.params);
    const query = z.object({ userId: z.string().optional() }).parse(request.query);
    return runReadService(store, (service) => service.getSessionOrderDetail(id, query.userId));
  });

  app.post("/api/orders", async (request, reply) => {
    try {
      const body = z.object({ sessionId: z.string(), carGroupId: z.string().optional(), userId: z.string(), selectedRoleId: z.string(), nowIso: z.string().optional(), dmId: z.string().optional(), dmRoleId: z.string().optional() }).parse(request.body);
      return await changeBooking(service => service.lockRole({ sessionId: body.sessionId, carGroupId: body.carGroupId, userId: body.userId, roleId: body.selectedRoleId, nowIso: body.nowIso, dmId: body.dmId, dmRoleId: body.dmRoleId }));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "下单失败");
    }
  });

  app.put("/api/car-groups/:id/access", async (request, reply) => {
    try {
      const { id } = z.object({ id: z.string() }).parse(request.params);
      const body = z.object({ operatorUserId: z.string(), accessMode: z.enum(["public", "friends_first"]) }).parse(request.body);
      const car = await runService(store, service => service.setCarAccess({ carGroupId: id, ...body }));
      publish(carChannel(id), { type: "car.updated", carGroupId: id });
      return car;
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "车次权限更新失败");
    }
  });
  app.post("/api/car-groups/:id/invitations", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = z.object({ inviterUserId: z.string(), inviteeUserId: z.string(), nowIso: z.string().optional() }).parse(request.body);
      const invitation = await runService(store, (service) => service.createInvitation({ carGroupId: params.id, ...body }));
      publish(userChannel(invitation.inviteeUserId), { type: "invitation.created", invitationId: invitation.id, carGroupId: invitation.carGroupId });
      publish(carChannel(invitation.carGroupId), { type: "car.updated", carGroupId: invitation.carGroupId });
      return invitation;
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "邀请失败");
    }
  });

  app.get("/api/car-groups/:id/invitations", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const query = z.object({ userId: z.string() }).parse(request.query);
      return await runReadService(store, (service) => service.listCarGroupInvitations({ carGroupId: params.id, userId: query.userId }));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "邀请列表读取失败");
    }
  });

  app.get("/api/car-groups/:id/candidates", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const query = z.object({ userId: z.string() }).parse(request.query);
      return await runReadService(store, (service) => service.listCarGroupCandidates({ carGroupId: params.id, userId: query.userId }));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "候选玩家读取失败");
    }
  });

  app.get("/api/invitations", async (request, reply) => {
    try {
      const query = z.object({ userId: z.string() }).parse(request.query);
      return await runReadService(store, (service) => service.listMyInvitations(query.userId));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "邀请列表读取失败");
    }
  });

  app.post("/api/invitations/:id/accept", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = z.object({ userId: z.string(), nowIso: z.string().optional() }).parse(request.body);
      const invitation = await runService(store, (service) => service.acceptInvitation({ invitationId: params.id, ...body }));
      publish(userChannel(invitation.inviteeUserId), { type: "invitation.updated", invitationId: invitation.id, carGroupId: invitation.carGroupId });
      publish(carChannel(invitation.carGroupId), { type: "car.updated", carGroupId: invitation.carGroupId });
      return invitation;
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "接受邀请失败");
    }
  });

  app.post("/api/invitations/:id/reject", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = z.object({ userId: z.string() }).parse(request.body);
      const invitation = await runService(store, (service) => service.rejectInvitation({ invitationId: params.id, ...body }));
      publish(userChannel(invitation.inviteeUserId), { type: "invitation.updated", invitationId: invitation.id, carGroupId: invitation.carGroupId });
      return invitation;
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "拒绝邀请失败");
    }
  });

  app.delete("/api/invitations/:id", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const query = z.object({ userId: z.string() }).parse(request.query);
      const invitation = await runService(store, (service) => service.revokeInvitation({ invitationId: params.id, userId: query.userId }));
      publish(userChannel(invitation.inviteeUserId), { type: "invitation.updated", invitationId: invitation.id, carGroupId: invitation.carGroupId });
      publish(carChannel(invitation.carGroupId), { type: "car.updated", carGroupId: invitation.carGroupId });
      return invitation;
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "撤回邀请失败");
    }
  });

  app.post("/api/car-groups/:id/cancel", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = z.object({ operatorUserId: z.string(), nowIso: z.string().optional() }).parse(request.body);
      const carGroup = await runService(store, (service) => service.cancelCarGroup({ carGroupId: params.id, ...body }));
      publish(carChannel(carGroup.id), { type: "car.updated", carGroupId: carGroup.id });
      return carGroup;
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "取消车次失败");
    }
  });

  app.post("/api/orders/:orderId/complete", async (request, reply) => {
    try {
      const params = z.object({ orderId: z.string() }).parse(request.params);
      return await runService(store, (service) => service.completeOrder(params.orderId, auth ? (request.query as {userId: string}).userId : undefined));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "完结失败");
    }
  });

  app.get("/api/chats", async (request) => {
    const { userId } = z.object({ userId: z.string() }).parse(request.query);
    return runReadService(store, (service) => service.listChats(userId));
  });

  app.get("/api/chats/:chatId", async (request) => {
    const params = z.object({ chatId: z.string() }).parse(request.params);
    const query = z.object({ userId: z.string() }).parse(request.query);
    return runReadService(store, (service) => service.getChat(params.chatId, query.userId));
  });

  app.post("/api/chats/:chatId/identity", async (request, reply) => {
    try {
      const params = z.object({ chatId: z.string() }).parse(request.params);
      const body = z.object({ userId: z.string(), mode: z.enum(["self", "role"]) }).parse(request.body);
      return await runService(store, (service) => service.switchIdentity({ chatId: params.chatId, ...body }));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "身份切换失败");
    }
  });

  app.post("/api/chats/:chatId/read", async (request, reply) => {
    try {
      const params = z.object({ chatId: z.string() }).parse(request.params);
      const body = z.object({ userId: z.string() }).parse(request.body);
      return await runService(store, (service) => service.markChatRead({ chatId: params.chatId, ...body }));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "标记已读失败");
    }
  });

  app.post("/api/chats/:chatId/messages", async (request, reply) => {
    try {
      const params = z.object({ chatId: z.string() }).parse(request.params);
      const body = z.object({ userId: z.string(), content: z.string().min(1) }).parse(request.body);
      const message = await runService(store, (service) => service.postChatMessage({ chatId: params.chatId, ...body }));
      publish(chatChannel(params.chatId), { type: "chat.message", chatId: params.chatId, message });
      return message;
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "发送失败");
    }
  });

  app.get("/api/me/:userId", async (request) => {
    const { userId } = z.object({ userId: z.string() }).parse(request.params);
    return runReadService(store, (service) => service.getProfile(userId));
  });

  app.patch("/api/profile", async (request, reply) => {
    try {
      const body = z.object({
        userId: z.string(),
        nickname: z.string().max(30).optional(),
        avatarUrl: z.string().max(300).optional(),
        gender: z.enum(["female", "male", "other"]).nullable().optional(),
        birthday: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
        backgroundImageUrl: z.string().regex(/^\/uploads\/avatars\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.(jpg|png|webp)$/).nullable().optional(),
        signature: z.string().max(80).optional(),
        city: z.string().max(40).optional(),
        preferredScriptTypes: z.array(z.string()).max(8).optional(),
        preferredEmotions: z.array(z.string()).max(8).optional(),
        preferredArea: z.string().max(40).optional(),
        maxDistanceKm: z.union([z.literal(3), z.literal(5), z.literal(10)]).optional(),
        acceptLastMinuteCarpool: z.boolean().optional(),
        preferVipSessions: z.boolean().optional(),
        publicProfileEnabled: z.boolean().optional(),
        notificationPreferences: z.record(z.string(), z.boolean()).optional()
      }).parse(request.body);
      const { userId, ...input } = body;
      return await runService(store, (service) => service.updateProfile(userId, input));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "资料保存失败");
    }
  });

  app.post("/api/profile/avatar", async (request, reply) => {
    try {
      const query = z.object({ userId: z.string() }).parse(request.query);
      await runReadService(store, (service) => service.getProfile(query.userId));
      const part = await request.file();
      if (!part) throw new Error("请选择头像");
      const url = await saveProfileAvatar(part, avatarUploadRoot);
      return { url };
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "头像上传失败");
    }
  });

  app.get("/api/users/:userId/public-profile", async (request, reply) => {
    try {
      const { userId } = z.object({ userId: z.string() }).parse(request.params);
      const query = z.object({ viewerUserId: z.string().optional() }).parse(request.query);
      return await runReadService(store, (service) => service.getPublicProfile(userId, query.viewerUserId));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "公开主页读取失败");
    }
  });

  app.get("/api/users/:userId/friend-status", async (request, reply) => {
    try {
      const params = z.object({ userId: z.string() }).parse(request.params);
      const query = z.object({ viewerUserId: z.string() }).parse(request.query);
      return await runReadService(store, (service) => ({ status: service.getFriendStatus(query.viewerUserId, params.userId) }));
    } catch (error) { reply.status(400); return errorMessage(error, "好友状态读取失败"); }
  });

  app.post("/api/friends/requests", async (request, reply) => {
    try {
      const body = z.object({ requesterUserId: z.string(), recipientUserId: z.string(), reason: z.string().max(60), source: z.enum(["profile", "community", "same_session"]) }).parse(request.body);
      const result = await runService(store, (service) => service.createFriendRequest(body));
      publish(userChannel(body.recipientUserId), { type: "friend.request.created", requestId: result.id });
      return result;
    } catch (error) { reply.status(400); return errorMessage(error, "好友申请发送失败"); }
  });

  app.get("/api/friends/requests", async (request, reply) => {
    try { const { userId } = z.object({ userId: z.string() }).parse(request.query); return await runReadService(store, (service) => service.listFriendRequests(userId)); }
    catch (error) { reply.status(400); return errorMessage(error, "好友申请读取失败"); }
  });

  app.post("/api/friends/requests/:id/accept", async (request, reply) => {
    try { const params = z.object({ id: z.string() }).parse(request.params); const body = z.object({ userId: z.string() }).parse(request.body); const result = await runService(store, (service) => service.acceptFriendRequest(params.id, body.userId)); publish(userChannel(result.requesterUserId), { type: "friend.request.accepted", requestId: result.id }); return result; }
    catch (error) { reply.status(400); return errorMessage(error, "好友申请接受失败"); }
  });

  app.post("/api/friends/requests/:id/reject", async (request, reply) => {
    try { const params = z.object({ id: z.string() }).parse(request.params); const body = z.object({ userId: z.string() }).parse(request.body); return await runService(store, (service) => service.rejectFriendRequest(params.id, body.userId)); }
    catch (error) { reply.status(400); return errorMessage(error, "好友申请拒绝失败"); }
  });

  app.get("/api/friends/lookup", async (request, reply) => {
    try {
      const query = z.object({ username: z.string().trim().min(1).max(64), viewerUserId: z.string() }).parse(request.query);
      return await runReadService(store, (service) => ({ user: service.findFriendByUsername(query.username, query.viewerUserId) }));
    } catch (error) {
      return reply.code(400).send(errorMessage(error, "账号搜索失败"));
    }
  });

  app.get("/api/friends/suggestions", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const { userId } = z.object({ userId: z.string() }).parse(request.query);
    return runReadService(store, service => service.listFriendSuggestions(userId));
  });

  app.get("/api/friends", async (request, reply) => {
    try { const { userId } = z.object({ userId: z.string() }).parse(request.query); return await runReadService(store, (service) => service.listFriends(userId)); }
    catch (error) { reply.status(400); return errorMessage(error, "好友列表读取失败"); }
  });

  app.delete("/api/friends/:userId", async (request, reply) => {
    try { const params = z.object({ userId: z.string() }).parse(request.params); const query = z.object({ requesterUserId: z.string() }).parse(request.query); return await runService(store, (service) => service.deleteFriend(query.requesterUserId, params.userId)); }
    catch (error) { reply.status(400); return errorMessage(error, "删除好友失败"); }
  });

  app.post("/api/friends/:userId/block", async (request, reply) => {
    try { const params = z.object({ userId: z.string() }).parse(request.params); const body = z.object({ blockerUserId: z.string() }).parse(request.body); return await runService(store, (service) => service.blockUser(body.blockerUserId, params.userId)); }
    catch (error) { reply.status(400); return errorMessage(error, "拉黑用户失败"); }
  });

  app.get("/api/friends/:userId/invitable-sessions", async (request, reply) => {
    try { const params = z.object({ userId: z.string() }).parse(request.params); const query = z.object({ inviterUserId: z.string(), nowIso: z.string().optional() }).parse(request.query); return await runReadService(store, (service) => service.listInvitableSessions(query.inviterUserId, params.userId, query.nowIso)); }
    catch (error) { reply.status(400); return errorMessage(error, "可邀请场次读取失败"); }
  });

  app.post("/api/friends/:userId/invite", async (request, reply) => {
    try { const params = z.object({ userId: z.string() }).parse(request.params); const body = z.object({ inviterUserId: z.string(), carGroupId: z.string(), roleId: z.string().optional(), nowIso: z.string().optional() }).parse(request.body); const result = await runService(store, (service) => service.inviteFriendToSession({ inviteeUserId: params.userId, ...body })); publish(userChannel(params.userId), { type: "invitation.created", invitationId: result.id, carGroupId: result.carGroupId }); return result; }
    catch (error) { reply.status(400); return errorMessage(error, "好友场次邀请失败"); }
  });

  app.get("/api/sessions/:id/players", async (request, reply) => {
    try { const params = z.object({ id: z.string() }).parse(request.params); const query = z.object({ userId: z.string() }).parse(request.query); return await runReadService(store, (service) => service.listSameSessionPlayers(params.id, query.userId)); }
    catch (error) { reply.status(400); return errorMessage(error, "同场玩家读取失败"); }
  });

  app.get("/api/direct-chats", async (request, reply) => {
    try { const { userId } = z.object({ userId: z.string() }).parse(request.query); return await runReadService(store, (service) => service.listDirectChats(userId)); }
    catch (error) { reply.status(400); return errorMessage(error, "好友私信读取失败"); }
  });

  app.get("/api/direct-chats/:id", async (request, reply) => {
    try { const params = z.object({ id: z.string() }).parse(request.params); const query = z.object({ userId: z.string() }).parse(request.query); return await runReadService(store, (service) => service.getDirectChat(params.id, query.userId)); }
    catch (error) { reply.status(400); return errorMessage(error, "好友私信读取失败"); }
  });

  app.post("/api/direct-chats", async (request, reply) => {
    try { const body = z.object({ userId: z.string(), targetUserId: z.string() }).parse(request.body); return await runService(store, (service) => service.getOrCreateDirectChat(body.userId, body.targetUserId)); }
    catch (error) { reply.status(400); return errorMessage(error, "好友私信创建失败"); }
  });

  app.post("/api/direct-chats/:id/messages", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = z.object({ userId: z.string(), content: z.string().max(500) }).parse(request.body);
      const result = await runService(store, (service) => ({ message: service.postDirectMessage(params.id, body.userId, body.content), recipient: service.getDirectChat(params.id, body.userId).user.id }));
      for (const userId of [body.userId,result.recipient]) publish(userChannel(userId), { type: "direct.message.created", chatId: params.id, messageId: result.message.id });
      return result.message;
    }
    catch (error) { reply.status(400); return errorMessage(error, "好友私信发送失败"); }
  });

  app.get("/api/workbench/merchant", async (request, reply) => {
    try {
      const { userId } = z.object({ userId: z.string() }).parse(request.query);
      return await runReadService(store, (service) => service.getMerchantWorkbench(userId));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "商家工作台读取失败");
    }
  });

  app.get("/api/workbench/merchant/memberships", async (request, reply) => {
    try {
      const { userId, ...query } = z.object({ userId: z.string(), storeId: z.string().min(1), accountId: z.string().trim().max(100).optional() }).parse(request.query);
      return await runReadService(store, service => service.merchantMemberships.getWorkbench({ operatorUserId: userId, ...query }));
    } catch (error) { reply.status(400); return errorMessage(error, "门店会员读取失败"); }
  });

  const membershipActor = { operatorUserId: z.string(), storeId: z.string().min(1) };
  app.post("/api/workbench/merchant/memberships/levels", async (request, reply) => {
    try {
      const body = z.object({ ...membershipActor, levelId: z.string().uuid().optional(), name: z.string().trim().min(1).max(30),
        benefits: z.string().trim().max(300), vipEarlyAccess: z.boolean() }).parse(request.body);
      return await runService(store, service => service.merchantMemberships.saveLevel(body));
    } catch (error) { reply.status(400); return errorMessage(error, "会员等级保存失败"); }
  });

  app.post("/api/workbench/merchant/memberships/assign", async (request, reply) => {
    try {
      const body = z.object({ ...membershipActor, targetUserId: z.string().min(1).max(100), levelId: z.string().uuid().nullable() }).parse(request.body);
      return await runService(store, service => service.merchantMemberships.assign(body));
    } catch (error) { reply.status(400); return errorMessage(error, "门店会员更新失败"); }
  });

  app.post("/api/workbench/merchant/sessions/:id/drops", async (request, reply) => {
    const { id } = z.object({ id: z.string() }).parse(request.params);
    const parsed = z.object({
      operatorUserId: z.string(), expectedCarCount: z.number().int().min(1).max(20),
      scope: z.enum(["public", "targeted"]), recipientIds: z.array(z.string().trim().min(1).max(128)).max(50).optional()
    }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "请检查放车范围、名单和当前车数" });
    try {
      const { car, notifyUserIds } = await runService(store, service => service.releaseDrop({ sessionId: id, ...parsed.data }));
      if (car.dropScope === "public") discoveryCache = undefined;
      for (const userId of notifyUserIds) publish(userChannel(userId), { type: "car.dropped", sessionId: id, carGroupId: car.id });
      return car;
    } catch (error) {
      return reply.code(400).send(errorMessage(error, "临时放车失败"));
    }
  });

  app.post("/api/workbench/merchant/sessions", async (request, reply) => {
    try {
      const body = z
        .object({
          operatorUserId: z.string(),
          type: z.enum(["grab", "carpool"]).optional(),
          scriptId: z.string(),
          storeId: z.string(),
          dmId: z.string().optional(),
          dmSelectionMode: z.enum(["fixed", "leader"]).optional(),
          date: z.string().optional(),
          slot: z.enum(["noon", "evening"]).optional(),
          dmCandidateIds: z.array(z.string()).max(100).optional(),
          title: z.string().optional(),
          startsAt: z.string().optional(),
          price: z.number(),
          vipEnabled: z.boolean(),
          vipWindowStartsAt: z.string().optional(),
          publicWindowStartsAt: z.string(),
          grabEndsAt: z.string(),
          carpoolEndsAt: z.string(),
          carCount: z.number().int().positive().max(20).optional(),
          whitelistUserIds: z.array(z.string()).optional(),
          roles: z.array(z.object({ name: z.string(), summary: z.string() })).min(2)
        })
        .parse(request.body);
      return await runService(store, (service) => service.publishSession(body));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "发布场次失败");
    }
  });

  app.post("/api/workbench/merchant/scripts", async (request, reply) => {
    try {
      const body = z
        .object({
          operatorUserId: z.string(),
          storeId: z.string().min(1).optional(),
          metadata: z.object({
            author: z.string().max(100).optional(),
            releaseFormat: z.string().max(100).optional(),
            tags: z.array(z.string().max(30)).max(12).optional(),
            difficulty: z.array(z.string().max(30)).max(12).optional(),
            audience: z.array(z.string().max(30)).max(12).optional(),
            durationMinutes: z.object({ min: z.number().int().min(1).max(1440), max: z.number().int().min(1).max(1440) }).optional()
          }).optional(),
          title: z.string(),
          cover: z.string().optional(),
          type: z.string(),
          subType: z.string(),
          publisher: z.string(),
          releaseDate: z.string(),
          intro: z.string(),
          detail: z.string(),
          relationshipMap: z.string().optional(),
          characters: z.array(z.object({ name: z.string(), summary: z.string() })).min(2)
        })
        .parse(request.body);
      return await runService(store, (service) => service.createScript(body));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "添加剧本失败");
    }
  });

  app.get("/api/workbench/dm", async (request, reply) => {
    try {
      const { userId } = z.object({ userId: z.string() }).parse(request.query);
      return await runReadService(store, (service) => service.getDmWorkbench(userId));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "DM工作台读取失败");
    }
  });

  app.get("/api/workbench/dm-calendar", async (request, reply) => {
    try {
      const { userId, month, view } = z.object({ userId: z.string(), month: z.string(), view: z.enum(["merchant", "dm"]) }).parse(request.query);
      return await runReadService(store, (service) => service.getDmCalendar(userId, month, view));
    } catch (error) { reply.status(400); return errorMessage(error, "排班日历加载失败"); }
  });

  app.post("/api/workbench/merchant/store-location", async (request, reply) => {
    try {
      const body = z.object({
        operatorUserId: z.string(), storeId: z.string(),
        latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
        address: z.string().trim().min(1).max(500), city: z.string().trim().min(1).max(80)
      }).parse(request.body);
      return await runService(store, (service) => service.saveStoreLocation(body));
    } catch (error) { reply.status(400); return errorMessage(error, "门店位置保存失败"); }
  });

  app.get("/api/workbench/merchant/dm-settings", async (request, reply) => {
    try {
      const { userId } = z.object({ userId: z.string() }).parse(request.query);
      return await runReadService(store, (service) => service.getDmSettings(userId));
    } catch (error) { reply.status(400); return errorMessage(error, "DM 配置加载失败"); }
  });
  app.post("/api/workbench/merchant/dm-settings/store", async (request, reply) => {
    try {
      const body = z.object({ operatorUserId: z.string(), storeId: z.string(),
        noonStartsAt: z.string(), eveningStartsAt: z.string() }).parse(request.body);
      return await runService(store, (service) => service.saveDmStoreSettings(body));
    } catch (error) { reply.status(400); return errorMessage(error, "门店场别设置失败"); }
  });
  app.post("/api/workbench/merchant/dm-settings/script", async (request, reply) => {
    try {
      const body = z.object({ operatorUserId: z.string(), storeId: z.string().min(1).optional(), scriptId: z.string(), durationMinutes: z.number().int().min(600).max(720),
        roles: z.array(z.object({ id: z.string().min(1).max(100), name: z.string().min(1).max(40), summary: z.string().max(500) })).min(1).max(50),
        capabilities: z.array(z.object({ dmId: z.string(), roleIds: z.array(z.string()).max(50) })).max(100) }).parse(request.body);
      return await runService(store, (service) => service.saveDmScriptConfig(body));
    } catch (error) { reply.status(400); return errorMessage(error, "DM 演绎配置保存失败"); }
  });
  app.post("/api/workbench/merchant/dm-settings/plan", async (request, reply) => {
    try {
      const body = z.object({ operatorUserId: z.string(), dmId: z.string(), month: z.string(), maxBookings: z.number().int().min(0).max(1000),
        days: z.array(z.object({ date: z.string(), slots: z.array(z.enum(["noon", "evening"])).max(2) })).max(31) }).parse(request.body);
      return await runService(store, (service) => service.saveDmMonthlyPlan(body));
    } catch (error) { reply.status(400); return errorMessage(error, "DM 排班保存失败"); }
  });
  app.post("/api/workbench/merchant/dm-availability", async (request, reply) => {
    try {
      const body = z.object({ operatorUserId: z.string(), scriptId: z.string(), storeId: z.string(), date: z.string(),
        slot: z.enum(["noon", "evening"]) }).parse(request.body);
      return await runReadService(store, (service) => service.getMerchantDmAvailability(body));
    } catch (error) { reply.status(400); return errorMessage(error, "DM 可用性查询失败"); }
  });
  app.get("/api/car-groups/:id/dm-options", async (request, reply) => {
    try {
      const { id } = z.object({ id: z.string() }).parse(request.params);
      const { userId } = z.object({ userId: z.string() }).parse(request.query);
      return await runReadService(store, (service) => service.getCarDmOptions(id, userId));
    } catch (error) { reply.status(400); return errorMessage(error, "可选 DM 加载失败"); }
  });
  return app;
}
