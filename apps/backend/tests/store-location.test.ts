import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';
import { createSeedState } from '../src/seed.js';
import { JubenService } from '../src/services.js';
import { InMemoryStateStore } from '../src/store.js';
import { PrismaStateStore } from '../src/prisma-store.js';
import type { PrismaClient } from '@prisma/client';

const url = '/api/workbench/merchant/store-location';
const input = { operatorUserId: 'user-merchant', storeId: 'store-mist', latitude: 23.1291, longitude: 113.2644, address: '  新门店地址  ', city: '  广州  ' };

test('merchant saves a GCJ-02 coordinate pair and trimmed address in StoreDetail', async () => {
  const store = new InMemoryStateStore();
  const app = await buildApp(store, { demoAuth: true });
  try {
    const old = await app.inject({ url: '/api/stores/store-mist' });
    assert.equal(old.statusCode, 200);
    assert.equal(old.json().latitude, undefined);
    assert.equal(old.json().longitude, undefined);
    const saved = await app.inject({ method: 'POST', url, payload: input });
    assert.equal(saved.statusCode, 200, saved.body);
    assert.equal(saved.json().latitude, input.latitude);
    assert.equal(saved.json().longitude, input.longitude);
    assert.equal(saved.json().address, '新门店地址');
    assert.equal(saved.json().city, '广州');
    assert.ok(Array.isArray(saved.json().sessions));
    const reread = await app.inject({ url: '/api/stores/store-mist' });
    assert.equal(reread.json().latitude, input.latitude);
    assert.equal(reread.json().longitude, input.longitude);
  } finally { await app.close(); }
});

test('invalid or missing coordinate pairs and addresses never partially update the store', async () => {
  const store = new InMemoryStateStore();
  const app = await buildApp(store, { demoAuth: true });
  try {
    const before = await store.load();
    for (const changes of [
      { latitude: 90.01 }, { latitude: -90.01 }, { longitude: 180.01 }, { longitude: -180.01 },
      { latitude: null }, { longitude: null }, { latitude: '23' }, { longitude: '113' },
      { latitude: undefined }, { longitude: undefined }, { address: '  ' }, { city: '  ' },
      { address: 'a'.repeat(501) }, { city: 'a'.repeat(81) }
    ]) {
      const response = await app.inject({ method: 'POST', url, payload: { ...input, ...changes } });
      assert.equal(response.statusCode, 400, response.body);
      assert.deepEqual(await store.load(), before);
    }
  } finally { await app.close(); }
});

test('service validates finite coordinates before mutating even when called directly', () => {
  const state = createSeedState();
  const service = new JubenService(state);
  const save = (value: typeof input) => service.saveStoreLocation(value);
  for (const latitude of [NaN, Infinity, -Infinity, 91]) {
    const before = structuredClone(state);
    assert.throws(() => save({ ...input, latitude }), /坐标/);
    assert.deepEqual(state, before);
  }
  for (const longitude of [NaN, Infinity, -Infinity, 181]) {
    assert.throws(() => save({ ...input, longitude }), /坐标/);
  }
  for (const [latitude, longitude] of [[-90, -180], [90, 180], [0, 0]]) {
    const result = save({ ...input, latitude, longitude });
    assert.equal(result.latitude, latitude);
    assert.equal(result.longitude, longitude);
  }
});

test('only the owning merchant can update a store', async () => {
  const state = createSeedState();
  state.stores.push({ ...state.stores[0], id: 'store-other', merchantId: 'merchant-other' });
  const store = new InMemoryStateStore(state);
  const app = await buildApp(store, { demoAuth: true });
  try {
    for (const changes of [{ operatorUserId: 'user-aurora' }, { storeId: 'store-other' }, { storeId: 'missing' }]) {
      const response = await app.inject({ method: 'POST', url, payload: { ...input, ...changes } });
      assert.equal(response.statusCode, 400, response.body);
      assert.deepEqual(await store.load(), state);
    }
  } finally { await app.close(); }
});

test('store location endpoint uses authenticated identity and rejects impersonation', async () => {
  const state = createSeedState();
  const password = 'Isolated-map-test-572!';
  const hash = await hashPassword(password);
  for (const user of state.users) user.password = hash;
  const store = new InMemoryStateStore(state);
  const app = await buildApp(store);
  try {
    const response = await app.inject({ method: 'POST', url, payload: input });
    assert.equal(response.statusCode, 401);
    const login = async (username: string) => {
      const response = await app.inject({ method: 'POST', url: '/api/auth/password', payload: { username, password } });
      assert.equal(response.statusCode, 200, response.body);
      return { authorization: `Bearer ${response.json().token}` };
    };
    const headers = await login('merchant');
    const spoofed = await app.inject({ method: 'POST', url, headers, payload: { ...input, operatorUserId: 'user-aurora' } });
    assert.equal(spoofed.statusCode, 403);
    const player = await login('aurora');
    assert.equal((await app.inject({ method: 'POST', url, headers: player, payload: { ...input, operatorUserId: 'user-aurora' } })).statusCode, 403);
    assert.deepEqual(await store.load(), state);
    const { operatorUserId, ...boundInput } = input;
    const saved = await app.inject({ method: 'POST', url, headers, payload: boundInput });
    assert.equal(saved.statusCode, 200, saved.body);
    assert.equal(saved.json().latitude, input.latitude);
  } finally { await app.close(); }
});

test('Prisma store maps nullable coordinates both ways without any database connection', async () => {
  // Delegate substitute exercises the real persistence mapping, never a Prisma connection.
  let rows: Record<string, unknown>[] = [];
  const emptyDelegate = { findMany: async () => [], deleteMany: async () => ({}), create: async () => ({}) };
  const storeDelegate = {
    findMany: async () => structuredClone(rows),
    deleteMany: async () => { rows = []; },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      rows.push({ ...structuredClone(data), latitude: data.latitude ?? null, longitude: data.longitude ?? null });
      return data;
    }
  };
  const tx = new Proxy({}, { get: (_target, key) => key === '$executeRaw' ? async () => 0 : key === 'store' ? storeDelegate : emptyDelegate });
  const client = { $transaction: async (action: (value: unknown) => unknown) => action(tx) } as unknown as PrismaClient;
  const store = new PrismaStateStore(client);
  const seed = createSeedState();
  const empty = Object.fromEntries(Object.keys(seed).map(key => [key, []])) as typeof seed;
  const legacy = seed.stores[0];
  await store.save({ ...empty, stores: [legacy] });
  const historical = (await store.load()).stores[0];
  assert.equal(historical.latitude, undefined);
  assert.equal(historical.longitude, undefined);
  const located = { ...legacy, latitude: input.latitude, longitude: input.longitude };
  await store.save({ ...empty, stores: [located] });
  assert.equal(rows[0].latitude, input.latitude);
  assert.equal(rows[0].longitude, input.longitude);
  const loaded = (await store.load()).stores[0];
  assert.equal(loaded.latitude, input.latitude);
  assert.equal(loaded.longitude, input.longitude);
});
