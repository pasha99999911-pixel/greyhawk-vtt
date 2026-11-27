import { randomBytes } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.js';
import { accounts, sessions } from '../db/schema.js';
import { hashScryptPassword } from '../lib/passwords.js';
import { normalizePermissions, requireAuthenticated, requireDm, toPublicAccount } from '../plugins/auth-guard.js';
import { RESERVED_USERNAMES } from './auth.js';

const USERNAME_RE = /^[a-zA-Z\u0400-\u04FF0-9_.\- ]+$/u;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const CreateAccountSchema = z.object({
  action: z.literal('create'),
  username: z.string().trim().min(2).max(32),
  password: z.string().min(4).max(128),
  displayName: z.string().trim().max(64).optional(),
  characterName: z.string().trim().max(64).optional(),
  avatarColor: z.string().trim().optional(),
  avatarUrl: z.string().trim().nullable().optional(),
  role: z.enum(['dm', 'player']).optional(),
  active: z.boolean().optional(),
  permissions: z.unknown().optional()
});

const UpdateAccountSchema = z.object({
  action: z.literal('update'),
  id: z.string().min(1),
  username: z.string().trim().min(2).max(32).optional(),
  displayName: z.string().trim().max(64).optional(),
  characterName: z.string().trim().max(64).optional(),
  avatarColor: z.string().trim().optional(),
  avatarUrl: z.string().trim().nullable().optional(),
  role: z.enum(['dm', 'player']).optional(),
  active: z.boolean().optional(),
  permissions: z.unknown().optional()
});

const ResetPasswordSchema = z.object({
  action: z.literal('reset_password'),
  id: z.string().min(1),
  password: z.string().min(4).max(128)
});

const DeleteAccountSchema = z.object({
  action: z.literal('delete'),
  id: z.string().min(1)
});

const AccountActionSchema = z.discriminatedUnion('action', [
  CreateAccountSchema,
  UpdateAccountSchema,
  ResetPasswordSchema,
  DeleteAccountSchema
]);

async function listPublicAccounts() {
  const rows = await db.select().from(accounts).orderBy(asc(accounts.displayName));
  return rows.map(toPublicAccount);
}

export const accountsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/api/accounts', async (request, reply) => {
    if (!requireAuthenticated(request, reply)) return;
    const list = await listPublicAccounts();
    return { accounts: list };
  });

  fastify.post('/api/accounts', async (request, reply) => {
    if (!requireDm(request, reply)) return;

    const parsed = AccountActionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные операции accounts' });
    }

    const body = parsed.data;

    if (body.action === 'create') {
      const usernameLower = body.username.toLowerCase();
      if (!USERNAME_RE.test(body.username)) {
        return reply.code(400).send({ error: 'Логин содержит недопустимые символы' });
      }
      if (RESERVED_USERNAMES.has(usernameLower)) {
        return reply.code(400).send({ error: 'Этот логин зарезервирован системой' });
      }

      const [dup] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.usernameLower, usernameLower)).limit(1);
      if (dup) {
        return reply.code(409).send({ error: 'Аккаунт с таким логином уже существует' });
      }

      const { hash, salt } = await hashScryptPassword(body.password);
      const id = `acc_${Date.now()}_${randomBytes(3).toString('hex')}`;
      const avatarColor = body.avatarColor && HEX_COLOR_RE.test(body.avatarColor) ? body.avatarColor : '#38bdf8';

      const [created] = await db
        .insert(accounts)
        .values({
          id,
          username: body.username,
          usernameLower,
          displayName: body.displayName || body.username,
          characterName: body.characterName || '',
          avatarColor,
          avatarUrl: body.avatarUrl ?? null,
          role: body.role ?? 'player',
          active: body.active ?? true,
          passwordAlgo: 'scrypt',
          passwordHash: hash,
          passwordSalt: salt,
          permissions: normalizePermissions(body.permissions)
        })
        .returning();

      return reply.code(201).send({
        ok: true,
        account: toPublicAccount(created),
        accounts: await listPublicAccounts()
      });
    }

    if (body.action === 'update') {
      const [prev] = await db.select().from(accounts).where(eq(accounts.id, body.id)).limit(1);
      if (!prev) {
        return reply.code(404).send({ error: 'Аккаунт не найден' });
      }

      let nextUsername = prev.username;
      let nextUsernameLower = prev.usernameLower;
      if (body.username !== undefined && body.username !== prev.username) {
        const candidateLower = body.username.toLowerCase();
        if (!USERNAME_RE.test(body.username)) {
          return reply.code(400).send({ error: 'Логин содержит недопустимые символы' });
        }
        if (RESERVED_USERNAMES.has(candidateLower)) {
          return reply.code(400).send({ error: 'Этот логин зарезервирован системой' });
        }
        const [dup] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.usernameLower, candidateLower)).limit(1);
        if (dup && dup.id !== prev.id) {
          return reply.code(409).send({ error: 'Аккаунт с таким логином уже существует' });
        }
        nextUsername = body.username;
        nextUsernameLower = candidateLower;
      }

      const nextActive = body.active ?? prev.active;
      const [updated] = await db
        .update(accounts)
        .set({
          username: nextUsername,
          usernameLower: nextUsernameLower,
          displayName: body.displayName ?? prev.displayName,
          characterName: body.characterName ?? prev.characterName,
          avatarColor: body.avatarColor && HEX_COLOR_RE.test(body.avatarColor) ? body.avatarColor : prev.avatarColor,
          avatarUrl: body.avatarUrl !== undefined ? body.avatarUrl : prev.avatarUrl,
          role: body.role ?? prev.role,
          active: nextActive,
          permissions: body.permissions !== undefined ? normalizePermissions(body.permissions) : prev.permissions,
          updatedAt: new Date()
        })
        .where(eq(accounts.id, prev.id))
        .returning();

      if (!nextActive) {
        await db.delete(sessions).where(eq(sessions.accountId, prev.id));
      }

      return {
        ok: true,
        account: toPublicAccount(updated),
        accounts: await listPublicAccounts()
      };
    }

    if (body.action === 'reset_password') {
      const [prev] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.id, body.id)).limit(1);
      if (!prev) {
        return reply.code(404).send({ error: 'Аккаунт не найден' });
      }

      const { hash, salt } = await hashScryptPassword(body.password);
      const [updated] = await db
        .update(accounts)
        .set({
          passwordAlgo: 'scrypt',
          passwordHash: hash,
          passwordSalt: salt,
          updatedAt: new Date()
        })
        .where(eq(accounts.id, prev.id))
        .returning();

      return {
        ok: true,
        account: toPublicAccount(updated),
        accounts: await listPublicAccounts()
      };
    }

    if (body.action === 'delete') {
      const deleted = await db.delete(accounts).where(eq(accounts.id, body.id)).returning({ id: accounts.id });
      if (deleted.length === 0) {
        return reply.code(404).send({ error: 'Аккаунт не найден' });
      }
      return {
        ok: true,
        accounts: await listPublicAccounts()
      };
    }

    return reply.code(400).send({ error: 'Неизвестное действие accounts' });
  });
};
