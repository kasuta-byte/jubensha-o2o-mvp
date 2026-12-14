import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../src/app.js';
import { InMemoryStateStore } from '../src/store.js';
import { AuthSessions, hashPassword, verifyPassword } from '../src/auth.js';
import { createSeedState } from '../src/seed.js';
import { JubenService } from '../src/services.js';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.REALTIME_ENABLED = 'false';

test('default HTTP server rejects anonymous identities and demo authentication', async () => {
  const app = await buildApp(new InMemoryStateStore());
  try {
    for (const url of ['/api/me/user-merchant', '/api/workbench/merchant?userId=user-merchant', '/api/realtime/token?userId=user-merchant', '/api/home']) {
      const response = await app.inject({ url });
      assert.equal(response.statusCode, 401, url);
    }
    assert.equal((await app.inject({ url:'/api/me/user-merchant', headers:{authorization:'Bearer dev-token-user-merchant'} })).statusCode,401);
    for (const path of ['register','sms-login']) {
      assert.equal((await app.inject({ method:'POST', url:`/api/auth/${path}`, payload:{} })).statusCode,403);
    }
    const plain = await app.inject({ method:'POST',url:'/api/auth/password',payload:{username:'merchant',password:'123456'} });
    assert.equal(plain.statusCode,401,'plaintext demo passwords must not authenticate');
  } finally { await app.close(); }
});

const password = 'Local-auth-test-only-9481!';
async function fixture() {
  const state = createSeedState();
  const hash = await hashPassword(password);
  for (const user of state.users) user.password = hash;
  return new InMemoryStateStore(state);
}
async function login(app: Awaited<ReturnType<typeof buildApp>>, username = 'aurora') {
  const response = await app.inject({ method:'POST',url:'/api/auth/password',payload:{username,password} });
  assert.equal(response.statusCode,200,response.body);
  const body = response.json();
  assert.ok(body.expiresAt);
  assert.ok(!body.token.startsWith('dev-token'));
  assert.ok(!response.body.includes('scrypt-v1'));
  assert.ok(!response.body.includes('"password"'));
  return { authorization: `Bearer ${body.token}` };
}

test('password hashing uses unique salts and rejects legacy or incorrect passwords', async () => {
  const first = await hashPassword(password), second = await hashPassword(password);
  assert.notEqual(first,second);
  assert.equal(await verifyPassword(password,first),true);
  assert.equal(await verifyPassword('wrong',first),false);
  assert.equal(await verifyPassword(password,password),false);
});

test('authenticated identity is bound across query, body, personal resource and role routes', async () => {
  const store = await fixture(), app = await buildApp(store);
  try {
    const headers = await login(app);
    assert.equal((await app.inject({url:'/api/me/user-aurora',headers})).statusCode,200);
    assert.equal((await app.inject({url:'/api/me/user-merchant',headers})).statusCode,403);
    assert.equal((await app.inject({url:'/api/realtime/token',headers})).statusCode,200);
    for (const url of ['/api/home?userId=user-merchant','/api/workbench/merchant','/api/workbench/dm','/api/realtime/token?userId=user-merchant']) assert.equal((await app.inject({url,headers})).statusCode,403,url);
    for (const [url, payload] of [
      ['/api/profile',{userId:'user-merchant',nickname:'Attacker'}],
      ['/api/community/posts',{authorUserId:'user-merchant'}],
      ['/api/friends/requests',{requesterUserId:'user-merchant'}],
      ['/api/car-groups/x/invitations',{inviterUserId:'user-merchant',inviteeUserId:'user-caden'}]
    ] as const) {
      assert.equal((await app.inject({method:url === '/api/profile' ? 'PATCH':'POST',url,headers,payload})).statusCode,403,url);
    }
    assert.equal((await app.inject({url:'/api/home?nowIso=2099-01-01',headers})).statusCode,400);
    assert.equal((await app.inject({url:'/api/realtime/subscription-token?channel=user:user-merchant',headers})).statusCode,400);
    assert.equal((await app.inject({method:'POST',url:'/api/profile/avatar?userId=user-merchant',headers})).statusCode,403);
    const merchant = await login(app,'merchant');
    const workbench = await app.inject({url:'/api/workbench/merchant',headers:merchant});
    assert.equal(workbench.statusCode,200,workbench.body);
    assert.ok(!workbench.body.includes('scrypt-v1'));
    assert.ok(!workbench.body.includes('"password"'));
    assert.equal((await app.inject({method:'POST',url:'/api/auth/logout',headers})).statusCode,200);
    assert.equal((await app.inject({url:'/api/home',headers})).statusCode,401);
  } finally { await app.close(); }
});

