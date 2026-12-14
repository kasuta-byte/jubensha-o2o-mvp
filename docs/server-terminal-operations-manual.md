# 剧局即刻：阿里云服务器终端操作手册

适用部署：2026-10-23 的邀请内测版本。以下命令已按当前服务器、数据库表结构核对。例子里的日期、账号、场次 ID 请按需要替换。

## 1. 从哪里开始

在阿里云控制台通过 Workbench 登录服务器，或在自己电脑的 PowerShell 中连接：

```powershell
ssh -p 22 root@203.0.113.10
```

提示输入的是服务器系统登录密码，输入时不显示字符，属于正常现象。它与软件内的测试账号密码不同。

下文除明确标注“本机 PowerShell”的地方，其余终端命令均在服务器 Linux 终端执行。查询和维护按 root 身份编写；如果 Workbench 登录的是 Admin，先执行 `sudo -i`，切换到 root。不要将本文 Linux 命令粘贴到 Windows PowerShell。

| 项目 | 当前值 |
| --- | --- |
| 公网 IP | `203.0.113.10` |
| 操作系统 | Ubuntu 24.04，时区 Asia/Shanghai |
| 数据库 | PostgreSQL 17，数据库名 `jubensha` |
| 后端服务 | `jubensha-backend` |
| 实时消息服务 | `jubensha-realtime` |
| 数据库实际服务 | `postgresql@17-main` |
| 网站入口代理 | `nginx` |
| 当前程序入口 | `/srv/jubensha/current` |
| 上传图片 | `/srv/jubensha/shared/uploads` |
| 登录会话文件 | `/srv/jubensha/shared/auth/sessions.json` |
| 备份目录 | `/var/backups/jubensha` |

手机使用云端 HTTPS 和 WSS，开发电脑无需开机。当前公网根地址没有部署前端网页，直接访问 `https://203.0.113.10/` 返回 404 是预期行为。

## 2. 每天先检查这些

查看四个服务是否运行，正常时输出四行 `active`：

```bash
systemctl is-active jubensha-backend jubensha-realtime postgresql@17-main nginx
```

查看详细状态、最近日志摘要：

```bash
systemctl status jubensha-backend jubensha-realtime postgresql@17-main nginx --no-pager -l
```

查看磁盘、内存和系统时间：

```bash
df -h /
free -h
timedatectl
```

磁盘关注 `Use%`，内存关注 `available`；Linux 使用内存作缓存很常见，不能只看 `free` 判断内存不足。

查看自动备份和证书续期的上次、下次执行时间：

```bash
systemctl list-timers --all jubensha-backup.timer jubensha-cert-renew.timer --no-pager
```

## 3. 查看报错日志

后端最近 100 条：

```bash
journalctl -u jubensha-backend -n 100 --no-pager
```

实时消息最近 100 条：

```bash
journalctl -u jubensha-realtime -n 100 --no-pager
```

查看最近半小时的后端日志：

```bash
journalctl -u jubensha-backend --since '30 minutes ago' --no-pager
```

边在手机操作，边跟踪后端日志：

```bash
journalctl -u jubensha-backend -f
```

按 `Ctrl+C` 结束日志查看，不会关闭服务。日志没有变化也不一定表示没有请求，应结合 Nginx 请求日志判断。

```bash
tail -n 60 /var/log/nginx/error.log
tail -n 60 /var/log/nginx/access.log
```

请求日志包含访问 IP、路径等信息，分享给别人排查前先去掉私人信息。

## 4. 进入数据库：默认只读

先退出其他程序的交互界面，再在 Linux 提示符下执行：

```bash
cd /tmp
sudo -u postgres env PGOPTIONS='-c default_transaction_read_only=on' psql -X -v ON_ERROR_STOP=1 -d jubensha
```

看到 `jubensha=>` 或 `jubensha=#` 说明已进入数据库。接着执行：

```psql
\pset pager off
\conninfo
SHOW default_transaction_read_only;
```

