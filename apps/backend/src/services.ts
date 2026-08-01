import type {
  AiChatEntry,
  CarGroup,
  CarGroupView,
  CarGroupRole,
  ChatMemberIdentity,
  ChatThread,
  CommunityActivity,
  CommunityCommentView,
  CommunityPost,
  CommunityPostInput,
  CommunityPostView,
  CreateScriptInput,
  Order,
  PublishSessionInput,
  RateScriptInput,
  RuntimeState,
  SearchType,
  Session,
  SessionReminder,
  SessionStatus,
  SessionView,
  UserProfile
} from "./types.js";

const LOCK_MINUTES = 10;

function clone<T>(value: T): T {
  return structuredClone(value);
}

function compareByDirection(a: number, b: number, direction: "asc" | "desc") {
  return direction === "asc" ? a - b : b - a;
}

function addMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60_000);
}

function isBefore(left: Date, rightIso: string) {
  return left.getTime() < new Date(rightIso).getTime();
}

function isBetween(value: Date, startIso: string, endIso: string) {
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  const current = value.getTime();
  return current >= start && current < end;
}

export class JubenService {
  constructor(private readonly state: RuntimeState) {}

  private now(nowIso?: string) {
    return new Date(nowIso ?? new Date().toISOString());
  }

  private nextId(prefix: string, collectionLength: number) {
    return `${prefix}-${collectionLength + 1}`;
  }

  private findUser(userId: string): UserProfile {
    const user = this.state.users.find((entry) => entry.id === userId);
    if (!user) throw new Error("用户不存在");
    return user;
  }

  private findSession(sessionId: string): Session {
    const session = this.state.sessions.find((entry) => entry.id === sessionId);
    if (!session) throw new Error("场次不存在");
    return session;
  }

  private findOrder(orderId: string): Order {
    const order = this.state.orders.find((entry) => entry.id === orderId);
    if (!order) throw new Error("订单不存在");
    return order;
  }

  private findCarGroup(carGroupId: string): CarGroup {
    const carGroup = this.state.carGroups.find((entry) => entry.id === carGroupId);
    if (!carGroup) throw new Error("车次不存在");
    return carGroup;
  }

  private findCommunityPost(postId: string): CommunityPost {
    const post = this.state.communityPosts.find((entry) => entry.id === postId);
    if (!post) throw new Error("社区帖子不存在");
    return post;
  }

  private communityAuthor(userId: string) {
    const user = this.findUser(userId);
    return {
      id: user.id,
      nickname: user.nickname,
      level: user.level,
      badges: user.badges,
      roles: user.roles,
      activeRole: user.activeRole
    };
  }

  private createCommunityActivity(input: { postId: string; actorUserId: string; type: "comment" | "like"; excerpt: string; commentId?: string }) {
    const post = this.findCommunityPost(input.postId);
    if (post.authorUserId === input.actorUserId) return;
    if (input.type === "like" && this.state.communityActivities.some((activity) =>
      activity.recipientUserId === post.authorUserId
      && activity.actorUserId === input.actorUserId
      && activity.postId === post.id
      && activity.type === "like"
      && !activity.readAt
    )) return;
    const activity: CommunityActivity = {
      id: this.nextId("community-activity", this.state.communityActivities.length),
      recipientUserId: post.authorUserId,
      actorUserId: input.actorUserId,
      postId: post.id,
      commentId: input.commentId,
      type: input.type,
      excerpt: input.excerpt.slice(0, 120),
      createdAt: new Date().toISOString()
    };
    this.state.communityActivities.push(activity);
  }

  private findCarGroupForSession(sessionId: string, carGroupId?: string): CarGroup {
    if (carGroupId) {
      const carGroup = this.findCarGroup(carGroupId);
      if (carGroup.sessionId !== sessionId) throw new Error("车次不属于当前场次");
      return carGroup;
    }
    const fallback = this.state.carGroups.find((entry) => entry.sessionId === sessionId);
    if (!fallback) throw new Error("当前场次没有可用车次");
    return fallback;
  }

  private getCarGroupOrders(carGroupId: string) {
    return this.state.orders.filter((entry) => entry.carGroupId === carGroupId && ["pending_payment", "paid", "completed"].includes(entry.status));
  }

  private getCarGroupReservedUserIds(carGroupId: string) {
    const userIds = new Set(this.getCarGroupOrders(carGroupId).map((entry) => entry.userId));
    for (const invitation of this.state.invitations) {
      if (invitation.carGroupId !== carGroupId || !["pending", "accepted", "fulfilled"].includes(invitation.status)) continue;
      userIds.add(invitation.inviteeUserId);
    }
    return userIds;
  }

  private refreshCarGroupStatus(carGroup: CarGroup, now: Date) {
    if (carGroup.status === "cancelled") return carGroup.status;
    const occupied = this.getCarGroupOrders(carGroup.id).length;
    if (occupied >= carGroup.capacity) {
      carGroup.status = "formed";
      return carGroup.status;
    }
    if (now.getTime() >= new Date(carGroup.grabEndsAt).getTime()) {
      carGroup.status = "carpooling";
      return carGroup.status;
    }
    if (carGroup.leaderUserId) {
      carGroup.status = "private_inviting";
      return carGroup.status;
    }
    carGroup.status = "grabbing";
    return carGroup.status;
  }

  private toCarGroupView(carGroup: CarGroup, userId?: string, nowIso?: string): CarGroupView {
    const now = this.now(nowIso);
    this.refreshCarGroupStatus(carGroup, now);
    const reservedUserIds = this.getCarGroupReservedUserIds(carGroup.id);
    const paidRoleIds = new Set(this.getCarGroupOrders(carGroup.id).filter((entry) => ["paid", "completed"].includes(entry.status)).map((entry) => entry.roleId));
    const lockedRoleIds = new Set(this.state.locks.filter((entry) => entry.sessionId === carGroup.sessionId && entry.status === "locked" && carGroup.roles.some((role) => role.id === entry.roleId)).map((entry) => entry.roleId));
    const roles = carGroup.roles.map((role) => ({
      ...role,
      claimedByOrderId: this.getCarGroupOrders(carGroup.id).find((entry) => entry.roleId === role.id && ["paid", "completed"].includes(entry.status))?.id ?? role.claimedByOrderId,
      lockedByLockId: this.state.locks.find((entry) => entry.roleId === role.id && entry.status === "locked")?.id,
      lockExpiresAt: this.state.locks.find((entry) => entry.roleId === role.id && entry.status === "locked")?.expiresAt
    }));
    const invitation = userId ? this.state.invitations.find((entry) => entry.carGroupId === carGroup.id && entry.inviteeUserId === userId && ["pending", "accepted", "fulfilled"].includes(entry.status)) : undefined;
    const isLeader = !!userId && carGroup.leaderUserId === userId;
    const canEnter = carGroup.status === "carpooling" || isLeader || invitation?.status === "accepted" || invitation?.status === "fulfilled" || (!carGroup.leaderUserId && !!userId);
    return {
      ...carGroup,
      roles,
      remainingSeats: Math.max(0, carGroup.capacity - reservedUserIds.size),
      availableRoleCount: roles.filter((role) => !paidRoleIds.has(role.id) && !lockedRoleIds.has(role.id)).length,
      currentUserCanEnter: canEnter,
      currentUserInvitationStatus: invitation?.status
    };
  }

