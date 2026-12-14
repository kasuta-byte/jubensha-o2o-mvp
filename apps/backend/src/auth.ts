import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { StateStore } from './store.js';
import type { UserProfile } from './types.js';

const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const derive = (password: string, salt: string) => new Promise<Buffer>((resolve, reject) => {
  scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) => error ? reject(error) : resolve(key));
});

export async function hashPassword(password: string) {
  if (password.length < 12 || password.length > 128) throw new Error('密码长度必须为 12–128 位');
  const salt = randomBytes(16).toString('hex');
  return `scrypt-v1$${salt}$${(await derive(password, salt)).toString('hex')}`;
}

export async function verifyPassword(password: string, encoded: string) {
  const match = /^scrypt-v1\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(encoded);
  // Equal-cost work for unknown users and legacy credentials; never accept plaintext.
  const key = await derive(password, match?.[1] ?? '0'.repeat(32));
  return !!match && timingSafeEqual(key, Buffer.from(match[2], 'hex'));
}

type Session = { userId: string; credential: string; expiresAt: number };
export type AuthOptions = { demoAuth?: boolean; sessionFile?: string; ttlMs?: number; now?: () => number };

export class AuthSessions {
  private sessions: Record<string, Session> = {};
  private writes: Promise<unknown> = Promise.resolve();
  constructor(private file?: string, private ttlMs = 7 * 24 * 60 * 60 * 1000, private now = Date.now) {}
  async load() {
    if (!this.file) return;
    try {
      const data = JSON.parse(await readFile(this.file, 'utf8'));
      if (data.version !== 1 || !data.sessions || typeof data.sessions !== 'object') throw new Error('Invalid auth session file');
      for (const [key, value] of Object.entries(data.sessions)) {
        const entry = value as Session;
        if (!/^[a-f0-9]{64}$/.test(key) || typeof entry.userId !== 'string' || typeof entry.credential !== 'string' || !Number.isFinite(entry.expiresAt)) throw new Error('Invalid auth session');
      }
      this.sessions = data.sessions;
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  }
  private change(action: () => void) {
    const next = this.writes.then(async () => {
      const before = structuredClone(this.sessions);
      action();
      for (const [key, session] of Object.entries(this.sessions)) if (session.expiresAt <= this.now()) delete this.sessions[key];
      try {
        if (this.file) {
          await mkdir(dirname(this.file), { recursive: true, mode: 0o700 });
          const temp = `${this.file}.tmp`;
          await writeFile(temp, JSON.stringify({ version: 1, sessions: this.sessions }), { mode: 0o600 });
          await rename(temp, this.file);
        }
      } catch (error) { this.sessions = before; throw error; }
    });
    this.writes = next.catch(() => undefined);
    return next;
  }
  async issue(user: UserProfile) {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = this.now() + this.ttlMs;
    await this.change(() => {
      const existing = Object.entries(this.sessions).filter(([, entry]) => entry.userId === user.id).sort((a,b) => a[1].expiresAt - b[1].expiresAt);
      for (const [key] of existing.slice(0, Math.max(0, existing.length - 9))) delete this.sessions[key];
      this.sessions[digest(token)] = { userId: user.id, credential: digest(user.password), expiresAt };
    });
    return { token, expiresAt: new Date(expiresAt).toISOString() };
  }
  async get(token: string) {
    await this.writes;
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return;
    const entry = this.sessions[digest(token)];
    return entry && entry.expiresAt > this.now() ? entry : undefined;
  }
  matches(session: Session, user: UserProfile) { return session.credential === digest(user.password); }
  async revoke(token: string) { await this.change(() => { delete this.sessions[digest(token)]; }); }
}

function bearer(request: FastifyRequest) {
  const header = request.headers.authorization;
  return typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : '';
}

export function redactPasswords(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactPasswords);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'password').map(([key, entry]) => [key, redactPasswords(entry)]));
}

