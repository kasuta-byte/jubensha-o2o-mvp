import { PrismaClient, type Prisma } from "@prisma/client";
import type { StateStore } from "./store.js";
import type {
  AccountRole,
  CarGroup,
  CarGroupRole,
  CarInvitation,
  CommunityComment,
  CommunityActivity,
  CommunityFavorite,
  CommunityLike,
  CommunityPost,
  CommunityReport,
  ChatMemberIdentity,
  DmProfile,
  DmBooking,
  DmMonthlyPlan,
  DmSlot,
  DirectChat,
  DirectMessage,
  FriendRequest,
  Friendship,
  LockStatus,
  OrderStatus,
  Session,
  SessionReminder,
  SessionStatus,
  SessionType,
  RuntimeState,
  UserProfile
  ,UserBlock
} from "./types.js";

function iso(value: Date | string | null | undefined) {
  if (!value) return undefined;
  return new Date(value).toISOString();
}

function date(value: string | undefined) {
  return value ? new Date(value) : undefined;
}

function json<T>(value: T): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

export class PrismaStateStore implements StateStore {
  constructor(private readonly prisma = new PrismaClient()) {}

  async load(): Promise<RuntimeState> {
    return this.prisma.$transaction((tx) => this.loadFrom(tx), { isolationLevel: "RepeatableRead", timeout: 60000 });
  }

