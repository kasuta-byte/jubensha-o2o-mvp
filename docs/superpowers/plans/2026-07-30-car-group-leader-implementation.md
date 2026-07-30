# 抢车车次与 Leader 邀请制 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将固定场次拆为多个独立车次，并实现首位支付者成为 leader、leader 邀请入车、抢车截止转公开拼车的完整业务闭环。

**Architecture:** 保留 `Session` 作为剧本场次聚合根，新增 `CarGroup`、`CarGroupRole` 和 `CarInvitation` 作为车次边界。服务层统一计算车次权限和容量，内存仓库与 Prisma 仓库都保存同一份 `RuntimeState`，前端只消费后端返回的车次操作状态。

**Tech Stack:** Fastify + TypeScript + Zod + Prisma/PostgreSQL；uni-app + Vue 3 + TypeScript + Pinia；Node test runner + Vitest-style UI smoke scripts。

---

### Task 1: 扩展领域类型和种子车次

**Files:**
- Modify: `apps/backend/src/types.ts`
- Modify: `apps/backend/src/seed.ts`
- Test: `apps/backend/tests/service.test.ts`

- [ ] **Step 1: 写失败测试，验证场次会生成多个车次且每车复制剧本角色**

在 `service.test.ts` 增加测试：使用一个至少有 3 个角色的剧本发布 `carCount: 2` 场次，断言返回的 `carGroups.length === 2`、车次编号为 1 和 2、每个车次角色数等于剧本角色数，且两个车次角色 ID 不重复。

- [ ] **Step 2: 运行后端服务测试确认按预期失败**

运行：`npm --prefix apps/backend run test:service`

预期：测试失败，原因是 `PublishSessionInput` 没有 `carCount`，`RuntimeState` 没有车次集合。

- [ ] **Step 3: 增加最小领域类型**

在 `types.ts` 增加：

```ts
export type CarGroupStatus = "grabbing" | "private_inviting" | "carpooling" | "formed" | "cancelled";
export type InvitationStatus = "pending" | "accepted" | "fulfilled" | "rejected" | "revoked";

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
```

给 `PublishSessionInput` 增加 `carCount: number`，给 `Order` 增加 `carGroupId`，给 `RuntimeState` 增加 `carGroups` 和 `invitations`。

- [ ] **Step 4: 用种子状态提供兼容数据**

给每个种子场次生成一个车次，复制该场次 `roles` 的角色定义；旧场次的 `Session.roles` 暂时保留用于兼容读取。`createSeedState()` 返回空邀请集合。

- [ ] **Step 5: 运行服务测试确认类型和种子逻辑通过**

运行：`npm --prefix apps/backend run test:service`

预期：Task 1 新增测试通过，已有服务测试继续通过。

- [ ] **Step 6: 提交领域类型变更**

```powershell
git add apps/backend/src/types.ts apps/backend/src/seed.ts apps/backend/tests/service.test.ts
git commit -m "feat: add car group domain types"
```

### Task 2: 接入 Prisma/PostgreSQL 持久化

**Files:**
- Modify: `apps/backend/prisma/schema.prisma`
- Modify: `apps/backend/src/prisma-store.ts`
- Modify: `apps/backend/src/seed.ts`
- Test: `apps/backend/tests/store.test.ts`

- [ ] **Step 1: 写失败持久化 round-trip 测试**

在 `store.test.ts` 构造带两个车次、一个邀请和一个带 `carGroupId` 订单的运行状态，经过仓库 `save` 和 `load` 后断言车次、角色、邀请状态和订单归属保持一致。测试使用现有内存仓库的结构校验，Prisma 仓库增加可运行时跳过数据库连接的映射测试或使用现有测试数据库环境。

- [ ] **Step 2: 运行测试确认缺字段失败**

运行：`npm --prefix apps/backend run test:store`

预期：类型或映射断言失败，暴露 Prisma schema 和状态映射缺口。

- [ ] **Step 3: 增加 Prisma 模型和关联**

