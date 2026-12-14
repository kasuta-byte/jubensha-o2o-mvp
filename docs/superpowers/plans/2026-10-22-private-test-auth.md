# 跨网络邀请内测 Implementation Plan

> 执行：superpowers:subagent-driven-development。用户已批准整体方案，按步骤实现和审查。

**Goal:** 让受邀账号在不同网络登录云端，同时拒绝伪造身份及越权。
**Architecture:** Fastify 全局认证/actor 绑定，scrypt 密码，独立持久化不透明会话；uni-app 统一请求认证及网络恢复；最后开放 HTTPS。
**Tech Stack:** Node crypto、Fastify、Prisma/PostgreSQL、Vue/uni-app、Centrifuge、systemd/Nginx。

- [x] 后端先写 `apps/backend/tests/auth.test.ts`：匿名、dev-token、短信/注册被拒绝；哈希登录、actor 冒用和商家越权被拒绝；退出、过期、重启和密码重置撤销会话。运行 `node --import tsx --test tests/auth.test.ts` 确认失败。
- [x] 新建 `apps/backend/src/auth.ts`：异步 scrypt、随机令牌摘要会话文件、全局 hook、账号与来源限速、并发上限、密码输出清理。`app.ts` 接入默认严格认证；历史业务 fixture 明确传入测试专用 demoAuth，生产拒绝该选项。修复订单完结归属和幂等。
- [x] 新建 `apps/backend/src/test-accounts.ts`：现有账号随机重置并保留 ID，创建四位普通测试玩家，私有文件输出；不得执行 seed。凭据仅通过 SSH 传输到桌面，不打印。
- [x] 客户端认证：`api.ts`、`stores/app.ts`、登录页统一 Bearer、401 清理、服务器 logout；上传使用同一认证逻辑，旧会话响应不覆盖新用户。
- [x] 客户端恢复：新增可测 SocketTask 适配和恢复协调器；`App.vue` 注册网络/前台事件；订单、排班、聊天和车次只读恢复，订阅恢复补读。不自动重发 POST。针对网络断开/恢复、会话切换和重复回调写测试。
- [x] 运行所有后端非破坏性测试及 build，前端测试、type-check、build:h5 和 App 资源构建；审查身份绑定和网络恢复的遗漏，修复后复验。
- [x] SSH 检查现状，运行备份；上传新 release，新增可写会话目录，配置系统服务和登录限速，仍保留白名单。执行账号初始化（可重复运行且不重复重置）、记录数据计数差异。
- [x] 云端认证冒用/角色/实时/退出/重启验收；通过后只取消 HTTPS 业务白名单，验证接口从无认证请求仍返回 401、演示登录禁用、回环监听保持。下载私有账号清单，更新部署记录和测试说明。

不提交整个脏工作区；不改动本地数据库或覆盖云端订单、剧本、排班。所有云端变更先备份，若验收失败保持访问限制。
