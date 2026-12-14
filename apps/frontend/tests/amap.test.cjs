const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

const modulePath = path.join(__dirname, '../src/lib/amap.ts')
function platformSource(source, platform) {
  const stack = [true]
  return source.split('\n').filter(line => {
    const start = line.match(/^\s*\/\/ #ifdef (.+)$/)
    if (start) { stack.push(stack.at(-1) && start[1].trim().split(/\s*\|\|\s*/).includes(platform)); return false }
    if (/^\s*\/\/ #endif/.test(line)) { stack.pop(); return false }
    return stack.at(-1)
  }).join('\n')
}
function load(uni = {}, platform = 'APP-PLUS', extra = {}) {
  assert.ok(fs.existsSync(modulePath), 'amap adapter must exist')
  const exports = {}
  const source = platformSource(fs.readFileSync(modulePath, 'utf8'), platform)
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  vm.runInNewContext(js, { exports, uni: { getSystemInfoSync: () => ({ platform: 'android' }), ...uni }, ...extra })
  return exports
}
function channelFixture() {
  const listeners = new Map()
  return { listeners, channel: {
    on(name, fn) { listeners.set(name, fn) },
    off(name, fn) { if (listeners.get(name) === fn) listeners.delete(name) },
    emit(name, value) { listeners.get(name)?.(value) },
  } }
}
function openPicker(fixture, capture = () => {}) {
  return options => {
    capture(options)
    for (const [name, callback] of Object.entries(options.events || {})) fixture.channel.on(name, callback)
    options.success({ eventChannel: fixture.channel })
  }
}

test('coordinates accept finite boundaries and zero, reject missing/non-numeric/out-of-range', () => {
  const { validatePoint } = load()
  for (const value of [{ latitude: 0, longitude: 0 }, { latitude: -90, longitude: -180 }, { latitude: 90, longitude: 180 }]) assert.equal(validatePoint(value), true)
  for (const value of [null, {}, { latitude: '0', longitude: 0 }, { latitude: NaN, longitude: 0 }, { latitude: 0, longitude: Infinity }, { latitude: 90.1, longitude: 1 }, { latitude: 1, longitude: -180.1 }]) assert.equal(validatePoint(value), false)
})
test('locateCurrent requests GCJ-02 once and returns normalized city and address', async () => {
  let calls = 0
  const api = load({ getLocation(options) {
    calls++; assert.equal(options.type, 'gcj02'); assert.equal(options.geocode, true)
    options.success({ latitude: 0, longitude: 120, address: { city: '杭州市', province: '浙江省', district: '上城区', street: '湖滨路', streetNum: '1号' } })
  } })
  const result = await api.locateCurrent()
  assert.equal(calls, 1); assert.equal(result.city, '杭州'); assert.equal(result.latitude, 0); assert.match(result.address, /湖滨路/)
})
test('denied, cancelled, missing SDK and invalid GPS responses reject with actionable errors', async () => {
  for (const errMsg of ['getLocation:fail auth deny', 'getLocation:fail cancel', 'getLocation:fail timeout']) {
    await assert.rejects(load({ getLocation: options => options.fail({ errMsg }) }).locateCurrent(), /定位|权限/)
  }
  await assert.rejects(load().locateCurrent(), /定位|安装包/)
  await assert.rejects(load({ getLocation: options => options.success({ latitude: NaN, longitude: 120 }) }).locateCurrent(), /坐标|定位/)
})
test('H5 and iOS never request GPS or open the Android picker', async () => {
  const blocked = () => assert.fail('must not invoke native APIs')
  for (const api of [load({ getLocation: blocked, navigateTo: blocked }, 'H5'), load({ getSystemInfoSync: () => ({ platform: 'ios' }), getLocation: blocked, navigateTo: blocked })]) {
    await assert.rejects(api.locateCurrent(), /安卓/)
    await assert.rejects(api.pickStoreLocation(), /安卓/)
  }
})
test('openStoreMap validates coordinates and never requests current position', async () => {
  let opened
  const api = load({ getLocation: () => assert.fail('navigation must not request GPS'), openLocation: options => { opened = options; options.success() } })
  await assert.rejects(api.openStoreMap({ name: '店', address: '路' }), /未设置|坐标/)
  await api.openStoreMap({ name: '店', address: '路', latitude: 0, longitude: 0 })
  assert.equal(opened.latitude, 0); assert.equal(opened.longitude, 0); assert.equal(opened.name, '店')
})
test('H5 opens official AMap URI with encoded label and no SDK key', async () => {
  let url
  const api = load({}, 'H5', { location: { assign(value) { url = value } } })
  await api.openStoreMap({ name: '门店 & 测试', address: '湖滨路', latitude: 30, longitude: 120 })
  const parsed = new URL(url)
  assert.equal(parsed.origin, 'https://uri.amap.com'); assert.equal(parsed.pathname, '/marker')
  assert.equal(parsed.searchParams.get('position'), '120,30'); assert.equal(parsed.searchParams.get('name'), '门店 & 测试')
  assert.equal(parsed.searchParams.has('key'), false)
})
test('old store addresses open official AMap search without coordinates or GPS', async () => {
  let url
  const api = load({ getLocation: () => assert.fail('search must not request GPS') }, 'H5', { location: { assign(value) { url = value } } })
  await api.searchStoreAddress({ name: '门店', address: '沿江路 10 号 & 二楼', city: '广州' })
  const parsed = new URL(url)
  assert.equal(parsed.origin, 'https://uri.amap.com')
  assert.equal(parsed.pathname, '/search')
  assert.equal(parsed.searchParams.get('keyword'), '沿江路 10 号 & 二楼')
  assert.equal(parsed.searchParams.get('city'), '广州')
  assert.equal(parsed.searchParams.has('center'), false)
  assert.equal(parsed.searchParams.has('key'), false)
})

test('route planning sends the saved destination to AMap and leaves the start to AMap', async () => {
  let url
  const api = load({ getLocation: () => assert.fail('route planning must not request app GPS') }, 'APP-PLUS', { plus: { runtime: { openURL(value) { url = value } } } })
  await assert.rejects(api.openStoreRoute({ name: '未定位门店' }), /坐标/)
  await api.openStoreRoute({ name: '门店 & 二楼', latitude: 30, longitude: 120 })
  const parsed = new URL(url)
  assert.equal(parsed.pathname, '/navigation')
  assert.equal(parsed.searchParams.get('to'), '120,30,门店 & 二楼')
  assert.equal(parsed.searchParams.has('from'), false)
})

test('picker resolves a confirmed zero coordinate and removes every listener', async () => {
  const fixture = channelFixture(); let options
  const result = load({ navigateTo: openPicker(fixture, value => { options = value }) }).pickStoreLocation({ latitude: 0, longitude: 0 })
  assert.match(options.url, /latitude=0&longitude=0/)
  fixture.channel.emit('amap:confirm', { latitude: 0, longitude: 0 })
  assert.equal((await result).longitude, 0); assert.equal(fixture.listeners.size, 0)
})
test('picker cancellation rejects and cleans listeners, including return/unload cancellation', async () => {
  const fixture = channelFixture()
  const result = load({ navigateTo: openPicker(fixture) }).pickStoreLocation()
  fixture.channel.emit('amap:cancel')
  await assert.rejects(result, /取消/); assert.equal(fixture.listeners.size, 0)
})
test('picker rejects invalid confirmations and navigation failures', async () => {
  const fixture = channelFixture()
  const result = load({ navigateTo: openPicker(fixture) }).pickStoreLocation()
  fixture.channel.emit('amap:confirm', { latitude: 100, longitude: 120 })
  await assert.rejects(result, /坐标/); assert.equal(fixture.listeners.size, 0)
  await assert.rejects(load({ navigateTo: value => value.fail({ errMsg: 'missing page' }) }).pickStoreLocation(), /地图|选点/)
})
test('picker listens before page startup so early return cannot leave a pending promise', async () => {
  const fixture = channelFixture()
  const result = load({ navigateTo(options) {
    for (const [name, callback] of Object.entries(options.events || {})) fixture.channel.on(name, callback)
    fixture.channel.emit('amap:cancel')
    options.success({ eventChannel: fixture.channel })
  } }).pickStoreLocation()
  await assert.rejects(result, /取消/)
  assert.equal(fixture.listeners.size, 0)
})

function loadPicker(extraUni = {}) {
  const file = path.join(__dirname, '../src/pages/location/picker.nvue')
  assert.ok(fs.existsSync(file), 'native picker must exist')
  const source = fs.readFileSync(file, 'utf8').match(/<script[^>]*>([\s\S]*?)<\/script>/)[1]
  const exports = {}
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, {
    exports, require: () => load(), uni: { showToast() {}, navigateBack() {}, ...extraUni },
  })
  const component = exports.default
  const fixture = channelFixture(); const events = []
  const ctx = { ...component.data(), getOpenerEventChannel: () => ({ ...fixture.channel, emit: (name, value) => events.push({ name, value }) }) }
  for (const [name, method] of Object.entries(component.methods)) ctx[name] = method.bind(ctx)
  return { component, ctx, events }
}
test('picker default viewport is not a selected store location; unload always cancels', () => {
  const { component, ctx, events } = loadPicker()
  component.onLoad.call(ctx, {})
  ctx.confirmLocation()
  assert.equal(events.length, 0)
  component.onUnload.call(ctx)
  assert.equal(events[0].name, 'amap:cancel')
})
test('picker supports map taps and confirms only once without cancelling on unload', () => {
  const { component, ctx, events } = loadPicker()
  component.onLoad.call(ctx, {})
  ctx.selectPoint({ detail: { latitude: 0, longitude: 0 } })
  ctx.confirmLocation(); component.onUnload.call(ctx)
  assert.equal(events.length, 1); assert.equal(events[0].name, 'amap:confirm')
  assert.equal(events[0].value.latitude, 0)
})
test('picker selects the tapped point without depending on unsupported nvue region events', () => {
  const { component, ctx } = loadPicker({ createMapContext: () => assert.fail('no automatic center selection') })
  component.onLoad.call(ctx, {})
  assert.equal(ctx.selected, null)
  ctx.selectPoint({ detail: { latitude: 30, longitude: 120 } })
  assert.equal(ctx.selected.latitude, 30)
  const source = fs.readFileSync(path.join(__dirname, '../src/pages/location/picker.nvue'), 'utf8')
  assert.doesNotMatch(source, /@regionchange/)
  assert.match(source, /点击地点选点/)
})