  private async loadFrom(client: Prisma.TransactionClient): Promise<RuntimeState> {
    const [dmConfigs, dmPlans, dmBookings, storeMembershipLevels, storeMemberships] = await Promise.all([
      client.dmScriptConfig.findMany({ include: { roles: { include: { capabilities: true } } } }),
      client.dmMonthlyPlan.findMany(), client.dmBooking.findMany(),
      client.storeMembershipLevel.findMany(), client.storeMembership.findMany()
    ]);
    const [users, merchants, merchantVips, sessionWhitelists, reminders, scripts, stores, dms, sessions, carGroups, invitations, locks, orders, aiEntries, communityPosts, communityComments, communityLikes, communityFavorites, communityReports, communityActivities, friendRequests, friendships, userBlocks, directChats] =
      await Promise.all([
        client.user.findMany(),
        client.merchant.findMany(),
        client.merchantVip.findMany(),
        client.sessionWhitelist.findMany(),
        client.sessionReminder.findMany(),
        client.script.findMany(),
        client.store.findMany(),
        client.dmProfile.findMany(),
        client.session.findMany({ include: { roles: true } }),
        client.carGroup.findMany({ include: { roles: true } }),
        client.carInvitation.findMany(),
        client.roleLock.findMany(),
        client.order.findMany(),
        client.aiChatEntry.findMany(),
        client.communityPost.findMany(),
        client.communityComment.findMany(),
        client.communityLike.findMany(),
        client.communityFavorite.findMany(),
        client.communityReport.findMany(),
        client.communityActivity.findMany()
        ,client.friendRequest.findMany(),
        client.friendship.findMany(),
        client.userBlock.findMany(),
        client.directChat.findMany({ include: { messages: true } })
      ]);

    const chatThreads = await client.chatThread.findMany({
      include: {
        members: true,
        messages: true
      }
    });

    return {
      storeMembershipLevels,
      storeMemberships,
      dmScriptConfigs: dmConfigs.map((config) => {
        const byDm = new Map<string, string[]>();
        for (const role of config.roles) for (const capability of role.capabilities) {
          byDm.set(capability.dmId, [...(byDm.get(capability.dmId) ?? []), role.id]);
        }
        return { id: config.id, merchantId: config.merchantId, scriptId: config.scriptId,
          durationMinutes: config.durationMinutes,
          roles: config.roles.map((role) => ({ id: role.id, name: role.name, summary: role.summary })),
          capabilities: [...byDm].map(([dmId, roleIds]) => ({ dmId, roleIds })) };
      }),
      dmMonthlyPlans: dmPlans.map((plan) => ({ ...plan, days: plan.days as unknown as DmMonthlyPlan["days"] })),
      dmBookings: dmBookings.map((booking) => ({ ...booking, status: booking.status as DmBooking["status"],
        startsAt: booking.startsAt.toISOString(), endsAt: booking.endsAt.toISOString(), expiresAt: iso(booking.expiresAt) })),
      users: users.map(
        (user): UserProfile => ({
          id: user.id,
          username: user.username,
          password: user.password,
          phone: user.phone,
          nickname: user.nickname,
          level: user.level,
          city: user.city,
          avatarUrl: user.avatarUrl ?? undefined,
          gender: (user.gender ?? undefined) as UserProfile["gender"],
          birthday: user.birthday ?? undefined,
          backgroundImageUrl: user.backgroundImageUrl ?? undefined,
          signature: user.signature,
          publicProfileEnabled: user.publicProfileEnabled,
          preferredScriptTypes: user.preferredScriptTypes,
          preferredEmotions: user.preferredEmotions,
          preferredArea: user.preferredArea ?? undefined,
          maxDistanceKm: user.maxDistanceKm ?? undefined,
          acceptLastMinuteCarpool: user.acceptLastMinuteCarpool,
          preferVipSessions: user.preferVipSessions,
          notificationPreferences: (user.notificationPreferences as Record<string, boolean>) || {},
          badges: user.badges,
          roles: user.roles as AccountRole[],
          activeRole: user.activeRole as AccountRole,
          merchantId: user.merchantId ?? undefined,
          dmId: user.dmId ?? undefined,
          merchantVipStoreIds: user.merchantVipStoreIds
        })
      ),
      merchants: merchants.map((merchant) => ({
        id: merchant.id,
        ownerUserId: merchant.ownerUserId,
        name: merchant.name
      })),
      merchantVips: merchantVips.map((entry) => ({
        merchantId: entry.merchantId,
        userId: entry.userId
      })),
      sessionWhitelists: sessionWhitelists.map((entry) => ({
        sessionId: entry.sessionId,
        userId: entry.userId
      })),
      reminders: reminders.map(
        (entry): SessionReminder => ({
          id: entry.id,
          sessionId: entry.sessionId,
          userId: entry.userId,
          kind: entry.kind as SessionReminder["kind"],
          createdAt: entry.createdAt.toISOString()
        })
      ),
      scripts: scripts.map((script) => ({
        id: script.id,
        storeId: script.storeId ?? undefined,
        metadata: (script.metadata ?? undefined) as RuntimeState["scripts"][number]["metadata"],
        title: script.title,
        cover: script.cover,
        type: script.type,
        subType: script.subType,
        publisher: script.publisher,
        releaseDate: script.releaseDate,
        rating: script.rating,
        intro: script.intro,
        detail: script.detail,
        yearRank: script.yearRank,
        seasonRank: script.seasonRank,
        characters: script.characters as unknown as RuntimeState["scripts"][number]["characters"],
        relationshipMap: script.relationshipMap,
        reviews: script.reviews as unknown as RuntimeState["scripts"][number]["reviews"]
      })),
      stores: stores.map((store) => ({
        id: store.id,
        merchantId: store.merchantId,
        name: store.name,
        logo: store.logo,
        heroImage: store.heroImage,
        rating: store.rating,
        averagePrice: store.averagePrice,
        address: store.address,
        city: store.city,
        latitude: store.latitude ?? undefined,
        longitude: store.longitude ?? undefined,
        phone: store.phone,
        openHours: store.openHours,
        noonStartsAt: store.noonStartsAt,
        eveningStartsAt: store.eveningStartsAt,
        popularity: store.popularity,
        distanceKm: store.distanceKm,
        hotComment: store.hotComment,
        reviews: store.reviews as unknown as RuntimeState["stores"][number]["reviews"]
      })),
      dms: dms.map(
        (dm): DmProfile => ({
          id: dm.id,
          userId: dm.userId,
          name: dm.name,
          alias: dm.alias,
          avatar: dm.avatar,
          gender: dm.gender as DmProfile["gender"],
          rating: dm.rating,
          city: dm.city,
          residentStoreId: dm.residentStoreId,
          residentStoreName: dm.residentStoreName,
          popularity: dm.popularity,
          distanceKm: dm.distanceKm,
          yearRank: dm.yearRank,
          seasonRank: dm.seasonRank,
          specialties: dm.specialties,
          hotComment: dm.hotComment,
          reviews: dm.reviews as unknown as DmProfile["reviews"]
        })
      ),
      carGroups: carGroups.map(
        (carGroup): CarGroup => ({
          id: carGroup.id,
          sessionId: carGroup.sessionId,
          carNumber: carGroup.carNumber,
          capacity: carGroup.capacity,
          leaderUserId: carGroup.leaderUserId ?? undefined,
          accessMode: carGroup.accessMode === "public" || carGroup.accessMode === "friends_first" ? carGroup.accessMode : undefined,
          ...(carGroup.dropScope || carGroup.dropRecipientIds.length ? {
            dropScope: carGroup.dropScope === "public" && !carGroup.dropRecipientIds.length ? "public" as const : "targeted" as const,
            dropRecipientIds: carGroup.dropRecipientIds
          } : {}),
          status: carGroup.status as CarGroup["status"],
          grabEndsAt: carGroup.grabEndsAt.toISOString(),
          carpoolEndsAt: carGroup.carpoolEndsAt.toISOString(),
          createdAt: carGroup.createdAt.toISOString(),
          roles: carGroup.roles.map(
            (role): CarGroupRole => ({
              id: role.id,
              carGroupId: role.carGroupId,
              sourceScriptRoleId: role.sourceScriptRoleId,
              name: role.name,
              summary: role.summary,
              claimedByOrderId: role.claimedByOrderId ?? undefined,
              lockedByLockId: role.lockedByLockId ?? undefined,
              lockExpiresAt: iso(role.lockExpiresAt)
            })
          )
        })
      ),
      invitations: invitations.map(
        (invitation): CarInvitation => ({
        id: invitation.id,
        carGroupId: invitation.carGroupId,
        inviterUserId: invitation.inviterUserId,
        inviteeUserId: invitation.inviteeUserId,
        roleId: invitation.roleId ?? undefined,
          status: invitation.status as CarInvitation["status"],
          orderId: invitation.orderId ?? undefined,
          reservedAt: invitation.reservedAt.toISOString(),
          acceptedAt: iso(invitation.acceptedAt),
          fulfilledAt: iso(invitation.fulfilledAt),
          createdAt: invitation.createdAt.toISOString()
        })
      ),
      sessions: sessions.map(
        (session): Session => ({
          id: session.id,
          type: session.type as SessionType,
          merchantId: session.merchantId,
          scriptId: session.scriptId,
          storeId: session.storeId,
          dmId: session.dmId ?? undefined,
          dmSelectionMode: session.dmSelectionMode as Session["dmSelectionMode"],
          dmCandidateIds: session.dmCandidateIds,
          durationMinutes: session.durationMinutes ?? undefined,
          slot: (session.slot ?? undefined) as DmSlot | undefined,
          endsAt: iso(session.endsAt),
          title: session.title,
          startsAt: session.startsAt.toISOString(),
          location: session.location,
          city: session.city,
          price: session.price,
          popularity: session.popularity,
          distanceKm: session.distanceKm,
          scriptType: session.scriptType,
          scriptPublisher: session.scriptPublisher,
          scriptRating: session.scriptRating,
          storeRating: session.storeRating,
          dmRating: session.dmRating,
          yearRank: session.yearRank,
          seasonRank: session.seasonRank,
          status: session.status as SessionStatus,
          vipEnabled: session.vipEnabled,
          vipWindowStartsAt: iso(session.vipWindowStartsAt),
          publicWindowStartsAt: session.publicWindowStartsAt.toISOString(),
          grabEndsAt: session.grabEndsAt.toISOString(),
          carpoolEndsAt: session.carpoolEndsAt.toISOString(),
          roles: session.roles.map((role) => ({
            id: role.id,
            name: role.name,
            summary: role.summary,
            claimedByOrderId: role.claimedByOrderId ?? undefined,
            lockedByLockId: role.lockedByLockId ?? undefined,
            lockExpiresAt: iso(role.lockExpiresAt)
          }))
        })
      ),
      locks: locks.map((lock) => ({
        id: lock.id,
        sessionId: lock.sessionId,
        roleId: lock.roleId,
        userId: lock.userId,
        orderId: lock.orderId,
        status: lock.status as LockStatus,
        expiresAt: lock.expiresAt.toISOString(),
        createdAt: lock.createdAt.toISOString()
      })),
      orders: orders.map((order) => ({
        id: order.id,
        sessionId: order.sessionId,
        carGroupId: order.carGroupId ?? undefined,
        chatId: order.chatId ?? undefined,
        userId: order.userId,
        roleId: order.roleId,
        roleName: order.roleName,
        createdAt: order.createdAt.toISOString(),
        paidAt: iso(order.paidAt),
        status: order.status as OrderStatus
      })),
      chats: chatThreads.map((chat) => ({
        id: chat.id,
        sessionId: chat.sessionId,
        ...(chat.scopeKey === "session" ? {} : { carGroupId: chat.scopeKey }),
        title: chat.title,
        memberIdentities: chat.members.map(
          (member): ChatMemberIdentity => ({
            userId: member.userId,
            orderId: member.orderId,
            activeMode: member.activeMode as "self" | "role",
            roleId: member.roleId,
            roleName: member.roleName,
            lastReadAt: iso(member.lastReadAt)
          })
        ),
        messages: chat.messages.map((message) => ({
          id: message.id,
          senderUserId: message.senderUserId,
          senderName: message.senderName,
          senderIdentityMode: message.senderIdentityMode as "self" | "role",
          senderRoleName: message.senderRoleName ?? undefined,
          content: message.content,
          sentAt: message.sentAt.toISOString()
        }))
      })),
      communityPosts: communityPosts.map(
        (post): CommunityPost => ({
          id: post.id,
          authorUserId: post.authorUserId,
          channel: post.channel as CommunityPost["channel"],
          title: post.title,
          body: post.body,
          images: post.images,
          topics: post.topics,
          city: post.city,
          spoilerLevel: post.spoilerLevel as CommunityPost["spoilerLevel"],
          sessionId: post.sessionId ?? undefined,
          scriptId: post.scriptId ?? undefined,
          location: post.latitude != null && post.longitude != null && post.locationName ? {
            latitude: post.latitude, longitude: post.longitude, name: post.locationName,
            ...(post.locationAddress != null ? { address: post.locationAddress } : {})
          } : undefined,
          createdAt: post.createdAt.toISOString(),
          updatedAt: post.updatedAt.toISOString()
        })
      ),
      communityComments: communityComments.map(
        (comment): CommunityComment => ({
          id: comment.id,
          postId: comment.postId,
          authorUserId: comment.authorUserId,
          content: comment.content,
          createdAt: comment.createdAt.toISOString()
        })
      ),
      communityLikes: communityLikes.map(
        (like): CommunityLike => ({ postId: like.postId, userId: like.userId })
      ),
      communityFavorites: communityFavorites.map(
        (favorite): CommunityFavorite => ({ postId: favorite.postId, userId: favorite.userId })
      ),
      communityReports: communityReports.map(
        (report): CommunityReport => ({
          id: report.id,
          postId: report.postId,
          reporterUserId: report.reporterUserId,
          reason: report.reason as CommunityReport["reason"],
          createdAt: report.createdAt.toISOString()
        })
      ),
      communityActivities: communityActivities.map(
        (activity): CommunityActivity => ({
          id: activity.id,
          recipientUserId: activity.recipientUserId,
          actorUserId: activity.actorUserId,
          postId: activity.postId,
          commentId: activity.commentId ?? undefined,
          type: activity.type as CommunityActivity["type"],
          excerpt: activity.excerpt,
          createdAt: activity.createdAt.toISOString(),
          readAt: iso(activity.readAt)
        })
      ),
      aiEntries: aiEntries.map((entry) => ({
        id: entry.id,
        orderId: entry.orderId,
        roleName: entry.roleName,
        prompt: entry.prompt
      })),
      friendRequests: friendRequests.map((entry): FriendRequest => ({ id: entry.id, requesterUserId: entry.requesterUserId, recipientUserId: entry.recipientUserId, reason: entry.reason, source: entry.source as FriendRequest["source"], status: entry.status as FriendRequest["status"], createdAt: entry.createdAt.toISOString(), handledAt: iso(entry.handledAt) })),
      friendships: friendships.map((entry): Friendship => ({ id: entry.id, userAId: entry.userAId, userBId: entry.userBId, createdAt: entry.createdAt.toISOString(), deletedAt: iso(entry.deletedAt) })),
      userBlocks: userBlocks.map((entry): UserBlock => ({ id: entry.id, blockerUserId: entry.blockerUserId, blockedUserId: entry.blockedUserId, createdAt: entry.createdAt.toISOString() })),
      directChats: directChats.map((entry): DirectChat => ({ id: entry.id, userIds: [entry.userAId, entry.userBId], createdAt: entry.createdAt.toISOString(), updatedAt: entry.updatedAt.toISOString(), messages: entry.messages.map((message): DirectMessage => ({ id: message.id, chatId: message.chatId, senderUserId: message.senderUserId, content: message.content, sentAt: message.sentAt.toISOString() })) }))
    };
  }

