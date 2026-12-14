# 剧局即刻项目上下文

> 更新时间：2026-10-10
>
> 本文档是项目的快速上下文和开发交接入口，内容以当前代码为准。历史设计稿用于理解决策过程，不能替代代码和本文件中的“当前状态”说明。

## 1. 项目目标

### 1.1 产品定位

这是一个面向情感本玩家的剧本杀组局平台，核心价值是让商家或 DM 发布固定场次，让玩家快速发现合适场次、抢车或拼车、选择角色、邀请好友并进入场次群聊。

初版把玩家、商家和 DM 三类角色放在同一个 App 内，通过登录用户的角色和权限显示不同的首页内容。后续可以再拆分独立的用户端和商家端。

### 1.2 核心业务闭环

```text
商家/DM 创建剧本和场次
        -> 配置时间、车次、角色、价格和 VIP 规则
玩家发现或搜索场次
        -> VIP 首轮抢车
        -> 公开抢车
        -> 选择剩余角色并锁座
        -> 模拟支付
首位玩家成为车次 leader
        -> leader 只能邀请自己的好友
抢车截止后未满车次开放拼车
拼车截止后仍未满由商家或 DM 取消
已支付玩家进入场次群聊并可以切换本人与角色身份
```

### 1.3 当前阶段

当前版本是可运行的 MVP 和演示环境，重点是验证业务流和前端交互。它适合本地开发、服务器测试环境和小范围内测，暂时不应直接承载公开真实交易。

## 2. 技术架构

```text
uni-app / Vue 3 / TypeScript / Pinia
              |
              | HTTP API + WebSocket
              v
Fastify 4 / TypeScript
       |                 |
       | Prisma          | Centrifugo publish / JWT
       v                 v
PostgreSQL          Centrifugo
```

### 2.1 技术栈

| 层 | 技术 | 当前用途 |
| --- | --- | --- |
| 前端 | uni-app、Vue 3、TypeScript、Pinia | H5 和后续 Android App |
| 前端构建 | Vite、`@dcloudio/vite-plugin-uni` | H5 开发和构建 |
| 后端 | Fastify 4、TypeScript、Zod | API、权限判断、业务状态流转 |
| 数据库 | PostgreSQL | 用户、剧本、场次、订单、社区等持久化 |
| ORM | Prisma 5 | 数据库 schema 和访问层 |
| 实时通信 | Centrifugo、`centrifuge` | 场次群聊、车次和社区事件推送 |
| Android 打包 | uni-app App 端、HBuilderX 或云打包 | 后续生成 APK |

### 2.2 运行模式

后端有两种状态存储模式：

- `USE_PRISMA=false` 或未设置：使用内存种子数据，适合不启动 PostgreSQL 的快速 UI 开发。
- `USE_PRISMA=true`：使用 PostgreSQL/Prisma，适合多用户流程、重启后数据保留和服务器测试。

生产和服务器测试应使用 Prisma 模式，并通过 Prisma migration 管理 schema 变更。当前 README 中的 `db:push` 主要用于开发初始化。

## 3. 当前已经完成的工作

### 3.1 账号和角色

- 用户注册、账号密码登录、短信测试登录、退出登录。
- 用户角色：`player`、`merchant`、`dm`。
- 当前登录用户资料、头像、个性签名、城市、偏好、提醒和隐私设置。
- 玩家公开主页。
- 商家首页和 DM 场次管理入口。
- 好友申请、好友列表、好友关系、好友私信。

### 3.2 剧本和内容

- 剧本库列表、搜索、详情和附近场次。
- 商家添加剧本和为剧本配置角色。
- 剧本评分和评论数据结构。
- 已导入部分外部剧本库数据，当前数据库中的两条 AI 示例剧本已删除。
- 场次使用剧本角色快照，允许不同剧本配置不同角色。

### 3.3 场次、抢车和拼车

- 玩家首页直接展示可抢和可拼的场次，首页只展示有限数量的重点车次。
- 场次搜索支持场次、剧本、门店和 DM 等信息。
- 商家发布抢车或拼车场次。
- 发布时可以选择剧本、门店、DM、价格、场次时间、车次数量和角色。
- 发布表单使用滚轮式日期和时间选择。
- VIP 首轮抢车、公开抢车和场次白名单。
- 抢座时选择当前场次剩余角色。
- 抢到某车次的首位玩家成为 leader。
- leader 车次在私有邀请阶段不允许其他玩家直接进入。
- 只有 leader 可以邀请好友进入车次。
- 抢车截止后未满车次转为拼车。
- 拼车截止后仍未满的车次可以由商家或 DM 取消。
- 订单、角色锁、车次角色、邀请状态和场次群聊有对应数据结构。

