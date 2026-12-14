const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const pagesJson = read("src/pages.json");
const homePage = read("src/pages/home/index.vue");
const apiFile = read("src/lib/api.ts");
const createPagePath = path.join(root, "src/pages/merchant/session-create.vue");
const createPage = fs.existsSync(createPagePath) ? read("src/pages/merchant/session-create.vue") : "";

assert(fs.existsSync(createPagePath), "merchant publish page should exist");
assert(pagesJson.includes('"path": "pages/merchant/session-create"'), "pages.json should register merchant publish page");
assert(homePage.includes("goMerchantPublish"), "merchant home should expose merchant publish entry");
assert(apiFile.includes("publishMerchantSession"), "api client should expose publishMerchantSession");
assert(createPage.includes("场次类型"), "merchant publish page should expose session type selection");
assert(createPage.includes("角色模板"), "merchant publish page should expose role templates");
assert(createPage.includes("首轮白名单"), "merchant publish page should expose first-round whitelist");
assert(!createPage.includes("/pages/order/index?sessionId=${session.id}"), "merchant publish should not redirect to player order page");
assert(createPage.includes("switchTab") && createPage.includes("/pages/home/index"), "merchant publish should return to home dashboard");
assert(createPage.includes("picker-view"), "merchant publish page should use wheel time pickers");
assert(createPage.includes("wheel-time"), "merchant publish page should use shared wheel time helper");
assert(createPage.includes("timeErrors"), "merchant publish page should validate time order");

console.log("merchant publish ui smoke check passed");
