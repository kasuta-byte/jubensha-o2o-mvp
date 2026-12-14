# 剧本杀平台数据库字段说明

> 数据来源：`apps/backend/prisma/schema.prisma`。数据库类型为 PostgreSQL，ORM 为 Prisma。
>
> 最近核对时间：2026-09-05。当前 schema 通过 `prisma validate`。

## 一、数据库概况

| 项目 | 内容 |
| --- | --- |
| 数据库 | PostgreSQL |
| Schema | `public` |
| 表数量 | 31 |
| 枚举数量 | 11 |
| 主键策略 | 业务表多数使用 String 业务 ID；部分关联表使用 Prisma `cuid()` |
| 时间字段 | PostgreSQL `DateTime`，由 Prisma 映射 |
| 可选字段 | `?` 表示允许 NULL |
| JSON 字段 | 用于暂时保留结构化但变化较快的数据 |

## 二、枚举

### AccountRole

`player` 玩家、`merchant` 商家、`dm` DM。

### SessionType

`grab` 抢车、`carpool` 拼车。

### SessionStatus

`draft` 草稿、`scheduled` 已排期、`vip_grabbing` VIP 抢车、`public_grabbing` 公开抢车、`carpooling` 拼车中、`formed` 已成车、`in_progress` 进行中、`finished` 已结束、`cancelled` 已取消。

### LockStatus

`locked` 已锁定、`confirmed` 已确认、`expired` 已过期、`released` 已释放。

### CarGroupStatus

`grabbing` 抢车中、`private_inviting` leader 邀请中、`carpooling` 公开拼车、`formed` 已成车、`cancelled` 已取消。

### InvitationStatus

`pending` 待处理、`accepted` 已接受、`fulfilled` 已完成、`rejected` 已拒绝、`revoked` 已撤回。

### OrderStatus

`pending_payment` 待支付、`paid` 已支付、`cancelled` 已取消、`refund_pending` 退款中、`refunded` 已退款、`completed` 已完成。

### CommunityChannel

`local` 同城、`script` 剧本讨论。

### CommunitySpoilerLevel

`no_spoiler` 无剧透、`spoiler` 有剧透。

### CommunityReportReason

`spam` 垃圾内容、`spoiler` 剧透、`harassment` 骚扰、`other` 其他。

### CommunityActivityType

`comment` 评论、`like` 点赞。

## 三、核心业务表

### User 用户

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 用户 ID |
| `username` | String | Unique | 登录用户名 |
| `password` | String | 必填 | 当前版本密码字段；正式环境应存哈希 |
| `phone` | String | Unique | 手机号 |
| `nickname` | String | 必填 | 昵称 |
| `level` | Int | 必填 | 玩家等级 |
| `city` | String | 必填 | 所在城市 |
| `avatarUrl` | String? | 可空 | 头像地址 |
| `signature` | String | 默认 `""` | 个性签名 |
| `publicProfileEnabled` | Boolean | 默认 `true` | 是否允许公开个人资料 |
| `preferredScriptTypes` | String[] | 默认 `[]` | 偏好剧本类型 |
| `preferredEmotions` | String[] | 默认 `[]` | 偏好情绪标签 |
| `preferredArea` | String? | 可空 | 偏好活动区域 |
| `maxDistanceKm` | Int? | 可空 | 最大接受距离 |
| `acceptLastMinuteCarpool` | Boolean | 默认 `true` | 是否接受临时拼车 |
| `preferVipSessions` | Boolean | 默认 `false` | 是否偏好 VIP 场次 |
| `notificationPreferences` | Json | 默认 `{}` | 通知偏好配置 |
| `badges` | String[] | 必填 | 用户徽章 |
| `roles` | AccountRole[] | 必填 | 用户拥有的角色 |
| `activeRole` | AccountRole | 必填 | 当前使用角色 |
| `merchantId` | String? | 可空 | 关联商家 ID |
| `dmId` | String? | 可空 | 关联 DM 资料 ID |
| `merchantVipStoreIds` | String[] | 必填 | 商家 VIP 门店 ID 列表 |
| `createdAt` | DateTime | 默认当前时间 | 创建时间 |
| `updatedAt` | DateTime | 自动更新 | 更新时间 |

