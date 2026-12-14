import assert from 'node:assert/strict';
import test from 'node:test';
import { InMemoryStateStore } from '../src/store.js';
import { provisionTestAccounts } from '../src/test-accounts.js';
import { verifyPassword } from '../src/auth.js';
import { provisionPrismaTestAccounts } from '../src/prisma-test-accounts.js';
import type { PrismaClient } from '@prisma/client';

test('provisioning replaces only legacy credentials, preserves business records, and is repeat safe', async () => {
  const store = new InMemoryStateStore();
  const before = await store.load();
  const first = await provisionTestAccounts(store, 4);
  const state = await store.load();
  assert.equal(state.users.length,before.users.length+4);
  assert.equal(first.length,state.users.length);
  for (const record of first) {
    const user = state.users.find(user=>user.username===record.username)!;
    assert.equal(await verifyPassword(record.password,user.password),true);
    assert.notEqual(record.password,'123456');
    assert.ok(record.password.length>=20);
  }
  const { users: _beforeUsers, ...beforeData } = before;
  const { users: _afterUsers, ...afterData } = state;
  assert.deepEqual(afterData,beforeData);
  for (const previous of before.users) {
    const {password: _a,...a} = previous;
    const {password: _b,...b} = state.users.find(user=>user.id===previous.id)!;
    assert.deepEqual(a,b);
  }
  assert.deepEqual(await provisionTestAccounts(store,4),[]);
  assert.deepEqual(await store.load(),state);
});

test('Prisma provisioning writes only changed user passwords and new players', async () => {
  const original = (await new InMemoryStateStore().load()).users[0];
  const createdAt = new Date('2020-01-01');
  const rows = [{ ...original, createdAt }];
  const events: string[] = [];
  const tx = {
    $executeRaw: async () => { events.push('lock'); },
    user: {
      findMany: async () => { events.push('read'); return structuredClone(rows); },
      update: async ({ where, data }: any) => {
        assert.deepEqual(Object.keys(data), ['password']);
        Object.assign(rows.find(row => row.id === where.id)!, data);
        events.push('update');
      },
      create: async ({ data }: any) => { rows.push({ ...data, createdAt: new Date() }); events.push('create'); }
    }
  };
  const client = { $transaction: async (action: any) => action(tx) } as unknown as PrismaClient;
  const credentials = await provisionPrismaTestAccounts(client, 1, async () => { events.push('file'); });
  assert.deepEqual(events, ['lock', 'read', 'file', 'update', 'create']);
  assert.equal(rows[0].createdAt, createdAt);
  const { password: _old, ...before } = original;
  const { password: _new, createdAt: _created, ...after } = rows[0];
  assert.deepEqual(after, before);
  assert.equal(rows.length, 2);
  assert.equal(await verifyPassword(credentials[0].password, rows[0].password), true);
  events.length = 0;
  assert.deepEqual(await provisionPrismaTestAccounts(client, 1), []);
  assert.deepEqual(events, ['lock', 'read']);
  events.length = 0;
  await assert.rejects(provisionPrismaTestAccounts(client, 1, async () => { throw new Error('disk full'); }, original.username), /disk full/);
  assert.deepEqual(events, ['lock', 'read']);
});
