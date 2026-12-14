import type { CarGroup, RuntimeState } from "./types.js";
import { qianDaoScripts } from "./qian-dao-scripts.js";

const removedAiScriptIds = new Set(["script-mirror", "script-ash"]);

function createSeedCarGroups(state: RuntimeState): CarGroup[] {
  return state.sessions.map((session) => ({
    id: `${session.id}-car-1`,
    sessionId: session.id,
    carNumber: 1,
    capacity: session.roles.length,
    status: "grabbing",
    grabEndsAt: session.grabEndsAt,
    carpoolEndsAt: session.carpoolEndsAt,
    createdAt: session.startsAt,
    roles: session.roles.map((role) => ({
      ...role,
      id: `${session.id}-car-1-${role.id}`,
      carGroupId: `${session.id}-car-1`,
      sourceScriptRoleId: role.id
    }))
  }));
}

export function createSeedState(options: { includeAiExamples?: boolean } = {}): RuntimeState {
  const includeAiExamples = options.includeAiExamples ?? true;
  const state: RuntimeState = {
    dmScriptConfigs: [],
    dmMonthlyPlans: [],
    dmBookings: [],
    storeMembershipLevels: [],
    storeMemberships: [],
    users: [
      {
        id: "user-aurora",
        username: "aurora",
        password: "123456",
        phone: "13800000001",
        nickname: "Aurora",
        level: 18,
        city: "广州",
        badges: ["金牌情感本玩家", "迷雾戏局VIP"],
        roles: ["player"],
        activeRole: "player",
        merchantVipStoreIds: ["store-mist"],
        merchantId: undefined
      },
      {
        id: "user-caden",
        username: "caden",
        password: "123456",
        phone: "13800000002",
        nickname: "Caden",
        level: 9,
        city: "广州",
        badges: ["推理本爱好者"],
        roles: ["player"],
        activeRole: "player",
        merchantVipStoreIds: []
      },
      {
        id: "user-nova",
        username: "nova",
        password: "123456",
        phone: "13800000003",
        nickname: "Nova",
        level: 12,
        city: "广州",
        badges: ["场次白名单"],
        roles: ["player"],
        activeRole: "player",
        merchantVipStoreIds: []
      },
      {
        id: "user-merchant",
        username: "merchant",
        password: "123456",
        phone: "13800000010",
        nickname: "迷雾老板",
        level: 1,
        city: "广州",
        badges: ["认证商家"],
        roles: ["player", "merchant"],
        activeRole: "merchant",
        merchantId: "merchant-mist",
        merchantVipStoreIds: []
      },
      {
        id: "user-dm",
        username: "dmriver",
        password: "123456",
        phone: "13800000011",
        nickname: "River",
        level: 1,
        city: "广州",
        badges: ["认证DM"],
        roles: ["player", "dm"],
        activeRole: "dm",
        dmId: "dm-river",
        merchantVipStoreIds: []
      }
    ],
    merchants: [
      {
        id: "merchant-mist",
        ownerUserId: "user-merchant",
        name: "迷雾剧本联盟"
      }
    ],
    merchantVips: [
      {
        merchantId: "merchant-mist",
        userId: "user-aurora"
      }
    ],
    sessionWhitelists: [
      {
        sessionId: "session-mirror",
        userId: "user-nova"
      }
    ].filter((entry) => includeAiExamples || (!entry.sessionId.startsWith("session-mirror") && !entry.sessionId.startsWith("session-ash"))),
    reminders: [],
    scripts: [
      {
        id: "script-mirror",
        title: "镜海潮生",
        cover: "https://images.unsplash.com/photo-1516912481808-3406841bd33c?auto=format&fit=crop&w=800&q=80",
        type: "情感",
        subType: "沉浸",
        publisher: "星潮发行",
        releaseDate: "2026-03-01",
        rating: 9.4,
        intro: "海岛背景的六人沉浸式情感本。",
        detail: "玩家回到被潮汐切开的旧岛，在遗失誓言与重逢秘密中完成选择。",
        yearRank: 2,
        seasonRank: 1,
        characters: [
          { id: "role-lan", name: "岚", summary: "沉默的返乡者" },
          { id: "role-xi", name: "汐", summary: "总把真相藏在玩笑里" },
          { id: "role-zhou", name: "舟", summary: "守着灯塔的人" }
        ],
        relationshipMap: "岚与汐在离岛前订下誓言，舟知道二人的过去。",
        reviews: [
          { id: "review-s1", userId: "user-aurora", nickname: "Aurora", rating: 5, excerpt: "情感线很稳，后劲大。" },
          { id: "review-s2", userId: "user-caden", nickname: "Caden", rating: 4, excerpt: "演绎强，结尾收得漂亮。" }
        ]
      },
      {
        id: "script-ash",
        title: "灰塔悖论",
        cover: "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=800&q=80",
        type: "推理",
        subType: "还原",
        publisher: "裂隙发行",
        releaseDate: "2025-11-20",
        rating: 9.1,
        intro: "钟楼封锁夜中的多线诡计本。",
        detail: "一座灰塔，一场停摆的宴会，所有证词都指向同一个不可能完成的杀意。",
        yearRank: 5,
        seasonRank: 3,
        characters: [
          { id: "role-chen", name: "陈雾", summary: "被邀请回来的前调查员" },
          { id: "role-luo", name: "洛砚", summary: "灰塔里的修表师" },
          { id: "role-yan", name: "晏", summary: "掌握塔楼钥匙的继承人" }
        ],
        relationshipMap: "陈雾追查旧案而来，洛砚与晏共享一段被抹掉的记忆。",
        reviews: [{ id: "review-s3", userId: "user-caden", nickname: "Caden", rating: 5, excerpt: "线索回收干净。" }]
      },
      ...qianDaoScripts
    ].filter((script) => includeAiExamples || !removedAiScriptIds.has(script.id)),
    stores: [
      {
        id: "store-mist",
        merchantId: "merchant-mist",
        name: "迷雾戏局",
        logo: "https://images.unsplash.com/photo-1545239351-1141bd82e8a6?auto=format&fit=crop&w=400&q=80",
        heroImage: "https://images.unsplash.com/photo-1517457373958-b7bdd4587205?auto=format&fit=crop&w=1200&q=80",
        rating: 9.3,
        averagePrice: 248,
        address: "广州市天河区猎德大道 88 号",
        city: "广州",
        phone: "020-38880001",
        openHours: "12:00-02:00",
        popularity: 982,
        distanceKm: 3.2,
        hotComment: "演绎氛围拉满",
        reviews: [{ id: "review-store1", userId: "user-aurora", nickname: "Aurora", rating: 5, excerpt: "灯光和音效都在线。" }]
      }
    ],
    dms: [
      {
        id: "dm-river",
        userId: "user-dm",
        name: "林川",
        alias: "River",
        avatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=500&q=80",
        gender: "male",
        rating: 9.5,
        city: "广州",
        residentStoreId: "store-mist",
        residentStoreName: "迷雾戏局",
        popularity: 1301,
        distanceKm: 3.2,
        yearRank: 1,
        seasonRank: 2,
        specialties: ["情感", "演绎"],
        hotComment: "情绪带入极强",
        reviews: [{ id: "review-dm1", userId: "user-aurora", nickname: "Aurora", rating: 5, excerpt: "控场非常稳。" }]
      }
    ],
    sessions: ([
      {
        id: "session-mirror",
        type: "grab",
        merchantId: "merchant-mist",
        scriptId: "script-mirror",
        storeId: "store-mist",
        dmId: "dm-river",
        title: "镜海潮生 VIP首轮场",
        startsAt: "2026-07-10T20:00:00+08:00",
        location: "广州天河",
        city: "广州",
        price: 268,
        popularity: 222,
        distanceKm: 3.2,
        scriptType: "情感",
        scriptPublisher: "星潮发行",
        scriptRating: 9.4,
        storeRating: 9.3,
        dmRating: 9.5,
        yearRank: 2,
        seasonRank: 1,
        status: "scheduled",
        vipEnabled: true,
        vipWindowStartsAt: "2026-07-10T10:00:00+08:00",
        publicWindowStartsAt: "2026-07-10T11:00:00+08:00",
        grabEndsAt: "2026-07-10T17:00:00+08:00",
        carpoolEndsAt: "2026-07-10T19:00:00+08:00",
        roles: [
          { id: "role-lan", name: "岚", summary: "沉默的返乡者" },
          { id: "role-xi", name: "汐", summary: "总把真相藏在玩笑里" },
          { id: "role-zhou", name: "舟", summary: "守着灯塔的人" }
        ]
      },
      {
        id: "session-ash",
        type: "grab",
        merchantId: "merchant-mist",
        scriptId: "script-ash",
        storeId: "store-mist",
        dmId: "dm-river",
        title: "灰塔悖论 普通拼车场",
        startsAt: "2026-07-11T20:00:00+08:00",
        location: "广州天河",
        city: "广州",
        price: 228,
        popularity: 181,
        distanceKm: 3.2,
        scriptType: "推理",
        scriptPublisher: "裂隙发行",
        scriptRating: 9.1,
        storeRating: 9.3,
        dmRating: 9.5,
        yearRank: 5,
        seasonRank: 3,
        status: "scheduled",
        vipEnabled: false,
        publicWindowStartsAt: "2026-07-10T09:00:00+08:00",
        grabEndsAt: "2026-07-10T10:00:00+08:00",
        carpoolEndsAt: "2026-07-11T18:00:00+08:00",
        roles: [
          { id: "role-chen", name: "陈雾", summary: "被邀请回来的前调查员" },
          { id: "role-luo", name: "洛砚", summary: "灰塔里的修表师" },
          { id: "role-yan", name: "晏", summary: "掌握塔楼钥匙的继承人" }
        ]
      }
    ] as RuntimeState["sessions"]).filter((session) => includeAiExamples || !removedAiScriptIds.has(session.scriptId)),
    carGroups: [],
    invitations: [],
    locks: [],
    orders: [],
    chats: [],
    communityPosts: [
      {
        id: "community-post-local-seed",
        authorUserId: "user-aurora",
        channel: "local",
        title: "周末广州情感本找两位玩家",
        body: "想找两位愿意沉浸演绎的玩家，一起参加镜海潮生。",
        images: ["https://images.unsplash.com/photo-1517457373958-b7bdd4587205?auto=format&fit=crop&w=1200&q=80"],
        topics: ["广州组局", "情感本"],
        city: "广州",
        spoilerLevel: "no_spoiler",
        sessionId: "session-mirror",
        createdAt: "2026-07-10T13:00:00+08:00",
        updatedAt: "2026-07-10T13:00:00+08:00"
      },
      {
        id: "community-post-script-seed",
        authorUserId: "user-caden",
        channel: "script",
        title: "镜海潮生结局后的情绪余波",
        body: "下面会讨论最后一幕的选择和角色动机，请确认已经完成剧本后再展开。",
        images: [],
        topics: ["情感复盘", "剧本讨论"],
        city: "广州",
        spoilerLevel: "spoiler",
        createdAt: "2026-07-10T14:00:00+08:00",
        updatedAt: "2026-07-10T14:00:00+08:00"
      }
    ],
    communityComments: [],
    communityLikes: [],
    communityFavorites: [],
    communityReports: [],
    communityActivities: [],
    aiEntries: []
    ,friendRequests: [],
    friendships: [],
    userBlocks: [],
    directChats: []
  };

  state.carGroups = createSeedCarGroups(state);
  return state;
}
