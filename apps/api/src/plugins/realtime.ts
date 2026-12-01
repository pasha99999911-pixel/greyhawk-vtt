import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { eq } from 'drizzle-orm';
import { rollDiceExpression, type DiceLogEntry } from '@greyhawk/shared';
import { db } from '../db/index.js';
import { accounts, combatEncounters, sessions } from '../db/schema.js';
import { env, isAllowedOrigin } from '../env.js';
import {
  hashSessionToken,
  SESSION_COOKIE_NAME,
  toPublicAccount,
  type AuthContext
} from './auth-guard.js';

export const ROOM_PUBLIC = 'campaign:public';
export const ROOM_DM = 'campaign:dm';
export const MAX_DICE_LOG_ENTRIES = 200;

export interface RealtimeHandle {
  io: SocketIOServer;
  emitPublic: (event: string, payload: unknown) => void;
  emitDm: (event: string, payload: unknown) => void;
  emitAccount: (accountId: string, event: string, payload: unknown) => void;
  recordAndBroadcastDiceRoll: (input: {
    formula: string;
    label?: string;
    secret?: boolean;
    auth: AuthContext;
  }) => Promise<DiceLogEntry>;
}

declare module 'fastify' {
  interface FastifyInstance {
    realtime: RealtimeHandle;
  }
}

function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

export async function resolveAuthFromCookieHeader(cookieHeader: string | undefined): Promise<AuthContext> {
  const guest: AuthContext = { role: 'guest', isDm: false, account: null, sessionId: null };
  const cookies = parseCookieHeader(cookieHeader);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return guest;

  const tokenHash = hashSessionToken(rawToken);
  const [sessionRow] = await db.select().from(sessions).where(eq(sessions.tokenHash, tokenHash)).limit(1);
  if (!sessionRow) return guest;

  if (sessionRow.expiresAt.getTime() <= Date.now()) {
    await db.delete(sessions).where(eq(sessions.id, sessionRow.id));
    return guest;
  }

  if (sessionRow.accountId === null) {
    if (sessionRow.role === 'dm') {
      return { role: 'dm', isDm: true, account: null, sessionId: sessionRow.id };
    }
    return guest;
  }

  const [acc] = await db.select().from(accounts).where(eq(accounts.id, sessionRow.accountId)).limit(1);
  if (!acc || !acc.active) {
    await db.delete(sessions).where(eq(sessions.id, sessionRow.id));
    return guest;
  }

  const isDm = sessionRow.role === 'dm' || acc.role === 'dm';
  return {
    role: isDm ? 'dm' : 'player',
    isDm,
    account: toPublicAccount(acc),
    sessionId: sessionRow.id
  };
}

export function registerRealtime(fastify: FastifyInstance): RealtimeHandle {
  const io = new SocketIOServer(fastify.server, {
    path: '/socket.io',
    cors: {
      origin: (origin, callback) => {
        callback(null, isAllowedOrigin(origin));
      },
      credentials: true
    }
  });

  const emitPublic = (event: string, payload: unknown): void => {
    io.to(ROOM_PUBLIC).emit(event, payload);
  };

  const emitDm = (event: string, payload: unknown): void => {
    io.to(ROOM_DM).emit(event, payload);
  };

  const emitAccount = (accountId: string, event: string, payload: unknown): void => {
    io.to(`account:${accountId}`).emit(event, payload);
  };

  const recordAndBroadcastDiceRoll = async (input: {
    formula: string;
    label?: string;
    secret?: boolean;
    auth: AuthContext;
  }): Promise<DiceLogEntry> => {
    const rolled = rollDiceExpression(input.formula);
    const isSecret = Boolean(input.secret) && input.auth.isDm;
    const rollerName = input.auth.isDm
      ? input.auth.account?.displayName || 'Мастер'
      : input.auth.account?.displayName || 'Гость';

    const entry: DiceLogEntry = {
      id: `roll_${Date.now()}_${randomBytes(3).toString('hex')}`,
      formula: rolled.normalized,
      total: rolled.total,
      rolls: rolled.rolls,
      modifier: rolled.modifier,
      label: input.label ? String(input.label).trim().slice(0, 120) : undefined,
      rollerName,
      rollerId: input.auth.account?.id ?? null,
      role: input.auth.role,
      secret: isSecret,
      createdAt: new Date().toISOString()
    };

    const [existing] = await db
      .select()
      .from(combatEncounters)
      .where(eq(combatEncounters.id, 'active'))
      .limit(1);

    const prevLog = Array.isArray(existing?.diceLog) ? (existing.diceLog as DiceLogEntry[]) : [];
    const nextLog = [entry, ...prevLog].slice(0, MAX_DICE_LOG_ENTRIES);

    if (existing) {
      await db
        .update(combatEncounters)
        .set({ diceLog: nextLog, updatedAt: new Date() })
        .where(eq(combatEncounters.id, 'active'));
    } else {
      await db.insert(combatEncounters).values({
        id: 'active',
        round: 1,
        activeTurnIdx: 0,
        combatants: [],
        diceLog: nextLog
      });
    }

    if (isSecret) {
      emitDm('dice:rolled', entry);
    } else {
      emitPublic('dice:rolled', entry);
    }

    return entry;
  };

  io.use(async (socket: Socket, next) => {
    try {
      const auth = await resolveAuthFromCookieHeader(socket.handshake.headers.cookie);
      socket.data.auth = auth;
      next();
    } catch (err) {
      next(err instanceof Error ? err : new Error('Socket authentication error'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const auth = (socket.data.auth as AuthContext | undefined) ?? {
      role: 'guest',
      isDm: false,
      account: null,
      sessionId: null
    };

    void socket.join(ROOM_PUBLIC);
    if (auth.isDm) {
      void socket.join(ROOM_DM);
    }
    if (auth.account?.id) {
      void socket.join(`account:${auth.account.id}`);
    }

    socket.on(
      'dice:roll',
      async (
        payload: { formula?: unknown; label?: unknown; secret?: unknown } | undefined,
        ack?: (res: { ok: boolean; entry?: DiceLogEntry; error?: string }) => void
      ) => {
        try {
          const formula = typeof payload?.formula === 'string' ? payload.formula.trim() : '';
          if (!formula) {
            ack?.({ ok: false, error: 'Укажите формулу броска' });
            return;
          }
          const label = typeof payload?.label === 'string' ? payload.label : undefined;
          const secret = Boolean(payload?.secret);
          const entry = await recordAndBroadcastDiceRoll({ formula, label, secret, auth });
          ack?.({ ok: true, entry });
        } catch (err) {
          ack?.({ ok: false, error: err instanceof Error ? err.message : 'Ошибка броска кубов' });
        }
      }
    );
  });

  const handle: RealtimeHandle = {
    io,
    emitPublic,
    emitDm,
    emitAccount,
    recordAndBroadcastDiceRoll
  };

  fastify.decorate('realtime', handle);

  fastify.addHook('onClose', async () => {
    await new Promise<void>((resolve) => {
      io.close(() => resolve());
    });
  });

  return handle;
}
