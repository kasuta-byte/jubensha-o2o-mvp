# DM Capability Picker Implementation Plan

> **For agentic workers:** Execute the approved single-page change inline; preserve existing uncommitted work. Steps use checkbox syntax for tracking.

**Goal:** 商家先选 DM，再配置其角色，切换保留草稿并统一保存。

**Architecture:** 只修改 `apps/frontend/src/pages/merchant/dm-settings.vue`。新增独立能力 DM 选择状态和索引，沿用现有 capabilities 草稿及保存接口。角色以纵向整行多选显示。

**Tech Stack:** Vue 3、uni-app、TypeScript、Playwright/Edge H5。

- [x] 在 `.runtime-logs/dm-capability-picker-check.cjs` 编写浏览器验收：单个 DM 角色区、切换保留草稿、统一保存、空态与移动宽度；先运行观察原界面四个 DM 编辑区不符合单个编辑区的失败。
- [x] 替换能力区为 `picker + selectedCapabilityDm + performanceRoles`，增加 `capabilityDmId`、对应 computed 和选择回调；不复用月历的 `selectedDmId`。
- [x] 使用独立内存数据库快照运行浏览器验收；真实库仅读取，保存测试写入端口 4001。
- [x] 运行 `npm run type-check`、`npm run build:h5` 和既有 UI 检查，检查截图，更新文档状态并关闭测试实例。
