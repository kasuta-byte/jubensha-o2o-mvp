const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

const pagesJson = read("src/pages.json");
const profilePage = read("src/pages/profile/index.vue");
const loginPath = path.join(root, "src/pages/login/index.vue");

assert(fs.existsSync(loginPath), "login page should exist at src/pages/login/index.vue");
assert(pagesJson.includes('"path": "pages/login/index"'), "pages.json should register pages/login/index");
assert(profilePage.includes("goLogin"), "profile page should expose a login action");
assert(profilePage.includes("logout"), "profile page should expose a logout action");
assert(profilePage.includes("store.isLoggedIn"), "profile page should branch on login state");

console.log("auth ui smoke check passed");
