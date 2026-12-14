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
assert(homePage.includes("onPullDownRefresh(refreshHome)"), "home page should support page pull to refresh");
assert(homePage.includes("refreshHome"), "home page should expose a refresh action");
assert(homePage.includes("loading"), "home page should expose loading feedback");
assert(homePage.includes("quick-entry-rail"), "home page should offer search intent shortcuts");
assert(homePage.includes("recommendedSessions"), "home page should derive a compact recommended session list");
assert(homePage.includes("slice(0, 2)"), "home page should limit recommendations to two sessions");
assert(homePage.includes("goAllSessions"), "home page should link compact recommendations to the full session search");
assert(homePage.includes("compact-session-card"), "home page should render compact session cards");
assert(/\.compact-session-card\s*\{/.test(homePage), "home page should define compact session card layout");
assert(!homePage.includes("changeGrabSort"), "home page should not keep the old large grab sort controls");
assert(!homePage.includes("changeCarpoolSort"), "home page should not keep the old large carpool sort controls");
assert(homePage.includes("discovery-search"), "player home should expose a discovery search input");
assert(homePage.includes("player-discovery-page"), "player home should use the community discovery shell");
assert(homePage.includes("discovery-topbar"), "player home should expose the dark discovery top bar");
assert(homePage.includes("discovery-search"), "player home should expose the primary search field");
assert(homePage.includes("quick-entry-rail"), "player home should expose quick entry actions");
assert(homePage.includes("goCommunitySearch"), "player home search should route to the existing search flow");
assert(homePage.includes("merchant-dashboard"), "home page should render a merchant dashboard for merchant users");
assert(homePage.includes("发布场次"), "merchant home should expose publish session action");
assert(homePage.includes("本店剧本"), "merchant home should show owned scripts");
assert(homePage.includes("本店 DM"), "merchant home should show owned dms");
assert(homePage.includes("正在进行"), "merchant home should show active sessions");
assert(homePage.includes("未开始"), "merchant home should show upcoming sessions");
assert(homePage.includes('v-else class="player-discovery-page"'), "player discovery layout should be isolated from merchant home");
assert(!homePage.includes('v-if="!isMerchant" class="hero panel midnight-hero"'), "player home should remove the old oversized hero");
assert(!homePage.includes("社区精选") && homePage.includes("同城拼本"), "home uses local sessions instead of a duplicate feed");
assert(homePage.includes("抢车 / 拼车") && homePage.includes("@click=\"goAllSessions\""), "home links to a shared scene list");
console.log("home session entry ui smoke check passed");
