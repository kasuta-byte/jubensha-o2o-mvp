# 剧局即刻项目接手报告

扫描日期：2026-10-11（Asia/Hong_Kong）。基准：当前工作区代码，而非仅 Git HEAD。

后续更新（2026-10-14）：DM 剧本演绎配置、月度排班、每车首单 DM 选择及原子预订已实现，现有库已完成增量变更和数据保留核对；详见 [DM 开发交接](dm-scheduling-handoff-2026-10-14.md)。本报告下文保留 10 月 11 日的接手基线。

## 1. 接手结论

项目已经具备较完整的剧本杀组局 MVP：玩家发现场次、选车次与角色、模拟支付、leader 邀请好友、拼车、场次群聊，以及社区、个人资料、好友私信和商家发布入口。当前适合继续本地开发和验证产品流程；正式认证、并发数据一致性、真实交易、Android 发布配置和运维仍需补齐。

现有基础检查通过，但不能据此认定数据库并发、多人实时通信或 Android 真机流程已通过。此次额外的内存实例诊断确认了鉴权、客户端时间和私信推送方面的缺口。

## 2. 扫描范围与仓库基线

| 项目 | 本次核对结果 |
| --- | --- |
| 工作目录 | `C:\Users\Developer\Documents\jubensha project` |
| 当前分支 | `main` |
| HEAD | `b2cdc3c`，2026-09-23，社区发现首页实施计划 |
| 原有未提交变更 | 41 个已跟踪文件修改；32 个未跟踪条目（目录条目可能包含多个文件） |
| 应用源码及检查脚本 | 66 个 `.ts` / `.vue` / `.cjs` 文件，约 13,874 行 |
| 已注册前端页面 | 23 个，底部导航为首页、社区、消息、我的 |
| 后端业务路由 | 69 个 GET / POST / PATCH / DELETE 路由，另有 OPTIONS |
| Prisma 模型 | 31 个模型、11 个枚举 |
| 原有 Markdown 文档 | 33 份：4 份总览/交接/日志文档、13 份设计、16 份实施计划 |
| 辅助资料 | UI 布局 HTML、历史截图、`.superpowers/brainstorm` 中的设计原型 |

核对了目录、依赖与配置、页面注册、前端 API/状态/实时客户端、后端路由/业务服务/存储、Prisma 模型、测试及文档目标和实施边界。第三方 `node_modules`、生成的 `dist` 和重复 worktree 未作为主应用逐文件审阅。本报告属于接手扫描，未进行穷尽式代码审计。

主工作区已有好友、公开主页、滚轮时间、剧本导入和最新 UI 等未提交功能。仅从 HEAD 创建新分支或工作树，会遗漏这些内容。后续开始新任务时，应先确认要延续当前工作区还是某个已提交版本，再决定隔离方式。

另有干净的 `codex/community-discovery-home` 工作树，停在相同 HEAD；Git 还登记了一个标为 `prunable` 的旧 Android 工作树。它们不能替代当前工作区的未提交开发成果。

## 3. 产品规则与实际实现

主要业务链路：

```text
商家创建剧本和固定场次
  → 每个场次复制独立车次及角色
  → VIP / 白名单先抢，随后公开抢车
  → 玩家选择车次与角色，获得 10 分钟支付锁
  → 模拟支付成功，加入场次群聊
  → 首位成功支付者成为本车次 leader
  → leader 邀请自己的好友，邀请占用座位
  → 抢车截止后未满车次开放拼车
  → 拼车截止后未满车次可由所属商家 / DM 取消
```

关键边界：

- leader 在支付确认时设置，不能把“首位提交锁座”描述成“已经成为 leader”。
- `Session` 是固定场次；`CarGroup` 是独立车次；角色模板、场次角色和车次角色不能混用。
- 当前邀请仅面向已经建立关系的好友。接受邀请与完成选角支付是两个阶段。
- 成员支付后可切换本人/角色聊天身份；AI 角色聊天目前只有完结订单后的入口数据与提示。
- 玩家、商家、DM 共用一个应用。首页当前按 `roles.includes('merchant')` 分流；`activeRole` 字段本身不等同于完整的身份切换机制。
- VIP 来源为商家 VIP 关系和本场白名单；提醒不影响抢座优先级。
- 系统推送、真实短信、真实支付、完整 DM 开局/结束管理和经营后台不能作为已交付能力。

## 4. 架构和开发入口

