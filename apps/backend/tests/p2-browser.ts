// Optional cross-application regression. Uses an in-memory API, local Centrifugo and an isolated H5 build.
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import fastifyStatic from "@fastify/static";
import { createRequire } from "node:module";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildApp } from "../src/app.js";
import { hashPassword } from "../src/auth.js";
import { createSeedState } from "../src/seed.js";
import { JubenService } from "../src/services.js";
import { InMemoryStateStore } from "../src/store.js";

const runBrowser = createRequire(import.meta.url)("../../frontend/scripts/check-p2-flow.cjs");
const frontend = fileURLToPath(new URL("../../frontend/", import.meta.url));
const random = () => randomBytes(32).toString("hex");

async function fixture(password: string) {
  const state = createSeedState({ includeAiExamples: false });
  state.sessions = []; state.carGroups = []; state.orders = []; state.locks = [];
  state.communityPosts = []; state.chats = []; state.reminders = []; state.invitations = [];
  const hash = await hashPassword(password);
  for (const user of state.users) {
    user.password = hash;
    user.city = "苏州";
    user.publicProfileEnabled = true;
    user.preferredScriptTypes = ["user-aurora", "user-caden"].includes(user.id) ? ["硬核"] : [];
    user.avatarUrl = undefined;
  }
  Object.assign(state.stores[0], { name: "苏州试演馆", city: "苏州", address: "苏州 · 本地测试场地" });
  const dm = state.dms[0];
  state.dms = ["陆野", "沈知言", "苏晚", "顾星河"].map((name, i) => ({
    ...dm, id: i ? "dm-" + i : dm.id, userId: i ? "actor-" + i : dm.userId, name, alias: name, city: "苏州", avatar: ""
  }));
  const script = state.scripts.find(s => s.id === "script-qian-dao-1")!;
  script.metadata = { ...script.metadata, tags: ["展会", "硬核"] };
  script.reviews = [{ id: "qa-review", userId: "user-nova", rating: 4.5, nickname: "Nova", excerpt: "体验不错" }];
  for (const item of state.scripts) item.cover = "";
  state.dmScriptConfigs = [{
    id: "config", merchantId: "merchant-mist", scriptId: script.id, durationMinutes: 660,
    roles: [{ id: "host", name: "引路人", summary: "开场引导" }, { id: "narrator", name: "旁白", summary: "串联各幕" }],
    capabilities: state.dms.map(d => ({ dmId: d.id, roleIds: ["host", "narrator"] }))
  }];
  const day = 86400000;
  const date = new Date(Date.now() + 8 * day).toISOString().slice(0, 10);
  state.dmMonthlyPlans = state.dms.map(d => ({
    id: "plan-" + d.id, dmId: d.id, month: date.slice(0, 7), maxBookings: 4, days: [{ date, slots: ["noon"] }]
  }));
  const service = new JubenService(state);
  service.publishSession({
    operatorUserId: "user-merchant", scriptId: script.id, storeId: "store-mist", dmSelectionMode: "leader",
    title: "苏州试演 · " + script.title, date, slot: "noon", dmCandidateIds: state.dms.map(d => d.id), price: 188,
    vipEnabled: false, publicWindowStartsAt: new Date(Date.now() - day).toISOString(),
    grabEndsAt: new Date(Date.now() + 4 * day).toISOString(), carpoolEndsAt: date + "T11:00:00+08:00",
    roles: [{ name: "阿南", summary: "试演角色甲" }, { name: "小雨", summary: "试演角色乙" }]
  });
  service.createCommunityPost({
    authorUserId: "user-caden", channel: "script", title: "行前准备和穿搭建议", body: "出发前询问道具是否需要自备。",
    images: [], topics: ["穿搭"], city: "苏州", spoilerLevel: "no_spoiler", scriptId: script.id
  });
  return new InMemoryStateStore(state);
}

async function localPort() {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

async function run() {
  const temp = await realpath(tmpdir());
  const root = await mkdtemp(join(temp, "jubensha-p2-flow-"));
  const password = random();
  const apiKey = random();
  const jwt = random();
  const port = await localPort();
  const h5 = join(root, "h5");
  Object.assign(process.env, {
    REALTIME_ENABLED: "true", CENTRIFUGO_URL: "http://127.0.0.1:" + port, CENTRIFUGO_API_KEY: apiKey, CENTRIFUGO_JWT_SECRET: jwt
  });
  const app = await buildApp(await fixture(password), { sessionFile: join(root, "sessions.json") });
  let realtime: ChildProcess | undefined;
  try {
    // Serve the document from the actual loopback origin. A synthetic Playwright
    // document does not have the same local-network context for WebSockets.
    await mkdir(h5);
    await app.register(fastifyStatic, { root: h5, decorateReply: false, prefix: "/" });
    const origin = await app.listen({ host: "127.0.0.1", port: 0 });
    const config = join(root, "centrifugo.json");
    await writeFile(config, JSON.stringify({
      http_server: { address: "127.0.0.1", port },
      client: { token: { hmac_secret_key: jwt }, allowed_origins: [origin] },
      http_api: { key: apiKey }, admin: { enabled: false },
      channel: { namespaces: ["user", "chat", "car", "community"].map(name => ({ name, allow_subscribe_for_client: false })) }
    }), { mode: 0o600 });
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("CENTRIFUGO_")));
    realtime = spawn(process.env.CENTRIFUGO_BIN || "centrifugo", ["--config", config], {
      cwd: root, windowsHide: true, stdio: process.env.P2_TRACE ? "inherit" : "ignore", env
    });
    await once(realtime, "spawn");
    const compiler = spawn(process.execPath, ["node_modules/@dcloudio/vite-plugin-uni/bin/uni.js", "build", "-p", "h5"], {
      cwd: frontend, windowsHide: true, stdio: "inherit",
      env: { ...env, UNI_OUTPUT_DIR: h5, VITE_API_BASE_URL: origin, VITE_REALTIME_URL: "ws://127.0.0.1:" + port + "/connection/websocket" }
    });
    const [result] = await once(compiler, "exit");
    if (result !== 0) throw Error("Isolated H5 build failed");
    if (realtime.exitCode !== null) throw Error("Local Centrifugo failed to start. Check CENTRIFUGO_BIN and configuration version.");
    if (process.env.P2_TRACE) console.log("Local endpoints", origin, port);
    await runBrowser({ password, origin });
  } finally {
    if (realtime?.pid && realtime.exitCode === null && realtime.signalCode === null) {
      const stopped = once(realtime, "exit");
      realtime.kill();
      await stopped;
    }
    await app.close();
    const target = await realpath(root);
    if (dirname(target) === temp && basename(target).startsWith("jubensha-p2-flow-")) {
      await rm(target, { recursive: true, force: true, maxRetries: 3 });
    }
  }
}

await run();