最后一项应为 `on`。本手册查询不需要数据库密码，使用服务器上的 postgres 系统账户经本地 Unix socket 连接。只读设置保护的是当前连接；不要关闭该设置。

后面的 SQL 都在这个数据库界面执行，每条语句以英文分号 `;` 结束。表名和驼峰字段的英文双引号必须保留。

常用数据库指令：

| 指令 | 用途 |
| --- | --- |
| `\dt` | 查看有哪些表 |
| `\d "User"` | 查看用户表字段 |
| `\d "Order"` | 查看订单表字段 |
| `\x auto` | 记录太宽时自动竖排 |
| `\r` | 清除尚未执行完的输入 |
| `\q` | 退出数据库，回到 Linux 终端 |

如提示符变成 `jubensha-#`，通常是缺少分号；变成 `jubensha'#` 通常是单引号未闭合。按 `Ctrl+C` 放弃当前输入，再重新粘贴整条 SQL。

时间说明：当前 Prisma 业务时间字段在 PostgreSQL 中为 `timestamp without time zone`，保存的是 UTC 值。下文通过 `AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai'` 转换为北京时间；只执行 `SET TIME ZONE` 不会自动转换这些字段。

## 5. 查看软件用户

查看用户总数：

```sql
SELECT count(*) AS user_count FROM "User";
```

查看账号、昵称、身份和关联的商家/DM：

```sql
SELECT id, username, nickname, roles, "activeRole", "merchantId", "dmId"
FROM "User"
ORDER BY username;
```

其中 `player` 是玩家，`merchant` 是商家，`dm` 是 DM。`roles` 是该账号拥有的身份，`activeRole` 是其保存的当前身份。

按用户名或昵称查找，例如查找 `tester01`：

```sql
SELECT id, username, nickname, roles, city, "merchantId", "dmId"
FROM "User"
WHERE username ILIKE '%tester01%' OR nickname ILIKE '%tester01%';
```

只看商家账号或 DM 账号：

```sql
SELECT id, username, nickname, roles, "merchantId", "dmId"
FROM "User"
WHERE 'merchant' = ANY(roles) OR 'dm' = ANY(roles)
ORDER BY username;
```

数据库中的 `password` 是 scrypt 哈希，不能还原为原密码。当前测试账号密码交付在你电脑桌面的 `内测账号-2026-10-23.txt`。不要使用 `SELECT * FROM "User"` 导出或分享整张用户表。

当前没有“实时在线用户列表”运维接口。用户表表示已存在的账号；会话文件记录登录凭据状态，也不能等同于用户此刻在线。

## 6. 查看整体数据量

```sql
SELECT 'users' AS item, count(*) AS total FROM "User"
UNION ALL SELECT 'merchants', count(*) FROM "Merchant"
UNION ALL SELECT 'stores', count(*) FROM "Store"
UNION ALL SELECT 'scripts', count(*) FROM "Script"
UNION ALL SELECT 'dm_profiles', count(*) FROM "DmProfile"
UNION ALL SELECT 'sessions', count(*) FROM "Session"
UNION ALL SELECT 'cars', count(*) FROM "CarGroup"
UNION ALL SELECT 'orders', count(*) FROM "Order"
UNION ALL SELECT 'dm_monthly_plans', count(*) FROM "DmMonthlyPlan"
UNION ALL SELECT 'dm_bookings', count(*) FROM "DmBooking"
UNION ALL SELECT 'community_posts', count(*) FROM "CommunityPost"
UNION ALL SELECT 'group_messages', count(*) FROM "ChatMessage"
UNION ALL SELECT 'direct_messages', count(*) FROM "DirectMessage";
```

2026-10-23 编写本手册时实查：13 个账号、12 个剧本、4 位 DM、11 个场次、5 个订单、0 条 DM 预约记录。这只是当时快照；测试后数量改变属于正常情况。

## 7. 查看剧本、门店和 DM

剧本列表：

