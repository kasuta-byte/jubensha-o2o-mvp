# Android 邀请内测打包记录

同日追加 [长页面底部返回卡顿修复版](android-scroll-fix-2026-10-23.md)。桌面新增带“滚动修复版”后缀的 APK，保留本记录下方原始安装包；修复包同样需要实体手机复测。

状态：签名 APK 已生成并校验通过，已交付到桌面；尚未在实体手机安装运行。

## 安装包交付

- 安装包：`E:/桌面/剧局即刻内测版-1.0.0.apk`。
- 安装说明：`E:/桌面/剧局即刻内测-安装说明.txt`。
- 文件大小：20,521,075 字节，约 20.5 MB。
- 文件 SHA-256：`2750f40fc267cdc5dfdf6700c66d07c36f799fe5b46bd56c1e306f7fe2c39cdb`。
- 已验证 APK v1/v2/v3 签名、项目签名证书、AppID、包名、版本、中文应用名称、云端服务地址和 ZIP 对齐；桌面副本与原文件 SHA-256 一致。
- 最低 Android API 21（Android 5.0），targetSdk 28，ARM64/ARMv7；最终使用范围还需手机实测确认。

## 应用标识

| 配置 | 值 |
| --- | --- |
| 应用名称 | 剧局即刻内测版 |
| DCloud AppID | `__UNI__03ED100`，由用户提供 |
| Android 包名 | `com.jujijike.test` |
| 版本 | `1.0.0` / `100` |
| 服务地址 | `https://203.0.113.10` |
| 实时地址 | `wss://203.0.113.10/connection/websocket` |
| HBuilderX | `E:/download/HBuilderX.5.26.2026091802/HBuilderX`，5.26 |

已将应用标识写入 `apps/frontend/src/manifest.json` 并重新构建 App 资源，生成的 manifest 已核对 AppID、名称和版本。保留联网、相机及必要运行权限，清除了读取账号、读取日志、修改系统设置等手工声明。最终 APK 合并权限需在生成后再次检查。

## 签名保管

已生成独立 RSA 2048 / SHA256withRSA 签名证书（PKCS12），别名 `jujijike-test`，有效期至 2054-03-10。

- 证书 SHA-256：`7C:04:90:26:93:DA:65:AE:16:44:F9:1A:05:95:CA:71:5C:18:C2:3A:93:82:E2:4E:7F:67:4F:3A:F0:C9:54:87`。
- 私有文件：`E:/JubenSha/signing/__UNI__03ED100/`。
- 桌面备份：`剧局即刻-Android签名备份`。
- 密码保存在上述私有目录的 `signing-private.json`，不放入源码或本文。文件夹仅当前用户、SYSTEM 和管理员可访问。
- `pack-private.json` 为 HBuilderX CLI 私有打包配置，引用项目及证书；不提交到 Git。

测试人员只接收 APK 和各自账号，不接收证书、私有配置或完整账号清单。后续覆盖更新保留 AppID、包名和签名，并提高 versionCode。

## 打包过程

HBuilderX 已导入 `apps/frontend`，用户已登录创建此 AppID 的账号并完成手机号绑定。使用 Android 自有证书、安心打包，关闭广告，开启 AppID/包名绑定。证书绑定的额外防重签选项与安心打包不兼容，因此保持关闭；安装包仍由本项目独立证书签名。

已完成官方编译器、Amazon Corretto、launcher、app-safe-pack 组件安装。先前 `E:/HBuilderX/HBuilderX` 是另一套旧安装，不能用其 CLI 控制正在运行的 5.26。

原 4.84 SDK 已被云端下线，已将项目全部相同版本的 @dcloudio 编译和运行依赖统一升级为 `3.0.0-4080720251210001`（4.87），更新 package-lock；H5、App 资源构建及类型检查通过。14 项认证/网络/App 查询测试及 13 项媒体/日历测试通过。剧本与社区查询已移除对浏览器全局 URLSearchParams 的依赖，补充缺失该全局对象的回归测试。

新增 Camera 模块以支持拍照/相册选图，CPU 支持 arm64-v8a 与 armeabi-v7a。预检查中原来的手机号错误、SDK 下线提示和模块缺失提示均已消除；剩余测试包名自动登记、应用市场隐私配置和大小计费说明已核对，未将错误当作可忽略提示。

14:50 已提交云端，约 14:52 开始云端打包，14:54 下载云端原生模板。HBuilderX 安心打包的本地 apktool 阶段无法处理中文 Windows 用户目录路径，资源重编译失败。因此保留云端已设置正确包名、版本、应用名和原生模块的模板，在 `E:/JubenSha/android-pack/__UNI__03ED100/` 纯英文目录下嵌入项目编译资源，保留云端处理后的运行时 manifest，再使用 Android 官方 zipalign 和 apksigner 本地对齐及签名。没有切换到上传私钥的传统打包，也没有修改云端原生代码。

已核对最终合并权限；除手工联网/相机声明外，DCloud SDK 仍合并了读取手机状态、媒体/存储、安装包及厂商角标等权限。本包用于受邀内测，未来正式发布前应进一步裁剪不用的 SDK 权限、完善隐私配置并升级目标 Android SDK。未集成广告。

待安装到手机验证登录、排班、抢车/锁定、模拟支付、群聊/私聊以及 Wi-Fi 与手机流量切换；本次 ADB 未检测到连接的设备。签名和资源校验通过不等于这些真机检查已完成。

官方参考：[CLI 云打包](https://hx.dcloud.net.cn/cli/pack)、[Android manifest 配置](https://uniapp.dcloud.net.cn/tutorial/app-manifest)。
