const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vue = require('vue');

function pageRuntime(file, names, api, overrides={}) {
  const store = {isLoggedIn:true,currentUserId:'tester',profile:{roles:['merchant'],orders:[]},ensureLogin:()=>true,refreshProfile:async()=>{}};
  const source = fs.readFileSync(path.join(__dirname,'../src/pages',file),'utf8').match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1];
  const js = ts.transpileModule(source+`; return {${names.join(',')}}`,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
  const callbacks={}; const hooks = Object.fromEntries(['onShow','onHide','onLoad','onUnload','onPullDownRefresh','onReachBottom'].map(name=>[name,fn=>{callbacks[name]=fn}]));
  const req = id => {
    const local = id.split('/').at(-1);
    if (local === 'user-events' && !overrides[id]) return { listenUserEvents: () => () => {}, connectUserEvents: async () => {} };
    if (!overrides[id] && ['merchant-store', 'session-discovery', 'session-calendar'].includes(local)) {
      const source = fs.readFileSync(path.join(__dirname, '../src/lib', local + '.ts'), 'utf8');
      const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
      const exports = {};
      new Function('exports', 'uni', 'require', outputText)(exports, uni, require);
      return exports;
    }
    return overrides[id] || (id==='vue'?{...vue,watch:()=>{}}:id==='@dcloudio/uni-app'?hooks:id.endsWith('/api')?{api}:id.endsWith('/app')?{useAppStore:()=>store}:id.endsWith('/amap')?{validatePoint:v=>!!v&&Number.isFinite(v.latitude)&&Number.isFinite(v.longitude)}:id.endsWith('/realtime')?{createRealtimeClient:async()=>null,subscribeRealtime:async()=>{},communityFeedChannel:()=>''}:id.endsWith('/use-page-recovery')?{usePageRecovery:()=>{}}:id.endsWith('/format')?{formatTime:x=>x,orderStatusLabel:x=>x,roleLabel:x=>x}:id==='./dm-calendar'?{createMonthCalendar:()=>[],getDmCalendarCommitments:()=>[],getDmMonthlyUsage:()=>0}:require(id));
  };
  const events=[],storage=new Map();const uni={showToast:x=>events.push(x),stopPullDownRefresh:()=>events.push('stop'),setStorageSync:(k,v)=>storage.set(k,v),getStorageSync:k=>storage.get(k),removeStorageSync:k=>storage.delete(k),switchTab:x=>events.push({switchTab:x.url}),navigateTo:x=>events.push({navigateTo:x.url}),pageScrollTo:()=>{},navigateBack:()=>{}};
  return {store,callbacks,events,storage,uni,state:new Function('require','exports','uni','setInterval',js)(req,{},uni,()=>0)};
}

test('merchant can save, remove the last DM assignment, save again and retry a failed save without leaving',async()=>{
  let fail=false; const writes=[];
  const {state:s}=pageRuntime('merchant/dm-settings.vue',['settings','selectedScriptId','selectedStoreId','performanceRoles','capabilities','saving','scriptError','saveScript','toggleCapability'],{saveDmScriptConfig:async payload=>{if(fail)throw Error('test failure');writes.push(JSON.parse(JSON.stringify(payload)));return {...payload,id:'config',merchantId:'m'};}});
  s.settings.value={scripts:[{id:'script'}],configs:[],dms:[{id:'dm',residentStoreId:'store'}]};s.selectedScriptId.value='script';s.selectedStoreId.value='store';
  s.performanceRoles.value=[{id:'npc',name:'演绎角色',summary:''}];s.capabilities.value=[{dmId:'dm',roleIds:['npc']}];
  await s.saveScript();assert.equal(writes.length,1);assert.equal(s.saving.value,'');
  s.toggleCapability('dm','npc'); await s.saveScript();assert.equal(writes.length,2,'Cannot save removal of the last DM');assert.deepEqual(writes[1].capabilities,[]);
  s.toggleCapability('dm','npc');fail=true;await s.saveScript();assert.equal(s.saving.value,'');assert.match(s.scriptError.value,/test failure/);
  fail=false;await s.saveScript();assert.equal(writes.length,3);assert.equal(s.saving.value,'');
});

test('release succeeds without leaving and clears old player and DM selections; failure retains the hold',async()=>{
  let fail=true;const released=[];
  const {state:s,store}=pageRuntime('order/index.vue',['session','selectedCarGroupId','selectedRoleId','selectedDmId','selectedDmRoleId','createdOrder','currentLock','releasing','releaseHold'],{releaseOrderLock:async id=>{if(fail)throw Error('test failure');released.push(id);},getOrderSession:async()=>({id:'session',carGroups:[]})});
  s.session.value={id:'session',carGroups:[]};s.createdOrder.value={id:'order',status:'pending_payment'};s.currentLock.value={id:'lock',expiresAt:new Date(Date.now()+60000).toISOString()};
  s.selectedRoleId.value='player';s.selectedDmId.value='dm';s.selectedDmRoleId.value='npc';
  await s.releaseHold();assert.equal(s.createdOrder.value.id,'order');assert.equal(s.currentLock.value.id,'lock');assert.equal(s.releasing.value,false);
  fail=false;await s.releaseHold();assert.deepEqual(released,['lock']);assert.equal(s.createdOrder.value,null);assert.equal(s.currentLock.value,null);
  assert.equal(s.selectedRoleId.value,'','Old player role still selected');assert.equal(s.selectedDmId.value,'');assert.equal(s.selectedDmRoleId.value,'');assert.equal(s.releasing.value,false);
});

test('ordinary pages use page scrolling rather than unbounded root scroll views',()=>{
  const routes=JSON.parse(fs.readFileSync(path.join(__dirname,'../src/pages.json'),'utf8'));
  for(const page of routes.pages){const source=path.join(__dirname,'../src',page.path);const text=fs.readFileSync(fs.existsSync(source+'.vue')?source+'.vue':source+'.nvue','utf8');assert.doesNotMatch(text,/<template>\s*<scroll-view\b[^>]*scroll-y/,page.path);}
});
module.exports={pageRuntime};