  private getConfirmedOrders(sessionId: string) {
    return this.state.orders.filter((entry) => entry.sessionId === sessionId && (entry.status === "paid" || entry.status === "completed"));
  }

  private expireLocks(now: Date) {
    for (const lock of this.state.locks) {
      if (lock.status !== "locked") continue;
      if (new Date(lock.expiresAt).getTime() > now.getTime()) continue;

      lock.status = "expired";
      const order = this.state.orders.find((entry) => entry.id === lock.orderId);
      if (order?.status === "pending_payment") {
        order.status = "cancelled";
      }

      const session = this.state.sessions.find((entry) => entry.id === lock.sessionId);
      const carGroup = order?.carGroupId ? this.state.carGroups.find((entry) => entry.id === order.carGroupId) : undefined;
      const role = carGroup?.roles.find((entry) => entry.id === lock.roleId) ?? session?.roles.find((entry) => entry.id === lock.roleId);
      if (role?.lockedByLockId === lock.id) {
        delete role.lockedByLockId;
        delete role.lockExpiresAt;
      }
    }
  }

  private computeSessionStatus(session: Session, now: Date): SessionStatus {
    if (["cancelled", "in_progress", "finished"].includes(session.status)) {
      return session.status;
    }

    const carGroups = this.state.carGroups.filter((entry) => entry.sessionId === session.id);
    const sessionCapacity = carGroups.length ? carGroups.reduce((total, carGroup) => total + carGroup.capacity, 0) : session.roles.length;
    const confirmedCount = this.getConfirmedOrders(session.id).length;
    if (confirmedCount >= sessionCapacity) {
      session.status = "formed";
      return "formed";
    }

    if (session.status === "formed") return "formed";

    if (session.vipEnabled && session.vipWindowStartsAt && isBetween(now, session.vipWindowStartsAt, session.publicWindowStartsAt)) {
      session.status = "vip_grabbing";
      return "vip_grabbing";
    }

    if (isBefore(now, session.publicWindowStartsAt)) {
      session.status = "scheduled";
      return "scheduled";
    }

    if (isBetween(now, session.publicWindowStartsAt, session.grabEndsAt)) {
      session.status = "public_grabbing";
      return "public_grabbing";
    }

    if (isBetween(now, session.grabEndsAt, session.carpoolEndsAt) || now.getTime() >= new Date(session.carpoolEndsAt).getTime()) {
      session.status = "carpooling";
      return "carpooling";
    }

    return session.status;
  }

  private isVipEligible(userId: string, session: Session) {
    return (
      this.state.merchantVips.some((entry) => entry.merchantId === session.merchantId && entry.userId === userId) ||
      this.state.sessionWhitelists.some((entry) => entry.sessionId === session.id && entry.userId === userId)
    );
  }

  private toSessionView(session: Session, userId?: string, nowIso?: string): SessionView {
    const now = this.now(nowIso);
    this.expireLocks(now);
    const status = this.computeSessionStatus(session, now);
    const paidRoleIds = new Set(this.getConfirmedOrders(session.id).map((entry) => entry.roleId));
    const activeLocks = this.state.locks.filter((entry) => entry.sessionId === session.id && entry.status === "locked");

    const roles = session.roles.map((role) => {
      const activeLock = activeLocks.find((entry) => entry.roleId === role.id);
      const confirmedOrder = this.state.orders.find((entry) => entry.sessionId === session.id && entry.roleId === role.id && (entry.status === "paid" || entry.status === "completed"));
      return {
        ...role,
        claimedByOrderId: confirmedOrder?.id ?? role.claimedByOrderId,
        lockedByLockId: activeLock?.id,
        lockExpiresAt: activeLock?.expiresAt
      };
    });

    const carGroupViews = this.state.carGroups
      .filter((entry) => entry.sessionId === session.id)
      .map((entry) => this.toCarGroupView(entry, userId, now.toISOString()));
    const aggregateRemainingSeats = carGroupViews.reduce((total, carGroup) => total + carGroup.remainingSeats, 0);
    const aggregateAvailableRoleCount = carGroupViews.reduce((total, carGroup) => total + carGroup.availableRoleCount, 0);
    const availableRoleCount = carGroupViews.length ? aggregateAvailableRoleCount : roles.filter((role) => !paidRoleIds.has(role.id) && !role.lockedByLockId).length;
    const isVipOnlyNow = status === "vip_grabbing";
    const carGroups = carGroupViews;

    return {
      ...session,
      roles,
      status,
      remainingSeats: carGroups.length ? aggregateRemainingSeats : availableRoleCount,
      availableRoleCount,
      isVipOnlyNow,
      currentUserCanGrab: userId ? this.canUserGrab(session, userId, now, status) : undefined,
      carGroups
    };
  }

  private canUserGrab(session: Session, userId: string, now: Date, status = this.computeSessionStatus(session, now)) {
    if (status === "vip_grabbing") return this.isVipEligible(userId, session);
    return status === "public_grabbing" || status === "carpooling";
  }

  private ensureChat(session: Session): ChatThread {
    let chat = this.state.chats.find((entry) => entry.sessionId === session.id);
    if (!chat) {
      chat = {
        id: `chat-${session.id}`,
        sessionId: session.id,
        title: `${session.title} 群聊`,
        memberIdentities: [],
        messages: [
          {
            id: `msg-${session.id}-welcome`,
            senderUserId: "system",
            senderName: "系统",
            senderIdentityMode: "self",
            content: `${session.title} 已创建群聊，支付成功后自动入群。`,
            sentAt: new Date().toISOString()
          }
        ]
      };
      this.state.chats.push(chat);
    }
    return chat;
  }

  private ensureMerchantOrDmAuthority(user: UserProfile, session: Session) {
    if (user.roles.includes("merchant") && user.merchantId === session.merchantId) return;
    if (user.roles.includes("dm") && user.dmId === session.dmId) return;
    throw new Error("没有管理该场次的权限");
  }

  private ensurePublishTimeOrder(input: PublishSessionInput) {
    const startsAt = new Date(input.startsAt).getTime();
    const publicWindowStartsAt = new Date(input.publicWindowStartsAt).getTime();
    const grabEndsAt = new Date(input.grabEndsAt).getTime();
    const carpoolEndsAt = new Date(input.carpoolEndsAt).getTime();

    if ([startsAt, publicWindowStartsAt, grabEndsAt, carpoolEndsAt].some((value) => Number.isNaN(value))) {
      throw new Error("场次时间格式不正确");
    }
    if (!(publicWindowStartsAt < grabEndsAt && grabEndsAt < carpoolEndsAt && carpoolEndsAt < startsAt)) {
      throw new Error("场次时间顺序不正确");
    }

    if (!input.vipEnabled) return;
    if (!input.vipWindowStartsAt) throw new Error("开启 VIP 首轮时必须设置 VIP 窗口");
    const vipWindowStartsAt = new Date(input.vipWindowStartsAt).getTime();
    if (Number.isNaN(vipWindowStartsAt) || !(vipWindowStartsAt < publicWindowStartsAt)) {
      throw new Error("VIP 窗口必须早于公开抢车窗口");
    }
  }

