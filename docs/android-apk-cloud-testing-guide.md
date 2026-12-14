# Android APK + 阿里云服务：多人联网内测方案

日期：2026-10-15。

**目标：几位测试人员在各自的 Android 手机上安装 APK，使用不同 Wi-Fi 或移动网络，共同访问阿里云上的后端、数据库、图片和实时消息服务。开发电脑关闭后仍可完整测试业务。无需将应用提交到应用市场。**

云端服务已于 2026-10-22 完成部署和完整本地数据迁移，实际地址及验证结果见 [本次部署记录](aliyun-deployment-record-2026-10-22.md)。2026-10-23 已生成签名 APK 并保存至桌面，详见 [APK 打包记录](android-apk-release-2026-10-23.md)。

2026-10-23 更新：邀请账号认证、角色检查、网络恢复及 App WebSocket 适配已完成，业务 IP 白名单已解除；App 资源构建通过，账号文件和验收记录见 [跨网络内测说明](invited-testing-2026-10-23.md)。

## 1. 哪些放在手机，哪些放在服务器

```text
测试人员 A 的 APK ──┐
测试人员 B 的 APK ──┼── HTTPS / WSS ── 阿里云 Nginx
测试人员 C 的 APK ──┘                       │
                                  ┌────────┴────────┐
                             Fastify 后端       Centrifugo
                                  │              实时消息
                             PostgreSQL
                                  │
                        云端持久化图片目录 / 后续 OSS
```

| 部分 | 运行位置 | 说明 |
| --- | --- | --- |
| 页面、手机端交互和少量本地缓存 | 每位测试人员的 APK | APK 内包含编译后的前端页面资源 |
| 登录、剧本库、场次、DM 排班与选角、订单等业务 | 阿里云 Fastify 后端 | 所有手机调用同一套云端接口 |
| 用户、聊天、订单、排班等持久数据 | 阿里云 PostgreSQL | 由后端访问，手机不能直接连接数据库 |
| 头像、剧本封面、社区图片 | 阿里云持久化目录 | 手机通过 HTTPS 上传和读取 |
| 聊天、车次、通知等实时事件 | 阿里云 Centrifugo | APK 通过 WSS 连接 |
| 软件构建和调试工具 | 开发电脑 / CI | 出包、升级、调试时使用，不承担常驻服务 |

服务器不必运行 Vite，也不必先发布 H5 网页。浏览器版可作为可选的管理或排查入口，APK 本身直接访问云端服务。

## 2. 对 2 核 2G 服务器的使用方式

先以一个 Fastify 进程、一套 PostgreSQL、一个 Centrifugo 和 Nginx 做少人数内测；APK 在开发电脑构建。真实承载能力仍需实测，尤其当前后端存在全量状态读写瓶颈，详见 [服务器部署说明](aliyun-deployment-guide-2c2g.md)。

服务器准备、域名、证书、数据库迁移、图片持久化、systemd 和备份沿用该说明。以下几点针对 APK 场景调整：

1. 跳过其中 H5 构建及静态网页上传步骤；服务器发布包只需要后端代码、依赖清单、Prisma 文件等。
2. 继续配置 `/api/`、`/uploads/` 和 `/connection/websocket` 三类反向代理，使用有效 HTTPS / WSS 证书。
3. 如果不提供网页，在完整 Nginx HTTPS 站点配置中删除 H5 的 `root`、`index` 和 `location = /index.html`，将 `location /` 改成下方配置。证书验证路径和三个业务代理保留。

```nginx
location / {
    return 404;
}
```

4. PostgreSQL 5432、后端 4000、Centrifugo 8000 均不直接开放公网，手机只连接 443。
5. 内测继续使用测试数据。现在以服务器会话鉴权识别独立测试账号，测试者切换 Wi-Fi / 移动网络无需登记新 IP。禁止重新启用演示登录或将数据库直接开放公网。

不需要 H5 的后端代码包可在项目根目录的 PowerShell 中这样制作，再使用原部署说明的上传、安装及服务配置步骤。数据库 dump 和图片另行迁移，不混入网页公开目录：

```powershell
Set-Location 'C:\Users\Developer\Documents\jubensha project'
New-Item -ItemType Directory -Force '.runtime-logs\cloud-deploy' | Out-Null
tar -czf '.runtime-logs/cloud-deploy/release-20261015-apk-test.tar.gz' apps/backend/package.json apps/backend/package-lock.json apps/backend/tsconfig.json apps/backend/src apps/backend/prisma apps/backend/tests
if ($LASTEXITCODE -ne 0) { throw '后端打包失败' }
```