```sql
SELECT id, title, type, publisher FROM "Script" ORDER BY title;
```

门店及午晚场开始时间：

```sql
SELECT id, name, city, "merchantId", "noonStartsAt", "eveningStartsAt"
FROM "Store" ORDER BY name;
```

DM 名单与登录账号关联：

```sql
SELECT d.id, d.name, d.alias, d."residentStoreName", u.username
FROM "DmProfile" d
LEFT JOIN "User" u ON u.id = d."userId"
ORDER BY d.name;
```

每位 DM 能在哪个剧本演哪些角色：

```sql
SELECT d.name AS dm_name, s.title AS script_title, r.name AS performance_role,
       c."durationMinutes"
FROM "DmCapability" cap
JOIN "DmProfile" d ON d.id = cap."dmId"
JOIN "DmPerformanceRole" r ON r.id = cap."roleId"
JOIN "DmScriptConfig" c ON c.id = r."configId"
JOIN "Script" s ON s.id = c."scriptId"
ORDER BY d.name, s.title, r.name;
```

演绎角色属于 DM，不等同于玩家座位角色。

## 8. 查看 DM 月度排班和实际预约

查看某月允许上班的日期、午晚场及接车上限，把月份改成要查询的月份：

```sql
SELECT d.name AS dm_name, p.month, p."maxBookings",
       plan_day.value->>'date' AS work_date,
       plan_day.value->'slots' AS allowed_slots
FROM "DmMonthlyPlan" p
JOIN "DmProfile" d ON d.id = p."dmId"
CROSS JOIN LATERAL jsonb_array_elements(p.days) AS plan_day(value)
WHERE p.month = '2026-10'
ORDER BY d.name, work_date;
```

`noon` 是午场，`evening` 是晚场。月度排班表示“可接车”，不代表已经被某辆车占用。`maxBookings` 是该 DM 当月接车上限。

查看已经产生的 DM 预约，包括临时锁定、确认和释放记录：

```sql
SELECT b.id, d.name AS dm_name, b."roleName", b.status,
       b."startsAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai' AS starts_beijing,
       b."endsAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai' AS ends_beijing,
       b."expiresAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai' AS hold_expires_beijing,
       b."carGroupId", b."orderId", s.title AS session_title
FROM "DmBooking" b
JOIN "DmProfile" d ON d.id = b."dmId"
JOIN "CarGroup" cg ON cg.id = b."carGroupId"
JOIN "Session" s ON s.id = cg."sessionId"
ORDER BY b."startsAt" DESC
LIMIT 100;
```

`held` 是支付前临时锁定，`confirmed` 是已确认，`released` 是已释放。临时锁定是否仍有效，还需结合 `expiresAt` 和订单状态判断；取消场次等业务规则也会影响占用，不能仅凭一列状态手工推断可用性。空结果只表示没有预约记录。

兼容旧数据：固定指定 DM 的场次可能没有 `DmBooking` 记录，还应查看：

```sql
SELECT s.id, s.title, d.name AS dm_name, s.status,
       s."startsAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai' AS starts_beijing
FROM "Session" s
JOIN "DmProfile" d ON d.id = s."dmId"
WHERE s."dmSelectionMode" <> 'leader'
ORDER BY s."startsAt" DESC
LIMIT 100;
```

应用中的商家总日历、DM 个人日历会综合上述数据及冲突规则。发布的候选 DM 池本身不占用排班。

## 9. 查看场次和车辆

最近 50 个场次：

```sql
SELECT s.id, s.title, sc.title AS script_title, st.name AS store_name,
       s.slot, s."dmSelectionMode", s.status,
       s."startsAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai' AS starts_beijing,
       s."endsAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai' AS ends_beijing
FROM "Session" s
JOIN "Script" sc ON sc.id = s."scriptId"
JOIN "Store" st ON st.id = s."storeId"
ORDER BY s."startsAt" DESC
LIMIT 50;
```

查看北京时间某一天开始的场次，替换日期即可：