```text
uni-app / Vue 3 / TypeScript / Pinia
       │ HTTP                      │ Centrifuge WebSocket
       ▼                           ▼
Fastify / Zod / JubenService ──→ Centrifugo
       │ StateStore
       ├─ InMemoryStateStore
       └─ PrismaStateStore ──→ PostgreSQL
```

| 层 | 当前配置与入口 |
| --- | --- |
| 前端 | uni-app `3.0.0-4080420251103001`、Vue 3、Pinia、Vite 5.2.8；`apps/frontend/src/main.ts` |
| 后端 | Fastify 4.28.1、TypeScript、Zod、jose；`apps/backend/src/server.ts` |
| ORM | Prisma 5.22 系列；`apps/backend/prisma/schema.prisma` |
| 实时 | 后端 `src/realtime.ts` 发布事件并签发令牌；前端 `src/lib/realtime.ts` 创建订阅 |
| 状态存储 | `src/create-store.ts` 根据 `USE_PRISMA` 选择适配器 |
| 测试 | Node `node:test` + tsx；前端主要为源码断言式 UI 检查 |
| 根目录命令 | `package.json` 使用 `npm --prefix` 调用两个应用；未配置 npm workspaces |

写操作的实际调用链为 `route → store.load() → JubenService → store.save()`；只读路由使用 `runReadService`，不会保存整个状态。业务规则集中在 `services.ts`，更改规则时应同步核对路由校验、前端类型及两种存储适配器。

`config.json` 的内容结构是 Centrifugo 配置（包含 engine、http_server、channel 等），不是普通 App 产品配置。README 说明本机实时服务使用 E 盘的另一份配置；后续修改应先确认实际启动参数。`project-context.md` 对该文件的描述需要校正。

### 功能地图

| 功能 | 前端入口（相对 `apps/frontend/src/`） | 后端入口 |
| --- | --- | --- |
| 登录/注册 | `pages/login/index.vue`、`stores/app.ts` | `/api/auth/*`；`passwordLogin/register/smsLogin` |
| 首页/搜索/剧本库 | `pages/home`、`pages/search`、`pages/script-library` | `/api/home`、`/api/search`、`/api/scripts` |
| 详情 | `pages/detail/index.vue` | `/api/scripts/:id`、`/api/stores/:id`、`/api/dms/:id` |
| 商家发布 | `pages/merchant/session-create.vue`、`script-create.vue` | `/api/workbench/merchant/*`；`publishSession/createScript` |
| 抢座/支付 | `pages/order/index.vue` | `/api/sessions/:id/locks`、`/api/orders`、`/api/orders/:id/pay` |
| 车次/邀请 | `pages/car-group/index.vue`、`pages/friends/invite.vue` | `/api/car-groups/*`、`/api/invitations/*`、好友邀请接口 |
| 场次群聊 | `pages/chat/index.vue`、`pages/messages/index.vue` | `/api/chats/*`；`user:`、`chat:`、`car:` 事件 |
| 社区 | `pages/community/index/create/detail/favorites.vue` | `/api/community/*`；`community:feed` / `community:post:*` |
| 资料/公开主页 | `pages/profile/index/edit/preferences/settings/public.vue` | `/api/me/:userId`、`/api/profile`、公开主页接口 |
| 好友/私信 | `pages/friends/index.vue`、`pages/direct-chat/index.vue` | `/api/friends/*`、`/api/direct-chats/*` |

### 数据模型地图

| 领域 | 模型 |
| --- | --- |
| 账号与商家 | User、Merchant、MerchantVip、Store、DmProfile |
| 剧本与场次 | Script、Session、SessionRole、SessionWhitelist、SessionReminder |
| 车次与交易 | CarGroup、CarGroupRole、RoleLock、Order、CarInvitation |
| 场次聊天/AI 占位 | ChatThread、ChatMember、ChatMessage、AiChatEntry |
| 社区 | CommunityPost、CommunityComment、CommunityLike、CommunityFavorite、CommunityReport、CommunityActivity |
| 社交与私信 | FriendRequest、Friendship、UserBlock、DirectChat、DirectChatMember、DirectMessage |

剧本角色与评价等部分结构仍存为 JSON；场次保留剧本、门店、DM 的资料快照。Prisma 目录目前只有 schema，没有 migration 历史。

## 5. 本次验证结果

