const test = require('node:test');
const assert = require('node:assert/strict');
const { pageRuntime } = require('./p0-interactions.test.cjs');

test('favorites can be filtered by both channel and a trimmed keyword', async () => {
  const posts = [
    { id: 'one', channel: 'local', title: '周末开本', topics: ['ABC'], author: { nickname: '小南' } },
    { id: 'two', channel: 'script', title: 'ABC 复盘', topics: [], author: { nickname: '小林' } }
  ];
  const { state } = pageRuntime('community/favorites.vue', ['load', 'channel', 'keyword', 'visiblePosts'], {
    listCommunityFavorites: async () => posts
  }, {
    '../../lib/session': { sessionSnapshot: () => ({}), isCurrentSession: () => true }
  });
  await state.load();
  state.keyword.value = '  abc ';
  assert.deepEqual(state.visiblePosts.value.map(post => post.id), ['one', 'two']);
  state.channel.value = 'script';
  assert.deepEqual(state.visiblePosts.value.map(post => post.id), ['two']);
  state.keyword.value = '小南';
  assert.deepEqual(state.visiblePosts.value.map(post => post.id), []);
});

test('profile changes stay marked unsaved until the store confirms the save', async () => {
  const { store, state, callbacks } = pageRuntime('profile/edit.vue', ['nickname', 'draftChanged', 'save'], {}, {
    '../../lib/session': { sessionSnapshot: () => ({}), isCurrentSession: () => true }
  });
  store.profile = { id: 'tester', username: 'tester', nickname: '原昵称', city: '上海' };
  let attempts = 0;
  store.saveProfile = async (changes) => {
    if (++attempts === 1) throw Error('offline');
    store.profile = { ...store.profile, ...changes };
  };
  await callbacks.onShow();
  assert.equal(state.draftChanged.value, false);
  state.nickname.value = '新昵称';
  await state.save();
  assert.equal(state.draftChanged.value, true);
  assert.equal(store.profile.nickname, '原昵称');
  await state.save();
  assert.equal(state.draftChanged.value, false);
  assert.equal(store.profile.nickname, '新昵称');
});

test('settings save privacy through the profile store and preserve draft changes on return', async () => {
  let shown = true;
  const { store, state, callbacks } = pageRuntime('profile/settings.vue', ['publicEnabled', 'save', 'setDisplayBackground'], {}, {
    '../../lib/session': { sessionSnapshot: () => ({}), isCurrentSession: () => true },
    '../../lib/profile-display': {
      displaysProfileBackground: () => shown,
      saveProfileBackgroundDisplay: (id, displayed) => { assert.equal(id, 'tester'); shown = displayed; }
    }
  });
  store.profile = { id: 'tester', publicProfileEnabled: true };
  let saved;
  store.saveProfile = async (changes) => { saved = changes; };
  await callbacks.onShow();
  state.publicEnabled.value = false;
  await callbacks.onShow();
  assert.equal(state.publicEnabled.value, false);
  await state.save();
  assert.equal(saved.publicProfileEnabled, false);
  state.setDisplayBackground({ detail: { value: false } });
  assert.equal(shown, false);
});

test('avatar and background previews upload only on save and retry the profile write without uploading again', async () => {
  const writes = [];
  const uploads = [];
  const { store, state, callbacks, uni } = pageRuntime('profile/edit.vue', ['chooseImage', 'save', 'draftChanged'], {
    uploadProfileAvatar: async (id, path) => { uploads.push([id, path]); return { url: '/uploads/avatars/new.png' }; },
    uploadProfileBackground: async (id, path) => { uploads.push([id, path]); return { url: '/uploads/avatars/bg.png' }; }
  }, {
    '../../lib/session': { sessionSnapshot: () => ({}), isCurrentSession: () => true }
  });
  store.profile = { id: 'tester', username: 'tester', nickname: '原昵称', city: '上海' };
  store.saveProfile = async (changes) => {
    writes.push(changes);
    if (writes.length === 1) throw Error('offline');
    store.profile = { ...store.profile, ...changes };
  };
  await callbacks.onShow();
  const nextImages = ['/temp/avatar.png', '/temp/background.png'];
  uni.chooseImage = ({ success, complete }) => {
    success({ tempFilePaths: [nextImages.shift()] });
    complete();
  };
  state.chooseImage('avatar');
  state.chooseImage('background');
  assert.deepEqual(uploads, []);
  assert.equal(state.draftChanged.value, true);
  await state.save();
  assert.equal(state.draftChanged.value, true);
  await state.save();
  assert.deepEqual(uploads, [['tester', '/temp/avatar.png'], ['tester', '/temp/background.png']]);
  assert.equal(store.profile.avatarUrl, '/uploads/avatars/new.png');
  assert.equal(store.profile.backgroundImageUrl, '/uploads/avatars/bg.png');
  assert.equal(state.draftChanged.value, false);
});
