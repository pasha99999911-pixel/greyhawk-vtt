import { unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, like } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../server.js';
import { db, sql } from '../db/index.js';
import {
  accounts,
  dmNotesStore,
  loreEntries,
  loreFolders,
  mapStateStore,
  partyStore,
  worldSettings
} from '../db/schema.js';
import { env } from '../env.js';

const PREFIX = `iso_${Date.now().toString(36)}_`;

function extractCookie(setCookieHeader: string | string[] | undefined): string {
  const raw = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  if (!raw) return '';
  return raw.split(';')[0] ?? '';
}

function buildMultipartPayload(filename: string, contentType: string, content: Buffer) {
  const boundary = `----GreyhawkTestBoundary${Date.now()}`;
  const header = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
      `Content-Type: ${contentType}\r\n\r\n`,
    'utf8'
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  return {
    boundary,
    payload: Buffer.concat([header, content, footer])
  };
}

describe('Task 3: /api/world, /api/map, /api/lore, /api/party, /api/dm-notes, /api/uploads isolation', () => {
  let app: FastifyInstance;
  let dmCookie = '';
  let playerCookie = '';
  let playerId = '';
  let editorPlayerCookie = '';
  let prevWorld: typeof worldSettings.$inferSelect | undefined;
  let prevMap: typeof mapStateStore.$inferSelect | undefined;
  let prevParty: typeof partyStore.$inferSelect | undefined;
  const uploadedFiles: string[] = [];

  beforeAll(async () => {
    app = await buildServer();

    [prevWorld] = await db.select().from(worldSettings).where(eq(worldSettings.id, 'default')).limit(1);
    [prevMap] = await db.select().from(mapStateStore).where(eq(mapStateStore.id, 'greyhawk')).limit(1);
    [prevParty] = await db.select().from(partyStore).where(eq(partyStore.id, 'default')).limit(1);

    const dmRes = await app.inject({
      method: 'POST',
      url: '/api/auth/dm-login',
      payload: { password: env.DM_PASSWORD }
    });
    dmCookie = extractCookie(dmRes.headers['set-cookie']);

    const regP1 = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: `${PREFIX}player`, password: 'password123', displayName: 'Обычный Игрок' }
    });
    playerCookie = extractCookie(regP1.headers['set-cookie']);
    playerId = regP1.json().account.id;

    const regP2 = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: `${PREFIX}quartermaster`, password: 'password123', displayName: 'Интендант' }
    });
    editorPlayerCookie = extractCookie(regP2.headers['set-cookie']);
    const editorId = regP2.json().account.id;

    await app.inject({
      method: 'POST',
      url: '/api/accounts',
      headers: { cookie: dmCookie },
      payload: {
        action: 'update',
        id: editorId,
        permissions: {
          tabs: { map: true, lore: true, mechanics: true, party: true, calendar: false, dice: false, sheet: true },
          capabilities: { editOwnSheet: true, viewOtherSheets: 'summary', editPartyInventory: true }
        }
      }
    });
  });

  afterAll(async () => {
    await db.delete(loreEntries).where(like(loreEntries.id, `${PREFIX}%`));
    await db.delete(loreFolders).where(like(loreFolders.id, `${PREFIX}%`));
    await db.delete(dmNotesStore).where(like(dmNotesStore.id, `${PREFIX}%`));
    await db.delete(accounts).where(like(accounts.usernameLower, `${PREFIX.toLowerCase()}%`));

    if (prevWorld) {
      await db
        .update(worldSettings)
        .set({
          currentMinute: prevWorld.currentMinute,
          calendarNotes: prevWorld.calendarNotes,
          customPhrases: prevWorld.customPhrases
        })
        .where(eq(worldSettings.id, 'default'));
    }
    if (prevMap) {
      await db
        .update(mapStateStore)
        .set({
          milesPerHex30: prevMap.milesPerHex30,
          partyPos: prevMap.partyPos,
          markers: prevMap.markers,
          routes: prevMap.routes,
          regions: prevMap.regions
        })
        .where(eq(mapStateStore.id, 'greyhawk'));
    }
    if (prevParty) {
      await db
        .update(partyStore)
        .set({
          partyName: prevParty.partyName,
          coins: prevParty.coins,
          inventory: prevParty.inventory,
          chronicle: prevParty.chronicle
        })
        .where(eq(partyStore.id, 'default'));
    }

    for (const fname of uploadedFiles) {
      await unlink(resolve(env.UPLOAD_DIR, fname)).catch(() => {});
    }

    await app.close();
    await sql.end();
  });

  it('strips dmNotes and hidden shopItems/folders/entries in /api/lore for players and guests', async () => {
    const hiddenFolderId = `${PREFIX}folder_hidden`;
    const publicLocId = `${PREFIX}loc_shop`;
    const secretLocId = `${PREFIX}loc_secret`;
    const nestedSecretId = `${PREFIX}loc_in_hidden_folder`;

    await app.inject({
      method: 'POST',
      url: '/api/lore/folders',
      headers: { cookie: dmCookie },
      payload: {
        id: hiddenFolderId,
        kind: 'locations',
        name: 'Секретный культ',
        access: { mode: 'hidden', accounts: [] }
      }
    });

    await app.inject({
      method: 'POST',
      url: '/api/lore/entries',
      headers: { cookie: dmCookie },
      payload: {
        id: publicLocId,
        kind: 'location',
        name: 'Лавка Алхимика',
        description: 'Публичное описание лавки',
        dmNotes: 'СЕКРЕТНАЯ_ЗАМЕТКА_МАСТЕРА_ЛОР',
        access: { mode: 'all', accounts: [] },
        meta: {
          isShop: true,
          shopItems: [
            { id: 'item_pub', name: 'Зелье лечения', price: '50 зм', dmOnly: false },
            { id: 'item_dm', name: 'Яд Тариздуна', price: '999 зм', dmOnly: true, dmNotes: 'СЕКРЕТ_МАГАЗИНА' }
          ]
        }
      }
    });

    await app.inject({
      method: 'POST',
      url: '/api/lore/entries',
      headers: { cookie: dmCookie },
      payload: {
        id: secretLocId,
        kind: 'location',
        name: 'Тайная комната',
        dmNotes: 'НЕ_ВИДНО_ИГРОКАМ',
        access: { mode: 'hidden', accounts: [] }
      }
    });

    await app.inject({
      method: 'POST',
      url: '/api/lore/entries',
      headers: { cookie: dmCookie },
      payload: {
        id: nestedSecretId,
        kind: 'location',
        folderId: hiddenFolderId,
        name: 'Подвал в скрытой папке',
        access: { mode: 'all', accounts: [] }
      }
    });

    // Player GET /api/lore
    const playerLore = await app.inject({
      method: 'GET',
      url: '/api/lore',
      headers: { cookie: playerCookie }
    });
    expect(playerLore.statusCode).toBe(200);
    const rawStr = playerLore.body;
    expect(rawStr).not.toContain('СЕКРЕТНАЯ_ЗАМЕТКА_МАСТЕРА_ЛОР');
    expect(rawStr).not.toContain('СЕКРЕТ_МАГАЗИНА');
    expect(rawStr).not.toContain('Яд Тариздуна');
    expect(rawStr).not.toContain('Тайная комната');
    expect(rawStr).not.toContain('Подвал в скрытой папке');

    const shopEntry = playerLore.json().entries.find((e: { id: string }) => e.id === publicLocId);
    expect(shopEntry).toBeDefined();
    expect(shopEntry.dmNotes).toBeUndefined();
    expect(shopEntry.meta.shopItems).toHaveLength(1);
    expect(shopEntry.meta.shopItems[0].id).toBe('item_pub');

    // Direct GET to hidden entry returns 404
    const directHidden = await app.inject({
      method: 'GET',
      url: `/api/lore/entries/${secretLocId}`,
      headers: { cookie: playerCookie }
    });
    expect(directHidden.statusCode).toBe(404);

    // DM sees everything including dmNotes and dmOnly shop items
    const dmLore = await app.inject({
      method: 'GET',
      url: '/api/lore',
      headers: { cookie: dmCookie }
    });
    const dmShop = dmLore.json().entries.find((e: { id: string }) => e.id === publicLocId);
    expect(dmShop.dmNotes).toBe('СЕКРЕТНАЯ_ЗАМЕТКА_МАСТЕРА_ЛОР');
    expect(dmShop.meta.shopItems).toHaveLength(2);
  });

  it('filters secret markers and strips region dmNotes in /api/map', async () => {
    const patchRes = await app.inject({
      method: 'PATCH',
      url: '/api/map',
      headers: { cookie: dmCookie },
      payload: {
        markers: [
          { id: 'm_pub', name: 'Грейхок', access: { mode: 'all', accounts: [] } },
          { id: 'm_sec', name: 'Засада убийц', access: { mode: 'hidden', accounts: [] } },
          { id: 'm_sel', name: 'Тайник игрока', access: { mode: 'selected', accounts: [playerId] } }
        ],
        regions: [
          {
            id: 'r_pub',
            name: 'Вольный город',
            dmNotes: 'СЕКРЕТ_РЕГИОНА_МАСТЕРА',
            access: { mode: 'all', accounts: [] }
          },
          {
            id: 'r_hid',
            name: 'Скрытый регион',
            dmNotes: 'СОВЕРШЕННО_СЕКРЕТНО',
            access: { mode: 'hidden', accounts: [] }
          }
        ]
      }
    });
    expect(patchRes.statusCode).toBe(200);

    // Player cannot PATCH /api/map
    const forbiddenMapPatch = await app.inject({
      method: 'PATCH',
      url: '/api/map',
      headers: { cookie: playerCookie },
      payload: { milesPerHex30: 99 }
    });
    expect(forbiddenMapPatch.statusCode).toBe(403);

    // Guest sees only public marker & public region without dmNotes
    const guestMap = await app.inject({ method: 'GET', url: '/api/map' });
    expect(guestMap.statusCode).toBe(200);
    expect(guestMap.body).not.toContain('СЕКРЕТ_РЕГИОНА_МАСТЕРА');
    expect(guestMap.body).not.toContain('Засада убийц');
    expect(guestMap.body).not.toContain('Тайник игрока');
    expect(guestMap.body).not.toContain('Скрытый регион');
    expect(guestMap.json().map.markers.map((m: { id: string }) => m.id)).toEqual(['m_pub']);
    expect(guestMap.json().map.regions[0].dmNotes).toBeUndefined();

    // Selected player sees public + selected marker, still no dmNotes
    const playerMap = await app.inject({
      method: 'GET',
      url: '/api/map',
      headers: { cookie: playerCookie }
    });
    expect(playerMap.json().map.markers.map((m: { id: string }) => m.id)).toEqual(['m_pub', 'm_sel']);
    expect(playerMap.body).not.toContain('СЕКРЕТ_РЕГИОНА_МАСТЕРА');

    // DM sees everything
    const dmMap = await app.inject({
      method: 'GET',
      url: '/api/map',
      headers: { cookie: dmCookie }
    });
    expect(dmMap.json().map.markers).toHaveLength(3);
    expect(dmMap.json().map.regions).toHaveLength(2);
    expect(dmMap.json().map.regions[0].dmNotes).toBe('СЕКРЕТ_РЕГИОНА_МАСТЕРА');
  });

  it('enforces 403 on /api/dm-notes for non-DMs and guards /api/party inventory permissions', async () => {
    const createNote = await app.inject({
      method: 'POST',
      url: '/api/dm-notes',
      headers: { cookie: dmCookie },
      payload: { id: `${PREFIX}dmn1`, title: 'Сюжетный твист', body: 'Тайный план злодея' }
    });
    expect(createNote.statusCode).toBe(201);

    // Guest & Player get 403 on GET and POST /api/dm-notes
    expect((await app.inject({ method: 'GET', url: '/api/dm-notes' })).statusCode).toBe(403);
    expect(
      (await app.inject({ method: 'GET', url: '/api/dm-notes', headers: { cookie: playerCookie } })).statusCode
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/dm-notes',
          headers: { cookie: playerCookie },
          payload: { title: 'Взлом' }
        })
      ).statusCode
    ).toBe(403);

    // DM reads notes
    const dmNotes = await app.inject({
      method: 'GET',
      url: '/api/dm-notes',
      headers: { cookie: dmCookie }
    });
    expect(dmNotes.statusCode).toBe(200);
    expect(dmNotes.json().notes.some((n: { id: string }) => n.id === `${PREFIX}dmn1`)).toBe(true);

    // Party: DM sets public + hidden inventory & chronicle
    await app.inject({
      method: 'PATCH',
      url: '/api/party',
      headers: { cookie: dmCookie },
      payload: {
        inventory: [
          { id: 'inv_pub', name: 'Верёвка 50 фт', access: { mode: 'all', accounts: [] } },
          { id: 'inv_hid', name: 'Проклятый артефакт', access: { mode: 'hidden', accounts: [] } }
        ],
        chronicle: [
          { id: 'chr_pub', title: 'Прибытие в Грейхок', access: { mode: 'all', accounts: [] } },
          { id: 'chr_hid', title: 'Тайный заговор', access: { mode: 'hidden', accounts: [] } }
        ]
      }
    });

    // Regular player cannot PATCH /api/party
    const forbiddenParty = await app.inject({
      method: 'PATCH',
      url: '/api/party',
      headers: { cookie: playerCookie },
      payload: { inventory: [] }
    });
    expect(forbiddenParty.statusCode).toBe(403);

    // Quartermaster (editPartyInventory=true) can update inventory without wiping hidden items
    const qmPatch = await app.inject({
      method: 'PATCH',
      url: '/api/party',
      headers: { cookie: editorPlayerCookie },
      payload: {
        inventory: [{ id: 'inv_pub', name: 'Верёвка 100 фт' }]
      }
    });
    expect(qmPatch.statusCode).toBe(200);
    expect(qmPatch.json().party.inventory).toHaveLength(1);

    // DM still sees hidden item preserved!
    const dmParty = await app.inject({
      method: 'GET',
      url: '/api/party',
      headers: { cookie: dmCookie }
    });
    expect(dmParty.json().party.inventory).toHaveLength(2);
    expect(dmParty.json().party.inventory.some((i: { id: string }) => i.id === 'inv_hid')).toBe(true);

    // World settings PATCH is DM-only
    const worldForbidden = await app.inject({
      method: 'PATCH',
      url: '/api/world',
      headers: { cookie: playerCookie },
      payload: { currentMinute: 12345 }
    });
    expect(worldForbidden.statusCode).toBe(403);
  });

  it('validates real image MIME signature on /api/uploads and serves uploaded file', async () => {
    // Unauthenticated rejected
    const fakeSvg = buildMultipartPayload('xss.svg', 'image/svg+xml', Buffer.from('<svg onload=alert(1)></svg>'));
    const guestUp = await app.inject({
      method: 'POST',
      url: '/api/uploads',
      headers: { 'content-type': `multipart/form-data; boundary=${fakeSvg.boundary}` },
      payload: fakeSvg.payload
    });
    expect(guestUp.statusCode).toBe(401);

    // Spoofed PNG (wrong magic bytes) rejected with 400
    const spoofedPng = buildMultipartPayload('evil.png', 'image/png', Buffer.from('not really a png file content'));
    const badUp = await app.inject({
      method: 'POST',
      url: '/api/uploads',
      headers: {
        cookie: playerCookie,
        'content-type': `multipart/form-data; boundary=${spoofedPng.boundary}`
      },
      payload: spoofedPng.payload
    });
    expect(badUp.statusCode).toBe(400);

    // Valid PNG magic header accepted
    const validPngBuf = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52
    ]);
    const goodPng = buildMultipartPayload('avatar.png', 'image/png', validPngBuf);
    const okUp = await app.inject({
      method: 'POST',
      url: '/api/uploads',
      headers: {
        cookie: playerCookie,
        'content-type': `multipart/form-data; boundary=${goodPng.boundary}`
      },
      payload: goodPng.payload
    });
    expect(okUp.statusCode).toBe(201);
    const upBody = okUp.json();
    expect(upBody.mimeType).toBe('image/png');
    expect(upBody.url).toMatch(/^\/uploads\/up_.*\.png$/);
    uploadedFiles.push(upBody.filename);

    // Static serving of uploaded file
    const served = await app.inject({ method: 'GET', url: upBody.url });
    expect(served.statusCode).toBe(200);
    expect(served.rawPayload.subarray(0, 8).equals(validPngBuf.subarray(0, 8))).toBe(true);
  });
});