| 检查 | 结果 | 能证明的范围 |
| --- | --- | --- |
| 后端 `npm run test` | 通过 | 当前默认的 service/store/app 三个测试文件 |
| 逐文件运行 tsx 测试 | 44 / 44 通过 | service 32、store 2、app 10；全部使用内存业务环境 |
| 后端 `npm run build` | 通过 | TypeScript 编译 |
| 后端 `npm run prisma:validate` | 通过 | Prisma schema 静态合法性 |
| 前端 `npm run type-check` | 通过 | Vue/TypeScript 类型检查 |
| 前端 `npm run build:h5` | 通过 | H5 生产构建，产物位于 `apps/frontend/dist/build/h5` |
| 10 个 `check-*.cjs` | 全部通过 | 源码中包含现有 UI 合约；不等于浏览器交互测试 |
| `demo:friend-flow` | 通过 | 内存模式 leader 支付、好友申请、邀请、好友支付链路 |
| `wheel-time.test.ts` | 3 / 3 通过 | 15 分钟步进、序列化与时间顺序校验；尚未接入前端 npm 测试脚本 |

默认 PATH 中的运行环境为 `E:\node.exe`，Node v18.12.0、npm 8.19.2。前后端依赖目录均存在。本次未安装或升级依赖。

运行时探测：PostgreSQL `127.0.0.1:5432` 无响应；API 4000、H5 5173、Centrifugo 8000 的请求未成功。本次没有启动服务，也没有连接数据库读取当前记录数。因此没有完成浏览器联调、实时 WebSocket 双用户测试、数据库持久化回归或 Android 真机验收；已有 UI 截图仅用于了解历史页面。

**数据库测试边界：** `test:prisma-store` 有 3 个测试，会直接调用 `PrismaStateStore.save(createSeedState())`。当前 `save()` 会删除并重建业务数据，因此不能对已有开发数据库直接运行。本次未运行它，也未执行 `db:push`、`db:seed` 或剧本导入。后续应先建立独立测试数据库/schema。

## 6. 已确认问题与开发优先级

### P0：建立可信身份、时间和数据一致性

1. **私有接口尚未校验登录身份。** 对 `/api/me/user-aurora` 发出不带 Authorization 的请求，内存 API 返回 HTTP 200，含手机号等私有字段。该接口已去掉 password，但缺少“仅本人读取”的身份边界。实时 token 接口也以客户端传入的 `userId` 为身份来源。
2. **认证仍为开发态，登录响应携带密码字段。** `passwordLogin/register/smsLogin` 返回 `dev-token-*`，短信验证码固定为开发值；密码直接比较和存储。诊断确认账号密码登录的 `user` 响应含 `password`。后续需要统一会话鉴权、密码哈希和响应字段白名单。
3. **客户端能够覆盖业务时间。** 锁座、支付、邀请等接口接受 `nowIso`。诊断将场次配置为明天开放：正常锁座返回 400，传入未来的 `nowIso` 返回 200。应把测试时钟放在服务端注入层，公开业务接口使用可信服务端时间。
4. **事务内保存快照仍不能保证并发业务一致性。** `PrismaStateStore.save()` 虽有 `$transaction`，却会全表 `deleteMany` 再逐条重建；读取发生在该事务之前。多个写请求可能基于旧快照竞争保存，导致数据覆盖或唯一键冲突。RoleLock/Order 的角色与用户占用字段目前是普通索引。应将锁座、支付和关系写入改为记录级原子操作，并配套占用约束与幂等测试。

### P1：修复生命周期与多人通信边界

5. **截止和开场后仍允许新增锁座。** 诊断把拼车截止设置为两小时前、开场设置为一小时前，不传 `nowIso`，锁座仍返回 200。根因是 `computeSessionStatus()` 在拼车截止后仍返回 `carpooling`，`canUserGrab()` 放行该状态。需要明确截止后的报名策略，并补齐开局/结束状态与对应操作。
6. **私信实时链路未闭合。** 发送私信的事件只发布到发送者 `user:*`；诊断中 Aurora 发给 Caden，捕获到的唯一频道是 `user:user-aurora`。`pages/direct-chat/index.vue` 只在加载及自己发送后拉取消息，没有实时订阅或轮询。消息徽标目前只累计群聊与社区回应；好友申请、私信未读需要统一定义和实现。
7. **商家/DM 能力有明显范围缺口。** 已有商家发布与取消、DM 工作台读取接口；完整门店管理、剧本归属/库存、DM 入驻排班、场次编辑改期下架、开局结束和操作审计尚未完整交付。工作台的本店剧本由关联场次推导，新增但尚未开过场次的剧本不等于进入本店库存。
8. **Android 发布与环境配置未准备完整。** 前端 API / WebSocket 地址硬编码为 `127.0.0.1`；手机上的该地址指向手机自身。manifest 的名称/appid 等仍为空，尚需 Android 应用身份、签名与打包配置、权限梳理、真机网络和多端 API 兼容性验收。H5 构建成功不能替代 APK 验收。