  passwordLogin(input: { username: string; password: string }) {
    const user = this.state.users.find((entry) => entry.username === input.username && entry.password === input.password);
    if (!user) throw new Error("用户名或密码错误");
    return { token: `dev-token-${user.id}`, user };
  }

  register(input: { username: string; password: string; phone: string; nickname: string }) {
    if (this.state.users.some((entry) => entry.username === input.username)) throw new Error("用户名已存在");
    if (this.state.users.some((entry) => entry.phone === input.phone)) throw new Error("手机号已存在");
    const user: UserProfile = {
      id: this.nextId("user", this.state.users.length),
      username: input.username,
      password: input.password,
      phone: input.phone,
      nickname: input.nickname,
      level: 1,
      city: "广州",
      badges: [],
      roles: ["player"],
      activeRole: "player",
      merchantVipStoreIds: []
    };
    this.state.users.push(user);
    return { token: `dev-token-${user.id}`, user };
  }

  smsLogin(input: { phone: string; code: string }) {
    if (input.code !== "123456") throw new Error("验证码错误");
    const user = this.state.users.find((entry) => entry.phone === input.phone);
    if (!user) throw new Error("手机号未注册");
    return { token: `dev-token-${user.id}`, user };
  }

  publishSession(input: PublishSessionInput) {
    const user = this.findUser(input.operatorUserId);
    if (!user.roles.includes("merchant") || !user.merchantId) throw new Error("不是商家账号");

    const merchant = this.state.merchants.find((entry) => entry.id === user.merchantId);
    if (!merchant) throw new Error("商家不存在");

    const store = this.state.stores.find((entry) => entry.id === input.storeId);
    if (!store) throw new Error("门店不存在");
    if (store.merchantId !== user.merchantId) throw new Error("不能发布其他商家的门店场次");

    const script = this.state.scripts.find((entry) => entry.id === input.scriptId);
    if (!script) throw new Error("剧本不存在");

    const dm = this.state.dms.find((entry) => entry.id === input.dmId);
    if (!dm) throw new Error("DM不存在");
    if (dm.residentStoreId !== store.id) throw new Error("DM 不属于该门店");

    const roles = input.roles.map((role) => ({ name: role.name.trim(), summary: role.summary.trim() })).filter((role) => role.name);
    const carCount = input.carCount ?? 1;
    if (!Number.isInteger(carCount) || carCount < 1 || carCount > 20) throw new Error("carCount must be between 1 and 20");
    if (roles.length < 2) throw new Error("场次至少需要 2 个角色");
    if (roles.length > 12) throw new Error("场次角色数不能超过 12 个");
    if (!Number.isFinite(input.price) || input.price <= 0) throw new Error("价格必须大于 0");
    this.ensurePublishTimeOrder(input);
    const whitelistUserIds = Array.from(new Set(input.whitelistUserIds ?? []));
    for (const userId of whitelistUserIds) {
      this.findUser(userId);
    }

    const sessionId = this.nextId("session", this.state.sessions.length);
    const session: Session = {
      id: sessionId,
      type: input.type ?? "grab",
      merchantId: user.merchantId,
      scriptId: script.id,
      storeId: store.id,
      dmId: dm.id,
      title: input.title?.trim() || `${script.title} 固定场`,
      startsAt: input.startsAt,
      location: store.address,
      city: store.city,
      price: Math.round(input.price),
      popularity: 0,
      distanceKm: store.distanceKm,
      scriptType: script.type,
      scriptPublisher: script.publisher,
      scriptRating: script.rating,
      storeRating: store.rating,
      dmRating: dm.rating,
      yearRank: script.yearRank,
      seasonRank: script.seasonRank,
      status: "scheduled",
      vipEnabled: input.vipEnabled,
      vipWindowStartsAt: input.vipEnabled ? input.vipWindowStartsAt : undefined,
      publicWindowStartsAt: input.publicWindowStartsAt,
      grabEndsAt: input.grabEndsAt,
      carpoolEndsAt: input.carpoolEndsAt,
      roles: roles.map((role, index) => ({
        id: `${sessionId}-role-${index + 1}`,
        name: role.name,
        summary: role.summary
      }))
    };

    this.state.sessions.push(session);
    this.state.carGroups.push(...this.createCarGroups(session, carCount));
    for (const userId of whitelistUserIds) {
      this.state.sessionWhitelists.push({ sessionId: session.id, userId });
    }
    return this.toSessionView(session);
  }

  private createCarGroups(session: Session, carCount: number): CarGroup[] {
    return Array.from({ length: carCount }, (_, carIndex) => {
      const carGroupId = `${session.id}-car-${carIndex + 1}`;
      const roles: CarGroupRole[] = session.roles.map((role) => ({
        ...role,
        id: `${carGroupId}-${role.id}`,
        carGroupId,
        sourceScriptRoleId: role.id,
        claimedByOrderId: undefined,
        lockedByLockId: undefined,
        lockExpiresAt: undefined
      }));

      return {
        id: carGroupId,
        sessionId: session.id,
        carNumber: carIndex + 1,
        capacity: roles.length,
        status: "grabbing",
        grabEndsAt: session.grabEndsAt,
        carpoolEndsAt: session.carpoolEndsAt,
        createdAt: session.startsAt,
        roles
      };
    });
  }

  createScript(input: CreateScriptInput) {
    const operator = this.findUser(input.operatorUserId);
    if (!operator.roles.includes("merchant") || !operator.merchantId) throw new Error("仅商家可添加剧本");
    const title = input.title.trim();
    if (!title) throw new Error("剧本标题不能为空");
    if (input.characters.length < 2) throw new Error("至少需要 2 个角色");

    const scriptId = this.nextId("script", this.state.scripts.length);
    const script = {
      id: scriptId,
      title,
      cover: input.cover?.trim() || "https://images.unsplash.com/photo-1516979187457-637abb4f9353?auto=format&fit=crop&w=800&q=80",
      type: input.type.trim(),
      subType: input.subType.trim(),
      publisher: input.publisher.trim(),
      releaseDate: input.releaseDate,
      rating: 0,
      intro: input.intro.trim(),
      detail: input.detail.trim(),
      yearRank: this.state.scripts.length + 1,
      seasonRank: this.state.scripts.length + 1,
      characters: input.characters.map((character, index) => ({
        id: `${scriptId}-character-${index + 1}`,
        name: character.name.trim(),
        summary: character.summary.trim()
      })),
      relationshipMap: input.relationshipMap?.trim() || "商家暂未填写人物关系图。",
      reviews: []
    };

    this.state.scripts.push(script);
    return script;
  }

