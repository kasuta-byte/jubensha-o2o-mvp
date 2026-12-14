# 剧本杀平台商家端开发交接文档

本文档用于将当前项目中的商家端功能交接给独立开发者。内容以当前代码和数据库结构为准，适用于本地开发、功能联调和初版验收。

## 1. 项目概况

### 1.1 项目定位

这是一个面向情感本玩家的剧本杀抢车、拼车和社区平台。当前初版将玩家、商家和 DM 三类角色放在同一个 App 中，通过登录用户的角色分支显示不同页面。

当前目标是先跑通以下业务闭环：

```text
商家发布场次 -> 玩家查看场次 -> VIP/公开抢车 -> 选择剧本角色
-> leader 邀请好友 -> 抢车结束后拼车 -> 支付模拟完成 -> 群聊/场次管理
```

### 1.2 代码仓库

- GitHub：`https://github.com/kasuta-byte/jubensha-o2o-mvp`
- 本地项目：`C:\Users\Developer\Documents\jubensha project`
- 默认分支和提交策略由项目负责人统一管理。
- 当前工作区包含较多未提交的历史开发变更，接手前应先查看 `git status` 和最近提交记录。

### 1.3 技术栈

| 模块 | 技术 |
| --- | --- |
| 前端 | uni-app、Vue 3、TypeScript、Pinia |
| H5 构建 | Vite、uni CLI |
| Android 目标 | uni-app App 端，后续通过 HBuilderX 或云打包生成 APK |
| 后端 | Fastify 4、TypeScript |
| 数据库 | PostgreSQL |
| ORM | Prisma 5 |
| 实时通信 | Centrifugo、`centrifuge` 客户端 |
| 数据校验 | Zod |

## 2. 目录结构

```text
项目根目录/
├─ apps/
│  ├─ frontend/                 uni-app 前端
│  │  ├─ src/pages/home/        玩家首页/商家工作台分流
│  │  ├─ src/pages/merchant/    商家发布剧本、发布场次
│  │  ├─ src/pages/order/       抢座、锁定角色、模拟支付
│  │  ├─ src/pages/car-group/   车次管理和邀请好友
│  │  ├─ src/pages/chat/        场次群聊
│  │  ├─ src/stores/app.ts      登录用户和当前角色
│  │  ├─ src/lib/api.ts         前端 API 封装
│  │  └─ src/types.ts           前端类型
│  └─ backend/                  Fastify 后端
│     ├─ src/app.ts             HTTP 路由
│     ├─ src/services.ts        核心业务服务和权限判断
│     ├─ src/types.ts           后端领域类型
│     ├─ src/prisma-store.ts    PostgreSQL/Prisma 持久化
│     ├─ src/seed.ts            内存模式种子数据
│     ├─ src/prisma-seed.ts     PostgreSQL 种子脚本
│     └─ prisma/schema.prisma   数据库模型
├─ docs/
│  ├─ database-schema.md        完整数据库字段说明
│  └─ merchant-handoff.md       本交接文档
└─ package.json
```

## 3. 商家账号和权限

### 3.1 当前角色

用户的角色保存在 `User.roles` 和 `User.activeRole` 中：

- `player`：玩家
- `merchant`：商家
- `dm`：DM

商家相关操作不能只依赖前端按钮隐藏。后端服务会检查：

- 当前用户是否包含 `merchant` 角色。
- 当前用户是否关联 `merchantId`。
- 当前门店是否属于该商家。
- 当前场次是否属于该商家。
- 当前操作是否为该场次关联的商家或 DM。

主要权限判断位于：

`apps/backend/src/services.ts`

### 3.2 商家首页

页面文件：

`apps/frontend/src/pages/home/index.vue`

当登录用户拥有 `merchant` 角色时，首页显示商家工作台；玩家账号仍显示玩家首页。底部导航名称暂时不变，商家登录后直接从“首页”进入工作台。

商家首页当前展示：

- 店铺名称和经营数据。
- 本店剧本。
- 本店 DM。
- 正在进行的场次。
- 尚未开始的场次。
- 已报名人数和剩余人数。
- 发布场次入口。
- 添加剧本入口。
- 车次管理入口。

### 3.3 商家当前能做什么

- 发布抢车场次或拼车场次。
- 选择本店剧本、门店和 DM。
- 设置场次标题、价格、开场时间和抢车时间窗口。
- 设置车次数量。
- 为场次配置角色和角色简介。
- 开启 VIP 首轮抢车。
- 设置 VIP 用户或场次白名单。
- 查看报名订单和车次。
- 在符合条件时取消场次或未满车次。
- 添加剧本及剧本角色。

当前尚未完整实现的商家能力见本文档第 11 节。

## 4. 商家端页面