### 3.4 订单和群聊

- 角色锁定、订单创建、订单取消和模拟支付。
- 模拟支付成功后确认订单，并把玩家加入场次群聊。
- 场次群聊支持本人身份和角色身份切换。
- 实时服务支持用户、车次、场次、群聊和社区频道。

### 3.5 社区

- 本地频道和剧本频道。
- 帖子发布、标题、正文、图片、话题和剧透等级。
- 帖子详情、评论、点赞、收藏、举报。
- 社区收藏、互动通知和消息未读数。
- 社区首页包含热门内容、话题和场次关联内容。
- 社区图片上传目录和实时事件已经预留。

## 4. 关键产品决定

### 4.1 角色合并

初版把玩家、商家和 DM 放入同一个 App，通过账号角色和 `activeRole` 分流页面。商家登录后，工作台直接放在首页中，不在“我的”页面下单独隐藏入口。

### 4.2 抢车顺序

抢车阶段按照车次和角色锁定结果确定先后。某个车次的首位玩家成为 leader，leader 对该车次拥有好友邀请权。这个设计用来避免陌生用户在首轮抢车时直接挤入已经组好的车。

### 4.3 VIP 规则

VIP 首轮只对商家 VIP 或本场白名单用户开放。VIP 窗口结束后进入公开抢车，普通玩家才能参与未锁定角色。

### 4.4 车次状态

车次状态主要包括：

```text
grabbing -> private_inviting -> carpooling -> formed
                                      \-> cancelled
```

实际状态转换由后端根据当前时间、人数和操作权限判断，前端只负责展示和发起操作。

### 4.5 角色数据

剧本有角色库，发布场次时把角色复制为场次角色。这样场次可以保存当时的角色内容和抢座状态，后续修改剧本资料不会直接改变历史场次。

### 4.6 真实支付范围

当前只实现模拟支付，用于跑通订单、锁座、群聊和取消流程。真实微信支付或支付宝支付尚未接入，正式收费前必须以支付平台服务端回调为准。

## 5. 关键文件路径

项目实际目录：

```text
C:\Users\Developer\Documents\jubensha project
```

### 5.1 根目录

| 文件/目录 | 作用 |
| --- | --- |
| `package.json` | 根级启动、构建和测试命令 |
| `config.json` | Codex/项目相关配置文件，修改前先确认用途 |
| `.gitignore` | 忽略环境变量、构建产物、日志和工作树 |
| `apps/` | 前后端应用代码 |
| `docs/` | 数据库、交接、设计和实施文档 |

### 5.2 前端 `apps/frontend`

| 路径 | 作用 |
| --- | --- |
| `src/pages/home/index.vue` | 玩家首页和商家工作台分流 |
| `src/pages/community/index.vue` | 社区首页 |
| `src/pages/community/create.vue` | 发布帖子 |
| `src/pages/community/detail.vue` | 帖子详情、评论、互动 |
| `src/pages/messages/index.vue` | 场次消息、好友申请和社区通知 |
| `src/pages/friends/index.vue` | 好友列表和好友管理 |
| `src/pages/friends/invite.vue` | 邀请好友进入场次或车次 |
| `src/pages/direct-chat/index.vue` | 好友私信 |
| `src/pages/profile/index.vue` | 我的、登录状态和个人入口 |
| `src/pages/profile/edit.vue` | 编辑个人资料和头像 |
| `src/pages/profile/preferences.vue` | 组局偏好 |
| `src/pages/profile/settings.vue` | 提醒和隐私设置 |
| `src/pages/profile/public.vue` | 玩家公开主页 |
| `src/pages/search/index.vue` | 场次、剧本、门店和 DM 搜索 |
| `src/pages/script-library/index.vue` | 剧本库 |
| `src/pages/merchant/session-create.vue` | 商家发布场次 |
| `src/pages/merchant/script-create.vue` | 商家添加剧本 |
| `src/pages/order/index.vue` | 抢座、角色锁和模拟支付 |
| `src/pages/car-group/index.vue` | 车次 leader、邀请、拼车和取消 |
| `src/pages/chat/index.vue` | 场次群聊 |
| `src/lib/api.ts` | 前端 API 封装，当前仍含开发环境地址 |
| `src/lib/realtime.ts` | Centrifugo WebSocket 客户端 |
| `src/lib/wheel-time.ts` | 滚轮式日期和时间选择逻辑 |
| `src/stores/app.ts` | 登录会话、用户资料、聊天和未读数 |
| `src/types.ts` | 前端领域类型 |
| `src/pages.json` | 页面注册、底部导航和全局页面配置 |
| `scripts/check-*.cjs` | 前端 UI 静态冒烟检查 |