```sql
SELECT id, title, status,
       "startsAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai' AS starts_beijing
FROM "Session"
WHERE ("startsAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai')::date = DATE '2026-10-23'
ORDER BY "startsAt";
```

这里筛的是“当天开始”，不包含前一天开始、持续到当天的场次。

查看某场次的车，把 `替换为场次ID` 改为上面查询到的完整 ID：

```sql
SELECT cg.id, cg."carNumber", cg.capacity, cg.status,
       u.username AS leader_account, u.nickname AS leader_name
FROM "CarGroup" cg
LEFT JOIN "User" u ON u.id = cg."leaderUserId"
WHERE cg."sessionId" = '替换为场次ID'
ORDER BY cg."carNumber";
```

常见场次状态：`scheduled` 已排期、`vip_grabbing` VIP 抢车、`public_grabbing` 公开抢车、`carpooling` 拼车、`formed` 成车、`in_progress` 进行中、`finished` 已结束、`cancelled` 已取消。

## 10. 查看订单和某个玩家的数据

最近 50 个订单：

```sql
SELECT o.id, u.username, u.nickname, s.title AS session_title,
       o."roleName", o.status, o."carGroupId",
       o."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai' AS created_beijing,
       o."paidAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai' AS paid_beijing
FROM "Order" o
JOIN "User" u ON u.id = o."userId"
JOIN "Session" s ON s.id = o."sessionId"
ORDER BY o."createdAt" DESC
LIMIT 50;
```

只查某个玩家，例如 `tester01`：

```sql
SELECT o.id, s.title AS session_title, o."roleName", o.status, o."carGroupId"
FROM "Order" o
JOIN "User" u ON u.id = o."userId"
JOIN "Session" s ON s.id = o."sessionId"
WHERE u.username = 'tester01'
ORDER BY o."createdAt" DESC;
```

按订单状态统计：

```sql
SELECT status, count(*) AS total FROM "Order" GROUP BY status ORDER BY status;
```

| 状态 | 含义 |
| --- | --- |
| `pending_payment` | 待支付 |
| `paid` | 已支付 |
| `cancelled` | 已取消 |
| `refund_pending` | 退款处理中 |
| `refunded` | 已退款 |
| `completed` | 已完结 |

当前仍使用模拟支付。数据库中的“已支付”不代表收到真实资金。

## 11. 导出用户列表到 CSV

先执行 `\q` 退出数据库。以下在 root 的 Linux 终端执行，导出只包含 ID、账号、昵称、身份：

```bash
install -d -m 700 /root/jubensha-exports
umask 077
cd /tmp
sudo -u postgres env PGOPTIONS='-c default_transaction_read_only=on' \
  psql -X -v ON_ERROR_STOP=1 -d jubensha --csv \
  -c 'SELECT id, username, nickname, roles, "activeRole" FROM "User" ORDER BY username;' \
  > /root/jubensha-exports/users.csv
ls -lh /root/jubensha-exports/users.csv
```

然后在**你自己电脑的 PowerShell**下载到下载文件夹：

```powershell
scp -P 22 root@203.0.113.10:/root/jubensha-exports/users.csv "$env:USERPROFILE\Downloads\users.csv"
```

CSV 编码为 UTF-8。如果 Excel 直接打开中文乱码，使用“数据 → 从文本/CSV”，选择 UTF-8 导入。

## 12. 查看图片、程序版本及备份

以下均在 Linux 终端执行：

```bash
readlink -f /srv/jubensha/current
du -sh /srv/jubensha/shared/uploads
find /srv/jubensha/shared/uploads -maxdepth 1 -type f | wc -l
ls -lht /var/backups/jubensha
journalctl -u jubensha-backup.service -n 30 --no-pager
```

查看当前目录中的图片文件名：

```bash
ls -lh /srv/jubensha/shared/uploads
```

手动生成一次备份。**这是写操作，会占用磁盘，但不会清空业务数据：**

