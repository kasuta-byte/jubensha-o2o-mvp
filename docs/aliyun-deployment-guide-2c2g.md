# 剧本杀项目：阿里云 2 核 2G 联网上线说明

编写日期：2026-10-15。依据当前工作区代码、数据库说明及官方部署文档整理。

2026-10-22 更新：已按 APK 内测模式完成实际云端部署、完整数据迁移与 HTTPS/WSS 联调，实际地址、配置和验证记录见 [本次部署记录](aliyun-deployment-record-2026-10-22.md)。下文保留通用安装步骤，示例地址不要覆盖实际配置。

2026-10-23 更新：已完成邀请账号鉴权、密码轮换、App 网络恢复和跨网络 HTTPS 开放。下文早期的演示认证、IP 白名单与适配缺口属于当时的部署前检查；当前状态与验证结果以 [跨网络内测记录](invited-testing-2026-10-23.md) 为准。

若目标是几个人安装 APK、全部服务在阿里云运行，优先阅读 [Android APK 云端内测方案](android-apk-cloud-testing-guide.md)。本文的服务端安装、数据迁移、HTTPS 和备份步骤可继续复用，H5 网页构建与发布步骤按该方案跳过。

本文假设使用一台全新的 **Ubuntu 24.04 LTS、x86_64、2 核 CPU、2GB 内存**服务器。示例域名为 `app.example.com`，公网 IP 为 `203.0.113.20`，测试人员出口 IP 为 `198.51.100.10`，均须替换。服务器若使用 Windows、ARM 或其他 Linux 发行版，不应直接照抄安装命令。

**这台服务器适合先做少量人员的联网试用。接口地址已完成生产配置，正式认证、短信和支付接入仍需在面向真实用户经营前补齐。本文提供通用操作说明，实际实施结果以本次部署记录为准。**

## 1. 上线后，手机怎样访问软件

首先上线 H5 网页。用户在手机浏览器打开 `https://app.example.com/#/`，即可看到移动端页面；不同手机通过同一后端共享场次、DM 排班、订单、帖子和聊天数据。电脑关闭后，云服务器仍继续提供服务。

```text
手机浏览器 / 电脑浏览器
        │ HTTPS / WSS，公网 443
        ▼
      Nginx
        ├── /                      → H5 静态页面
        ├── /api/                  → Fastify 后端 127.0.0.1:4000
        ├── /uploads/              → 后端提供持久化图片
        └── /connection/websocket  → Centrifugo 127.0.0.1:8000
                                      ▲
                  Fastify ──发布事件────┘
                     │
                     └── PostgreSQL 127.0.0.1:5432
```

| 组件 | 当前项目对应内容 | 云端作用 |
| --- | --- | --- |
| 前端 | `apps/frontend`，uni-app / Vue 3 | 展示页面，调用接口，接收实时事件 |
| 后端 | `apps/backend`，Fastify / TypeScript | 执行业务规则、权限校验、上传与数据读写 |
| 数据库 | PostgreSQL / Prisma | 持久保存账号、剧本、场次、订单、DM 配置与聊天等 |
| 实时服务 | Centrifugo，本机版本 v6.9.1 | 推送聊天、抢车和页面状态变化 |
| 图片目录 | `apps/backend/uploads` | 保存头像、剧本封面、社区图片 |

本阶段不必增加 Redis、容器管理面板或多台服务器。使用 Nginx、systemd 和单个后端进程，便于在 2GB 内存内管理服务。

H5 上线不等于已经发布 Android APK、iOS App 或微信小程序。这些端仍需各自打包、签名、平台账号和上架流程；原生端需要配置可公开访问的 HTTPS / WSS 地址。

预算除服务器与续费外，还要考虑域名、短信发送、支付通道手续费和异机备份存储。OSS、CDN、独立数据库可随业务规模逐步增加，具体费用以实际产品套餐为准。

## 2. 这台服务器够不够用