在 `schema.prisma` 增加 `CarGroupStatus`、`InvitationStatus` 枚举以及 `CarGroup`、`CarGroupRole`、`CarInvitation` 模型；`Order` 增加 `carGroupId` 和 `carGroup` 关系；`RoleLock` 改为关联车次角色所需的索引字段，同时保留现有 session 查询兼容字段。为车次、邀请和有效订单添加唯一约束及查询索引。

- [ ] **Step 4: 更新 PrismaStateStore 的 load/save**

`load()` 并行加载车次、车次角色和邀请，并把它们映射到 `RuntimeState`；`save()` 在事务中先删除车次角色、邀请和车次，再按车次、角色、订单和邀请的外键顺序创建。旧场次没有车次时在 load 结果中生成兼容车次，避免旧数据库数据导致首页空白。

- [ ] **Step 5: 生成客户端并运行 schema 校验**

运行：

```powershell
npm --prefix apps/backend run prisma:generate
npm --prefix apps/backend run prisma:validate
npm --prefix apps/backend run build
```

预期：Prisma client 生成成功、schema valid、TypeScript build 通过。

- [ ] **Step 6: 提交持久化变更**

```powershell
git add apps/backend/prisma/schema.prisma apps/backend/src/prisma-store.ts apps/backend/src/seed.ts apps/backend/tests/store.test.ts apps/backend/package-lock.json
git commit -m "feat: persist car groups and invitations"
```

### Task 3: 实现车次状态、容量和 leader 邀请业务

**Files:**
- Modify: `apps/backend/src/services.ts`
- Modify: `apps/backend/src/types.ts`
- Test: `apps/backend/tests/service.test.ts`

- [ ] **Step 1: 写失败服务测试覆盖完整车次闭环**

新增独立测试组，固定 `nowIso` 以避免时间抖动，覆盖以下行为：

```ts
test("first paid player becomes leader and uninvited player cannot join private car", async () => {
  // publish carCount: 2, lock/pay car 1 as Aurora
  // assert car 1 leaderUserId === "user-aurora"
  // assert Nova lock on car 1 throws private-car error
});

test("leader invitation reserves capacity and accepted invite can pay one role", async () => {
  // invite Nova, assert remaining capacity decreases immediately
  // accept invitation, assert selecting a role without accepted invite is rejected
  // pay selected role, assert invitation becomes fulfilled and capacity is counted once
});

test("car becomes public carpool after grab deadline without affecting another car", async () => {
  // leave car 1 incomplete, advance nowIso beyond grabEndsAt
  // assert car 1 is carpooling and an uninvited player can pay
  // assert car 2 remains independently available
});

test("unfilled car can be cancelled after carpool deadline", async () => {
  // advance beyond carpoolEndsAt, cancel as merchant or DM
  // assert car status cancelled, pending orders cancelled, paid orders refund_pending
});
```

- [ ] **Step 2: 运行测试确认行为缺失**

运行：`npm --prefix apps/backend run test:service`

预期：新增测试失败，失败点分别对应车次生成、leader 权限、邀请 API/service 方法和时间状态刷新。

- [ ] **Step 3: 实现车次创建和状态刷新**

在 `publishSession()` 中校验 `carCount` 为正整数，从脚本角色生成每个 `CarGroupRole`；增加 `computeCarGroupStatus()`、`getCarGroupOccupancy()` 和 `toCarGroupView()`，容量统计按有效订单与邀请用户去重。场次读取和订单动作前刷新车次状态，抢车截止未满转 `carpooling`，满员转 `formed`。

- [ ] **Step 4: 将锁座改为车次锁座**

让 `lockRole()` 接收 `carGroupId` 和车次角色 ID，校验场次归属、当前车次状态、VIP 权限、邀请 accepted 权限、同车次用户唯一性和角色唯一性。只允许公开拼车阶段的未受邀用户绕过邀请校验。

- [ ] **Step 5: 在支付成功时设置 leader 和邀请完成状态**

`payOrder()` 在事务边界内确认订单仍属于车次；若 `leaderUserId` 为空则写入当前用户并切换 `private_inviting`。如果订单来自 accepted 邀请，将邀请写为 `fulfilled` 并关联 `orderId`。支付后继续创建现有场次群聊成员。

- [ ] **Step 6: 增加邀请 service 方法**