### 5.3 后端 `apps/backend`

| 路径 | 作用 |
| --- | --- |
| `src/server.ts` | 后端启动入口，默认监听 `0.0.0.0:4000` |
| `src/app.ts` | Fastify 实例、路由、静态文件和插件注册 |
| `src/services.ts` | 核心业务服务、状态转换和权限判断 |
| `src/types.ts` | 后端领域类型、请求和响应类型 |
| `src/store.ts` | 内存状态存储接口和实现 |
| `src/create-store.ts` | 根据环境变量选择内存或 Prisma 存储 |
| `src/prisma-store.ts` | PostgreSQL/Prisma 持久化实现 |
| `src/realtime.ts` | Centrifugo JWT、频道和事件发布 |
| `src/seed.ts` | 内存模式种子数据 |
| `src/prisma-seed.ts` | PostgreSQL 种子数据 |
| `src/import-qian-dao.ts` | 外部剧本库导入脚本 |
| `src/qian-dao-scripts.ts` | 剧本导入数据定义/处理逻辑 |
| `src/community-uploads.ts` | 社区图片上传处理 |
| `src/profile-uploads.ts` | 用户头像上传处理 |
| `src/demo-flow.ts` | 好友和业务演示流程脚本 |
| `prisma/schema.prisma` | PostgreSQL 数据模型、枚举和关系 |
| `tests/app.test.ts` | API 和路由测试 |
| `tests/service.test.ts` | 核心业务服务测试 |
| `tests/store.test.ts` | 内存存储测试 |
| `tests/prisma-store.test.ts` | Prisma 存储测试 |
| `.env.example` | 环境变量模板，不能放生产密钥 |
| `docker-compose.yml` | 本地 PostgreSQL 容器配置 |
| `README.md` | 后端启动、数据库和 Centrifugo 说明 |

## 6. 数据库模型概览

完整字段说明见：`docs/database-schema.md`。

### 6.1 核心业务表

| 表 | 用途 |
| --- | --- |
| `User` | 账号、角色、资料、偏好和商家/DM 关联 |
| `Merchant` | 商家主体 |
| `MerchantVip` | 商家 VIP 用户关系 |
| `Store` | 门店资料 |
| `Script` | 剧本、评分、角色和简介 |
| `DmProfile` | DM 资料和所属门店 |
| `Session` | 场次、时间窗口、价格和状态 |
| `SessionRole` | 场次可选角色 |
| `SessionWhitelist` | 本场 VIP 白名单 |
| `CarGroup` | 车次、容量、leader 和状态 |
| `CarGroupRole` | 车次内可选角色 |
| `RoleLock` | 角色临时锁定 |
| `Order` | 报名、模拟支付和退款状态 |
| `CarInvitation` | leader 发出的好友邀请 |
| `ChatThread` | 场次群聊 |
| `ChatMember` | 群聊成员和身份模式 |
| `ChatMessage` | 群聊消息 |

### 6.2 社区和关系表

| 表 | 用途 |
| --- | --- |
| `CommunityPost` | 帖子 |
| `CommunityComment` | 评论 |
| `CommunityLike` | 点赞关系 |
| `CommunityFavorite` | 收藏关系 |
| `CommunityReport` | 举报 |
| `CommunityActivity` | 点赞和评论通知 |
| `FriendRequest` | 好友申请 |
| `Friendship` | 好友关系 |
| `UserBlock` | 用户拉黑 |
| `DirectChat` | 好友私聊 |
| `DirectChatMember` | 私聊成员 |
| `DirectMessage` | 私聊消息 |

### 6.3 数据层注意事项

- `User.password` 当前仍是开发态字段，正式环境必须存密码哈希。
- `Script.characters`、`Script.reviews` 和部分评价数据仍使用 JSON，后续需要根据查询和分页需求拆表。
- `Session` 保存剧本、门店和 DM 的评分/排名快照，这是当前的历史数据设计。
- 多个关联使用级联删除，生产环境不应直接删除商家、门店或场次而不先确认影响。
- 当前 `PrismaStateStore` 部分保存逻辑采用整体快照重写，正式并发场景下应改为记录级事务更新。