新发布目录使用独立版本号，并将原部署步骤中的文件名、目录名统一替换。数据库依旧只能选择“恢复完整备份 / 初始化空库 / 旧版增量升级”中符合实际的一条路径。

## 3. 当前项目需要先补的 App 适配

### 云端地址

当前 `apps/frontend/src/lib/api.ts` 和 `realtime.ts` 已支持环境变量，`apps/frontend/.env.production` 已填写本次云端 HTTPS/WSS 地址。其他环境可按以下示例修改：

```dotenv
VITE_API_BASE_URL=https://app.example.com
VITE_REALTIME_URL=wss://app.example.com/connection/websocket
```

这里的域名只是示例。实际部署使用公网 IP 的 HTTPS 证书，生产配置为本次服务器 IP。“production”是构建模式，本轮连接的仍是内测服务和内测数据库。

同时修复数据库中的本机图片 URL。手机使用 `127.0.0.1` 会访问手机自己；修改地址后重新出包。数据库密码、服务端 JWT 签名密钥和 Centrifugo API Key 只留在服务器，不能放入 APK 或 `VITE_*` 变量。

### App 打包信息

2026-10-23 已填写名称“剧局即刻内测版”、用户提供的 DCloud AppID `__UNI__03ED100` 和 Android 包名 `com.jujijike.test`，独立签名已生成并备份。进度见 [本次 APK 打包记录](android-apk-release-2026-10-23.md)。后续维护这些配置：

- 名称，例如“剧本杀内测版”；图标和版本说明。
- 由自己的 DCloud 开发者账号创建的 AppID。
- 固定 Android 包名，例如 `com.example.jubensha.test`，示例须按自己的项目替换。
- 固定签名证书；后续更新沿用同一包名和同一签名，并增加 `versionCode`。
- 根据实际拍照、相册和网络功能核对模块及权限，清理现有与测试无关的账号读取、系统设置等权限声明。

包名、DCloud AppID 和服务器域名是三种不同配置。签名证书和密码应私下备份，不提交到源码仓库。

### 实时消息的 App 兼容性

当前项目已为 Centrifuge 提供基于 `uni.connectSocket` 的 App WebSocket 适配、连接及订阅令牌续期，以及恢复后重新查询状态；适配测试和 App 资源构建通过，运行时行为还需在签名 APK 上实机验证。