  rateScript(input: RateScriptInput) {
    const user = this.findUser(input.userId);
    const script = this.state.scripts.find((entry) => entry.id === input.scriptId);
    if (!script) throw new Error("剧本不存在");
    if (!user.roles.includes("player")) throw new Error("仅玩家可评分");
    if (!Number.isFinite(input.rating) || input.rating < 1 || input.rating > 5) throw new Error("评分必须在 1-5 星之间");

    const existing = script.reviews.find((entry) => entry.userId === input.userId);
    const review = {
      id: existing?.id ?? this.nextId("review", script.reviews.length),
      userId: user.id,
      nickname: user.nickname,
      rating: input.rating,
      excerpt: input.excerpt.trim()
    };

    if (existing) Object.assign(existing, review);
    else script.reviews.push(review);

    const averageStars = script.reviews.reduce((sum, entry) => sum + entry.rating, 0) / script.reviews.length;
    script.rating = Number((averageStars * 2).toFixed(1));
    return this.getScriptDetail(input.scriptId);
  }

  getHomeFeed(userId?: string, nowIso?: string) {
    const city = "广州";
    const sessions = this.state.sessions.map((entry) => this.toSessionView(entry, userId, nowIso));
    const communityHighlights = this.state.communityPosts
      .filter((entry) => entry.city === city)
      .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
      .slice(0, 2)
      .map((entry) => this.toCommunityPostView(entry, userId));
    const communityTopics = Array.from(
      this.state.communityPosts
        .filter((entry) => entry.city === city)
        .flatMap((entry) => entry.topics)
        .reduce((counts, topic) => counts.set(topic, (counts.get(topic) ?? 0) + 1), new Map<string, number>())
        .entries()
    )
      .map(([name, count]) => ({ name, count }))
      .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name))
      .slice(0, 5);
    return {
      hero: {
        city,
        headline: "今晚开车，角色先到先得",
        subheadline: "VIP首轮、普通抢车、缺人拼车和群聊闭环都在一个App内跑通"
      },
      grabSessions: sessions,
      carpoolSessions: sessions.filter((entry) => entry.status === "carpooling"),
      scripts: this.state.scripts,
      stores: this.state.stores,
      dms: this.state.dms,
      communityHighlights,
      communityTopics,
      community: this.state.users.map((entry) => ({
        id: entry.id,
        nickname: entry.nickname,
        level: entry.level,
        badges: entry.badges,
        verifiedRole: entry.activeRole
      }))
    };
  }

  search(query: { keyword?: string; type?: SearchType | "all" }) {
    const keyword = query.keyword?.trim().toLowerCase();
    const match = (value: string) => !keyword || value.toLowerCase().includes(keyword);
    const type = query.type ?? "all";
    const results = [];

    if (type === "all" || type === "grab" || type === "carpool") {
      for (const session of this.state.sessions) {
        if (match(`${session.title} ${session.scriptType} ${session.location}`)) {
          results.push({ id: session.id, type: "grab", title: session.title, subtitle: `${session.location} · ${session.startsAt}` });
        }
      }
    }

    if (type === "all" || type === "script") {
      for (const script of this.state.scripts) {
        if (match(`${script.title} ${script.type} ${script.publisher}`)) {
          results.push({ id: script.id, type: "script", title: script.title, subtitle: `${script.type} · ${script.publisher}` });
        }
      }
    }

    if (type === "all" || type === "store") {
      for (const store of this.state.stores) {
        if (match(`${store.name} ${store.address}`)) {
          results.push({ id: store.id, type: "store", title: store.name, subtitle: `${store.address} · 评分 ${store.rating}` });
        }
      }
    }

    if (type === "all" || type === "dm") {
      for (const dm of this.state.dms) {
        if (match(`${dm.name} ${dm.alias} ${dm.specialties.join(" ")}`)) {
          results.push({ id: dm.id, type: "dm", title: dm.alias, subtitle: `${dm.residentStoreName} · 评分 ${dm.rating}` });
        }
      }
    }

    return results;
  }

  listSessions(input: {
    type?: "grab" | "carpool";
    sort?: "popularity" | "distance" | "scriptRating" | "storeRating" | "dmRating" | "yearRank" | "seasonRank";
    direction?: "asc" | "desc";
    scriptType?: string;
    city?: string;
    userId?: string;
    nowIso?: string;
  }) {
    const direction = input.direction ?? "desc";
    return this.state.sessions
      .map((entry) => this.toSessionView(entry, input.userId, input.nowIso))
      .filter((entry) => {
        if (!input.type) return true;
        if (input.type === "carpool") return entry.status === "carpooling" || entry.type === "carpool";
        return entry.type === "grab" && entry.status !== "carpooling";
      })
      .filter((entry) => !input.scriptType || entry.scriptType === input.scriptType)
      .filter((entry) => !input.city || entry.city === input.city)
      .sort((left, right) => {
        const key = input.sort ?? "popularity";
        if (key === "distance") return compareByDirection(left.distanceKm, right.distanceKm, direction);
        if (key === "scriptRating") return compareByDirection(left.scriptRating, right.scriptRating, direction);
        if (key === "storeRating") return compareByDirection(left.storeRating, right.storeRating, direction);
        if (key === "dmRating") return compareByDirection(left.dmRating, right.dmRating, direction);
        if (key === "yearRank") return compareByDirection(left.yearRank, right.yearRank, direction);
        if (key === "seasonRank") return compareByDirection(left.seasonRank, right.seasonRank, direction);
        return compareByDirection(left.popularity, right.popularity, direction);
      });
  }

  getSessionDetail(sessionId: string, userId?: string, nowIso?: string) {
    const session = this.findSession(sessionId);
    const script = this.state.scripts.find((entry) => entry.id === session.scriptId);
    const store = this.state.stores.find((entry) => entry.id === session.storeId);
    const dm = this.state.dms.find((entry) => entry.id === session.dmId);
    return { ...this.toSessionView(session, userId, nowIso), script, store, dm };
  }

  getSessionOrderDetail(sessionId: string, userId?: string) {
    return this.getSessionDetail(sessionId, userId);
  }

  getCarGroupDetail(carGroupId: string, userId?: string) {
    const carGroup = this.findCarGroup(carGroupId);
    const session = this.findSession(carGroup.sessionId);
    const view = this.toSessionView(session, userId).carGroups.find((entry) => entry.id === carGroupId);
    if (!view) throw new Error("车次不存在");
    return view;
  }

  getScriptDetail(scriptId: string) {
    const script = this.state.scripts.find((entry) => entry.id === scriptId);
    if (!script) throw new Error("剧本不存在");
    return { ...script, nearbySessions: this.state.sessions.filter((entry) => entry.scriptId === scriptId).map((entry) => this.toSessionView(entry)) };
  }

  getStoreDetail(storeId: string) {
    const store = this.state.stores.find((entry) => entry.id === storeId);
    if (!store) throw new Error("店家不存在");
    return {
      ...store,
      sessions: this.state.sessions.filter((entry) => entry.storeId === storeId).map((entry) => this.toSessionView(entry)),
      scripts: this.state.scripts.filter((script) => this.state.sessions.some((session) => session.storeId === storeId && session.scriptId === script.id))
    };
  }

  getDmDetail(dmId: string) {
    const dm = this.state.dms.find((entry) => entry.id === dmId);
    if (!dm) throw new Error("DM 不存在");
    return { ...dm, sessions: this.state.sessions.filter((entry) => entry.dmId === dmId).map((entry) => this.toSessionView(entry)) };
  }

  private toCommunityPostView(post: CommunityPost, userId?: string): CommunityPostView {
    if (userId) this.findUser(userId);
    const session = post.sessionId ? this.findSession(post.sessionId) : undefined;
    return {
      id: post.id,
      author: this.communityAuthor(post.authorUserId),
      channel: post.channel,
      title: post.title,
      body: post.body,
      images: [...post.images],
      topics: [...post.topics],
      city: post.city,
      spoilerLevel: post.spoilerLevel,
      sessionId: post.sessionId,
      session: session && {
        id: session.id,
        title: session.title,
        startsAt: session.startsAt,
        status: session.status,
        city: session.city
      },
      createdAt: post.createdAt,
      updatedAt: post.updatedAt,
      commentsCount: this.state.communityComments.filter((comment) => comment.postId === post.id).length,
      likesCount: this.state.communityLikes.filter((like) => like.postId === post.id).length,
      favoritesCount: this.state.communityFavorites.filter((favorite) => favorite.postId === post.id).length,
      liked: !!userId && this.state.communityLikes.some((like) => like.postId === post.id && like.userId === userId),
      favorited: !!userId && this.state.communityFavorites.some((favorite) => favorite.postId === post.id && favorite.userId === userId),
      reported: !!userId && this.state.communityReports.some((report) => report.postId === post.id && report.reporterUserId === userId)
    };
  }

  private communityCommentView(comment: { id: string; postId: string; authorUserId: string; content: string; createdAt: string }): CommunityCommentView {
    return { ...comment, author: this.communityAuthor(comment.authorUserId) };
  }

  listCommunityPosts(input: { channel?: "local" | "script"; city?: string; keyword?: string; page?: number; pageSize?: number; userId?: string } = {}) {
    if (input.userId) this.findUser(input.userId);
    const page = Math.max(1, Math.floor(input.page ?? 1));
    const pageSize = Math.min(50, Math.max(1, Math.floor(input.pageSize ?? 20)));
    const keyword = input.keyword?.trim().toLocaleLowerCase();
    const posts = this.state.communityPosts
      .filter((post) => !input.channel || post.channel === input.channel)
      .filter((post) => !input.city || post.city === input.city)
      .filter((post) => !keyword || [post.title, post.body, ...post.topics].some((value) => value.toLocaleLowerCase().includes(keyword)))
      .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime());
    const total = posts.length;
    return {
      items: posts.slice((page - 1) * pageSize, page * pageSize).map((post) => this.toCommunityPostView(post, input.userId)),
      page,
      pageSize,
      total,
      hasMore: page * pageSize < total
    };
  }

  getCommunityPost(postId: string, userId?: string) {
    const post = this.findCommunityPost(postId);
    if (userId) this.findUser(userId);
    return {
      post: this.toCommunityPostView(post, userId),
      comments: this.state.communityComments
        .filter((comment) => comment.postId === postId)
        .sort((left, right) => new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime())
        .map((comment) => this.communityCommentView(comment))
    };
  }

  createCommunityPost(input: CommunityPostInput) {
    this.findUser(input.authorUserId);
    const title = input.title.trim();
    const body = input.body.trim();
    const city = input.city.trim();
    if (title.length < 2 || title.length > 60) throw new Error("帖子标题需要 2-60 个字符");
    if (body.length < 10 || body.length > 2000) throw new Error("帖子正文需要 10-2000 个字符");
    if (!city || city.length > 40) throw new Error("城市不能为空且不能超过 40 个字符");
    if (!Array.isArray(input.images) || input.images.length > 9 || input.images.some((image) => typeof image !== "string" || image.length > 500)) {
      throw new Error("帖子最多添加 9 张有效图片");
    }
    if (!Array.isArray(input.topics) || input.topics.length > 5) throw new Error("帖子最多添加 5 个话题");
    const topics = Array.from(new Set(input.topics.map((topic) => topic.trim()).filter(Boolean)));
    if (topics.some((topic) => topic.length > 16)) throw new Error("单个话题不能超过 16 个字符");
    if (!["local", "script"].includes(input.channel)) throw new Error("社区频道无效");
    if (!["no_spoiler", "spoiler"].includes(input.spoilerLevel)) throw new Error("剧透标记无效");
    if (input.sessionId) this.findSession(input.sessionId);

    const now = new Date().toISOString();
    const post: CommunityPost = {
      id: this.nextId("community-post", this.state.communityPosts.length),
      authorUserId: input.authorUserId,
      channel: input.channel,
      title,
      body,
      images: [...input.images],
      topics,
      city,
      spoilerLevel: input.spoilerLevel,
      sessionId: input.sessionId,
      createdAt: now,
      updatedAt: now
    };
    this.state.communityPosts.push(post);
    return this.toCommunityPostView(post, input.authorUserId);
  }

  toggleCommunityLike(postId: string, userId: string) {
    this.findCommunityPost(postId);
    this.findUser(userId);
    const index = this.state.communityLikes.findIndex((like) => like.postId === postId && like.userId === userId);
    if (index >= 0) this.state.communityLikes.splice(index, 1);
    else {
      this.state.communityLikes.push({ postId, userId });
      this.createCommunityActivity({ postId, actorUserId: userId, type: "like", excerpt: "点赞了你的动态" });
    }
    return this.toCommunityPostView(this.findCommunityPost(postId), userId);
  }

  toggleCommunityFavorite(postId: string, userId: string) {
    this.findCommunityPost(postId);
    this.findUser(userId);
    const index = this.state.communityFavorites.findIndex((favorite) => favorite.postId === postId && favorite.userId === userId);
    if (index >= 0) this.state.communityFavorites.splice(index, 1);
    else this.state.communityFavorites.push({ postId, userId });
    return this.toCommunityPostView(this.findCommunityPost(postId), userId);
  }

  listCommunityFavorites(userId: string) {
    this.findUser(userId);
    return this.state.communityFavorites
      .filter((favorite) => favorite.userId === userId)
      .map((favorite) => this.findCommunityPost(favorite.postId))
      .sort((left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime())
      .map((post) => this.toCommunityPostView(post, userId));
  }

  createCommunityComment(postId: string, input: { authorUserId: string; content: string }) {
    const post = this.findCommunityPost(postId);
    this.findUser(input.authorUserId);
    const content = input.content.trim();
    if (!content || content.length > 300) throw new Error("评论需要 1-300 个字符");
    const comment = {
      id: this.nextId("community-comment", this.state.communityComments.length),
      postId,
      authorUserId: input.authorUserId,
      content,
      createdAt: new Date().toISOString()
    };
    this.state.communityComments.push(comment);
    this.createCommunityActivity({ postId, actorUserId: input.authorUserId, type: "comment", commentId: comment.id, excerpt: content });
    return { ...this.communityCommentView(comment), activityRecipientUserId: post.authorUserId };
  }

  listCommunityActivities(userId: string) {
    this.findUser(userId);
    return this.state.communityActivities
      .filter((activity) => activity.recipientUserId === userId)
      .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
      .map((activity) => clone({
        ...activity,
        actor: this.communityAuthor(activity.actorUserId),
        post: { id: this.findCommunityPost(activity.postId).id, title: this.findCommunityPost(activity.postId).title }
      }));
  }

  markCommunityActivitiesRead(input: { userId: string; activityIds?: string[] }) {
    this.findUser(input.userId);
    const selected = input.activityIds ? new Set(input.activityIds) : undefined;
    const now = new Date().toISOString();
    for (const activity of this.state.communityActivities) {
      if (activity.recipientUserId !== input.userId || activity.readAt || (selected && !selected.has(activity.id))) continue;
      activity.readAt = now;
    }
    return this.listCommunityActivities(input.userId);
  }

  reportCommunityPost(postId: string, input: { reporterUserId: string; reason: "spam" | "spoiler" | "harassment" | "other" }) {
    this.findCommunityPost(postId);
    this.findUser(input.reporterUserId);
    if (!["spam", "spoiler", "harassment", "other"].includes(input.reason)) throw new Error("举报原因无效");
    const existing = this.state.communityReports.find((report) => report.postId === postId && report.reporterUserId === input.reporterUserId);
    if (existing) return existing;
    const report = {
      id: this.nextId("community-report", this.state.communityReports.length),
      postId,
      reporterUserId: input.reporterUserId,
      reason: input.reason,
      createdAt: new Date().toISOString()
    };
    this.state.communityReports.push(report);
    return report;
  }

  createReminder(input: { sessionId: string; userId: string; kind: "vip" | "public"; nowIso?: string }) {
    this.findUser(input.userId);
    this.findSession(input.sessionId);
    const existing = this.state.reminders.find((entry) => entry.sessionId === input.sessionId && entry.userId === input.userId && entry.kind === input.kind);
    if (existing) return existing;
    const reminder: SessionReminder = {
      id: this.nextId("reminder", this.state.reminders.length),
      sessionId: input.sessionId,
      userId: input.userId,
      kind: input.kind,
      createdAt: this.now(input.nowIso).toISOString()
    };
    this.state.reminders.push(reminder);
    return reminder;
  }

  lockRole(input: { sessionId: string; carGroupId?: string; userId: string; roleId: string; nowIso?: string }) {
    const user = this.findUser(input.userId);
    const session = this.findSession(input.sessionId);
    const now = this.now(input.nowIso);
    this.expireLocks(now);

    const status = this.computeSessionStatus(session, now);
    if (!this.canUserGrab(session, user.id, now, status)) {
      if (status === "vip_grabbing") throw new Error("当前仅 VIP 可抢，普通开抢倒计时中");
      throw new Error("当前场次未开放抢车");
    }

    const carGroup = this.findCarGroupForSession(session.id, input.carGroupId);
    this.refreshCarGroupStatus(carGroup, now);
    if (carGroup.status === "formed" || carGroup.status === "cancelled") throw new Error("该车次已满或已取消");
    const invitation = this.state.invitations.find((entry) => entry.carGroupId === carGroup.id && entry.inviteeUserId === user.id && ["accepted", "fulfilled"].includes(entry.status));
    if (carGroup.leaderUserId && carGroup.status !== "carpooling" && carGroup.leaderUserId !== user.id && !invitation) {
      throw new Error("该车次仅接受 leader 邀请");
    }

    const hasActiveSeat = this.state.orders.some(
      (entry) =>
        entry.sessionId === session.id &&
        entry.carGroupId === carGroup.id &&
        entry.userId === user.id &&
        (entry.status === "pending_payment" || entry.status === "paid" || entry.status === "completed")
    );
    if (hasActiveSeat) throw new Error("你已在该场次锁定或购买了角色");

    const role = carGroup.roles.find((entry) => entry.id === input.roleId) ?? session.roles.find((entry) => entry.id === input.roleId);
    if (!role) throw new Error("角色不存在");
    const roleTaken = this.state.orders.some(
      (entry) => entry.sessionId === session.id && entry.carGroupId === carGroup.id && entry.roleId === role.id && (entry.status === "pending_payment" || entry.status === "paid" || entry.status === "completed")
    );
    const roleLocked = this.state.locks.some((entry) => entry.sessionId === session.id && entry.roleId === role.id && entry.status === "locked");
    if (roleTaken || roleLocked) throw new Error("角色刚刚被抢走，请重新选择");

    const order: Order = {
      id: this.nextId("order", this.state.orders.length),
      sessionId: session.id,
      carGroupId: carGroup.id,
      userId: user.id,
      roleId: role.id,
      roleName: role.name,
      createdAt: now.toISOString(),
      status: "pending_payment"
    };
    const lock = {
      id: this.nextId("lock", this.state.locks.length),
      sessionId: session.id,
      roleId: role.id,
      userId: user.id,
      orderId: order.id,
      status: "locked" as const,
      expiresAt: addMinutes(now, LOCK_MINUTES).toISOString(),
      createdAt: now.toISOString()
    };

    const carRole = carGroup.roles.find((entry) => entry.id === role.id);
    if (carRole) {
      carRole.lockedByLockId = lock.id;
      carRole.lockExpiresAt = lock.expiresAt;
    }
    this.state.orders.push(order);
    this.state.locks.push(lock);
    return { lock: clone(lock), order: clone(order) };
  }

  releaseLock(input: { lockId: string; userId: string }) {
    const lock = this.state.locks.find((entry) => entry.id === input.lockId && entry.userId === input.userId);
    if (!lock) throw new Error("锁定不存在");
    if (lock.status !== "locked") throw new Error("锁定不可释放");
    lock.status = "released";
    const order = this.findOrder(lock.orderId);
    if (order.status === "pending_payment") order.status = "cancelled";
    const session = this.findSession(lock.sessionId);
    const carGroup = this.state.carGroups.find((entry) => entry.id === this.state.orders.find((order) => order.id === lock.orderId)?.carGroupId);
    const role = carGroup?.roles.find((entry) => entry.id === lock.roleId) ?? session.roles.find((entry) => entry.id === lock.roleId);
    if (role?.lockedByLockId === lock.id) {
      delete role.lockedByLockId;
      delete role.lockExpiresAt;
    }
    return clone(lock);
  }

  createInvitation(input: { carGroupId: string; inviterUserId: string; inviteeUserId: string; nowIso?: string }) {
    const carGroup = this.findCarGroup(input.carGroupId);
    const inviter = this.findUser(input.inviterUserId);
    const invitee = this.findUser(input.inviteeUserId);
    const now = this.now(input.nowIso);
    this.refreshCarGroupStatus(carGroup, now);
    if (carGroup.leaderUserId !== inviter.id) throw new Error("只有本车 leader 可以邀请玩家");
    if (invitee.id === inviter.id) throw new Error("leader 不需要邀请自己");
    if (["carpooling", "formed", "cancelled"].includes(carGroup.status)) throw new Error("当前车次已不在邀请阶段");
    const existing = this.state.invitations.find((entry) => entry.carGroupId === carGroup.id && entry.inviteeUserId === invitee.id && ["pending", "accepted", "fulfilled"].includes(entry.status));
    if (existing) throw new Error("该玩家已经在本车次中");
    const otherCar = this.state.orders.some((entry) => entry.sessionId === this.findSession(carGroup.sessionId).id && entry.userId === invitee.id && ["pending_payment", "paid", "completed"].includes(entry.status));
    if (otherCar) throw new Error("该玩家已经加入同场次其他车次");
    if (this.getCarGroupReservedUserIds(carGroup.id).size >= carGroup.capacity) throw new Error("该车次已满");
    const invitation = {
      id: this.nextId("invitation", this.state.invitations.length),
      carGroupId: carGroup.id,
      inviterUserId: inviter.id,
      inviteeUserId: invitee.id,
      status: "pending" as const,
      reservedAt: now.toISOString(),
      createdAt: now.toISOString()
    };
    this.state.invitations.push(invitation);
    return clone(invitation);
  }

  listCarGroupInvitations(input: { carGroupId: string; userId: string }) {
    const carGroup = this.findCarGroup(input.carGroupId);
    if (carGroup.leaderUserId !== input.userId) throw new Error("只有本车 leader 可以查看邀请");
    return this.state.invitations.filter((entry) => entry.carGroupId === carGroup.id).map((entry) => clone({
      ...entry,
      invitee: this.findUser(entry.inviteeUserId)
    }));
  }

  listCarGroupCandidates(input: { carGroupId: string; userId: string }) {
    const carGroup = this.findCarGroup(input.carGroupId);
    if (carGroup.leaderUserId !== input.userId) throw new Error("只有本车 leader 可以查看候选玩家");
    const session = this.findSession(carGroup.sessionId);
    const occupiedUserIds = new Set(
      this.state.orders
        .filter((entry) => entry.sessionId === session.id && ["pending_payment", "paid", "completed"].includes(entry.status))
        .map((entry) => entry.userId)
    );
    return this.state.users
      .filter((user) => user.id !== input.userId && user.roles.includes("player") && !occupiedUserIds.has(user.id))
      .map((user) => ({ id: user.id, nickname: user.nickname, level: user.level, city: user.city }));
  }

  listMyInvitations(userId: string) {
    this.findUser(userId);
    return this.state.invitations
      .filter((entry) => entry.inviteeUserId === userId && ["pending", "accepted"].includes(entry.status))
      .map((entry) => clone({ invitation: entry, carGroup: this.toCarGroupView(this.findCarGroup(entry.carGroupId), userId) }));
  }

  acceptInvitation(input: { invitationId: string; userId: string; nowIso?: string }) {
    const invitation = this.state.invitations.find((entry) => entry.id === input.invitationId);
    if (!invitation) throw new Error("邀请不存在");
    if (invitation.inviteeUserId !== input.userId) throw new Error("不能接受他人的邀请");
    if (invitation.status !== "pending") throw new Error("邀请当前不可接受");
    const carGroup = this.findCarGroup(invitation.carGroupId);
    const now = this.now(input.nowIso);
    this.refreshCarGroupStatus(carGroup, now);
    if (carGroup.status !== "private_inviting") throw new Error("当前车次已开放拼车或结束邀请");
    invitation.status = "accepted";
    invitation.acceptedAt = now.toISOString();
    return clone(invitation);
  }

  rejectInvitation(input: { invitationId: string; userId: string }) {
    const invitation = this.state.invitations.find((entry) => entry.id === input.invitationId);
    if (!invitation) throw new Error("邀请不存在");
    if (invitation.inviteeUserId !== input.userId) throw new Error("不能拒绝他人的邀请");
    if (invitation.status !== "pending") throw new Error("邀请当前不可拒绝");
    invitation.status = "rejected";
    return clone(invitation);
  }

  revokeInvitation(input: { invitationId: string; userId: string }) {
    const invitation = this.state.invitations.find((entry) => entry.id === input.invitationId);
    if (!invitation) throw new Error("邀请不存在");
    const carGroup = this.findCarGroup(invitation.carGroupId);
    if (carGroup.leaderUserId !== input.userId) throw new Error("只有本车 leader 可以撤回邀请");
    if (invitation.status !== "pending") throw new Error("已接受的邀请不能撤回");
    invitation.status = "revoked";
    return clone(invitation);
  }

  cancelCarGroup(input: { carGroupId: string; operatorUserId: string; nowIso?: string }) {
    const carGroup = this.findCarGroup(input.carGroupId);
    const session = this.findSession(carGroup.sessionId);
    const user = this.findUser(input.operatorUserId);
    this.ensureMerchantOrDmAuthority(user, session);
    const now = this.now(input.nowIso);
    this.refreshCarGroupStatus(carGroup, now);
    if (now.getTime() < new Date(carGroup.carpoolEndsAt).getTime() && carGroup.status !== "formed") throw new Error("拼车截止前不能取消未满车次");
    if (carGroup.status === "formed") throw new Error("已满车次不能取消");
    carGroup.status = "cancelled";
    for (const order of this.state.orders.filter((entry) => entry.carGroupId === carGroup.id)) {
      if (order.status === "paid") order.status = "refund_pending";
      if (order.status === "pending_payment") order.status = "cancelled";
    }
    return this.toCarGroupView(carGroup);
  }

  payOrder(input: { orderId: string; userId: string; nowIso?: string }) {
    const now = this.now(input.nowIso);
    this.expireLocks(now);
    const order = this.findOrder(input.orderId);
    if (order.userId !== input.userId) throw new Error("不能支付他人的订单");
    const lock = this.state.locks.find((entry) => entry.orderId === order.id);
    if (!lock || lock.status === "expired") throw new Error("支付超时，角色已释放");
    if (lock.status !== "locked") throw new Error("订单不可支付");
    if (order.status !== "pending_payment") throw new Error("订单不可支付");
    if (new Date(lock.expiresAt).getTime() < now.getTime()) {
      this.expireLocks(now);
      throw new Error("支付超时，角色已释放");
    }

    const session = this.findSession(order.sessionId);
    const carGroup = order.carGroupId ? this.findCarGroup(order.carGroupId) : undefined;
    lock.status = "confirmed";
    order.status = "paid";
    order.paidAt = now.toISOString();

    const role = carGroup?.roles.find((entry) => entry.id === order.roleId) ?? session.roles.find((entry) => entry.id === order.roleId);
    if (role) {
      role.claimedByOrderId = order.id;
      delete role.lockedByLockId;
      delete role.lockExpiresAt;
    }

    if (carGroup && !carGroup.leaderUserId) {
      carGroup.leaderUserId = order.userId;
      carGroup.status = "private_inviting";
    }
    const invitation = carGroup
      ? this.state.invitations.find((entry) => entry.carGroupId === carGroup.id && entry.inviteeUserId === order.userId && ["accepted", "pending"].includes(entry.status))
      : undefined;
    if (invitation) {
      invitation.status = "fulfilled";
      invitation.orderId = order.id;
      invitation.fulfilledAt = now.toISOString();
    }

    const chat = this.ensureChat(session);
    order.chatId = chat.id;
    const existingMember = chat.memberIdentities.find((entry) => entry.userId === order.userId);
    const identity: ChatMemberIdentity = {
      userId: order.userId,
      orderId: order.id,
      activeMode: "role",
      roleId: order.roleId,
      roleName: order.roleName
    };
    if (!existingMember) chat.memberIdentities.push(identity);

    const user = this.findUser(order.userId);
    chat.messages.push({
      id: this.nextId("msg", chat.messages.length),
      senderUserId: "system",
      senderName: "系统",
      senderIdentityMode: "self",
      content: `${user.nickname} 已支付成功并锁定角色「${order.roleName}」。`,
      sentAt: now.toISOString()
    });

    this.computeSessionStatus(session, now);
    return { order: clone(order), chat: clone(chat) };
  }

  cancelSession(input: { sessionId: string; operatorUserId: string }) {
    const session = this.findSession(input.sessionId);
    const user = this.findUser(input.operatorUserId);
    this.ensureMerchantOrDmAuthority(user, session);
    session.status = "cancelled";
    for (const order of this.state.orders) {
      if (order.sessionId === session.id && order.status === "paid") {
        order.status = "refund_pending";
      }
      if (order.sessionId === session.id && order.status === "pending_payment") {
        order.status = "cancelled";
      }
    }
    return this.toSessionView(session);
  }

  listChats(userId: string) {
    return this.state.chats
      .filter((entry) => entry.memberIdentities.some((member) => member.userId === userId))
      .map((entry) => {
        const member = entry.memberIdentities.find((identity) => identity.userId === userId)!;
        const lastReadAt = member.lastReadAt ? new Date(member.lastReadAt).getTime() : 0;
        return {
          id: entry.id,
          sessionId: entry.sessionId,
          title: entry.title,
          latestMessage: entry.messages[entry.messages.length - 1],
          unreadCount: entry.messages.filter((message) => message.senderUserId !== userId && new Date(message.sentAt).getTime() > lastReadAt).length
        };
      });
  }

  getChat(chatId: string, userId: string) {
    const chat = this.state.chats.find((entry) => entry.id === chatId);
    if (!chat) throw new Error("群聊不存在");
    if (!chat.memberIdentities.some((entry) => entry.userId === userId)) {
      throw new Error("用户不在群聊中");
    }
    const session = this.findSession(chat.sessionId);
    return {
      ...chat,
      session: this.toSessionView(session, userId)
    };
  }

  switchIdentity(input: { chatId: string; userId: string; mode: "self" | "role" }) {
    const chat = this.state.chats.find((entry) => entry.id === input.chatId);
    if (!chat) throw new Error("群聊不存在");
    const identity = chat.memberIdentities.find((entry) => entry.userId === input.userId);
    if (!identity) throw new Error("群成员不存在");
    identity.activeMode = input.mode;
    return identity;
  }

  markChatRead(input: { chatId: string; userId: string }) {
    const chat = this.state.chats.find((entry) => entry.id === input.chatId);
    if (!chat) throw new Error("群聊不存在");
    const identity = chat.memberIdentities.find((entry) => entry.userId === input.userId);
    if (!identity) throw new Error("用户不在群聊中");
    identity.lastReadAt = new Date().toISOString();
    return { chatId: chat.id, userId: identity.userId, lastReadAt: identity.lastReadAt };
  }

  postChatMessage(input: { chatId: string; userId: string; content: string }) {
    const user = this.findUser(input.userId);
    const chat = this.state.chats.find((entry) => entry.id === input.chatId);
    if (!chat) throw new Error("群聊不存在");
    const identity = chat.memberIdentities.find((entry) => entry.userId === input.userId);
    if (!identity) throw new Error("用户不在群聊中");

    const message = {
      id: this.nextId("msg", chat.messages.length),
      senderUserId: user.id,
      senderName: user.nickname,
      senderIdentityMode: identity.activeMode,
      senderRoleName: identity.activeMode === "role" ? identity.roleName : undefined,
      content: input.content,
      sentAt: new Date().toISOString()
    };
    chat.messages.push(message);
    return message;
  }

  completeOrder(orderId: string) {
    const order = this.findOrder(orderId);
    order.status = "completed";
    const aiEntry: AiChatEntry = {
      id: `ai-${order.id}`,
      orderId: order.id,
      roleName: order.roleName,
      prompt: `你可以继续和 ${order.roleName} 的 AI 对话。`
    };
    this.state.aiEntries.push(aiEntry);
    return aiEntry;
  }

  getProfile(userId: string) {
    const user = this.findUser(userId);
    return {
      ...user,
      password: undefined,
      orders: this.state.orders.filter((entry) => entry.userId === userId),
      locks: this.state.locks.filter((entry) => entry.userId === userId),
      reminders: this.state.reminders.filter((entry) => entry.userId === userId),
      chats: this.listChats(userId),
      aiEntries: this.state.aiEntries.filter((entry) => this.state.orders.some((order) => order.id === entry.orderId && order.userId === userId))
    };
  }

  getMerchantWorkbench(userId: string) {
    const user = this.findUser(userId);
    if (!user.roles.includes("merchant") || !user.merchantId) throw new Error("不是商家账号");
    const stores = this.state.stores.filter((entry) => entry.merchantId === user.merchantId);
    const sessions = this.state.sessions.filter((entry) => entry.merchantId === user.merchantId).map((entry) => this.toSessionView(entry));
    return {
      merchant: this.state.merchants.find((entry) => entry.id === user.merchantId),
      stores,
      availablePlayers: this.state.users
        .filter((entry) => entry.roles.includes("player"))
        .map((entry) => ({
          id: entry.id,
          username: entry.username,
          phone: entry.phone,
          nickname: entry.nickname,
          level: entry.level,
          city: entry.city,
          badges: entry.badges,
          roles: entry.roles,
          activeRole: entry.activeRole,
          merchantId: entry.merchantId,
          dmId: entry.dmId,
          merchantVipStoreIds: entry.merchantVipStoreIds
        })),
      vipUsers: this.state.merchantVips
        .filter((entry) => entry.merchantId === user.merchantId)
        .map((entry) => this.state.users.find((userEntry) => userEntry.id === entry.userId))
        .filter(Boolean),
      sessions,
      orders: this.state.orders.filter((entry) => sessions.some((session) => session.id === entry.sessionId))
    };
  }

  getDmWorkbench(userId: string) {
    const user = this.findUser(userId);
    if (!user.roles.includes("dm") || !user.dmId) throw new Error("不是DM账号");
    const sessions = this.state.sessions.filter((entry) => entry.dmId === user.dmId).map((entry) => this.toSessionView(entry));
    return {
      dm: this.state.dms.find((entry) => entry.id === user.dmId),
      sessions,
      orders: this.state.orders.filter((entry) => sessions.some((session) => session.id === entry.sessionId))
    };
  }
}