关联：用户拥有订单、锁定记录、提醒、发出/收到的邀请、社区内容、社区活动等。

### Merchant 商家

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 商家 ID |
| `ownerUserId` | String | 必填 | 商家负责人用户 ID |
| `name` | String | 必填 | 商家名称 |
| `createdAt` | DateTime | 默认当前时间 | 创建时间 |
| `updatedAt` | DateTime | 自动更新 | 更新时间 |

关联：一个商家拥有多个 `Store`、`Session` 和 `MerchantVip`。

### MerchantVip 商家 VIP

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK，默认 `cuid()` | 记录 ID |
| `merchantId` | String | 必填 | 商家 ID |
| `userId` | String | 必填 | VIP 用户 ID |

约束：`merchantId + userId` 唯一。

### Store 门店

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 门店 ID |
| `merchantId` | String | FK | 所属商家 |
| `name` | String | 必填 | 门店名称 |
| `logo` | String | 必填 | 门店 Logo |
| `heroImage` | String | 必填 | 门店头图 |
| `rating` | Float | 必填 | 门店评分，当前按 10 分制存储 |
| `averagePrice` | Int | 必填 | 人均价格 |
| `address` | String | 必填 | 地址 |
| `city` | String | 必填 | 城市 |
| `phone` | String | 必填 | 联系电话 |
| `openHours` | String | 必填 | 营业时间 |
| `popularity` | Int | 必填 | 热度 |
| `distanceKm` | Float | 必填 | 距离 |
| `hotComment` | String | 必填 | 热门评价摘要 |
| `reviews` | Json | 必填 | 门店评价列表 |
| `createdAt` | DateTime | 默认当前时间 | 创建时间 |
| `updatedAt` | DateTime | 自动更新 | 更新时间 |

### Script 剧本

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 剧本 ID |
| `title` | String | 必填 | 剧本名称 |
| `cover` | String | 必填 | 封面地址 |
| `type` | String | 必填 | 主类型，如情感、推理 |
| `subType` | String | 必填 | 题材/人数/难度等标签 |
| `publisher` | String | 必填 | 发行商 |
| `releaseDate` | String | 必填 | 发行日期或收录说明 |
| `rating` | Float | 必填 | 剧本评分，当前按 10 分制存储 |
| `intro` | String | 必填 | 简介 |
| `detail` | String | 必填 | 详细介绍 |
| `yearRank` | Int | 必填 | 年榜排名 |
| `seasonRank` | Int | 必填 | 季榜排名 |
| `characters` | Json | 必填 | 剧本角色列表 |
| `relationshipMap` | String | 必填 | 人物关系图或说明 |
| `reviews` | Json | 必填 | 用户评价列表 |
| `createdAt` | DateTime | 默认当前时间 | 创建时间 |
| `updatedAt` | DateTime | 自动更新 | 更新时间 |

### DmProfile DM 资料

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | DM 资料 ID |
| `userId` | String | 必填 | 关联用户 ID |
| `name` | String | 必填 | 真实/显示姓名 |
| `alias` | String | 必填 | DM 昵称 |
| `avatar` | String | 必填 | 头像地址 |
| `gender` | String | 必填 | 性别 |
| `rating` | Float | 必填 | DM 评分，当前按 10 分制存储 |
| `city` | String | 必填 | 所在城市 |
| `residentStoreId` | String | 必填 | 常驻门店 ID |
| `residentStoreName` | String | 必填 | 常驻门店名称快照 |
| `popularity` | Int | 必填 | 热度 |
| `distanceKm` | Float | 必填 | 距离 |
| `yearRank` | Int | 必填 | 年榜排名 |
| `seasonRank` | Int | 必填 | 季榜排名 |
| `specialties` | String[] | 必填 | 擅长类型 |
| `hotComment` | String | 必填 | 热门评价摘要 |
| `reviews` | Json | 必填 | DM 评价列表 |
| `createdAt` | DateTime | 默认当前时间 | 创建时间 |
| `updatedAt` | DateTime | 自动更新 | 更新时间 |

