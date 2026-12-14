import assert from "node:assert/strict";
import test from "node:test";
import { createSeedState } from "../src/seed.js";
import { JubenService } from "../src/services.js";

test("expired registration is excluded from discovery and refuses new seat locks", () => {
  const state = createSeedState();
  const session = state.sessions[0];
  const service = new JubenService(state);
  const cutoff = new Date(session.carpoolEndsAt).toISOString();
  const card = service.getSessionDetail(session.id, undefined, cutoff);
  assert.equal(card.status, "registration_closed");
  assert.ok(!service.search({ type: "session", availableOnly: true, nowIso: cutoff }).some(result => result.id === session.id));
  assert.throws(() => service.lockRole({
    sessionId: session.id, userId: state.users[0].id, roleId: session.roles[0].id, nowIso: cutoff
  }), /报名已截止/);
});

test("only the leader can open a friends-first car and unpaid invitations release at the deadline", () => {
  const state = createSeedState();
  const session = state.sessions[0];
  const car = state.carGroups.find(item => item.sessionId === session.id)!;
  const leader = state.users[0].id;
  const player = state.users[1].id;
  car.leaderUserId = leader;
  const before = new Date(Date.parse(car.grabEndsAt) - 60_000).toISOString();
  state.invitations.push({ id: "car-access-invite", carGroupId: car.id, inviterUserId: leader, inviteeUserId: player, status: "pending", createdAt: before });
  const service = new JubenService(state);
  const view = (nowIso: string) => service.getSessionDetail(session.id, player, nowIso).carGroups.find(item => item.id === car.id)!;
  assert.equal(view(before).currentUserCanEnter, false);
  assert.throws(() => service.setCarAccess({ carGroupId: car.id, operatorUserId: player, accessMode: "public", nowIso: before }), /车主/);
  service.setCarAccess({ carGroupId: car.id, operatorUserId: leader, accessMode: "public", nowIso: before });
  assert.equal(view(before).currentUserCanEnter, true);
  assert.equal(state.invitations[0].status, "revoked");
  service.setCarAccess({ carGroupId: car.id, operatorUserId: leader, accessMode: "friends_first", nowIso: before });
  state.invitations[0].status = "accepted";
  assert.equal(view(before).currentUserCanEnter, true);
  assert.equal(view(car.grabEndsAt).status, "carpooling");
  assert.equal(state.invitations[0].status, "revoked");
});

test("returns mixed search results for a keyword", () => {
  const service = new JubenService(createSeedState());

  const results = service.search({ keyword: "镜海", type: "all" });

  assert.equal(results.some((entry) => entry.type === "grab"), true);
  assert.equal(results.some((entry) => entry.type === "script"), true);
});

test("publishing after deleted sessions uses an unused session id", () => {
  const state = createSeedState();
  state.sessions = [state.sessions[1]];
  state.sessions[0].id = "session-7";
  const service = new JubenService(state);

  const published = service.publishSession({
    operatorUserId: "user-merchant",
    scriptId: "script-qian-dao-1",
    storeId: "store-mist",
    dmId: "dm-river",
    title: "新场次",
    startsAt: "2099-09-06T20:00:00+08:00",
    price: 268,
    vipEnabled: false,
    publicWindowStartsAt: "2099-09-06T11:00:00+08:00",
    grabEndsAt: "2099-09-06T17:00:00+08:00",
    carpoolEndsAt: "2099-09-06T19:00:00+08:00",
    roles: [
      { name: "角色甲", summary: "简介甲" },
      { name: "角色乙", summary: "简介乙" }
    ]
  });

  assert.equal(published.id, "session-8");
});

