const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vue = require('vue');

function runtime(file = 'create', maps = {}, liveWatch = false) {
  const names = file === 'create'
    ? ['title', 'body', 'city', 'images', 'chooseImages', 'postLocation', 'locationBusy', 'canPublish', 'useCurrentLocation', 'selectLocation', 'clearLocation', 'publish', 'saveDraft']
    : ['detail', 'viewLocation', 'mapBusy'];
  const source = fs.readFileSync(path.join(__dirname, `../src/pages/community/${file}.vue`), 'utf8').match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1];
  const js = ts.transpileModule(source + `; return {${names.join(',')}}`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const store = { currentUserId: 'a', profile: { city: '广州' }, ensureLogin: () => true };
  const callbacks = {}, storage = new Map(), writes = [], events = [], timers=[];
  const uni = { setStorageSync: (k,v) => storage.set(k,structuredClone(v)), getStorageSync: k => storage.get(k), removeStorageSync: k => storage.delete(k), showToast: v => events.push(v), showModal: v => v.success({confirm:true}), navigateBack:()=>events.push('back') };
  const api = { listSessions: async () => [], createCommunityPost: async p => writes.push(p) };
  const amap = { validatePoint: v => !!v && Number.isFinite(v.latitude) && Math.abs(v.latitude)<=90 && Number.isFinite(v.longitude) && Math.abs(v.longitude)<=180, ...maps };
  const req = id => id === 'vue' ? {...vue, watch: liveWatch ? vue.watch : ()=>{}} : id === '@dcloudio/uni-app' ? Object.fromEntries(['onShow','onUnload','onLoad'].map(k=>[k,fn=>callbacks[k]=fn])) : id.endsWith('/api') ? {api} : id.endsWith('/app') ? {useAppStore:()=>store} : id.endsWith('/amap') ? amap : id.endsWith('/format') ? {roleLabel:x=>x} : id.endsWith('/realtime') ? {} : require(id);
  const state = new Function('require','exports','uni','setTimeout',js)(req,{},uni,fn=>timers.push(fn));
  return {state,store,callbacks,storage,writes,events,uni,api,timers};
}
function ready(s) { s.title.value='一起组局';s.body.value='这周末想找同城朋友一起玩剧本杀'; }
const point = {latitude:23.1,longitude:113.3};

test('a discussion launched from a script sends the script ID without requiring a session', async () => {
  const r = runtime();
  r.api.getScriptDetail = async (id) => {
    assert.equal(id, 'script-42');
    return { title: '一封短信', nearbySessions: [] };
  };
  r.storage.set('jubensha.communityDraft:a', { title: '普通帖子草稿' });
  r.callbacks.onLoad({ scriptId: 'script-42' });
  r.callbacks.onShow();
  await Promise.resolve();
  assert.equal(r.state.title.value, '');
  ready(r.state);
  r.state.saveDraft();
  await r.state.publish();
  assert.equal(r.writes[0].scriptId, 'script-42');
  assert.equal(r.writes[0].channel, 'script');
  assert.equal(r.writes[0].sessionId, undefined);
  assert.equal(r.storage.get('jubensha.communityDraft:a').title, '普通帖子草稿');
  assert.equal(r.storage.has('jubensha.communityDraft:a:script:script-42'), false);
});

test('optional location publishes only after explicit public-place confirmation; clearing allows ordinary post',async()=>{
  const r=runtime('create',{locateCurrent:async()=>({...point,city:'深圳',address:'测试街道'})});const s=r.state;
  r.callbacks.onShow();ready(s);await s.useCurrentLocation();
  assert.equal(s.city.value,'深圳');assert.equal(s.postLocation.value.name,'测试街道');
  r.uni.showModal=v=>v.success({confirm:false});await s.publish();assert.equal(r.writes.length,0);assert.ok(s.postLocation.value);
  r.uni.showModal=v=>v.success({confirm:true});await s.publish();assert.deepEqual(r.writes[0].location,{...point,name:'测试街道',address:'测试街道'});
  s.clearLocation();await s.publish();assert.equal(r.writes[1].location,undefined);
});