实现 `createInvitation()`、`listCarGroupInvitations()`、`acceptInvitation()`、`rejectInvitation()`、`revokeInvitation()`。发送邀请仅允许 leader，立即检查并占用容量；接受邀请只改变权限，不创建订单；拒绝和撤回 pending 邀请释放预留。

- [ ] **Step 7: 运行服务测试确认完整闭环通过**

运行：`npm --prefix apps/backend run test:service`

预期：新增车次测试和已有 VIP、锁座、支付、取消测试全部通过。

- [ ] **Step 8: 提交核心业务变更**

```powershell
git add apps/backend/src/services.ts apps/backend/src/types.ts apps/backend/tests/service.test.ts
git commit -m "feat: enforce car leader invitation flow"
```

### Task 4: 暴露车次和邀请 REST API

**Files:**
- Modify: `apps/backend/src/app.ts`
- Modify: `apps/backend/src/services.ts`
- Test: `apps/backend/tests/app.test.ts`

- [ ] **Step 1: 写失败 HTTP 测试**

在 `app.test.ts` 增加 HTTP 测试：发布场次传 `carCount` 返回车次；首位用户支付后读取车次能看到 leader；leader 邀请、玩家接受、玩家选角支付依次返回正确状态；非 leader 邀请和未接受邀请锁座返回 400；抢车截止后未邀请玩家能成功创建订单。

- [ ] **Step 2: 运行 app 测试确认路由不存在或 schema 拒绝**

运行：`npm --prefix apps/backend run test -- app.test.ts`

预期：新测试失败，记录缺失路由或请求 schema 错误。

- [ ] **Step 3: 更新发布场次 schema 和响应**

在发布路由 zod schema 增加 `carCount: z.number().int().positive()`；GET session/order session 响应返回车次视图；订单创建请求要求 `carGroupId` 和车次角色 ID。

- [ ] **Step 4: 新增邀请和车次路由**

新增：

```text
POST /api/car-groups/:id/invitations
GET  /api/car-groups/:id/invitations
POST /api/invitations/:id/accept
POST /api/invitations/:id/reject
DELETE /api/invitations/:id
POST /api/car-groups/:id/cancel
```

所有路由调用 service 层权限校验，并把业务错误转成已有 `{ error }` 400 响应。

- [ ] **Step 5: 运行全后端测试和 build**

运行：

```powershell
npm --prefix apps/backend run test
npm --prefix apps/backend run build
```

预期：所有后端测试通过，build 无 TypeScript 错误。

- [ ] **Step 6: 提交 API 变更**

```powershell
git add apps/backend/src/app.ts apps/backend/tests/app.test.ts
git commit -m "feat: expose car group invitation APIs"
```

### Task 5: 更新前端类型和 API 客户端

**Files:**
- Modify: `apps/frontend/src/types.ts`
- Modify: `apps/frontend/src/lib/api.ts`
- Test: `apps/frontend/scripts/check-car-group-ui.cjs`
- Modify: `apps/frontend/package.json`

- [ ] **Step 1: 写失败 UI smoke checks**

新增脚本读取真实页面源码，断言车次类型、`carCount` 请求字段、车次选择、邀请接受、leader 邀请和公开拼车文案尚不存在时失败。

- [ ] **Step 2: 实现前端数据类型**

增加 `CarGroupCard`、`CarInvitationRecord`、`CreateInvitationPayload`、`SessionCard.carGroups` 和 `OrderRecord.carGroupId`，确保状态和 API 响应不使用 `any`。

- [ ] **Step 3: 增加 API 方法**

在 `api.ts` 增加 `createInvitation`、`listCarGroupInvitations`、`acceptInvitation`、`rejectInvitation`、`revokeInvitation`、`cancelCarGroup`，并修改 `createOrder` 和 `publishSession` 发送车次字段。

- [ ] **Step 4: 运行类型检查和 smoke check 验证客户端层**

运行：`npm --prefix apps/frontend run type-check` 和 `npm --prefix apps/frontend run test:car-group-ui`。

预期：新增检查在页面尚未更新前保持失败，类型错误按预期暴露后由后续页面任务消除。

### Task 6: 更新商家发布页和用户车次选择页

