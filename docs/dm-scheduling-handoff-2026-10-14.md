# DM 排班与每车演绎角色：开发交接

日期：2026-10-14（Asia/Hong_Kong）。按用户确认的方案实现；批量发布不在本轮范围内。

同日后续更新：用户要求添加新 DM、删除旧 DM，并使用剧本库进行测试。本地库现已配置四位新 DM 和三个两车测试场次；账号、时间、可演组合与数据保留说明见 [测试数据说明](dm-test-data-2026-10-14.md)。下文记录功能最初交付时的验证基线。

## 使用流程

1. 商家登录后，从首页「管理 DM」进入配置页。
2. 「剧本能力」中选择剧本，配置 600–720 分钟时长、DM 演绎角色及每位 DM 的可演组合。这份大纲与玩家座位分开，发布场次时自动读取。
3. 「门店时段」设置门店午场、晚场开始时间；「月度排班」按 DM 与月份设置日期、场别和月接车上限。未配置场别不可预约。
4. 发布单场时选择日期、午/晚场、车数与 DM 候选池。候选不足或存在冲突时禁止发布。候选池本身不占用 DM。
5. 玩家首次领车时选择自己的玩家角色、DM 及其可演角色，三者共同临时锁定 10 分钟。支付成功后确认本车 leader 与 DM；跟车玩家只能选择自己的座位。

新配置不改写历史场次。月历显示历史固定 DM 场次、有效临时锁定与已确认预订；历史固定场次不生成虚构 NPC 角色。配置保存失败保留输入；商家从配置页返回发布页会保留角色、开抢窗口与已缩小的候选池。

冲突按完整 `[开始, 结束)` 区间计算，覆盖同日午晚场、跨天与跨月；相接区间允许。月额度按 UTC+8 的开始月份计算，计入未过期临时锁定、已确认和已完成预订。主动释放、到期或取消会释放占用。玩家可换 DM，或选择其他日期已经发布的场次。

## 代码与接口

- `apps/backend/src/dm-scheduling.ts`：商家归属、可演组合、排班、额度、时间冲突与月历投影。
- `apps/backend/src/services.ts`：发布、玩家锁定、支付、释放、取消及按车 DM 工作台集成。
- `apps/backend/src/store.ts` / `prisma-store.ts`：原子状态修改；内存写入串行，PostgreSQL 在事务中获取 advisory lock 后读取、校验、保存。
- `apps/backend/prisma/schema.prisma`：大纲、演绎角色、可演组合、月度计划和 DM 预订关系模型。
- `apps/frontend/src/pages/merchant/dm-settings.vue`：剧本能力、真实月历和门店时间。
- `apps/frontend/src/pages/merchant/session-create.vue`、`order/index.vue`、`car-group/index.vue`：单场发布及每车选择和确认结果。

| 接口 | 用途 |
| --- | --- |
| `GET /api/workbench/merchant/dm-settings?userId=` | 配置、预订、历史固定场次与权威月使用量 |
| `POST /api/workbench/merchant/dm-settings/store` | 保存门店午晚开始时间 |
| `POST /api/workbench/merchant/dm-settings/script` | 保存大纲、时长与可演组合 |
| `POST /api/workbench/merchant/dm-settings/plan` | 保存一位 DM 的单月排班与额度 |
| `POST /api/workbench/merchant/dm-availability` | 发布候选校验 |
| `GET /api/car-groups/:id/dm-options?userId=` | 领车候选校验 |

既有发布和下单接口扩展 `dmSelectionMode/date/slot/dmCandidateIds` 与首单 `dmId/dmRoleId`。锁座返回订单和锁的到期时间；既有释放/支付/取消流程联动 DM 预订。旧固定 DM 请求仍兼容，并参与新预订的冲突检查。新 DM 流程使用服务端时间。

## 数据库变更与保护

真实本地数据库已经备份并应用一次增量脚本 `apps/backend/prisma/migrations/20261014_dm_scheduling/migration.sql`。脚本新增表和字段，历史场次保留 `fixed` 模式；未运行覆盖式 seed 或在真实库运行 `db push`。

备份位置：`E:\JubenSha\services\postgresql\backups\before-dm-scheduling-20261014-132340.dump`，75,914 字节。

真实库变更前后只读核对：用户 5、剧本 12、场次 8、订单 5、社区帖子 5，数量一致。验收配置/订单仅写入隔离的内存实例；真实库 DM 配置、计划和预订均为 0，等待商家自行设置。

SQL 同时安装 `btree_gist`、同车有效预订唯一索引、同 DM 时间区间排斥约束及状态/额度/时长检查。Prisma 不能完整表达这些约束，初始化空数据库时需在 `db push` 后单独执行 `prisma/dm-booking-constraints.sql` 一次；增量迁移已包含这些约束，不能再重复执行。运行步骤见 [后端 README](../apps/backend/README.md)。仓库仍未建立完整的基线迁移历史。

现有全量状态保存方式保留，本轮为其增加事务与并发保护。正式身份认证、真实支付、记录级仓储重构、玩家自行改期及批量发布继续留在后续范围。

## 验证记录

- 后端默认测试的五个文件全部通过，覆盖原服务/API、原子状态、DM 领域与 API 竞争请求；DM 领域含 31 个行为案例。
- 后端 TypeScript build、Prisma validate、前端 type-check 与 H5 build 通过。
- 原有 10 个 UI 检查脚本与 5 个月历行为案例通过。
- 6 个时间轮盘案例通过；远期场次和已有开抢窗口会扩展轮盘日期范围，修改分钟不会意外跳回今天。
- `npm run test:dm-persistence` 通过：随机独立 PostgreSQL schema 中验证配置/预订往返、回滚、两连接原子写入、同 DM 抢占只有一次成功，以及 SQL 重叠约束。临时 schema 已清理，真实 public 表未被测试覆盖。
- 375px 浏览器验收通过：商家配置和单场发布；两个玩家验证 DM/演绎角色锁定、另一场次禁选、释放后恢复、支付确认；配置失败保留输入；从配置页返回保留发布草稿。无横向溢出及页面脚本错误。
- 历史固定 DM 月历使用只读响应 fixture 验证显示、权威额度和禁止删除占用场别；读取失败与重试通过。这项浏览器检查不写数据库。
- 独立规格审阅和实现质量审阅完成；发现的发布草稿重置、历史月历遗漏和远期轮盘日期问题均已修复并复测。

浏览器脚本和截图位于忽略目录 `.runtime-logs/`，运行时通过路由将请求重定向到测试实例 `4001`，不写真实后端 `4000`。核心业务和数据库回归测试已保存在源码测试目录。

浏览器验证覆盖 H5；本轮未执行 Android/iOS 真机打包和支付接入验收。

## 本地交付状态

前端 `http://localhost:5173/#/`，真实后端端口 `4000`；PostgreSQL `5432`、Centrifugo `8000`。商家需先配置大纲与月历，再发布新模式场次。

实现保留在当前分支 `codex/dm-scheduling-role-selection`，保留接手时已有的未提交修改。未提交、合并或推送代码。