test('picker cancellation/failure preserves location; repeated requests are blocked and returning cannot restore stale draft',async()=>{
  let resolve, count=0;const r=runtime('create',{pickStoreLocation:()=>{count++;return new Promise(r=>resolve=r)}});const s=r.state;
  r.storage.set('jubensha.communityDraft:a',{title:'旧草稿',body:'旧的正文',location:{...point,name:'旧地点'}});r.callbacks.onShow();
  const pending=s.selectLocation();await s.selectLocation();assert.equal(count,1);
  resolve({latitude:22,longitude:114});await pending;r.callbacks.onShow();
  assert.equal(s.postLocation.value.latitude,22);assert.equal(s.postLocation.value.name,'','Map coordinates must not inherit old address/name');
  assert.equal(s.locationBusy.value,false);
  const cancelled=runtime('create',{pickStoreLocation:async()=>{throw Error('已取消地图选点')}});cancelled.callbacks.onShow();cancelled.state.postLocation.value={...point,name:'保留'};
  await cancelled.state.selectLocation();assert.equal(cancelled.state.postLocation.value.name,'保留');
});

test('draft locations survive restore, invalid coordinates are ignored, account switches reset unsaved state',()=>{
  const r=runtime();r.callbacks.onShow();ready(r.state);r.state.postLocation.value={...point,name:'地点',address:'地址'};r.state.saveDraft();
  const saved=r.storage.get('jubensha.communityDraft:a');assert.equal(saved.location.name,'地点');
  r.store.currentUserId='b';r.callbacks.onShow();assert.equal(r.state.postLocation.value,null);assert.equal(r.state.title.value,'');
  r.store.currentUserId='a';r.callbacks.onShow();assert.equal(r.state.postLocation.value.name,'地点');
  r.store.currentUserId='c';r.storage.set('jubensha.communityDraft:c',{title:'有效文字',location:{latitude:999,longitude:20,name:'坏地点'}});r.callbacks.onShow();assert.equal(r.state.postLocation.value,null);
});

test('incomplete location blocks publishing, invalid location results preserve the current draft',async()=>{
  const r=runtime('create',{locateCurrent:async()=>({latitude:NaN,longitude:113})});r.callbacks.onShow();ready(r.state);
  r.state.postLocation.value={...point,name:' '};assert.equal(r.state.canPublish.value,false);await r.state.publish();assert.equal(r.writes.length,0);
  r.state.postLocation.value={...point,name:'保留'};await r.state.useCurrentLocation();assert.equal(r.state.postLocation.value.name,'保留');assert.equal(r.state.locationBusy.value,false);
});

test('reactive location-only drafts persist edits and do not copy across accounts',async()=>{
  const r=runtime('create',{},true);r.callbacks.onShow();await vue.nextTick();
  r.state.postLocation.value={...point,name:'地点'};await vue.nextTick();
  assert.equal(r.storage.get('jubensha.communityDraft:a').location.name,'地点');
  r.state.postLocation.value.name='修改名称';await vue.nextTick();assert.equal(r.storage.get('jubensha.communityDraft:a').location.name,'修改名称');
  r.store.currentUserId='b';r.callbacks.onShow();await vue.nextTick();assert.equal(r.storage.has('jubensha.communityDraft:b'),false);
  r.store.currentUserId='a';r.callbacks.onShow();await vue.nextTick();assert.equal(r.state.postLocation.value.name,'修改名称');
});

test('an in-flight picker cannot attach previous account location to another account',async()=>{
  let resolve;const r=runtime('create',{pickStoreLocation:()=>new Promise(r=>resolve=r)});r.callbacks.onShow();
  const pending=r.state.selectLocation();r.store.currentUserId='b';r.callbacks.onShow();resolve(point);await pending;
  assert.equal(r.state.postLocation.value,null);assert.equal(r.state.locationBusy.value,false);assert.equal(r.storage.has('jubensha.communityDraft:b'),false);
});

test('changing account during public-place confirmation cannot publish the old account draft',async()=>{
  const r=runtime();r.callbacks.onShow();ready(r.state);r.state.postLocation.value={...point,name:'原账号地点'};
  let confirm;r.uni.showModal=options=>confirm=options.success;const pending=r.state.publish();
  r.store.currentUserId='b';r.callbacks.onShow();confirm({confirm:true});await pending;
  assert.equal(r.writes.length,0);assert.equal(r.state.postLocation.value,null);
});

