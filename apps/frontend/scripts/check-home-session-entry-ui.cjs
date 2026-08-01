const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const homePage = read("src/pages/home/index.vue");

assert(homePage.includes("home-entry-board"), "home page should promote directly enterable session lists");
assert(homePage.includes("session-card__status"), "session cards should show whether the player can enter now");
assert(homePage.includes("session-card__roles"), "session cards should preview selectable roles");
assert(homePage.includes("session-card__cta-row"), "session cards should expose a direct order action");
assert(homePage.includes("visibleGrabSessions"), "home page should filter grab sessions that can still be entered");
assert(homePage.includes("visibleCarpoolSessions"), "home page should filter carpool sessions that can still be entered");
assert(homePage.includes("refresher-enabled"), "home page should support pull to refresh");
assert(homePage.includes("refreshHome"), "home page should expose a refresh action");
assert(homePage.includes("communityHighlights"), "home page should surface real community highlights");
assert(homePage.includes("goCommunityPost"), "home page should link highlights to community details");
assert(homePage.includes("communityTopics"), "home page should surface active community topics");
assert(homePage.includes("exploreCommunityTopic"), "home topics should open a filtered community feed");
assert(homePage.includes("loading"), "home page should expose loading feedback");
assert(homePage.includes("hero__quick"), "home page should offer search intent shortcuts");
assert(homePage.includes("goSearch('grab')"), "home page should link the grab shortcut to search");

console.log("home session entry ui smoke check passed");