| 页面 | 文件 | 用途 |
| --- | --- | --- |
| 商家首页 | `apps/frontend/src/pages/home/index.vue` | 商家工作台和场次概览 |
| 发布场次 | `apps/frontend/src/pages/merchant/session-create.vue` | 创建抢车/拼车场次 |
| 添加剧本 | `apps/frontend/src/pages/merchant/script-create.vue` | 新增剧本和角色 |
| 订单/抢座 | `apps/frontend/src/pages/order/index.vue` | 玩家选角色、锁座、模拟支付 |
| 车次管理 | `apps/frontend/src/pages/car-group/index.vue` | leader、邀请、拼车、取消 |
| 场次群聊 | `apps/frontend/src/pages/chat/index.vue` | 场次成员群聊 |
| 登录 | `apps/frontend/src/pages/login/index.vue` | 账号密码、短信测试登录、注册 |

发布场次使用 `picker-view` 实现滚轮式日期和时间选择，公共逻辑位于：

`apps/frontend/src/lib/wheel-time.ts`

## 5. 商家业务规则

### 5.1 发布场次

场次发布接口要求至少配置 2 个角色，当前最多 12 个角色；车次数量最多 20 辆。

时间必须满足：

```text
公开抢车开始 < 抢车结束 < 拼车截止 < 场次开始
```

场次开始时间至少晚于当前时间 15 分钟。后端会再次校验时间，前端校验不能代替后端校验。

### 5.2 VIP 抢车

- VIP 首轮只对商家 VIP 或本场白名单用户开放。
- 商家 VIP 记录位于 `MerchantVip`。
- 本场白名单位于 `SessionWhitelist`。
- VIP 首轮结束后，场次进入公开抢车阶段。
- 普通用户在 VIP 阶段不能锁定角色。

### 5.3 leader 和车次

- 玩家在抢车阶段进入某车次后，成为该车次 leader。
- leader 产生后，其他玩家不能直接进入该车次。
- 只有 leader 可以邀请好友进入该车次。
- 当前版本限制：被邀请人必须已经是 leader 的好友。
- 抢车截止后，未满车次转入公开拼车。
- 拼车截止后仍未满的车次，可以由商家或该场次 DM 取消。
- 已满车次不能被取消。

相关服务逻辑位于：

`apps/backend/src/services.ts`

## 6. 商家端接口

基础后端地址：`http://127.0.0.1:4000`

当前接口使用请求体中的 `userId` 或 `operatorUserId` 识别开发态用户，正式环境不能继续依赖这种方式，应改为 JWT 或其他服务端鉴权。详细路由定义位于：

`apps/backend/src/app.ts`

### 6.1 工作台

```http
GET /api/workbench/merchant?userId={userId}
```

返回当前商家自己的：

- 商家信息。
- 门店。
- 本店剧本。
- 本店 DM。
- 场次。
- 报名订单。
- 可选玩家。
- 商家 VIP 用户。

```http
GET /api/workbench/dm?userId={userId}
```

返回 DM 可管理的场次工作台数据。

### 6.2 发布场次

```http
POST /api/workbench/merchant/sessions
Content-Type: application/json
```

请求示例：

```json
{
  "operatorUserId": "user-merchant",
  "type": "grab",
  "scriptId": "script-example",
  "storeId": "store-mist",
  "dmId": "dm-river",
  "title": "情感专场",
  "startsAt": "2030-07-12T20:00:00+08:00",
  "price": 298,
  "vipEnabled": true,
  "vipWindowStartsAt": "2030-07-12T10:00:00+08:00",
  "publicWindowStartsAt": "2030-07-12T11:00:00+08:00",
  "grabEndsAt": "2030-07-12T17:00:00+08:00",
  "carpoolEndsAt": "2030-07-12T19:00:00+08:00",
  "carCount": 2,
  "whitelistUserIds": ["user-nova"],
  "roles": [
    { "name": "角色 A", "summary": "角色简介" },
    { "name": "角色 B", "summary": "角色简介" }
  ]
}
```

### 6.3 添加剧本

```http
POST /api/workbench/merchant/scripts
Content-Type: application/json
```

主要请求字段：

```json
{
  "operatorUserId": "user-merchant",
  "title": "剧本名称",
  "cover": "封面地址",
  "type": "情感",
  "subType": "沉浸",
  "publisher": "发行方",
  "releaseDate": "2026-09-11",
  "intro": "简介",
  "detail": "详细介绍",
  "relationshipMap": "人物关系说明",
  "characters": [
    { "name": "角色 A", "summary": "角色简介" },
    { "name": "角色 B", "summary": "角色简介" }
  ]
}
```

### 6.4 场次和车次管理

```http
POST /api/sessions/{sessionId}/cancel
Body: { "operatorUserId": "user-merchant" }
```

```http
POST /api/car-groups/{carGroupId}/cancel
Body: { "operatorUserId": "user-merchant", "nowIso": "..." }
```

