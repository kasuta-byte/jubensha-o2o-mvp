export type AccountRole = "player" | "merchant" | "dm";
export type DmSlot = "noon" | "evening";

export interface DmScriptConfig {
  id: string;
  merchantId: string;
  scriptId: string;
  durationMinutes: number;
  roles: Array<{ id: string; name: string; summary: string }>;
  capabilities: Array<{ dmId: string; roleIds: string[] }>;
}

export interface DmMonthlyPlan {
  id: string;
  dmId: string;
  month: string;
  maxBookings: number;
  days: Array<{ date: string; slots: DmSlot[] }>;
}

export interface DmBooking {
  id: string;
  dmId: string;
  carGroupId: string;
  orderId: string;
  dmRoleId: string;
  roleName: string;
  roleSummary: string;
  startsAt: string;
  endsAt: string;
  status: "held" | "confirmed" | "released";
  expiresAt?: string;
}

export interface DmAvailabilityOptions {
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  candidates: Array<{
    dmId: string;
    name: string;
    avatar: string;
    roles: DmScriptConfig["roles"];
    available: boolean;
    reason?: string;
    monthlyUsed: number;
    maxBookings: number;
  }>;
}
export type SearchType = "grab" | "carpool" | "session" | "script" | "store" | "dm";
export type SessionType = "grab" | "carpool";
export type SessionStatus =
  | "draft"
  | "scheduled"
  | "vip_grabbing"
  | "public_grabbing"
  | "carpooling"
  | "formed"
  | "in_progress"
  | "finished"
  | "cancelled";
export type LockStatus = "locked" | "confirmed" | "expired" | "released";
export type CarGroupStatus = "grabbing" | "private_inviting" | "carpooling" | "formed" | "cancelled";
export type InvitationStatus = "pending" | "accepted" | "fulfilled" | "rejected" | "revoked";
export type OrderStatus =
  | "pending_payment"
  | "paid"
  | "cancelled"
  | "refund_pending"
  | "refunded"
  | "completed";
export type FriendRequestStatus = "pending" | "accepted" | "rejected" | "deleted";
export type FriendRequestSource = "profile" | "community" | "same_session";

export interface UserProfile {
  id: string;
  username: string;
  password: string;
  phone: string;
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
  roles: AccountRole[];
  activeRole: AccountRole;
  merchantId?: string;
  dmId?: string;
  merchantVipStoreIds: string[];
}

export interface FriendRequest {
  id: string;
  requesterUserId: string;
  recipientUserId: string;
  reason: string;
  source: FriendRequestSource;
  status: FriendRequestStatus;
  createdAt: string;
  handledAt?: string;
}

export interface Friendship {
  id: string;
  userAId: string;
  userBId: string;
  createdAt: string;
  deletedAt?: string;
}

export interface UserBlock {
  id: string;
  blockerUserId: string;
  blockedUserId: string;
  createdAt: string;
}

export interface DirectMessage {
  id: string;
  chatId: string;
  senderUserId: string;
  content: string;
  sentAt: string;
}

export interface DirectChat {
  id: string;
  userIds: [string, string];
  createdAt: string;
  updatedAt: string;
  messages: DirectMessage[];
}

export interface Review {
  id: string;
  userId: string;
  nickname: string;
  rating: number;
  excerpt: string;
  spoilerLevel?: CommunitySpoilerLevel;
}

export interface Merchant {
  id: string;
  ownerUserId: string;
  name: string;
}

export interface Store {
  id: string;
  merchantId: string;
  name: string;
  logo: string;
  heroImage: string;
  rating: number;
  averagePrice: number;
  address: string;
  city: string;
  /** GCJ-02 coordinates; absent until the merchant sets a location. */
  latitude?: number;
  longitude?: number;
  phone: string;
  openHours: string;
  popularity: number;
  distanceKm: number;
  hotComment: string;
  reviews: Review[];
  noonStartsAt?: string;
  eveningStartsAt?: string;
}

export interface DmProfile {
  id: string;
  userId: string;
  name: string;
  alias: string;
  avatar: string;
  gender: "male" | "female" | "other";
  rating: number;
  city: string;
  residentStoreId: string;
  residentStoreName: string;
  popularity: number;
  distanceKm: number;
  yearRank: number;
  seasonRank: number;
  specialties: string[];
  hotComment: string;
  reviews: Review[];
}

