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
  [home, "车次 {{ car.carNumber }}", "首页展示车次编号"],
  [home, "leader 邀请中", "首页展示 leader 状态"],
  [order, "selectedCarGroupId", "订单页先选车次"],
  [order, "createCarGroupOrder", "订单页提交车次订单"],
  [order, "仅 leader 邀请可进入", "订单页阻断私有车次"],
  [messages, "acceptInvitation", "消息页接受邀请"],
  [messages, "rejectInvitation", "消息页拒绝邀请"],
  [carGroup, "createInvitation", "车次页发送邀请"],
  [carGroup, "revokeInvitation", "车次页撤回邀请"],
  [profile, "管理车次 / 邀请玩家", "我的页面进入车次管理"],
  [api, "/api/car-groups/", "API 客户端包含车次接口"],
  [pages, "pages/car-group/index", "车次页面已注册"]
];

for (const [content, needle, label] of checks) {
  if (!content.includes(needle)) throw new Error(`UI check failed: ${label}`);
}

console.log(`car-group UI checks passed: ${checks.length}`);