```bash
sudo /usr/local/sbin/jubensha-backup
```

该命令输出新备份目录；每份包含 `database.dump`、`uploads.tar.gz`、`server-config.tar.gz`、`auth-sessions.tar.gz` 和 `SHA256SUMS`。现有脚本在线执行，各部分依次备份；高频写入时不保证数据库、图片和会话处于同一瞬间。

检查最新一份备份的文件校验值：

```bash
latest_backup=$(find /var/backups/jubensha -mindepth 1 -maxdepth 1 -type d | sort | tail -n 1)
if [ -n "$latest_backup" ]; then
  sha256sum -c "$latest_backup/SHA256SUMS"
fi
```

正常输出每个文件 `OK`。校验通过证明文件与备份时记录的摘要一致，不代表已完成恢复演练。

每日备份在服务器北京时间 03:30 执行。当前没有自动清理历史备份，也没有自动异地备份，请关注磁盘。备份含服务凭据和会话信息，不要放进公开下载目录。恢复备份会覆盖现有数据，需另行制定恢复步骤。

## 13. 检查 HTTPS 和证书

匿名探测接口：

```bash
curl --silent --show-error --output /dev/null \
  --write-out 'HTTP %{http_code}\n' https://203.0.113.10/api/home
```

当前未登录时预期 `HTTP 401`，说明 HTTPS 入口可达且接口要求登录。它不能单独证明登录、数据库业务或实时消息全流程正常。`403` 是权限不足，`429` 是请求过频，`502` 常见于后端未运行或代理异常。

查看证书及续期日志：

```bash
/opt/certbot/bin/certbot certificates
systemctl status jubensha-cert-renew.timer --no-pager
journalctl -u jubensha-cert-renew.service -n 50 --no-pager
```

当前公网 IP 使用约六天有效的短期证书，每天两次自动检查续期；要关注实际到期日期与续期结果。80 端口承担证书验证，443 承担手机 HTTPS/WSS 连接。无需向公网开放内部的 4000、5432 或 8000 端口。

## 14. 需要时重启服务

这些是维护操作，执行期间会出现短暂中断。先看日志定位问题，再重启对应服务。

只重启后端：

```bash
sudo systemctl restart jubensha-backend
systemctl is-active jubensha-backend
journalctl -u jubensha-backend -n 30 --no-pager
```

只重启实时消息：

```bash
sudo systemctl restart jubensha-realtime
systemctl is-active jubensha-realtime
```

修改过 Nginx 配置后，先检查，再平滑加载：

```bash
sudo nginx -t && sudo systemctl reload nginx
```

查询时不要频繁重启数据库。若确需重启数据库，使用 `sudo systemctl restart postgresql@17-main`，并检查后端能否恢复连接。重启服务本身不会删除业务数据。

## 15. 新增测试玩家或重置密码（按需操作）

这部分**会修改账号**，日常查看不需要执行。当前没有公开注册入口；已有账号管理工具支持 `tester01` 至 `tester20` 的普通玩家序列，不提供任意新建商家/DM 的命令。商家与 DM 的关联资料不能仅靠改一列角色完成。

执行前先手动备份。下面例子把玩家序列扩展到 `tester06`；已存在且已配置密码的账号会跳过，不会因数量变小而删除多余账号。未配置哈希的遗留账号也会被初始化，所以应在现有部署上按需使用。

完整复制以下代码到 root 的 Linux 终端：

```bash
TEST_PLAYER_COUNT=6 TEST_RESET_USERNAME='' python3 - <<'PY'
import os
from pathlib import Path
import subprocess

env = os.environ.copy()
for line in Path('/etc/jubensha/backend.env').read_text().splitlines():
    text = line.strip()
    if not text or text.startswith('#'):
        continue
    key, value = text.split('=', 1)
    value = value.strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in ('"', "'"):
        value = value[1:-1]
    env[key.strip()] = value

env['USE_PRISMA'] = 'true'
env['TEST_ACCOUNT_OUTPUT'] = '/root/jubensha-deploy/test-accounts.json'
env['TEST_PLAYER_COUNT'] = os.environ['TEST_PLAYER_COUNT']
env['TEST_RESET_USERNAME'] = os.environ.get('TEST_RESET_USERNAME', '')
subprocess.run(
    ['/usr/local/bin/node', 'dist/provision-test-accounts.js'],
    cwd='/srv/jubensha/current', env=env, check=True,
)
PY
```

