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
  LockStatus,
  OrderStatus,
  Session,
  SessionReminder,
  SessionStatus,
  SessionType,
  RuntimeState,
  UserProfile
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
    const [users, merchants, merchantVips, sessionWhitelists, reminders, scripts, stores, dms, sessions, carGroups, invitations, locks, orders, aiEntries, communityPosts, communityComments, communityLikes, communityFavorites, communityReports, communityActivities] =
      await Promise.all([
        this.prisma.user.findMany(),
        this.prisma.merchant.findMany(),
        this.prisma.merchantVip.findMany(),
        this.prisma.sessionWhitelist.findMany(),
        this.prisma.sessionReminder.findMany(),
        this.prisma.script.findMany(),
        this.prisma.store.findMany(),
        this.prisma.dmProfile.findMany(),
        this.prisma.session.findMany({ include: { roles: true } }),
        this.prisma.carGroup.findMany({ include: { roles: true } }),
        this.prisma.carInvitation.findMany(),
        this.prisma.roleLock.findMany(),
        this.prisma.order.findMany(),
        this.prisma.aiChatEntry.findMany(),
        this.prisma.communityPost.findMany(),
        this.prisma.communityComment.findMany(),
        this.prisma.communityLike.findMany(),
        this.prisma.communityFavorite.findMany(),
        this.prisma.communityReport.findMany(),
        this.prisma.communityActivity.findMany()
      ]);

    const chatThreads = await this.prisma.chatThread.findMany({
      include: {
        members: true,
        messages: true
      }
    });

    return {
      users: users.map(
        (user): UserProfile => ({
          id: user.id,
          username: user.username,
          password: user.password,
          phone: user.phone,
          nickname: user.nickname,
          level: user.level,
          city: user.city,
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
          kind: entry.kind as "vip" | "public",
          createdAt: entry.createdAt.toISOString()
        })
      ),
      scripts: scripts.map((script) => ({
        id: script.id,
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
        phone: store.phone,
        openHours: store.openHours,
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
          dmId: session.dmId,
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
      }))
    };
  }

  async save(state: RuntimeState): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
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
            badges: user.badges,
            roles: user.roles,
            activeRole: user.activeRole,
            merchantId: user.merchantId,
            dmId: user.dmId,
            merchantVipStoreIds: user.merchantVipStoreIds
          }
        });
      }

      for (const merchant of state.merchants) {
        await tx.merchant.create({ data: merchant });
      }

      for (const script of state.scripts) {
        await tx.script.create({
          data: {
            ...script,
            characters: json(script.characters),
            reviews: json(script.reviews)
          }
        });
      }

      for (const store of state.stores) {
        await tx.store.create({
          data: {
            ...store,
            reviews: json(store.reviews)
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

      for (const session of state.sessions) {
        await tx.session.create({
          data: {
            id: session.id,
            type: session.type,
            merchantId: session.merchantId,
            scriptId: session.scriptId,
            storeId: session.storeId,
            dmId: session.dmId,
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
    });
  }

  async close(): Promise<void> {
    await this.prisma.$disconnect();
  }
}