test("friend request lifecycle enables friend-only direct messages", () => {
  const service = new JubenService(createSeedState());
  const request = service.createFriendRequest({ requesterUserId: "user-aurora", recipientUserId: "user-caden", reason: "一起约情感本", source: "profile" });

  assert.equal(service.getFriendStatus("user-aurora", "user-caden"), "outgoing_pending");
  assert.equal(service.getFriendStatus("user-caden", "user-aurora"), "incoming_pending");
  service.acceptFriendRequest(request.id, "user-caden");
  assert.equal(service.listFriends("user-aurora").some((user) => user.id === "user-caden"), true);

  const chat = service.getOrCreateDirectChat("user-aurora", "user-caden");
  const message = service.postDirectMessage(chat.id, "user-aurora", "下次一起约本");
  assert.equal(message.content, "下次一起约本");
  assert.throws(() => service.getOrCreateDirectChat("user-nova", "user-caden"), /成为好友后才能聊天/);

  service.blockUser("user-caden", "user-aurora");
  assert.equal(service.getFriendStatus("user-aurora", "user-caden"), "blocked");
  assert.throws(() => service.postDirectMessage(chat.id, "user-aurora", "继续聊天"), /成为好友后才能聊天|当前无法聊天/);
});

test("friend leader can select a session, car and role to invite a friend", () => {
  const service = new JubenService(createSeedState());
  const request = service.createFriendRequest({ requesterUserId: "user-aurora", recipientUserId: "user-caden", reason: "一起约本", source: "profile" });
  service.acceptFriendRequest(request.id, "user-caden");
  const locked = service.lockRole({ sessionId: "session-mirror", carGroupId: "session-mirror-car-1", userId: "user-aurora", roleId: "session-mirror-car-1-role-lan", nowIso: "2026-07-10T10:05:00+08:00" });
  service.payOrder({ orderId: locked.order.id, userId: "user-aurora", nowIso: "2026-07-10T10:06:00+08:00" });

  const sessions = service.listInvitableSessions("user-aurora", "user-caden", "2026-07-10T10:07:00+08:00");
  assert.equal(sessions.length > 0, true);
  const car = sessions[0].carGroups[0];
  const invitation = service.inviteFriendToSession({ inviterUserId: "user-aurora", inviteeUserId: "user-caden", carGroupId: car.id, roleId: car.roles[0].id, nowIso: "2026-07-10T10:07:00+08:00" });
  assert.equal(invitation.inviteeUserId, "user-caden");
  assert.equal(invitation.roleId, car.roles[0].id);
  assert.throws(() => service.listInvitableSessions("user-aurora", "user-nova"), /成为好友后才能邀请进场/);
});

test("car group candidates and invitations are limited to friends", () => {
  const service = new JubenService(createSeedState());
  const leaderLock = service.lockRole({ sessionId: "session-mirror", carGroupId: "session-mirror-car-1", userId: "user-aurora", roleId: "session-mirror-car-1-role-lan", nowIso: "2026-07-10T11:05:00+08:00" });
  service.payOrder({ orderId: leaderLock.order.id, userId: "user-aurora", nowIso: "2026-07-10T11:06:00+08:00" });

  assert.equal(service.listCarGroupCandidates({ carGroupId: "session-mirror-car-1", userId: "user-aurora" }).some((user) => user.id === "user-caden"), false);
  assert.throws(() => service.createInvitation({ carGroupId: "session-mirror-car-1", inviterUserId: "user-aurora", inviteeUserId: "user-caden", nowIso: "2026-07-10T11:07:00+08:00" }), /好友/);
  const friendRequest = service.createFriendRequest({ requesterUserId: "user-aurora", recipientUserId: "user-caden", reason: "一起约本", source: "profile" });
  service.acceptFriendRequest(friendRequest.id, "user-caden");
  assert.equal(service.listCarGroupCandidates({ carGroupId: "session-mirror-car-1", userId: "user-aurora" }).some((user) => user.id === "user-caden"), true);
  assert.equal(service.createInvitation({ carGroupId: "session-mirror-car-1", inviterUserId: "user-aurora", inviteeUserId: "user-caden", nowIso: "2026-07-10T11:08:00+08:00" }).inviteeUserId, "user-caden");
});

