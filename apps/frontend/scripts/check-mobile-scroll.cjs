// Run after build:h5. Playwright must be installed or available through NODE_PATH.
// Uses isolated fixture requests: no cloud credentials or business writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(process.env.UNI_OUTPUT_DIR || path.join(__dirname, '../dist/build/h5'));
const image = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const user = {id:'scroll-tester',username:'scroll-tester',nickname:'滚动测试',roles:['merchant'],activeRole:'merchant',merchantId:'shop',city:'上海',chats:[],badges:[],level:1,merchantVipStoreIds:[]};
user.aiEntries=[];user.preferredScriptTypes=['推理'];user.preferredEmotions=['救赎'];
user.orders=Array.from({length:20},(_,i)=>({id:`order-${i}`,sessionId:'session',roleName:'测试角色',status:'cancelled',type:'grab'}));
const posts = Array.from({length:6},(_,i)=>({id:`post-${i}`,author:user,channel:'local',title:`长页面滚动测试 ${i}`,body:'用于验证滑到底部后返回上方内容的触摸手势。'.repeat(8),images:[],topics:[],city:'上海',spoilerLevel:'no_spoiler',createdAt:'2026-10-23T00:00:00Z',commentsCount:0,likesCount:0,favoritesCount:0}));
const workbench = {merchant:{id:'shop',name:'滚动测试商家'},stores:[{id:'store',city:'上海',address:'测试门店'}],sessions:[],orders:[],scripts:Array.from({length:4},(_,i)=>({id:`script-${i}`,title:`测试剧本 ${i}`,cover:image,type:'情感',rating:8,characters:[]})),dms:Array.from({length:4},(_,i)=>({id:`dm-${i}`,name:`测试 DM ${i}`,avatar:image,specialties:['情感'],rating:8,sessions:[]}))};
const conversations = Array.from({length:20},(_,i)=>({id:`conversation-${i}`,user:{...user,id:`friend-${i}`,nickname:`滚动测试好友 ${i}`},createdAt:'2026-10-23T00:00:00Z',updatedAt:'2026-10-23T00:00:00Z',latestMessage:{content:'用于验证消息页长列表滚动',sentAt:'2026-10-23T00:00:00Z'}}));
const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'};

async function swipe(cdp,from,to) {
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:190,y:from}]});
  for(let i=1;i<=14;i++) {
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:190,y:from+(to-from)*i/14}]});
    await new Promise(resolve=>setTimeout(resolve,20));
  }
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
}

