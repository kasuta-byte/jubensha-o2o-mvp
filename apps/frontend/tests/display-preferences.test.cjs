const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { computed } = require('vue');
const { compileTemplate, parse } = require('vue/compiler-sfc');
const postcss = require('postcss');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const defaults = { theme: 'rose', font: 'system', size: 'standard' };
const custom = { theme: 'jade', font: 'serif', size: 'larger' };

function load(file, uni, modules = {}) {
  assert.ok(fs.existsSync(path.join(root, file)), `missing ${file}`);
  const source = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  }).outputText;
  const exports = {};
  new Function('require', 'exports', 'uni', source)(id => modules[id] || require(id), exports, uni);
  return exports;
}

function start(uni) {
  const display = load('src/lib/display-preferences.ts', uni);
  let showTab;
  const app = { config: { globalProperties: {} }, mixin(hooks) { showTab = hooks.onShow; } };
  display.installDisplay(app);
  display.restoreDisplay();
  const page = () => computed(() => app.config.globalProperties.$displayClass);
  return { ...display, page, showTab };
}

test('open pages react together, a restart restores the device choice, and reset leaves profile settings alone', () => {
  const storage = new Map([['jubensha.profile.displayBackground.tester', false]]);
  const bar = [];
  const uni = {
    getStorageSync: key => storage.get(key),
    setStorageSync: (key, data) => storage.set(key, structuredClone(data)),
    setTabBarStyle: options => { bar.push(options.selectedColor); options.success(); }
  };
  const first = start(uni);
  assert.deepEqual(first.displayPreferences.value, defaults);
  const home = first.page();
  const settings = first.page();
  const original = home.value;
  assert.equal(settings.value, original);
  first.updateDisplay({ theme: 'jade' });
  first.updateDisplay({ font: 'serif' });
  first.updateDisplay({ size: 'larger' });
  assert.deepEqual(first.displayPreferences.value, custom);
  assert.notEqual(home.value, original);
  assert.match(home.value, /display-theme-jade/);
  assert.match(home.value, /display-font-serif/);
  assert.match(home.value, /display-size-larger/);
  assert.equal(settings.value, home.value);
  first.showTab();
  assert.match(bar.at(-1), /^#[a-f0-9]{6}$/);
  assert.notEqual(bar.at(-1), '#b94e60');
  const restarted = start(uni);
  assert.equal(restarted.page().value, home.value);
  restarted.showTab();
  restarted.updateDisplay(restarted.defaultDisplay);
  assert.equal(restarted.page().value, original);
  restarted.showTab();
  assert.equal(bar.at(-1), '#b94e60');
  assert.deepEqual(start(uni).displayPreferences.value, defaults);
  assert.equal(storage.get('jubensha.profile.displayBackground.tester'), false);
  assert.equal(storage.size, 2);
});

test('invalid and unavailable device storage keep readable defaults and never inject arbitrary CSS', () => {
  const input = { theme: 'constructor', size: 'larger', font: 'x display-theme-jade' };
  const display = start({ getStorageSync: () => input });
  assert.deepEqual(display.displayPreferences.value, { ...defaults, size: 'larger' });
  assert.doesNotMatch(display.page().value, /constructor|jade/);
  for (const value of [null, '', 5, '{broken', []]) {
    assert.deepEqual(start({ getStorageSync: () => value }).displayPreferences.value, defaults);
  }
  const warnings = [];
  const unavailable = start({
    getStorageSync() { throw Error('blocked'); },
    setStorageSync() { throw Error('quota'); },
    showToast: message => warnings.push(message.title)
  });
  unavailable.updateDisplay(custom);
  assert.deepEqual(unavailable.displayPreferences.value, defaults);
  assert.match(warnings[0], /保存失败/);
});

function config() {
  return load('vite.config.ts', {}, {
    vite: { defineConfig: value => value },
    '@dcloudio/vite-plugin-uni': { default: options => ({ name: 'uni', options }) }
  }).default;
}

test('Vue compiler binds all page shells exactly once, preserving existing dynamic classes and skipping components and nvue', () => {
  const compilerOptions = config().plugins.find(plugin => plugin.name === 'uni').options?.vueOptions?.template?.compilerOptions;
  function compile(file, source) {
    const { errors, code } = compileTemplate({ source, filename: path.join(root, file), id: 'display', compilerOptions });
    assert.deepEqual(errors, [], file);
    return code;
  }
  for (const { path: route } of JSON.parse(read('src/pages.json')).pages) {
    const file = `src/${route}.vue`;
    if (!fs.existsSync(path.join(root, file))) continue;
    const { descriptor } = parse(read(file), { filename: file });
    const code = compile(file, descriptor.template.content);
    assert.equal(code.match(/\$displayClass/g)?.length, 1, file);
  }
  const template = '<view class="page-shell" :class="extra"><view class="page-shell" /></view>';
  const code = compile('src/pages/example/index.vue', template);
  assert.equal(code.match(/\$displayClass/g)?.length, 1);
  assert.match(code, /_ctx\.extra/);
  assert.doesNotMatch(compile('src/components/example.vue', template), /\$displayClass/);
  assert.doesNotMatch(compile('src/pages/location/picker.nvue', template), /\$displayClass/);
});

test('responsive font sizes scale before uni rpx conversion without scaling layout or native styles', async () => {
  const plugins = config().css?.postcss?.plugins;
  assert.ok(plugins?.length);
  const source = '.label{font-size:24rpx;padding:24rpx;line-height:1.6}.name{font-size:inherit}';
  async function compile(file) {
    return (await postcss(plugins).process(source, { from: path.join(root, file) })).css;
  }
  for (const file of ['src/App.vue', 'src/pages/home/index.vue', 'src/components/DisplayPreferences.vue']) {
    const output = await compile(file);
    assert.match(output, /font-size:calc\(24rpx \* var\(--display-scale, 1\)\)/);
    assert.match(output, /padding:24rpx;line-height:1\.6/);
    assert.match(output, /font-size:inherit/);
  }
  assert.equal(await compile('src/pages/location/picker.nvue'), source);
  assert.equal(await compile('node_modules/other/src/other.vue'), source);
});

test('settings exposes independent local display controls, live preview and reset', () => {
  const settings = read('src/pages/profile/settings.vue');
  assert.match(settings, /<DisplayPreferences\b/);
  const panel = read('src/components/DisplayPreferences.vue');
  for (const label of ['字体', '字号', '主题', '本机', '预览', '恢复默认']) assert.ok(panel.includes(label), label);
  assert.match(read('src/main.ts'), /installDisplay\(app\)/);
  assert.match(read('src/App.vue'), /restoreDisplay\(\)/);
});

test('current and legacy palettes stay aligned, with readable text and white-on-accent buttons', () => {
  const { themes } = start({ getStorageSync: () => null });
  const css = postcss.parse(parse(read('src/App.vue')).descriptor.styles[0].content);
  function luminance(color) {
    const [r, g, b] = color.match(/[a-f0-9]{2}/gi).map(value => {
      const c = parseInt(value, 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return r * 0.2126 + g * 0.7152 + b * 0.0722;
  }
  for (const theme of themes) {
    const vars = {};
    css.walkRules(rule => {
      if (!rule.selectors.some(s => [':root', '.page-shell', '.page-shell.display-theme-' + theme.id].includes(s))) return;
      rule.walkDecls(/^--/, decl => { vars[decl.prop] = decl.value; });
    });
    const value = name => vars[name]?.replace(/var\((--[\w-]+)\)/g, (_, alias) => value(alias));
    for (const name of ['--primary', '--midnight-coral', '--midnight-rose', '--accent', '--accent-deep']) {
      assert.equal(value(name), theme.color, name);
    }
    assert.equal(value('--text-primary'), value('--midnight-ink'));
    assert.equal(value('--text-soft'), value('--midnight-muted'));
    for (const [text, background] of [
      ['--text-primary', '--midnight-bg'], ['--text-secondary', '--surface-soft'],
      ['--primary', '--surface'], ['--text-soft', '--surface']
    ]) {
      assert.ok((luminance(value(background)) + 0.05) / (luminance(value(text)) + 0.05) >= 4.5, theme.id + text);
    }
  }
});