## 7. 本地运行方式

### 7.1 服务地址

| 服务 | 地址 |
| --- | --- |
| 前端 H5 | `http://localhost:5173` |
| 后端 API | `http://127.0.0.1:4000` |
| PostgreSQL | `127.0.0.1:5432` |
| Centrifugo | `127.0.0.1:8000` |

### 7.2 本机外置依赖

本机开发依赖放在 E 盘：

```text
PostgreSQL 程序：E:\JubenSha\services\postgresql\17.10\pgsql
PostgreSQL 数据：E:\JubenSha\services\postgresql\data
Centrifugo 程序：E:\JubenSha\centrifugo\bin\centrifugo.exe
Centrifugo 配置：E:\JubenSha\centrifugo\centrifugo.json
```

### 7.3 环境变量

复制 `apps/backend/.env.example` 为 `apps/backend/.env`，本地 Prisma 模式至少需要：

```env
USE_PRISMA=true
DATABASE_URL="postgresql://jubensha:jubensha@127.0.0.1:5432/jubensha?schema=public"
PORT=4000
REALTIME_ENABLED=true
CENTRIFUGO_URL="http://127.0.0.1:8000"
CENTRIFUGO_API_KEY="replace-with-your-own-random-secret"
CENTRIFUGO_JWT_SECRET="replace-with-your-own-random-secret"
```

`.env`、真实数据库密码、Centrifugo 密钥和生产凭据禁止提交 Git。

### 7.4 初始化和启动

在项目根目录执行：

```powershell
npm --prefix apps/backend install
npm --prefix apps/frontend install
npm --prefix apps/backend run prisma:generate
npm --prefix apps/backend run db:push
npm --prefix apps/backend run db:seed
```

启动前后端：

```powershell
npm run dev:backend
npm run dev:frontend
```

如果使用内存模式，可以不启动 PostgreSQL，删除或关闭 `USE_PRISMA=true`。

## 8. 测试和验证

常用命令：

```powershell
npm --prefix apps/backend run prisma:validate
npm --prefix apps/backend run test
npm --prefix apps/backend run test:prisma-store
npm run type-check:frontend
npm run build:frontend
```

前端已有页面级静态冒烟脚本，重点包括：

```text
check-auth-ui.cjs
check-merchant-publish-ui.cjs
check-home-session-entry-ui.cjs
check-car-group-ui.cjs
check-community-ui.cjs
check-messages-ui.cjs
check-script-library-ui.cjs
check-search-ui.cjs
```

验收时至少覆盖：商家发布场次、VIP/普通玩家抢车限制、角色选择、leader 邀请好友、拼车放开、未满取消、模拟支付入群、社区发帖和好友私信。

## 9. 当前限制和生产风险

这些能力已经有开发态代码或数据结构，但不能当作生产能力：

1. **正式身份认证未完成**：部分接口仍使用请求中的 `userId` 或 `operatorUserId`，正式环境应统一从服务端验证的 JWT/会话中取得用户身份。
2. **密码安全未完成**：当前种子数据和用户密码逻辑是开发态，需改为 Argon2/bcrypt 哈希，并加入刷新 token、注销和登录限流。
3. **前端地址是本地地址**：`apps/frontend/src/lib/api.ts` 和 `src/lib/realtime.ts` 仍使用 `127.0.0.1`，手机 APK 中它指向手机自身，部署时必须换成 HTTPS 域名和线上 WebSocket 地址。
4. **并发抢车仍需加强**：抢车、拼车、角色锁和支付确认必须使用数据库事务、行锁/唯一约束和幂等请求号。
5. **支付仍是模拟支付**：接入真实支付前需完成服务端下单、签名验证、异步回调、退款和对账。
6. **本地文件上传未迁移**：头像、社区图片和剧本封面目前主要落在后端 `uploads/` 目录，正式环境建议使用对象存储/CDN。
7. **生产运维未完成**：还需要域名、HTTPS、Nginx、进程自动重启、日志轮转、错误监控、数据库备份和恢复演练。
8. **商家资料能力不完整**：门店新增/编辑/删除、DM 入驻和排班、剧本正式归属、场次编辑/改期/下架、操作审计仍需继续开发。
9. **Centrifugo 当前适合单节点**：多节点部署时需要 Redis 或其他共享引擎。
10. **仓库当前存在未提交变更**：开始新任务前先执行 `git status`，不要覆盖已有修改；确认变更归属后再提交。

## 10. 待办事项和建议顺序

### P0：上线前必须完成

