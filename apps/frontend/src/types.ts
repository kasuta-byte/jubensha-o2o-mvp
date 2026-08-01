export type SearchType = "all" | "grab" | "carpool" | "script" | "store" | "dm";
export type AccountRole = "player" | "merchant" | "dm";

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
  id: string;
  sessionId: string;
  carNumber: number;
  capacity: number;
  leaderUserId?: string;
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
}

export interface ScriptDetail {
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
  relationshipMap: string;
  characters: Array<{ id: string; name: string; summary: string }>;
  reviews: Review[];
  nearbySessions: SessionCard[];
}

export interface StoreDetail {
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
  scripts: Array<{ id: string; title: string; type: string; rating: number; cover: string }>;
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

export interface CommunityPost {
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

export interface SearchResult {
  id: string;
  type: SearchType;
  title: string;
  subtitle: string;
}

export interface OrderRecord {
  id: string;
  sessionId: string;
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

export interface ProfileData {
  id: string;
  username?: string;
  phone?: string;
  nickname: string;
  level: number;
  city: string;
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
  sessions: SessionCard[];
  orders: OrderRecord[];
}

export interface PublishSessionPayload {
  operatorUserId: string;
  type?: "grab" | "carpool";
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
}
