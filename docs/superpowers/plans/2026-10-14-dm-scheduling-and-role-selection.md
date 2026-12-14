# DM Scheduling and Role Selection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 商家配置 DM 剧本演绎角色及月度排班，玩家按车次锁定 DM，支付确认，防止冲突。本轮不实现批量发布。

**Architecture:** 新增独立 DM 排班领域模块，通过 JubenService 接入现有锁座/支付流程。StateStore 增加原子 mutate 边界，Prisma 在同一事务中锁定、读取和保存状态，并对 DM 预订增加排斥约束。前端沿用现有风格，新增商家配置页，扩展单场发布与下单页。

**Tech Stack:** TypeScript、node:test/tsx、Fastify/Zod、Prisma 5/PostgreSQL、Vue 3/uni-app。

执行位置：当前工作区的新分支 `codex/dm-scheduling-role-selection`。这里包含既有未提交功能；另开仅基于 HEAD 的工作树会丢失这些开发依赖。本轮保留现有修改，不提交或回滚用户的既有文件。

## 共享契约

领域类型位于后端 `src/types.ts`：

```ts
type DmSlot = "noon" | "evening";
interface DmScriptConfig {
  id: string; merchantId: string; scriptId: string; durationMinutes: number;
  roles: Array<{ id: string; name: string; summary: string }>;
  capabilities: Array<{ dmId: string; roleIds: string[] }>;
}
interface DmMonthlyPlan {
  id: string; dmId: string; month: string; maxBookings: number;
  days: Array<{ date: string; slots: DmSlot[] }>;
}
interface DmBooking {
  id: string; dmId: string; carGroupId: string; orderId: string;
  dmRoleId: string; roleName: string; roleSummary: string;
  startsAt: string; endsAt: string;
  status: "held" | "confirmed" | "released"; expiresAt?: string;
}
```

Store 新增可选 `noonStartsAt/eveningStartsAt`；Session 的 dmId 改为可选，新增 `dmSelectionMode?: "fixed" | "leader"`、`dmCandidateIds?: string[]`、`durationMinutes?: number`、`slot?: DmSlot`、`endsAt?: string`。RuntimeState 增加三个数组：dmScriptConfigs、dmMonthlyPlans、dmBookings。

候选响应：`{ startsAt, endsAt, durationMinutes, candidates: [{dmId,name,avatar,roles:[{id,name,summary}],available,reason?,monthlyUsed,maxBookings}] }`。

JubenService 方法契约：

```ts
getDmSettings(userId: string)
saveDmStoreSettings(input: {operatorUserId:string;storeId:string;noonStartsAt:string;eveningStartsAt:string})
saveDmScriptConfig(input: {operatorUserId:string;scriptId:string;durationMinutes:number;roles:Array<{id:string;name:string;summary:string}>;capabilities:Array<{dmId:string;roleIds:string[]}>})
saveDmMonthlyPlan(input: {operatorUserId:string;dmId:string;month:string;maxBookings:number;days:Array<{date:string;slots:DmSlot[]}>})
getMerchantDmAvailability(input: {operatorUserId:string;scriptId:string;storeId:string;date:string;slot:DmSlot})
getCarDmOptions(carGroupId:string,userId:string)
```

CarGroupView 增加 `dmBooking?: DmBooking & {dmName:string}`。PublishSessionInput / frontend payload 支持 mode、date、slot、候选池，legacy dmId/startsAt 保留。新领车锁请求增加 dmId/dmRoleId；跟车玩家不提交这些字段。

## Task 1：原子状态修改与并发测试

Files: `apps/backend/src/store.ts`, `src/prisma-store.ts`, `src/app.ts`, `tests/store.test.ts`。

- [x] 添加并运行失败行为测试：两个并发 mutate 不能丢失彼此修改，失败回调不写入状态。

```ts
await Promise.all([store.mutate(s => {s.users[0].level += 1;}), store.mutate(s => {s.users[0].level += 1;})]);
assert.equal((await store.load()).users[0].level, originalLevel + 2);
```

- [x] 实现 `mutate<T>(action:(state:RuntimeState)=>T|Promise<T>):Promise<T>`；内存串行队列；Prisma advisory transaction lock 后在事务内 load/action/save。
- [x] 将 runService 接入 mutate；保留测试覆盖用的 storeOverride 兼容入口，并确保所有真实 StateStore 写请求经过原子路径。
- [x] 运行 `npm run test:store` 和只读零保存回归；失败回调后队列仍应可用。

## Task 2：DM 领域模块及锁支付集成

Files: `apps/backend/src/dm-scheduling.ts`, `src/types.ts`, `src/services.ts`, `src/seed.ts`, `tests/dm-scheduling.test.ts`。