### Session 场次

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 场次 ID |
| `type` | SessionType | 必填 | 抢车或拼车 |
| `merchantId` | String | FK | 发布商家 |
| `scriptId` | String | FK | 使用剧本 |
| `storeId` | String | FK | 开场门店 |
| `dmId` | String | FK | 主持 DM |
| `title` | String | 必填 | 场次标题 |
| `startsAt` | DateTime | 必填 | 开场时间 |
| `location` | String | 必填 | 场次地点快照 |
| `city` | String | 必填 | 场次城市 |
| `price` | Int | 必填 | 单人价格 |
| `popularity` | Int | 必填 | 场次热度 |
| `distanceKm` | Float | 必填 | 距离 |
| `scriptType` | String | 必填 | 剧本类型快照 |
| `scriptPublisher` | String | 必填 | 发行商快照 |
| `scriptRating` | Float | 必填 | 发布时剧本评分快照 |
| `storeRating` | Float | 必填 | 发布时门店评分快照 |
| `dmRating` | Float | 必填 | 发布时 DM 评分快照 |
| `yearRank` | Int | 必填 | 剧本年榜快照 |
| `seasonRank` | Int | 必填 | 剧本季榜快照 |
| `status` | SessionStatus | 必填 | 场次状态 |
| `vipEnabled` | Boolean | 必填 | 是否开启 VIP 首轮 |
| `vipWindowStartsAt` | DateTime? | 可空 | VIP 抢车开始时间 |
| `publicWindowStartsAt` | DateTime | 必填 | 公开抢车开始时间 |
| `grabEndsAt` | DateTime | 必填 | 抢车结束时间 |
| `carpoolEndsAt` | DateTime | 必填 | 拼车结束时间 |
| `createdAt` | DateTime | 默认当前时间 | 创建时间 |
| `updatedAt` | DateTime | 自动更新 | 更新时间 |

关联：场次包含角色、车次、白名单、提醒、订单、群聊和社区关联内容。

### SessionRole 场次角色

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 角色 ID |
| `sessionId` | String | FK | 所属场次 |
| `name` | String | 必填 | 角色名 |
| `summary` | String | 必填 | 角色简介 |
| `claimedByOrderId` | String? | 可空 | 当前锁定/占用订单 |
| `lockedByLockId` | String? | 可空 | 当前锁记录 |
| `lockExpiresAt` | DateTime? | 可空 | 锁过期时间 |

### SessionWhitelist 场次 VIP 白名单

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK，默认 `cuid()` | 记录 ID |
| `sessionId` | String | FK | 场次 ID |
| `userId` | String | 必填 | 白名单用户 ID |

约束：`sessionId + userId` 唯一。

### SessionReminder 场次提醒

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 提醒 ID |
| `sessionId` | String | FK | 场次 ID |
| `userId` | String | FK | 用户 ID |
| `kind` | String | 必填 | 提醒类型 |
| `createdAt` | DateTime | 必填 | 创建时间 |

约束：`sessionId + userId + kind` 唯一。

## 四、抢车、订单与支付流程表

### CarGroup 车次

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 车次 ID |
| `sessionId` | String | FK | 所属场次 |
| `carNumber` | Int | 必填 | 车次编号 |
| `capacity` | Int | 必填 | 车次容量 |
| `leaderUserId` | String? | 可空 | 抢到该车的 leader |
| `status` | CarGroupStatus | 必填 | 车次状态 |
| `grabEndsAt` | DateTime | 必填 | 抢车截止时间 |
| `carpoolEndsAt` | DateTime | 必填 | 拼车截止时间 |
| `createdAt` | DateTime | 必填 | 创建时间 |
| `updatedAt` | DateTime | 自动更新 | 更新时间 |

