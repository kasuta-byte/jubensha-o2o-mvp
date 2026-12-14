import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { createSeedState } from '../src/seed.js';
import { InMemoryStateStore } from '../src/store.js';

test('Android JSON DELETE releases player role and DM together and cancels pending order', async () => {
  const state=createSeedState();
  const car=state.carGroups[0], role=car.roles[0], user=state.users[0];
  const session=state.sessions.find(s=>s.id===car.sessionId)!;
  const now=new Date().toISOString();
  state.orders.push({id:'p0-order',sessionId:session.id,carGroupId:car.id,userId:user.id,roleId:role.id,roleName:role.name,createdAt:now,status:'pending_payment'});
  state.locks.push({id:'p0-lock',sessionId:session.id,roleId:role.id,userId:user.id,orderId:'p0-order',status:'locked',createdAt:now,expiresAt:new Date(Date.now()+600000).toISOString()});
  role.lockedByLockId='p0-lock';role.lockExpiresAt=new Date(Date.now()+600000).toISOString();
  state.dmBookings.push({id:'p0-dm-booking',dmId:state.dms[0].id,carGroupId:car.id,orderId:'p0-order',dmRoleId:'npc',roleName:'演绎角色',roleSummary:'',startsAt:now,endsAt:new Date(Date.now()+720*60000).toISOString(),status:'held',expiresAt:new Date(Date.now()+600000).toISOString()});
  const store=new InMemoryStateStore(state);
  const app=await buildApp(store,{demoAuth:true});
  try {
    const url=`/api/locks/p0-lock?userId=${encodeURIComponent(user.id)}`;
    const bad=await app.inject({method:'DELETE',url,headers:{'content-type':'application/json','content-length':'0'},payload:''});
    assert.equal(bad.statusCode,400);assert.match(bad.body,/empty|body/i);
    const good=await app.inject({method:'DELETE',url,headers:{'content-type':'application/json'},payload:{}});
    assert.equal(good.statusCode,200,good.body);
    const next=await store.load();
    assert.equal(next.orders.find(o=>o.id==='p0-order')?.status,'cancelled');
    assert.equal(next.locks.find(l=>l.id==='p0-lock')?.status,'released');
    assert.equal(next.dmBookings.find(b=>b.id==='p0-dm-booking')?.status,'released');
    assert.equal(next.carGroups[0].roles[0].lockedByLockId,undefined);
  } finally {await app.close();}
});
