import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute } from 'node:path';
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { provisionPrismaTestAccounts } from './prisma-test-accounts.js';
import type { TestCredential } from './test-accounts.js';

const destination = process.env.TEST_ACCOUNT_OUTPUT;
if (!destination || !isAbsolute(destination)) throw new Error('TEST_ACCOUNT_OUTPUT 必须为私有文件的绝对路径');
if (process.env.USE_PRISMA !== 'true') throw new Error('必须显式配置 USE_PRISMA=true，禁止误写临时演示数据库');
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const prisma = new PrismaClient();
try {
  const count = Number(process.env.TEST_PLAYER_COUNT ?? '4');
  const credentials = await provisionPrismaTestAccounts(prisma, count, async records => {
    let existing: TestCredential[] = [];
    try { existing = JSON.parse(await readFile(destination,'utf8')); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    const updated = [...existing.filter(record=>!records.some(next=>next.username===record.username)),...records];
    await mkdir(dirname(destination),{recursive:true,mode:0o700});
    await writeFile(`${destination}.tmp`,JSON.stringify(updated,null,2),{mode:0o600});
    await rename(`${destination}.tmp`,destination);
  },process.env.TEST_RESET_USERNAME);
  console.log(`账号配置完成，新增或重置 ${credentials.length} 个凭据；密码仅写入私有交付文件。`);
} finally { await prisma.$disconnect(); }
