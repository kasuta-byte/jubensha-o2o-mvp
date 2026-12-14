const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function runtime(modules = {}, browserWindow) {
  const storage = new Map([['jubensha.token', 'old-token'], ['jubensha.currentUserId', 'old-user']]);
  const requests = [], uploads = [], navigation = [];
  const uni = { getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value), removeStorageSync: key => storage.delete(key), request: o => requests.push(o), uploadFile: o => uploads.push(o), reLaunch: o => navigation.push(o) };
  const cache = new Map();
  function load(name) {
    const filename = path.resolve(__dirname, '../src/lib', name + '.ts');
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} }; cache.set(filename, module);
    const source = fs.readFileSync(filename, 'utf8').replace(/import\.meta\.env/g, '{}');
    const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
    new Function('require', 'module', 'exports', 'uni', 'window', 'URLSearchParams', js)(id => id.startsWith('.') ? load(path.join(path.dirname(name), id)) : (modules[id] || require(id)), module, module.exports, uni, browserWindow, Object.hasOwn(modules,'URLSearchParams') ? modules.URLSearchParams : URLSearchParams);
    return module.exports;
  }
  return { uni, storage, requests, uploads, navigation, load };
}
test('lock release sends a JSON object so Android JSON headers do not cause an empty-body rejection', async () => {
  const r=runtime();const pending=r.load('api').api.releaseOrderLock('lock','old-user');
  r.requests[0].success({statusCode:200,data:{status:'released'}});await pending;
  assert.equal(r.requests[0].method,'DELETE');assert.deepEqual(r.requests[0].data,{});
});

test('requests and both upload flows send Bearer; login carries no old credentials', async () => {
  const r = runtime(), { api } = r.load('api');
  const a = api.getProfile('old-user'), b = api.uploadProfileAvatar('old-user', '/avatar'), c = api.uploadCommunityImage('old-user', '/photo');
  assert.equal(r.requests[0].header.Authorization, 'Bearer old-token');
  assert.ok(r.uploads.every(item => item.header.Authorization === 'Bearer old-token'));
  r.requests[0].success({ statusCode: 200, data: {} });
  r.uploads.forEach(item => item.success({ statusCode: 200, data: JSON.stringify({ url: '/uploads/image.png' }) }));
  await Promise.all([a, b, c]);
  const login = api.passwordLogin({ username: 'test', password: 'secret' });
  assert.equal(r.requests[1].header.Authorization, undefined);
  r.requests[1].success({ statusCode: 200, data: {} }); await login;
});
test('401 clears session and navigates once without replaying a mutation', async () => {
  const r = runtime(), { api } = r.load('api');
  const pending = [api.payOrder('o', 'old-user'), api.getProfile('old-user')];
  const result = Promise.allSettled(pending);
  r.requests.forEach(item => item.success({ statusCode: 401, data: { message: 'expired' } }));
  assert.equal((await result).filter(item => item.status === 'rejected').length, 2);
  assert.equal(r.storage.get('jubensha.token'), undefined);
  assert.equal(r.navigation.length, 1);
  assert.equal(r.requests.length, 2);
});
test('old account success, upload and 401 responses cannot affect a replacement session', async () => {
  const r = runtime(), { api } = r.load('api');
  const result = Promise.allSettled([api.getProfile('old-user'), api.getProfile('old-user'), api.uploadProfileAvatar('old-user', '/a')]);
  r.storage.set('jubensha.token', 'new-token'); r.storage.set('jubensha.currentUserId', 'new-user');
  r.requests[0].success({ statusCode: 200, data: { id: 'old-user' } });
  r.requests[1].success({ statusCode: 401, data: {} });
  r.uploads[0].success({ statusCode: 200, data: '{"url":"/uploads/a"}' });
  assert.ok((await result).every(item => item.status === 'rejected'));
  assert.equal(r.storage.get('jubensha.token'), 'new-token'); assert.equal(r.navigation.length, 0);
});
test('upload 401 invalidates session even with a non-JSON body', async () => {
  const r = runtime(), { api } = r.load('api');
  const result = assert.rejects(api.uploadCommunityImage('old-user', '/photo'));
  r.uploads[0].success({ statusCode: 401, data: 'Unauthorized' }); await result;
  assert.equal(r.storage.get('jubensha.token'), undefined); assert.equal(r.navigation.length, 1);
});
module.exports = { runtime };