export async function installAuth(app: FastifyInstance, store: StateStore, options: AuthOptions = {}) {
  if (options.demoAuth) {
    if (process.env.NODE_ENV === 'production') throw new Error('Demo authentication is forbidden in production');
    return undefined;
  }
  const sessionFile = options.sessionFile ?? process.env.AUTH_SESSION_FILE;
  if (process.env.NODE_ENV === 'production' && !sessionFile) throw new Error('AUTH_SESSION_FILE is required in production');
  const sessions = new AuthSessions(sessionFile, options.ttlMs, options.now);
  await sessions.load();
  const actorKeys = ['userId', 'operatorUserId', 'authorUserId', 'reporterUserId', 'viewerUserId', 'requesterUserId', 'blockerUserId', 'inviterUserId'];

  app.addHook('preHandler', async (request, reply) => {
    const path = request.routeOptions.url ?? '';
    if (request.method === 'OPTIONS' || !path.startsWith('/api/')) return;
    if (path === '/api/auth/password') return;
    if (request.method === 'GET' && path === '/api/discovery') return;
    if (path === '/api/auth/register' || path === '/api/auth/sms-login') return reply.code(403).send({ message: '内测仅支持分配的账号密码登录' });
    const session = await sessions.get(bearer(request));
    if (!session) return reply.code(401).send({ message: '请重新登录' });
    const state = await store.load();
    const user = state.users.find(entry => entry.id === session.userId);
    if (!user || !sessions.matches(session, user)) return reply.code(401).send({ message: '登录已失效，请重新登录' });
    if (path.startsWith('/api/workbench/merchant') && (!user.roles.includes('merchant') || !user.merchantId)) return reply.code(403).send({ message: '需要商家身份' });
    if (path === '/api/workbench/dm' && (!user.roles.includes('dm') || !user.dmId)) return reply.code(403).send({ message: '需要 DM 身份' });
    const params = request.params as Record<string, string>;
    if (path === '/api/me/:userId' && params.userId !== user.id) return reply.code(403).send({ message: '只能查看自己的资料' });
    for (const source of [request.query, request.body]) {
      if (!source || typeof source !== 'object' || Array.isArray(source)) continue;
      const data = source as Record<string, unknown>;
      if (data.nowIso !== undefined) return reply.code(400).send({ message: '不允许覆盖服务器时间' });
      for (const key of actorKeys) {
        if (data[key] !== undefined && data[key] !== user.id) return reply.code(403).send({ message: '不能冒用其他用户身份' });
        data[key] = user.id;
      }
    }
    if (path === '/api/orders/:orderId/complete') {
      const order = state.orders.find(entry => entry.id === params.orderId);
      if (!order || order.userId !== user.id) return reply.code(403).send({ message: '无权完结此订单' });
      if (order.status !== 'paid' && order.status !== 'completed') return reply.code(409).send({ message: '只能完结已支付的订单' });
    }
  });
  app.addHook('preSerialization', async (_request, _reply, payload) => redactPasswords(payload));
  app.post('/api/auth/logout', async (request) => { await sessions.revoke(bearer(request)); return { ok: true }; });

  const attempts = new Map<string, { count: number; until: number }>();
  let pending = 0;
  return {
    async login(username: string, password: string, ip: string) {
      const now = Date.now();
      for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key);
      const keys = [`user:${username.toLowerCase()}`, `ip:${ip}`];
      if (pending >= 2 || attempts.size >= 10000 || keys.some(key => (attempts.get(key)?.count ?? 0) >= (key.startsWith('ip:') ? 30 : 8))) return { status: 429, data: { message: '登录尝试过于频繁，请稍后再试' } };
      // Count before async work; concurrent failures cannot bypass the limit.
      for (const key of keys) attempts.set(key, { count: (attempts.get(key)?.count ?? 0) + 1, until: attempts.get(key)?.until ?? now + 15 * 60 * 1000 });
      pending++;
      try {
        const user = (await store.load()).users.find(entry => entry.username === username);
        const valid = await verifyPassword(password, user?.password ?? '');
        if (!user || !valid) return { status: 401, data: { message: '用户名或密码错误' } };
        attempts.delete(keys[0]);
        return { status: 200, data: { ...await sessions.issue(user), user: redactPasswords(user) } };
      } finally { pending--; }
    }
  };
}
