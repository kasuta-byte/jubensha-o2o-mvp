const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, "src", file), "utf8");
const home = read("pages/home/index.vue");
const merchant = read("pages/merchant/session-create.vue");
const order = read("pages/order/index.vue");
const messages = read("pages/messages/index.vue");
const carGroup = read("pages/car-group/index.vue");
const profile = read("pages/profile/index.vue");
const api = read("lib/api.ts");
const pages = fs.readFileSync(path.join(root, "src", "pages.json"), "utf8");

const checks = [
  [merchant, "carCountText", "商家发布页有车次数量输入"],
  [merchant, "capacity-preview", "商家发布页有容量预览"],
  [home, "compact-session-card", "首页使用紧凑场次卡"],
  [order, "车次 {{ car.carNumber }}", "订单页展示车次编号"],
  [order, "好友优先", "订单页展示好友优先状态"],
  [order, "selectedCarGroupId", "订单页先选车次"],
  [order, "createCarGroupOrder", "订单页提交车次订单"],
  [order, "模拟支付（测试）", "订单页提供模拟支付入口"],
  [order, "payOrder", "订单页调用模拟支付接口"],
  [order, "待模拟支付", "订单页显示待支付状态"],
  [order, "simulatePay", "订单页执行模拟支付"],
  [carGroup, "好友", "车次管理邀请范围提示好友"],
  [order, "仅 leader 邀请可进入", "订单页阻断私有车次"],
  [messages, "acceptInvitation", "消息页接受邀请"],
  [messages, "rejectInvitation", "消息页拒绝邀请"],
  [carGroup, "createInvitation", "车次页发送邀请"],
  [carGroup, "revokeInvitation", "车次页撤回邀请"],
  [profile, "管理车次 / 邀请玩家", "我的页面进入车次管理"],
  [api, "/api/car-groups/", "API 客户端包含车次接口"],
  [pages, "pages/car-group/index", "车次页面已注册"]
  ,[order, "sameSessionPlayers", "场次结束后展示同场玩家"]
  ,[order, "listSameSessionPlayers", "同场玩家使用后端接口"]
];

for (const [content, needle, label] of checks) {
  if (!content.includes(needle)) throw new Error(`UI check failed: ${label}`);
}

console.log(`car-group UI checks passed: ${checks.length}`);
