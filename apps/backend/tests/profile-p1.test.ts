import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';
import { createSeedState } from '../src/seed.js';
import { JubenService } from '../src/services.js';
import { InMemoryStateStore } from '../src/store.js';

test('account lookup is exact, bound to the viewer, and returns only public friend card fields', async () => {
  const state = createSeedState();
  const [viewer, target, hidden] = state.users;
  const password = 'Profile-test-573!!';
  viewer.password = await hashPassword(password);
  hidden.publicProfileEnabled = false;
  const store = new InMemoryStateStore(state);
  const app = await buildApp(store);
  try {
    const path = '/api/friends/lookup';
    assert.equal((await app.inject({ url: `${path}?username=${target.username}` })).statusCode, 401);
    const login = await app.inject({ method: 'POST', url: '/api/auth/password', payload: { username: viewer.username, password } });
    assert.equal(login.statusCode, 200, login.body);
    const headers = { authorization: `Bearer ${login.json().token}` };
    assert.equal((await app.inject({ url: `${path}?username=${target.username}&viewerUserId=${target.id}`, headers })).statusCode, 403);
    for (const keyword of [target.username.slice(0, 2), hidden.username, 'missing-account']) {
      const response = await app.inject({ url: `${path}?username=${keyword}`, headers });
      assert.equal(response.statusCode, 200, response.body);
      assert.deepEqual(response.json(), { user: null });
    }
    const match = await app.inject({ url: `${path}?username=${target.username}`, headers });
    assert.equal(match.statusCode, 200, match.body);
    assert.equal(match.json().user.id, target.id);
    assert.deepEqual(Object.keys(match.json().user).sort(), ['friendStatus', 'id', 'nickname', ...(target.avatarUrl ? ['avatarUrl'] : [])].sort());

    const details = { gender: 'female', birthday: '2000-02-29', backgroundImageUrl: '/uploads/avatars/29cdf00a-b821-4854-8aeb-21edc76ac2cc.png' };
    const save = (payload: Record<string, unknown>) => app.inject({ method: 'PATCH', url: '/api/profile', headers, payload });
    assert.equal((await save({ ...details, birthday: '2001-02-29' })).statusCode, 400);
    assert.equal((await save({ ...details, birthday: '9999-02-28' })).statusCode, 400);
    assert.equal((await save({ ...details, backgroundImageUrl: 'https://example.com/external.png' })).statusCode, 400);
    const valid = await save(details);
    assert.equal(valid.statusCode, 200, valid.body);
    const profile = (await app.inject({ url: `/api/me/${viewer.id}`, headers })).json();
    for (const [key, value] of Object.entries(details)) assert.equal(profile[key], value);
    const publicPage = (await app.inject({ url: `/api/users/${viewer.id}/public-profile`, headers })).json();
    for (const key of Object.keys(details)) assert.equal(publicPage[key], undefined);
    const service = new JubenService(await store.load());
    const merchant = state.users.find((user) => user.roles.includes('merchant'))!;
    const vip = service.getMerchantWorkbench(merchant.id).vipUsers.find((user) => user.id === viewer.id);
    assert.ok(vip);
    for (const key of Object.keys(details)) assert.ok(!(key in vip));
    const cleared = await save({ gender: null, birthday: null, backgroundImageUrl: null });
    assert.equal(cleared.statusCode, 200, cleared.body);
    for (const key of Object.keys(details)) assert.equal(cleared.json()[key], undefined);
  } finally { await app.close(); }
});

test('own community history contains private-profile activity and excludes other users and incoming reactions', async () => {
  const state = createSeedState();
  const [viewer, other] = state.users;
  const password = 'Activity-test-754!!';
  viewer.password = await hashPassword(password);
  viewer.publicProfileEnabled = false;
  state.communityPosts = [];
  state.communityLikes = [];
  state.communityComments = [];
  const service = new JubenService(state);
  const postInput = { channel: 'script' as const, title: '测试剧本', body: '这是一段足够长的测试剧本复盘正文', city: '上海', images: [], topics: [], spoilerLevel: 'no_spoiler' as const };
  const ownPost = service.createCommunityPost({ ...postInput, authorUserId: viewer.id });
  const otherPost = service.createCommunityPost({ ...postInput, authorUserId: other.id, title: '另一位玩家发布' });
  service.toggleCommunityLike(otherPost.id, viewer.id);
  service.toggleCommunityLike(ownPost.id, other.id);
  service.createCommunityComment(otherPost.id, { authorUserId: viewer.id, content: '我写的评论' });
  service.createCommunityComment(ownPost.id, { authorUserId: other.id, content: '收到的评论' });
  const app = await buildApp(new InMemoryStateStore(state));
  try {
    const path = '/api/community/my-activity';
    const login = await app.inject({ method: 'POST', url: '/api/auth/password', payload: { username: viewer.username, password } });
    assert.equal(login.statusCode, 200, login.body);
    const headers = { authorization: `Bearer ${login.json().token}` };
    assert.equal((await app.inject({ url: `${path}?kind=posts` })).statusCode, 401);
    assert.equal((await app.inject({ url: `${path}?kind=posts&userId=${other.id}`, headers })).statusCode, 403);
    for (const [kind, expected] of [['posts', ownPost.id], ['likes', otherPost.id], ['comments', otherPost.id]]) {
      const response = await app.inject({ url: `${path}?kind=${kind}`, headers });
      assert.equal(response.statusCode, 200, response.body);
      assert.deepEqual(response.json().items.map((item: { post: { id: string } }) => item.post.id), [expected]);
    }
    const response = await app.inject({ url: `${path}?kind=comments&keyword=${encodeURIComponent(' 我写的 ')}`, headers });
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.json().items[0].comment, '我写的评论');
    const noMatch = await app.inject({ url: `${path}?kind=comments&keyword=${encodeURIComponent('收到的评论')}`, headers });
    assert.equal(noMatch.statusCode, 200, noMatch.body);
    assert.equal(noMatch.json().total, 0);
  } finally { await app.close(); }
});
