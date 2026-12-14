const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { pageRuntime } = require('./p0-interactions.test.cjs');

test('session discovery loads and groups Chinese names in App runtimes without Intl', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/lib/session-discovery.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 } });
  const exports = {};
  vm.runInNewContext(outputText, { Intl: undefined, exports, require });

  const names = ['广州', '上海', '重庆', '北京', '鄂州', '  cafe', '空山剧场', '203号门店'];
  assert.deepEqual(names.map(exports.chineseInitial), ['G', 'S', 'C', 'B', 'E', 'C', 'K', '#']);
});

test('home city is a functional button that opens the scene city picker', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/pages/home/index.vue'), 'utf8');
  assert.match(source, /<button\s+class="discovery-topbar__city"[^>]*@click="goBrowseCity"/);
  const { state, events } = pageRuntime('home/index.vue', ['goBrowseCity'], {}, {
    '../../lib/player-ui': {},
  });
  state.goBrowseCity();
  assert.deepEqual(events, [{ navigateTo: '/pages/community/city?scope=session' }]);
});

test('scene city selection leaves both the profile and community city alone', () => {
  const { state, store, storage, callbacks } = pageRuntime('community/city.vue', ['selectCity'], {}, {
    '../../lib/amap': {},
  });
  store.profile.city = '上海';
  storage.set('jubensha.communityBrowseCity:tester', { kind: 'city', city: '苏州' });
  callbacks.onLoad?.({ scope: 'session' });
  state.selectCity('广州');
  assert.equal(store.profile.city, '上海');
  assert.deepEqual(storage.get('jubensha.communityBrowseCity:tester'), { kind: 'city', city: '苏州' });
  assert.deepEqual(storage.get('jubensha.sessionBrowseCity:tester'), { kind: 'city', city: '广州' });
});

test('view all sessions can escape a city with no actionable results', () => {
  const { state, events } = pageRuntime('home/index.vue', ['cityChoice', 'goAllCitiesSessions'], {});
  state.cityChoice.value = { kind: 'city', city: '苏州' };
  state.goAllCitiesSessions();
  assert.deepEqual(events, [{ navigateTo: '/pages/search/index?category=session&availability=all' }]);
  assert.equal(state.cityChoice.value.city, '苏州');
});

test('a scene or car cutoff disables new locks while the order page stays open', () => {
  const { state } = pageRuntime('order/index.vue', ['session', 'clockNow', 'canSelectCar', 'carStatusText'], {});
  const cutoff = Date.parse('2030-06-01T03:00:00Z');
  const car = { carpoolEndsAt: new Date(cutoff).toISOString(), status: 'carpooling', currentUserCanEnter: true };
  state.session.value = { carpoolEndsAt: new Date(cutoff + 60_000).toISOString(), currentUserCanGrab: true };
  state.clockNow.value = cutoff - 1;
  assert.equal(state.canSelectCar(car), true);
  state.clockNow.value = cutoff;
  assert.equal(state.canSelectCar(car), false);
  assert.equal(state.carStatusText(car), '报名已截止');
});