test('logout revokes old token and clears store immediately; stale profile cannot restore it', async () => {
  const r = runtime(); r.uni.removeTabBarBadge = () => {}; r.uni.setTabBarBadge = () => {};
  const pinia = require('pinia'); pinia.setActivePinia(pinia.createPinia());
  const store = r.load('../stores/app').useAppStore();
  const refreshing = Promise.allSettled([store.refreshProfile()]);
  store.logout();
  assert.equal(store.currentUserId, ''); assert.equal(store.profile, null);
  const revoke = r.requests.find(item => item.url.endsWith('/auth/logout'));
  assert.ok(revoke); assert.equal(revoke.header.Authorization, 'Bearer old-token');
  assert.deepEqual(revoke.data, {}, 'logout must send a valid JSON body');
  r.requests.filter(item => item !== revoke).forEach(item => item.success({ statusCode: 200, data: { id: 'old-user', chats: [] } }));
  revoke.success({ statusCode: 200, data: { ok: true } });
  await refreshing;
  assert.equal(store.profile, null); assert.equal(store.loading, false);
});

test('completion sends a valid JSON object for the authenticated POST', async () => {
  const r = runtime(), { api } = r.load('api');
  const result = api.completeOrder('order-1');
  assert.deepEqual(r.requests[0].data, {});
  r.requests[0].success({statusCode:200,data:{}}); await result;
});

test('a profile read started before saving cannot overwrite newly saved preferences', async()=>{
 const r=runtime();r.uni.removeTabBarBadge=()=>{};r.uni.setTabBarBadge=()=>{};
 const pinia=require('pinia');pinia.setActivePinia(pinia.createPinia());
 const store=r.load('../stores/app').useAppStore();const read=store.refreshProfile();
 const save=store.saveProfile({preferredScriptTypes:['推理']});
 r.requests[2].success({statusCode:200,data:{id:'old-user',chats:[],preferredScriptTypes:['推理']}});await save;
 r.requests[0].success({statusCode:200,data:{id:'old-user',chats:[],preferredScriptTypes:['情感']}});
 r.requests[1].success({statusCode:200,data:[]});await read;
 assert.deepEqual([...store.profile.preferredScriptTypes],['推理']);
});

test('a profile read started during saving cannot overwrite the completed save',async()=>{
 const r=runtime();r.uni.removeTabBarBadge=()=>{};r.uni.setTabBarBadge=()=>{};
 const pinia=require('pinia');pinia.setActivePinia(pinia.createPinia());
 const store=r.load('../stores/app').useAppStore();
 const save=store.saveProfile({preferredScriptTypes:['推理']});const read=store.refreshProfile();
 r.requests[0].success({statusCode:200,data:{id:'old-user',chats:[],preferredScriptTypes:['推理']}});await save;
 r.requests[1].success({statusCode:200,data:{id:'old-user',chats:[],preferredScriptTypes:['情感']}});
 r.requests[2].success({statusCode:200,data:[]});await read;
 assert.deepEqual([...store.profile.preferredScriptTypes],['推理']);
});

test('App catalog and community queries work without a browser URLSearchParams global', async () => {
  const r = runtime({URLSearchParams:undefined}), {api} = r.load('api');
  const pending=[api.listScripts({keyword:'年轮 & +?',type:'情感',page:2}), api.listCommunityPosts({channel:'local',keyword:'测试 + &',userId:'old-user'})];
  assert.equal(new URL(r.requests[0].url).searchParams.get('keyword'),'年轮 & +?');
  assert.equal(new URL(r.requests[0].url).searchParams.get('page'),'2');
  assert.equal(new URL(r.requests[1].url).searchParams.get('keyword'),'测试 + &');
  assert.equal(new URL(r.requests[1].url).searchParams.get('userId'),'old-user');
  r.requests.forEach(request=>request.success({statusCode:200,data:{}}));
  await Promise.all(pending);
});
test('login UI only exposes empty account and password fields', () => {
 const source = fs.readFileSync(path.resolve(__dirname, '../src/pages/login/index.vue'), 'utf8');
 assert.doesNotMatch(source, /123456|aurora|quickAccounts|submitSms|submitRegister/);
 assert.ok(source.includes('username = ref("")')); assert.ok(source.includes('password = ref("")'));
});
