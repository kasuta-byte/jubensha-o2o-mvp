import { randomBytes, randomUUID } from 'node:crypto';
import type { StateStore } from './store.js';
import { hashPassword } from './auth.js';
import type { UserProfile } from './types.js';

export type TestCredential = { username: string; password: string; nickname: string; roles: string[] };

type AccountUser = Pick<UserProfile, 'id' | 'username' | 'password' | 'nickname' | 'roles'>;

export async function prepareTestAccounts(users: AccountUser[], playerCount = 4, resetUsername?: string) {
  if (!Number.isInteger(playerCount) || playerCount < 0 || playerCount > 20) throw new Error('测试玩家数量必须为 0–20');
  if (resetUsername && !users.some(user => user.username === resetUsername)) throw new Error('待重置账号不存在');
  const newUsers: UserProfile[] = [];
  for (let i = 1; i <= playerCount; i++) {
    const suffix = String(i).padStart(2, '0');
    const username = `tester${suffix}`;
    if (users.some(user => user.username === username)) continue;
    newUsers.push({ id: `test-${randomUUID()}`, username, password: '', phone: `test-player-${suffix}`, nickname: `内测玩家${suffix}`, level: 1, city: '上海', badges: [], roles: ['player'], activeRole: 'player', merchantVipStoreIds: [] });
  }
  const credentials: TestCredential[] = [];
  const passwordUpdates: { id: string; password: string }[] = [];
  for (const user of [...users, ...newUsers]) {
    if (user.password.startsWith('scrypt-v1$') && user.username !== resetUsername) continue;
    const password = randomBytes(18).toString('base64url');
    const encoded = await hashPassword(password);
    if (newUsers.includes(user as UserProfile)) user.password = encoded;
    else passwordUpdates.push({ id: user.id, password: encoded });
    credentials.push({ username: user.username, password, nickname: user.nickname, roles: [...user.roles] });
  }
  return { newUsers, passwordUpdates, credentials };
}

// This is an operator-only utility. It is never registered as an HTTP route.
export async function provisionTestAccounts(store: StateStore, playerCount = 4, beforeCommit?: (credentials: TestCredential[]) => Promise<void>, resetUsername?: string) {
  if (!store.mutate) throw new Error('账号配置需要事务存储');
  return store.mutate(async state => {
    const { newUsers, passwordUpdates, credentials } = await prepareTestAccounts(state.users, playerCount, resetUsername);
    // Write operator recovery credentials before committing database changes.
    if (credentials.length && beforeCommit) await beforeCommit(credentials);
    for (const update of passwordUpdates) state.users.find(user => user.id === update.id)!.password = update.password;
    state.users.push(...newUsers);
    return credentials;
  });
}