```http
GET /api/orders/session/{sessionId}
```

车次邀请相关接口：

```http
GET  /api/car-groups/{carGroupId}/candidates
POST /api/car-groups/{carGroupId}/invitations
GET  /api/invitations?userId={userId}
POST /api/invitations/{invitationId}/accept
POST /api/invitations/{invitationId}/reject
```

## 7. 数据库核心表

数据库 schema 文件：

`apps/backend/prisma/schema.prisma`

完整字段说明：

`docs/database-schema.md`

商家端重点关注以下表：

| 表 | 用途 |
| --- | --- |
| `User` | 用户、角色、商家关联和用户偏好 |
| `Merchant` | 商家主体和负责人 |
| `MerchantVip` | 商家 VIP 用户关系 |
| `Store` | 门店信息 |
| `Script` | 剧本信息和角色 JSON |
| `DmProfile` | DM 资料和所属门店 |
| `Session` | 场次、时间窗口、价格、状态 |
| `SessionRole` | 场次可选角色 |
| `SessionWhitelist` | 本场 VIP 白名单 |
| `CarGroup` | 车次、容量、leader 和状态 |
| `CarGroupRole` | 车次内角色 |
| `RoleLock` | 角色锁定记录 |
| `Order` | 报名和模拟支付订单 |
| `CarInvitation` | leader 发出的好友邀请 |
| `ChatThread` | 场次群聊 |
| `ChatMember` | 群聊成员和身份模式 |
| `ChatMessage` | 群聊消息 |

商家数据关联关系：

```text
User.merchantId
    -> Merchant
        -> Store
        -> Session
        -> MerchantVip

Session
    -> Script
    -> Store
    -> DmProfile
    -> SessionRole
    -> SessionWhitelist
    -> CarGroup
    -> Order
```

删除商家、门店或场次前必须确认级联删除行为。当前 schema 中部分关联使用 `onDelete: Cascade`，不建议在生产环境直接执行删除操作。

## 8. 本地开发环境

### 8.1 服务地址

| 服务 | 地址 |
| --- | --- |
| 前端 H5 | `http://localhost:5173` |
| 后端 API | `http://127.0.0.1:4000` |
| PostgreSQL | `127.0.0.1:5432` |
| Centrifugo | `127.0.0.1:8000` |

### 8.2 本机依赖位置

依赖安装在 E 盘，不要将其移动到 C 盘：

```text
PostgreSQL 程序：E:\JubenSha\services\postgresql\17.10\pgsql
PostgreSQL 数据：E:\JubenSha\services\postgresql\data
Centrifugo 程序：E:\JubenSha\centrifugo\bin\centrifugo.exe
Centrifugo 配置：E:\JubenSha\centrifugo\centrifugo.json
```

### 8.3 环境变量

文件：`apps/backend/.env`

本地示例：

```env
USE_PRISMA=true
DATABASE_URL="postgresql://jubensha:jubensha@127.0.0.1:5432/jubensha?schema=public"
PORT=4000
REALTIME_ENABLED=true
CENTRIFUGO_URL="http://127.0.0.1:8000"
CENTRIFUGO_API_KEY="replace-with-your-own-random-secret"
CENTRIFUGO_JWT_SECRET="replace-with-your-own-random-secret"
```

`.env` 不要提交到 GitHub。对外共享时只提供 `.env.example`，真实密码和密钥通过安全渠道单独传递。

### 8.4 启动 PostgreSQL

```powershell
& 'E:\JubenSha\services\postgresql\17.10\pgsql\bin\pg_ctl.exe' start `
  -D 'E:\JubenSha\services\postgresql\data' `
  -l 'E:\JubenSha\services\postgresql\postgresql.log' `
  -o '-p 5432'
```

检查：

```powershell
& 'E:\JubenSha\services\postgresql\17.10\pgsql\bin\pg_isready.exe' -h 127.0.0.1 -p 5432
```

### 8.5 初始化数据库

```powershell
cd 'C:\Users\Developer\Documents\jubensha project'

