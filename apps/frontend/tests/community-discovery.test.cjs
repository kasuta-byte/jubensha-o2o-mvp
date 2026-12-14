const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const ts=require('typescript');
const {pageRuntime}=require('./p0-interactions.test.cjs');

test('community API keeps zero coordinates and calls the nearby stores endpoint',async()=>{
 const cache=new Map(),requests=[];const uni={getStorageSync:()=>'',request:o=>{requests.push(o);o.success({statusCode:200,data:{items:[]}})}};
 function load(name){const file=path.resolve(__dirname,'../src/lib',name+'.ts');if(cache.has(file))return cache.get(file);const exports={};cache.set(file,exports);const source=fs.readFileSync(file,'utf8').replace(/import\.meta\.env/g,'{}');const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;new Function('require','exports','uni',js)(id=>load(path.join(path.dirname(name),id)),exports,uni);return exports;}
 const api=load('api').api;
 await api.listCommunityPosts({latitude:0,longitude:0,radiusKm:5,sort:'distance'});
 assert.match(requests[0].url,/latitude=0/);assert.match(requests[0].url,/longitude=0/);
 await api.listNearbyStores({latitude:0,longitude:120,radiusKm:5});assert.match(requests[1].url,/\/api\/stores\/nearby\?/);assert.match(requests[1].url,/latitude=0/);
});

test('explicit browsing city survives profile refresh and returning to usual city is deliberate',async()=>{
 const r=pageRuntime('community/index.vue',['city','allCities','syncCommunityCity','applyBrowseCity','showMyCity'],{listCommunityPosts:async()=>({items:[],total:0,page:1,pageSize:20,hasMore:false})});
 r.store.profile.city='上海';r.state.syncCommunityCity();
 r.storage.set('jubensha.communityBrowseCity:tester',{kind:'city',city:'杭州'});r.state.applyBrowseCity();assert.equal(r.state.city.value,'杭州');
 r.store.profile.city='北京';r.state.syncCommunityCity();assert.equal(r.state.city.value,'杭州');assert.equal(r.store.profile.city,'北京');
 await r.state.showMyCity();assert.equal(r.state.city.value,'北京');assert.equal(r.state.allCities.value,false);
});

test('nearby requires an explicit location and rejects stale scope responses',async()=>{
 const queries=[],pending=[];
 const r=pageRuntime('community/nearby.vue',['point','scope','postFeed','storeFeed','error','loading','load','changeScope','locate'],{listCommunityPosts:q=>{queries.push(q);return new Promise(resolve=>pending.push(resolve))},listNearbyStores:async()=>({items:[{id:'store'}],page:1,pageSize:20,total:1,hasMore:false})},{'../../lib/amap':{locateCurrent:async()=>({latitude:0,longitude:120,city:'杭州'})}});
 const s=r.state;await s.load();assert.equal(queries.length,0);
 s.point.value={latitude:0,longitude:120};const first=s.load();const change=s.changeScope('stores');await change;
 pending[0]({items:[{id:'stale'}],page:1,pageSize:20,total:1,hasMore:false});await first;
 assert.equal(s.scope.value,'stores');assert.equal(s.storeFeed.value.items[0].id,'store');assert.equal(s.postFeed.value.items.length,0);assert.equal(s.loading.value,false);assert.equal(queries[0].city,undefined);
});

test('nearby query failure can retry and changing radius resets pagination',async()=>{
 let fail=true;const queries=[];
 const r=pageRuntime('community/nearby.vue',['point','radiusKm','error','loading','load','changeRadius','postFeed'],{listCommunityPosts:async q=>{queries.push(q);if(fail)throw Error('offline');return {items:[],page:q.page,pageSize:20,total:0,hasMore:false}}});
 const s=r.state;s.point.value={latitude:30,longitude:120};await s.load();assert.match(s.error.value,/offline/);assert.equal(s.loading.value,false);
 fail=false;await s.changeRadius(10);assert.equal(s.radiusKm.value,10);assert.equal(queries.at(-1).page,1);assert.equal(s.error.value,'');
});

test('city picker locates only on request and only writes a browsing preference',async()=>{
 let calls=0;const r=pageRuntime('community/city.vue',['locateCity','error'],{}, {'../../lib/amap':{locateCurrent:async()=>{calls++;return {latitude:30,longitude:120,city:'杭州'}}}});
 r.store.profile.city='上海';assert.equal(calls,0);await r.state.locateCity();assert.equal(calls,1);assert.equal(r.store.profile.city,'上海');assert.deepEqual(r.storage.get('jubensha.communityBrowseCity:tester'),{kind:'city',city:'杭州'});
});

test('leaving city picker cancels a pending location result without changing city or navigating again',async()=>{
 let complete;const r=pageRuntime('community/city.vue',['locateCity'],{}, {'../../lib/amap':{locateCurrent:()=>new Promise(resolve=>complete=resolve)}});
 let backs=0;r.uni.navigateBack=()=>backs++;
 const pending=r.state.locateCity();r.callbacks.onUnload?.();complete({latitude:30,longitude:120,city:'杭州'});await pending;
 assert.equal(r.storage.size,0);assert.equal(backs,0);
});