test("searches only actionable sessions by default and keeps grab/carpool categories separate", () => {
  const service = new JubenService(createSeedState());
  const grabs = service.search({ keyword: "镜海", type: "grab", availableOnly: true, nowIso: "2026-07-10T10:05:00+08:00" });
  const carpools = service.search({ keyword: "镜海", type: "carpool", availableOnly: true, nowIso: "2026-07-10T18:00:00+08:00" });
  const sessions = service.search({ keyword: "镜海", type: "session", availableOnly: true, nowIso: "2026-07-10T18:00:00+08:00" });

  assert.equal(grabs.every((entry) => entry.type === "grab"), true);
  assert.equal(carpools.every((entry) => entry.type === "carpool"), true);
  assert.equal(sessions.every((entry) => entry.type === "grab" || entry.type === "carpool"), true);
  assert.equal(grabs.every((entry) => !entry.subtitle.includes("已结束")), true);
});

test("lists scripts with keyword, type and pagination filters", () => {
  const service = new JubenService(createSeedState());

  const result = service.listScripts({ keyword: "阿依达", type: "情感", page: 1, pageSize: 6 });

  assert.equal(result.page, 1);
  assert.equal(result.pageSize, 6);
  assert.equal(result.total, 1);
  assert.equal(result.items[0].title, "阿依达");
});

test("updates profile preferences and returns a privacy-safe public profile", () => {
  const service = new JubenService(createSeedState());

  const updated = service.updateProfile("user-aurora", {
    avatarUrl: "/uploads/avatars/aurora.jpg",
    signature: "今晚想玩一场高共鸣情感本",
    preferredScriptTypes: ["情感"],
    preferredEmotions: ["高共鸣"],
    preferredArea: "天河",
    maxDistanceKm: 5,
    acceptLastMinuteCarpool: true,
    preferVipSessions: true,
    publicProfileEnabled: true,
    notificationPreferences: { grabOpening: true, community: false }
  });

  assert.equal(updated.signature, "今晚想玩一场高共鸣情感本");
  assert.deepEqual(updated.preferredEmotions, ["高共鸣"]);

  const publicProfile = service.getPublicProfile("user-aurora");
  assert.equal(publicProfile.phone, undefined);
  assert.equal(publicProfile.orders, undefined);
  assert.equal(publicProfile.signature, "今晚想玩一场高共鸣情感本");
});

test("vip first round blocks non vip and allows merchant vip", () => {
  const service = new JubenService(createSeedState());

  assert.throws(
    () =>
      service.lockRole({
        sessionId: "session-mirror",
        userId: "user-caden",
        roleId: "role-lan",
        nowIso: "2026-07-10T10:05:00+08:00"
      }),
    /当前仅 VIP 可抢/
  );

  const result = service.lockRole({
    sessionId: "session-mirror",
    userId: "user-aurora",
    roleId: "role-lan",
    nowIso: "2026-07-10T10:05:00+08:00"
  });

  assert.equal(result.lock.status, "locked");
  assert.equal(result.order.status, "pending_payment");
  assert.equal(result.order.roleName, "岚");
});

test("session whitelist user can join vip first round", () => {
  const service = new JubenService(createSeedState());

  const result = service.lockRole({
    sessionId: "session-mirror",
    userId: "user-nova",
    roleId: "role-xi",
    nowIso: "2026-07-10T10:05:00+08:00"
  });

  assert.equal(result.lock.status, "locked");
});

test("same role cannot be locked twice and same user cannot hold two roles", () => {
  const service = new JubenService(createSeedState());

  service.lockRole({
    sessionId: "session-mirror",
    userId: "user-aurora",
    roleId: "role-lan",
    nowIso: "2026-07-10T10:05:00+08:00"
  });

  assert.throws(
    () =>
      service.lockRole({
        sessionId: "session-mirror",
        userId: "user-nova",
        roleId: "role-lan",
        nowIso: "2026-07-10T10:06:00+08:00"
      }),
    /角色刚刚被抢走/
  );

  assert.throws(
    () =>
      service.lockRole({
        sessionId: "session-mirror",
        userId: "user-aurora",
        roleId: "role-xi",
        nowIso: "2026-07-10T10:06:00+08:00"
      }),
    /你已在该场次锁定或购买了角色/
  );
});

