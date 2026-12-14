const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const helperPath = path.join(root, "src", "lib", "player-ui.ts");
assert(fs.existsSync(helperPath), "shared player UI helper missing");

const app = read("src/App.vue");
const home = read("src/pages/home/index.vue");
const search = read("src/pages/search/index.vue");
const community = read("src/pages/community/index.vue");
const messages = read("src/pages/messages/index.vue");
const detail = read("src/pages/detail/index.vue");
const helper = read("src/lib/player-ui.ts");
const format = read("src/lib/format.ts");

assert(app.includes("--midnight-bg"), "midnight theme tokens missing");
assert(app.includes("uni-scroll-view"), "scroll view box sizing guard missing");
// The consolidated session search uses the script's published tags. The old
// mood helper derived labels from title length and is no longer a discovery filter.
const homeTemplate = home.split("<script")[0];
assert(homeTemplate.includes('@click="goAllSessions"') && home.includes("/pages/search/index?category=session"), "home must link to session filters");
assert(homeTemplate.includes('class="compact-session-list"') && homeTemplate.includes('v-for="session in recommendedSessions"'), "home session recommendations missing");
assert(search.includes("全部剧本标签") && search.includes("item.scriptTags") && search.includes("resultTags(item).includes(scriptType.value)"), "session search must apply published tags");
assert(!home.includes("matchesEmotion(") && !search.includes("matchesEmotion("), "do not invent moods from title length");
assert(community.includes("community-intent-topics"), "community intent topics missing");
assert(messages.includes("message-action-groups"), "message action groups missing");
assert(detail.includes("session-rule-summary"), "session rule summary missing");
assert(helper.includes("getSessionMoodTags"), "shared mood helper missing");
assert(helper.includes("getSessionStateCopy"), "shared state helper missing");
assert(format.includes("ratingStars"), "shared rating star formatter missing");

console.log("emotional player UI smoke check passed");