如果要重置 `tester01` 的密码，使用同一整段代码，只把第一行替换为：

```bash
TEST_PLAYER_COUNT=0 TEST_RESET_USERNAME='tester01' python3 - <<'PY'
```

上面这一行不能单独执行，必须连同 Python 正文和最后的 `PY` 一起执行。新密码随机生成，账号清单更新在 `/root/jubensha-deploy/test-accounts.json`，仅 root 可读；不会直接打印到日志，也不会自动同步你电脑桌面的旧清单。

如需取回清单，在**本机 PowerShell**执行下列命令，下载后仅向每个人发送其对应账号：

```powershell
scp -P 22 root@203.0.113.10:/root/jubensha-deploy/test-accounts.json "$env:USERPROFILE\Downloads\jubensha-test-accounts-private.json"
```

这是包含全部账号明文密码的私有文件，请妥善保管。重置后旧密码及该账号旧 API 会话失效，已签发的实时消息令牌最长仍可能有效五分钟。不需要重启整个服务器。

不要使用 `source /etc/jubensha/backend.env` 加载环境：现有连接串含 shell 特殊字符。上面的 Python 代码直接读取并通过进程环境传递，不把配置当 shell 命令执行。

## 16. 常见问题怎么查

| 现象 | 先检查 |
| --- | --- |
| 所有人都无法登录或加载 | 四个服务状态、HTTPS 探测、后端与 Nginx 错误日志 |
| 只有一个账号登录失败 | 第 5 节确认用户名；账号密码是否被重置；是否收到 429 限速 |
| 登录提示 429 | 停止反复尝试，等待限速窗口恢复；应用层失败窗口为 15 分钟 |
| 普通页面正常，聊天不更新 | `jubensha-realtime` 状态及日志；再用两部手机互发消息确认 |
| 手机上的数据与本地开发网页不同 | 确认页面连接云数据库；开发环境可能连接本机，两个数据库互不自动同步 |
| 浏览器打开公网 IP 是 404 | 当前未部署公网前端页面，属于预期行为 |
| 某天排班是空的 | 检查月份、允许上班日期、DM 预约和旧固定 DM 场次；空排班不等于服务故障 |
| 终端时间与手机相差八小时 | 按第 4 节转换 UTC 字段，核对服务器时区 |
| 手机操作失败后担心重复下单 | 先查询订单与预约，再决定是否重试；网络恢复不会自动重发写操作 |
| 备份或上传报磁盘错误 | `df -h /`，再检查备份目录和图片目录占用 |

## 17. 日常操作边界

查看资料使用本手册只读连接；修改排班、发布场次、选 DM、下单、支付等通过软件完成，让业务规则处理关联数据。

不要在云数据库运行 `db:seed`、`prisma migrate reset`、`TRUNCATE`、直接 `DELETE/UPDATE` 或覆盖式导入；不要直接编辑登录会话 JSON。用户、订单、车、角色锁和 DM 预约互有关联，手工改其中一张表可能破坏流程。

`/etc/jubensha/backend.env`、`/etc/jubensha/centrifugo.json`、账号清单和配置备份包含秘密，不要把原文贴进聊天或截图。本文未包含服务器密码、数据库密码或测试账号密码。

核验记录：2026-10-23 只读检查了云端服务、表字段和数据量、定时任务、备份脚本、证书及匿名 HTTPS 响应；查询示例已在云端只读连接执行。重启、账号新增/重置、导出和手动备份属于按需操作，本次编写手册未执行这些变更。
