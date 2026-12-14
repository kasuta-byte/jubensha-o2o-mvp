// Run after an H5 build with Playwright available via NODE_PATH. No real API calls.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(process.env.UNI_OUTPUT_DIR || path.join(__dirname, '../dist/build/h5'));
const origin = 'http://localhost:31217';
const fixture = {
  id: 'display-test', nickname: '松间读本', username: 'display-test', city: '上海',
  orders: [], chats: [], aiEntries: [], badges: [], roles: ['player'], level: 1
};

async function run(browser, width) {
  const context = await browser.newContext({
    viewport: { width, height: 812 }, isMobile: true, hasTouch: true, serviceWorkers: 'block'
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  const writes = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('jubensha.currentUserId', 'display-test');
    localStorage.setItem('jubensha.token', 'isolated-display-fixture');
  });
  await page.route('**/*', route => {
    const { origin: host, pathname } = new URL(route.request().url());
    if (pathname.startsWith('/api/')) {
      if (route.request().method() !== 'GET') writes.push(pathname);
      return route.fulfill({ json: pathname.startsWith('/api/me/') ? fixture : [] });
    }
    if (host !== origin) return route.abort();
    const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(root + path.sep)) return route.abort();
    return route.fulfill({ path: file });
  });
  const profile = page.locator('.profile-page');
  const noErrorToast = async () => assert.deepEqual(await page.locator('uni-toast p:visible').allTextContents(), []);
  const enter = () => profile.locator('.profile-menu-grid uni-button').getByText('设置', { exact: true }).click();
  const choose = label => page.locator('.appearance uni-button').filter({ hasText: label }).click();
  const style = selector => page.locator(selector).evaluate(element => {
    const s = getComputedStyle(element);
    return { size: parseFloat(s.fontSize), family: s.fontFamily, color: s.color, accent: s.getPropertyValue('--accent').trim() };
  });
  try {
    await page.goto(origin + '/#/pages/profile/index');
    const original = await style('.profile-card__name');
    await noErrorToast();
    const tab = '.uni-tabbar__item:last-child .uni-tabbar__label';
    const initialTab = await style(tab);
    await enter();
    const initial = await style('.preview-title');
    await choose('松青');
    await choose('衬线字体');
    await choose('大号');
    await noErrorToast();
    const preview = await style('.preview-title');
    assert.equal(preview.accent, '#176652');
    assert.notEqual(preview.color, initial.color);
    assert.match(preview.family, /Songti SC/);
    assert.ok(Math.abs(preview.size / initial.size - 1.25) < 0.01);
    assert.equal(await page.locator('.appearance-option.selected').count(), 3);
    const clipped = await page.locator('.appearance uni-button, .faq-question, .account-actions uni-button').evaluateAll(items =>
      items.filter(item => item.scrollWidth > item.clientWidth + 1 || item.scrollHeight > item.clientHeight + 1)
        .map(item => item.innerText));
    assert.deepEqual(clipped, [], 'settings buttons must fit at the largest size');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goBack();
    await profile.waitFor();
    const returned = await style('.profile-card__name');
    await noErrorToast();
    assert.equal(returned.accent, preview.accent);
    assert.equal(returned.family, preview.family);
    assert.ok(Math.abs(returned.size / original.size - 1.25) < 0.01);
    assert.notEqual((await style(tab)).color, initialTab.color);
    await page.reload();
    assert.deepEqual(await style('.profile-card__name'), returned);
    assert.equal((await style(tab)).color, preview.color);
    await enter();
    await choose('靛蓝');
    await choose('较大');
    const medium = await style('.preview-title');
    assert.equal(medium.accent, '#40528d');
    assert.ok(Math.abs(medium.size / initial.size - 1.12) < 0.01);
    await choose('恢复默认显示');
    assert.deepEqual(await style('.preview-title'), initial);
    await page.reload();
    assert.deepEqual(await style('.preview-title'), initial);
    assert.deepEqual(errors, []);
    assert.deepEqual(writes, []);
    console.log(`Display preferences passed at ${width}px`);
  } finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
  try {
    for (const width of [320, 390]) await run(browser, width);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
