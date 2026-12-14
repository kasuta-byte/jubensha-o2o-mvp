export type SearchType = "all" | "grab" | "carpool" | "session" | "script" | "store" | "dm";
export type AccountRole = "player" | "merchant" | "dm";

export type DmSlot = "noon" | "evening";
export interface DmScriptConfig {
  id: string; merchantId: string; scriptId: string; durationMinutes: number;
  roles: Array<{ id: string; name: string; summary: string }>;
  capabilities: Array<{ dmId: string; roleIds: string[] }>;
}
export interface DmMonthlyPlan {
  id: string; dmId: string; month: string; maxBookings: number;
  days: Array<{ date: string; slots: DmSlot[] }>;
}
export interface DmCalendarEntry {
  id: string; dmId: string; sessionId: string; sessionTitle: string; storeId: string;
  startsAt: string; endsAt: string; date: string; slot: DmSlot;
  status: "fixed" | "held" | "confirmed";
  carGroupId?: string; carLabel?: string; roleName?: string; expiresAt?: string;
}
export interface DmCalendarData {
  month: string; view: "merchant" | "dm";
  stores: Array<{ id: string; name: string }>;
  dms: Array<{ id: string; name: string; storeId: string }>;
  plans: DmMonthlyPlan[];
  monthlyUsage: Array<{ dmId: string; month: string; count: number }>;
  commitments: DmCalendarEntry[];
}
export interface DmBooking {
  id: string; dmId: string; carGroupId: string; orderId: string; dmRoleId: string;
  roleName: string; roleSummary: string; startsAt: string; endsAt: string;
  status: "held" | "confirmed" | "released"; expiresAt?: string;
}
export interface DmAvailabilityOptions {
  startsAt: string; endsAt: string; durationMinutes: number;
  candidates: Array<{ dmId: string; name: string; avatar: string; roles: DmScriptConfig["roles"];
    available: boolean; reason?: string; monthlyUsed: number; maxBookings: number }>;
}
export interface DmSettings {
  stores: StoreDetail[]; scripts: ScriptDetail[]; dms: Array<DmDetail & { residentStoreId: string }>;
  configs: DmScriptConfig[]; plans: DmMonthlyPlan[];
  bookings: Array<DmBooking & { dmName?: string; sessionTitle?: string; date?: string; slot?: DmSlot }>;
  legacyAssignments?: Array<{ id: string; dmId: string; sessionTitle: string; startsAt: string; endsAt: string; date: string; slot: DmSlot; status: "fixed" }>;
  monthlyUsage?: Array<{ dmId: string; month: string; count: number }>;
}

export interface SessionRole {
  id: string;
  name: string;
  summary: string;
  claimedByOrderId?: string;
}

export interface CarGroupRole extends SessionRole {
  carGroupId: string;
  sourceScriptRoleId: string;
  lockedByLockId?: string;
  lockExpiresAt?: string;
}

export interface CarGroupCard {
  dmBooking?: DmBooking & { dmName: string };
  id: string;
  sessionId: string;
  carNumber: number;
  capacity: number;
  leaderUserId?: string;
  accessMode?: "public" | "friends_first";
  dropScope?: "public" | "targeted";
  status: "grabbing" | "private_inviting" | "carpooling" | "formed" | "cancelled";
  grabEndsAt: string;
  carpoolEndsAt: string;
  createdAt: string;
  remainingSeats: number;
  availableRoleCount: number;
  currentUserCanEnter?: boolean;
  currentUserInvitationStatus?: "pending" | "accepted" | "fulfilled" | "rejected" | "revoked";
  roles: CarGroupRole[];
}

export interface SessionCard {
  dmSelectionMode?: "fixed" | "leader";
  dmCandidateIds?: string[];
  durationMinutes?: number;
  slot?: DmSlot;
  endsAt?: string;
  id: string;
  type: "grab" | "carpool";
  title: string;
  startsAt: string;
  location: string;
  city: string;
  price: number;
  popularity: number;
  distanceKm: number;
  scriptType: string;
  scriptPublisher: string;
  scriptRating: number;
  storeRating: number;
  dmRating: number;
  yearRank: number;
  seasonRank: number;
  remainingSeats: number;
  availableRoleCount?: number;
  status?: string;
  vipEnabled?: boolean;
  isVipOnlyNow?: boolean;
  currentUserCanGrab?: boolean;
  vipWindowStartsAt?: string;
  publicWindowStartsAt: string;
  svipWindowStartsAt?: string;
  grabEndsAt?: string;
  carpoolEndsAt?: string;
  roleSelectionDeadlineAt: string;
  roles: SessionRole[];
  carGroups: CarGroupCard[];
}

export interface Review {
  id: string;
  nickname: string;
  rating: number;
  excerpt: string;
  spoilerLevel?: CommunitySpoilerLevel;
}

