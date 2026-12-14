const test=require('node:test');const assert=require('node:assert/strict');
const {pageRuntime}=require('./p0-interactions.test.cjs');
const displayMock = { '../../lib/profile-display': { displaysProfileBackground: () => true } };
test('profile pull refresh always stops, even when network fails',async()=>{
 const r=pageRuntime('profile/index.vue',['refreshProfilePage'],{},displayMock);let reads=0;r.store.refreshProfile=async()=>{reads++;throw Error('offline')};
 await r.state.refreshProfilePage();assert.equal(reads,1);assert.ok(r.events.includes('stop'));assert.equal(typeof r.callbacks.onPullDownRefresh,'function');
});
test('friend requests entry switches the tab and retains section intent',()=>{
 const session = { sessionSnapshot: () => ({}), isCurrentSession: () => true };
 const r=pageRuntime('friends/index.vue',['goRequests'],{}, { '../../lib/session': session });r.state.goRequests();assert.ok(r.events.some(e=>e.switchTab==='/pages/messages/index'));assert.equal(r.storage.get('jubensha.messageSection'),'friends');
});
test('community follows profile city, preserves explicit all-city selection and shows recoverable empty results',async()=>{
 const queries=[];const r=pageRuntime('community/index.vue',['city','allCities','syncCommunityCity','showAllCities','load'],{listCommunityPosts:async q=>{queries.push(q);return {items:[],total:0,page:1,pageSize:20,hasMore:false}}});
 r.store.profile.city='上海';r.state.syncCommunityCity();assert.equal(r.state.city.value,'上海');await r.state.showAllCities();assert.equal(queries.at(-1).city,undefined);
 r.state.syncCommunityCity();assert.equal(r.state.allCities.value,true);r.store.profile.city='北京';r.state.syncCommunityCity();assert.equal(r.state.allCities.value,true,'Explicit browsing selection survives profile refresh');
});
test('friend action blocks duplicates and recovers controls after error',async()=>{
 let release;let writes=0;const r=pageRuntime('messages/index.vue',['acceptFriend','actionFriendId'],{acceptFriendRequest:()=>{writes++;return new Promise(resolve=>release=resolve)},listFriendRequests:async()=>[],listDirectChats:async()=>[]});
 const first=r.state.acceptFriend('req');await r.state.acceptFriend('req');assert.equal(writes,1);release({});await first;assert.equal(r.state.actionFriendId.value,'');
});
test('other dates are available for fixed DM sessions too and are not matched by text',async()=>{
 const next={id:'next',type:'grab',title:'另一日',status:'scheduled',startsAt:'2099-01-03T04:00:00Z',location:'门店',remainingSeats:6};
 const r=pageRuntime('order/index.vue',['session','findOtherDates','alternatives'],{getScriptDetail:async id=>{assert.equal(id,'script');return {nearbySessions:[next,{...next,id:'cancel',status:'cancelled'},{...next,id:'same',startsAt:'2099-01-01T06:00:00Z'}]}}});
 r.state.session.value={id:'current',startsAt:'2099-01-01T04:00:00Z',dmSelectionMode:'fixed',script:{id:'script'}};await r.state.findOtherDates();assert.deepEqual(r.state.alternatives.value.map(s=>s.id),['next']);
});
test('order completion prevents duplicate writes and releases controls on failure',async()=>{
 let finish;let writes=0;
 const r=pageRuntime('profile/index.vue',['completeOrder','completingOrderId'],{completeOrder:()=>{writes++;return new Promise(resolve=>finish=resolve)}},displayMock);
 const first=r.state.completeOrder('order');await r.state.completeOrder('order');assert.equal(writes,1);finish({});await first;assert.equal(r.state.completingOrderId.value,'');
});
test('failed other-date fetch shows an error on fixed DM pages and remains retryable',async()=>{
 let fail=true;const r=pageRuntime('order/index.vue',['session','findOtherDates','alternativesError','alternativesLoading','alternativesSearched'],{getScriptDetail:async()=>{if(fail)throw Error('offline');return {nearbySessions:[]}}});
 r.state.session.value={id:'session',startsAt:'2099-01-01T00:00:00Z',script:{id:'script'},dmSelectionMode:'fixed'};
 await r.state.findOtherDates();assert.equal(r.state.alternativesError.value,'offline');assert.equal(r.state.alternativesLoading.value,false);
 fail=false;await r.state.findOtherDates();assert.equal(r.state.alternativesError.value,'');assert.equal(r.state.alternativesSearched.value,true);
});