test("user can release a lock before switching role", () => {
  const service = new JubenService(createSeedState());

  const first = service.lockRole({
    sessionId: "session-mirror",
    userId: "user-aurora",
    roleId: "role-lan",
    nowIso: "2026-07-10T10:05:00+08:00"
  });
  service.releaseLock({ lockId: first.lock.id, userId: "user-aurora" });
  const second = service.lockRole({
    sessionId: "session-mirror",
    userId: "user-aurora",
    roleId: "role-xi",
    nowIso: "2026-07-10T10:06:00+08:00"
  });

  assert.equal(second.order.roleName, "汐");
});

test("payment confirms role and adds user to chat", () => {
  const service = new JubenService(createSeedState());

  const result = service.lockRole({
    sessionId: "session-mirror",
    userId: "user-aurora",
    roleId: "role-lan",
    nowIso: "2026-07-10T10:05:00+08:00"
  });
  const paid = service.payOrder({
    orderId: result.order.id,
    userId: "user-aurora",
    nowIso: "2026-07-10T10:08:00+08:00"
  });
  const chats = service.listChats("user-aurora");

  assert.equal(paid.order.status, "paid");
  assert.equal(chats.length, 1);
  assert.equal(paid.chat.memberIdentities[0].roleName, "岚");
});

test("chat summaries count incoming unread messages until the member marks them read", () => {
  const state = createSeedState();
  state.chats.push({
    id: "chat-unread",
    sessionId: "session-mirror",
    title: "Unread test chat",
    memberIdentities: [
      { userId: "user-aurora", orderId: "order-aurora", activeMode: "self", roleId: "role-lan", roleName: "岚" },
      { userId: "user-caden", orderId: "order-caden", activeMode: "self", roleId: "role-xi", roleName: "汐" }
    ],
    messages: []
  });
  const service = new JubenService(state);

  service.postChatMessage({ chatId: "chat-unread", userId: "user-aurora", content: "Meet at the store at seven." });

  assert.equal(service.listChats("user-caden")[0].unreadCount, 1);
  service.markChatRead({ chatId: "chat-unread", userId: "user-caden" });
  assert.equal(service.listChats("user-caden")[0].unreadCount, 0);
});

test("expired lock releases the role and blocks late payment", () => {
  const service = new JubenService(createSeedState());

  const result = service.lockRole({
    sessionId: "session-mirror",
    userId: "user-aurora",
    roleId: "role-lan",
    nowIso: "2026-07-10T10:05:00+08:00"
  });

  assert.throws(
    () =>
      service.payOrder({
        orderId: result.order.id,
        userId: "user-aurora",
        nowIso: "2026-07-10T10:16:00+08:00"
      }),
    /支付超时/
  );

  const second = service.lockRole({
    sessionId: "session-mirror",
    userId: "user-nova",
    roleId: "role-lan",
    nowIso: "2026-07-10T10:17:00+08:00"
  });

  assert.equal(second.lock.status, "locked");
});

test("public phase allows normal user and grab end moves to carpooling", () => {
  const service = new JubenService(createSeedState());

  const publicLock = service.lockRole({
    sessionId: "session-mirror",
    userId: "user-caden",
    roleId: "role-lan",
    nowIso: "2026-07-10T11:05:00+08:00"
  });
  const detail = service.getSessionDetail("session-mirror", "user-caden", "2026-07-10T17:05:00+08:00");

  assert.equal(publicLock.lock.status, "locked");
  assert.equal(detail.status, "carpooling");
});

test("merchant or assigned dm can cancel and paid orders enter refund", () => {
  const service = new JubenService(createSeedState());

  const result = service.lockRole({
    sessionId: "session-mirror",
    userId: "user-aurora",
    roleId: "role-lan",
    nowIso: "2026-07-10T10:05:00+08:00"
  });
  service.payOrder({
    orderId: result.order.id,
    userId: "user-aurora",
    nowIso: "2026-07-10T10:06:00+08:00"
  });
  const cancelled = service.cancelSession({
    sessionId: "session-mirror",
    operatorUserId: "user-dm"
  });
  const profile = service.getProfile("user-aurora");

  assert.equal(cancelled.status, "cancelled");
  assert.equal(profile.orders[0].status, "refund_pending");
});