200Mbps 是网络带宽，2GB 是运行内存。200Mbps 理论上约为 25MB/s，但轻量应用服务器的**峰值带宽不是持续性能承诺**，实际还受资源争用、链路、磁盘和应用处理能力影响。购买前确认实例究竟是轻量还是 ECS、系统盘大小、流量额度、超额计费和续费价格。[阿里云使用限制](https://help.aliyun.com/zh/simple-application-server/product-overview/usage-notes)、[流量与计费说明](https://www.alibabacloud.com/help/en/simple-application-server/product-overview/billing-faq)。

对本项目而言，更需要关注内存和数据库写入：当前 `PrismaStateStore` 采用全量状态加载与保存，每次业务写入会在事务内删除并重建多张表中的记录，并使用数据库锁串行保护。数据增加后，CPU、内存、数据库 WAL 和等待时间都会增长。增加带宽或者开启多个 Node 进程不能消除这个问题。

因此不承诺“能带多少在线用户”。上线前应按真实数据量测试浏览、抢车、发帖、上传、聊天和同时选择同一 DM 的请求，观察响应时间、错误率及内存。先供内部试用；准备正式运营时，优先改为按记录读写，再根据压测结果考虑 2 核 4G / 4 核 8G、独立数据库及 OSS。

2GB 环境的建议：

- 前端在开发电脑或 CI 打包，服务器只运行构建产物；不要长期运行 Vite 开发服务器。
- 后端先运行一个进程，限制数据库连接数，定期检查磁盘与日志。
- 图片限制大小并压缩。后续图片增多时迁移 OSS，CDN 按需要配置。
- 可配置 1–2GB swap 应对偶发内存峰值，但 swap 不能替代内存；持续交换、OOM 或高延迟时应升级配置。
- 同机部署没有高可用保障。服务器宕机、磁盘故障或到期会同时影响所有功能，必须保留异机备份。

## 3. 购买、域名和网络准备

1. 在阿里云选择上述系统镜像，设置 SSH 密钥和自动续费提醒。系统盘应预留数据库、图片、日志、发布包及恢复操作所需空间，不能只看源码大小。
2. 购买自己的域名，添加 A 记录：主机记录 `app`，记录值为服务器公网 IPv4。没有配置 IPv6 时不要随意添加 AAAA 记录。
3. 主要服务中国内地用户时，按访问体验选择合适的内地地域，并在对外提供网站服务前完成相应 ICP 备案。备案资格、主体、域名实名和服务器要求按实际购买产品核实。中国香港及其他非内地地域的服务器不需要通过阿里云办理该服务器的网站 ICP 备案，但仍须核实实际业务和发布平台要求。[阿里云备案说明](https://help.aliyun.com/zh/icp-filing/basic-icp-service/support/for-the-record-process-faq)、[地域使用说明](https://help.aliyun.com/zh/simple-application-server/product-overview/usage-notes)。
4. 在轻量服务器防火墙或 ECS 安全组配置入站规则，并同步配置系统防火墙：

| 端口 | 允许范围 | 说明 |
| --- | --- | --- |
| TCP 22 | 管理员固定公网 IP | SSH 管理；使用其他 SSH 端口时据实修改 |
| TCP 80 | 公网 | 证书验证及跳转 HTTPS |
| TCP 443 | 联网测试时限定测试人员 IP；正式上线后按需开放 | HTTPS 和 WSS |
| 4000 / 5432 / 8000 / 5173 | 不开放公网 | 后端、数据库、实时服务和本地开发端口 |

系统防火墙启用前先放行当前 SSH 连接所用 IP 和端口，并保留阿里云控制台终端作为管理入口。后文 Nginx 也会保留测试 IP 白名单。

## 4. 当前代码上线前要做的调整

### 4.1 必须调整前端接口和实时连接地址

2026-10-22 已完成地址适配。以下两个地址现在是开发环境回退值，生产构建从 `apps/frontend/.env.production` 读取云端地址：

- `apps/frontend/src/lib/api.ts`：`http://127.0.0.1:4000`。
- `apps/frontend/src/lib/realtime.ts`：`ws://127.0.0.1:8000/connection/websocket`。

手机上的 `127.0.0.1` 指手机自己，不能用于访问服务器。当前源码通过 `cloud-runtime.ts` 从 Vite 配置读取地址，并统一处理上传图片地址。以下是配置原理示例，无需再次替换现有实现：

```ts
// api.ts：替换原 BASE_URL 常量
const BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
if (!BASE_URL) throw new Error("缺少 VITE_API_BASE_URL 配置");
```

```ts
// realtime.ts：替换原 REALTIME_URL 常量
const REALTIME_URL = import.meta.env.VITE_REALTIME_URL;
if (!REALTIME_URL) throw new Error("缺少 VITE_REALTIME_URL 配置");
```

如 TypeScript 缺少环境变量类型，在前端声明文件中加入 `/// <reference types="vite/client" />`。在 `apps/frontend/.env.production` 配置：

```dotenv
VITE_API_BASE_URL=https://app.example.com
VITE_REALTIME_URL=wss://app.example.com/connection/websocket
```

开发环境也要配置相应变量，例如 `apps/frontend/.env.development` 使用上述两个原本的本机地址。`VITE_*` 会被编译进浏览器文件，只能放公开配置；不能放数据库密码、JWT 签名密钥或 Centrifugo API Key。修改生产变量后必须重新构建前端。

HTTPS 页面应通过 HTTPS 接口和 WSS 实时通道连接。采用同一个域名可以简化跨域配置。

### 4.2 将已有图片链接迁移到云端

数据库里的剧本封面、DM 头像、用户头像和社区图片可能已经存成 `http://127.0.0.1:4000/uploads/...`。只改前端请求地址不会修复这些已存数据。

迁移时审查 `Script.cover`、`DmProfile.avatar`、`User.avatarUrl`、`CommunityPost.images` 等实际图片字段，把自己的本机上传 URL 改成 `/uploads/...` 相对路径，或新域名的 HTTPS 地址；同时复制真实图片文件。不要全库盲目替换聊天正文或外部图片链接。

该项目使用全量状态保存，**直接修复数据库图片字段时必须停止后端写入，并先备份**，避免运行中的旧状态覆盖修改。`PUBLIC_BASE_URL` 只影响使用它的新导入数据，不会自动更新既有记录。

### 4.3 联网试用与正式经营的条件

| 项目现状 | 受限试用如何处理 | 正式开放前要完成什么 |
| --- | --- | --- |
| 登录返回 `dev-token-*`；密码按当前字段直接比较；很多接口接受客户端 `userId` / `operatorUserId` | 仅使用测试账号和测试数据，限制访问 IP | 密码哈希、真实会话或访问令牌；后端从已验证身份确定用户、商家归属和权限，不能信任传入的身份 ID |
| 短信登录使用固定验证码 `123456` | 明确作为测试功能 | 接入短信服务，校验有效期、发送频率和验证次数；未接入时关闭此入口 |
| 支付接口直接改变订单状态，没有支付平台资金凭证 | 仅模拟支付，不收真实款项 | 接入支付平台；服务端验签并核对订单、商户、金额及状态，处理幂等回调、退款和失败补偿；关闭客户端模拟支付路径 |
| 实时令牌接口依赖传入用户 ID；前端当前只传静态的两小时令牌 | 验证基本推送，不能视为长期稳定或有正式权限保护 | 身份与频道成员鉴权、连接及订阅令牌续期、断线后从数据库补拉消息和状态 |
| 本地 Centrifugo 部分频道允许所有已连接用户直接订阅 | 不复制本地的宽松权限配置 | 使用下文关闭自由订阅的配置，仅接受后端鉴权后签发的订阅令牌 |
| CORS 当前为 `*`，日志与限流仍较简单 | 仅受限测试 | 按实际客户端限制浏览器来源，加入鉴权、限流、可追踪日志；允许来源不能替代权限校验 |
| 部分旧业务流程允许传入时间 | 测试时按当前时间操作 | 关键抢车、订单和权限规则统一使用服务端权威时间 |
| 登录页含快捷测试账号，存在手机布局预览页 | 仅内部使用 | 删除测试入口、演示密码及不需要发布的 `static/mobile-preview.html`；清理测试订单和虚构演绎角色 |

**服务器配置完成只能解决联网和进程运行问题，不能自动完成上述业务改造。** 文档中的网站配置默认保留测试 IP 白名单；正式开放前逐项完成上表并验收。

## 5. 打包当前版本和本地数据

### 5.1 在 Windows 开发电脑构建

先完成第 4.1 节地址调整，再构建发布版本。当前工作区有大量未提交、未跟踪的代码；直接在服务器克隆远程仓库可能漏掉已有功能。应先整理并审阅一个可复现版本，或按下面的明确文件清单打包当前工作区；记录对应提交及未提交差异。

在项目根目录的 PowerShell 中执行，某一步失败就先修复，不继续发布：

```powershell
Set-Location 'C:\Users\Developer\Documents\jubensha project\apps\backend'
npm ci
npm run prisma:generate
npm test
npm run build

Set-Location '..\frontend'
npm ci
npx vue-tsc --noEmit
npm run build:h5
```

前端产物为 `apps/frontend/dist/build/h5`。当前 `build:h5`、`type-check` 脚本使用 `.cmd`，适用于 Windows；如改到 Linux / CI 构建，分别使用 `npx uni build -p h5`、`npx vue-tsc --noEmit`，或先将 npm 脚本改为跨平台写法。

确认构建目录中有 `index.html` 和资源文件，生产请求不再指向 `localhost`、`127.0.0.1` 或 `ws://`。后端在 Linux 上必须重新安装依赖并生成 Prisma Client；不要上传 Windows 的 `node_modules`。

### 5.2 导出最新数据库，并保存图片

若希望云端保留目前的剧本库、四位新 DM 和配置，选择“迁移当前数据库”。现有 `before-dm-*` 备份是变更前快照，**不能当作当前测试数据的最新备份**。也可以选择正式开业使用全新数据库，见第 7 节。

为了让数据库和图片一致，在维护窗口停止本地后端，暂停其他写入工具，但保持 PostgreSQL 运行。下列用户名、库名按本地实际配置核对；`-W` 会交互询问数据库密码：

```powershell
Set-Location 'C:\Users\Developer\Documents\jubensha project'
New-Item -ItemType Directory -Force '.runtime-logs\cloud-deploy' | Out-Null
& 'E:\JubenSha\services\postgresql\17.10\pgsql\bin\pg_dump.exe' -h 127.0.0.1 -p 5432 -U jubensha -d jubensha -W -Fc -f '.runtime-logs\cloud-deploy\latest.dump'
if ($LASTEXITCODE -ne 0) { throw '数据库导出失败，停止迁移' }

tar -czf '.runtime-logs/cloud-deploy/uploads.tar.gz' -C 'apps/backend' uploads
if ($LASTEXITCODE -ne 0) { throw '图片打包失败，停止迁移' }

tar -czf '.runtime-logs/cloud-deploy/release-20261015-001.tar.gz' apps/backend/package.json apps/backend/package-lock.json apps/backend/tsconfig.json apps/backend/src apps/backend/prisma apps/backend/tests apps/frontend/dist/build/h5
if ($LASTEXITCODE -ne 0) { throw '代码打包失败，停止发布' }

Get-ChildItem '.runtime-logs\cloud-deploy' -File | Get-FileHash -Algorithm SHA256
```

导出结束后可恢复本地开发服务。要切换真实业务环境时，还需重新安排停写窗口和最终同步，避免本地与云端分别接受订单。备份包含账号和聊天等数据，应通过 SSH/SCP 传输并保存在私有目录，不要上传网站根目录。

## 6. 初始化服务器

以下命令在**全新 Ubuntu 服务器的 Bash 终端**执行，不是在 Windows PowerShell 执行。已有其他业务的服务器应先核对现有端口、服务和数据库，调整路径及安装步骤。

### 6.1 创建部署与运行账号

通过阿里云控制台或 SSH 管理员账号连接后：

```bash
sudo apt update
sudo apt install -y nginx curl ca-certificates xz-utils openssl unzip
sudo adduser deploy
sudo usermod -aG sudo deploy
sudo useradd --system --home-dir /srv/jubensha --shell /usr/sbin/nologin jubensha
sudo install -d -o deploy -g deploy -m 755 /srv/jubensha/releases /srv/jubensha/shared
sudo install -d -o root -g root -m 700 /etc/jubensha /var/backups/jubensha
```

为 `deploy` 配置自己的 SSH 公钥，验证能登录和使用 sudo。后续源码安装及构建以 `deploy` 执行，常驻应用以无登录权限的 `jubensha` 用户运行。

### 6.2 安装 Node.js 22 LTS

先选 Node 22 的最新安全补丁版作为适配目标，并在相同 Linux 环境验证现有依赖。不要直接沿用本地旧 Node 18。Node 22 的官方维护结束日期为 2027-04-30，届时应提前测试迁移到仍受支持的 LTS；本文不保证现有 Prisma 5 / uni-app 依赖已经通过所有新版 Node 验证。[Node 官方发布周期](https://github.com/nodejs/Release/blob/main/README.md)。

下面为 x86_64 官方二进制安装示例；校验失败时停止，不跳过校验：

```bash
set -euo pipefail
NODE_INSTALL_DIR="$(mktemp -d)"
cd "$NODE_INSTALL_DIR"
curl -fSLO https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt
NODE_FILE="$(awk '$2 ~ /^node-v22\..*-linux-x64\.tar\.xz$/ { print $2 }' SHASUMS256.txt)"
test -n "$NODE_FILE"
curl -fSLO "https://nodejs.org/dist/latest-v22.x/$NODE_FILE"
sha256sum --check --ignore-missing SHASUMS256.txt
sudo tar -xJf "$NODE_FILE" -C /opt
sudo ln -sfn "/opt/${NODE_FILE%.tar.xz}" /opt/node22
sudo ln -sfn /opt/node22/bin/node /usr/local/bin/node
sudo ln -sfn /opt/node22/bin/npm /usr/local/bin/npm
sudo ln -sfn /opt/node22/bin/npx /usr/local/bin/npx
node --version
npm --version
```

记录实际安装版本，在测试环境验证后再更新生产运行时。如果服务器无法连接官方软件源，先解决出站网络或使用已核验的安装文件，不要因下载失败改装未经核验的二进制。

### 6.3 安装 PostgreSQL 17

本地实际数据库使用 PostgreSQL 17，云端沿用同一大版本可减少恢复差异。仓库里的 `docker-compose.yml` 是 PostgreSQL 16 的开发配置，带有示例密码并映射 5432，本文不使用它部署生产数据库。

按 [PostgreSQL 官方 Ubuntu 安装说明](https://www.postgresql.org/download/linux/ubuntu/) 配置 PGDG 源，然后安装指定版本：

```bash
sudo apt install -y postgresql-common
sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh
sudo apt update
sudo apt install -y postgresql-17 postgresql-client-17
pg_lsclusters
sudo systemctl enable --now postgresql
sudo -u postgres psql
```

在 `psql` 中执行一次，使用独立强密码：

```sql
CREATE ROLE jubensha LOGIN;
\password jubensha
CREATE DATABASE jubensha OWNER jubensha;
\connect jubensha
SET ROLE jubensha;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;
RESET ROLE;
\quit
```

以业务库所有者创建受信任的 `btree_gist`，可避免恢复时扩展注释因所有者不同而报错，不必给业务账号超级用户权限。[PostgreSQL 扩展说明](https://www.postgresql.org/docs/17/btree-gist.html)。

在 `/etc/postgresql/17/main/conf.d/jubensha.conf` 设置小实例起始参数；这些是初始建议，不是压测结论：

```conf
listen_addresses = 'localhost'
max_connections = 30
shared_buffers = '128MB'
work_mem = '4MB'
maintenance_work_mem = '64MB'
```

重启 `sudo systemctl restart postgresql`。核对 `pg_hba.conf`：本机 TCP 使用密码认证，例如 `scram-sha-256`，不能使用 `trust`；不增加公网网段规则。

## 7. 上传发布包和初始化数据

### 7.1 上传并展开文件

先在服务器以 `deploy` 创建 `~/incoming`。再在 Windows PowerShell 中传输：

```powershell
Set-Location 'C:\Users\Developer\Documents\jubensha project'
scp '.runtime-logs/cloud-deploy/release-20261015-001.tar.gz' '.runtime-logs/cloud-deploy/uploads.tar.gz' '.runtime-logs/cloud-deploy/latest.dump' deploy@203.0.113.20:/home/deploy/incoming/
```

服务器端以 `deploy` 执行，首先对比上传文件的 SHA256 与本地记录：

```bash
sha256sum /home/deploy/incoming/release-20261015-001.tar.gz /home/deploy/incoming/uploads.tar.gz /home/deploy/incoming/latest.dump
mkdir -p /srv/jubensha/releases/20261015-001
tar --no-same-owner -xzf /home/deploy/incoming/release-20261015-001.tar.gz -C /srv/jubensha/releases/20261015-001
tar --no-same-owner -xzf /home/deploy/incoming/uploads.tar.gz -C /srv/jubensha/shared
sudo chown -R jubensha:jubensha /srv/jubensha/shared/uploads
sudo chmod -R u+rwX,go-rwx /srv/jubensha/shared/uploads
ln -s /srv/jubensha/shared/uploads /srv/jubensha/releases/20261015-001/apps/backend/uploads
ln -s /srv/jubensha/releases/20261015-001 /srv/jubensha/current

cd /srv/jubensha/current/apps/backend
npm ci
npm run prisma:generate
npm run build
```

这里的 `current` 首次创建使用 `ln -s`；已有发布版本时按第 11 节切换。安装构建保留 devDependencies，因为当前 Prisma CLI 和 TypeScript 位于其中；不要先用 `npm ci --omit=dev` 导致构建或建表命令缺失。

### 7.2 三种数据库路径，只选择符合实际的一种

**A. 迁移当前本地数据库，适合保留现有剧本和测试配置。**

保持云端后端未启动。将备份复制到 PostgreSQL 用户可访问的私有目录，在刚创建的空业务库恢复：

```bash
sudo install -d -o postgres -g postgres -m 700 /var/lib/postgresql/import
sudo install -o postgres -g postgres -m 600 /home/deploy/incoming/latest.dump /var/lib/postgresql/import/latest.dump
sudo -u postgres /usr/lib/postgresql/17/bin/pg_restore --exit-on-error --no-owner --no-acl --role=jubensha --dbname=jubensha /var/lib/postgresql/import/latest.dump
```

恢复失败时停止，查清原因；不要向半恢复的库反复叠加恢复。完整 dump 包含表、数据、索引及 DM 约束，**恢复成功后不再运行 `db:push`、`db:seed`、DM 增量 SQL 或约束 SQL**。恢复说明见 [PostgreSQL pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html)。

**B. 从零开始建库，适合准备正式经营。**

先确定第 8.2 节的数据库连接串。仅在确认是全新空库后，以 `deploy` 执行下列初始化；隐藏输入与环境文件中相同的连接串，输入内容不带外围引号：

```bash
set -euo pipefail
cd /srv/jubensha/current/apps/backend
read -r -s -p '请输入全新空库的 DATABASE_URL: ' DATABASE_URL
printf '\n'
export DATABASE_URL
npm run db:push
npx prisma db execute --schema prisma/schema.prisma --file prisma/dm-booking-constraints.sql
unset DATABASE_URL
```

该方式暂不代替完整迁移体系。正式经营还需要实现最小化管理员、商家和门店初始化流程；现有 `db:seed` 保存整份演示状态，会覆盖数据，不能用于正式业务库初始化。内部预览若确实选择 seed，应只在可丢弃的独立空库执行一次，且它不会自动带入本地后来创建的四位新 DM 和全部测试配置。

**C. 已有旧版数据库升级。**

先备份并在副本演练。如果数据库确实处于新增 DM 排班表之前的版本，可按交接说明执行 `prisma/migrations/20261014_dm_scheduling/migration.sql` 一次，它已经包含 DM 约束。不能对已升级数据库重复执行。

仓库目前没有完整的 Prisma 基线迁移历史，所以不要直接套用 `prisma migrate deploy`，更不要用 `migrate reset`、`--force-reset` 或覆盖式 seed 修复迁移错误。后续应建立经过验证的正式迁移流程。

## 8. 配置实时服务和后台常驻运行

### 8.1 安装并配置 Centrifugo

从 [Centrifugo 官方 v6.9.1 发布页](https://github.com/centrifugal/centrifugo/releases/tag/v6.9.1) 下载 Linux amd64 包，核对官方校验值，再将二进制安装至 `/usr/local/bin/centrifugo`。使用与本地一致的版本作为初始适配目标；以后升级需阅读对应变更并回归。

```bash
# 以下假设已将核验并解压的 Linux 文件放在此目录
sudo install -m 755 /home/deploy/incoming/centrifugo /usr/local/bin/centrifugo
/usr/local/bin/centrifugo version
```

用 `openssl rand -hex 32` 分别生成两份不同的随机值：`REPLACE_JWT_SECRET` 和 `REPLACE_API_KEY`。安全保存，不提交 Git；在下列两个服务中填入匹配的值。

将以下内容保存到 `/etc/jubensha/centrifugo.json`：

```json
{
  "http_server": { "address": "127.0.0.1", "port": 8000 },
  "client": {
    "token": { "hmac_secret_key": "REPLACE_JWT_SECRET" },
    "allowed_origins": ["https://app.example.com"]
  },
  "http_api": { "key": "REPLACE_API_KEY" },
  "admin": { "enabled": false },
  "channel": {
    "namespaces": [
      { "name": "user", "allow_subscribe_for_client": false },
      { "name": "chat", "allow_subscribe_for_client": false },
      { "name": "car", "allow_subscribe_for_client": false },
      { "name": "session", "allow_subscribe_for_client": false },
      { "name": "community", "allow_subscribe_for_client": false }
    ]
  }
}
```

有效订阅令牌可授权具体频道；关闭自由订阅可防止客户端仅凭连接令牌任意订阅其他人的频道，但前提仍是后端正确鉴别用户并校验成员关系。[Centrifugo 配置](https://centrifugal.dev/docs/server/configuration)、[频道与订阅权限](https://centrifugal.dev/docs/server/channels)。

配置权限并校验：

```bash
sudo chown root:jubensha /etc/jubensha/centrifugo.json
sudo chmod 750 /etc/jubensha
sudo chgrp jubensha /etc/jubensha
sudo chmod 640 /etc/jubensha/centrifugo.json
sudo -u jubensha /usr/local/bin/centrifugo checkconfig --config=/etc/jubensha/centrifugo.json
```

### 8.2 配置后端环境变量

创建 `/etc/jubensha/backend.env`，权限为 `root:root 600`。systemd 会读取它并向应用传入变量。源码里的 `.env` 不打入发布包。

```dotenv
NODE_ENV=production
USE_PRISMA=true
DATABASE_URL="postgresql://jubensha:REPLACE_DB_PASSWORD@127.0.0.1:5432/jubensha?schema=public&connection_limit=5&pool_timeout=20"
PORT=4000
PUBLIC_BASE_URL="https://app.example.com"
REALTIME_ENABLED=true
CENTRIFUGO_URL="http://127.0.0.1:8000"
CENTRIFUGO_API_KEY="replace-with-your-own-random-secret"
CENTRIFUGO_JWT_SECRET="replace-with-your-own-random-secret"
```

数据库密码若含 `@`、`:`、`/`、`#` 等字符，连接串中必须使用 URL 编码。`USE_PRISMA=true` 必须明确设置，否则当前代码会进入内存演示模式，重启即丢失该模式下的业务状态。

当前 `server.ts` 已支持 `HOST` 环境变量，开发默认值保留 `0.0.0.0`。云端已明确设置 `HOST=127.0.0.1`，后端 4000 端口仅监听本地回环。

### 8.3 创建两个 systemd 服务

`/etc/systemd/system/jubensha-realtime.service`：

```ini
[Unit]
Description=Jubensha Centrifugo
After=network.target

[Service]
Type=simple
User=jubensha
Group=jubensha
ExecStart=/usr/local/bin/centrifugo --config=/etc/jubensha/centrifugo.json
Restart=on-failure
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
```

`/etc/systemd/system/jubensha-backend.service`：

```ini
[Unit]
Description=Jubensha Fastify API
Wants=postgresql.service jubensha-realtime.service
After=network.target postgresql.service jubensha-realtime.service

[Service]
Type=simple
User=jubensha
Group=jubensha
WorkingDirectory=/srv/jubensha/current/apps/backend
EnvironmentFile=/etc/jubensha/backend.env
ExecStart=/usr/local/bin/node dist/server.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
UMask=0027

[Install]
WantedBy=multi-user.target
```

`WorkingDirectory` 不能随意改变：当前后端用工作目录定位 `uploads`。运行用户只需能写共享图片目录，源码及前端资源对其只读即可。Nginx 需有读取发布目录和 H5 文件的权限，上传图片则通过后端读取。

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now jubensha-realtime jubensha-backend
sudo systemctl status jubensha-realtime jubensha-backend --no-pager
curl --fail http://127.0.0.1:4000/api/home
sudo ss -lntp
```

当前没有专用 `/health` 接口，使用 `/api/home` 只做一次包含数据库读取的功能探测；正式运维建议增加轻量存活及数据库就绪探测。实时服务中断时数据库业务可能仍成功，检查后端存活不足以证明推送正常。

## 9. 配置 Nginx、域名和 HTTPS

### 9.1 先准备证书验证入口

先确认 DNS 已生效、80 端口可达及地域所需备案已完成。创建 `/var/www/certbot`，将下面内容写入 `/etc/nginx/sites-available/jubensha`：

```nginx
server {
    listen 80;
    server_name app.example.com;
    location ^~ /.well-known/acme-challenge/ {
        root /var/www/certbot;
        allow all;
    }
    location / { return 404; }
}
```

```bash
sudo mkdir -p /var/www/certbot
sudo ln -s /etc/nginx/sites-available/jubensha /etc/nginx/sites-enabled/jubensha
sudo nginx -t
sudo systemctl enable --now nginx
sudo systemctl reload nginx
sudo apt install -y snapd
sudo snap install --classic certbot
sudo /snap/bin/certbot certonly --webroot -w /var/www/certbot -d app.example.com
```

上述针对新系统没有其他 Certbot 安装的情况。已有 apt/snap 版本时先按官方说明选择一种安装方式。证书采用 webroot 验证，80 端口验证目录需在续期时继续可达；证书签发失败时不继续引用不存在的证书文件。[Certbot 安装说明](https://certbot.eff.org/instructions?ws=nginx&os=snap)、[webroot 与续期说明](https://eff-certbot.readthedocs.io/en/stable/using.html#webroot)。

### 9.2 替换成完整站点配置

将同一文件替换为下列配置，域名及白名单 IP 必须一致替换。`allow` 填写测试手机/电脑的**公网出口 IP**；Wi-Fi 和移动网络可能不同，需要分别添加。

```nginx
server {
    listen 80;
    server_name app.example.com;
    location ^~ /.well-known/acme-challenge/ {
        root /var/www/certbot;
        allow all;
    }
    location / { return 301 https://$host$request_uri; }
}

server {
    listen 443 ssl;
    server_name app.example.com;
    ssl_certificate /etc/letsencrypt/live/app.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/app.example.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    # 当前阶段仅供受限联网测试；正式开放条件见第 4.3 节。
    allow 198.51.100.10;
    deny all;

    root /srv/jubensha/current/apps/frontend/dist/build/h5;
    index index.html;
    client_max_body_size 6m;

    location /api/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 75s;
    }

    location /uploads/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_set_header Host $host;
    }

    location = /connection/websocket {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
        proxy_buffering off;
    }

    location = /index.html {
        add_header Cache-Control "no-cache";
    }

    location / {
        try_files $uri $uri/ /index.html;
    }

    location ~ /\. {
        deny all;
    }
}
```

`proxy_pass` 不添加末尾 `/`，保留后端现有 `/api/...` 和 `/uploads/...` 路径；只代理 Centrifugo 的 WebSocket 路径，不把它的发布 API 或管理界面暴露到公网。WebSocket 必须传递升级头，参见 [Nginx 官方说明](https://nginx.org/en/docs/http/websocket.html)。当前上传单文件限制 5MB，6MB 的代理请求体额度为 multipart 附加内容留出空间。

```bash
sudo nginx -t
sudo systemctl reload nginx
sudo install -d /etc/letsencrypt/renewal-hooks/deploy
printf '#!/bin/sh\n/usr/sbin/nginx -t && /bin/systemctl reload nginx\n' | sudo tee /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh >/dev/null
sudo chmod 755 /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
sudo /snap/bin/certbot renew --dry-run
systemctl list-timers --all
```

核对 Certbot 自动续期任务已存在，续期部署钩子会加载新证书。此时测试人员可以在手机访问 `https://app.example.com/#/`。未加入白名单的网络出现 403 是预期行为。

## 10. 联网验收：确认多台手机真正共用服务

使用不同账号、两台设备或两个独立浏览器会话验收。测试场次要选择未来有效日期，不要直接沿用已过期的本地演示场次。

- 页面：手机约 375–430px 宽度正常，刷新子页面正常；接口请求为新域名 HTTPS，图片不再访问本机。
- 共享数据：商家保存配置、发布场次后，另一台设备能读到；后端重启后数据仍存在。
- DM 流程：商家设置剧本能力、演绎角色、门店午晚场时间、时长和月历；首位玩家付款前选择 DM 与演绎角色并临时锁定；另一辆车不能占用冲突时段的同一 DM；释放、到期和模拟支付确认符合当前规则。批量发布尚未实现，不列入本次验收。
- 实时消息：两台设备互发消息、更新同车状态，检查 WebSocket 握手状态 101 与后续消息；临时断网再恢复时补拉当前数据。停留超过两小时验证令牌续期，当前代码需要先完成相应改造。
- 图片：上传头像及社区图，重启后仍可访问；部署下一个版本后仍能访问。
- 数据库：检查恢复前后核心表数量、DM 配置、排班及关键记录，确认 DM 不重叠约束和同车有效预订唯一索引存在；仅统计数量不能替代约束检查。
- 权限：正式开放前确认未登录者不能操作、玩家不能冒充商家、其他用户不能读取私聊/代签频道令牌；模拟支付不能被真实用户调用。
- 运维：证书续期演练成功，只有计划中的端口对公网开放，备份可以在独立数据库恢复；重启服务器后服务自动启动。

不要在云端业务库执行 `npm run test:prisma-store`，该测试会写入演示状态；`db:seed` 也不是验收命令。数据库竞争测试只在独立测试库运行。当前已有本地测试记录不代表 Linux、上述 Node 版本、真实支付或公网负载已经验收。

## 11. 日常维护、备份及更新

### 11.1 常用排查命令

```bash
sudo systemctl status jubensha-backend jubensha-realtime nginx postgresql --no-pager
sudo journalctl -u jubensha-backend -n 100 --no-pager
sudo journalctl -u jubensha-realtime -n 100 --no-pager
sudo tail -n 100 /var/log/nginx/error.log
free -h
df -h
sudo ss -lntp
```

配置磁盘、内存、进程退出、证书过期、接口错误率和备份失败告警。日志需轮转，并避免记录密码、完整令牌和聊天正文；当前后端默认未启用完整 Fastify 请求日志，正式运维需补充合适的日志及追踪信息。

| 现象 | 优先检查 |
| --- | --- |
| 手机打不开 | DNS、备案状态、80/443、防火墙、Nginx |
| 页面能开但数据加载失败 | 生产 API 地址、4000 服务、数据库环境变量、代理路径 |
| Nginx 502 | 后端或 Centrifugo 未运行、端口与配置不一致 |
| 图片裂开 | 数据库存了旧本机 URL、文件未迁移、uploads 软链接或权限错误 |
| 聊天需刷新才更新 | WSS 地址、101 握手、Origin、签名密钥、订阅权限和续期 |
| 重启后“数据恢复成演示数据” | `USE_PRISMA` 未设为 `true`、连错数据库或误执行 seed |
| 所有请求变慢或进程被杀 | OOM、swap、磁盘/WAL 增长、全量状态写入排队 |

### 11.2 备份不只备份代码

至少保存三类内容：PostgreSQL dump、共享 uploads、加密保存的配置/密钥；另外记录对应代码版本。每天自动备份并复制到另一台机器或私有 OSS，不只保存在本机。测试恢复时使用独立数据库及目录，不能覆盖正在运行的业务库。

下面是维护窗口的手工一致性备份示例。在服务器管理员 Bash 中执行，备份期间后端暂停服务；应先确认没有其他写入程序，且备份盘空间足够：

```bash
sudo bash <<'BACKUP'
set -euo pipefail
umask 077
backup_dir="/var/backups/jubensha/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$backup_dir"
systemctl stop jubensha-backend
trap 'systemctl start jubensha-backend' EXIT
runuser -u postgres -- /usr/lib/postgresql/17/bin/pg_dump --format=custom jubensha > "$backup_dir/database.dump"
tar -czf "$backup_dir/uploads.tar.gz" -C /srv/jubensha/shared uploads
readlink -f /srv/jubensha/current > "$backup_dir/release.txt"
sha256sum "$backup_dir/database.dump" "$backup_dir/uploads.tar.gz" > "$backup_dir/SHA256SUMS"
systemctl start jubensha-backend
trap - EXIT
BACKUP
```

另行将 `/etc/jubensha` 配置加密后备份，保护私钥和数据库密码。为脚本增加异机传输、失败告警、保留周期和恢复演练，再用 systemd timer 定时执行。上面的脚本不会自动异机上传，也不会自动删除旧备份。

停机备份适合早期小规模；不能接受每天维护窗口时，设计经过验证的在线数据库/文件备份方案。单纯完成 `pg_dump` 不能证明上传文件也处于同一业务时间点。

### 11.3 后续发布与回退

1. 本地或 CI 完成测试和构建，建立新的 `releases/版本号` 目录；不要直接覆盖运行目录。
2. 新版本安装 Linux 依赖、生成 Prisma Client 并构建，连接共享 uploads；检查前端环境地址。
3. 备份数据库和图片，安排短维护窗口，停止后端。若有数据库变更，先在副本测试并准备兼容的回退方案。
4. 将 `/srv/jubensha/current` 软链接切换到已准备好的新版本，启动后端，执行第 10 节关键验收。使用绝对路径，并先核对新目录确实存在。
5. 单纯代码问题且数据库格式兼容时，可停服务并将链接切回旧版本。**切回旧代码不会回滚数据库**；恢复旧备份会丢失备份之后的新订单和消息，必须单独评估并安排停写。

不要通过重新 seed 或删除数据库实现版本回退。保留上一版发布目录和异机备份后，再按明确的保留策略清理旧文件。

## 12. 从当前状态走到正式上线的执行顺序

1. **部署适配**：环境化 API / WSS 地址、修复旧图片 URL、构建可复现发布包。
2. **受限联网试用**：按本文部署四个服务，通过域名、HTTPS 和测试 IP 白名单，验证两台设备共享数据。
3. **正式业务改造**：完成身份与权限、密码哈希、真实短信、真实支付及回调、实时鉴权与续期、测试数据清理。
4. **上线演练**：验证备份恢复、发布回退、数据库约束、并发正确性和所需负载；根据结果优化持久层及服务器容量。
5. **对外开放**：完成地域和发布平台要求，配置实际业务账号；所有前置项通过后，再移除测试 IP 限制并开放用户访问。

其他端后续复用这套云端服务：Android/iOS 需要打包签名和平台审核；微信小程序需要自己的 AppID、服务器域名与相应平台配置。

项目相关说明：[DM 功能与数据库交接](dm-scheduling-handoff-2026-10-14.md)、[当前 DM 测试数据](dm-test-data-2026-10-14.md)、[后端运行说明](../apps/backend/README.md)。

本文编写时已对照源码核对组件、脚本、地址、数据迁移及当前功能限制，并通过 Bash / PowerShell 示例语法解析、Centrifugo v6.9.1 `checkconfig` 和文档内部链接检查。尚未在真实云服务器执行安装、恢复、Nginx 校验、证书签发或负载测试；这些需在实际部署时逐步验收。
