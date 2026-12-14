import assert from 'node:assert/strict';
import test from 'node:test';
import { apiBaseUrl, realtimeUrl, normalizeMedia } from '../src/lib/cloud-runtime';

test('cloud endpoints override local development defaults without double slashes', () => {
  assert.equal(apiBaseUrl('https://203.0.113.10/'), 'https://203.0.113.10');
  assert.equal(apiBaseUrl(undefined), 'http://127.0.0.1:4000');
  assert.equal(realtimeUrl('wss://203.0.113.10/connection/websocket'), 'wss://203.0.113.10/connection/websocket');
  assert.equal(realtimeUrl(undefined), 'ws://127.0.0.1:8000/connection/websocket');
});

test('APK media uses API origin while external assets, bundled files and message text remain unchanged', () => {
  const source = { cover: 'http://127.0.0.1:4000/uploads/script-covers/a.jpg', avatar: '/uploads/avatars/b.jpg', user: { avatarUrl: 'http://localhost:4000/uploads/avatars/c.jpg' }, images: ['/uploads/community/d.jpg', 'https://images.example.com/external.jpg'], content: 'http://127.0.0.1:4000/uploads/keep-message.jpg', bundled: '/static/icon.png', roles: ['玩家甲'], price: 12, empty: null };
  const result = normalizeMedia(source, 'https://203.0.113.10');
  assert.equal(result.cover, 'https://203.0.113.10/uploads/script-covers/a.jpg');
  assert.equal(result.avatar, 'https://203.0.113.10/uploads/avatars/b.jpg');
  assert.equal(result.user.avatarUrl, 'https://203.0.113.10/uploads/avatars/c.jpg');
  assert.deepEqual(result.images, ['https://203.0.113.10/uploads/community/d.jpg', 'https://images.example.com/external.jpg']);
  assert.equal(result.content, source.content);
  assert.equal(result.bundled, source.bundled);
  assert.equal(result.empty, null);
  assert.equal(source.avatar, '/uploads/avatars/b.jpg');
});

test('store logo and hero image fields resolve on the API server for APK clients', () => {
  const result = normalizeMedia({ logo: '/uploads/avatars/logo.png', heroImage: '/uploads/avatars/hero.jpg' }, 'https://203.0.113.10');
  assert.equal(result.logo, 'https://203.0.113.10/uploads/avatars/logo.png');
  assert.equal(result.heroImage, 'https://203.0.113.10/uploads/avatars/hero.jpg');
});
