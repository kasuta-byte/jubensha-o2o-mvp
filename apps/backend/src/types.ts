export type AccountRole = "player" | "merchant" | "dm";
export type SearchType = "grab" | "carpool" | "script" | "store" | "dm";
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

export interface UserProfile {
  id: string;
  username: string;
  password: string;
  phone: string;
  nickname: string;
  level: number;
  city: string;
  badges: string[];
  roles: AccountRole[];
  activeRole: AccountRole;
  merchantId?: string;
  dmId?: string;
  merchantVipStoreIds: string[];
}

export interface Review {
  id: string;
  userId: string;
  nickname: string;
  rating: number;
  excerpt: string;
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
  phone: string;
  openHours: string;
  popularity: number;
  distanceKm: number;
  hotComment: string;
  reviews: Review[];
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

export interface Script {
  id: string;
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
  status: CarGroupStatus;
  grabEndsAt: string;
  carpoolEndsAt: string;
  createdAt: string;
  roles: CarGroupRole[];
}

export interface CarGroupView extends CarGroup {
  remainingSeats: number;
  availableRoleCount: number;
  currentUserCanEnter?: boolean;
  currentUserInvitationStatus?: InvitationStatus;
}

export interface CarInvitation {
  id: string;
  carGroupId: string;
  inviterUserId: string;
  inviteeUserId: string;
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
  dmId: string;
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
  dmId: string;
  title?: string;
  startsAt: string;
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
  kind: "vip" | "public";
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
  title: string;
  memberIdentities: ChatMemberIdentity[];
  messages: ChatMessage[];
}

export type CommunityChannel = "local" | "script";
export type CommunitySpoilerLevel = "no_spoiler" | "spoiler";

export interface CommunityPost {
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
  authorUserId: string;
  channel: CommunityChannel;
  title: string;
  body: string;
  images: string[];
  topics: string[];
  city: string;
  spoilerLevel: CommunitySpoilerLevel;
  sessionId?: string;
}

export interface CommunityPostView {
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
  session?: Pick<Session, "id" | "title" | "startsAt" | "status" | "city">;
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

export interface SessionView extends Session {
  status: SessionStatus;
  remainingSeats: number;
  availableRoleCount: number;
  isVipOnlyNow: boolean;
  currentUserCanGrab?: boolean;
  carGroups: CarGroupView[];
}

export interface RuntimeState {
  users: UserProfile[];
  merchants: Merchant[];
  merchantVips: MerchantVip[];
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
}
