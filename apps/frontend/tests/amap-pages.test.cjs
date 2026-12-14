const test=require('node:test');
const assert=require('node:assert/strict');
const {pageRuntime}=require('./p0-interactions.test.cjs');
const valid=v=>!!v&&typeof v.latitude==='number'&&Number.isFinite(v.latitude)&&Math.abs(v.latitude)<=90&&typeof v.longitude==='number'&&Number.isFinite(v.longitude)&&Math.abs(v.longitude)<=180;

test('merchant location is a draft until saved, validates input and retains it for retry',async()=>{
 let fail=true;const writes=[];
 const r=pageRuntime('merchant/dm-settings.vue',['settings','selectedStoreId','locationPoint','locationAddress','locationCity','locationError','saving','chooseStorePoint','saveLocation'],{
  saveStoreLocation:async payload=>{writes.push({...payload});if(fail)throw Error('network failure');return {id:'s',...payload};}
 },{'../../lib/amap':{validatePoint:valid,locateCurrent:async()=>({latitude:0,longitude:120,address:'新地址',city:'杭州'})}});
 const s=r.state;s.settings.value={stores:[{id:'s',address:'旧地址',city:'上海'}]};s.selectedStoreId.value='s';
 await s.saveLocation();assert.equal(writes.length,0);assert.match(s.locationError.value,/选择/);
 await s.chooseStorePoint(true);assert.equal(writes.length,0);assert.equal(s.settings.value.stores[0].address,'旧地址');
 await s.saveLocation();assert.equal(s.saving.value,'');assert.match(s.locationError.value,/network failure/);assert.equal(s.locationPoint.value.latitude,0);
 fail=false;await s.saveLocation();assert.equal(writes.length,2);assert.equal(s.settings.value.stores[0].address,'新地址');assert.equal(s.locationError.value,'');
});

test('merchant duplicate location saves do not issue concurrent writes',async()=>{
 let resolve;let writes=0;
 const r=pageRuntime('merchant/dm-settings.vue',['settings','selectedStoreId','locationPoint','locationAddress','locationCity','saving','saveLocation'],{saveStoreLocation:()=>{writes++;return new Promise(r=>resolve=r);}}, {'../../lib/amap':{validatePoint:valid}});
 const s=r.state;s.settings.value={stores:[{id:'s'}]};s.selectedStoreId.value='s';s.locationPoint.value={latitude:30,longitude:120};s.locationAddress.value=' 地址 ';s.locationCity.value=' 杭州 ';
 const pending=s.saveLocation();await s.saveLocation();assert.equal(writes,1);resolve({address:'地址',city:'杭州'});await pending;assert.equal(s.saving.value,'');
});

test('profile location waits for confirmation and never saves the city automatically',async()=>{
 let writes=0;const r=pageRuntime('profile/edit.vue',['city','detectCity','locatingCity','save'],{}, {
  '../../lib/amap':{locateCurrent:async()=>({latitude:30,longitude:120,city:'杭州'})},
  '../../lib/session':{ sessionSnapshot: () => ({ userId: 'tester' }), isCurrentSession: () => true }
 });
 r.store.saveProfile=async()=>writes++;
 let modal;r.uni.showModal=options=>modal=options;r.state.city.value='上海';
 const pending=r.state.detectCity();await Promise.resolve();await Promise.resolve();
 assert.equal(r.state.city.value,'上海');assert.equal(r.state.locatingCity.value,true,'Keep locating busy until modal answered');
 modal.success({confirm:false});await pending;assert.equal(r.state.city.value,'上海');assert.equal(writes,0);
 const next=r.state.detectCity();await Promise.resolve();await Promise.resolve();modal.success({confirm:true});await next;
 assert.equal(r.state.city.value,'杭州');assert.equal(writes,0);assert.equal(r.state.locatingCity.value,false);
});

test('store detail passes stored coordinates, prevents duplicate map opens and can retry failures',async()=>{
 let resolve;let calls=0;const r=pageRuntime('detail/index.vue',['storeDetail','openingMap','showStoreMap'],{}, {'../../lib/amap':{validatePoint:valid,openStoreMap:store=>{calls++;assert.equal(store.latitude,30);return new Promise(r=>resolve=r);}}});
 r.state.storeDetail.value={name:'门店',address:'地址',latitude:30,longitude:120};const pending=r.state.showStoreMap();await r.state.showStoreMap();assert.equal(calls,1);resolve();await pending;assert.equal(r.state.openingMap.value,false);
});