test("merchant publishes session and multiple users complete vip public and carpool flow", () => {
  const service = new JubenService(createSeedState());
  const registered = service.register({
    username: "raven",
    password: "123456",
    phone: "13800000021",
    nickname: "Raven"
  });

  const published = service.publishSession({
    operatorUserId: "user-merchant",
    scriptId: "script-mirror",
    storeId: "store-mist",
    dmId: "dm-river",
    title: "Emotional Test Session",
    startsAt: "2030-07-12T20:00:00+08:00",
    price: 268,
    vipEnabled: true,
    vipWindowStartsAt: "2030-07-12T10:00:00+08:00",
    publicWindowStartsAt: "2030-07-12T11:00:00+08:00",
    grabEndsAt: "2030-07-12T17:00:00+08:00",
    carpoolEndsAt: "2030-07-12T19:00:00+08:00",
    carCount: 2,
    roles: [
      { name: "A", summary: "quiet emotional role" },
      { name: "B", summary: "warm emotional role" },
      { name: "C", summary: "late carpool role" }
    ]
  });

  assert.equal(published.merchantId, "merchant-mist");
  assert.equal(published.roles.length, 3);
  assert.equal(published.status, "scheduled");

  assert.throws(
    () =>
      service.lockRole({
        sessionId: published.id,
        userId: "user-caden",
        roleId: published.roles[0].id,
        nowIso: "2030-07-12T10:05:00+08:00"
      }),
    /VIP/
  );

  const vipLock = service.lockRole({
    sessionId: published.id,
    userId: "user-aurora",
    roleId: published.roles[0].id,
    nowIso: "2030-07-12T10:06:00+08:00"
  });
  const vipPaid = service.payOrder({
    orderId: vipLock.order.id,
    userId: "user-aurora",
    nowIso: "2030-07-12T10:07:00+08:00"
  });

  const cadenFriendRequest = service.createFriendRequest({ requesterUserId: "user-aurora", recipientUserId: "user-caden", reason: "一起约本", source: "profile" });
  service.acceptFriendRequest(cadenFriendRequest.id, "user-caden");
  const registeredFriendRequest = service.createFriendRequest({ requesterUserId: "user-aurora", recipientUserId: registered.user.id, reason: "一起约本", source: "profile" });
  service.acceptFriendRequest(registeredFriendRequest.id, registered.user.id);

  const carGroupId = published.carGroups[0].id;
  const cadenInvitation = service.createInvitation({
    carGroupId,
    inviterUserId: "user-aurora",
    inviteeUserId: "user-caden",
    nowIso: "2030-07-12T11:04:00+08:00"
  });
  service.acceptInvitation({
    invitationId: cadenInvitation.id,
    userId: "user-caden",
    nowIso: "2030-07-12T11:04:30+08:00"
  });
  const publicLock = service.lockRole({
    sessionId: published.id,
    carGroupId,
    userId: "user-caden",
    roleId: published.carGroups[0].roles[1].id,
    nowIso: "2030-07-12T11:05:00+08:00"
  });
  service.payOrder({
    orderId: publicLock.order.id,
    userId: "user-caden",
    nowIso: "2030-07-12T11:06:00+08:00"
  });

  const carpoolDetail = service.getSessionDetail(published.id, registered.user.id, "2030-07-12T17:05:00+08:00");
  assert.equal(carpoolDetail.status, "carpooling");
  assert.equal(carpoolDetail.carGroups[0].remainingSeats, 1);
  assert.equal(carpoolDetail.carGroups[1].remainingSeats, 3);

  const invitation = service.createInvitation({
    carGroupId,
    inviterUserId: "user-aurora",
    inviteeUserId: registered.user.id,
    nowIso: "2030-07-12T11:07:30+08:00"
  });
  service.acceptInvitation({
    invitationId: invitation.id,
    userId: registered.user.id,
    nowIso: "2030-07-12T11:08:00+08:00"
  });
  const carpoolLock = service.lockRole({
    sessionId: published.id,
    carGroupId,
    userId: registered.user.id,
    roleId: published.carGroups[0].roles[2].id,
    nowIso: "2030-07-12T17:06:00+08:00"
  });
  const carpoolPaid = service.payOrder({
    orderId: carpoolLock.order.id,
    userId: registered.user.id,
    nowIso: "2030-07-12T17:07:00+08:00"
  });
  const formed = service.getSessionDetail(published.id, registered.user.id, "2030-07-12T17:08:00+08:00");

  assert.equal(vipPaid.order.status, "paid");
  assert.equal(carpoolPaid.order.status, "paid");
  assert.equal(formed.status, "carpooling");
  assert.equal(formed.carGroups[0].status, "formed");
  assert.equal(formed.carGroups[1].status, "carpooling");
});

