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
const detailPage = read("src/pages/detail/index.vue");
const apiFile = read("src/lib/api.ts");
const createScriptPath = path.join(root, "src/pages/merchant/script-create.vue");
const createScriptPage = fs.existsSync(createScriptPath) ? read("src/pages/merchant/script-create.vue") : "";

assert(homePage.includes("剧本库"), "home page should include a script library module");
assert(homePage.includes("添加剧本"), "merchant users should see add script action in script library");
assert(homePage.includes("goCreateScript"), "home page should navigate to merchant script creation");
assert(fs.existsSync(createScriptPath), "merchant script creation page should exist");
assert(pagesJson.includes('"path": "pages/merchant/script-create"'), "pages.json should register merchant script creation page");
assert(createScriptPage.includes("角色列表"), "merchant script page should support character list input");
assert(detailPage.includes("给这个剧本评分"), "script detail should expose rating form");
assert(detailPage.includes("submitScriptReview"), "script detail should submit script reviews");
assert(apiFile.includes("createMerchantScript"), "api client should expose createMerchantScript");
assert(apiFile.includes("rateScript"), "api client should expose rateScript");
assert(detailPage.includes("ratingStars"), "script detail should render rating as star symbols");
assert(homePage.includes("ratingStars"), "home rating displays should render star symbols");

console.log("script library ui smoke check passed");
