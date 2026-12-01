import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inArray, like } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../server.js';
import { db, sql } from '../db/index.js';
import { accounts, loreEntries, loreFolders } from '../db/schema.js';
import { env } from '../env.js';

const PREFIX = `lfc_${Date.now().toString(36)}_`;

function extractCookie(setCookieHeader: string | string[] | undefined): string {
  const raw = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  if (!raw) return '';
  return raw.split(';')[0] ?? '';
}

describe('Lore folder cascade deletion', () => {
  let app: FastifyInstance;
  let dmCookie = '';
  let playerCookie = '';

  beforeAll(async () => {
    app = await buildServer();

    const dmRes = await app.inject({
      method: 'POST',
      url: '/api/auth/dm-login',
      payload: { password: env.DM_PASSWORD }
    });
    dmCookie = extractCookie(dmRes.headers['set-cookie']);

    const playerRes = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: `${PREFIX}player`, password: 'password123', displayName: 'Игрок Тест' }
    });
    playerCookie = extractCookie(playerRes.headers['set-cookie']);
  });

  afterAll(async () => {
    await db.delete(loreEntries).where(like(loreEntries.id, `${PREFIX}%`));
    await db.delete(loreFolders).where(like(loreFolders.id, `${PREFIX}%`));
    await db.delete(accounts).where(like(accounts.username, `${PREFIX}%`));
    await app.close();
    await sql.end();
  });

  it('rejects guest and non-DM player and cascades deletion recursively for DM', async () => {
    const parentId = `${PREFIX}parent`;
    const childId = `${PREFIX}child`;
    const grandChildId = `${PREFIX}grandchild`;
    const siblingFolderId = `${PREFIX}sibling_folder`;

    const entryParentId = `${PREFIX}entry_parent`;
    const entryChildId = `${PREFIX}entry_child`;
    const entryGrandChildId = `${PREFIX}entry_grandchild`;
    const entrySiblingId = `${PREFIX}entry_sibling`;

    for (const folder of [
      { id: parentId, parentId: null, name: 'Корневая тестовая' },
      { id: childId, parentId, name: 'Вложенная 1' },
      { id: grandChildId, parentId: childId, name: 'Вложенная 2' },
      { id: siblingFolderId, parentId: null, name: 'Соседняя папка' }
    ]) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/lore/folders',
        headers: { cookie: dmCookie },
        payload: {
          id: folder.id,
          kind: 'locations',
          parentId: folder.parentId,
          name: folder.name,
          note: '',
          access: { mode: 'all', accounts: [] }
        }
      });
      expect([200, 201]).toContain(res.statusCode);
    }

    for (const entry of [
      { id: entryParentId, folderId: parentId, name: 'Запись в корне' },
      { id: entryChildId, folderId: childId, name: 'Запись в уровне 1' },
      { id: entryGrandChildId, folderId: grandChildId, name: 'Запись в уровне 2' },
      { id: entrySiblingId, folderId: siblingFolderId, name: 'Соседняя запись' }
    ]) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/lore/entries',
        headers: { cookie: dmCookie },
        payload: {
          id: entry.id,
          kind: 'location',
          folderId: entry.folderId,
          name: entry.name,
          description: 'Тест',
          access: { mode: 'all', accounts: [] }
        }
      });
      expect([200, 201]).toContain(res.statusCode);
    }

    const guestDelete = await app.inject({
      method: 'DELETE',
      url: `/api/lore/folders/${parentId}?deleteContents=true`
    });
    expect([401, 403]).toContain(guestDelete.statusCode);

    const playerDelete = await app.inject({
      method: 'DELETE',
      url: `/api/lore/folders/${parentId}?deleteContents=true`,
      headers: { cookie: playerCookie }
    });
    expect(playerDelete.statusCode).toBe(403);

    const dmDelete = await app.inject({
      method: 'DELETE',
      url: `/api/lore/folders/${parentId}?deleteContents=true`,
      headers: { cookie: dmCookie }
    });
    expect(dmDelete.statusCode).toBe(200);
    expect(dmDelete.json()).toMatchObject({
      ok: true,
      id: parentId,
      deletedFoldersCount: 3,
      deletedEntriesCount: 3
    });

    const remainingFolders = await db
      .select({ id: loreFolders.id })
      .from(loreFolders)
      .where(inArray(loreFolders.id, [parentId, childId, grandChildId, siblingFolderId]));
    expect(remainingFolders.map((r) => r.id)).toEqual([siblingFolderId]);

    const remainingEntries = await db
      .select({ id: loreEntries.id })
      .from(loreEntries)
      .where(inArray(loreEntries.id, [entryParentId, entryChildId, entryGrandChildId, entrySiblingId]));
    expect(remainingEntries.map((r) => r.id)).toEqual([entrySiblingId]);
  });

  it('moves direct children up when deleteContents is false', async () => {
    const outerId = `${PREFIX}outer`;
    const middleId = `${PREFIX}middle`;
    const innerId = `${PREFIX}inner`;
    const middleEntryId = `${PREFIX}middle_entry`;

    for (const folder of [
      { id: outerId, parentId: null, name: 'Внешняя' },
      { id: middleId, parentId: outerId, name: 'Удаляемая' },
      { id: innerId, parentId: middleId, name: 'Внутренняя' }
    ]) {
      await app.inject({
        method: 'POST',
        url: '/api/lore/folders',
        headers: { cookie: dmCookie },
        payload: {
          id: folder.id,
          kind: 'lore',
          parentId: folder.parentId,
          name: folder.name,
          note: '',
          access: { mode: 'all', accounts: [] }
        }
      });
    }

    await app.inject({
      method: 'POST',
      url: '/api/lore/entries',
      headers: { cookie: dmCookie },
      payload: {
        id: middleEntryId,
        kind: 'lore',
        folderId: middleId,
        name: 'Статья в удаляемой папке',
        description: 'Тест',
        access: { mode: 'all', accounts: [] }
      }
    });

    const res = await app.inject({
      method: 'DELETE',
      url: `/api/lore/folders/${middleId}?deleteContents=false`,
      headers: { cookie: dmCookie }
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      ok: true,
      id: middleId,
      deletedFoldersCount: 1,
      deletedEntriesCount: 0
    });

    const [innerRow] = await db.select().from(loreFolders).where(inArray(loreFolders.id, [innerId]));
    const [entryRow] = await db.select().from(loreEntries).where(inArray(loreEntries.id, [middleEntryId]));
    expect(innerRow?.parentId).toBe(outerId);
    expect(entryRow?.folderId).toBe(outerId);
  });
});
