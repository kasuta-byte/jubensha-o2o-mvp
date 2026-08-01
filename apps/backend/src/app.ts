import fastifyMultipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { resolve } from "node:path";
import { z } from "zod";
import { saveCommunityImage } from "./community-uploads.js";
import { createStateStore } from "./create-store.js";
import { carChannel, chatChannel, communityFeedChannel, communityPostChannel, createConnectionToken, createSubscriptionToken, RealtimeGateway, userChannel, type RealtimeChannel } from "./realtime.js";
import { JubenService } from "./services.js";
import type { StateStore } from "./store.js";

function errorMessage(error: unknown, fallback: string) {
  return { message: error instanceof Error ? error.message : fallback };
}

async function runService<T>(store: StateStore, action: (service: JubenService) => T): Promise<T> {
  const state = await store.load();
  const service = new JubenService(state);
  const result = action(service);
  await store.save(state);
  return result;
}

export async function buildApp() {
  const app = Fastify({ logger: false });
  const store = await createStateStore();
  const realtime = new RealtimeGateway();
  const communityUploadRoot = resolve(process.cwd(), "uploads/community");

  await app.register(fastifyMultipart, { limits: { fileSize: 5 * 1024 * 1024, files: 1, parts: 2 } });
  await app.register(fastifyStatic, { root: communityUploadRoot, prefix: "/uploads/community/", decorateReply: false });

  const publish = (channel: RealtimeChannel, data: { type: string; [key: string]: unknown }) => {
    void realtime.publish(channel, data);
  };

  const publishCommunity = (postId: string | undefined, type: string) => {
    publish(communityFeedChannel(), { type, postId });
    if (postId) publish(communityPostChannel(postId), { type, postId });
  };

  app.addHook("onRequest", async (_request, reply) => {
    reply.header("Access-Control-Allow-Origin", "*");
    reply.header("Access-Control-Allow-Headers", "Content-Type");
    reply.header("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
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
      await runService(store, (service) => service.getProfile(query.userId));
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
      await runService(store, (service) => {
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
          const carGroupId = channel.slice(4);
          const carGroup = service.getCarGroupDetail(carGroupId, query.userId);
          if (!carGroup || !carGroup.currentUserCanEnter) throw new Error("无权订阅该车次");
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

  app.get("/api/community/posts", async (request, reply) => {
    try {
      const query = z
        .object({
          channel: z.enum(["local", "script"]).optional(),
          city: z.string().optional(),
          keyword: z.string().max(80).optional(),
          page: z.coerce.number().int().positive().optional(),
          pageSize: z.coerce.number().int().positive().max(50).optional(),
          userId: z.string().optional()
        })
        .parse(request.query);
      return await runService(store, (service) => service.listCommunityPosts(query));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "社区帖子读取失败");
    }
  });

  app.get("/api/community/posts/:id", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const query = z.object({ userId: z.string().optional() }).parse(request.query);
      return await runService(store, (service) => service.getCommunityPost(params.id, query.userId));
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
          sessionId: z.string().optional()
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
      await runService(store, (service) => service.getProfile(query.userId));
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

  app.get("/api/community/favorites", async (request, reply) => {
    try {
      const query = z.object({ userId: z.string() }).parse(request.query);
      return await runService(store, (service) => service.listCommunityFavorites(query.userId));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "社区收藏读取失败");
    }
  });

  app.get("/api/community/activities", async (request, reply) => {
    try {
      const query = z.object({ userId: z.string() }).parse(request.query);
      return await runService(store, (service) => service.listCommunityActivities(query.userId));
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
      const body = z.object({ username: z.string(), password: z.string() }).parse(request.body);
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
    return runService(store, (service) => service.getHomeFeed(query.userId, query.nowIso));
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
    return runService(store, (service) => service.listSessions(query));
  });

  app.get("/api/sessions/:id", async (request) => {
    const { id } = z.object({ id: z.string() }).parse(request.params);
    const query = z.object({ userId: z.string().optional(), nowIso: z.string().optional() }).parse(request.query);
    return runService(store, (service) => service.getSessionDetail(id, query.userId, query.nowIso));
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

  app.post("/api/sessions/:id/locks", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = z.object({ userId: z.string(), carGroupId: z.string().optional(), roleId: z.string(), nowIso: z.string().optional() }).parse(request.body);
      return await runService(store, (service) => service.lockRole({ sessionId: params.id, ...body }));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "抢车失败");
    }
  });

  app.delete("/api/locks/:id", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const query = z.object({ userId: z.string() }).parse(request.query);
      return await runService(store, (service) => service.releaseLock({ lockId: params.id, userId: query.userId }));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "释放角色失败");
    }
  });

  app.post("/api/orders/:id/pay", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = z.object({ userId: z.string(), nowIso: z.string().optional() }).parse(request.body);
      const result = await runService(store, (service) => service.payOrder({ orderId: params.id, ...body }));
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
      return await runService(store, (service) => service.cancelSession({ sessionId: params.id, ...body }));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "取消场次失败");
    }
  });

  app.get("/api/search", async (request) => {
    const query = z.object({ keyword: z.string().optional(), type: z.enum(["all", "grab", "carpool", "script", "store", "dm"]).optional() }).parse(request.query);
    return runService(store, (service) => service.search(query));
  });

  app.get("/api/scripts/:id", async (request) => {
    const { id } = z.object({ id: z.string() }).parse(request.params);
    return runService(store, (service) => service.getScriptDetail(id));
  });

  app.post("/api/scripts/:id/reviews", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = z.object({ userId: z.string(), rating: z.number(), excerpt: z.string() }).parse(request.body);
      return await runService(store, (service) => service.rateScript({ scriptId: params.id, ...body }));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "评分失败");
    }
  });

  app.get("/api/stores/:id", async (request) => {
    const { id } = z.object({ id: z.string() }).parse(request.params);
    return runService(store, (service) => service.getStoreDetail(id));
  });

  app.get("/api/dms/:id", async (request) => {
    const { id } = z.object({ id: z.string() }).parse(request.params);
    return runService(store, (service) => service.getDmDetail(id));
  });

  app.get("/api/orders/session/:id", async (request) => {
    const { id } = z.object({ id: z.string() }).parse(request.params);
    const query = z.object({ userId: z.string().optional() }).parse(request.query);
    return runService(store, (service) => service.getSessionOrderDetail(id, query.userId));
  });

  app.post("/api/orders", async (request, reply) => {
    try {
      const body = z.object({ sessionId: z.string(), carGroupId: z.string().optional(), userId: z.string(), selectedRoleId: z.string(), nowIso: z.string().optional() }).parse(request.body);
      return await runService(store, (service) => service.lockRole({ sessionId: body.sessionId, carGroupId: body.carGroupId, userId: body.userId, roleId: body.selectedRoleId, nowIso: body.nowIso }));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "下单失败");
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
      return await runService(store, (service) => service.listCarGroupInvitations({ carGroupId: params.id, userId: query.userId }));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "邀请列表读取失败");
    }
  });

  app.get("/api/car-groups/:id/candidates", async (request, reply) => {
    try {
      const params = z.object({ id: z.string() }).parse(request.params);
      const query = z.object({ userId: z.string() }).parse(request.query);
      return await runService(store, (service) => service.listCarGroupCandidates({ carGroupId: params.id, userId: query.userId }));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "候选玩家读取失败");
    }
  });

  app.get("/api/invitations", async (request, reply) => {
    try {
      const query = z.object({ userId: z.string() }).parse(request.query);
      return await runService(store, (service) => service.listMyInvitations(query.userId));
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
      return await runService(store, (service) => service.completeOrder(params.orderId));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "完结失败");
    }
  });

  app.get("/api/chats", async (request) => {
    const { userId } = z.object({ userId: z.string() }).parse(request.query);
    return runService(store, (service) => service.listChats(userId));
  });

  app.get("/api/chats/:chatId", async (request) => {
    const params = z.object({ chatId: z.string() }).parse(request.params);
    const query = z.object({ userId: z.string() }).parse(request.query);
    return runService(store, (service) => service.getChat(params.chatId, query.userId));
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
    return runService(store, (service) => service.getProfile(userId));
  });

  app.get("/api/workbench/merchant", async (request, reply) => {
    try {
      const { userId } = z.object({ userId: z.string() }).parse(request.query);
      return await runService(store, (service) => service.getMerchantWorkbench(userId));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "商家工作台读取失败");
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
          dmId: z.string(),
          title: z.string().optional(),
          startsAt: z.string(),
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
      return await runService(store, (service) => service.getDmWorkbench(userId));
    } catch (error) {
      reply.status(400);
      return errorMessage(error, "DM工作台读取失败");
    }
  });

  return app;
}
