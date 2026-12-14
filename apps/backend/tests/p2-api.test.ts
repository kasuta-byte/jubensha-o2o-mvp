import assert from "node:assert/strict";
import test from "node:test";
import { buildApp } from "../src/app.js";
import { hashPassword } from "../src/auth.js";
import { createSeedState } from "../src/seed.js";
import { InMemoryStateStore } from "../src/store.js";

test("rankings, friend suggestions and connection details respect the authenticated viewer", async () => {
  const state = createSeedState();
  const password = "p2-local-auth-test";
  state.users[0].password = await hashPassword(password);
  const app = await buildApp(new InMemoryStateStore(state));
  try {
    const login = await app.inject({ method: "POST", url: "/api/auth/password", payload: { username: state.users[0].username, password } });
    assert.equal(login.statusCode, 200);
    const headers = { authorization: "Bearer " + login.json().token };
    for (const url of ["/api/scripts/rankings?board=popular", "/api/friends/suggestions", "/api/me/connection", "/api/drop-alerts"]) {
      assert.equal((await app.inject({ url })).statusCode, 401, url);
      const response = await app.inject({ url, headers });
      assert.equal(response.statusCode, 200, response.body);
      assert.equal(response.headers["cache-control"], "no-store");
    }
    for (const query of ["", "board=other", "board=popular&page=0", "board=exhibition&pageSize=25", "board=hardcore&page=1.5"]) {
      assert.equal((await app.inject({ url: "/api/scripts/rankings?" + query, headers })).statusCode, 400, query);
    }
    const ranking = (await app.inject({ url: "/api/scripts/rankings?board=hardcore&pageSize=1", headers })).json();
    assert.equal(ranking.board, "hardcore");
    assert.equal(ranking.pageSize, 1);
    assert.ok(Array.isArray(ranking.items));
    for (const path of ["/api/friends/suggestions", "/api/drop-alerts", "/api/me/connection"]) {
      assert.equal((await app.inject({ url: path + "?userId=user-caden", headers })).statusCode, 403);
    }
    const ip = await app.inject({ url: "/api/me/connection", headers: { ...headers, "x-forwarded-for": "203.0.113.2" }, remoteAddress: "198.51.100.16" });
    assert.deepEqual(Object.keys(ip.json()).sort(), ["checkedAt", "ip"]);
    assert.equal(ip.json().ip, "198.51.100.16");
    assert.ok(Number.isFinite(Date.parse(ip.json().checkedAt)));
    const proxied = await app.inject({ url: "/api/me/connection", headers: { ...headers, "x-forwarded-for": "2001:db8::123" }, remoteAddress: "127.0.0.1" });
    assert.equal(proxied.json().ip, "2001:db8::123");
    assert.ok(!(await app.inject({ url: "/api/me/user-aurora", headers })).body.includes("2001:db8::123"));
  } finally {
    await app.close();
  }
});