npm --prefix apps/backend install
npm --prefix apps/frontend install
npm --prefix apps/backend run prisma:generate
npm --prefix apps/backend run db:push
npm --prefix apps/backend run db:seed
```

注意：`db:seed` 会写入当前初版演示数据。接手开发者如果已经有自己的数据库，应先备份，再决定是否执行该命令。

### 8.6 启动项目

启动后端：

```powershell
npm run dev:backend
```

启动前端：

```powershell
npm run dev:frontend
```

也可以在两个终端中分别执行：

```powershell
npm --prefix apps/backend run dev
npm --prefix apps/frontend run dev:h5
```

## 9. 开发测试账号

以下账号仅用于本地开发，不可用于生产：

| 账号 | 密码 | 类型 | 说明 |
| --- | --- | --- | --- |
| `merchant` | `123456` | 商家 | `user-merchant`，商家 ID 为 `merchant-mist` |
| `aurora` | `123456` | 玩家/VIP | 商家 VIP 演示用户 |
| `caden` | `123456` | 普通玩家 | 用于验证普通用户抢车限制 |
| `nova` | `123456` | 普通玩家 | 演示场次白名单用户 |
| `dmriver` | `123456` | DM | `dm-river`，用于场次管理验证 |

示例门店：`store-mist`

本地演示环境使用开发态登录 token，当前不是生产级认证。测试密码也为明文种子数据，正式环境必须改为密码哈希，并接入正式身份认证。

## 10. 验收流程

### 10.1 商家发布场次

1. 使用 `merchant / 123456` 登录。
2. 确认首页显示商家工作台，而不是玩家场次列表。
3. 点击“发布场次”。
4. 选择抢车或拼车类型。
5. 选择剧本、门店和 DM。
6. 配置至少 2 个角色。
7. 设置时间滚轮，并确认时间顺序合法。
8. 设置车次数量和价格。
9. 开启 VIP 首轮并选择白名单用户。
10. 发布后返回商家首页，确认新场次出现在场次列表。

### 10.2 多用户抢车和拼车

1. 使用 `aurora` 登录，验证 VIP 阶段可以进入。
2. 使用 `caden` 登录，验证 VIP 阶段不能进入。
3. 使用 `nova` 登录，验证场次白名单可以进入。
4. 确认玩家选择的是该场次实际剩余角色。
5. 验证抢到车的玩家成为 leader。
6. 使用 leader 账号打开车次管理。
7. 确认只能邀请已经成为好友的玩家。
8. 将时间推进到抢车结束，确认未满车次进入拼车。
9. 使用其他普通玩家进入拼车车次。
10. 将时间推进到拼车截止，确认未满车次可以由商家或 DM 取消。
11. 检查订单、车次状态、邀请状态和群聊成员是否一致。

### 10.3 自动化验证

```powershell
cd 'C:\Users\Developer\Documents\jubensha project'

npm --prefix apps/backend run prisma:validate
npm --prefix apps/backend run test
npm --prefix apps/backend run test:prisma-store
npm run type-check:frontend
npm run build:frontend
```

前端还提供多个 UI 冒烟测试，例如：

```powershell
npm --prefix apps/frontend run test:merchant-publish-ui
npm --prefix apps/frontend run test:home-session-entry-ui
npm --prefix apps/frontend run test:car-group-ui
```

## 11. 当前限制和后续工作

以下内容不要在交接时误写成“已经完成”：

- 当前没有真实微信支付或支付宝支付，只有模拟支付流程。
- 当前登录和接口识别主要依赖开发态 token、`userId` 或 `operatorUserId`。
- 尚未接入完整 JWT、刷新 token、密码哈希和服务端会话校验。
- 商家端还没有完整的门店新增、编辑、删除后台。
- DM 管理目前主要依赖已有 DM 数据，尚未形成完整的 DM 入驻和排班模块。
- 剧本表当前没有明确的商家归属字段；商家工作台通过门店关联场次筛选可见剧本，后续应补充正式归属关系。
- 尚未完整支持场次编辑、改期、下架和操作审计。
- 当前数据结构中部分剧本角色、评价和门店评价仍使用 JSON 字段。
- 生产环境应使用 Prisma migration 管理 schema，不应长期依赖 `prisma db push`。
- Centrifugo 当前为单节点本地配置，多节点部署时需要 Redis 或其他共享引擎。
- 需要补充生产环境的日志、限流、接口鉴权、权限审计和敏感数据保护。

## 12. 交接给开发者时不要直接发送的内容

- `apps/backend/.env` 原文件。
- PostgreSQL 真实用户名和密码。
- Centrifugo API key 和 JWT secret。
- 生产数据库连接串。
- 生产服务器 SSH 密钥、云平台密钥和 GitHub Personal Access Token。
- 真实用户数据和真实订单数据。

建议交接方式：先发送仓库地址、本文档、`.env.example` 和本地测试账号；需要连接共享开发环境时，再通过密码管理器或其他安全渠道发送临时凭据。

## 13. 接手后的第一步

开发者拿到项目后，建议按以下顺序操作：

1. 克隆仓库并检查 `git status`。
2. 阅读本文档和 `docs/database-schema.md`。
3. 启动 PostgreSQL、Centrifugo、后端和前端。
4. 使用 `merchant` 账号打开商家首页。
5. 完成一次发布场次和多用户抢车验收。
6. 再开始修改商家端代码。
7. 每次修改后运行后端测试、前端类型检查和商家端 UI 冒烟测试。

商家端后续独立开发的优先级建议为：正式鉴权、场次编辑/下架、门店管理、DM 排班、剧本归属、真实支付、操作审计和生产部署。
