import { distanceMeters, normalizeCommunityLocation, validCoordinates, validateNearbyQuery, type NearbyQuery } from './geo.js';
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
  DirectChat,
  DirectMessage,
  DmMonthlyPlan,
  DmScriptConfig,
  DmSlot,
  FriendRequest,
  Order,
  LockRoleInput,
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
import { DmScheduling } from "./dm-scheduling.js";
import { MerchantMemberships } from "./merchant-memberships.js";
import { getScriptMetadata } from "./qian-dao-scripts.js";
import { normalizeScriptMetadata } from "./script-metadata.js";
import { getScriptRankings, type ScriptRankingQuery } from "./script-rankings.js";
import { suggestFriends } from "./friend-suggestions.js";
import { registrationLookup } from "./registrations.js";
import { availableDrops, canReceiveDrop, canWatchPublicDrop, checkDropCapacity, dropAudience, hasSeat, withinDropPeriod, type DropRequest } from "./car-drops.js";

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
  private readonly dmScheduling: DmScheduling;
  readonly merchantMemberships: MerchantMemberships;

  constructor(private readonly state: RuntimeState) {
    this.dmScheduling = new DmScheduling(state);
    this.merchantMemberships = new MerchantMemberships(state);
  }

  private now(nowIso?: string) {
    return new Date(nowIso ?? new Date().toISOString());
  }

  private nextId(prefix: string, collectionLength: number) {
    const collections: Record<string, Array<{ id: string }>> = {
      "community-activity": this.state.communityActivities,
      "community-comment": this.state.communityComments,
      "community-post": this.state.communityPosts,
      "community-report": this.state.communityReports,
      "direct-chat": this.state.directChats,
      "direct-message": this.state.directChats.flatMap((chat) => chat.messages),
      "friend-request": this.state.friendRequests,
      friendship: this.state.friendships,
      invitation: this.state.invitations,
      lock: this.state.locks,
      msg: this.state.chats.flatMap((chat) => chat.messages),
      order: this.state.orders,
      reminder: this.state.reminders,
      review: this.state.scripts.flatMap((script) => script.reviews),
      script: this.state.scripts,
      session: this.state.sessions,
      "user-block": this.state.userBlocks,
      user: this.state.users
    };
    const maxId = (collections[prefix] ?? []).reduce((max, entry) => {
      const match = entry.id.match(new RegExp(`^${prefix}-(\\d+)$`));
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0);
    return `${prefix}-${Math.max(collectionLength, maxId) + 1}`;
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
      this.releaseUnpaidInvitations(carGroup.id);
      carGroup.status = "carpooling";
      return carGroup.status;
    }
    if (carGroup.leaderUserId && carGroup.accessMode !== "public") {
      carGroup.status = "private_inviting";
      return carGroup.status;
    }
    carGroup.status = "grabbing";
    return carGroup.status;
  }

  private canViewCar(car: CarGroup, session: Session, userId?: string) {
    if (canReceiveDrop(car, userId)) return true;
    const user = userId && this.state.users.find(entry => entry.id === userId);
    if (!user) return false;
    return (user.roles.includes("merchant") && user.merchantId === session.merchantId) ||
      (user.roles.includes("dm") && !!user.dmId && this.dmScheduling.activeCarBooking(car.id)?.dmId === user.dmId);
  }

  private toCarGroupView(carGroup: CarGroup, userId?: string, nowIso?: string): CarGroupView {
    const session = this.findSession(carGroup.sessionId);
    const now = session.dmSelectionMode === "leader" ? new Date() : this.now(nowIso);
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
    const dmBooking = this.dmScheduling.activeCarBooking(carGroup.id);
    const canEnter = canReceiveDrop(carGroup, userId) && now.getTime() < Date.parse(carGroup.carpoolEndsAt) && carGroup.status !== "cancelled" && carGroup.status !== "formed" &&
      (carGroup.accessMode === "public" || carGroup.status === "carpooling" || isLeader || invitation?.status === "accepted" || invitation?.status === "fulfilled" || (!carGroup.leaderUserId && !!userId));
    const { dropRecipientIds: _privateAudience, ...visibleCar } = carGroup;
    return {
      ...visibleCar,
      roles,
      remainingSeats: Math.max(0, carGroup.capacity - reservedUserIds.size),
      availableRoleCount: roles.filter((role) => !paidRoleIds.has(role.id) && !lockedRoleIds.has(role.id)).length,
      currentUserCanEnter: canEnter,
      currentUserInvitationStatus: invitation?.status,
      dmBooking: dmBooking ? { ...dmBooking, dmName: this.state.dms.find((entry) => entry.id === dmBooking.dmId)?.name ?? "DM" } : undefined
    };
  }

  private getConfirmedOrders(sessionId: string) {
    return this.state.orders.filter((entry) => entry.sessionId === sessionId && (entry.status === "paid" || entry.status === "completed"));
  }

  private expireLocks(now: Date) {
    for (const lock of this.state.locks) {
      if (lock.status !== "locked") continue;
      const session = this.state.sessions.find((entry) => entry.id === lock.sessionId);
      const lockNow = session?.dmSelectionMode === "leader" ? new Date() : now;
      if (new Date(lock.expiresAt).getTime() > lockNow.getTime()) continue;

      lock.status = "expired";
      this.dmScheduling.releaseOrder(lock.orderId);
      const order = this.state.orders.find((entry) => entry.id === lock.orderId);
      if (order?.status === "pending_payment") {
        order.status = "cancelled";
      }

      const carGroup = order?.carGroupId ? this.state.carGroups.find((entry) => entry.id === order.carGroupId) : undefined;
      const role = carGroup?.roles.find((entry) => entry.id === lock.roleId) ?? session?.roles.find((entry) => entry.id === lock.roleId);
      if (role?.lockedByLockId === lock.id) {
        delete role.lockedByLockId;
        delete role.lockExpiresAt;
      }
    }
  }

  private computeSessionStatus(session: Session, now: Date): SessionView["status"] {
    if (["draft", "cancelled", "finished"].includes(session.status)) {
      return session.status;
    }
    const startedAt = Date.parse(session.startsAt);
    const endsAt = Date.parse(session.endsAt || addMinutes(new Date(startedAt), session.durationMinutes ?? 720).toISOString());
    if (now.getTime() >= endsAt) return "finished";
    if (session.status === "in_progress" || now.getTime() >= startedAt) return "in_progress";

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

    if (now.getTime() >= Date.parse(session.carpoolEndsAt)) return "registration_closed";
    if (isBetween(now, session.grabEndsAt, session.carpoolEndsAt)) {
      session.status = "carpooling";
      return "carpooling";
    }

    return session.status;
  }

  private isVipEligible(userId: string, session: Session) {
    return (
      this.merchantMemberships.canAccessVipWindow(userId, session.storeId) ||
      this.state.sessionWhitelists.some((entry) => entry.sessionId === session.id && entry.userId === userId)
    );
  }

  private toSessionView(session: Session, userId?: string, nowIso?: string): SessionView {
    const now = session.dmSelectionMode === "leader" ? new Date() : this.now(nowIso);
    this.expireLocks(now);
    let status = this.computeSessionStatus(session, now);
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

    const sessionCars = this.state.carGroups.filter(car => car.sessionId === session.id);
    const carGroupViews = sessionCars
      .filter(car => this.canViewCar(car, session, userId))
      .map((entry) => this.toCarGroupView(entry, userId, now.toISOString()));
    if (sessionCars.length !== carGroupViews.length && ["public_grabbing", "carpooling"].includes(status) &&
        carGroupViews.every(car => car.status === "formed" || car.status === "cancelled")) status = "formed";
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

  private ensureChat(session: Session, car?: CarGroup): ChatThread {
    // Ordinary cars keep their existing session chat. Each restricted car has a separate audience.
    const carGroupId = car?.dropScope === "targeted" ? car.id : undefined;
    let chat = this.state.chats.find(entry => entry.sessionId === session.id && entry.carGroupId === carGroupId);
    if (!chat) {
      const key = carGroupId || session.id;
      chat = {
        id: `chat-${key}`,
        sessionId: session.id,
        ...(carGroupId ? { carGroupId } : {}),
        title: carGroupId ? `${session.title} · ${car?.carNumber} 号车群聊` : `${session.title} 群聊`,
        memberIdentities: [],
        messages: [
          {
            id: `msg-${key}-welcome`,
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
    if (session.dmSelectionMode !== "leader" && user.roles.includes("dm") && user.dmId && user.dmId === session.dmId) return;
    throw new Error("没有管理该场次的权限");
  }

  private ensurePublishTimeOrder(input: PublishSessionInput & { startsAt: string }) {
    const startsAt = new Date(input.startsAt).getTime();
    const publicWindowStartsAt = new Date(input.publicWindowStartsAt).getTime();
    const grabEndsAt = new Date(input.grabEndsAt).getTime();
    const carpoolEndsAt = new Date(input.carpoolEndsAt).getTime();

    if ([startsAt, publicWindowStartsAt, grabEndsAt, carpoolEndsAt].some((value) => Number.isNaN(value))) {
      throw new Error("场次时间格式不正确");
    }
    if (startsAt - Date.now() < 15 * 60 * 1000) {
      throw new Error("开场时间至少需要晚于当前时间 15 分钟");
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

    const leaderMode = input.dmSelectionMode === "leader";
    const dm = leaderMode ? undefined : this.state.dms.find((entry) => entry.id === input.dmId);
    if (!leaderMode && !dm) throw new Error("DM不存在");
    if (dm && dm.residentStoreId !== store.id) throw new Error("DM 不属于该门店");

    const roles = input.roles.map((role) => ({ name: role.name.trim(), summary: role.summary.trim() })).filter((role) => role.name);
    const carCount = input.carCount ?? 1;
    if (!Number.isInteger(carCount) || carCount < 1 || carCount > 20) throw new Error("carCount must be between 1 and 20");
    if (roles.length < 2) throw new Error("场次至少需要 2 个角色");
    if (roles.length > 12) throw new Error("场次角色数不能超过 12 个");
    if (!Number.isFinite(input.price) || input.price <= 0) throw new Error("价格必须大于 0");
    const options = leaderMode ? this.dmScheduling.merchantOptions({ operatorUserId: input.operatorUserId, scriptId: input.scriptId, storeId: input.storeId, date: input.date ?? "", slot: input.slot as DmSlot }) : undefined;
    const startsAt = options?.startsAt ?? input.startsAt;
    if (!startsAt) throw new Error("请选择开场时间");
    if (leaderMode) {
      if (input.dmId) throw new Error("首位买家选择DM的场次不能预先指定固定DM");
      const candidates = input.dmCandidateIds ?? [];
      if (!candidates.length || new Set(candidates).size !== candidates.length) throw new Error("请选择不重复的候选DM");
      if (candidates.some((id) => !options!.candidates.some((entry) => entry.dmId === id))) throw new Error("候选DM必须属于该门店且已配置本剧本演绎角色");
      const unavailable = options!.candidates.find((entry) => candidates.includes(entry.dmId) && !entry.available);
      if (unavailable) throw new Error(`候选DM「${unavailable.name}」不可预约：${unavailable.reason ?? "当前不可用"}`);
      if (options!.candidates.filter((entry) => candidates.includes(entry.dmId) && entry.available).length < carCount) throw new Error("可用候选DM人数不足以覆盖发布车次数");
    }
    this.ensurePublishTimeOrder({ ...input, startsAt });
    if (dm) this.dmScheduling.assertIntervalAvailable({ dmId: dm.id, startsAt, endsAt: addMinutes(new Date(startsAt), 720).toISOString() });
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
      dmId: dm?.id,
      ...(leaderMode ? { dmSelectionMode: "leader" as const, dmCandidateIds: [...input.dmCandidateIds!], durationMinutes: options!.durationMinutes, slot: input.slot, endsAt: options!.endsAt } : {}),
      title: input.title?.trim() || `${script.title} 固定场`,
      startsAt,
      location: store.address,
      city: store.city,
      price: Math.round(input.price),
      popularity: 0,
      distanceKm: store.distanceKm,
      scriptType: script.type,
      scriptPublisher: script.publisher,
      scriptRating: script.rating,
      storeRating: store.rating,
      dmRating: dm?.rating ?? 0,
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

  private createCarGroups(session: Session, carCount: number, previousNumber = 0): CarGroup[] {
    return Array.from({ length: carCount }, (_, carIndex) => {
      const carNumber = previousNumber + carIndex + 1;
      const carGroupId = `${session.id}-car-${carNumber}`;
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
        carNumber,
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
    const ownStores = this.state.stores.filter((store) => store.merchantId === operator.merchantId);
    if (input.storeId && !ownStores.some((store) => store.id === input.storeId)) throw new Error("请选择当前商家所属的门店");

    const scriptId = this.nextId("script", this.state.scripts.length);
    const script = {
      id: scriptId,
      storeId: input.storeId || (ownStores.length === 1 ? ownStores[0].id : undefined),
      metadata: normalizeScriptMetadata(input.metadata),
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
      excerpt: input.excerpt.trim(),
      ...(input.spoilerLevel ? { spoilerLevel: input.spoilerLevel } : {})
    };

    if (existing) Object.assign(existing, review);
    else script.reviews.push(review);

    const averageStars = script.reviews.reduce((sum, entry) => sum + entry.rating, 0) / script.reviews.length;
    script.rating = Number((averageStars * 2).toFixed(1));
    return this.getScriptDetail(input.scriptId, input.userId);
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

  search(query: { keyword?: string; type?: SearchType | "all"; availableOnly?: boolean; nowIso?: string; userId?: string }) {
    const keyword = query.keyword?.trim().toLowerCase();
    const match = (value: string) => !keyword || value.toLowerCase().includes(keyword);
    const type = query.type ?? "all";
    const results = [];

    if (type === "all" || type === "grab" || type === "carpool" || type === "session") {
      const player = this.state.users.find(user => user.id === query.userId && user.roles.includes("player"));
      const now = new Date();
      for (const session of this.state.sessions) {
        const sessionView = this.toSessionView(session, query.userId, query.nowIso);
        if (sessionView.status === "draft") continue;
        const store = this.state.stores.find(entry => entry.id === session.storeId);
        const script = this.state.scripts.find(entry => entry.id === session.scriptId);
        const resultType = type === "all" ? sessionView.type : sessionView.status === "carpooling" ? "carpool" : sessionView.type;
        const matchesRequestedType = type === "session" || type === "all"
          ? true
          : type === "carpool"
            ? resultType === "carpool"
            : sessionView.type === "grab" && sessionView.status !== "carpooling";
        const isAvailable = sessionView.remainingSeats > 0 && sessionView.currentUserCanGrab !== false && ["vip_grabbing", "public_grabbing", "carpooling"].includes(sessionView.status || "");
        if (matchesRequestedType && (!query.availableOnly || isAvailable) && match(`${session.title} ${script?.title || ""} ${session.scriptType} ${store?.name || ""} ${session.location} ${session.city}`)) {
          const booked = !!query.userId && hasSeat(this.state, session.id, query.userId);
          const canReceive = !!player && !booked && withinDropPeriod(sessionView, now);
          const dropWatching = canReceive && this.state.reminders.some(r => r.kind === "drop" && r.sessionId === session.id && r.userId === query.userId);
          results.push({
            id: session.id,
            type: resultType,
            title: session.title,
            subtitle: `${resultType === "grab" ? "抢车" : "拼车"} · ${sessionView.status === "carpooling" ? "拼车补位" : isAvailable ? "可报名" : "暂不可报名"} · ${session.location} · 剩余 ${sessionView.availableRoleCount}`,
            sessionType: resultType,
            status: sessionView.status,
            startsAt: sessionView.startsAt,
            endsAt: sessionView.endsAt,
            carpoolEndsAt: sessionView.carpoolEndsAt,
            publicWindowStartsAt: sessionView.publicWindowStartsAt,
            city: sessionView.city,
            price: sessionView.price,
            scriptId: session.scriptId,
            storeId: session.storeId,
            storeName: store?.name,
            address: session.location,
            scriptType: session.scriptType,
            scriptTags: [session.scriptType, ...(script?.metadata?.tags || [])],
            currentUserCanGrab: sessionView.currentUserCanGrab,
            booked,
            canWatchDrops: canReceive && (dropWatching || canWatchPublicDrop(sessionView)),
            dropWatching,
            drop: canReceive ? availableDrops(this.dmScheduling, sessionView, now)[0] : undefined,
            remainingSeats: sessionView.remainingSeats,
            availableRoleCount: sessionView.availableRoleCount
          });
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
        if (match(`${store.name} ${store.address} ${store.city}`)) {
          results.push({ id: store.id, type: "store", title: store.name, city: store.city, subtitle: `${store.address} · 评分 ${store.rating}` });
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

  getScriptRankings(query: ScriptRankingQuery) {
    return getScriptRankings(this.state, query);
  }

  listScripts(input: { keyword?: string; type?: string; page?: number; pageSize?: number }) {
    const keyword = input.keyword?.trim().toLowerCase();
    const type = input.type?.trim();
    const page = Math.max(1, input.page ?? 1);
    const pageSize = Math.min(24, Math.max(1, input.pageSize ?? 8));
    const matches = this.state.scripts
      .map((script) => ({ ...script, metadata: getScriptMetadata(script) }))
      .filter(({ title, type: primaryType, subType, publisher, intro, metadata }) => {
        const searchable = [title, primaryType, subType, publisher, intro, metadata?.author, metadata?.releaseFormat, ...(metadata?.tags ?? []), ...(metadata?.difficulty ?? []), ...(metadata?.audience ?? [])].join(" ").toLowerCase();
        return (!keyword || searchable.includes(keyword)) && (!type || primaryType === type || subType.includes(type) || metadata?.tags?.includes(type));
      })
      .sort((left, right) => right.rating - left.rating || left.title.localeCompare(right.title))
      .map((script) => ({
        id: script.id,
        title: script.title,
        cover: script.cover,
        type: script.type,
        subType: script.subType,
        publisher: script.publisher,
        metadata: script.metadata,
        rating: script.rating,
        intro: script.intro
      }));
    const start = (page - 1) * pageSize;
    return {
      items: matches.slice(start, start + pageSize),
      total: matches.length,
      page,
      pageSize,
      hasMore: start + pageSize < matches.length
    };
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

  canSubscribeToCar(carGroupId: string, userId: string) {
    const user = this.findUser(userId);
    const car = this.getCarGroupDetail(carGroupId, userId);
    const session = this.findSession(car.sessionId);
    return car.currentUserCanEnter || car.leaderUserId === userId ||
      (user.roles.includes("merchant") && user.merchantId === session.merchantId) ||
      this.getCarGroupOrders(carGroupId).some(order => order.userId === userId);
  }

  getScriptDetail(scriptId: string, userId?: string) {
    const script = this.state.scripts.find((entry) => entry.id === scriptId);
    if (!script) throw new Error("剧本不存在");
    const sessions = this.state.sessions.filter((entry) => entry.scriptId === scriptId);
    const sessionIds = new Set(sessions.map((session) => session.id));
    const newestFirst = (left: { createdAt: string; id: string }, right: { createdAt: string; id: string }) =>
      new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime() || left.id.localeCompare(right.id);
    const posts = this.state.communityPosts
      .filter((post) => post.scriptId === scriptId || (!post.scriptId && post.sessionId && sessionIds.has(post.sessionId)))
      .map((post) => {
        const { id, author, title, spoilerLevel, createdAt, commentsCount, likesCount } = this.toCommunityPostView(post);
        return { id, title: spoilerLevel === "spoiler" ? undefined : title, nickname: author.nickname, spoilerLevel, createdAt, commentsCount, likesCount };
      })
      .sort(newestFirst);
    const hotPosts = posts.filter((post) => post.likesCount + post.commentsCount > 0)
      .sort((left, right) => right.likesCount + right.commentsCount - left.likesCount - left.commentsCount || newestFirst(left, right))
      .slice(0, 3);
    const hotIds = new Set(hotPosts.map((post) => post.id));
    return {
      ...script,
      metadata: getScriptMetadata(script),
      nearbySessions: sessions.map((entry) => this.toSessionView(entry, userId)),
      hotPosts,
      discussionPosts: posts.filter((post) => !hotIds.has(post.id))
    };
  }

  saveStoreLocation(input: { operatorUserId: string; storeId: string; latitude: number; longitude: number; address: string; city: string }) {
    const user = this.findUser(input.operatorUserId);
    if (!user.roles.includes("merchant") || !user.merchantId) throw new Error("仅商家可设置门店位置");
    const store = this.state.stores.find((entry) => entry.id === input.storeId);
    if (!store) throw new Error("门店不存在");
    if (store.merchantId !== user.merchantId) throw new Error("不能修改其他商家的门店位置");
    if (!validCoordinates(input.latitude, input.longitude)) {
      throw new Error("门店坐标无效，请选择有效的 GCJ-02 位置");
    }
    const address = typeof input.address === "string" ? input.address.trim() : "";
    const city = typeof input.city === "string" ? input.city.trim() : "";
    if (!address || address.length > 500 || !city || city.length > 80) throw new Error("门店地址和城市不能为空，地址最多 500 字、城市最多 80 字");
    Object.assign(store, { latitude: input.latitude, longitude: input.longitude, address, city });
    return this.getStoreDetail(store.id, input.operatorUserId);
  }

  getStoreDetail(storeId: string, userId?: string) {
    const store = this.state.stores.find((entry) => entry.id === storeId);
    if (!store) throw new Error("店家不存在");
    const sessions = this.state.sessions.filter((entry) => entry.storeId === storeId);
    const scriptIds = new Set(sessions.map((session) => session.scriptId));
    const onlyStore = this.state.stores.filter((entry) => entry.merchantId === store.merchantId).length === 1;
    const configuredIds = new Set(onlyStore ? this.state.dmScriptConfigs.filter((config) => config.merchantId === store.merchantId).map((config) => config.scriptId) : []);
    return {
      ...store,
      sessions: sessions.map((entry) => this.toSessionView(entry, userId)),
      scripts: this.state.scripts.filter((script) => script.storeId === storeId || scriptIds.has(script.id) || (!script.storeId && configuredIds.has(script.id)))
    };
  }

  listNearbyStores(input: NearbyQuery & { userId?: string; page?: number; pageSize?: number }) {
    const origin = validateNearbyQuery(input, true)!;
    const page = Math.max(1, Math.floor(input.page ?? 1));
    const pageSize = Math.min(50, Math.max(1, Math.floor(input.pageSize ?? 20)));
    const stores = this.state.stores
      .filter((store) => validCoordinates(store.latitude, store.longitude))
      .map((store) => ({ store, distance: distanceMeters(origin.latitude, origin.longitude, store.latitude!, store.longitude!) }))
      .filter((item) => item.distance <= origin.radiusMeters)
      .sort((a, b) => a.distance - b.distance || a.store.id.localeCompare(b.store.id));
    return { items: stores.slice((page - 1) * pageSize, page * pageSize).map(({ store, distance }) => ({ ...this.getStoreDetail(store.id, input.userId), distanceMeters: distance })), total: stores.length, page, pageSize, hasMore: page * pageSize < stores.length };
  }

  listCommunityCities() {
    return [...new Set([...this.state.communityPosts, ...this.state.stores].map((entry) => entry.city.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  }

  getDmDetail(dmId: string, userId?: string) {
    const dm = this.state.dms.find((entry) => entry.id === dmId);
    if (!dm) throw new Error("DM 不存在");
    return { ...dm, sessions: this.state.sessions.filter((entry) => entry.dmId === dmId).map((entry) => this.toSessionView(entry, userId)) };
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
      location: post.location ? { ...post.location } : undefined,
      spoilerLevel: post.spoilerLevel,
      sessionId: post.sessionId,
      scriptId: post.scriptId ?? session?.scriptId,
      session: session && {
        id: session.id,
        title: session.title,
        startsAt: session.startsAt,
        status: this.computeSessionStatus(session, new Date()),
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

  listCommunityPosts(input: NearbyQuery & { channel?: "local" | "script"; city?: string; keyword?: string; page?: number; pageSize?: number; userId?: string } = {}) {
    const origin = validateNearbyQuery(input);
    if (input.userId) this.findUser(input.userId);
    const page = Math.max(1, Math.floor(input.page ?? 1));
    const pageSize = Math.min(50, Math.max(1, Math.floor(input.pageSize ?? 20)));
    const keyword = input.keyword?.trim().toLocaleLowerCase();
    const posts = this.state.communityPosts
      .filter((post) => !input.channel || post.channel === input.channel)
      .filter((post) => !input.city || post.city === input.city)
      .filter((post) => !keyword || [post.title, post.body, ...post.topics].some((value) => value.toLocaleLowerCase().includes(keyword)))
      .filter((post) => !origin || (post.location && validCoordinates(post.location.latitude, post.location.longitude)))
      .map((post) => ({ post, distance: origin ? distanceMeters(origin.latitude, origin.longitude, post.location!.latitude, post.location!.longitude) : undefined }))
      .filter((item) => !origin || item.distance! <= origin.radiusMeters)
      .sort((left, right) => (input.sort === 'distance' ? left.distance! - right.distance! : 0) || new Date(right.post.createdAt).getTime() - new Date(left.post.createdAt).getTime() || left.post.id.localeCompare(right.post.id));
    const total = posts.length;
    return {
      items: posts.slice((page - 1) * pageSize, page * pageSize).map(({ post, distance }) => ({ ...this.toCommunityPostView(post, input.userId), ...(origin ? { distanceMeters: distance } : {}) })),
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
    const location = normalizeCommunityLocation(input.location);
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
    const session = input.sessionId ? this.findSession(input.sessionId) : undefined;
    if (input.scriptId && !this.state.scripts.some((script) => script.id === input.scriptId)) throw new Error("剧本不存在");
    if (input.scriptId && session && session.scriptId !== input.scriptId) throw new Error("关联剧本和场次须属于同一剧本");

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
      scriptId: input.scriptId ?? session?.scriptId,
      location,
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

  listMyCommunityActivity(input: { userId: string; kind: "posts" | "likes" | "comments"; keyword?: string; page: number }) {
    this.findUser(input.userId);
    const keyword = input.keyword?.toLowerCase();
    const postsById = new Map(this.state.communityPosts.map((post) => [post.id, post]));
    let entries: Array<{ id: string; postId: string; createdAt?: string; comment?: string }>;
    if (input.kind === "posts") {
      entries = this.state.communityPosts
        .filter((post) => post.authorUserId === input.userId)
        .map((post) => ({ id: post.id, postId: post.id, createdAt: post.createdAt }));
    } else if (input.kind === "likes") {
      entries = this.state.communityLikes
        .filter((like) => like.userId === input.userId)
        .map((like) => ({ id: like.postId, postId: like.postId }));
    } else {
      entries = this.state.communityComments
        .filter((comment) => comment.authorUserId === input.userId)
        .map((comment) => ({ id: comment.id, postId: comment.postId, createdAt: comment.createdAt, comment: comment.content }));
    }

    const matching = entries.flatMap(({ id, postId, createdAt, comment }) => {
      const post = postsById.get(postId);
      if (!post) return [];
      const author = this.communityAuthor(post.authorUserId);
      const searchable = [post.title, post.city, author.nickname, ...post.topics, comment ?? ""];
      if (keyword && !searchable.some((value) => value.toLowerCase().includes(keyword))) return [];
      return [{ id, createdAt, comment, sortTime: createdAt ?? post.updatedAt,
        post: { id: post.id, title: post.title, channel: post.channel, city: post.city, author } }];
    }).sort((left, right) => Date.parse(right.sortTime) - Date.parse(left.sortTime) || left.id.localeCompare(right.id));

    const pageSize = 20;
    const start = (input.page - 1) * pageSize;
    const items = matching.slice(start, start + pageSize).map(({ sortTime, ...item }) => item);
    return { items, page: input.page, pageSize, total: matching.length, hasMore: start + pageSize < matching.length };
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

  setDropWatch(input: { sessionId: string; userId: string; enabled: boolean }) {
    const user = this.findUser(input.userId);
    const session = this.findSession(input.sessionId);
    if (!input.enabled) {
      this.state.reminders = this.state.reminders.filter(r => r.kind !== "drop" || r.sessionId !== session.id || r.userId !== user.id);
      return { enabled: false };
    }
    const now = new Date();
    this.expireLocks(now);
    if (!user.roles.includes("player") || !withinDropPeriod(session, now)) throw new Error("本场次暂不支持蹲守或报名已截止");
    if (hasSeat(this.state, session.id, user.id)) throw new Error("你已在该场次锁定或购买了角色");
    if (this.state.reminders.some(r => r.kind === "drop" && r.userId === user.id && r.sessionId === session.id)) {
      return { enabled: true };
    }
    if (!canWatchPublicDrop(this.toSessionView(session, user.id))) throw new Error("本场次暂无可加开的公开车次");
    this.createReminder({ sessionId: session.id, userId: user.id, kind: "drop" });
    return { enabled: true };
  }

  releaseDrop(input: DropRequest) {
    const operator = this.findUser(input.operatorUserId);
    const session = this.findSession(input.sessionId);
    if (!operator.roles.includes("merchant") || operator.merchantId !== session.merchantId) throw new Error("仅所属商家可临时放车");
    const now = new Date();
    this.expireLocks(now);
    if (!withinDropPeriod(session, now) || !(Date.parse(session.publicWindowStartsAt) <= now.getTime())) {
      throw new Error("仅可在普通开抢后、报名截止前为首位玩家选 DM 的场次放车");
    }
    const cars = this.state.carGroups.filter(car => car.sessionId === session.id);
    if (!cars.length || cars.length !== input.expectedCarCount) throw new Error("场次车数已变更，请刷新后重试");
    if (cars.length >= 20) throw new Error("每个场次最多可发布 20 辆车");
    const recipientIds = dropAudience(this.state, session, input);
    checkDropCapacity(this.dmScheduling, session, cars, now);
    const [car] = this.createCarGroups(session, 1, Math.max(...cars.map(c => c.carNumber)));
    car.createdAt = now.toISOString();
    car.dropScope = input.scope;
    car.dropRecipientIds = recipientIds;
    car.accessMode = "public";
    this.state.carGroups.push(car);
    session.status = isBefore(now, session.grabEndsAt) ? "public_grabbing" : "carpooling";
    const notifyUserIds = this.dropSubscribers(car).filter(id => !hasSeat(this.state, session.id, id));
    return { car: this.toCarGroupView(car, operator.id), notifyUserIds };
  }

  private dropSubscribers(car: CarGroup) {
    if (car.dropScope === "targeted") {
      return (car.dropRecipientIds ?? []).filter(id => this.state.users.some(user =>
        user.id === id && user.notificationPreferences?.invitation !== false));
    }
    if (car.dropScope !== "public") return [];
    return this.state.reminders.filter(r => r.kind === "drop" && r.sessionId === car.sessionId).map(r => r.userId);
  }

  dropSubscribersForOrder(orderId: string) {
    const order = this.findOrder(orderId);
    const car = this.state.carGroups.find(entry => entry.id === order.carGroupId);
    return car ? this.dropSubscribers(car) : [];
  }

  dropSubscribersForSession(sessionId: string) {
    const cars = this.state.carGroups.filter(car => car.sessionId === sessionId && car.dropScope);
    return [...new Set(cars.flatMap(car => this.dropSubscribers(car)))];
  }

  getDropAlertFeed(userId: string) {
    const user = this.findUser(userId);
    const now = new Date();
    this.expireLocks(now);
    const watched = new Set(this.state.reminders.filter(r => r.kind === "drop" && r.userId === userId).map(r => r.sessionId));
    const eligible = this.state.carGroups.filter(car => car.dropScope === "targeted"
      ? canReceiveDrop(car, userId) && user.notificationPreferences?.invitation !== false
      : car.dropScope === "public" && watched.has(car.sessionId));
    const sessionIds = new Set(eligible.map(car => car.sessionId));
    const carIds = new Set(eligible.map(car => car.id));
    const sessions = this.state.sessions.filter(s => sessionIds.has(s.id) && withinDropPeriod(s, now));
    const items = sessions.filter(s => !hasSeat(this.state, s.id, userId))
      .flatMap(session => availableDrops(this.dmScheduling, this.toSessionView(session, userId), now)
        .filter(drop => carIds.has(drop.carGroupId))
        .map(drop => ({ ...drop, sessionId: session.id, title: session.title, startsAt: session.startsAt,
          carpoolEndsAt: session.carpoolEndsAt, storeName: this.state.stores.find(store => store.id === session.storeId)?.name })))
      .sort((a, b) => Date.parse(b.releasedAt) - Date.parse(a.releasedAt));

    // A hold can expire without another request. Schedule one refresh for the earliest
    // relevant transition using server time, even when no card is currently visible.
    const active = new Set(sessions.map(s => s.id));
    const roleIds = new Set(eligible.filter(car => active.has(car.sessionId)).flatMap(car => car.roles.map(role => role.id)));
    let next = Infinity;
    for (const item of items) next = Math.min(next, Date.parse(item.carpoolEndsAt), Date.parse(item.startsAt));
    for (const lock of this.state.locks) {
      if (lock.status === "locked" && active.has(lock.sessionId) && (lock.userId === userId || roleIds.has(lock.roleId))) {
        next = Math.min(next, Date.parse(lock.expiresAt));
      }
    }
    return { items, refreshAfterMs: Number.isFinite(next) ? Math.max(1, next - now.getTime()) : undefined };
  }

  listDropAlerts(userId: string) {
    return this.getDropAlertFeed(userId).items;
  }

  createReminder(input: { sessionId: string; userId: string; kind: SessionReminder["kind"]; nowIso?: string }) {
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

  lockRole(input: LockRoleInput) {
    const user = this.findUser(input.userId);
    const session = this.findSession(input.sessionId);
    const now = session.dmSelectionMode === "leader" ? new Date() : this.now(input.nowIso);
    this.expireLocks(now);

    const status = this.computeSessionStatus(session, now);
    if (!this.canUserGrab(session, user.id, now, status)) {
      if (status === "vip_grabbing") throw new Error("当前仅 VIP 可抢，普通开抢倒计时中");
      if (["registration_closed", "in_progress", "finished"].includes(status)) throw new Error("本场次报名已截止");
      throw new Error("当前场次未开放抢车");
    }

    const carGroup = this.findCarGroupForSession(session.id, input.carGroupId);
    if (!canReceiveDrop(carGroup, user.id)) throw new Error("该定向车次仅限受邀玩家");
    if (now.getTime() >= Date.parse(carGroup.carpoolEndsAt)) throw new Error("本车次报名已截止");
    this.refreshCarGroupStatus(carGroup, now);
    if (carGroup.status === "formed" || carGroup.status === "cancelled") throw new Error("该车次已满或已取消");
    if (session.dmSelectionMode === "leader") {
      if (carGroup.leaderUserId) {
        if (input.dmId || input.dmRoleId) throw new Error("本车次已确定DM，不能更改DM或演绎角色");
        if (!this.dmScheduling.activeCarBooking(carGroup.id, now)) throw new Error("本车次DM预约已失效");
      } else {
        if (this.dmScheduling.activeCarBooking(carGroup.id, now)) throw new Error("首位买家正在锁定本车次，请稍后重试");
        if (!input.dmId || !input.dmRoleId) throw new Error("首位买家必须先选择DM和DM演绎角色");
      }
    }
    const invitation = this.state.invitations.find((entry) => entry.carGroupId === carGroup.id && entry.inviteeUserId === user.id && ["accepted", "fulfilled"].includes(entry.status));
    if (carGroup.leaderUserId && carGroup.accessMode !== "public" && carGroup.status !== "carpooling" && carGroup.leaderUserId !== user.id && !invitation) {
      throw new Error("该车次仅接受 leader 邀请");
    }

    const hasActiveSeat = this.state.orders.some(
      (entry) =>
        entry.sessionId === session.id &&
        entry.userId === user.id &&
        (entry.carGroupId === carGroup.id || carGroup.dropScope || this.state.carGroups.some(c => c.id === entry.carGroupId && c.dropScope)) &&
        (entry.status === "pending_payment" || entry.status === "paid" || entry.status === "completed")
    );
    if (hasActiveSeat) throw new Error("你已在该场次锁定或购买了角色");

    const role = carGroup.roles.find((entry) => entry.id === input.roleId)
      ?? (session.dmSelectionMode === "leader" ? undefined : session.roles.find((entry) => entry.id === input.roleId));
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
      expiresAt: new Date(Math.min(addMinutes(now, LOCK_MINUTES).getTime(), Date.parse(session.startsAt))).toISOString(),
      createdAt: now.toISOString()
    };

    if (session.dmSelectionMode === "leader" && !carGroup.leaderUserId) {
      this.dmScheduling.hold({ carGroupId: carGroup.id, userId: user.id, orderId: order.id, dmId: input.dmId!, dmRoleId: input.dmRoleId!, expiresAt: lock.expiresAt });
    }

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
    this.dmScheduling.releaseOrder(lock.orderId);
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

  private releaseUnpaidInvitations(carGroupId: string) {
    for (const invitation of this.state.invitations) {
      if (invitation.carGroupId === carGroupId && ["pending", "accepted"].includes(invitation.status)) invitation.status = "revoked";
    }
  }

  setCarAccess(input: { carGroupId: string; operatorUserId: string; accessMode: "public" | "friends_first"; nowIso?: string }) {
    const car = this.findCarGroup(input.carGroupId);
    const session = this.findSession(car.sessionId);
    if (car.leaderUserId !== input.operatorUserId) throw new Error("只有车主能设置车次权限");
    if (car.dropScope === "targeted") throw new Error("定向放车的报名范围由商家指定");
    const now = session.dmSelectionMode === "leader" ? new Date() : this.now(input.nowIso);
    this.expireLocks(now);
    this.refreshCarGroupStatus(car, now);
    if (["cancelled", "finished", "in_progress", "registration_closed"].includes(this.computeSessionStatus(session, now)) ||
      ["carpooling", "cancelled", "formed"].includes(car.status)) throw new Error("好友优先窗口已结束");
    car.accessMode = input.accessMode;
    if (car.accessMode === "public") this.releaseUnpaidInvitations(car.id);
    return this.toCarGroupView(car, input.operatorUserId, now.toISOString());
  }

  createInvitation(input: { carGroupId: string; inviterUserId: string; inviteeUserId: string; roleId?: string; nowIso?: string }) {
    const carGroup = this.findCarGroup(input.carGroupId);
    const inviter = this.findUser(input.inviterUserId);
    const invitee = this.findUser(input.inviteeUserId);
    const session = this.findSession(carGroup.sessionId);
    const now = session.dmSelectionMode === "leader" ? new Date() : this.now(input.nowIso);
    this.refreshCarGroupStatus(carGroup, now);
    if (carGroup.leaderUserId !== inviter.id) throw new Error("只有本车 leader 可以邀请玩家");
    if (carGroup.dropScope === "targeted") throw new Error("定向放车仅限商家指定玩家");
    if (invitee.id === inviter.id) throw new Error("leader 不需要邀请自己");
    if (this.getFriendStatus(inviter.id, invitee.id) !== "accepted") throw new Error("只能邀请好友进入场次");
    if (carGroup.status !== "private_inviting") throw new Error("当前车次已不在邀请阶段");
    const existing = this.state.invitations.find((entry) => entry.carGroupId === carGroup.id && entry.inviteeUserId === invitee.id && ["pending", "accepted", "fulfilled"].includes(entry.status));
    if (existing) throw new Error("该玩家已经在本车次中");
    const otherCar = this.state.orders.some((entry) => entry.sessionId === this.findSession(carGroup.sessionId).id && entry.userId === invitee.id && ["pending_payment", "paid", "completed"].includes(entry.status));
    if (otherCar) throw new Error("该玩家已经加入同场次其他车次");
    if (this.getCarGroupReservedUserIds(carGroup.id).size >= carGroup.capacity) throw new Error("该车次已满");
    if (input.roleId) {
      const role = carGroup.roles.find((entry) => entry.id === input.roleId);
      if (!role || this.getCarGroupOrders(carGroup.id).some((order) => order.roleId === input.roleId && ["pending_payment", "paid", "completed"].includes(order.status))) throw new Error("所选角色已不可用");
      if (this.state.invitations.some((entry) => entry.carGroupId === carGroup.id && entry.roleId === input.roleId && ["pending", "accepted"].includes(entry.status))) throw new Error("所选角色已有邀请");
    }
    const invitation = {
      id: this.nextId("invitation", this.state.invitations.length),
      carGroupId: carGroup.id,
      inviterUserId: inviter.id,
      inviteeUserId: invitee.id,
      roleId: input.roleId,
      status: "pending" as const,
      reservedAt: now.toISOString(),
      createdAt: now.toISOString()
    };
    this.state.invitations.push(invitation);
    return clone(invitation);
  }

  listInvitableSessions(userId: string, targetUserId: string, nowIso?: string) {
    if (this.getFriendStatus(userId, targetUserId) !== "accepted") throw new Error("成为好友后才能邀请进场");
    return this.state.sessions.map((session) => {
      const view = this.toSessionView(session, userId, nowIso);
      const carGroups = view.carGroups.filter((car) => car.leaderUserId === userId && car.status === "private_inviting" && car.remainingSeats > 0).map((car) => ({ id: car.id, carNumber: car.carNumber, remainingSeats: car.remainingSeats, roles: car.roles.filter((role) => !role.claimedByOrderId && !role.lockedByLockId).map((role) => ({ id: role.id, name: role.name, summary: role.summary })) }));
      return carGroups.length ? { id: session.id, title: session.title, startsAt: session.startsAt, location: session.location, carGroups } : null;
    }).filter((session): session is { id: string; title: string; startsAt: string; location: string; carGroups: Array<{ id: string; carNumber: number; remainingSeats: number; roles: Array<{ id: string; name: string; summary: string }> }> } => !!session);
  }

  inviteFriendToSession(input: { inviterUserId: string; inviteeUserId: string; carGroupId: string; roleId?: string; nowIso?: string }) {
    if (this.getFriendStatus(input.inviterUserId, input.inviteeUserId) !== "accepted") throw new Error("成为好友后才能邀请进场");
    return this.createInvitation(input);
  }

  private withoutPrivateProfileDetails(user: UserProfile) {
    const { birthday, gender, backgroundImageUrl, ...profile } = user;
    return profile;
  }

  listCarGroupInvitations(input: { carGroupId: string; userId: string }) {
    const carGroup = this.findCarGroup(input.carGroupId);
    if (carGroup.leaderUserId !== input.userId) throw new Error("只有本车 leader 可以查看邀请");
    if (Date.now() >= Date.parse(carGroup.grabEndsAt)) this.releaseUnpaidInvitations(carGroup.id);
    return this.state.invitations.filter((entry) => entry.carGroupId === carGroup.id).map((entry) => clone({
      ...entry,
      invitee: this.withoutPrivateProfileDetails(this.findUser(entry.inviteeUserId))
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
      .filter((user) => user.id !== input.userId && user.roles.includes("player") && !occupiedUserIds.has(user.id) && this.getFriendStatus(input.userId, user.id) === "accepted")
      .map((user) => ({ id: user.id, nickname: user.nickname, level: user.level, city: user.city }));
  }

  listMyInvitations(userId: string) {
    this.findUser(userId);
    for (const carGroup of this.state.carGroups) {
      if (Date.now() >= Date.parse(carGroup.grabEndsAt)) this.releaseUnpaidInvitations(carGroup.id);
    }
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
    const session = this.findSession(carGroup.sessionId);
    const now = session.dmSelectionMode === "leader" ? new Date() : this.now(input.nowIso);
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
    if (session.dmSelectionMode === "leader") {
      const isMerchant = user.roles.includes("merchant") && user.merchantId === session.merchantId;
      const booking = this.dmScheduling.activeCarBooking(carGroup.id);
      const isAssignedDm = user.roles.includes("dm") && !!user.dmId && booking?.dmId === user.dmId;
      if (!isMerchant && !isAssignedDm) throw new Error("没有管理该车次的权限");
    } else this.ensureMerchantOrDmAuthority(user, session);
    const now = session.dmSelectionMode === "leader" ? new Date() : this.now(input.nowIso);
    this.refreshCarGroupStatus(carGroup, now);
    if (now.getTime() < new Date(carGroup.carpoolEndsAt).getTime() && carGroup.status !== "formed") throw new Error("拼车截止前不能取消未满车次");
    if (carGroup.status === "formed") throw new Error("已满车次不能取消");
    carGroup.status = "cancelled";
    this.dmScheduling.releaseCar(carGroup.id);
    for (const order of this.state.orders.filter((entry) => entry.carGroupId === carGroup.id)) {
      if (order.status === "paid") order.status = "refund_pending";
      if (order.status === "pending_payment") order.status = "cancelled";
      const lock = this.state.locks.find((entry) => entry.orderId === order.id && entry.status === "locked");
      if (lock) {
        lock.status = "released";
        const role = carGroup.roles.find((entry) => entry.id === lock.roleId);
        if (role) {
          delete role.lockedByLockId;
          delete role.lockExpiresAt;
        }
      }
    }
    return this.toCarGroupView(carGroup);
  }

  payOrder(input: { orderId: string; userId: string; nowIso?: string }) {
    const order = this.findOrder(input.orderId);
    const session = this.findSession(order.sessionId);
    const now = session.dmSelectionMode === "leader" ? new Date() : this.now(input.nowIso);
    this.expireLocks(now);
    if (order.userId !== input.userId) throw new Error("不能支付他人的订单");
    const lock = this.state.locks.find((entry) => entry.orderId === order.id);
    if (!lock || lock.status === "expired") throw new Error("支付超时，角色已释放");
    if (lock.status !== "locked") throw new Error("订单不可支付");
    if (order.status !== "pending_payment") throw new Error("订单不可支付");
    if (new Date(lock.expiresAt).getTime() < now.getTime()) {
      this.expireLocks(now);
      throw new Error("支付超时，角色已释放");
    }

    const carGroup = order.carGroupId ? this.findCarGroup(order.carGroupId) : undefined;
    if (session.dmSelectionMode === "leader") {
      if (!carGroup || carGroup.status === "cancelled" || session.status === "cancelled") throw new Error("车次已取消，订单不可支付");
      const booking = this.dmScheduling.activeCarBooking(carGroup.id, now);
      if (!booking || (!carGroup.leaderUserId && (booking.orderId !== order.id || booking.status !== "held"))) throw new Error("DM锁定已失效，订单不可支付");
      this.dmScheduling.assertIntervalAvailable({ dmId: booking.dmId, startsAt: booking.startsAt, endsAt: booking.endsAt, excludeBookingId: booking.id });
      if (!carGroup.leaderUserId) {
        booking.status = "confirmed";
        delete booking.expiresAt;
      }
    } else if (session.dmId) this.dmScheduling.assertIntervalAvailable({ dmId: session.dmId, startsAt: session.startsAt, endsAt: session.endsAt ?? addMinutes(new Date(session.startsAt), session.durationMinutes ?? 720).toISOString(), excludeSessionId: session.id });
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

    const chat = this.ensureChat(session, carGroup);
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
    if (session.dmSelectionMode === "leader") {
      for (const car of this.state.carGroups.filter((entry) => entry.sessionId === session.id)) {
        this.dmScheduling.releaseCar(car.id);
        car.status = "cancelled";
      }
      for (const lock of this.state.locks.filter((entry) => entry.sessionId === session.id && entry.status === "locked")) {
        lock.status = "released";
        const car = this.state.carGroups.find((entry) => entry.sessionId === session.id && entry.roles.some((role) => role.id === lock.roleId));
        const role = car?.roles.find((entry) => entry.id === lock.roleId);
        if (role) {
          delete role.lockedByLockId;
          delete role.lockExpiresAt;
        }
      }
    }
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

  completeOrder(orderId: string, actorUserId?: string) {
    const order = this.findOrder(orderId);
    if (actorUserId && order.userId !== actorUserId) throw new Error('无权完结此订单');
    if (actorUserId && order.status !== 'paid' && order.status !== 'completed') throw new Error('只能完结已支付的订单');
    const existing = this.state.aiEntries.find(entry => entry.orderId === orderId);
    if (order.status === 'completed' && existing) return existing;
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

  getOrderGuides(orderId: string, userId: string) {
    const order = this.state.orders.find(o => o.id === orderId && o.userId === userId);
    const session = order && registrationLookup(this.state)(order);
    const script = session && this.state.scripts.find(s => s.id === session.scriptId);
    if (!order || !session || !script) {
      throw new Error("仅可查看本人已付款且未取消的场次攻略");
    }
    const sessions = new Set(this.state.sessions.filter(s => s.scriptId === script.id).map(s => s.id));
    const reported = new Set(this.state.communityReports.map(r => r.postId));
    const categories = ["穿搭", "伴手礼", "攻略", "选角测试"];
    const items = this.state.communityPosts
      .filter(post => post.spoilerLevel === "no_spoiler" && !reported.has(post.id) && !this.isBlocked(userId, post.authorUserId) &&
        (post.scriptId ? post.scriptId === script.id : !!post.sessionId && sessions.has(post.sessionId)))
      .flatMap(post => {
        const category = post.topics.map(topic => topic.trim().replace(/^#/, "")).find(topic => categories.includes(topic));
        const author = this.state.users.find(user => user.id === post.authorUserId);
        if (!category || !author) return [];
        return [{ id: post.id, category, title: post.title, nickname: author.nickname, createdAt: post.createdAt }];
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id))
      .slice(0, 24)
      .map(({ createdAt, ...item }) => item);
    return { scriptId: script.id, scriptTitle: script.title, roleName: order.roleName, durationMinutes: session.durationMinutes, items };
  }

  getProfile(userId: string) {
    const user = this.findUser(userId);
    const now = new Date();
    this.expireLocks(now);
    return {
      ...user,
      password: undefined,
      storeMemberships: this.merchantMemberships.listForPlayer(user),
      orders: this.state.orders.filter((entry) => entry.userId === userId).map(order => {
        const session = this.state.sessions.find(entry => entry.id === order.sessionId);
        if (!session) return order;
        const car = this.state.carGroups.find(entry => entry.id === order.carGroupId);
        const phase = this.computeSessionStatus(session, now);
        const carStatus = car ? this.refreshCarGroupStatus(car, now) : undefined;
        const status = carStatus === "cancelled" ? "cancelled" : carStatus === "formed" &&
          ["vip_grabbing", "public_grabbing", "carpooling", "registration_closed"].includes(phase) ? "formed" : phase;
        return { ...order, ...(car?.dropScope ? { dropScope: car.dropScope } : {}), session: { id: session.id, title: session.title, startsAt: session.startsAt, endsAt: session.endsAt, address: session.location, status } };
      }),
      locks: this.state.locks.filter((entry) => entry.userId === userId),
      reminders: this.state.reminders.filter((entry) => entry.userId === userId),
      chats: this.listChats(userId),
      aiEntries: this.state.aiEntries.filter((entry) => this.state.orders.some((order) => order.id === entry.orderId && order.userId === userId))
    };
  }

  updateProfile(userId: string, input: {
    nickname?: string;
    avatarUrl?: string;
    gender?: UserProfile["gender"] | null;
    birthday?: string | null;
    backgroundImageUrl?: string | null;
    signature?: string;
    city?: string;
    preferredScriptTypes?: string[];
    preferredEmotions?: string[];
    preferredArea?: string;
    maxDistanceKm?: number;
    acceptLastMinuteCarpool?: boolean;
    preferVipSessions?: boolean;
    publicProfileEnabled?: boolean;
    notificationPreferences?: Record<string, boolean>;
  }) {
    const user = this.findUser(userId);
    const allowedScriptTypes = new Set(["情感", "欢乐", "推理", "恐怖", "开放"]);
    const allowedEmotions = new Set(["遗憾", "救赎", "暗恋", "高共鸣", "慢热友好", "新手可"]);
    if (input.birthday) {
      const date = new Date(`${input.birthday}T00:00:00Z`);
      const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
      if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== input.birthday || input.birthday > today || input.birthday < "1900-01-01") {
        throw new Error("请选择 1900 年至今的有效出生日期");
      }
    }
    if (input.nickname !== undefined) {
      const nickname = input.nickname.trim();
      if (nickname.length < 2 || nickname.length > 30) throw new Error("昵称长度需要在 2-30 个字符之间");
      user.nickname = nickname;
    }
    if (input.signature !== undefined) {
      const signature = input.signature.trim();
      if (signature.length > 80) throw new Error("个性签名不能超过 80 个字符");
      user.signature = signature;
    }
    if (input.city !== undefined) {
      const city = input.city.trim();
      if (!city || city.length > 40) throw new Error("城市不能为空且不能超过 40 个字符");
      user.city = city;
    }
    if (input.avatarUrl !== undefined) user.avatarUrl = input.avatarUrl;
    if (input.gender !== undefined) user.gender = input.gender ?? undefined;
    if (input.birthday !== undefined) user.birthday = input.birthday ?? undefined;
    if (input.backgroundImageUrl !== undefined) user.backgroundImageUrl = input.backgroundImageUrl ?? undefined;
    if (input.preferredScriptTypes !== undefined) {
      if (input.preferredScriptTypes.some((value) => !allowedScriptTypes.has(value))) throw new Error("剧本类型不在允许范围内");
      user.preferredScriptTypes = [...new Set(input.preferredScriptTypes)];
    }
    if (input.preferredEmotions !== undefined) {
      if (input.preferredEmotions.some((value) => !allowedEmotions.has(value))) throw new Error("情绪标签不在允许范围内");
      user.preferredEmotions = [...new Set(input.preferredEmotions)];
    }
    if (input.preferredArea !== undefined) {
      const area = input.preferredArea.trim();
      if (area.length > 40) throw new Error("常用区域不能超过 40 个字符");
      user.preferredArea = area || undefined;
    }
    if (input.maxDistanceKm !== undefined && ![3, 5, 10].includes(input.maxDistanceKm)) throw new Error("距离只能选择 3、5 或 10 公里");
    if (input.maxDistanceKm !== undefined) user.maxDistanceKm = input.maxDistanceKm;
    if (input.acceptLastMinuteCarpool !== undefined) user.acceptLastMinuteCarpool = input.acceptLastMinuteCarpool;
    if (input.preferVipSessions !== undefined) user.preferVipSessions = input.preferVipSessions;
    if (input.publicProfileEnabled !== undefined) user.publicProfileEnabled = input.publicProfileEnabled;
    if (input.notificationPreferences !== undefined) user.notificationPreferences = { ...(user.notificationPreferences || {}), ...input.notificationPreferences };
    return this.getProfile(userId);
  }

  getPublicProfile(userId: string, viewerUserId?: string) {
    const user = this.findUser(userId);
    if (user.publicProfileEnabled === false) return { id: user.id, publicProfileEnabled: false, friendStatus: viewerUserId ? this.getFriendStatus(viewerUserId, userId) : undefined };
    const lookup = registrationLookup(this.state);
    const hiddenCars = new Set(this.state.carGroups.filter(car => !canReceiveDrop(car, viewerUserId)).map(car => car.id));
    const completedScripts = this.state.orders
      .filter(order => order.userId === userId && order.status === "completed" && (!order.carGroupId || !hiddenCars.has(order.carGroupId)))
      .map(lookup)
      .filter((session): session is Session => !!session)
      .map((session) => ({ id: session.scriptId, title: session.title, type: session.scriptType }))
      .filter((script, index, list) => list.findIndex((entry) => entry.id === script.id) === index);
    return {
      id: user.id,
      nickname: user.nickname,
      avatarUrl: user.avatarUrl,
      signature: user.signature || "",
      level: user.level,
      city: user.city,
      badges: user.badges,
      roles: user.roles,
      activeRole: user.activeRole,
      preferredScriptTypes: user.preferredScriptTypes || [],
      preferredEmotions: user.preferredEmotions || [],
      completedScripts,
      posts: this.state.communityPosts.filter((post) => post.authorUserId === userId).map((post) => ({ id: post.id, title: post.title, body: post.body, createdAt: post.createdAt }))
      ,friendStatus: viewerUserId ? this.getFriendStatus(viewerUserId, userId) : undefined
    };
  }

  private pair(userAId: string, userBId: string): [string, string] {
    return [userAId, userBId].sort() as [string, string];
  }

  private isBlocked(userAId: string, userBId: string) {
    return this.state.userBlocks.some((entry) => entry.blockerUserId === userAId && entry.blockedUserId === userBId || entry.blockerUserId === userBId && entry.blockedUserId === userAId);
  }

  findFriendByUsername(username: string, viewerUserId: string) {
    const target = this.state.users.find((user) => user.username === username);
    if (!target || target.publicProfileEnabled === false) return null;
    const friendStatus = this.getFriendStatus(viewerUserId, target.id);
    if (friendStatus === "blocked") return null;
    return { id: target.id, nickname: target.nickname, avatarUrl: target.avatarUrl, friendStatus };
  }

  getFriendStatus(viewerUserId: string, targetUserId: string) {
    this.findUser(viewerUserId);
    this.findUser(targetUserId);
    if (viewerUserId === targetUserId) return "self" as const;
    if (this.isBlocked(viewerUserId, targetUserId)) return "blocked" as const;
    const [userAId, userBId] = this.pair(viewerUserId, targetUserId);
    if (this.state.friendships.some((entry) => entry.userAId === userAId && entry.userBId === userBId && !entry.deletedAt)) return "accepted" as const;
    if (this.state.friendRequests.some((entry) => entry.requesterUserId === viewerUserId && entry.recipientUserId === targetUserId && entry.status === "pending")) return "outgoing_pending" as const;
    if (this.state.friendRequests.some((entry) => entry.requesterUserId === targetUserId && entry.recipientUserId === viewerUserId && entry.status === "pending")) return "incoming_pending" as const;
    return "none" as const;
  }

  createFriendRequest(input: { requesterUserId: string; recipientUserId: string; reason: string; source: "profile" | "community" | "same_session" }) {
    this.findUser(input.requesterUserId);
    this.findUser(input.recipientUserId);
    const reason = input.reason.trim();
    if (input.requesterUserId === input.recipientUserId) throw new Error("不能添加自己为好友");
    if (!reason || reason.length > 60) throw new Error("申请理由不能为空且不能超过 60 个字符");
    if (this.isBlocked(input.requesterUserId, input.recipientUserId)) throw new Error("当前无法向该用户发起申请");
    const status = this.getFriendStatus(input.requesterUserId, input.recipientUserId);
    if (status === "accepted") throw new Error("你们已经是好友");
    if (status === "outgoing_pending" || status === "incoming_pending") throw new Error("好友申请正在处理中");
    const request: FriendRequest = { id: this.nextId("friend-request", this.state.friendRequests.length), requesterUserId: input.requesterUserId, recipientUserId: input.recipientUserId, reason, source: input.source, status: "pending", createdAt: new Date().toISOString() };
    this.state.friendRequests.push(request);
    return this.toFriendRequestView(request, input.recipientUserId);
  }

  private toFriendRequestView(request: FriendRequest, viewerUserId: string) {
    const otherUserId = request.requesterUserId === viewerUserId ? request.recipientUserId : request.requesterUserId;
    const user = this.findUser(otherUserId);
    return { ...request, user: { id: user.id, nickname: user.nickname, avatarUrl: user.avatarUrl, level: user.level, city: user.city, badges: user.badges, roles: user.roles } };
  }

  listFriendRequests(userId: string) {
    this.findUser(userId);
    return this.state.friendRequests.filter((entry) => entry.requesterUserId === userId || entry.recipientUserId === userId).sort((left, right) => right.createdAt.localeCompare(left.createdAt)).map((entry) => this.toFriendRequestView(entry, userId));
  }

  acceptFriendRequest(requestId: string, userId: string) {
    const request = this.state.friendRequests.find((entry) => entry.id === requestId);
    if (!request || request.recipientUserId !== userId || request.status !== "pending") throw new Error("好友申请不存在或已处理");
    if (this.isBlocked(request.requesterUserId, request.recipientUserId)) throw new Error("当前无法接受该申请");
    request.status = "accepted";
    request.handledAt = new Date().toISOString();
    const [userAId, userBId] = this.pair(request.requesterUserId, request.recipientUserId);
    const friendship = this.state.friendships.find((entry) => entry.userAId === userAId && entry.userBId === userBId);
    if (friendship) friendship.deletedAt = undefined;
    else this.state.friendships.push({ id: this.nextId("friendship", this.state.friendships.length), userAId, userBId, createdAt: new Date().toISOString() });
    return this.toFriendRequestView(request, userId);
  }

  rejectFriendRequest(requestId: string, userId: string) {
    const request = this.state.friendRequests.find((entry) => entry.id === requestId);
    if (!request || request.recipientUserId !== userId || request.status !== "pending") throw new Error("好友申请不存在或已处理");
    request.status = "rejected";
    request.handledAt = new Date().toISOString();
    return this.toFriendRequestView(request, userId);
  }

  listFriendSuggestions(userId: string) {
    this.findUser(userId);
    return suggestFriends(this.state, userId);
  }

  listFriends(userId: string) {
    this.findUser(userId);
    return this.state.friendships.filter((entry) => !entry.deletedAt && (entry.userAId === userId || entry.userBId === userId)).map((entry) => this.findUser(entry.userAId === userId ? entry.userBId : entry.userAId)).map((user) => ({ id: user.id, nickname: user.nickname, avatarUrl: user.avatarUrl, signature: user.signature || "", level: user.level, city: user.city, badges: user.badges, roles: user.roles, activeRole: user.activeRole }));
  }

  deleteFriend(userId: string, targetUserId: string) {
    this.findUser(userId);
    this.findUser(targetUserId);
    const [userAId, userBId] = this.pair(userId, targetUserId);
    const friendship = this.state.friendships.find((entry) => entry.userAId === userAId && entry.userBId === userBId && !entry.deletedAt);
    if (!friendship) throw new Error("好友关系不存在");
    friendship.deletedAt = new Date().toISOString();
    return { ok: true };
  }

  blockUser(blockerUserId: string, blockedUserId: string) {
    this.findUser(blockerUserId);
    this.findUser(blockedUserId);
    if (blockerUserId === blockedUserId) throw new Error("不能拉黑自己");
    if (!this.state.userBlocks.some((entry) => entry.blockerUserId === blockerUserId && entry.blockedUserId === blockedUserId)) this.state.userBlocks.push({ id: this.nextId("user-block", this.state.userBlocks.length), blockerUserId, blockedUserId, createdAt: new Date().toISOString() });
    const [userAId, userBId] = this.pair(blockerUserId, blockedUserId);
    const friendship = this.state.friendships.find((entry) => entry.userAId === userAId && entry.userBId === userBId && !entry.deletedAt);
    if (friendship) friendship.deletedAt = new Date().toISOString();
    return { ok: true };
  }

  listSameSessionPlayers(sessionId: string, userId: string) {
    this.findUser(userId);
    const lookup = registrationLookup(this.state);
    const completed = this.state.orders.filter(order => order.sessionId === sessionId && order.status === "completed" && lookup(order));
    const privateCars = new Set(this.state.carGroups.filter(car => car.sessionId === sessionId && car.dropScope === "targeted").map(car => car.id));
    const audience = (order: Order) => order.carGroupId && privateCars.has(order.carGroupId) ? order.carGroupId : "session";
    const groups = new Set(completed.filter(order => order.userId === userId).map(audience));
    if (!groups.size) throw new Error("完成场次后才能查看同场玩家");
    const participantIds = new Set(completed.filter(order => groups.has(audience(order))).map(order => order.userId));
    return [...participantIds].filter((participantId) => participantId !== userId).map((participantId) => this.findUser(participantId)).map((user) => ({ id: user.id, nickname: user.nickname, avatarUrl: user.avatarUrl, level: user.level, city: user.city, badges: user.badges, roles: user.roles, friendStatus: this.getFriendStatus(userId, user.id) }));
  }

  private ensureFriend(userAId: string, userBId: string) {
    if (this.getFriendStatus(userAId, userBId) !== "accepted") throw new Error("成为好友后才能聊天");
    if (this.isBlocked(userAId, userBId)) throw new Error("当前无法聊天");
  }

  getOrCreateDirectChat(userId: string, targetUserId: string) {
    this.findUser(userId);
    this.findUser(targetUserId);
    this.ensureFriend(userId, targetUserId);
    const [userAId, userBId] = this.pair(userId, targetUserId);
    let chat = this.state.directChats.find((entry) => entry.userIds[0] === userAId && entry.userIds[1] === userBId);
    if (!chat) { const now = new Date().toISOString(); chat = { id: this.nextId("direct-chat", this.state.directChats.length), userIds: [userAId, userBId], createdAt: now, updatedAt: now, messages: [] }; this.state.directChats.push(chat); }
    return this.toDirectChatView(chat, userId);
  }

  listDirectChats(userId: string) {
    this.findUser(userId);
    return this.state.directChats.filter((entry) => entry.userIds.some((memberId) => memberId === userId)).sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)).map((entry) => this.toDirectChatView(entry, userId));
  }

  getDirectChat(chatId: string, userId: string) {
    const chat = this.state.directChats.find((entry) => entry.id === chatId);
    if (!chat || !chat.userIds.some((memberId) => memberId === userId)) throw new Error("私信不存在或无权查看");
    return this.toDirectChatView(chat, userId);
  }

  postDirectMessage(chatId: string, userId: string, content: string) {
    const chat = this.state.directChats.find((entry) => entry.id === chatId);
    if (!chat || !chat.userIds.some((memberId) => memberId === userId)) throw new Error("私信不存在或无权发送");
    const targetUserId = chat.userIds.find((entry) => entry !== userId) as string;
    this.ensureFriend(userId, targetUserId);
    const value = content.trim();
    if (!value || value.length > 500) throw new Error("消息不能为空且不能超过 500 个字符");
    const message: DirectMessage = { id: this.nextId("direct-message", chat.messages.length), chatId, senderUserId: userId, content: value, sentAt: new Date().toISOString() };
    chat.messages.push(message);
    chat.updatedAt = message.sentAt;
    return message;
  }

  private toDirectChatView(chat: DirectChat, viewerUserId: string) {
    const targetUserId = chat.userIds.find((entry) => entry !== viewerUserId) as string;
    const target = this.findUser(targetUserId);
    return { id: chat.id, user: { id: target.id, nickname: target.nickname, avatarUrl: target.avatarUrl, level: target.level, city: target.city }, createdAt: chat.createdAt, updatedAt: chat.updatedAt, latestMessage: chat.messages[chat.messages.length - 1], messages: chat.messages };
  }

  getMerchantWorkbench(userId: string) {
    const user = this.findUser(userId);
    if (!user.roles.includes("merchant") || !user.merchantId) throw new Error("不是商家账号");
    const stores = this.state.stores.filter((entry) => entry.merchantId === user.merchantId);
    const sessions = this.state.sessions.filter((entry) => entry.merchantId === user.merchantId).map((entry) => {
      const view = this.toSessionView(entry, userId);
      const now = new Date();
      if (withinDropPeriod(view, now) && now.getTime() >= Date.parse(entry.publicWindowStartsAt)) {
        try {
          checkDropCapacity(this.dmScheduling, entry, view.carGroups, now);
        } catch (error) {
          return { ...view, dropUnavailableReason: error instanceof Error ? error.message : "暂时无法确认可用 DM" };
        }
      }
      return view;
    });
    const storeIds = new Set(stores.map((entry) => entry.id));
    const configuredIds = new Set(this.state.dmScriptConfigs.filter((config) => config.merchantId === user.merchantId).map((config) => config.scriptId));
    const scriptIds = new Set(this.state.sessions.filter((session) => storeIds.has(session.storeId)).map((session) => session.scriptId));
    const scripts = this.state.scripts.filter((script) => (script.storeId && storeIds.has(script.storeId)) || scriptIds.has(script.id) || configuredIds.has(script.id));
    const dms = this.state.dms.filter((entry) => storeIds.has(entry.residentStoreId));
    return {
      merchant: this.state.merchants.find((entry) => entry.id === user.merchantId),
      stores,
      scripts,
      dms,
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
        .filter((entry): entry is UserProfile => !!entry)
        .map((entry) => this.withoutPrivateProfileDetails(entry)),
      sessions,
      orders: this.state.orders.filter((entry) => sessions.some((session) => session.id === entry.sessionId))
    };
  }

  getDmSettings(userId: string) {
    this.expireLocks(new Date());
    return this.dmScheduling.getSettings(userId);
  }

  getDmCalendar(userId: string, month: string, view: "merchant" | "dm") {
    return this.dmScheduling.getCalendar(userId, month, view);
  }

  saveDmStoreSettings(input: { operatorUserId: string; storeId: string; noonStartsAt: string; eveningStartsAt: string }) {
    return this.dmScheduling.saveStoreSettings(input);
  }

  saveDmScriptConfig(input: { operatorUserId: string; storeId?: string; scriptId: string; durationMinutes: number; roles: DmScriptConfig["roles"]; capabilities: DmScriptConfig["capabilities"] }) {
    return this.dmScheduling.saveScriptConfig(input);
  }

  saveDmMonthlyPlan(input: { operatorUserId: string; dmId: string; month: string; maxBookings: number; days: DmMonthlyPlan["days"] }) {
    return this.dmScheduling.saveMonthlyPlan(input);
  }

  getMerchantDmAvailability(input: { operatorUserId: string; scriptId: string; storeId: string; date: string; slot: DmSlot }) {
    this.expireLocks(new Date());
    return this.dmScheduling.merchantOptions(input);
  }

  getCarDmOptions(carGroupId: string, userId: string) {
    const car = this.findCarGroup(carGroupId);
    if (!this.canViewCar(car, this.findSession(car.sessionId), userId)) throw new Error("车次不存在");
    this.expireLocks(new Date());
    return this.dmScheduling.carOptions(carGroupId, userId);
  }

  getDmWorkbench(userId: string) {
    const user = this.findUser(userId);
    if (!user.roles.includes("dm") || !user.dmId) throw new Error("不是DM账号");
    this.expireLocks(new Date());
    const assignedCarIds = new Set(this.state.dmBookings.filter((entry) => entry.dmId === user.dmId && this.dmScheduling.isActive(entry)).map((entry) => entry.carGroupId));
    const sessions = this.state.sessions.filter((entry) => entry.dmId === user.dmId || this.state.carGroups.some((car) => car.sessionId === entry.id && assignedCarIds.has(car.id))).map((entry) => {
      const view = this.toSessionView(entry, userId);
      if (entry.dmSelectionMode === "leader") view.carGroups = view.carGroups.filter((car) => assignedCarIds.has(car.id));
      return view;
    });
    return {
      dm: this.state.dms.find((entry) => entry.id === user.dmId),
      sessions,
      orders: this.state.orders.filter((entry) => sessions.some((session) => session.id === entry.sessionId && (session.dmSelectionMode !== "leader" || !!entry.carGroupId && assignedCarIds.has(entry.carGroupId))))
    };
  }
}