  async save(state: RuntimeState): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261014)`;
      await this.saveInto(tx, state);
    }, { timeout: 60000, maxWait: 60000 });
  }

  async mutate<T>(action: (state: RuntimeState) => T | Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261014)`;
      const state = await this.loadFrom(tx);
      const result = await action(state);
      await this.saveInto(tx, state);
      return result;
    }, { timeout: 60000, maxWait: 60000 });
  }

  private async saveInto(tx: Prisma.TransactionClient, state: RuntimeState): Promise<void> {
      await tx.storeMembership.deleteMany();
      await tx.storeMembershipLevel.deleteMany();
      await tx.dmBooking.deleteMany();
      await tx.dmCapability.deleteMany();
      await tx.dmPerformanceRole.deleteMany();
      await tx.dmScriptConfig.deleteMany();
      await tx.dmMonthlyPlan.deleteMany();
      await tx.aiChatEntry.deleteMany();
      await tx.communityActivity.deleteMany();
      await tx.communityReport.deleteMany();
      await tx.communityLike.deleteMany();
      await tx.communityFavorite.deleteMany();
      await tx.communityComment.deleteMany();
      await tx.communityPost.deleteMany();
      await tx.chatMessage.deleteMany();
      await tx.chatMember.deleteMany();
      await tx.chatThread.deleteMany();
      await tx.carInvitation.deleteMany();
      await tx.roleLock.deleteMany();
      await tx.order.deleteMany();
      await tx.carGroupRole.deleteMany();
      await tx.carGroup.deleteMany();
      await tx.sessionReminder.deleteMany();
      await tx.sessionWhitelist.deleteMany();
      await tx.merchantVip.deleteMany();
      await tx.sessionRole.deleteMany();
      await tx.session.deleteMany();
      await tx.dmProfile.deleteMany();
      await tx.store.deleteMany();
      await tx.script.deleteMany();
      await tx.merchant.deleteMany();
      await tx.user.deleteMany();
      await tx.directMessage.deleteMany();
      await tx.directChatMember.deleteMany();
      await tx.directChat.deleteMany();
      await tx.userBlock.deleteMany();
      await tx.friendship.deleteMany();
      await tx.friendRequest.deleteMany();

      for (const user of state.users) {
        await tx.user.create({
          data: {
            id: user.id,
            username: user.username,
            password: user.password,
            phone: user.phone,
            nickname: user.nickname,
            level: user.level,
            city: user.city,
            avatarUrl: user.avatarUrl,
            gender: user.gender,
            birthday: user.birthday,
            backgroundImageUrl: user.backgroundImageUrl,
            signature: user.signature,
            publicProfileEnabled: user.publicProfileEnabled,
            preferredScriptTypes: user.preferredScriptTypes,
            preferredEmotions: user.preferredEmotions,
            preferredArea: user.preferredArea,
            maxDistanceKm: user.maxDistanceKm,
            acceptLastMinuteCarpool: user.acceptLastMinuteCarpool,
            preferVipSessions: user.preferVipSessions,
            notificationPreferences: json(user.notificationPreferences),
            badges: user.badges,
            roles: user.roles,
            activeRole: user.activeRole,
            merchantId: user.merchantId,
            dmId: user.dmId,
            merchantVipStoreIds: user.merchantVipStoreIds
          }
        });
      }

      for (const request of state.friendRequests) {
        await tx.friendRequest.create({ data: { id: request.id, requesterUserId: request.requesterUserId, recipientUserId: request.recipientUserId, reason: request.reason, source: request.source, status: request.status, createdAt: new Date(request.createdAt), handledAt: date(request.handledAt) } });
      }
      for (const friendship of state.friendships) {
        await tx.friendship.create({ data: { id: friendship.id, userAId: friendship.userAId, userBId: friendship.userBId, createdAt: new Date(friendship.createdAt), deletedAt: date(friendship.deletedAt) } });
      }
      for (const block of state.userBlocks) {
        await tx.userBlock.create({ data: { id: block.id, blockerUserId: block.blockerUserId, blockedUserId: block.blockedUserId, createdAt: new Date(block.createdAt) } });
      }
      for (const chat of state.directChats) {
        await tx.directChat.create({ data: { id: chat.id, userAId: chat.userIds[0], userBId: chat.userIds[1], createdAt: new Date(chat.createdAt), updatedAt: new Date(chat.updatedAt), members: { create: chat.userIds.map((userId) => ({ userId })) }, messages: { create: chat.messages.map((message) => ({ id: message.id, senderUserId: message.senderUserId, content: message.content, sentAt: new Date(message.sentAt) })) } } });
      }

      for (const merchant of state.merchants) {
        await tx.merchant.create({ data: merchant });
      }

      for (const store of state.stores) {
        await tx.store.create({
          data: {
            ...store,
            latitude: store.latitude ?? null,
            longitude: store.longitude ?? null,
            reviews: json(store.reviews)
          }
        });
      }

      for (const script of state.scripts) {
        await tx.script.create({
          data: {
            ...script,
            metadata: script.metadata ? json(script.metadata) : undefined,
            characters: json(script.characters),
            reviews: json(script.reviews)
          }
        });
      }

      for (const dm of state.dms) {
        await tx.dmProfile.create({
          data: {
            ...dm,
            reviews: json(dm.reviews)
          }
        });
      }

      for (const vip of state.merchantVips) {
        await tx.merchantVip.create({ data: vip });
      }

      if (state.storeMembershipLevels.length) await tx.storeMembershipLevel.createMany({ data: state.storeMembershipLevels });
      if (state.storeMemberships.length) await tx.storeMembership.createMany({ data: state.storeMemberships });

      for (const session of state.sessions) {
        await tx.session.create({
          data: {
            id: session.id,
            type: session.type,
            merchantId: session.merchantId,
            scriptId: session.scriptId,
            storeId: session.storeId,
            dmId: session.dmId,
            dmSelectionMode: session.dmSelectionMode ?? "fixed",
            dmCandidateIds: session.dmCandidateIds ?? [],
            durationMinutes: session.durationMinutes,
            slot: session.slot,
            endsAt: date(session.endsAt),
            title: session.title,
            startsAt: new Date(session.startsAt),
            location: session.location,
            city: session.city,
            price: session.price,
            popularity: session.popularity,
            distanceKm: session.distanceKm,
            scriptType: session.scriptType,
            scriptPublisher: session.scriptPublisher,
            scriptRating: session.scriptRating,
            storeRating: session.storeRating,
            dmRating: session.dmRating,
            yearRank: session.yearRank,
            seasonRank: session.seasonRank,
            status: session.status,
            vipEnabled: session.vipEnabled,
            vipWindowStartsAt: date(session.vipWindowStartsAt),
            publicWindowStartsAt: new Date(session.publicWindowStartsAt),
            grabEndsAt: new Date(session.grabEndsAt),
            carpoolEndsAt: new Date(session.carpoolEndsAt)
          }
        });

        for (const role of session.roles) {
          await tx.sessionRole.create({
            data: {
              id: role.id,
              sessionId: session.id,
              name: role.name,
              summary: role.summary,
              claimedByOrderId: role.claimedByOrderId,
              lockedByLockId: role.lockedByLockId,
              lockExpiresAt: date(role.lockExpiresAt)
            }
          });
        }
      }

      for (const whitelist of state.sessionWhitelists) {
        await tx.sessionWhitelist.create({ data: whitelist });
      }

      for (const carGroup of state.carGroups) {
        await tx.carGroup.create({
          data: {
            id: carGroup.id,
            sessionId: carGroup.sessionId,
            carNumber: carGroup.carNumber,
            capacity: carGroup.capacity,
            leaderUserId: carGroup.leaderUserId,
            accessMode: carGroup.accessMode,
            dropScope: carGroup.dropScope,
            dropRecipientIds: carGroup.dropRecipientIds ?? [],
            status: carGroup.status,
            grabEndsAt: new Date(carGroup.grabEndsAt),
            carpoolEndsAt: new Date(carGroup.carpoolEndsAt),
            createdAt: new Date(carGroup.createdAt),
            roles: {
              create: carGroup.roles.map((role) => ({
                id: role.id,
                sourceScriptRoleId: role.sourceScriptRoleId,
                name: role.name,
                summary: role.summary,
                claimedByOrderId: role.claimedByOrderId,
                lockedByLockId: role.lockedByLockId,
                lockExpiresAt: date(role.lockExpiresAt)
              }))
            }
          }
        });
      }

      for (const post of state.communityPosts) {
        await tx.communityPost.create({
          data: {
            id: post.id,
            authorUserId: post.authorUserId,
            channel: post.channel,
            title: post.title,
            body: post.body,
            images: post.images,
            topics: post.topics,
            city: post.city,
            spoilerLevel: post.spoilerLevel,
            sessionId: post.sessionId,
            scriptId: post.scriptId,
            latitude: post.location?.latitude ?? null,
            longitude: post.location?.longitude ?? null,
            locationName: post.location?.name ?? null,
            locationAddress: post.location?.address ?? null,
            createdAt: new Date(post.createdAt),
            updatedAt: new Date(post.updatedAt)
          }
        });
      }

      for (const comment of state.communityComments) {
        await tx.communityComment.create({
          data: {
            id: comment.id,
            postId: comment.postId,
            authorUserId: comment.authorUserId,
            content: comment.content,
            createdAt: new Date(comment.createdAt)
          }
        });
      }

      for (const like of state.communityLikes) {
        await tx.communityLike.create({ data: like });
      }

      for (const favorite of state.communityFavorites) {
        await tx.communityFavorite.create({ data: favorite });
      }

      for (const report of state.communityReports) {
        await tx.communityReport.create({
          data: {
            ...report,
            reason: report.reason,
            createdAt: new Date(report.createdAt)
          }
        });
      }

      for (const activity of state.communityActivities) {
        await tx.communityActivity.create({
          data: {
            id: activity.id,
            recipientUserId: activity.recipientUserId,
            actorUserId: activity.actorUserId,
            postId: activity.postId,
            commentId: activity.commentId,
            type: activity.type,
            excerpt: activity.excerpt,
            createdAt: new Date(activity.createdAt),
            readAt: date(activity.readAt)
          }
        });
      }

      for (const reminder of state.reminders) {
        await tx.sessionReminder.create({
          data: {
            ...reminder,
            createdAt: new Date(reminder.createdAt)
          }
        });
      }

      for (const order of state.orders) {
        await tx.order.create({
          data: {
            ...order,
            carGroupId: order.carGroupId,
            createdAt: new Date(order.createdAt),
            paidAt: date(order.paidAt)
          }
        });
      }

      for (const lock of state.locks) {
        await tx.roleLock.create({
          data: {
            ...lock,
            expiresAt: new Date(lock.expiresAt),
            createdAt: new Date(lock.createdAt)
          }
        });
      }

      for (const invitation of state.invitations) {
        await tx.carInvitation.create({
          data: {
            id: invitation.id,
            carGroupId: invitation.carGroupId,
            inviterUserId: invitation.inviterUserId,
            inviteeUserId: invitation.inviteeUserId,
            roleId: invitation.roleId,
            status: invitation.status,
            orderId: invitation.orderId,
            reservedAt: new Date(invitation.reservedAt),
            acceptedAt: date(invitation.acceptedAt),
            fulfilledAt: date(invitation.fulfilledAt),
            createdAt: new Date(invitation.createdAt)
          }
        });
      }

      for (const chat of state.chats) {
        await tx.chatThread.create({
          data: {
            id: chat.id,
            sessionId: chat.sessionId,
            scopeKey: chat.carGroupId ?? "session",
            title: chat.title
          }
        });

        for (const member of chat.memberIdentities) {
          await tx.chatMember.create({
            data: {
              chatId: chat.id,
              userId: member.userId,
              orderId: member.orderId,
              activeMode: member.activeMode,
              roleId: member.roleId,
              roleName: member.roleName,
              lastReadAt: date(member.lastReadAt)
            }
          });
        }

        for (const message of chat.messages) {
          await tx.chatMessage.create({
            data: {
              id: message.id,
              chatId: chat.id,
              senderUserId: message.senderUserId,
              senderName: message.senderName,
              senderIdentityMode: message.senderIdentityMode,
              senderRoleName: message.senderRoleName,
              content: message.content,
              sentAt: new Date(message.sentAt)
            }
          });
        }
      }

      for (const entry of state.aiEntries) {
        await tx.aiChatEntry.create({ data: entry });
      }
      for (const config of state.dmScriptConfigs ?? []) {
        await tx.dmScriptConfig.create({ data: { id: config.id, merchantId: config.merchantId,
          scriptId: config.scriptId, durationMinutes: config.durationMinutes,
          roles: { create: config.roles.map((role) => ({ ...role,
            capabilities: { create: config.capabilities.filter((cap) => cap.roleIds.includes(role.id)).map((cap) => ({ dmId: cap.dmId })) }
          })) } } });
      }
      for (const plan of state.dmMonthlyPlans ?? []) {
        await tx.dmMonthlyPlan.create({ data: { ...plan, days: json(plan.days) } });
      }
      for (const booking of state.dmBookings ?? []) {
        await tx.dmBooking.create({ data: { ...booking, startsAt: new Date(booking.startsAt),
          endsAt: new Date(booking.endsAt), expiresAt: date(booking.expiresAt) } });
      }
  }

  async close(): Promise<void> {
    await this.prisma.$disconnect();
  }
}
