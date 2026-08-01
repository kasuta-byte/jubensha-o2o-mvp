# 剧本杀拼车平台初版 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 搭建一个可运行的 uni-app 前端和 Fastify 后端，完成剧本杀拼车平台初版闭环。

**Architecture:** 以前后端分离的 monorepo 组织代码。后端提供种子数据驱动的 REST API、订单和消息逻辑，前端实现四大模块页面、统一下单和消息交互。

**Tech Stack:** uni-app, Vue 3, TypeScript, Pinia, Fastify, Vitest, npm workspaces

---

### Task 1: 初始化工作区

**Files:**
- Create: `package.json`
- Create: `apps/frontend/*`
- Create: `apps/backend/*`

- [ ] 建立 npm workspaces，准备前后端脚手架和共享脚本

### Task 2: 后端核心测试与实现

**Files:**
- Create: `apps/backend/src/*`
- Create: `apps/backend/tests/*`

- [ ] 先写失败测试，覆盖搜索、统一下单、拼车选角、消息身份切换
- [ ] 实现种子数据仓储和对应 API
- [ ] 通过测试并补充开发服务器入口

### Task 3: 前端页面骨架

**Files:**
- Create: `apps/frontend/src/pages/*`
- Create: `apps/frontend/src/components/*`

- [ ] 搭建 tabbar、首页、社区、消息、我的页面
- [ ] 实现列表、详情、统一下单、搜索交互
- [ ] 接入后端 API 与本地状态管理

### Task 4: 联调与修复

**Files:**
- Modify: `apps/frontend/*`
- Modify: `apps/backend/*`

- [ ] 联调首页到下单再到消息的闭环
- [ ] 修复接口字段、页面状态、空态和错误态问题
- [ ] 验证构建与运行脚本
