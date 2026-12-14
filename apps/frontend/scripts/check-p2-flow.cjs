// Run via apps/backend's test:p2-browser. No requests are sent to the configured public API.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

module.exports = async function runBrowser({ origin, password }) {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
  const errors = [];
  const deliveries = [];
  const channels = new Map();
  const messages = "pages/messages/index";
  const search = "pages/search/index?category=session&availability=all";

  async function login(username, width = 390, large = false) {
    const context = await browser.newContext({
      viewport: { width, height: 840 }, isMobile: true, hasTouch: true, locale: "zh-CN",
      timezoneId: "Asia/Shanghai", serviceWorkers: "block"
    });
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) {
        if (url.pathname.startsWith("/api/")) errors.push("Unexpected API destination");
        return route.abort();
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", error => errors.push(username + " " + error.message));
    page.on("response", res => {
      const url = new URL(res.url());
      if (res.status() >= 400 && url.pathname.startsWith("/api/")) errors.push(username + " " + res.status() + " " + url.pathname);
    });
    page.on("websocket", socket => {
      const ws = new URL(socket.url());
      const id = username + "@" + ws.origin;
      socket.on("socketerror", error => errors.push(id + " " + page.url().split("?")[0] + " " + error));
      socket.on("framereceived", frame => {
        const data = String(frame.payload);
        if (data.includes('"subscribe"')) channels.set(socket, id);
        if (data.includes("car.dropped")) deliveries.push(username);
      });
      socket.on("close", () => channels.delete(socket));
    });
    const click = text => page.getByText(text, { exact: true }).last().click();
    const wait = text => page.getByText(text, { exact: true }).last().waitFor();
    // Wait for the server's subscription acknowledgement, not just a rendered
    // menu. A hard reload during login would cancel the pending handshake.
    const withSubscription = async navigate => {
      const ready = page.waitForEvent("websocket").then(socket =>
        socket.waitForEvent("framereceived", { predicate: frame => String(frame.payload).includes('"subscribe"'), timeout: 15000 })
      );
      await Promise.all([ready, navigate()]);
    };
    const open = async route => {
      await page.goto("about:blank");
      await withSubscription(() => page.goto(origin + "/#/" + route));
    };
    const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2), username + " overflow");
    await page.goto(origin + "/#/pages/login/index");
    await page.locator(".field input").first().fill(username);
    await page.locator(".field input").last().fill(password);
    await withSubscription(() => click("账号密码登录"));
    await page.waitForURL(/pages\/profile\/index/);
    await wait("我的订单");
    if (large) {
      await open("pages/profile/settings");
      await click("大号");
      await page.locator(".appearance uni-button").filter({ hasText: "松青" }).click();
      await page.locator(".page-shell.display-size-larger.display-theme-jade").waitFor();
    }
    return { page, click, wait, open, fits };
  }

  async function release(merchant, number, recipients) {
    const { page, click, wait, open, fits } = merchant;
    await open("pages/home/index");
    await click("临时放车");
    await click(recipients.length ? "定向放车" : "公开放车");
    for (const [idx, name] of recipients.entries()) {
      await page.locator(".drop-input input").fill(name);
      await page.locator(".drop-query uni-button:not([disabled])").waitFor();
      await click("添加");
      await wait("已选 " + (idx + 1) + " 人");
      await page.waitForFunction(() => document.querySelector(".drop-input input")?.value === "");
    }
    await fits();
    await click("确认加开一辆");
    await page.locator(".uni-modal__btn_primary").click();
    await wait("已加开 " + number + " 号车");
  }

  async function join(actor, number, role, dm, observer) {
    const { page, click, wait, fits } = actor;
    await click("查看车次并选角");
    await page.locator(".car-card--selected").filter({ hasText: "车次 " + number }).waitFor();
    const hold = async () => {
      await page.locator(".role-chip").filter({ hasText: role }).click();
      if (dm) {
        await page.locator('[data-testid="order-dm-candidate"]').filter({ hasText: dm }).click();
        await page.locator('[data-testid="order-dm-role"]').filter({ hasText: "引路人" }).click();
      }
      await fits();
      await click("确认抢车并锁定角色");
      await page.locator(".test-payment-btn").waitFor();
    };
    await hold();
    const card = observer?.page.locator(".drop-alerts .invitation-card");
    if (card) {
      await card.waitFor({ state: "hidden" });
      await click("释放锁定并重新选择");
      await card.filter({ hasText: "余 2 座" }).waitFor();
      await page.locator(".test-payment-btn").waitFor({ state: "hidden" });
      await hold();
      await card.waitFor({ state: "hidden" });
    }
    await page.locator(".test-payment-btn").click();
    await wait("打本准备与攻略");
    await wait("进入场次群聊");
    if (card) await card.filter({ hasText: "余 1 座" }).waitFor();
  }

  try {
    const merchant = await login("merchant", 320, true);
    const leader = await login("aurora");
    const guest = await login("caden", 360, true);
    const watcher = await login("nova");
    await Promise.all([leader.open(messages), guest.open(search), watcher.open(search)]);
    await guest.wait("蹲守空车");
    await watcher.click("蹲守空车");
    await watcher.wait("取消蹲守");
    await watcher.click("捡漏");
    await watcher.wait("取消蹲守");
    await watcher.open(messages);
    await watcher.wait("我的好友");
    await leader.wait("我的好友");
    await release(merchant, 2, ["aurora", "caden"]);
    await leader.wait("查看车次并选角");
    await guest.click("捡漏");
    await guest.wait("去选角");
    await guest.fits();
    assert.deepEqual([...deliveries].sort(), ["aurora", "caden"]);
    assert.equal(await watcher.page.locator(".drop-alerts").count(), 0);
    await guest.open(messages);
    await guest.wait("查看车次并选角");
    await join(leader, 2, "阿南", "陆野", guest);
    await leader.click("打本准备与攻略");
    await leader.wait("行前准备和穿搭建议");
    await leader.page.locator(".guide-link").first().click();
    await leader.page.waitForURL(/community\/detail/);
    await leader.wait("行前准备和穿搭建议");
    await join(guest, 2, "小雨");
    await guest.click("进入场次群聊");
    await guest.page.getByText(/2 号车群聊/).last().waitFor();
    console.log("PASS targeted delivery, hold/release, first and second payments, no-spoiler guide");
    await release(merchant, 3, []);
    await watcher.wait("查看车次并选角");
    assert.deepEqual([...deliveries].sort(), ["aurora", "caden", "nova"]);
    await join(watcher, 3, "小雨", "苏晚");
    await watcher.click("进入场次群聊");
    await watcher.page.waitForURL(/pages\/chat/);
    assert.notEqual(watcher.page.url(), guest.page.url());
    assert.ok(!watcher.page.url().includes("car-2"));
    await leader.open("pages/script-library/index");
    await leader.click("站内热门");
    await leader.page.getByText(/3 次报名/).last().waitFor();
    for (const tab of ["热门展会", "硬核高分"]) {
      await leader.click(tab);
      await leader.page.getByText(/极限光程/).last().waitFor();
    }
    await leader.open("pages/friends/index");
    await leader.wait("好友推荐");
    await leader.fits();
    await leader.page.locator(".suggestion-row uni-button").first().click();
    await leader.page.waitForURL(/profile\/public/);
    await leader.open("pages/profile/settings");
    await leader.click("查看当前 IP");
    await leader.page.locator(".connection-ip").waitFor();
    await leader.click("隐藏");
    assert.equal(await leader.page.locator(".connection-ip").count(), 0);
    assert.deepEqual(errors, []);
    console.log("PASS public watch, chat isolation, rankings, friend suggestions, display and network preferences");
  } catch (cause) {
    console.error("Subscriptions and deliveries at failure", [...channels.values()], deliveries, errors.slice(0, 10));
    throw cause;
  } finally {
    await browser.close();
  }
};
