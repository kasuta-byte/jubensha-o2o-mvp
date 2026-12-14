# 阿里云 APK 内测服务部署记录

日期：2026-10-22（UTC+8）。目标：APK 的业务、数据、图片与实时通信均访问云服务器，开发电脑不承担常驻服务。

2026-10-23 已升级为账号鉴权的跨网络邀请内测；实际账号交付、认证与网络恢复验证见 [跨网络内测记录](invited-testing-2026-10-23.md)。

日常查看用户、订单、DM 排班、日志与备份，请使用 [服务器终端操作手册](server-terminal-operations-manual.md)。

## 服务器与访问地址

- 公网 IP：`203.0.113.10`，上海地域，Ubuntu 24.04 x86_64，40GB 系统盘。
- 云端 API：`https://203.0.113.10/api/`。
- 实时连接：`wss://203.0.113.10/connection/websocket`。
- 图片：`https://203.0.113.10/uploads/`。
- 按用户选择仅部署 APK 所需服务，根地址返回 404，不提供公开 H5 页面。
- 首轮按当前 Wi-Fi 限制；2026-10-23 完成邀请账号鉴权后已解除业务 IP 白名单，测试者切换网络无需更新 IP。
- 服务器系统登录密码保存在用户本机桌面配置单中，不写入本记录或 Git。云端数据库和实时服务使用在服务器上另行生成的随机凭据，不使用系统登录密码。

## 已部署组成

| 组件 | 实际版本／位置 |
| --- | --- |
| Node.js | v22.23.4，`/opt/node22` |
| PostgreSQL | 17.11，`/var/lib/postgresql/17/main` |
| Centrifugo | 6.9.1，`/usr/local/bin/centrifugo` |
| Nginx | Ubuntu 软件源维护版本 |
| 后端当前版本 | `/srv/jubensha/releases/20261022-invited-auth` |
| 当前版本链接 | `/srv/jubensha/current` |
| 持久图片 | `/srv/jubensha/shared/uploads` |
| 私密服务配置 | `/etc/jubensha/backend.env`、`/etc/jubensha/centrifugo.json` |
| 历史测试 IP 白名单 | `/etc/nginx/snippets/jubensha-test-allowlist.conf`，已停用 |
| 会话目录 | `/srv/jubensha/shared/auth` |

后端、数据库、Centrifugo 分别监听服务器 `127.0.0.1:4000`、`127.0.0.1:5432`、`127.0.0.1:8000`。客户端统一经 HTTPS/WSS 443 连接。80 仅提供 ACME 证书验证，其余请求返回 404。实时服务管理界面关闭，频道订阅需要后端签发的订阅令牌。

使用独立的 `jubensha` 系统用户运行后端和实时服务，配置 systemd 自动启动、失败重启和内存上限。数据库连接池上限为 5，PostgreSQL 最大连接数 30，服务器增加 2GB swap 应对短时峰值。

## 数据迁移

迁移前本地完整数据库备份：`.runtime-logs/cloud-deploy/local-before-cloud-20261022.dump`。没有运行覆盖式 seed 或对现有库执行 schema push。

使用完整备份在全新云数据库恢复，包括表结构、数据、索引与 DM 冲突约束。全部 28 个运行状态集合的记录数量已与本地快照核对一致。主要数据：9 个账号、12 个剧本、4 位 DM、11 个场次、14 辆车、5 个订单、3 份 DM 剧本配置、8 份月度排班、5 篇社区帖子。

18 个上传文件已复制到云端，并通过 HTTPS 逐个下载比对 SHA256。云端 21 条记录里的本机图片地址已改为 `/uploads/...` 相对地址；只处理图片字段，保留聊天正文和外部图片地址。本地原始数据库保持原样。

## HTTPS 与备份

使用 Let's Encrypt 公网 IP 短期证书，已签发证书路径为 `/etc/letsencrypt/live/jubensha-ip/`。证书有效期约六天，需要保持自动续期与 80 端口的 ACME 验证路径可用。

- `jubensha-cert-renew.timer`：每天两次检查续期，成功后 reload Nginx。
- `jubensha-backup.timer`：服务器时间每天 03:30 执行数据库、图片、应用配置备份。
- 备份命令：`sudo /usr/local/sbin/jubensha-backup`。
- 服务器备份目录：`/var/backups/jubensha/<UTC时间>/`，仅 root 可读；配置归档包含敏感凭据，不应公开下载。
- 同服务器备份不能替代异机备份；本次已有迁移前本地完整备份，长期使用应定期将云端备份安全复制到另一处。

常用检查：

```bash
sudo systemctl status jubensha-backend jubensha-realtime postgresql nginx --no-pager
sudo journalctl -u jubensha-backend -n 60 --no-pager
sudo systemctl list-timers jubensha-backup.timer jubensha-cert-renew.timer
sudo /opt/certbot/bin/certbot certificates
```

修改白名单后执行 `sudo nginx -t && sudo systemctl reload nginx`。保持内部三个端口只监听本地，不为手机单独开放数据库端口。

## 前端生产构建

`apps/frontend/.env.production` 已配置本服务器 HTTPS/WSS 地址。开发模式继续使用原来的本机接口；生产模式连接云端。`cloud-runtime.ts` 将图片字段的相对上传地址转为云端完整地址，同时保留外部资源、打包静态文件及消息正文。

后端增加 `HOST` 环境变量支持；实时连接增加连接令牌与订阅令牌自动续期回调。

```powershell
Set-Location 'C:\Users\Developer\Documents\jubensha project\apps\frontend'
npm run build:h5
# App 资源预编译；此命令本身不会生成签名 APK：
npx uni build -p app
```

## 验证与 APK 边界

已验证 HTTPS 证书链、云端剧本库读取、商家与 DM 登录、商家总日历与 DM 个人日历权限、以相同资料值提交的一次数据库写入、18 个图片文件校验，以及 HTTPS 获取令牌 → WSS 授权订阅 → 云端发布事件 → 客户端收到事件。

已重启数据库、后端和实时服务并再次核对记录数量，服务状态与开机自启设置正常。首次每日备份已生成，Certbot 模拟续期成功。生产 H5 资源在本地临时静态预览中完成 375px 浏览器验收，所有业务请求直接发送到真实云端 HTTPS 接口，没有调用开发电脑的 4000 端口；未将该预览发布为公共网站。

前端云端地址与图片转换测试、前端类型检查和生产 H5 构建通过。部署配置与相关代码完成独立审查；部署脚本已明确在替换版本后重启服务，避免后续重跑仍保留旧进程。

2026-10-23 已生成签名 APK，交付桌面文件 `剧局即刻内测版-1.0.0.apk`，详情见 [APK 打包记录](android-apk-release-2026-10-23.md)。App 端 WebSocket 适配、网络恢复和 App 资源编译已完成；真机联网、网络切换和后台恢复仍待手机安装验证。浏览器及 Node WebSocket 验证不等于 Android 真机验收。

登录已改为独立账号、密码哈希及服务器会话鉴权，演示短信和公开注册入口已关闭；原演示密码已失效。支付继续使用模拟流程，不会产生真实支付交易。