**Files:**
- Modify: `apps/frontend/src/pages/merchant/session-create.vue`
- Modify: `apps/frontend/src/pages/home/index.vue`
- Modify: `apps/frontend/src/pages/order/index.vue`
- Modify: `apps/frontend/src/pages.json`
- Test: `apps/frontend/scripts/check-car-group-ui.cjs`

- [ ] **Step 1: 更新商家发布表单**

增加 `carCount` 数字输入，选择剧本后显示角色数和总座位预览；提交时发送 `carCount`。默认值为 1，不能提交 0 或负数。

- [ ] **Step 2: 更新首页场次卡片**

渲染 `carGroups` 列表，显示车次编号、人数、leader/私有状态和剩余角色；`private_inviting` 车次只显示不可直接进入提示，`carpooling` 车次显示公开补位按钮。

- [ ] **Step 3: 更新订单页为先选车次后选角色**

抢车场和拼车场都先选择可操作车次，再使用对应车次角色；未接受邀请的私有车次显示阻断提示。提交订单必须带 `carGroupId` 和车次角色 ID，页面显示 leader 制度和状态变化。

- [ ] **Step 4: 运行前端 UI 检查和 type-check**

运行：`npm --prefix apps/frontend run test:car-group-ui`、`npm --prefix apps/frontend run type-check`。

预期：新增 UI 检查通过，既有 auth、商家发布、首页入口和剧本库检查继续通过。

### Task 7: 增加 leader 管理和邀请接受界面

**Files:**
- Modify: `apps/frontend/src/pages/profile/index.vue`
- Modify: `apps/frontend/src/pages/messages/index.vue`
- Create: `apps/frontend/src/pages/car-group/index.vue`
- Modify: `apps/frontend/src/pages.json`
- Test: `apps/frontend/scripts/check-car-group-ui.cjs`

- [ ] **Step 1: 在“我的”增加我的车次入口**

订单或车次列表识别当前用户为 `leaderUserId` 时显示管理入口，展示预留人数和剩余角色，并进入车次详情。

- [ ] **Step 2: 实现车次详情和 leader 邀请操作**

新页面加载车次详情和可邀请玩家；leader 可发送邀请、撤回 pending 邀请，非 leader 只读。每次操作后刷新车次数据。

- [ ] **Step 3: 在消息页增加邀请列表**

加载当前用户待处理邀请，显示场次、车次编号、leader 和预留状态；接受后跳转车次详情并允许选角支付，拒绝后刷新列表。

- [ ] **Step 4: 运行前端完整检查**

运行：

```powershell
npm --prefix apps/frontend run test:auth-ui
npm --prefix apps/frontend run test:merchant-publish-ui
npm --prefix apps/frontend run test:home-session-entry-ui
npm --prefix apps/frontend run test:script-library-ui
npm --prefix apps/frontend run test:car-group-ui
npm --prefix apps/frontend run type-check
```

### Task 8: 集成验证和前端构建

**Files:**
- Modify: `docs/superpowers/plans/2026-07-30-car-group-leader-implementation.md`
- Test: `apps/backend/tests/service.test.ts`, `apps/backend/tests/app.test.ts`, `apps/frontend/scripts/check-car-group-ui.cjs`

- [ ] **Step 1: 运行后端完整验证**

运行：`npm --prefix apps/backend run test`、`npm --prefix apps/backend run build`。

- [ ] **Step 2: 运行前端完整验证**

运行：`npm --prefix apps/frontend run type-check`、`npm --prefix apps/frontend run build:h5`，确认 uni-app H5 编译成功。

- [ ] **Step 3: 用 HTTP 流程验证多用户闭环**

启动 backend，使用商家账号发布 2 车次场次；用三个玩家账号分别验证首位 leader、未受邀拦截、邀请接受、选角支付、抢车截止转拼车和车次独立满员。记录每个响应的车次状态、leader、剩余座位和订单状态。

- [ ] **Step 4: 更新计划勾选状态并提交验证记录**

在本计划中勾选实际完成步骤，提交最终改动：

```powershell
git add apps docs/superpowers/plans/2026-07-30-car-group-leader-implementation.md
git commit -m "feat: complete car group leader flow"
```