约束：同一场次的 `carNumber` 唯一。

### CarGroupRole 车次角色

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 车次角色 ID |
| `carGroupId` | String | FK | 所属车次 |
| `sourceScriptRoleId` | String | 必填 | 来源角色 ID |
| `name` | String | 必填 | 角色名快照 |
| `summary` | String | 必填 | 角色简介快照 |
| `claimedByOrderId` | String? | 可空 | 占用订单 |
| `lockedByLockId` | String? | 可空 | 锁记录 |
| `lockExpiresAt` | DateTime? | 可空 | 锁过期时间 |

### RoleLock 角色锁

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 锁 ID |
| `sessionId` | String | FK | 场次 ID |
| `roleId` | String | 必填 | 被锁角色 ID |
| `userId` | String | FK | 锁定用户 |
| `orderId` | String | FK、Unique | 对应订单 |
| `status` | LockStatus | 必填 | 锁状态 |
| `expiresAt` | DateTime | 必填 | 锁过期时间 |
| `createdAt` | DateTime | 必填 | 创建时间 |

### Order 订单

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 订单 ID |
| `sessionId` | String | FK | 场次 ID |
| `carGroupId` | String? | FK，可空 | 车次 ID |
| `chatId` | String? | 可空 | 成车群聊 ID |
| `userId` | String | FK | 下单用户 |
| `roleId` | String | 必填 | 选择角色 |
| `roleName` | String | 必填 | 角色名快照 |
| `createdAt` | DateTime | 必填 | 下单时间 |
| `paidAt` | DateTime? | 可空 | 支付时间 |
| `status` | OrderStatus | 必填 | 订单状态 |

### CarInvitation 车次邀请

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 邀请 ID |
| `carGroupId` | String | FK | 目标车次 |
| `inviterUserId` | String | FK | 发起邀请的 leader |
| `inviteeUserId` | String | FK | 被邀请好友 |
| `roleId` | String? | 可空 | 预留角色 |
| `status` | InvitationStatus | 必填 | 邀请状态 |
| `orderId` | String? | FK，可空 | 接受后产生的订单 |
| `reservedAt` | DateTime | 必填 | 预留时间 |
| `acceptedAt` | DateTime? | 可空 | 接受时间 |
| `fulfilledAt` | DateTime? | 可空 | 完成时间 |
| `createdAt` | DateTime | 必填 | 创建时间 |

约束：`carGroupId + inviteeUserId` 唯一；并按 `inviteeUserId + status` 建索引。

## 五、社区表

### CommunityPost 社区帖子

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 帖子 ID |
| `authorUserId` | String | FK | 作者 |
| `channel` | CommunityChannel | 必填 | 同城或剧本讨论 |
| `title` | String | 必填 | 标题 |
| `body` | String | 必填 | 正文 |
| `images` | String[] | 必填 | 图片地址列表 |
| `topics` | String[] | 必填 | 话题标签 |
| `city` | String | 必填 | 城市 |
| `spoilerLevel` | CommunitySpoilerLevel | 必填 | 剧透级别 |
| `sessionId` | String? | FK，可空 | 关联场次 |
| `createdAt` | DateTime | 必填 | 创建时间 |
| `updatedAt` | DateTime | 自动更新 | 更新时间 |

索引：`channel + city + createdAt`。

### CommunityComment 社区评论

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 评论 ID |
| `postId` | String | FK | 帖子 ID |
| `authorUserId` | String | FK | 评论作者 |
| `content` | String | 必填 | 评论内容 |
| `createdAt` | DateTime | 必填 | 创建时间 |

索引：`postId + createdAt`。

### CommunityLike 社区点赞

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `postId` | String | 联合 PK、FK | 帖子 ID |
| `userId` | String | 联合 PK、FK | 点赞用户 |

