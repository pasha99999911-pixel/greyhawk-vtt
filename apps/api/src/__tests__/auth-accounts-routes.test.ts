import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { like } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../server.js';
import { db, sql } from '../db/index.js';
import { accounts } from '../db/schema.js';
import { env } from '../env.js';

const PREFIX = `vt_${Date.now().toString(36)}_`;

function extractCookie(setCookieHeader: string | string[] | undefined): string {
  const raw = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  if (!raw) return '';
  return raw.split(';')[0] ?? '';
}

describe('/api/auth and /api/accounts routes', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildServer();
  });

  afterAll(async () => {
    await db.delete(accounts).where(like(accounts.usernameLower, `${PREFIX.toLowerCase()}%`));
    await app.close();
    await sql.end();
  });

  it('registers player, sets HttpOnly cookie, hides passwordHash, and supports login/change-password/logout', async () => {
    const username = `${PREFIX}player1`;

    // Guest check
    const guestMe = await app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(guestMe.statusCode).toBe(200);
    expect(guestMe.json()).toEqual({ role: 'guest', isDm: false, account: null });

    // Reserved username rejected
    const reservedRes = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'dm', password: 'password123' }
    });
    expect(reservedRes.statusCode).toBe(400);

    // Register player
    const regRes = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username, password: 'pass1234', displayName: 'Тест Игрок', characterName: 'Торвальд' }
    });
    expect(regRes.statusCode).toBe(201);
    const regBody = regRes.json();
    expect(regBody.ok).toBe(true);
    expect(regBody.account.username).toBe(username);
    expect(regBody.account.passwordHash).toBeUndefined();
    expect(regBody.account.passwordSalt).toBeUndefined();

    const playerCookie = extractCookie(regRes.headers['set-cookie']);
    expect(playerCookie).toContain('gh_sid=');

    // /api/auth/me with cookie
    const meRes = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: playerCookie }
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().role).toBe('player');
    expect(meRes.json().account.username).toBe(username);

    // Player cannot mutate /api/accounts
    const forbiddenAccounts = await app.inject({
      method: 'POST',
      url: '/api/accounts',
      headers: { cookie: playerCookie },
      payload: { action: 'create', username: `${PREFIX}hack`, password: '1234' }
    });
    expect(forbiddenAccounts.statusCode).toBe(403);

    // Change password
    const chgRes = await app.inject({
      method: 'POST',
      url: '/api/auth/change-password',
      headers: { cookie: playerCookie },
      payload: { currentPassword: 'pass1234', newPassword: 'newpass5678' }
    });
    expect(chgRes.statusCode).toBe(200);

    // Logout clears session
    const logoutRes = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie: playerCookie }
    });
    expect(logoutRes.statusCode).toBe(200);

    const afterLogoutMe = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: playerCookie }
    });
    expect(afterLogoutMe.json().role).toBe('guest');

    // Login with new password
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username, password: 'newpass5678' }
    });
    expect(loginRes.statusCode).toBe(200);
    expect(loginRes.json().account.username).toBe(username);
  });

  it('upgrades legacy-sha256 account on login and enforces DM-only /api/accounts mutations', async () => {
    const legacyUsername = `${PREFIX}legacy`;
    const salt = '0123456789abcdef0123456789abcdef';
    const legacyHash = createHash('sha256').update(`${salt}:legacyPass`).digest('hex');

    await db.insert(accounts).values({
      id: `acc_legacy_${Date.now()}`,
      username: legacyUsername,
      usernameLower: legacyUsername.toLowerCase(),
      displayName: 'Legacy User',
      characterName: '',
      avatarColor: '#38bdf8',
      role: 'player',
      active: true,
      passwordAlgo: 'legacy-sha256',
      passwordHash: legacyHash,
      passwordSalt: salt,
      permissions: {
        tabs: { map: true, lore: true, mechanics: true, party: true, calendar: false, dice: false, sheet: true },
        capabilities: { editOwnSheet: true, viewOtherSheets: 'summary', editPartyInventory: false }
      }
    });

    const legacyLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: legacyUsername, password: 'legacyPass' }
    });
    expect(legacyLogin.statusCode).toBe(200);

    // Verify DB upgraded to scrypt
    const [upgradedRow] = await db
      .select()
      .from(accounts)
      .where(like(accounts.usernameLower, legacyUsername.toLowerCase()))
      .limit(1);
    expect(upgradedRow.passwordAlgo).toBe('scrypt');
    expect(upgradedRow.passwordHash).not.toBe(legacyHash);

    // DM login
    const badDm = await app.inject({
      method: 'POST',
      url: '/api/auth/dm-login',
      payload: { password: 'wrong_password' }
    });
    expect(badDm.statusCode).toBe(401);

    const dmLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/dm-login',
      payload: { password: env.DM_PASSWORD }
    });
    expect(dmLogin.statusCode).toBe(200);
    const dmCookie = extractCookie(dmLogin.headers['set-cookie']);

    // DM creates, updates, resets password, deletes account
    const createdUsername = `${PREFIX}managed`;
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/accounts',
      headers: { cookie: dmCookie },
      payload: { action: 'create', username: createdUsername, password: 'initPass', displayName: 'Managed' }
    });
    expect(createRes.statusCode).toBe(201);
    const createdId = createRes.json().account.id;
    expect(createRes.json().account.passwordHash).toBeUndefined();

    const listRes = await app.inject({
      method: 'GET',
      url: '/api/accounts',
      headers: { cookie: dmCookie }
    });
    expect(listRes.statusCode).toBe(200);
    for (const acc of listRes.json().accounts) {
      expect(acc.passwordHash).toBeUndefined();
      expect(acc.passwordSalt).toBeUndefined();
    }

    const updateRes = await app.inject({
      method: 'POST',
      url: '/api/accounts',
      headers: { cookie: dmCookie },
      payload: { action: 'update', id: createdId, active: false, displayName: 'Disabled' }
    });
    expect(updateRes.statusCode).toBe(200);
    expect(updateRes.json().account.active).toBe(false);

    // Disabled user cannot log in
    const disabledLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: createdUsername, password: 'initPass' }
    });
    expect(disabledLogin.statusCode).toBe(403);

    const resetRes = await app.inject({
      method: 'POST',
      url: '/api/accounts',
      headers: { cookie: dmCookie },
      payload: { action: 'reset_password', id: createdId, password: 'resetPass99' }
    });
    expect(resetRes.statusCode).toBe(200);

    const deleteRes = await app.inject({
      method: 'POST',
      url: '/api/accounts',
      headers: { cookie: dmCookie },
      payload: { action: 'delete', id: createdId }
    });
    expect(deleteRes.statusCode).toBe(200);
  });
});
