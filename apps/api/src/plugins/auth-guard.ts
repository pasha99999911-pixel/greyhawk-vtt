import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { eq } from 'drizzle-orm';
import { DEFAULT_PERMISSIONS, type AccountPermissions, type PublicAccount } from '@greyhawk/shared';
import { db } from '../db/index.js';
import { accounts, sessions } from '../db/schema.js';

export const SESSION_COOKIE_NAME = 'gh_sid';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface AuthContext {
  role: 'dm' | 'player' | 'guest';
  isDm: boolean;
  account: PublicAccount | null;
  sessionId: string | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthContext;
  }
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function normalizePermissions(raw: unknown): AccountPermissions {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const t = src.tabs && typeof src.tabs === 'object' ? (src.tabs as Record<string, unknown>) : {};
  const c = src.capabilities && typeof src.capabilities === 'object' ? (src.capabilities as Record<string, unknown>) : {};
  const viewMode =
    c.viewOtherSheets === 'none' || c.viewOtherSheets === 'summary' || c.viewOtherSheets === 'full'
      ? c.viewOtherSheets
      : DEFAULT_PERMISSIONS.capabilities.viewOtherSheets;

  return {
    tabs: {
      map: t.map !== false,
      lore: t.lore !== false,
      mechanics: t.mechanics !== false,
      party: t.party !== false,
      calendar: Boolean(t.calendar),
      dice: Boolean(t.dice),
      sheet: t.sheet !== false
    },
    capabilities: {
      editOwnSheet: c.editOwnSheet !== false,
      viewOtherSheets: viewMode,
      editPartyInventory: Boolean(c.editPartyInventory)
    }
  };
}

export function toPublicAccount(row: typeof accounts.$inferSelect): PublicAccount {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    characterName: row.characterName,
    avatarColor: row.avatarColor,
    avatarUrl: row.avatarUrl ?? null,
    role: row.role,
    active: row.active,
    permissions: normalizePermissions(row.permissions)
  };
}

export async function createSessionCookie(
  reply: FastifyReply,
  opts: { accountId: string | null; role: 'dm' | 'player' }
): Promise<string> {
  const rawToken = randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    tokenHash,
    accountId: opts.accountId,
    role: opts.role,
    expiresAt
  });

  const protoHeader = reply.request.headers['x-forwarded-proto'];
  const isHttps =
    reply.request.protocol === 'https' ||
    (typeof protoHeader === 'string' && protoHeader.split(',')[0].trim() === 'https');

  reply.setCookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
    secure: isHttps
  });

  return rawToken;
}

export async function clearSessionCookie(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const rawToken = request.cookies?.[SESSION_COOKIE_NAME];
  if (rawToken) {
    await db.delete(sessions).where(eq(sessions.tokenHash, hashSessionToken(rawToken)));
  }
  reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
}

export function requireDm(request: FastifyRequest, reply: FastifyReply): boolean {
  if (!request.auth.isDm) {
    reply.code(403).send({ error: 'Доступ разрешён только Мастеру' });
    return false;
  }
  return true;
}

export function requireAuthenticated(request: FastifyRequest, reply: FastifyReply): boolean {
  if (!request.auth.isDm && !request.auth.account) {
    reply.code(401).send({ error: 'Требуется авторизация' });
    return false;
  }
  return true;
}

export function registerAuthGuard(fastify: FastifyInstance): void {
  fastify.decorateRequest('auth', null as unknown as AuthContext);

  fastify.addHook('onRequest', async (request) => {
    request.auth = { role: 'guest', isDm: false, account: null, sessionId: null };

    const rawToken = request.cookies?.[SESSION_COOKIE_NAME];
    if (!rawToken || typeof rawToken !== 'string') return;

    const tokenHash = hashSessionToken(rawToken);
    const [sessionRow] = await db.select().from(sessions).where(eq(sessions.tokenHash, tokenHash)).limit(1);
    if (!sessionRow) return;

    if (sessionRow.expiresAt.getTime() <= Date.now()) {
      await db.delete(sessions).where(eq(sessions.id, sessionRow.id));
      return;
    }

    if (sessionRow.accountId === null) {
      if (sessionRow.role === 'dm') {
        request.auth = { role: 'dm', isDm: true, account: null, sessionId: sessionRow.id };
      }
      return;
    }

    const [acc] = await db.select().from(accounts).where(eq(accounts.id, sessionRow.accountId)).limit(1);
    if (!acc || !acc.active) {
      await db.delete(sessions).where(eq(sessions.id, sessionRow.id));
      return;
    }

    const isDm = sessionRow.role === 'dm' || acc.role === 'dm';
    request.auth = {
      role: isDm ? 'dm' : 'player',
      isDm,
      account: toPublicAccount(acc),
      sessionId: sessionRow.id
    };
  });
}
