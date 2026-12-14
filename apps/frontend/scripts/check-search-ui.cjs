const fs = require("node:fs");
const path = require("node:path");

const searchPage = fs.readFileSync(path.join(__dirname, "..", "src/pages/search/index.vue"), "utf8");
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

assert(searchPage.includes("loading"), "search should expose a loading state");
assert(searchPage.includes("loadError"), "search should expose a retryable error state");
assert(searchPage.includes("hasSearched"), "search should distinguish initial and empty states");
assert(searchPage.includes("requestVersion"), "search should ignore stale responses");
assert(searchPage.includes("onLoad"), "search should accept a navigation context");
assert(searchPage.includes("applySearchContext"), "search should apply a valid requested search context");
assert(searchPage.includes('value: "session"'), "search should expose a session category");

assert(searchPage.includes("重新搜索") && searchPage.includes("scope"), "search has retry and scene scopes");
assert(searchPage.includes('ref<Scope>("available")'), "session search defaults to actionable results");
console.log("search ui smoke check passed");
