// Run with a compiled App-Plus directory. Exercise Vue plugin installation without a native WebView.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const vue = require("vue");
const dir = process.argv[2] || path.resolve(__dirname, "../dist/build/app");
const appService = fs.readFileSync(path.join(dir, "app-service.js"), "utf8");
const routeFile = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../src/pages.json"), "utf8"));

for (const intl of [undefined, {}, Intl]) {
  let app, mounted;
  const routes = new Set();
  const api = {
    ...vue,
    createVueApp(options) {
      app = vue.createSSRApp(options);
      app.mount = target => { mounted = target; };
      return app;
    }
  };
  try {
    vm.runInNewContext(appService, {
      Vue: api, Intl: intl, uni: {}, __uniConfig: { styles: {} },
      __definePage: url => routes.add(url), console, setTimeout, clearTimeout, setInterval, clearInterval
    }, { timeout: 10000 });
  } catch (cause) {
    throw new Error("App bootstrap failed: " + cause.message);
  }
  assert.equal(mounted, "#app");
  for (const { path: route } of routeFile.pages) {
    if (fs.existsSync(path.resolve(__dirname, "../src", route + ".vue"))) assert.ok(routes.has(route), route);
  }
  assert.ok(app.config.globalProperties.$displayClass.includes("display-theme-rose"));
  console.log("App mounted with", routes.size, "routes and", intl === undefined ? "no Intl" : intl === Intl ? "full Intl" : "no Intl.Collator");
}