test('unloaded GPS and picker callbacks cannot overwrite a newly opened same-account draft',async()=>{
  for(const method of ['useCurrentLocation','selectLocation']) {
    let resolve;const deferred=()=>new Promise(r=>resolve=r);
    const r=runtime('create',{locateCurrent:deferred,pickStoreLocation:deferred},true);r.callbacks.onShow();ready(r.state);await vue.nextTick();
    const pending=r.state[method]();r.callbacks.onUnload?.();
    const newer={title:'新页面草稿',location:{...point,name:'新地点'}};r.storage.set('jubensha.communityDraft:a',newer);
    resolve({...point,address:'迟到定位',city:'旧城市'});await pending;await vue.nextTick();
    assert.deepEqual(r.storage.get('jubensha.communityDraft:a'),newer);assert.equal(r.state.postLocation.value,null);
    r.state.saveDraft();assert.deepEqual(r.storage.get('jubensha.communityDraft:a'),newer);
  }
});

test('unloaded GPS failures and delayed confirmation do not toast or submit',async()=>{
  let reject;const r=runtime('create',{locateCurrent:()=>new Promise((_,fail)=>reject=fail)});r.callbacks.onShow();
  const pending=r.state.useCurrentLocation();r.callbacks.onUnload?.();reject(Error('迟到失败'));await pending;assert.deepEqual(r.events,[]);
  const p=runtime();p.callbacks.onShow();ready(p.state);p.state.postLocation.value={...point,name:'地点'};
  let confirm;p.uni.showModal=opts=>confirm=opts.success;const publishing=p.state.publish();p.callbacks.onUnload?.();confirm({confirm:true});await publishing;assert.equal(p.writes.length,0);
});

test('unloaded image chooser and upload callbacks cannot alter a new draft',async()=>{
  for(const stage of ['chooser','upload']) {
    const r=runtime('create',{},true);r.callbacks.onShow();ready(r.state);await vue.nextTick();
    let choose,upload,uploads=0;r.uni.chooseImage=opts=>choose=opts.success;
    r.api.uploadCommunityImage=()=>{uploads++;return new Promise(resolve=>upload=resolve)};
    const pending=r.state.chooseImages();
    if(stage==='upload'){choose({tempFilePaths:['test.jpg']});await Promise.resolve();}
    r.callbacks.onUnload?.();const newer={title:'新的草稿'};r.storage.set('jubensha.communityDraft:a',newer);
    if(stage==='chooser'){choose({tempFilePaths:['test.jpg']});await Promise.resolve();upload?.({url:'旧图'});}else upload({url:'旧图'});
    await pending;await vue.nextTick();assert.deepEqual(r.storage.get('jubensha.communityDraft:a'),newer);assert.deepEqual(r.state.images.value,[]);
    if(stage==='chooser')assert.equal(uploads,0);
  }
});

test('unloaded publish responses and delayed return never clear a new draft or navigate back',async()=>{
  const r=runtime();r.callbacks.onShow();ready(r.state);let resolve;r.api.createCommunityPost=()=>new Promise(done=>resolve=done);
  const pending=r.state.publish();r.callbacks.onUnload?.();const newer={title:'新草稿'};r.storage.set('jubensha.communityDraft:a',newer);resolve();await pending;
  assert.deepEqual(r.storage.get('jubensha.communityDraft:a'),newer);assert.deepEqual(r.events,[]);
  const p=runtime();p.callbacks.onShow();ready(p.state);await p.state.publish();p.callbacks.onUnload?.();p.timers.forEach(fn=>fn());assert.equal(p.events.includes('back'),false);
});

test('detail map accepts published place, failure permits retry, historical posts have no map action',async()=>{
  let count=0,fail=true;const r=runtime('detail',{openStoreMap:async p=>{count++;assert.equal(p.name,'公开地点');if(fail)throw Error('地图失败')}});
  await r.state.viewLocation();assert.equal(count,0);
  r.state.detail.value={post:{location:{...point,name:'公开地点'}}};await r.state.viewLocation();assert.equal(r.state.mapBusy.value,false);assert.equal(r.events[0].title,'地图失败');
  fail=false;await r.state.viewLocation();assert.equal(count,2);
  const source=fs.readFileSync(path.join(__dirname,'../src/pages/community/detail.vue'),'utf8');assert.match(source,/v-if="detail.post.location"/);assert.match(source,/查看地图/);
});
