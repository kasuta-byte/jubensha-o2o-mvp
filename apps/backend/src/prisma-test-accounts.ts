import type { PrismaClient } from '@prisma/client';
import { prepareTestAccounts, type TestCredential } from './test-accounts.js';

// Account maintenance must not round-trip unrelated tables through RuntimeState.
export async function provisionPrismaTestAccounts(prisma: PrismaClient, playerCount = 4, beforeCommit?: (credentials: TestCredential[]) => Promise<void>, resetUsername?: string) {
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261014)`;
    const users = await tx.user.findMany({ select: { id: true, username: true, password: true, nickname: true, roles: true } });
    const { newUsers, passwordUpdates, credentials } = await prepareTestAccounts(users, playerCount, resetUsername);
    if (credentials.length && beforeCommit) await beforeCommit(credentials);
    for (const user of passwordUpdates) {
      await tx.user.update({ where: { id: user.id }, data: { password: user.password } });
    }
    for (const user of newUsers) {
      await tx.user.create({ data: {
        id: user.id, username: user.username, password: user.password, phone: user.phone,
        nickname: user.nickname, level: user.level, city: user.city, badges: user.badges,
        roles: user.roles, activeRole: user.activeRole, merchantVipStoreIds: user.merchantVipStoreIds
      } });
    }
    return credentials;
  }, { timeout: 60000, maxWait: 60000 });
}