### CommunityFavorite 社区收藏

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `postId` | String | 联合 PK、FK | 帖子 ID |
| `userId` | String | 联合 PK、FK | 收藏用户 |

### CommunityReport 社区举报

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 举报 ID |
| `postId` | String | FK | 被举报帖子 |
| `reporterUserId` | String | FK | 举报用户 |
| `reason` | CommunityReportReason | 必填 | 举报原因 |
| `createdAt` | DateTime | 必填 | 创建时间 |

约束：`postId + reporterUserId` 唯一。

### CommunityActivity 社区活动通知

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 活动 ID |
| `recipientUserId` | String | FK | 接收通知用户 |
| `actorUserId` | String | FK | 触发动作用户 |
| `postId` | String | FK | 相关帖子 |
| `commentId` | String? | 可空 | 相关评论 |
| `type` | CommunityActivityType | 必填 | 评论或点赞 |
| `excerpt` | String | 必填 | 通知摘要 |
| `createdAt` | DateTime | 必填 | 创建时间 |
| `readAt` | DateTime? | 可空 | 已读时间 |

索引：`recipientUserId + readAt + createdAt`、`postId`。

## 六、群聊与 AI 对话表

### ChatThread 场次群聊

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 群聊 ID |
| `sessionId` | String | FK、Unique | 对应场次 |
| `title` | String | 必填 | 群聊标题 |

### ChatMember 群聊成员

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK，默认 `cuid()` | 成员记录 ID |
| `chatId` | String | FK | 群聊 ID |
| `userId` | String | 必填 | 用户 ID |
| `orderId` | String | 必填 | 入群订单 |
| `activeMode` | String | 必填 | 当前身份模式 |
| `roleId` | String | 必填 | 场次角色 ID |
| `roleName` | String | 必填 | 角色名快照 |
| `lastReadAt` | DateTime? | 可空 | 最后读取时间 |

约束：`chatId + userId` 唯一。

### ChatMessage 群聊消息

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 消息 ID |
| `chatId` | String | FK | 群聊 ID |
| `senderUserId` | String | 必填 | 发送者 |
| `senderName` | String | 必填 | 发送者名称快照 |
| `senderIdentityMode` | String | 必填 | self 或 role |
| `senderRoleName` | String? | 可空 | 角色身份名称 |
| `content` | String | 必填 | 消息内容 |
| `sentAt` | DateTime | 必填 | 发送时间 |

### AiChatEntry AI 对话记录

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | AI 对话记录 ID |
| `orderId` | String | 必填 | 对应订单 |
| `roleName` | String | 必填 | 对话角色名 |
| `prompt` | String | 必填 | AI 对话提示语 |

## 七、好友与私信表

### FriendRequest 好友申请

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 申请 ID |
| `requesterUserId` | String | 必填 | 申请人 |
| `recipientUserId` | String | 必填 | 接收人 |
| `reason` | String | 必填 | 申请理由 |
| `source` | String | 必填 | 申请来源 |
| `status` | String | 必填 | 申请状态 |
| `createdAt` | DateTime | 必填 | 创建时间 |
| `handledAt` | DateTime? | 可空 | 处理时间 |

约束：`requesterUserId + recipientUserId + status` 唯一；索引：`recipientUserId + status`。

### Friendship 好友关系

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 关系 ID |
| `userAId` | String | 必填 | 排序后的用户 A |
| `userBId` | String | 必填 | 排序后的用户 B |
| `createdAt` | DateTime | 必填 | 建立时间 |
| `deletedAt` | DateTime? | 可空 | 删除/解除时间 |

约束：`userAId + userBId` 唯一。

### UserBlock 用户拉黑

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 拉黑记录 ID |
| `blockerUserId` | String | 必填 | 发起拉黑用户 |
| `blockedUserId` | String | 必填 | 被拉黑用户 |
| `createdAt` | DateTime | 必填 | 创建时间 |

约束：`blockerUserId + blockedUserId` 唯一。

