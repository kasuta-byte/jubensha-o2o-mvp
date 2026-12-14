const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8");
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const pagesJson = read("src/pages.json");
const homePage = read("src/pages/home/index.vue");
const apiFile = read("src/lib/api.ts");
const libraryPagePath = path.join(root, "src/pages/script-library/index.vue");

assert(homePage.includes("pages/script-library/index"), "home page should link to the searchable script catalog");
assert(pagesJson.includes('"path": "pages/script-library/index"'), "pages.json should register the script catalog page");
assert(apiFile.includes("listScripts"), "api client should expose paginated script catalog search");
assert(fs.existsSync(libraryPagePath), "script catalog page should exist");
const libraryPage = read("src/pages/script-library/index.vue");
assert(libraryPage.includes("api.listScripts"), "script catalog should load results from the catalog API");
assert(libraryPage.includes("pageSize"), "script catalog should support pagination");
assert(libraryPage.includes("typeOptions"), "script catalog should expose topic filters");

console.log("script catalog ui smoke check passed");