export interface ScriptMetadata {
  author?: string;
  releaseFormat?: string;
  tags?: string[];
  difficulty?: string[];
  audience?: string[];
  durationMinutes?: { min: number; max: number };
}

export interface ScriptCommunityPreview {
  id: string;
  title?: string;
  nickname: string;
  spoilerLevel: CommunitySpoilerLevel;
  createdAt: string;
  likesCount: number;
  commentsCount: number;
}

export interface ScriptDetail {
  id: string;
  storeId?: string;
  metadata?: ScriptMetadata;
  title: string;
  cover: string;
  type: string;
  subType: string;
  publisher: string;
  releaseDate: string;
  rating: number;
  intro: string;
  detail: string;
  yearRank: number;
  seasonRank: number;
  relationshipMap: string;
  characters: Array<{ id: string; name: string; summary: string }>;
  reviews: Review[];
  nearbySessions: SessionCard[];
  hotPosts?: ScriptCommunityPreview[];
  discussionPosts?: ScriptCommunityPreview[];
}

export interface ScriptCatalogItem {
  id: string;
  metadata?: ScriptMetadata;
  title: string;
  cover: string;
  type: string;
  subType: string;
  publisher: string;
  rating: number;
  intro: string;
}

export interface ScriptCatalogResponse {
  items: ScriptCatalogItem[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface StoreDetail {
  latitude?: number | null;
  longitude?: number | null;
  noonStartsAt?: string;
  eveningStartsAt?: string;
  id: string;
  name: string;
  logo: string;
  heroImage: string;
  rating: number;
  averagePrice: number;
  address: string;
  city: string;
  phone: string;
  openHours: string;
  popularity: number;
  distanceKm: number;
  hotComment: string;
  reviews: Review[];
  sessions: SessionCard[];
  scripts: ScriptCatalogItem[];
}

export interface DmDetail {
  id: string;
  name: string;
  alias: string;
  avatar: string;
  rating: number;
  city: string;
  residentStoreName: string;
  popularity: number;
  distanceKm: number;
  yearRank: number;
  seasonRank: number;
  specialties: string[];
  hotComment: string;
  reviews: Review[];
  sessions: SessionCard[];
}

export interface HomeFeed {
  hero: {
    city: string;
    headline: string;
    subheadline: string;
  };
  grabSessions: SessionCard[];
  carpoolSessions: SessionCard[];
  scripts: Array<{
    id: string;
    title: string;
    cover: string;
    type: string;
    rating: number;
    intro: string;
    publisher: string;
  }>;
  stores: Array<{
    id: string;
    name: string;
    logo: string;
    address: string;
    rating: number;
    hotComment: string;
  }>;
  dms: Array<{
    id: string;
    alias: string;
    name: string;
    avatar: string;
    rating: number;
    residentStoreName: string;
    hotComment: string;
  }>;
  communityHighlights: CommunityPost[];
  communityTopics: Array<{ name: string; count: number }>;
  community: Array<{
    id: string;
    nickname: string;
    level: number;
    badges: string[];
    verifiedRole: string;
  }>;
}

export type CommunityChannel = "local" | "script";
export type CommunitySpoilerLevel = "no_spoiler" | "spoiler";

export interface CommunityAuthor {
  id: string;
  nickname: string;
  level: number;
  badges: string[];
  roles: AccountRole[];
  activeRole: AccountRole;
}

export interface CommunityLocation {
  latitude: number;
  longitude: number;
  name: string;
  address?: string;
}

export interface NearbyStoresFeed {
  items: Array<StoreDetail & { distanceMeters: number }>;
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

export interface CommunityPost {
  location?: CommunityLocation;
  distanceMeters?: number;
  id: string;
  author: CommunityAuthor;
  channel: CommunityChannel;
  title: string;
  body: string;
  images: string[];
  topics: string[];
  city: string;
  spoilerLevel: CommunitySpoilerLevel;
  sessionId?: string;
  scriptId?: string;
  session?: { id: string; title: string; startsAt: string; status: string; city: string };
  createdAt: string;
  updatedAt: string;
  commentsCount: number;
  likesCount: number;
  favoritesCount: number;
  liked: boolean;
  favorited: boolean;
  reported: boolean;
}

export interface CommunityComment {
  id: string;
  postId: string;
  authorUserId: string;
  content: string;
  createdAt: string;
  author: CommunityAuthor;
}

export interface CommunityActivity {
  id: string;
  actor: CommunityAuthor;
  post: { id: string; title: string };
  type: "comment" | "like";
  excerpt: string;
  createdAt: string;
  readAt?: string;
}

export type MyCommunityActivityKind = "posts" | "likes" | "comments";

export interface MyCommunityActivity {
  id: string;
  createdAt?: string;
  comment?: string;
  post: Pick<CommunityPost, "id" | "title" | "channel" | "city" | "author">;
}

export interface MyCommunityActivityFeed {
  items: MyCommunityActivity[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

export interface CommunityFeed {
  items: CommunityPost[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

export interface CommunityPostDetail {
  post: CommunityPost;
  comments: CommunityComment[];
}

export interface DropSummary {
  carGroupId: string;
  carNumber: number;
  remainingSeats: number;
  scope: "public" | "targeted";
  empty: boolean;
  releasedAt: string;
}

export interface DropAlert extends DropSummary {
  sessionId: string;
  title: string;
  startsAt: string;
  carpoolEndsAt: string;
  storeName?: string;
}

export interface OrderGuides {
  scriptId: string;
  scriptTitle: string;
  roleName: string;
  durationMinutes?: number;
  items: Array<{ id: string; category: string; title: string; nickname: string }>;
}

export interface SearchResult {
  id: string;
  type: SearchType;
  title: string;
  subtitle: string;
  sessionType?: "grab" | "carpool";
  status?: string;
  startsAt?: string;
  endsAt?: string;
  carpoolEndsAt?: string;
  publicWindowStartsAt?: string;
  city?: string;
  price?: number;
  scriptId?: string;
  storeId?: string;
  storeName?: string;
  address?: string;
  scriptType?: string;
  scriptTags?: string[];
  booked?: boolean;
  canWatchDrops?: boolean;
  dropWatching?: boolean;
  drop?: DropSummary;
  currentUserCanGrab?: boolean;
  remainingSeats?: number;
  availableRoleCount?: number;
}

export interface OrderRecord {
  dropScope?: "public" | "targeted";
  id: string;
  sessionId: string;
  session?: Pick<SearchResult, "id" | "title" | "startsAt" | "endsAt" | "address" | "status">;
  chatId?: string;
  userId: string;
  carGroupId?: string;
  type?: "grab" | "carpool";
  createdAt: string;
  queueNumber?: number;
  roleId?: string;
  roleName?: string;
  selectedRoleId?: string;
  selectedRoleName?: string;
  status: "active" | "completed" | "pending_payment" | "paid" | "cancelled" | "refund_pending" | "refunded";
}

export interface RoleLock {
  id: string; sessionId: string; roleId: string; userId: string; orderId: string;
  status: "locked" | "confirmed" | "expired" | "released";
  expiresAt: string; createdAt: string;
}

export interface ChatMessage {
  id: string;
  senderUserId: string;
  senderName: string;
  senderIdentityMode: "self" | "role";
  senderRoleName?: string;
  content: string;
  sentAt: string;
}

export interface ChatThread {
  carGroupId?: string;
  id: string;
  sessionId: string;
  title: string;
  memberIdentities: Array<{
    userId: string;
    orderId: string;
    activeMode: "self" | "role";
    roleId?: string;
    roleName?: string;
  }>;
  messages: ChatMessage[];
}

export interface ChatSummary {
  id: string;
  sessionId: string;
  title: string;
  latestMessage: ChatMessage;
  unreadCount: number;
}

export interface StoreMembershipLevel {
  id: string;
  storeId: string;
  name: string;
  benefits: string;
  vipEarlyAccess: boolean;
}

export interface StoreMembershipWorkbench {
  levels: StoreMembershipLevel[];
  members: Array<{ id: string; nickname: string; levelId: string | null; levelName: string; vipEarlyAccess: boolean }>;
  player: { id: string; nickname: string } | null;
}

export interface ProfileData {
  storeMemberships?: Array<Omit<StoreMembershipLevel, "id"> & { storeName: string }>;
  id: string;
  username?: string;
  phone?: string;
  nickname: string;
  level: number;
  city: string;
  avatarUrl?: string;
  gender?: "female" | "male" | "other";
  birthday?: string;
  backgroundImageUrl?: string;
  signature?: string;
  publicProfileEnabled?: boolean;
  preferredScriptTypes?: string[];
  preferredEmotions?: string[];
  preferredArea?: string;
  maxDistanceKm?: number;
  acceptLastMinuteCarpool?: boolean;
  preferVipSessions?: boolean;
  notificationPreferences?: Record<string, boolean>;
  badges: string[];
  verifiedRole?: string;
  roles?: AccountRole[];
  activeRole?: AccountRole;
  merchantId?: string;
  dmId?: string;
  orders: OrderRecord[];
  chats: ChatSummary[];
  aiEntries: Array<{
    id: string;
    orderId: string;
    roleName: string;
    prompt: string;
  }>;
}

export interface PublicProfileData {
  id: string;
  publicProfileEnabled?: boolean;
  nickname?: string;
  avatarUrl?: string;
  signature?: string;
  level?: number;
  city?: string;
  badges?: string[];
  roles?: AccountRole[];
  activeRole?: AccountRole;
  preferredScriptTypes?: string[];
  preferredEmotions?: string[];
  completedScripts?: Array<{ id: string; title: string; type: string }>;
  posts?: Array<{ id: string; title: string; body: string; createdAt: string }>;
  friendStatus?: "self" | "none" | "outgoing_pending" | "incoming_pending" | "accepted" | "blocked";
}

export type FriendLookupUser = Pick<FriendUser, "id" | "nickname" | "avatarUrl"> & {
  friendStatus: NonNullable<PublicProfileData["friendStatus"]>;
};

export interface FriendUser {
  id: string;
  nickname: string;
  avatarUrl?: string;
  signature?: string;
  level: number;
  city: string;
  badges: string[];
  roles?: AccountRole[];
  activeRole?: AccountRole;
  friendStatus?: string;
}

export interface InvitableSession {
  id: string;
  title: string;
  startsAt: string;
  location: string;
  carGroups: Array<{
    id: string;
    carNumber: number;
    remainingSeats: number;
    roles: Array<{ id: string; name: string; summary: string }>;
  }>;
}

export interface FriendRequestView {
  id: string;
  requesterUserId: string;
  recipientUserId: string;
  reason: string;
  source: "profile" | "community" | "same_session";
  status: "pending" | "accepted" | "rejected" | "deleted";
  createdAt: string;
  handledAt?: string;
  user: FriendUser;
}

export interface DirectMessage {
  id: string;
  chatId: string;
  senderUserId: string;
  content: string;
  sentAt: string;
}

export interface DirectChatView {
  id: string;
  user: Pick<FriendUser, "id" | "nickname" | "avatarUrl" | "level" | "city">;
  createdAt: string;
  updatedAt: string;
  latestMessage?: DirectMessage;
  messages: DirectMessage[];
}

export interface AuthResponse {
  token: string;
  user: ProfileData;
}

export interface MerchantWorkbench {
  merchant?: {
    id: string;
    ownerUserId: string;
    name: string;
  };
  stores: StoreDetail[];
  scripts: Array<{ id: string; storeId?: string; title: string; cover: string; type: string; subType: string; publisher: string; rating: number; characters: Array<{ id: string; name: string; summary: string }> }>;
  dms: Array<DmDetail & { residentStoreId?: string }>;
  availablePlayers: Array<{
    id: string;
    username?: string;
    phone?: string;
    nickname: string;
    level: number;
    city: string;
    badges: string[];
    roles?: AccountRole[];
    activeRole?: AccountRole;
    merchantVipStoreIds?: string[];
  }>;
  vipUsers: ProfileData[];
  sessions: Array<SessionCard & { storeId?: string; dropUnavailableReason?: string }>;
  orders: OrderRecord[];
}

export interface PublishSessionPayload {
  operatorUserId: string;
  type?: "grab" | "carpool";
  scriptId: string;
  storeId: string;
  dmId?: string;
  dmSelectionMode?: "fixed" | "leader";
  date?: string;
  slot?: DmSlot;
  dmCandidateIds?: string[];
  title?: string;
  startsAt: string;
  price: number;
  vipEnabled: boolean;
  vipWindowStartsAt?: string;
  publicWindowStartsAt: string;
  grabEndsAt: string;
  carpoolEndsAt: string;
  carCount: number;
  whitelistUserIds?: string[];
  roles: Array<{
    name: string;
    summary: string;
  }>;
}

export interface CarInvitationRecord {
  id: string;
  carGroupId: string;
  inviterUserId: string;
  inviteeUserId: string;
  status: "pending" | "accepted" | "fulfilled" | "rejected" | "revoked";
  orderId?: string;
  reservedAt: string;
  acceptedAt?: string;
  fulfilledAt?: string;
  createdAt: string;
  invitee?: {
    id: string;
    nickname: string;
  };
}

export interface MyInvitationRecord {
  invitation: CarInvitationRecord;
  carGroup: CarGroupCard;
}

export interface CarGroupCandidate {
  id: string;
  nickname: string;
  level: number;
  city: string;
}

export interface CreateScriptPayload {
  operatorUserId: string;
  storeId?: string;
  metadata?: ScriptMetadata;
  title: string;
  cover?: string;
  type: string;
  subType: string;
  publisher: string;
  releaseDate: string;
  intro: string;
  detail: string;
  relationshipMap?: string;
  characters: Array<{
    name: string;
    summary: string;
  }>;
}

export interface RateScriptPayload {
  userId: string;
  rating: number;
  excerpt: string;
  spoilerLevel?: CommunitySpoilerLevel;
}