### DirectChat 私信会话

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 私信会话 ID |
| `userAId` | String | 必填 | 排序后的用户 A |
| `userBId` | String | 必填 | 排序后的用户 B |
| `createdAt` | DateTime | 必填 | 创建时间 |
| `updatedAt` | DateTime | 必填 | 最后更新时间 |

约束：`userAId + userBId` 唯一。

### DirectChatMember 私信成员

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK，默认 `cuid()` | 成员记录 ID |
| `chatId` | String | FK | 私信会话 ID |
| `userId` | String | 必填 | 用户 ID |
| `lastReadAt` | DateTime? | 可空 | 最后读取时间 |

约束：`chatId + userId` 唯一。

### DirectMessage 私信消息

| 字段 | 类型 | 约束/默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | String | PK | 消息 ID |
| `chatId` | String | FK | 私信会话 ID |
| `senderUserId` | String | 必填 | 发送者 |
| `content` | String | 必填 | 消息内容 |
| `sentAt` | DateTime | 必填 | 发送时间 |

## 八、关系与删除行为

- `Merchant -> Store/Session/MerchantVip`：商家删除时级联删除所属门店、场次和 VIP 记录。
- `Script/Store/DmProfile -> Session`：相关主体删除时，关联场次级联删除。
- `Session -> SessionRole/CarGroup/Order/ChatThread/Reminder/Whitelist`：场次删除时，相关业务记录级联删除。
- `CarGroup -> CarGroupRole/CarInvitation`：车次删除时，角色和邀请级联删除。
- `Order -> RoleLock`：订单删除时，角色锁级联删除；车次被删除时订单的车次外键置空。
- `CommunityPost -> Comment/Like/Favorite/Report/Activity`：帖子删除时，互动和通知级联删除。
- `CommunityPost -> Session`：关联场次删除时，帖子中的 `sessionId` 置空。
- 用户删除时，其订单、锁、提醒、邀请、社区内容、好友相关记录按 schema 的级联关系清理。

## 九、当前数据库数据概况

以下为 2026-09-05 从当前 PostgreSQL 实例读取的 `pg_stat_user_tables.n_live_tup` 概数，主要用于开发环境检查：

| 表 | 当前记录数 |
| --- | ---: |
| `User` | 5 |
| `Merchant` | 1 |
| `MerchantVip` | 1 |
| `Store` | 1 |
| `Script` | 12 |
| `DmProfile` | 1 |
| `Session` | 8 |
| `SessionRole` | 27 |
| `SessionWhitelist` | 9 |
| `CarGroup` | 8 |
| `CarGroupRole` | 27 |
| `Order` | 5 |
| `RoleLock` | 5 |
| `ChatThread` | 1 |
| `ChatMember` | 2 |
| `ChatMessage` | 4 |
| `CommunityPost` | 5 |
| `CommunityComment` | 2 |
| `CommunityLike` | 1 |
| `CommunityActivity` | 3 |
| `FriendRequest` | 1 |
| `Friendship` | 1 |
| 其他表 | 0 |

说明：`pg_stat_user_tables` 的统计值不是严格事务快照；需要精确统计时使用 `SELECT COUNT(*)`。当前数据库中的两条 AI 示例剧本已删除，剧本总数为 12。

## 十、后续建议

1. `User.password` 应改为密码哈希，禁止保存明文密码。
2. `FriendRequest.status`、`ChatMember.activeMode`、`ChatMessage.senderIdentityMode` 建议后续改为 PostgreSQL/Prisma 枚举。
3. `Script.characters`、`Script.reviews`、`Store.reviews`、`DmProfile.reviews` 建议在业务稳定后拆成独立表，便于查询、分页和约束。
4. `Session` 中的剧本、门店、DM 评分和排名是快照字段，修改主体资料后不会自动回写历史场次；这是当前设计的预期行为。
5. 正式环境建议为外键字段增加更明确的索引，并使用迁移文件管理 schema 变更，不直接依赖开发环境 `db push`。
