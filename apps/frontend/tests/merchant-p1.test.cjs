const assert = require('node:assert/strict');
const test = require('node:test');
const { pageRuntime } = require('./p0-interactions.test.cjs');

test('membership page keeps lookups and assignments in the current store after switching', async () => {
  const stores = [{ id: 'first', name: '一店' }, { id: 'second', name: '二店' }];
  const actor = 'tester';
  const writes = [];
  const reads = [];
  const { state, storage } = pageRuntime('merchant/memberships.vue', [
    'loadStores', 'setStore', 'loadMemberships', 'storeId', 'selectedLevelId', 'saveAssignment', 'workbench'
  ], {
    getMerchantWorkbench: async () => ({ stores }),
    getStoreMemberships: async (userId, storeId, accountId) => {
      reads.push({ userId, storeId, accountId });
      return {
        levels: [{ id: `${storeId}-vip`, name: 'VIP' }],
        members: [], player: accountId ? { id: accountId, nickname: '测试玩家' } : null
      };
    },
    assignStoreMembership: async payload => writes.push({ ...payload })
  });

  storage.set('merchant-store:another-user', 'second');
  await state.loadStores();
  assert.equal(state.storeId.value, 'first');
  await state.loadMemberships('player');
  assert.equal(state.workbench.value.player.id, 'player');
  await state.setStore('second');
  assert.equal(state.workbench.value.player, null);
  assert.equal(storage.get(`merchant-store:${actor}`), 'second');
  await state.loadMemberships('player');
  state.selectedLevelId.value = 'second-vip';
  await state.saveAssignment();
  assert.deepEqual(writes, [{ operatorUserId: actor, storeId: 'second', targetUserId: 'player', levelId: 'second-vip' }]);
  assert.deepEqual(reads.at(-1), { userId: actor, storeId: 'second', accountId: 'player' });
});