- [ ] 统一后端鉴权，移除对客户端 `userId`/`operatorUserId` 的信任。
- [ ] 密码哈希、刷新 token、注销和登录/验证码限流。
- [ ] 把抢车、拼车、角色锁、支付确认改为数据库事务和幂等操作。
- [ ] 将前端 API 和实时地址改为环境变量，支持 HTTPS 域名。
- [ ] 使用 Prisma migration 管理正式数据库结构。
- [ ] 配置 Nginx、HTTPS、后端自动重启和错误日志。
- [ ] 配置 PostgreSQL 自动备份，并完成一次恢复测试。
- [ ] 对商家、DM、leader、好友邀请和管理员操作做服务端权限审计。

### P1：小范围内测前完成

- [ ] 场次编辑、改期、下架和取消后的订单/退款状态处理。
- [ ] 商家门店管理和剧本归属。
- [ ] DM 入驻、排班和场次绑定。
- [ ] 图片迁移到对象存储，加入压缩、类型检查和访问策略。
- [ ] 完善并发测试：多个用户同时抢同一角色、同一车次和同一邀请。
- [ ] 社区内容审核、举报处理和敏感词策略。
- [ ] 补充线上健康检查、接口错误监控和关键业务告警。

### P2：正式运营阶段

- [ ] 微信支付/支付宝支付、退款、对账和订单客服处理。
- [ ] 数据统计、商家经营报表和用户行为分析。
- [ ] 推送通知、短信验证码和预约提醒的正式通道。
- [ ] Redis、队列和多实例部署，视访问量扩容。
- [ ] 剧本、评价和社区内容从 JSON 拆成可分页查询的关系表。
- [ ] 独立商家端 App 或 Web 管理后台。

## 11. 相关文档索引

| 文档 | 内容 |
| --- | --- |
| `docs/merchant-handoff.md` | 商家端交接、接口示例、测试账号和验收流程 |
| `docs/database-schema.md` | 数据库字段、枚举、索引和关系说明 |
| `docs/autonomous-iteration-log.md` | 自动迭代记录 |
| `docs/superpowers/specs/2026-06-22-jubensha-app-design.md` | 初版产品设计 |
| `docs/superpowers/specs/2026-07-10-jubensha-android-closed-loop-design.md` | Android 业务闭环设计 |
| `docs/superpowers/specs/2026-07-30-car-group-leader-design.md` | 车次 leader 和好友邀请设计 |
| `docs/superpowers/specs/2026-07-31-community-mvp-design.md` | 社区 MVP 设计 |
| `docs/superpowers/specs/2026-07-31-community-experience-design.md` | 社区体验设计 |
| `docs/superpowers/specs/2026-08-11-emotional-player-ui-design.md` | 情感本玩家 UI 设计 |
| `docs/superpowers/specs/2026-09-02-public-player-profile-design.md` | 玩家公开主页设计 |
| `docs/superpowers/specs/2026-09-03-friends-design.md` | 好友功能设计 |
| `docs/superpowers/specs/2026-09-03-player-session-discovery-design.md` | 用户端场次发现设计 |
| `docs/superpowers/specs/2026-09-03-merchant-home-and-wheel-time-design.md` | 商家首页和滚轮时间设计 |
| `docs/superpowers/specs/2026-09-23-community-discovery-home-design.md` | 社区发现首页设计 |

## 12. 接手项目的第一天

1. 进入 `C:\Users\Developer\Documents\jubensha project`。
2. 执行 `git status --short --branch`，确认已有未提交变更。
3. 阅读本文档、`docs/merchant-handoff.md` 和 `docs/database-schema.md`。
4. 启动 PostgreSQL、Centrifugo、后端和前端。
5. 用开发账号完成一次商家发布场次和多用户抢车验收。
6. 运行后端测试、Prisma 校验、前端类型检查和 H5 构建。
7. 修改代码前先确认任务对应的页面、API、服务逻辑和数据库模型。
8. 每次修改后更新相关测试和文档，并检查是否误改动 `.env`、上传文件或用户数据。

## 13. 安全交接边界

可以公开交接：

- GitHub 仓库地址。
- 本文件和其他设计文档。
- `.env.example`。
- 本地开发启动命令。
- 仅用于本地的测试账号说明。

不能直接发送到聊天或提交仓库：

- `apps/backend/.env`。
- 生产数据库连接串和密码。
- Centrifugo API key、JWT secret。
- 服务器 SSH 私钥和云平台密钥。
- GitHub Personal Access Token。
- 真实用户、订单和支付数据。