test("merchant workbench returns owned scripts, dms and sessions only", () => {
  const service = new JubenService(createSeedState());
  const workbench = service.getMerchantWorkbench("user-merchant");

  assert.equal(workbench.stores.every((store) => store.merchantId === "merchant-mist"), true);
  assert.equal(workbench.scripts.some((script) => script.id === "script-mirror"), true);
  assert.equal(workbench.dms.every((dm) => dm.residentStoreId === "store-mist"), true);
  assert.equal(workbench.sessions.every((session) => session.merchantId === "merchant-mist"), true);
});

test("merchant cannot publish a session that starts too soon", () => {
  const service = new JubenService(createSeedState());
  const soon = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  assert.throws(() => service.publishSession({
    operatorUserId: "user-merchant",
    scriptId: "script-mirror",
    storeId: "store-mist",
    dmId: "dm-river",
    startsAt: soon,
    price: 268,
    vipEnabled: false,
    publicWindowStartsAt: new Date(Date.now() - 9 * 60 * 60 * 1000).toISOString(),
    grabEndsAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
    carpoolEndsAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    roles: [{ name: "A", summary: "role" }, { name: "B", summary: "role" }]
  }), /15 分钟/);
});

test("merchant published session can whitelist a normal player for vip first round", () => {
  const service = new JubenService(createSeedState());

  const published = service.publishSession({
    operatorUserId: "user-merchant",
    scriptId: "script-mirror",
    storeId: "store-mist",
    dmId: "dm-river",
    title: "Whitelist Session",
    startsAt: "2030-07-13T20:00:00+08:00",
    price: 268,
    vipEnabled: true,
    vipWindowStartsAt: "2030-07-13T10:00:00+08:00",
    publicWindowStartsAt: "2030-07-13T11:00:00+08:00",
    grabEndsAt: "2030-07-13T17:00:00+08:00",
    carpoolEndsAt: "2030-07-13T19:00:00+08:00",
    whitelistUserIds: ["user-caden"],
    roles: [
      { name: "A", summary: "whitelisted role" },
      { name: "B", summary: "another role" }
    ]
  });

  const locked = service.lockRole({
    sessionId: published.id,
    userId: "user-caden",
    roleId: published.roles[0].id,
    nowIso: "2030-07-13T10:05:00+08:00"
  });

  assert.equal(locked.lock.status, "locked");
});

