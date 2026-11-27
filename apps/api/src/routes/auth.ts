import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { DEFAULT_PERMISSIONS } from '@greyhawk/shared';
import { db } from '../db/index.js';
import { accounts } from '../db/schema.js';
import { env } from '../env.js';
import { hashScryptPassword, verifyAndMaybeUpgradePassword } from '../lib/passwords.js';
import { clearSessionCookie, createSessionCookie, toPublicAccount } from '../plugins/auth-guard.js';

export const RESERVED_USERNAMES = new Set(['dm', 'master', 'admin', 'guest', 'гость', 'мастер', 'system']);
const USERNAME_RE = /^[a-zA-Z\u0400-\u04FF0-9_.\- ]+$/u;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const RegisterSchema = z.object({
  username: z.string().trim().min(2, 'Логин должен быть от 2 до 32 символов').max(32, 'Логин должен быть от 2 до 32 символов'),
  password: z.string().min(4, 'Пароль должен быть не короче 4 символов').max(128),
  displayName: z.string().trim().max(64).optional(),
  characterName: z.string().trim().max(64).optional(),
  avatarColor: z.string().trim().optional()
});

const LoginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1)
});

const DmLoginSchema = z.object({
  password: z.string().min(1)
});

const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(4, 'Новый пароль должен быть не короче 4 символов').max(128)
});

function timingSafeCompareSecrets(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

export const authRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/api/auth/me', async (request) => {
    return {
      role: request.auth.role,
      isDm: request.auth.isDm,
      account: request.auth.account
    };
  });

  fastify.post('/api/auth/register', async (request, reply) => {
    const parsed = RegisterSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные регистрации' });
    }

    const { username, password } = parsed.data;
    const usernameLower = username.toLowerCase();

    if (!USERNAME_RE.test(username)) {
      return reply.code(400).send({ error: 'Логин содержит недопустимые символы' });
    }
    if (RESERVED_USERNAMES.has(usernameLower)) {
      return reply.code(400).send({ error: 'Этот логин зарезервирован системой' });
    }

    const [existing] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.usernameLower, usernameLower)).limit(1);
    if (existing) {
      return reply.code(409).send({ error: 'Аккаунт с таким логином уже существует' });
    }

    const { hash, salt } = await hashScryptPassword(password);
    const id = `acc_${Date.now()}_${randomBytes(3).toString('hex')}`;
    const displayName = parsed.data.displayName || username;
    const characterName = parsed.data.characterName || '';
    const avatarColor = parsed.data.avatarColor && HEX_COLOR_RE.test(parsed.data.avatarColor) ? parsed.data.avatarColor : '#38bdf8';

    const [created] = await db
      .insert(accounts)
      .values({
        id,
        username,
        usernameLower,
        displayName,
        characterName,
        avatarColor,
        avatarUrl: null,
        role: 'player',
        active: true,
        passwordAlgo: 'scrypt',
        passwordHash: hash,
        passwordSalt: salt,
        permissions: DEFAULT_PERMISSIONS
      })
      .returning();

    await createSessionCookie(reply, { accountId: created.id, role: 'player' });

    return reply.code(201).send({
      ok: true,
      role: 'player',
      isDm: false,
      account: toPublicAccount(created)
    });
  });

  fastify.post('/api/auth/login', async (request, reply) => {
    const parsed = LoginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Укажите логин и пароль' });
    }

    const usernameLower = parsed.data.username.toLowerCase();
    const [acc] = await db.select().from(accounts).where(eq(accounts.usernameLower, usernameLower)).limit(1);

    if (!acc) {
      return reply.code(401).send({ error: 'Неверный логин или пароль' });
    }
    if (!acc.active) {
      return reply.code(403).send({ error: 'Аккаунт отключён Мастером' });
    }

    const check = await verifyAndMaybeUpgradePassword(parsed.data.password, {
      passwordAlgo: acc.passwordAlgo,
      passwordHash: acc.passwordHash,
      passwordSalt: acc.passwordSalt
    });

    if (!check.valid) {
      return reply.code(401).send({ error: 'Неверный логин или пароль' });
    }

    if (check.upgraded) {
      await db
        .update(accounts)
        .set({
          passwordAlgo: check.upgraded.algo,
          passwordHash: check.upgraded.hash,
          passwordSalt: check.upgraded.salt,
          updatedAt: new Date()
        })
        .where(eq(accounts.id, acc.id));
    }

    await createSessionCookie(reply, { accountId: acc.id, role: acc.role });

    return {
      ok: true,
      role: acc.role,
      isDm: acc.role === 'dm',
      account: toPublicAccount(acc)
    };
  });

  fastify.post('/api/auth/dm-login', async (request, reply) => {
    const parsed = DmLoginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Введите пароль Мастера' });
    }

    if (!timingSafeCompareSecrets(parsed.data.password, env.DM_PASSWORD)) {
      return reply.code(401).send({ error: 'Неверный пароль Мастера' });
    }

    await createSessionCookie(reply, { accountId: null, role: 'dm' });

    return {
      ok: true,
      role: 'dm',
      isDm: true,
      account: null
    };
  });

  fastify.post('/api/auth/change-password', async (request, reply) => {
    if (!request.auth.account) {
      return reply.code(401).send({ error: 'Требуется вход в аккаунт игрока' });
    }

    const parsed = ChangePasswordSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректный пароль' });
    }

    const [acc] = await db.select().from(accounts).where(eq(accounts.id, request.auth.account.id)).limit(1);
    if (!acc || !acc.active) {
      return reply.code(401).send({ error: 'Аккаунт не найден или отключён' });
    }

    const check = await verifyAndMaybeUpgradePassword(parsed.data.currentPassword, {
      passwordAlgo: acc.passwordAlgo,
      passwordHash: acc.passwordHash,
      passwordSalt: acc.passwordSalt
    });

    if (!check.valid) {
      return reply.code(401).send({ error: 'Неверный текущий пароль' });
    }

    const next = await hashScryptPassword(parsed.data.newPassword);
    await db
      .update(accounts)
      .set({
        passwordAlgo: 'scrypt',
        passwordHash: next.hash,
        passwordSalt: next.salt,
        updatedAt: new Date()
      })
      .where(eq(accounts.id, acc.id));

    return { ok: true };
  });

  fastify.post('/api/auth/logout', async (request, reply) => {
    await clearSessionCookie(request, reply);
    return { ok: true };
  });
};