test('session survives service restart; reset credentials and expiry invalidate it; disk stores only digest', async () => {
  const directory = await mkdtemp(join(tmpdir(),'jubensha-auth-'));
  const sessionFile = join(directory,'sessions.json');
  const store = await fixture(); let now = Date.now();
  let app = await buildApp(store,{sessionFile,now:()=>now,ttlMs:1000});
  try {
    const headers = await login(app);
    assert.ok(!(await readFile(sessionFile,'utf8')).includes(headers.authorization.slice(7)));
    await app.close(); app = await buildApp(store,{sessionFile,now:()=>now,ttlMs:1000});
    assert.equal((await app.inject({url:'/api/home',headers})).statusCode,200);
    now += 1001;
    assert.equal((await app.inject({url:'/api/home',headers})).statusCode,401);
    const next = await login(app);
    await store.mutate(state => { state.users.find(user=>user.username === 'aurora')!.password = 'disabled'; });
    assert.equal((await app.inject({url:'/api/home',headers:next})).statusCode,401);
  } finally { await app.close(); await rm(directory,{recursive:true,force:true}); }
});

test('only owner can complete a paid order, and completion is idempotent', async () => {
  const store = await fixture();
  await store.mutate(state => {
    const service = new JubenService(state);
    const result = service.lockRole({sessionId:'session-mirror',carGroupId:'session-mirror-car-1',userId:'user-aurora',roleId:'session-mirror-car-1-role-lan',nowIso:'2026-07-10T10:05:00+08:00'});
    service.payOrder({orderId:result.order.id,userId:'user-aurora',nowIso:'2026-07-10T10:06:00+08:00'});
  });
  const orderId = (await store.load()).orders[0].id;
  const app = await buildApp(store);
  try {
    const owner = await login(app), other = await login(app,'caden');
    assert.equal((await app.inject({method:'POST',url:`/api/orders/${orderId}/complete`,headers:other})).statusCode,403);
    const first = await app.inject({method:'POST',url:`/api/orders/${orderId}/complete`,headers:owner});
    assert.equal(first.statusCode,200,first.body);
    const second = await app.inject({method:'POST',url:`/api/orders/${orderId}/complete`,headers:owner});
    assert.equal(second.body,first.body);
    assert.equal((await store.load()).aiEntries.filter(entry=>entry.orderId===orderId).length,1);
  } finally { await app.close(); }
});

test('login throttles repeated guesses and CORS does not trust arbitrary origins', async () => {
  const app = await buildApp(await fixture());
  try {
    for (let i=0;i<8;i++) assert.equal((await app.inject({method:'POST',url:'/api/auth/password',payload:{username:'absent',password:'wrong'}})).statusCode,401);
    assert.equal((await app.inject({method:'POST',url:'/api/auth/password',payload:{username:'absent',password:'wrong'}})).statusCode,429);
    const response = await app.inject({method:'OPTIONS',url:'/api/home',headers:{origin:'https://untrusted.example'}});
    assert.equal(response.headers['access-control-allow-origin'],undefined);
    const allowed = await app.inject({method:'OPTIONS',url:'/api/home',headers:{origin:'http://localhost:5173'}});
    assert.equal(allowed.headers['access-control-allow-origin'],'http://localhost:5173');
    assert.match(allowed.headers['access-control-allow-headers'] as string,/Authorization/);
  } finally { await app.close(); }
});