- [x] 先测试配置权限、非法角色组合、缺排班、额度、重叠/跨天/相接、临时锁释放及支付确认；运行观察新方法缺失导致失败。
- [x] 实现共享契约。使用固定 UTC+8 转换日期/场别与分钟时长；结束时间保存在发布快照。
- [x] publishSession 新模式验证候选人数不小于车次数，不提前占用 DM。
- [x] lockRole 新模式对第一单要求合法 DM/角色并锁领车权；后续成员不能覆盖 DM。支付确认、释放、取消联动预订。
- [x] 验证旧固定 DM 模式和全部原有服务/API 回归。

## Task 3：持久化与增量数据库变更

Files: `apps/backend/prisma/schema.prisma`, `prisma/migrations/20261014_dm_scheduling/migration.sql`, `src/prisma-store.ts`, `tests/dm-persistence.test.ts`。

- [x] schema 增加 DmScriptConfig、DmPerformanceRole、DmCapability、DmMonthlyPlan、DmBooking；配置关系与重复组合唯一约束。计划按月记录 days JSON；配置的演绎角色和能力使用独立关系记录。
- [x] 增加 Store/Session 字段；dmId 可空。旧记录默认 fixed，新记录 leader。
- [x] PostgreSQL 添加 btree_gist，预订有效状态应用 dmId＋时间区间排斥约束，同车有效预订唯一约束。
- [x] load/save 映射完整领域状态；清理顺序先预订和角色能力，再旧业务记录；创建顺序保证关联存在。
- [x] 建立独立测试数据库/schema，应用增量 SQL、生成客户端、测试往返和两个连接争抢同 DM。禁止运行旧覆盖式数据库测试/seed。
- [x] 对现有数据库备份后仅应用增量 SQL，核对原有表记录数保留。

## Task 4：API 请求校验与契约测试

Files: `apps/backend/src/app.ts`, `tests/dm-api.test.ts`, `package.json`。

- [x] 先写 API 测试：非商家拒绝配置、错误 slot/日期拒绝、有效配置可读取、两个 API 锁请求只一个成功。
- [x] GET `/api/workbench/merchant/dm-settings?userId=`；POST 对应 `/store`、`/script`、`/plan`。
- [x] POST `/api/workbench/merchant/dm-availability`；GET `/api/car-groups/:id/dm-options?userId=`。
- [x] 发布路由新增 mode/date/slot/candidateIds，首单新增 dmId/dmRoleId；保留旧请求兼容。
- [x] 将新的纯内存测试接入默认 npm test，独立持久化测试单独运行。

## Task 5：商家配置页面

Files: `apps/frontend/src/pages/merchant/dm-settings.vue`, `src/pages/home/index.vue`, `src/pages.json`, `src/types.ts`, `src/lib/api.ts`。

- [x] 新页面包含三个明确区块：剧本大纲/角色能力；DM 月历/额度；门店午晚场设置。
- [x] 剧本选择可配置既有剧本；角色多选组合复用稳定 id；保存失败保留输入。
- [x] 月历按真实月份生成日期，切换 DM/月可读取现有计划，逐日切换午晚场，显示预订及额度。保存不得自动删除未显示月份的数据。
- [x] 商家首页管理 DM 入口导航至新页，页面注册；新增剧本成功后提供大纲配置入口。
- [x] UI 使用现有表单样式；前端 type-check 与 H5 build 通过。

## Task 6：单场发布与玩家选择

Files: `apps/frontend/src/pages/merchant/session-create.vue`, `src/pages/order/index.vue`, `src/pages/car-group/index.vue`, `src/lib/api.ts`。

- [x] 单场发布选择日期与午/晚场，异步加载 DM 候选，不可用项禁用并显示原因，提交前重校验；原抢车窗口保留。
- [x] 首位玩家选择 DM 和其可演角色；已有临时领车者或 leader 时显示已选 DM，无改写入口。
- [x] 下单传 DM/角色，支付确认后显示结果；冲突保留玩家角色并刷新候选，提供换 DM / 查看其他日期场次操作。
- [x] 车次页显示本车 DM/演绎角色；不更改其他车次或历史玩家座位。

## Task 7：最终验证和审阅

- [x] 运行后端测试/构建、Prisma validate、前端 type-check/H5 build、旧 UI 检查；只在实际变化影响旧合约时更新对应断言。
- [x] 执行独立数据库持久化/并发测试，确认真实数据库旧记录数未下降。
- [x] 浏览器用商家完成配置及单场发布，玩家验证选择/冲突/支付；查看移动宽度、页面错误和断网反馈。
- [x] 进行独立代码审阅（先核对设计，再检查实现质量），修复发现并复测。
- [x] 更新 spec/接手记录中的完成状态及实际验证限制，保持运行预览可访问。不自动合并或推送。
