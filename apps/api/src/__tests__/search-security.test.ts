import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../server.js';
import { db } from '../db/index.js';
import { compendiumEntries, dmNotesStore, loreEntries } from '../db/schema.js';
import { env } from '../env.js';

const PREFIX = `srch_${Date.now().toString(36)}_`;

function extractCookie(setCookieHeader: string | string[] | undefined): string {
  const raw = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  if (!raw) return '';
  return raw.split(';')[0] ?? '';
}

describe('/api/search security and filtering', () => {
  let app: FastifyInstance;
  let dmCookie = '';
  const secretToken = `${PREFIX}секрет`;
  const dmNoteId = `${PREFIX}dmnote`;
  const hiddenLoreId = `${PREFIX}lore_hidden`;
  const publicLoreId = `${PREFIX}lore_public`;
  const publicClassSlug = `${PREFIX}cls_public`;
  const hiddenClassSlug = `${PREFIX}cls_hidden`;

  beforeAll(async () => {
    app = await buildServer();

    const dmRes = await app.inject({
      method: 'POST',
      url: '/api/auth/dm-login',
      payload: { password: env.DM_PASSWORD }
    });
    dmCookie = extractCookie(dmRes.headers['set-cookie']);

    await db.insert(dmNotesStore).values({
      id: dmNoteId,
      category: 'plot',
      status: 'active',
      title: `Тайный план ${secretToken}`,
      body: `Детали заговора ${secretToken}`,
      pinned: true
    });

    await db.insert(loreEntries).values([
      {
        id: hiddenLoreId,
        kind: 'lore',
        name: `Скрытый свиток ${secretToken}`,
        subtitle: 'Секрет',
        description: 'Доступно только Мастеру',
        access: { mode: 'hidden', accounts: [] }
      },
      {
        id: publicLoreId,
        kind: 'lore',
        name: `Открытая хроника ${secretToken}`,
        subtitle: 'Лор',
        description: 'Видно всем игрокам',
        access: { mode: 'all', accounts: [] }
      }
    ]);

    await db.insert(compendiumEntries).values([
      {
        slug: publicClassSlug,
        category: 'class',
        name: `Тест-Плут ${PREFIX}`,
        groupName: 'Официальные классы',
        subtitle: 'Кость хитов 1к8',
        sourceGroup: 'PHB',
        homebrew: false,
        access: { mode: 'all', accounts: [] },
        data: {
          schemaVersion: 1,
          source: 'PHB',
          isLaserllama: false,
          hitDie: '1к8',
          primaryAbility: 'Ловкость',
          saves: ['Ловкость', 'Интеллект'],
          proficiencies: { armor: '', weapons: '', tools: '', skills: '' },
          subclassTitle: 'Архетип',
          subclassLevels: [3],
          progressionTable: { columns: [], rows: [] },
          features: [
            {
              id: 'feat-1-sneak',
              level: 1,
              name: `Удар тенью ${secretToken}`,
              blocks: [{ type: 'paragraph', text: 'Наносит 1к6 дополнительного урона.' }]
            }
          ],
          subclasses: [
            {
              id: 'sub-thief',
              name: `Ловкач ${secretToken}`,
              source: 'PHB',
              sourceKind: 'official',
              descriptionBlocks: [{ type: 'paragraph', text: 'Мастер скрытности.' }],
              features: [
                {
                  id: 'sub-thief-feat-3',
                  level: 3,
                  name: `Быстрые пальцы ${secretToken}`,
                  blocks: [{ type: 'paragraph', text: 'Использование предмета бонусным действием.' }]
                }
              ]
            }
          ]
        }
      },
      {
        slug: hiddenClassSlug,
        category: 'class',
        name: `Тайный Класс ${PREFIX}`,
        groupName: 'Homebrew',
        subtitle: 'Кость хитов 1к10',
        sourceGroup: 'HB',
        homebrew: true,
        access: { mode: 'hidden', accounts: [] },
        data: {
          schemaVersion: 1,
          source: 'HB',
          isLaserllama: false,
          hitDie: '1к10',
          primaryAbility: 'Сила',
          saves: ['Сила'],
          proficiencies: { armor: '', weapons: '', tools: '', skills: '' },
          subclassTitle: 'Путь',
          subclassLevels: [3],
          progressionTable: { columns: [], rows: [] },
          features: [
            {
              id: 'feat-1-secret',
              level: 1,
              name: `Запретный приём ${secretToken}`,
              blocks: [{ type: 'paragraph', text: 'Только для Мастера.' }]
            }
          ],
          subclasses: []
        }
      }
    ]);
  });

  afterAll(async () => {
    await db.delete(dmNotesStore).where(eq(dmNotesStore.id, dmNoteId));
    await db.delete(loreEntries).where(eq(loreEntries.id, hiddenLoreId));
    await db.delete(loreEntries).where(eq(loreEntries.id, publicLoreId));
    await db.delete(compendiumEntries).where(eq(compendiumEntries.slug, publicClassSlug));
    await db.delete(compendiumEntries).where(eq(compendiumEntries.slug, hiddenClassSlug));
    await app.close();
  });

  it('hides dm_notes and hidden lore from guests while showing public items', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/search?q=${encodeURIComponent(secretToken)}`
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { items: Array<{ id: string; kind: string }> };
    const ids = body.items.map((i) => i.id);
    expect(ids).toContain(publicLoreId);
    expect(ids).not.toContain(hiddenLoreId);
    expect(ids).not.toContain(dmNoteId);
  });

  it('returns dm_notes and hidden lore for authenticated DM', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/search?q=${encodeURIComponent(secretToken)}`,
      headers: { cookie: dmCookie }
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { items: Array<{ id: string; kind: string }> };
    const ids = body.items.map((i) => i.id);
    expect(ids).toContain(publicLoreId);
    expect(ids).toContain(hiddenLoreId);
    expect(ids).toContain(dmNoteId);
  });

  it('finds class and subclass features while respecting canViewItem access', async () => {
    const guestRes = await app.inject({
      method: 'GET',
      url: `/api/search?q=${encodeURIComponent(secretToken)}`
    });
    expect(guestRes.statusCode).toBe(200);
    const guestBody = guestRes.json() as {
      items: Array<{ id: string; kind: string; title: string; subtitle: string; meta?: Record<string, unknown> }>;
    };
    const guestClassFeatures = guestBody.items.filter((i) => i.kind === 'class_feature');
    expect(guestClassFeatures.some((i) => i.title.includes('Удар тенью') && i.meta?.classSlug === publicClassSlug)).toBe(true);
    expect(guestClassFeatures.some((i) => i.title.includes('Быстрые пальцы') && i.meta?.subclassId === 'sub-thief')).toBe(true);
    expect(guestClassFeatures.some((i) => i.title.includes('Запретный приём'))).toBe(false);

    const dmRes = await app.inject({
      method: 'GET',
      url: `/api/search?q=${encodeURIComponent(secretToken)}`,
      headers: { cookie: dmCookie }
    });
    expect(dmRes.statusCode).toBe(200);
    const dmBody = dmRes.json() as {
      items: Array<{ id: string; kind: string; title: string; meta?: Record<string, unknown> }>;
    };
    expect(dmBody.items.some((i) => i.kind === 'class_feature' && i.title.includes('Запретный приём') && i.meta?.classSlug === hiddenClassSlug)).toBe(true);
  });
});