uni-app App 端的逻辑层与浏览器环境存在差异，不能据 H5 测试结果认定其浏览器 API 可直接使用。实施时应封装 `uni.connectSocket` / `SocketTask`，向 SDK 提供兼容的 WebSocket 构造器，保留 Centrifugo 协议、事件、关闭与重连行为，并验证连接及订阅令牌续期。[uni-app 跨端原理](https://uniapp.dcloud.net.cn/tutorial/index.html)、[官方 Socket API](https://uniapp.dcloud.net.cn/api/request/websocket.html)。

首轮真机重点验证聊天、车次状态、社区更新和消息页。私聊已接入双方用户频道通知和恢复刷新；前后台与网络恢复已接入查询及重连。系统通知推送属于另一项能力，不能依赖前台 WebSocket 始终在线。

## 4. 怎样生成和安装 APK

使用 HBuilderX 的 Android 打包流程，先用一台 Android 手机调试，再生成带签名、可独立安装的测试 APK。无需重写成 Kotlin 原生工程。[DCloud 官方运行与发布流程](https://zh.uniapp.dcloud.io/quickstart-hx.html)。

1. 安装 HBuilderX，登录自己的 DCloud 开发者账号；服务若要求实名或实人认证，按账号提示办理。此要求与应用是否上架分开处理。[DCloud 认证说明](https://uniapp.dcloud.net.cn/user-frv-auth.html)。
2. 将 `apps/frontend` 作为项目目录导入，完成 manifest 和环境地址配置。核对 HBuilderX 与当前锁定的 uni-app CLI / App 运行时兼容性，不盲目升级整套依赖，也不通过隐藏版本警告解决不匹配。
3. 通过“运行到手机或模拟器”的 Android 真机运行入口调试，检查网络请求、页面、安全区、键盘、相册及实时连接。
4. 再使用“发行 → 原生 App / App-Android 云打包”入口。具体菜单名称以所用 HBuilderX 版本为准，选择 Android、**APK** 格式，并配置固定包名及签名证书。此次要生成可独立安装的包；调试基座仅用于开发调试。
5. 核对 APK 的版本、云端域名、签名和 SHA256。将安装文件通过受限的 HTTPS 下载入口或私下文件传输交给测试人员。
6. 测试人员在 Android 手机上允许负责下载或打开该文件的应用安装此 APK，再按系统提示安装。不同品牌、系统版本和地区可能有额外的来源验证，按设备要求操作。[Android 官方分发说明](https://developer.android.com/distribute/marketing-tools/alternative-distribution)。

CLI 预编译是在 `apps/frontend` 下执行 `npx uni build -p app`；本项目已构建通过，输出 `dist/build/app`。它生成 App 资源，不会单独完成原生签名和 APK 制作；最终仍需匹配的 HBuilderX 或原生打包工具和手机验证。

APK 只适用于兼容的 Android 设备，iPhone 不能安装 APK。覆盖更新时保持包名和签名不变；测试期间不要用卸载重装作为常规更新方式，以免清除手机上的缓存和登录状态。

## 5. 建议用四个身份跑通业务

几个人可轮换账号测试，设备不一定要达到四台，但至少两台独立设备保持同时在线，以验证共享状态和竞争行为。

| 身份 | 主要操作 |
| --- | --- |
| 商家 | 管理剧本、DM 可演角色、排班与额度、门店时间，发布未来有效场次 |
| DM | 查看与自己关联的工作台和安排 |
| 玩家 A | 领车，选择玩家座位、DM 及演绎角色，完成测试订单 |
| 玩家 B | 跟车，尝试冲突场次，验证聊天与状态同步 |

建议按以下顺序验收：

1. **基础联网**：手机 A 连 Wi-Fi，手机 B 连另一条网络；都读取相同剧本库和场次。
2. **商家配置**：设置剧本时长、演绎角色、各 DM 可演组合、月排班和接车额度，发布未来午场或晚场。批量发布不在已实现范围内。
3. **首单锁定**：玩家 A 选择座位、DM 和演绎角色，付款前临时占用；玩家 B 尝试在冲突时段选择同一 DM，应该无法重复占用。
4. **释放与恢复**：主动释放及超时到期后恢复可选；同车首单锁定的竞争结果唯一；不能靠手机改时间绕过关键校验。
5. **订单确认**：测试支付成功后确认订单、leader 和 DM。其他玩家跟车时只选择自己的玩家座位。
6. **取消与异常**：验证取消、锁定过期、断网重试不会错误重复确认或遗留 DM 占用。
7. **内容与沟通**：聊天、好友私聊、帖子、评论、图片上传在两台设备间可见；检查自动刷新及退出重进后的数据。
8. **稳定性**：停留超过两小时验证令牌续期，测试前后台切换与网络切换。
9. **脱离开发电脑**：关闭本地前后端及本地数据库，最好让开发电脑关机；手机仍能使用上述功能，才符合本次云端内测目标。
10. **云端重启**：重启云端后端，确认数据仍在；重启服务器后服务自动恢复。检查应用退出期间产生的数据能在重新进入时读取。

上传图片后还应切换一个云端发布版本，确认共享图片目录和链接没有丢失。

## 6. 测试流程与真实收付款的边界

本轮使用桌面清单中分配的独立账号密码登录，通过**模拟支付**跑通选座、锁 DM、确认订单和取消等业务状态。固定验证码入口已关闭；当前支付不会发生真实扣款，不能用于实际收款。

如果目标包括银行卡、微信或支付宝真实资金流，需要另行接入适用于 App 的支付渠道与 SDK、服务端下单和验签回调；真实短信也需要短信服务。服务部署到云端不会自动完成这些接入。

云端接口已验证 Bearer 会话与调用者身份，修改用户 ID 冒用商家或其他用户会被拒绝。APK 文件不公开仍不能代替服务端鉴权。

## 7. 具体交付顺序

1. 确定服务器公网 IP、系统版本、域名和可用的 SSH 管理方式；确定测试手机均为兼容 Android 设备。
2. 完成代码中的云端地址配置、App 实时连接适配及 manifest 配置。
3. 在阿里云部署后端、PostgreSQL、Centrifugo、图片存储与 HTTPS 入口，迁移经过确认的测试数据。
4. 真机运行验证云端接口，再打出第一个带固定签名的测试 APK。
5. 私下分发安装，按第 5 节执行多人验收并记录问题；修复后增加版本号继续测试。

目前不需要创建应用市场发布记录。开发者打包服务认证、设备安装要求、服务器地域及实际业务要求仍按所选服务执行。

已完成云端部署、鉴权联调、App 资源构建和签名 APK 交付；尚未安装真机，手机 Wi-Fi/流量切换仍需实测。
