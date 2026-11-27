import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { like } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../server.js';
import { db, sql } from '../db/index.js';
import { accounts, compendiumFeats, compendiumMonsters, compendiumSpells } from '../db/schema.js';
import { env } from '../env.js';

const PREFIX = `cmp_${Date.now().toString(36)}_`;

function extractCookie(setCookieHeader: string | string[] | undefined): string {
  const raw = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  if (!raw) return '';
  return raw.split(';')[0] ?? '';
}

describe('/api/compendium pagination, CRUD & access isolation', () => {
  let app: FastifyInstance;
  let dmCookie = '';
  let playerACookie = '';
  let playerAId = '';
  let playerBCookie = '';

  beforeAll(async () => {
    app = await buildServer();

    const dmRes = await app.inject({
      method: 'POST',
      url: '/api/auth/dm-login',
      payload: { password: env.DM_PASSWORD }
    });
    dmCookie = extractCookie(dmRes.headers['set-cookie']);

    const regA = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: `${PREFIX}vasya`, password: 'password123', displayName: 'Вася' }
    });
    playerACookie = extractCookie(regA.headers['set-cookie']);
    playerAId = regA.json().account.id;

    const regB = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: `${PREFIX}petya`, password: 'password123', displayName: 'Петя' }
    });
    playerBCookie = extractCookie(regB.headers['set-cookie']);
  });

  afterAll(async () => {
    await db.delete(compendiumMonsters).where(like(compendiumMonsters.id, `${PREFIX}%`));
    await db.delete(compendiumSpells).where(like(compendiumSpells.slug, `${PREFIX}%`));
    await db.delete(compendiumFeats).where(like(compendiumFeats.slug, `${PREFIX}%`));
    await db.delete(accounts).where(like(accounts.usernameLower, `${PREFIX.toLowerCase()}%`));
    await app.close();
    await sql.end();
  });

  it('paginates monsters and enforces DM-only CRUD', async () => {
    const paged = await app.inject({
      method: 'GET',
      url: '/api/compendium/monsters?limit=15&offset=0'
    });
    expect(paged.statusCode).toBe(200);
    const body = paged.json();
    expect(body.items.length).toBeLessThanOrEqual(15);
    expect(body.total).toBeGreaterThan(100);
    expect(Array.isArray(body.folders)).toBe(true);

    // Player cannot create custom monster
    const forbidden = await app.inject({
      method: 'POST',
      url: '/api/compendium/monsters',
      headers: { cookie: playerACookie },
      payload: { id: `${PREFIX}mon1`, name: 'Хакерский Гоблин' }
    });
    expect(forbidden.statusCode).toBe(403);

    // DM creates, edits, soft-deletes monster
    const created = await app.inject({
      method: 'POST',
      url: '/api/compendium/monsters',
      headers: { cookie: dmCookie },
      payload: {
        id: `${PREFIX}mon1`,
        name: `${PREFIX}Тестовый Дракон`,
        cr: '12',
        type: 'dragon',
        folder: 'Тест'
      }
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().item.isCustom).toBe(true);

    const search = await app.inject({
      method: 'GET',
      url: `/api/compendium/monsters?q=${encodeURIComponent(`${PREFIX}Тестовый`)}&cr=12`
    });
    expect(search.statusCode).toBe(200);
    expect(search.json().items.some((m: { id: string }) => m.id === `${PREFIX}mon1`)).toBe(true);

    const patched = await app.inject({
      method: 'PATCH',
      url: `/api/compendium/monsters/${PREFIX}mon1`,
      headers: { cookie: dmCookie },
      payload: { cr: '15' }
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().item.cr).toBe('15');

    const del = await app.inject({
      method: 'DELETE',
      url: `/api/compendium/monsters/${PREFIX}mon1`,
      headers: { cookie: dmCookie }
    });
    expect(del.statusCode).toBe(200);

    const afterDel = await app.inject({
      method: 'GET',
      url: `/api/compendium/monsters?q=${encodeURIComponent(`${PREFIX}Тестовый`)}`
    });
    expect(afterDel.json().items).toHaveLength(0);
  });

  it('hides secret and selected-only homebrew spells and feats from guests and other players', async () => {
    const hiddenSlug = `${PREFIX}spell_hidden`;
    const selectedSlug = `${PREFIX}spell_selected`;
    const hiddenFeatSlug = `${PREFIX}feat_hidden`;

    const c1 = await app.inject({
      method: 'POST',
      url: '/api/compendium/spells',
      headers: { cookie: dmCookie },
      payload: {
        slug: hiddenSlug,
        name: `${PREFIX}Скрытый Ритуал`,
        level: 5,
        homebrew: true,
        access: { mode: 'hidden', accounts: [] }
      }
    });
    expect(c1.statusCode).toBe(201);

    const c2 = await app.inject({
      method: 'POST',
      url: '/api/compendium/spells',
      headers: { cookie: dmCookie },
      payload: {
        slug: selectedSlug,
        name: `${PREFIX}Секрет Васи`,
        level: 3,
        homebrew: true,
        access: { mode: 'selected', accounts: [playerAId] }
      }
    });
    expect(c2.statusCode).toBe(201);

    const f1 = await app.inject({
      method: 'POST',
      url: '/api/compendium/feats',
      headers: { cookie: dmCookie },
      payload: {
        slug: hiddenFeatSlug,
        name: `${PREFIX}Тайная Черта`,
        homebrew: true,
        access: { mode: 'selected', accounts: [playerAId] }
      }
    });
    expect(f1.statusCode).toBe(201);

    // Guest sees neither spell
    const guestSpells = await app.inject({
      method: 'GET',
      url: `/api/compendium/spells?q=${encodeURIComponent(PREFIX)}`
    });
    expect(guestSpells.statusCode).toBe(200);
    expect(guestSpells.json().items).toHaveLength(0);
    expect(guestSpells.json().total).toBe(0);

    // Direct lookup by slug returns 404 for guest
    const guestDirect = await app.inject({
      method: 'GET',
      url: `/api/compendium/spells/${selectedSlug}`
    });
    expect(guestDirect.statusCode).toBe(404);

    // Player B sees neither spell nor feat
    const pBSpells = await app.inject({
      method: 'GET',
      url: `/api/compendium/spells?q=${encodeURIComponent(PREFIX)}`,
      headers: { cookie: playerBCookie }
    });
    expect(pBSpells.json().items).toHaveLength(0);

    const pBFeats = await app.inject({
      method: 'GET',
      url: `/api/compendium/feats?q=${encodeURIComponent(PREFIX)}`,
      headers: { cookie: playerBCookie }
    });
    expect(pBFeats.json().items).toHaveLength(0);

    // Player A sees ONLY the selected spell & feat, NOT the hidden spell
    const pASpells = await app.inject({
      method: 'GET',
      url: `/api/compendium/spells?q=${encodeURIComponent(PREFIX)}`,
      headers: { cookie: playerACookie }
    });
    expect(pASpells.json().items.map((s: { slug: string }) => s.slug)).toEqual([selectedSlug]);

    const pAFeats = await app.inject({
      method: 'GET',
      url: `/api/compendium/feats?q=${encodeURIComponent(PREFIX)}`,
      headers: { cookie: playerACookie }
    });
    expect(pAFeats.json().items.map((f: { slug: string }) => f.slug)).toEqual([hiddenFeatSlug]);

    // DM sees all
    const dmSpells = await app.inject({
      method: 'GET',
      url: `/api/compendium/spells?q=${encodeURIComponent(PREFIX)}`,
      headers: { cookie: dmCookie }
    });
    expect(dmSpells.json().items).toHaveLength(2);
  });
});
