import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../src/app.js';
import { createSeedState } from '../src/seed.js';
import { JubenService } from '../src/services.js';
import { InMemoryStateStore } from '../src/store.js';
import { PrismaStateStore } from '../src/prisma-store.js';
import type { PrismaClient } from '@prisma/client';
import { distanceMeters, validateNearbyQuery } from '../src/geo.js';
import { hashPassword } from '../src/auth.js';

const location = { latitude: 23, longitude: 113, name: '  地点  ', address: ' 地址 ' };
const input = { authorUserId: 'user-aurora', channel: 'local' as const, title: '地点测试', body: '足够长的测试正文用于位置验证', images: [], topics: [], city: '广州', spoilerLevel: 'no_spoiler' as const };

test('post location is optional, normalized, and invalid data is rejected atomically', () => {
  const state = createSeedState(); const service = new JubenService(state);
  assert.equal(service.createCommunityPost(input).location, undefined);
  assert.deepEqual(service.createCommunityPost({ ...input, location }).location, { ...location, name: '地点', address: '地址' });
  for (const value of [null, {}, { ...location, latitude: undefined }, { ...location, longitude: undefined }, { ...location, latitude: '23' }, { ...location, latitude: NaN }, { ...location, longitude: Infinity }, { ...location, latitude: 91 }, { ...location, longitude: -181 }, { ...location, name: ' ' }, { ...location, address: 1 }]) {
    const before = structuredClone(state);
    assert.throws(() => service.createCommunityPost({ ...input, location: value as any }));
    assert.deepEqual(state, before);
  }
});

test('nearby feed filters before stable pagination across cities and keeps legacy in normal feed', () => {
  const state = createSeedState(); state.communityPosts = []; const service = new JubenService(state);
  service.createCommunityPost(input);
  const far = service.createCommunityPost({ ...input, city: '佛山', location: { ...location, longitude: 113.01 } });
  const near = service.createCommunityPost({ ...input, city: '东莞', location: { ...location, longitude: 113 } });
  service.createCommunityPost({ ...input, location: { ...location, longitude: 114 } });
  const query = { latitude: 23, longitude: 113, sort: 'distance' as const, pageSize: 1 };
  const first = service.listCommunityPosts(query);
  assert.equal(first.total, 2); assert.equal(first.hasMore, true); assert.equal(first.items[0].id, near.id); assert.equal(first.items[0].distanceMeters, 0);
  assert.equal(service.listCommunityPosts({ ...query, page: 2 }).items[0].id, far.id);
  assert.equal(service.listCommunityPosts({ ...query, city: '广州' }).total, 0);
  assert.equal(service.listCommunityPosts().total, 4); assert.equal(service.listCommunityPosts().items[0].distanceMeters, undefined);
  assert.equal(service.listCommunityPosts({ ...query, radiusKm: 0.1 }).total, 1);
  assert.equal(service.listCommunityPosts({ ...query, keyword: '不存在' }).total, 0);
});

test('nearby stores exclude missing coordinates and sort ties by id before pagination', () => {
  const state = createSeedState(); const base = state.stores[0];
  state.stores = [{ ...base, id: 'b', latitude: 23, longitude: 113 }, { ...base, id: 'a', city: '佛山', latitude: 23, longitude: 113 }, { ...base, id: 'legacy' }, { ...base, id: 'far', latitude: 24, longitude: 114 }];
  const service = new JubenService(state);
  const result = service.listNearbyStores({ latitude: 23, longitude: 113, pageSize: 1 });
  assert.equal(result.total, 2); assert.equal(result.hasMore, true); assert.equal(result.items[0].id, 'a'); assert.equal(result.items[0].distanceMeters, 0); assert.ok(Array.isArray(result.items[0].sessions));
  assert.equal(service.listNearbyStores({ latitude: 23, longitude: 113, pageSize: 1, page: 2 }).items[0].id, 'b');
});

test('API validates coordinate pairs, strict numeric input, radius, sort and cities', async () => {
  const store = new InMemoryStateStore(); const app = await buildApp(store, { demoAuth: true });
  try {
    for (const query of ['latitude=23', 'longitude=113', 'latitude=NaN&longitude=113', 'latitude=Infinity&longitude=113', 'latitude=&longitude=113', 'latitude=91&longitude=113', 'latitude=23&longitude=181', 'latitude=23&longitude=113&radiusKm=0.09', 'latitude=23&longitude=113&radiusKm=51', 'sort=distance', 'sort=bad', 'radiusKm=5']) {
      const response = await app.inject({ url: `/api/community/posts?${query}` }); assert.equal(response.statusCode, 400, response.body);
    }
    assert.equal((await app.inject({ url: '/api/stores/nearby' })).statusCode, 400);
    assert.equal((await app.inject({ url: '/api/stores/nearby?latitude=23&longitude=113' })).statusCode, 200);
    const cities = await app.inject({ url: '/api/community/cities' }); assert.equal(cities.statusCode, 200);
    const state = await store.load(); assert.deepEqual(cities.json(), [...new Set([...state.communityPosts, ...state.stores].map(x => x.city).filter(Boolean))].sort((a,b) => a.localeCompare(b, 'zh-CN')));
    const before = await store.load();
    const invalid = await app.inject({ method: 'POST', url: '/api/community/posts', payload: { ...input, location: { ...location, longitude: null } } }); assert.equal(invalid.statusCode, 400); assert.deepEqual(await store.load(), before);
    const valid = await app.inject({ method: 'POST', url: '/api/community/posts', payload: { ...input, location } }); assert.equal(valid.statusCode, 200, valid.body); assert.equal(valid.json().location.name, '地点');
    assert.equal((await app.inject({ url: `/api/community/posts/${valid.json().id}` })).json().post.location.latitude, 23);
  } finally { await app.close(); }
});