(async()=>{
  const server = http.createServer((req,res)=>{
    const target = path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
    if(target!==root && !target.startsWith(root+path.sep)) {res.writeHead(403).end();return;}
    const file = target===root ? path.join(root,'index.html') : target;
    if(!fs.existsSync(file)||!fs.statSync(file).isFile()) {res.writeHead(404).end();return;}
    res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHANNEL?{channel:process.env.PLAYWRIGHT_CHANNEL}:{})});
    const failures = [];
    for(const routeName of ['home','community','messages','dm-settings','profile']) {
      const endpoint = {home:'/api/workbench/merchant',community:'/api/community/posts',messages:'/api/direct-chats','dm-settings':'/api/workbench/merchant/dm-settings',profile:'/api/me/scroll-tester'}[routeName];
      const contentSelector = {home:'.merchant-dm-card',community:'.post-card',messages:'.conversation-row','dm-settings':'[data-testid="save-script-config"]',profile:'.order-card'}[routeName];
      const roles=Array.from({length:12},(_,i)=>({id:`npc-${i}`,name:`演绎角色${i}`,summary:'角色简介'}));
      const settingsFixture={scripts:[{id:'script',title:'测试剧本'}],stores:[{id:'store',name:'测试门店'}],dms:[{id:'dm',name:'测试DM',residentStoreId:'store',residentStoreName:'测试门店'}],configs:[{id:'config',merchantId:'shop',scriptId:'script',durationMinutes:720,roles,capabilities:[{dmId:'dm',roleIds:['npc-0']}]}],plans:[],bookings:[]};
      let failSave=false;
      let requests = [{id:'request-1',requesterUserId:'friend',recipientUserId:user.id,status:'pending',source:'profile',createdAt:'2026-10-23T00:00:00Z',user:{...user,id:'friend',nickname:'申请玩家'}}];
      const context = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
      const page = await context.newPage();
      const errors = [], calls = [];
      let pagination = false;
      page.on('pageerror',e=>errors.push(e.message));
      await context.addInitScript(()=>{localStorage.setItem('jubensha.currentUserId','scroll-tester');localStorage.setItem('jubensha.token','isolated-scroll-fixture');});
      await page.route('**/api/**',async route=>{
        const url = new URL(route.request().url());
        calls.push({path:url.pathname,page:url.searchParams.get('page'),city:url.searchParams.get('city'),latitude:url.searchParams.get('latitude'),method:route.request().method()});
        let body = [];
        let status = 200;
        if(url.pathname==='/api/profile' && route.request().method()==='PATCH') {
          Object.assign(user,route.request().postDataJSON());
          await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(user)});return;
        }
        if(url.pathname==='/api/friends/requests') {
          await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(requests)});return;
        }
        if(url.pathname==='/api/friends/requests/request-1/accept') {
          requests=[];await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({id:'request-1',status:'accepted'})});return;
        }
        if(url.pathname===endpoint+'/script' && routeName==='dm-settings') {
          if(failSave){status=503;body={message:'测试保存失败'};}
          else {body={...route.request().postDataJSON(),id:'config',merchantId:'shop'};settingsFixture.configs=[body];}
        }
        else if(url.pathname==='/api/workbench/merchant/dm-settings') body=settingsFixture;
        else if(url.pathname.startsWith('/api/me/')) body=user;
        else if(url.pathname==='/api/workbench/merchant') body=workbench;
        else if(url.pathname==='/api/direct-chats') body=conversations;
        else if(url.pathname==='/api/drop-alerts') body={items:[]};
        else if(url.pathname==='/api/community/cities') body=['上海','北京','杭州'];
        else if(url.pathname==='/api/community/posts') {
          const current = Number(url.searchParams.get('page')||1);
          body=url.searchParams.get('city')==='北京'?{items:[],page:1,pageSize:20,total:0,hasMore:false}:{items:current===1?posts: [{...posts[0],id:'post-next-page'}],page:current,pageSize:20,total:pagination?7:6,hasMore:pagination&&current===1};
        } else if(url.pathname.startsWith('/api/realtime/')) {status=503;body={message:'Realtime not part of this isolated test'};}
        await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
      });
      try {
        await page.goto(base+'/#/'+(routeName==='dm-settings'?'pages/merchant/dm-settings':'pages/'+routeName+'/index'));
        await page.locator(contentSelector).last().waitFor();
        if(routeName==='profile') assert.ok((await page.locator('[data-testid="preferred-type"]').innerText()).includes('推理'));
        const cdp = await context.newCDPSession(page);
        await page.evaluate(()=>{
          window.scrollTo(0,document.documentElement.scrollHeight);
          window.__blockedScrollMoves=0;
          document.addEventListener('touchmove',event=>{if(event.defaultPrevented) window.__blockedScrollMoves++;});
        });
        await page.waitForTimeout(150);
        const before = await page.evaluate(()=>scrollY);
        assert.ok(before>400,'Fixture must be a long page');
        const readsBefore = calls.filter(c=>c.path===endpoint).length;
        // Overshoot the bottom first, then reverse direction on the next gesture.
        await swipe(cdp,650,350);
        await swipe(cdp,330,650);
        await page.waitForTimeout(150);
        const after = await page.evaluate(()=>({top:scrollY,blocked:window.__blockedScrollMoves}));
        assert.ok(after.top<before-100,`Bottom reversal stalled: before=${before}, after=${after.top}, intercepted moves=${after.blocked}`);
        assert.equal(after.blocked,0,'Pull-to-refresh intercepted a gesture away from the top');
        assert.equal(calls.filter(c=>c.path===endpoint).length,readsBefore,'Returning from bottom must not refresh the feed');
        if(routeName==='dm-settings') {
          const save=page.locator(contentSelector);
          async function saveAndWait(status) {
            const response=page.waitForResponse(r=>r.url().includes(endpoint+'/script')&&r.status()===status);
            await save.click();await response;
            await page.waitForFunction(()=>!document.querySelector('[data-testid="save-script-config"]').hasAttribute('disabled'));
          }
          await saveAndWait(200);
          await page.locator('[data-testid="capability-role"]').first().click();
          await saveAndWait(200);assert.deepEqual(settingsFixture.configs[0].capabilities,[]);
          await page.locator('[data-testid="capability-role"]').first().click();
          failSave=true;await saveAndWait(503);await page.getByText('测试保存失败',{exact:true}).waitFor();
          failSave=false;await saveAndWait(200);
          await page.reload();await page.locator('[data-testid="capability-role"]').first().waitFor();
          assert.equal(await page.locator('[data-testid="capability-role"]').first().getAttribute('aria-checked'),'true');
          assert.deepEqual(errors,[]);
          console.log('PASS dm-settings: bottom reversal, repeated save, remove last assignment, failed save retry and persistence after reload.');
          continue;
        }
        // At the actual top the same downward gesture must still refresh.
        await page.evaluate(()=>window.scrollTo(0,0));
        await page.waitForTimeout(100);
        const refreshed = page.waitForResponse(r=>r.url().includes(endpoint)&&r.status()===200,{timeout:5000});
        await swipe(cdp,200,570);
        await refreshed;
        assert.ok(calls.filter(c=>c.path===endpoint).length>readsBefore,'Top pull-to-refresh stopped working');
        if(routeName==='community') {
          pagination=true;
          await page.reload();
          await page.locator('.post-card').last().waitFor();
          await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
          await page.locator('.post-card').filter({hasText:'长页面滚动测试 0'}).nth(1).waitFor();
          assert.ok(calls.some(c=>c.path==='/api/community/posts'&&c.page==='2'),'Page bottom did not request the next page');
          await page.goto(base+'/#/pages/profile/edit');
          await page.locator('.text-input input').nth(1).fill('北京');
          const saved=page.waitForResponse(r=>r.url().includes('/api/profile')&&r.request().method()==='PATCH');
          await page.getByText('保存资料',{exact:true}).click();await saved;
          await page.goto(base+'/#/pages/community/index');
          await page.getByText('暂无动态',{exact:true}).waitFor();
          assert.ok((await page.locator('.community-topbar__city').innerText()).includes('北京'));
          await page.getByText('查看全部城市动态',{exact:true}).first().click();
          await page.locator('.post-card').first().waitFor();
          assert.ok((await page.locator('.community-topbar__city').innerText()).includes('全部城市'));
          console.log('PASS city change: saved profile city filters empty feed; all-city action restores posts without deleting data.');
          const profileCity=user.city;
          await page.locator('.community-topbar__city').click();
          await page.locator('.city-page .search-input input').fill('杭州');
          await page.locator('.city-grid .ghost-btn').filter({hasText:'杭州'}).click();
          await page.waitForFunction(()=>document.querySelector('.community-topbar__city')?.textContent.includes('杭州'));
          assert.equal(user.city,profileCity,'Browsing a city must not modify profile');
          assert.equal(calls.filter(c=>c.path==='/api/community/posts').at(-1).city,'杭州');
          await page.reload();await page.locator('.post-card').first().waitFor();
          assert.ok((await page.locator('.community-topbar__city').innerText()).includes('杭州'));
          await page.locator('.community-topbar__action').filter({hasText:'附近'}).click();
          await page.getByText('定位查看附近',{exact:true}).waitFor();
          assert.equal(calls.filter(c=>c.latitude!==null).length,0,'Entering nearby must not send coordinates automatically');
          await page.getByText('定位查看附近',{exact:true}).click();
          await page.waitForFunction(()=>document.querySelector('.nearby-page .error')?.textContent.includes('安卓'));
          console.log('PASS location entry: searchable browsing city persists independently; nearby requires explicit action and H5 explains Android location requirement.');
        }
        if(routeName==='messages') {
          await page.getByText('我的好友',{exact:true}).click();
          await page.getByText('查看好友申请',{exact:true}).click();
          await page.waitForURL(/pages\/messages\/index/);
          await page.locator('[data-testid="friend-requests"]').waitFor();
          const accepted=page.waitForResponse(r=>r.url().includes('/request-1/accept'));
          await page.locator('.friend-request-card').getByText('接受',{exact:true}).click();await accepted;
          await page.getByText('暂无待处理的好友申请。',{exact:true}).waitFor();
          assert.equal(calls.filter(c=>c.path.endsWith('/request-1/accept')).length,1);
          console.log('PASS friend requests: friends entry switches to messages tab, accept updates request state.');
        }
        assert.deepEqual(errors,[]);
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
        console.log(`PASS ${routeName}: bottom overshoot/reversal, no false refresh, top refresh${routeName==='community'?', next-page loading':''}, no JS errors/overflow.`);
      } catch(error) {failures.push(`${routeName}: ${error.message}`);}
      finally {await context.close();}
    }
    assert.deepEqual(failures,[]);
  } finally {
    if(browser) await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
})().catch(error=>{console.error(error.message);process.exitCode=1;});