export interface ScriptMetadata {
  author?: string;
  releaseFormat?: string;
  tags?: string[];
  difficulty?: string[];
  audience?: string[];
  durationMinutes?: { min: number; max: number };
}

export interface Script {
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
  characters: Array<{
    id: string;
    name: string;
    summary: string;
  }>;
  relationshipMap: string;
  reviews: Review[];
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

export interface SessionRole {
  id: string;
  name: string;
  summary: string;
  claimedByOrderId?: string;
  lockedByLockId?: string;
  lockExpiresAt?: string;
}

export interface CarGroupRole extends SessionRole {
  carGroupId: string;
  sourceScriptRoleId: string;
}

export interface CarGroup {
  id: string;
  sessionId: string;
  carNumber: number;
  capacity: number;
  leaderUserId?: string;
  accessMode?: "public" | "friends_first";
  dropScope?: "public" | "targeted";
  dropRecipientIds?: string[];
  status: CarGroupStatus;
  grabEndsAt: string;
  carpoolEndsAt: string;
  createdAt: string;
  roles: CarGroupRole[];
}

export interface CarGroupView extends Omit<CarGroup, "dropRecipientIds"> {
  remainingSeats: number;
  availableRoleCount: number;
  currentUserCanEnter?: boolean;
  currentUserInvitationStatus?: InvitationStatus;
  dmBooking?: DmBooking & { dmName: string };
}

export interface CarInvitation {
  id: string;
  carGroupId: string;
  inviterUserId: string;
  inviteeUserId: string;
  roleId?: string;
  status: InvitationStatus;
  orderId?: string;
  reservedAt: string;
  acceptedAt?: string;
  fulfilledAt?: string;
  createdAt: string;
}

export interface Session {
  id: string;
  type: SessionType;
  merchantId: string;
  scriptId: string;
  storeId: string;
  dmId?: string;
  dmSelectionMode?: "fixed" | "leader";
  dmCandidateIds?: string[];
  durationMinutes?: number;
  slot?: DmSlot;
  endsAt?: string;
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
  roles: SessionRole[];
  status: SessionStatus;
  vipEnabled: boolean;
  vipWindowStartsAt?: string;
  publicWindowStartsAt: string;
  grabEndsAt: string;
  carpoolEndsAt: string;
}

export interface PublishSessionInput {
  operatorUserId: string;
  type?: SessionType;
  scriptId: string;
  storeId: string;
  dmId?: string;
  dmSelectionMode?: "fixed" | "leader";
  date?: string;
  slot?: DmSlot;
  dmCandidateIds?: string[];
  title?: string;
  startsAt?: string;
  price: number;
  vipEnabled: boolean;
  vipWindowStartsAt?: string;
  publicWindowStartsAt: string;
  grabEndsAt: string;
  carpoolEndsAt: string;
  carCount?: number;
  whitelistUserIds?: string[];
  roles: Array<{
    name: string;
    summary: string;
  }>;
}

export interface CreateScriptInput {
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

export interface RateScriptInput {
  scriptId: string;
  userId: string;
  rating: number;
  excerpt: string;
  spoilerLevel?: CommunitySpoilerLevel;
}

export interface MerchantVip {
  merchantId: string;
  userId: string;
}

export interface SessionWhitelist {
  sessionId: string;
  userId: string;
}

export interface SessionReminder {
  id: string;
  sessionId: string;
  userId: string;
  kind: "vip" | "public" | "drop";
  createdAt: string;
}

export interface RoleLock {
  id: string;
  sessionId: string;
  roleId: string;
  userId: string;
  orderId: string;
  status: LockStatus;
  expiresAt: string;
  createdAt: string;
}

export interface Order {
  id: string;
  sessionId: string;
  chatId?: string;
  userId: string;
  carGroupId?: string;
  roleId: string;
  roleName: string;
  createdAt: string;
  paidAt?: string;
  status: OrderStatus;
}

export interface LockRoleInput {
  sessionId: string;
  carGroupId?: string;
  userId: string;
  roleId: string;
  nowIso?: string;
  dmId?: string;
  dmRoleId?: string;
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

export interface ChatMemberIdentity {
  userId: string;
  orderId: string;
  activeMode: "self" | "role";
  roleId: string;
  roleName: string;
  lastReadAt?: string;
}

export interface ChatThread {
  id: string;
  sessionId: string;
  carGroupId?: string;
  title: string;
  memberIdentities: ChatMemberIdentity[];
  messages: ChatMessage[];
}

export type CommunityChannel = "local" | "script";
export type CommunitySpoilerLevel = "no_spoiler" | "spoiler";

export interface CommunityLocation {
  latitude: number;
  longitude: number;
  name: string;
  address?: string;
}

export interface CommunityPost {
  location?: CommunityLocation;
  id: string;
  authorUserId: string;
  channel: CommunityChannel;
  title: string;
  body: string;
  images: string[];
  topics: string[];
  city: string;
  spoilerLevel: CommunitySpoilerLevel;
  sessionId?: string;
  scriptId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CommunityComment {
  id: string;
  postId: string;
  authorUserId: string;
  content: string;
  createdAt: string;
}

export interface CommunityLike {
  postId: string;
  userId: string;
}

export interface CommunityFavorite {
  postId: string;
  userId: string;
}

export interface CommunityReport {
  id: string;
  postId: string;
  reporterUserId: string;
  reason: "spam" | "spoiler" | "harassment" | "other";
  createdAt: string;
}

export type CommunityActivityType = "comment" | "like";

export interface CommunityActivity {
  id: string;
  recipientUserId: string;
  actorUserId: string;
  postId: string;
  commentId?: string;
  type: CommunityActivityType;
  excerpt: string;
  createdAt: string;
  readAt?: string;
}

export interface CommunityPostInput {
  location?: CommunityLocation;
  authorUserId: string;
  channel: CommunityChannel;
  title: string;
  body: string;
  images: string[];
  topics: string[];
  city: string;
  spoilerLevel: CommunitySpoilerLevel;
  sessionId?: string;
  scriptId?: string;
}

export interface CommunityPostView {
  location?: CommunityLocation;
  distanceMeters?: number;
  id: string;
  author: Pick<UserProfile, "id" | "nickname" | "level" | "badges" | "roles" | "activeRole">;
  channel: CommunityChannel;
  title: string;
  body: string;
  images: string[];
  topics: string[];
  city: string;
  spoilerLevel: CommunitySpoilerLevel;
  sessionId?: string;
  scriptId?: string;
  session?: Pick<SessionView, "id" | "title" | "startsAt" | "status" | "city">;
  createdAt: string;
  updatedAt: string;
  commentsCount: number;
  likesCount: number;
  favoritesCount: number;
  liked: boolean;
  favorited: boolean;
  reported: boolean;
}

export interface CommunityCommentView extends CommunityComment {
  author: Pick<UserProfile, "id" | "nickname" | "level" | "badges" | "roles" | "activeRole">;
}

export interface AiChatEntry {
  id: string;
  orderId: string;
  roleName: string;
  prompt: string;
}

export interface SessionView extends Omit<Session, "status"> {
  status: SessionStatus | "registration_closed";
  remainingSeats: number;
  availableRoleCount: number;
  isVipOnlyNow: boolean;
  currentUserCanGrab?: boolean;
  carGroups: CarGroupView[];
}

export interface StoreMembershipLevel {
  id: string;
  storeId: string;
  name: string;
  benefits: string;
  vipEarlyAccess: boolean;
}

export interface StoreMembership {
  storeId: string;
  userId: string;
  levelId: string | null;
}

export interface RuntimeState {
  dmScriptConfigs: DmScriptConfig[];
  dmMonthlyPlans: DmMonthlyPlan[];
  dmBookings: DmBooking[];
  users: UserProfile[];
  merchants: Merchant[];
  merchantVips: MerchantVip[];
  storeMembershipLevels: StoreMembershipLevel[];
  storeMemberships: StoreMembership[];
  sessionWhitelists: SessionWhitelist[];
  reminders: SessionReminder[];
  scripts: Script[];
  stores: Store[];
  dms: DmProfile[];
  sessions: Session[];
  carGroups: CarGroup[];
  invitations: CarInvitation[];
  locks: RoleLock[];
  orders: Order[];
  chats: ChatThread[];
  communityPosts: CommunityPost[];
  communityComments: CommunityComment[];
  communityLikes: CommunityLike[];
  communityFavorites: CommunityFavorite[];
  communityReports: CommunityReport[];
  communityActivities: CommunityActivity[];
  aiEntries: AiChatEntry[];
  friendRequests: FriendRequest[];
  friendships: Friendship[];
  userBlocks: UserBlock[];
  directChats: DirectChat[];
}
