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
assert(read("src/pages/profile/settings.vue").includes("store.logout"), "profile settings should expose account logout");
assert(profilePage.includes("store.isLoggedIn"), "profile page should branch on login state");
assert(!profilePage.includes("goMerchantPublish"), "profile page should not own merchant publishing");
assert(profilePage.includes("avatarUrl"), "profile page should show a real avatar when available");
assert(profilePage.includes("goProfileEdit"), "profile page should expose profile editing");
assert(profilePage.includes("goPreferences"), "profile page should expose play preferences");
assert(profilePage.includes("goSettings"), "profile page should expose notification and privacy settings");
assert(profilePage.includes("goPublicProfile"), "profile page should expose public profile");
assert(profilePage.includes("goFriends"), "profile page should expose friends");
assert(profilePage.includes("profile-page"), "profile page should use the redesigned surface");
assert(profilePage.includes("profile-topbar"), "profile page should expose the identity topbar");
assert(profilePage.includes("profile-summary"), "profile page should expose account summary");
assert(profilePage.includes("profile-menu-grid"), "profile page should expose grouped shortcuts");
assert(read("src/pages/friends/index.vue").includes("listFriends"), "friends page should load friends");
assert(read("src/pages/friends/index.vue").includes("删除"), "friends page should expose delete friend");
assert(read("src/pages/friends/index.vue").includes("拉黑"), "friends page should expose block friend");
assert(read("src/pages/friends/index.vue").includes("邀请进场"), "friends page should expose session invitation");
assert(read("src/pages/friends/invite.vue").includes("listInvitableSessions"), "friend invitation should load invitable sessions");
assert(read("src/pages/friends/invite.vue").includes("roleId"), "friend invitation should select a role");
assert(read("src/pages/friends/invite.vue").includes("选择场次"), "friend invitation should select a session");
assert(read("src/pages/friends/invite.vue").includes("选择车次"), "friend invitation should select a car group");
assert(read("src/pages/friends/invite.vue").includes("发送进场邀请"), "friend invitation should submit a session invitation");
assert(read("src/pages/direct-chat/index.vue").includes("sendDirectMessage"), "direct chat should send friend messages");
assert(read("src/pages/profile/edit.vue").includes("uploadProfileAvatar"), "profile edit should upload avatars");
assert(read("src/pages/profile/preferences.vue").includes("acceptLastMinute"), "profile preferences should expose carpool preference");
assert(read("src/pages/profile/settings.vue").includes("publicEnabled"), "profile settings should expose public visibility");
assert(read("src/pages/profile/public.vue").includes("getPublicProfile"), "public profile should use public profile API");
assert(pagesJson.includes('"path": "pages/profile/public"'), "public profile page should be registered");

console.log("auth ui smoke check passed");