test("publishing a session creates independent car groups with copied script roles", () => {
  const service = new JubenService(createSeedState());

  const published = service.publishSession({
    operatorUserId: "user-merchant",
    scriptId: "script-mirror",
    storeId: "store-mist",
    dmId: "dm-river",
    title: "Two Car Emotional Session",
    startsAt: "2030-07-14T20:00:00+08:00",
    price: 268,
    vipEnabled: false,
    publicWindowStartsAt: "2030-07-14T11:00:00+08:00",
    grabEndsAt: "2030-07-14T17:00:00+08:00",
    carpoolEndsAt: "2030-07-14T19:00:00+08:00",
    carCount: 2,
    roles: [
      { name: "A", summary: "first role" },
      { name: "B", summary: "second role" },
      { name: "C", summary: "third role" }
    ]
  });

  assert.equal(published.carGroups.length, 2);
  assert.deepEqual(published.carGroups.map((car) => car.carNumber), [1, 2]);
  assert.equal(published.carGroups[0].capacity, 3);
  assert.equal(published.carGroups[1].roles.length, 3);
  assert.notEqual(published.carGroups[0].roles[0].id, published.carGroups[1].roles[0].id);
});

test("an underfilled leader car opens to public carpool after the grab deadline", () => {
  const service = new JubenService(createSeedState());
  const session = service.getSessionDetail("session-mirror", "user-aurora", "2026-07-10T10:05:00+08:00");
  const carGroup = session.carGroups[0];

  const leaderLock = service.lockRole({
    sessionId: session.id,
    carGroupId: carGroup.id,
    userId: "user-aurora",
    roleId: carGroup.roles[0].id,
    nowIso: "2026-07-10T10:05:00+08:00"
  });
  service.payOrder({ orderId: leaderLock.order.id, userId: "user-aurora", nowIso: "2026-07-10T10:06:00+08:00" });

  assert.throws(
    () => service.lockRole({
      sessionId: session.id,
      carGroupId: carGroup.id,
      userId: "user-caden",
      roleId: carGroup.roles[1].id,
      nowIso: "2026-07-10T11:05:00+08:00"
    })
  );

  const publicLock = service.lockRole({
    sessionId: session.id,
    carGroupId: carGroup.id,
    userId: "user-caden",
    roleId: carGroup.roles[1].id,
    nowIso: "2026-07-10T17:05:00+08:00"
  });
  const detail = service.getSessionDetail(session.id, "user-caden", "2026-07-10T17:05:00+08:00");

  assert.equal(publicLock.order.carGroupId, carGroup.id);
  assert.equal(detail.carGroups[0].status, "carpooling");
});

test("merchant can cancel an unfilled car after carpool closes and refund paid orders", () => {
  const service = new JubenService(createSeedState());
  const session = service.getSessionDetail("session-mirror", "user-aurora", "2026-07-10T10:05:00+08:00");
  const carGroup = session.carGroups[0];
  const leaderLock = service.lockRole({
    sessionId: session.id,
    carGroupId: carGroup.id,
    userId: "user-aurora",
    roleId: carGroup.roles[0].id,
    nowIso: "2026-07-10T10:05:00+08:00"
  });
  service.payOrder({ orderId: leaderLock.order.id, userId: "user-aurora", nowIso: "2026-07-10T10:06:00+08:00" });

  const cancelled = service.cancelCarGroup({
    carGroupId: carGroup.id,
    operatorUserId: "user-merchant",
    nowIso: "2026-07-10T19:05:00+08:00"
  });
  const profile = service.getProfile("user-aurora");

  assert.equal(cancelled.status, "cancelled");
  assert.equal(profile.orders.find((order) => order.id === leaderLock.order.id)?.status, "refund_pending");
});

test("community posts filter by channel and expose viewer interaction flags", () => {
  const service = new JubenService(createSeedState());

  const localPosts = service.listCommunityPosts({ channel: "local", userId: "user-aurora" });

  assert.ok(localPosts.items.length > 0);
  assert.ok(localPosts.items.every((post) => post.channel === "local"));
  assert.equal(localPosts.items[0].liked, false);
  assert.equal(localPosts.items[0].author.nickname, "Aurora");
});

test("community posts search title body and topics case-insensitively", () => {
  const service = new JubenService(createSeedState());
  service.createCommunityPost({
    authorUserId: "user-aurora",
    channel: "script",
    title: "Lanterns after the ending",
    body: "A quiet reflection from the harbor session.",
    images: [],
    topics: ["Emotional", "Harbor"],
    city: "广州",
    spoilerLevel: "no_spoiler"
  });

  const posts = service.listCommunityPosts({ keyword: "LANTERN" });

  assert.equal(posts.total, 1);
  assert.equal(posts.items[0].title, "Lanterns after the ending");
});

