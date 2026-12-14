# 剧局即刻

剧本杀组局与门店排班应用，包含玩家、商家和 DM 三种视角。当前为邀请内测版本，订单使用模拟支付。

- 玩家可以浏览门店和剧本、抢车拼车、选择 DM 及角色、蹲守临时车次、参与社区和群聊。
- 商家可以配置剧本、DM 演绎角色和排班，管理场次、临时放车与会员。
- DM 可以查看个人排班日历和已安排的场次。

## 本地开发

前端位于 `apps/frontend`，使用 uni-app、Vue 3 和 TypeScript。后端位于 `apps/backend`，使用 Fastify、Prisma 和 PostgreSQL。实时消息使用 Centrifugo。

在 Windows PowerShell 中使用 Node.js 24，从仓库根目录执行以下命令安装依赖。

```powershell
npm --prefix apps/backend ci
npm --prefix apps/frontend ci
npm --prefix apps/backend run prisma:generate
```

使用两个终端分别执行 `npm run dev:backend` 和 `npm run dev:frontend`，通过 [本地 H5 页面](http://localhost:5173/#/) 预览。默认接口端口为 4000。内存模式可用于游客预览，重启后数据重置。登录需要预先分配的内测账号。

## 配置与测试

数据库和实时服务参见 [后端说明](apps/backend/README.md)。环境变量模板见 [后端示例](apps/backend/.env.example) 和 [前端示例](apps/frontend/.env.production.example)。安卓地图和定位需在本机的 `apps/frontend/src/manifest.json` 中为两处 `appkey_android` 配置对应包名和签名的高德 Key。请勿提交实际密钥、签名文件或生产环境配置。

```powershell
$env:REALTIME_ENABLED = 'false'
npm --prefix apps/backend test
npm --prefix apps/frontend run test:p2
```

四账号联调需另备 Playwright、浏览器和 Centrifugo，执行方法见 [P2 可行性评估与验收记录](docs/P2可行性评估与实施记录-2026-12-12.md)。该测试自动创建隔离环境，无需生产账号。

## 项目文档

- [功能清单与改进进度](docs/功能改进清单核对-2026-12-04.md)
- [DM 排班与角色配置](docs/dm-scheduling-handoff-2026-10-14.md)
- [数据库结构](docs/database-schema.md)
- [服务器部署指南](docs/aliyun-deployment-guide-2c2g.md)

历史部署记录仅供参考，公开仓库中的服务器地址和个人目录已替换为示例值。升级已有数据库前请核对迁移记录并在备份副本演练。