### P2：整理体验、代码与工程基线

- 首页仍保留“关注”页签，而对应 computed 直接返回空数组；10 月方案要求移除无真实数据的入口，目前未完整落实。
- `api.selectGrabRole()` 指向不存在的 `/api/orders/:id/select-role`，当前检索未发现调用者，应在接口清理时处理。
- `home/index.vue` 约 1,593 行，`services.ts` 约 1,658 行；后续有针对性地拆分组件与领域模块。前后端领域类型重复维护，也容易产生偏差。
- 当前未发现 CI 配置、根 README、统一浏览器验收脚本或完整数据库迁移流程；轮盘时间测试未接入 npm 脚本。
- `uploads/` 和 `backend-dev.log` 处于未跟踪状态；提交整理时需明确上传资产和日志的归属，避免顺手删除或提交真实数据。

以上动态诊断全部使用独立内存状态和被替换的事件发布函数，没有访问真实用户数据或向 Centrifugo 发消息。临时诊断脚本位于被 Git 忽略的 `.runtime-logs/project-scan-audit-2026-10-11.ts`。

## 7. 文档之间的差异

| 文档 | 与代码核对后的解释 |
| --- | --- |
| `project-context.md` | 最适合快速入口，但 config.json 的用途、实时能力范围与部分完成描述仍需按代码核对 |
| `merchant-handoff.md` | 商家接口、启动和验收说明可复用；其“限制”部分较准确，不能把目标能力当成已完成能力 |
| `database-schema.md` | 31 模型/11 枚举与当前 schema 一致；2026-09-05 的记录数及数据库统计是历史信息，未在本次重新验证 |
| 2026-06-22 初版设计 | JSON 文件持久化、Vitest、无长连接等早期设想已被当前 Prisma/内存适配器、node:test、Centrifugo 取代 |
| 2026-08-11 UI 设计与日志 | 描述午夜深色方向；当前全局颜色已是暖白/玫瑰，不能继续据此覆盖主题 |
| 2026-09-23 首页设计 | 社区优先的历史方案；当前代码已把两条场次和剧本栏放到社区内容之前 |
| 2026-10-10 UI 建议 | 开头仍写“尚未应用”，但代码已落地多处浅色主题和布局；关注入口等细节仍有差距 |
| 多份实施计划 | 未勾选的 checkbox 不代表代码没有实现，也不代表已经验收；应采用本次测试及功能检查作为基线 |

后续需求解释顺序建议：本次会话的明确要求 → 当前代码和实测 → 当前上下文文档 → 对应已确认设计 → 更早的历史方案。涉及业务规则变更时，先明确与哪一版设计相比发生了变化。

## 8. 下一轮开发的执行顺序

1. 建立可复现基线：整理现有未提交成果，记录运行环境，建立独立数据库测试环境和 CI；不把从 HEAD 建的新 worktree 当成当前最新代码。
2. 收紧身份与时间边界：认证、响应字段、私有读取、实时 token、客户端 `nowIso`，补针对性的行为测试。
3. 改造关键业务写入：锁座、支付确认、邀请预留、取消与退款状态，逐步替换全量快照保存，增加真正的并发测试。
4. 补生命周期与通信：截止/开场后的报名边界、DM 开局/结束、私信接收端推送、聊天页订阅和统一未读。
5. 再按产品目标推进商家管理或 Android 内测：环境变量、HTTPS/WSS、manifest/签名、真机验证；真实支付接入时同步补服务端回调、退款和对账。

### 本地快速开发命令

在项目根目录的第一个 PowerShell 窗口，以内存模式启动后端：

```powershell
$env:USE_PRISMA = 'false'
$env:REALTIME_ENABLED = 'false'
npm run dev:backend
```

第二个窗口启动 H5：

```powershell
npm run dev:frontend
```