test("community post supports toggled likes and chronological comments", () => {
  const service = new JubenService(createSeedState());
  const post = service.createCommunityPost({
    authorUserId: "user-aurora",
    channel: "script",
    title: "After the ending",
    body: "I am still thinking about the final choice.",
    images: [],
    topics: ["情感本"],
    city: "广州",
    spoilerLevel: "no_spoiler"
  });

  assert.equal(service.toggleCommunityLike(post.id, "user-caden").liked, true);
  service.createCommunityComment(post.id, { authorUserId: "user-caden", content: "Same here." });

  assert.equal(service.getCommunityPost(post.id, "user-caden").comments[0].content, "Same here.");
});

test("community activity notifies post authors about other players comments and likes", () => {
  const service = new JubenService(createSeedState());
  const post = service.createCommunityPost({
    authorUserId: "user-aurora",
    channel: "local",
    title: "A quiet table after midnight",
    body: "Sharing a small emotional-book memory from tonight.",
    images: [],
    topics: ["情感本"],
    city: "广州",
    spoilerLevel: "no_spoiler"
  });

  service.createCommunityComment(post.id, { authorUserId: "user-caden", content: "I felt that ending too." });
  service.toggleCommunityLike(post.id, "user-caden");

  const activities = service.listCommunityActivities("user-aurora");
  assert.deepEqual(activities.map((activity) => activity.type).sort(), ["comment", "like"]);
  assert.equal(activities.every((activity) => !activity.readAt), true);
  service.markCommunityActivitiesRead({ userId: "user-aurora" });
  assert.equal(service.listCommunityActivities("user-aurora").every((activity) => !!activity.readAt), true);
});

test("community comments expose the activity recipient for realtime delivery", () => {
  const service = new JubenService(createSeedState());
  const post = service.createCommunityPost({
    authorUserId: "user-aurora",
    channel: "local",
    title: "A table worth remembering",
    body: "A reflection shared after an emotional-book session.",
    images: [],
    topics: ["情感本"],
    city: "广州",
    spoilerLevel: "no_spoiler"
  });

  const comment = service.createCommunityComment(post.id, { authorUserId: "user-caden", content: "Thank you for sharing this." });

  assert.equal(comment.activityRecipientUserId, "user-aurora");
});

test("repeated unread likes collapse into one community activity", () => {
  const service = new JubenService(createSeedState());
  const post = service.createCommunityPost({
    authorUserId: "user-aurora",
    channel: "local",
    title: "A gentle aftercare note",
    body: "Sharing a small reflection after tonight's emotional session.",
    images: [],
    topics: ["aftercare"],
    city: "骞垮窞",
    spoilerLevel: "no_spoiler"
  });

  service.toggleCommunityLike(post.id, "user-caden");
  service.toggleCommunityLike(post.id, "user-caden");
  service.toggleCommunityLike(post.id, "user-caden");

  const likes = service.listCommunityActivities("user-aurora").filter((activity) => activity.type === "like");
  assert.equal(likes.length, 1);
});

test("home feed exposes community highlights", () => {
  const service = new JubenService(createSeedState());

  const home = service.getHomeFeed("user-aurora");

  assert.ok(home.communityHighlights.length <= 2);
  assert.ok(home.communityHighlights.length > 0);
  assert.ok(home.communityHighlights.every((post) => post.city === "广州"));
  assert.ok(home.communityHighlights.every((post) => typeof post.author.nickname === "string" && typeof post.commentsCount === "number"));
});

test("home feed aggregates local community topics for discovery", () => {
  const service = new JubenService(createSeedState());

  const home = service.getHomeFeed("user-aurora");

  assert.ok(home.communityTopics.length > 0);
  assert.ok(home.communityTopics.every((topic) => topic.name.length > 0 && topic.count > 0));
});
