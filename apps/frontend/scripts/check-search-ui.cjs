const fs = require("node:fs");
const path = require("node:path");

const searchPage = fs.readFileSync(path.join(__dirname, "..", "src/pages/search/index.vue"), "utf8");
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

assert(searchPage.includes("loading"), "search should expose a loading state");
assert(searchPage.includes("loadError"), "search should expose a retryable error state");
assert(searchPage.includes("hasSearched"), "search should distinguish initial and empty states");
assert(searchPage.includes("retrySearch"), "search should provide a retry action");
assert(searchPage.includes("requestVersion"), "search should ignore stale responses");
assert(searchPage.includes(":disabled=\"loading\""), "search should guard duplicate submissions");
assert(searchPage.includes("onLoad"), "search should accept a navigation context");
assert(searchPage.includes("applySearchType"), "search should apply a valid requested search type");

console.log("search ui smoke check passed");