该模式不持久化数据、没有实时服务，适合页面开发。当前种子场次使用历史日期；验收新的时间流程时，应创建新的内存场次，不能把生产接口接受 `nowIso` 当成正常解决办法。

使用现有数据库模式时，按照 backend README 启动 PostgreSQL 和 Centrifugo，然后运行后端和前端。已有 `.env` 的 `USE_PRISMA=true`；不要为启动项目重新运行种子脚本。外置依赖：

```text
PostgreSQL：E:\JubenSha\services\postgresql\17.10\pgsql
数据库目录：E:\JubenSha\services\postgresql\data
Centrifugo：E:\JubenSha\centrifugo\bin\centrifugo.exe
实时配置：E:\JubenSha\centrifugo\centrifugo.json
```

## 9. 原有文档索引

### 总览和交接

- [项目上下文](project-context.md)
- [商家端交接](merchant-handoff.md)
- [数据库字段说明](database-schema.md)
- [自主迭代日志](autonomous-iteration-log.md)
- [后端运行说明](../apps/backend/README.md)
- [10 月 UI 布局示意](ui-layout-preview-2026-10-10.html)

### 设计文档（13 份）

- [06-22 初版产品](superpowers/specs/2026-06-22-jubensha-app-design.md)
- [07-10 Android 业务闭环](superpowers/specs/2026-07-10-jubensha-android-closed-loop-design.md)
- [07-30 车次与 leader](superpowers/specs/2026-07-30-car-group-leader-design.md)
- [07-31 社区 MVP](superpowers/specs/2026-07-31-community-mvp-design.md)
- [07-31 社区体验](superpowers/specs/2026-07-31-community-experience-design.md)
- [07-31 玩家流程](superpowers/specs/2026-07-31-player-surface-autonomous-design.md)
- [08-11 情感本 UI](superpowers/specs/2026-08-11-emotional-player-ui-design.md)
- [09-02 公开玩家主页](superpowers/specs/2026-09-02-public-player-profile-design.md)
- [09-03 好友与同场社交](superpowers/specs/2026-09-03-friends-design.md)
- [09-03 商家首页与滚轮时间](superpowers/specs/2026-09-03-merchant-home-and-wheel-time-design.md)
- [09-03 场次发现与搜索](superpowers/specs/2026-09-03-player-session-discovery-design.md)
- [09-23 社区发现首页](superpowers/specs/2026-09-23-community-discovery-home-design.md)
- [10-10 社交与组局 UI 建议](superpowers/specs/2026-10-10-social-ui-review-proposal.md)

### 实施计划（16 份）

- [06-22 初版 MVP](superpowers/plans/2026-06-22-jubensha-app-mvp.md)
- [07-10 Android 闭环](superpowers/plans/2026-07-10-jubensha-android-closed-loop-implementation.md)
- [07-10 PostgreSQL 持久化](superpowers/plans/2026-07-10-postgresql-prisma-persistence.md)
- [07-20 剧本库](superpowers/plans/2026-07-20-script-library-mvp.md)
- [07-30 leader 邀请制](superpowers/plans/2026-07-30-car-group-leader-implementation.md)
- [07-31 社区 MVP](superpowers/plans/2026-07-31-community-mvp.md)
- [07-31 社区体验](superpowers/plans/2026-07-31-community-experience.md)
- [07-31 玩家流程](superpowers/plans/2026-07-31-player-surface-autonomous.md)
- [08-11 情感本 UI 改造](superpowers/plans/2026-08-11-emotional-player-ui-redesign.md)
- [09-02 首页两条场次](superpowers/plans/2026-09-02-compact-home-session-entry.md)
- [09-02 玩家主页](superpowers/plans/2026-09-02-public-player-profile.md)
- [09-03 好友](superpowers/plans/2026-09-03-friends.md)
- [09-03 商家首页与滚轮时间](superpowers/plans/2026-09-03-merchant-home-wheel-time.md)
- [09-03 场次发现](superpowers/plans/2026-09-03-player-session-discovery.md)
- [09-23 社区发现首页](superpowers/plans/2026-09-23-community-discovery-home.md)
- [10-10 浅色社交 UI](superpowers/plans/2026-10-10-social-ui-implementation.md)

## 10. 本次产出与保护范围

新增本报告及 Git 忽略目录中的本地诊断脚本；执行构建生成了被忽略的产物。没有修改原有业务源码、配置、历史文档或已存在的未提交成果，没有提交/推送代码，没有重置、迁移或重灌数据库。