test('location publishing requires authentication and rejects impersonation', async () => {
  const state = createSeedState(); const password = 'Community-location-test-572!';
  state.users[0].password = await hashPassword(password);
  const store = new InMemoryStateStore(state); const app = await buildApp(store);
  try {
    assert.equal((await app.inject({ method: 'POST', url: '/api/community/posts', payload: { ...input, location } })).statusCode, 401);
    const login = await app.inject({ method: 'POST', url: '/api/auth/password', payload: { username: state.users[0].username, password } });
    assert.equal(login.statusCode, 200, login.body);
    const headers = { authorization: `Bearer ${login.json().token}` };
    const before = await store.load();
    assert.equal((await app.inject({ method: 'POST', url: '/api/community/posts', headers, payload: { ...input, authorUserId: 'user-caden', location } })).statusCode, 403);
    assert.deepEqual(await store.load(), before);
    const { authorUserId, ...bound } = input;
    const response = await app.inject({ method: 'POST', url: '/api/community/posts', headers, payload: { ...bound, location } });
    assert.equal(response.statusCode, 200, response.body); assert.equal(response.json().author.id, state.users[0].id);
  }
  finally { await app.close(); }
});

test('pure geo validation rejects nonfinite/incomplete inputs and distance remains finite at poles/antipodes', () => {
  for (const value of [{ latitude: NaN, longitude: 0 }, { latitude: 0, longitude: Infinity }, { latitude: 0 }, { latitude: null, longitude: 0 }, { latitude: 0, longitude: 0, radiusKm: NaN }, { latitude: 0, longitude: 0, radiusKm: '5' }]) assert.throws(() => validateNearbyQuery(value as any));
  assert.equal(distanceMeters(0, 0, 0, 0), 0);
  assert.ok(Number.isFinite(distanceMeters(-90, -180, 90, 180)));
  assert.ok(Math.abs(distanceMeters(0, 0, 0, 180) - Math.PI * 6371000) < 0.01);
});

test('radius boundary is inclusive, nearby latest uses stable time/id ordering and preserves profile', () => {
  const state = createSeedState(); state.communityPosts = []; const service = new JubenService(state);
  const profiles = structuredClone(state.users);
  const latAt5Km = 5000 / 6371000 * 180 / Math.PI;
  const base = service.createCommunityPost({ ...input, location: { latitude: 0, longitude: 0, name: '原点' } });
  const template = state.communityPosts[0];
  state.communityPosts = [
    { ...template, id: 'z', createdAt: '2030-01-01T00:00:00Z', location: { latitude: latAt5Km, longitude: 0, name: '边界' } },
    { ...template, id: 'b', createdAt: '2031-01-01T00:00:00Z' },
    { ...template, id: 'a', createdAt: '2031-01-01T00:00:00Z' },
    { ...template, id: 'outside', location: { latitude: latAt5Km + 0.000001, longitude: 0, name: '范围外' } }
  ];
  const result = service.listCommunityPosts({ latitude: 0, longitude: 0, sort: 'latest', pageSize: 2 });
  assert.equal(result.total, 3); assert.deepEqual(result.items.map(x => x.id), ['a', 'b']); assert.equal(result.hasMore, true);
  assert.equal(service.listCommunityPosts({ latitude: 0, longitude: 0, pageSize: 2, page: 2 }).items[0].id, 'z');
  assert.deepEqual(state.users, profiles); assert.ok(base.location);
});

test('Prisma mapping round trips location and nullable legacy posts without connecting', async () => {
  let rows: any[] = [];
  const emptyDelegate = { findMany: async () => [], deleteMany: async () => ({}), create: async () => ({}) };
  const delegate = { findMany: async () => structuredClone(rows), deleteMany: async () => { rows = []; }, create: async ({ data }: { data: any }) => { rows.push(structuredClone(data)); return data; } };
  const tx = new Proxy({}, { get: (_, key) => key === '$executeRaw' ? async () => 0 : key === 'communityPost' ? delegate : emptyDelegate });
  const store = new PrismaStateStore({ $transaction: async (action: any) => action(tx) } as PrismaClient);
  const state = createSeedState(); const empty = Object.fromEntries(Object.keys(state).map(key => [key, []])) as typeof state;
  const service = new JubenService(state); service.createCommunityPost({ ...input, location });
  await store.save({ ...empty, communityPosts: [state.communityPosts[0], state.communityPosts.at(-1)!] });
  assert.equal(rows[0].latitude, null); assert.equal(rows[1].locationName, '地点');
  const loaded = await store.load(); assert.equal(loaded.communityPosts[0].location, undefined); assert.deepEqual(loaded.communityPosts[1].location, { ...location, name: '地点', address: '地址' });
});
