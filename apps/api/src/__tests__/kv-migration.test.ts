import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, inArray, like } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../server.js';
import { db, sql } from '../db/index.js';
import {
  accounts,
  characterSheets,
  compendiumFeats,
  compendiumSpells,
  dmNotesStore,
  loreEntries,
  loreFolders,
  mapStateStore,
  partyStore,
  worldSettings
} from '../db/schema.js';
import { env } from '../env.js';
import { migrateKvDump } from '../scripts/migrate-kv-dump.js';

const PREFIX = `kvmig_${Date.now().toString(36)}_`;

function legacySha256(password: string, salt: string): string {
  return createHash('sha256').update(`${salt}:${password}`).digest('hex');
}

function extractCookie(setCookieHeader: string | string[] | undefined): string {
  const raw = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  if (!raw) return '';
  return raw.split(';')[0] ?? '';
}

describe('Phase 5 Task 1: migrate-kv-dump.ts idempotent Cloudflare KV migration', () => {
  let app: FastifyInstance;
  let tempDir = '';
  let dmCookie = '';

  let prevWorld: typeof worldSettings.$inferSelect | undefined;
  let prevMap: typeof mapStateStore.$inferSelect | undefined;
  let prevParty: typeof partyStore.$inferSelect | undefined;

  let baseSpellOverrideRow: typeof compendiumSpells.$inferSelect | undefined;
  let baseSpellDeleteRow: typeof compendiumSpells.$inferSelect | undefined;
  let baseFeatOverrideRow: typeof compendiumFeats.$inferSelect | undefined;
  let baseFeatDeleteRow: typeof compendiumFeats.$inferSelect | undefined;

  const acc1Id = `${PREFIX}acc_1`;
  const acc2Id = `${PREFIX}acc_2`;
  const acc1Username = `${PREFIX}paladin`;
  const acc2Username = `${PREFIX}wizard`;
  const acc1Pass = 'GreyhawkLegacy2026!';
  const acc2Pass = 'ArcaneTower99!';
  const customSpellSlug = `${PREFIX}spell_secret`;
  const customFeatSlug = `${PREFIX}feat_custom`;

  beforeAll(async () => {
    app = await buildServer();

    [prevWorld] = await db.select().from(worldSettings).where(eq(worldSettings.id, 'default')).limit(1);
    [prevMap] = await db.select().from(mapStateStore).where(eq(mapStateStore.id, 'greyhawk')).limit(1);
    [prevParty] = await db.select().from(partyStore).where(eq(partyStore.id, 'default')).limit(1);

    const existingSpells = await db.select().from(compendiumSpells).limit(2);
    baseSpellOverrideRow = existingSpells[0];
    baseSpellDeleteRow = existingSpells[1];

    const existingFeats = await db.select().from(compendiumFeats).limit(2);
    baseFeatOverrideRow = existingFeats[0];
    baseFeatDeleteRow = existingFeats[1];

    const dmRes = await app.inject({
      method: 'POST',
      url: '/api/auth/dm-login',
      payload: { password: env.DM_PASSWORD }
    });
    dmCookie = extractCookie(dmRes.headers['set-cookie']);

    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'greyhawk-kv-dump-'));
    fs.mkdirSync(path.join(tempDir, 'sheets'), { recursive: true });

    const salt1 = '0123456789abcdef0123456789abcdef';
    const salt2 = 'fedcba9876543210fedcba9876543210';

    // 1. auth_accounts.json (exact v2 KV structure)
    fs.writeFileSync(
      path.join(tempDir, 'auth_accounts.json'),
      JSON.stringify([
        {
          id: acc1Id,
          username: acc1Username,
          displayName: 'Сэр Роланд',
          characterName: 'Роланд из Фьюрионди',
          avatarColor: '#f59e0b',
          role: 'player',
          active: true,
          salt: salt1,
          passwordHash: legacySha256(acc1Pass, salt1),
          permissions: {
            tabs: { map: true, lore: true, mechanics: true, party: true, calendar: true, dice: true, sheet: true },
            capabilities: { editOwnSheet: true, viewOtherSheets: 'full', editPartyInventory: true }
          },
          createdAt: '2026-01-10T12:00:00.000Z',
          updatedAt: '2026-01-12T12:00:00.000Z'
        },
        {
          id: acc2Id,
          username: acc2Username,
          displayName: 'Маг Тенсер',
          characterName: 'Тенсер',
          avatarColor: '#8b5cf6',
          role: 'player',
          active: true,
          salt: salt2,
          passwordHash: legacySha256(acc2Pass, salt2),
          permissions: {
            tabs: { map: true, lore: true, mechanics: true, party: true, calendar: false, dice: false, sheet: true },
            capabilities: { editOwnSheet: true, viewOtherSheets: 'summary', editPartyInventory: false }
          },
          createdAt: '2026-01-11T12:00:00.000Z',
          updatedAt: '2026-01-12T12:00:00.000Z'
        }
      ]),
      'utf8'
    );

    // 2. sheets/<accountId>.json (exact v2 KV sheet:<accountId> structure with stringified LSS data)
    const sheetStoreAcc1 = {
      version: 1,
      accountId: acc1Id,
      activeCharacterId: `${PREFIX}char_main`,
      updatedAt: '2026-02-01T10:00:00.000Z',
      characters: [
        {
          id: `${PREFIX}char_main`,
          updatedAt: '2026-02-01T10:00:00.000Z',
          dmNotes: 'СЕКРЕТ_ЛИСТА_ПАЛАДИНА_KV',
          lss: {
            jsonType: 'character',
            version: '2',
            edition: '2024',
            sheetEdition: '2024',
            spells: {
              mode: 'cards',
              prepared: ['shield_of_faith'],
              book: [],
              granted: [],
              slotless: [],
              custom: []
            },
            data: JSON.stringify({
              name: { value: 'Роланд из Фьюрионди' },
              info: {
                charClass: { value: 'Паладин' },
                level: { value: 6 },
                race: { value: 'Человек' }
              },
              stats: {
                str: { name: 'str', score: 18 },
                dex: { name: 'dex', score: 10 },
                con: { name: 'con', score: 16 },
                int: { name: 'int', score: 10 },
                wis: { name: 'wis', score: 12 },
                cha: { name: 'cha', score: 16 }
              },
              vitality: {
                'hp-current': { value: 52 },
                'hp-max': { value: 58 },
                ac: { value: '18' },
                speed: { value: '30' }
              }
            })
          }
        },
        {
          id: `${PREFIX}char_alt`,
          updatedAt: '2026-01-20T10:00:00.000Z',
          dmNotes: 'ЗАПАСНОЙ_ПЕРСОНАЖ',
          lss: {
            jsonType: 'character',
            version: '2',
            edition: '2014',
            data: {
              name: { value: 'Оруженосец Ганс' },
              info: { charClass: { value: 'Воин' }, level: { value: 2 } },
              vitality: { 'hp-current': { value: 20 }, 'hp-max': { value: 20 } }
            }
          }
        }
      ]
    };
    fs.writeFileSync(path.join(tempDir, 'sheets', `${acc1Id}.json`), JSON.stringify(sheetStoreAcc1), 'utf8');

    // 3. world_state.json (wrapped v2 /api/state format)
    const spellOverrides: Record<string, unknown> = {
      [customSpellSlug]: {
        name: 'Тайный Луч Грейхока',
        name_en: 'Secret Greyhawk Ray',
        level: 4,
        school: 'Воплощение',
        homebrew: true,
        access: { mode: 'hidden', accounts: [] },
        desc: 'Секретное заклинание из KV-дампа.'
      }
    };
    if (baseSpellOverrideRow) {
      spellOverrides[baseSpellOverrideRow.slug] = {
        ...((baseSpellOverrideRow.data && typeof baseSpellOverrideRow.data === 'object'
          ? baseSpellOverrideRow.data
          : {}) as Record<string, unknown>),
        name: `${baseSpellOverrideRow.name} [KV]`,
        homebrew: true
      };
    }

    const featOverrides: Record<string, unknown> = {
      [customFeatSlug]: {
        name: 'Знак Серого Ястреба',
        name_en: 'Mark of Greyhawk',
        requirements: 'Житель Вольного города',
        has_req: true,
        homebrew: true,
        desc: 'Даёт +1 к проверкам Истории.'
      }
    };
    if (baseFeatOverrideRow) {
      featOverrides[baseFeatOverrideRow.slug] = {
        ...((baseFeatOverrideRow.data && typeof baseFeatOverrideRow.data === 'object'
          ? baseFeatOverrideRow.data
          : {}) as Record<string, unknown>),
        name: `${baseFeatOverrideRow.name} [KV]`
      };
    }

    const worldStatePayload = {
      version: 1,
      updatedAt: '2026-02-05T15:30:00.000Z',
      customPhrases: ['Ветер с озера Нир-Див', 'Тень Иуза сгущается'],
      worldState: {
        version: 1,
        updatedAt: '2026-02-05T15:30:00.000Z',
        worldSeed: 592,
        currentMinute: 310000000,
        extraSeconds: 24,
        syncRoundTime: true,
        activeRegionId: 'greyhawk_city',
        regions: {
          greyhawk_city: { id: 'greyhawk_city', name: 'Вольный город Грейхок', summerMeanTemp: 25 }
        },
        notes: {
          '592-1': [{ id: 'cal1', text: 'Праздник Иглы', access: { mode: 'all', accounts: [] } }]
        },
        weatherOverrides: { '592-1': { temp: 18, precip: 'clear' } },
        mapState: {
          milesPerHex30: 24,
          party: { x: 21500, y: 16800, visible: true, label: 'Отряд KV', iconId: 'chess-knight', color: '#f59e0b' },
          markers: [
            { id: `${PREFIX}m_pub`, name: 'Таверна Зелёный Дракон', x: 21000, y: 16000, visibleToPlayers: true },
            { id: `${PREFIX}m_sec`, name: 'Логово Культа', x: 22000, y: 17000, secret: true, dmNotes: 'СЕКРЕТ_МАРКЕРА_KV' }
          ],
          routes: [
            { id: `${PREFIX}rt_1`, name: 'Дорога к Замку', color: '#22c55e', visible: true, points: [] }
          ],
          regions: [
            {
              id: `${PREFIX}reg_pub`,
              name: 'Владения Грейхока',
              color: '#38bdf8',
              points: [],
              dmNotes: 'СЕКРЕТ_РЕГИОНА_KV',
              visibleToPlayers: true
            },
            {
              id: `${PREFIX}reg_hid`,
              name: 'Земли Иуза (Скрыто)',
              color: '#ef4444',
              points: [],
              secret: true,
              dmNotes: 'СЕКРЕТ_ИУЗА_KV'
            }
          ]
        },
        partyState: {
          partyName: 'Клинки Грейхока',
          coins: { pp: 4, gp: 350, ep: 0, sp: 45, cp: 12 },
          inventory: [
            { id: `${PREFIX}inv_1`, name: 'Карта подземелий', qty: 1, visibleToPlayers: true },
            { id: `${PREFIX}inv_sec`, name: 'Скрытая печать', qty: 1, secret: true }
          ],
          chronicle: [
            { id: `${PREFIX}chr_1`, title: 'Спасение каравана', text: 'Караван спасён.', visibleToPlayers: true }
          ]
        },
        dmNotesState: {
          items: [
            {
              id: `${PREFIX}dmn_1`,
              category: 'plot',
              status: 'in_progress',
              title: 'Заговор в гильдии воров',
              playerName: 'Сэр Роланд',
              body: 'Шпион следит за отрядом.',
              dmResult: 'Проверка Восприятия Сл 15',
              pinned: true
            }
          ]
        },
        loreState: {
          folders: {
            locations: [
              { id: `${PREFIX}f_loc`, parentId: null, name: 'Кварталы Грейхока', note: 'Основные районы', visibleToPlayers: true },
              { id: `${PREFIX}f_hid`, parentId: null, name: 'Секретные катакомбы', visibleToPlayers: false }
            ],
            characters: [],
            lore: []
          },
          locations: [
            {
              id: `${PREFIX}loc_shop`,
              folderId: `${PREFIX}f_loc`,
              name: 'Лавка Реликвий',
              subtitle: 'Старый квартал',
              visibleToPlayers: true,
              pinned: true,
              description: 'Лучшие свитки в городе.',
              dmNotes: 'СЕКРЕТ_ЛАВКИ_KV',
              isShop: true,
              shopTitle: 'Прилавок',
              shopItems: [
                { id: 'si_1', name: 'Зелье лечения', price: '50 зм', dmOnly: false },
                { id: 'si_2', name: 'Запрещённый гримуар', price: '5000 зм', dmOnly: true }
              ]
            }
          ],
          characters: [
            {
              id: `${PREFIX}npc_1`,
              name: 'Магистр Эльран',
              subtitle: 'Архивариус',
              visibleToPlayers: true,
              description: 'Хранитель библиотеки.',
              dmNotes: 'АГЕНТ_КУЛЬТА',
              faction: 'Гильдия Магов'
            }
          ],
          loreArticles: [
            {
              id: `${PREFIX}art_1`,
              name: 'История Войн Грейхока',
              visibleToPlayers: true,
              description: 'Хронология конфликта.',
              era: '582-584 ОЛ'
            }
          ]
        },
        mechanicsState: {
          spellOverrides,
          deletedSpells: baseSpellDeleteRow ? [baseSpellDeleteRow.slug] : [],
          featOverrides,
          deletedFeats: baseFeatDeleteRow ? [baseFeatDeleteRow.slug] : []
        }
      }
    };

    fs.writeFileSync(path.join(tempDir, 'world_state.json'), JSON.stringify(worldStatePayload), 'utf8');
  });

  afterAll(async () => {
    await db.delete(characterSheets).where(like(characterSheets.id, `${PREFIX}%`));
    await db.delete(accounts).where(inArray(accounts.id, [acc1Id, acc2Id]));
    await db.delete(dmNotesStore).where(like(dmNotesStore.id, `${PREFIX}%`));
    await db.delete(loreEntries).where(like(loreEntries.id, `${PREFIX}%`));
    await db.delete(loreFolders).where(like(loreFolders.id, `${PREFIX}%`));
    await db.delete(compendiumSpells).where(eq(compendiumSpells.slug, customSpellSlug));
    await db.delete(compendiumFeats).where(eq(compendiumFeats.slug, customFeatSlug));

    if (baseSpellOverrideRow) {
      await db
        .update(compendiumSpells)
        .set({
          name: baseSpellOverrideRow.name,
          homebrew: baseSpellOverrideRow.homebrew,
          isOverridden: baseSpellOverrideRow.isOverridden,
          isDeleted: baseSpellOverrideRow.isDeleted,
          access: baseSpellOverrideRow.access,
          data: baseSpellOverrideRow.data,
          updatedAt: baseSpellOverrideRow.updatedAt
        })
        .where(eq(compendiumSpells.slug, baseSpellOverrideRow.slug));
    }
    if (baseSpellDeleteRow) {
      await db
        .update(compendiumSpells)
        .set({ isDeleted: baseSpellDeleteRow.isDeleted, updatedAt: baseSpellDeleteRow.updatedAt })
        .where(eq(compendiumSpells.slug, baseSpellDeleteRow.slug));
    }
    if (baseFeatOverrideRow) {
      await db
        .update(compendiumFeats)
        .set({
          name: baseFeatOverrideRow.name,
          isOverridden: baseFeatOverrideRow.isOverridden,
          isDeleted: baseFeatOverrideRow.isDeleted,
          access: baseFeatOverrideRow.access,
          data: baseFeatOverrideRow.data,
          updatedAt: baseFeatOverrideRow.updatedAt
        })
        .where(eq(compendiumFeats.slug, baseFeatOverrideRow.slug));
    }
    if (baseFeatDeleteRow) {
      await db
        .update(compendiumFeats)
        .set({ isDeleted: baseFeatDeleteRow.isDeleted, updatedAt: baseFeatDeleteRow.updatedAt })
        .where(eq(compendiumFeats.slug, baseFeatDeleteRow.slug));
    }

    if (prevWorld) {
      await db
        .update(worldSettings)
        .set({
          worldSeed: prevWorld.worldSeed,
          currentMinute: prevWorld.currentMinute,
          extraSeconds: prevWorld.extraSeconds,
          syncRoundTime: prevWorld.syncRoundTime,
          activeRegionId: prevWorld.activeRegionId,
          weatherRegions: prevWorld.weatherRegions,
          weatherOverrides: prevWorld.weatherOverrides,
          calendarNotes: prevWorld.calendarNotes,
          customPhrases: prevWorld.customPhrases,
          updatedAt: prevWorld.updatedAt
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
          regions: prevMap.regions,
          updatedAt: prevMap.updatedAt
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
          chronicle: prevParty.chronicle,
          updatedAt: prevParty.updatedAt
        })
        .where(eq(partyStore.id, 'default'));
    }

    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }

    await app.close();
    await sql.end();
  });

  it('imports accounts, sheets, world_state, lore, map, party, dm_notes, and mechanics overrides and upgrades legacy SHA-256 on login', async () => {
    const firstReport = await migrateKvDump(tempDir);

    expect(firstReport.accounts.inserted).toBe(2);
    expect(firstReport.accounts.skipped).toBe(0);
    expect(firstReport.sheets.upserted).toBe(2);
    expect(firstReport.worldUpdated).toBe(true);
    expect(firstReport.mapUpdated).toBe(true);
    expect(firstReport.partyUpdated).toBe(true);
    expect(firstReport.dmNotesUpserted).toBe(1);
    expect(firstReport.loreFoldersUpserted).toBe(2);
    expect(firstReport.loreEntriesUpserted).toBe(3);
    expect(firstReport.spellOverridesApplied).toBeGreaterThanOrEqual(1);
    expect(firstReport.featOverridesApplied).toBeGreaterThanOrEqual(1);

    // 1. Verify legacy SHA-256 algorithm in DB before first login
    const [acc1Before] = await db.select().from(accounts).where(eq(accounts.id, acc1Id)).limit(1);
    expect(acc1Before?.passwordAlgo).toBe('legacy-sha256');
    expect(acc1Before?.displayName).toBe('Сэр Роланд');

    // 2. Legacy player logs in via /api/auth/login -> succeeds AND auto-upgrades to scrypt
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: acc1Username, password: acc1Pass }
    });
    expect(loginRes.statusCode).toBe(200);
    expect(loginRes.json().account.id).toBe(acc1Id);
    const acc1Cookie = extractCookie(loginRes.headers['set-cookie']);
    expect(acc1Cookie).toContain('gh_sid=');

    const [acc1After] = await db.select().from(accounts).where(eq(accounts.id, acc1Id)).limit(1);
    expect(acc1After?.passwordAlgo).toBe('scrypt');
    expect(acc1After?.passwordHash).not.toBe(acc1Before?.passwordHash);

    // 3. Re-running migration is idempotent and does NOT downgrade upgraded scrypt password
    const secondReport = await migrateKvDump(tempDir);
    expect(secondReport.accounts.inserted).toBe(0);
    expect(secondReport.accounts.updated).toBe(2);
    expect(secondReport.sheets.upserted).toBe(2);

    const [acc1AfterRerun] = await db.select().from(accounts).where(eq(accounts.id, acc1Id)).limit(1);
    expect(acc1AfterRerun?.passwordAlgo).toBe('scrypt');
    expect(acc1AfterRerun?.passwordHash).toBe(acc1After?.passwordHash);

    // Login still succeeds after idempotent re-run
    const secondLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: acc1Username, password: acc1Pass }
    });
    expect(secondLogin.statusCode).toBe(200);

    // 4. Verify sheets normalized via wrapSingleLssDoc with dmNotes isolated from player
    const playerSheetsRes = await app.inject({
      method: 'GET',
      url: '/api/sheets/own',
      headers: { cookie: acc1Cookie }
    });
    expect(playerSheetsRes.statusCode).toBe(200);
    expect(playerSheetsRes.body).not.toContain('СЕКРЕТ_ЛИСТА_ПАЛАДИНА_KV');
    const playerSheets = playerSheetsRes.json().sheets as Array<{
      id: string;
      isActiveForAccount: boolean;
      summary: { name: string; hpMax: number };
      dmNotes?: string;
    }>;
    expect(playerSheets).toHaveLength(2);
    const mainSheet = playerSheets.find((s) => s.id === `${PREFIX}char_main`);
    expect(mainSheet?.isActiveForAccount).toBe(true);
    expect(mainSheet?.summary.name).toBe('Роланд из Фьюрионди');
    expect(mainSheet?.summary.hpMax).toBe(58);
    expect(mainSheet?.dmNotes).toBeUndefined();

    const dmSheetRes = await app.inject({
      method: 'GET',
      url: `/api/sheets/${PREFIX}char_main`,
      headers: { cookie: dmCookie }
    });
    expect(dmSheetRes.statusCode).toBe(200);
    expect(dmSheetRes.json().sheet.dmNotes).toBe('СЕКРЕТ_ЛИСТА_ПАЛАДИНА_KV');

    // 5. Verify world_settings, map, party, dm_notes, lore, and mechanics overrides
    const worldRes = await app.inject({ method: 'GET', url: '/api/world', headers: { cookie: dmCookie } });
    expect(worldRes.json().world.worldSeed).toBe(592);
    expect(worldRes.json().world.currentMinute).toBe(310000000);
    expect(worldRes.json().world.customPhrases).toContain('Ветер с озера Нир-Див');

    const playerMapRes = await app.inject({ method: 'GET', url: '/api/map', headers: { cookie: acc1Cookie } });
    expect(playerMapRes.json().map.milesPerHex30).toBe(24);
    expect(playerMapRes.body).toContain('Таверна Зелёный Дракон');
    expect(playerMapRes.body).not.toContain('Логово Культа');
    expect(playerMapRes.body).not.toContain('СЕКРЕТ_РЕГИОНА_KV');

    const dmMapRes = await app.inject({ method: 'GET', url: '/api/map', headers: { cookie: dmCookie } });
    expect(dmMapRes.body).toContain('Логово Культа');
    expect(dmMapRes.body).toContain('СЕКРЕТ_РЕГИОНА_KV');

    const partyRes = await app.inject({ method: 'GET', url: '/api/party', headers: { cookie: acc1Cookie } });
    expect(partyRes.json().party.partyName).toBe('Клинки Грейхока');
    expect(partyRes.json().party.coins.gp).toBe(350);
    expect(partyRes.body).toContain('Карта подземелий');
    expect(partyRes.body).not.toContain('Скрытая печать');

    const dmNotesPlayer = await app.inject({ method: 'GET', url: '/api/dm-notes', headers: { cookie: acc1Cookie } });
    expect(dmNotesPlayer.statusCode).toBe(403);
    const dmNotesDm = await app.inject({ method: 'GET', url: '/api/dm-notes', headers: { cookie: dmCookie } });
    expect(dmNotesDm.body).toContain('Заговор в гильдии воров');

    const playerLoreRes = await app.inject({ method: 'GET', url: '/api/lore', headers: { cookie: acc1Cookie } });
    expect(playerLoreRes.body).toContain('Лавка Реликвий');
    expect(playerLoreRes.body).toContain('Зелье лечения');
    expect(playerLoreRes.body).not.toContain('СЕКРЕТ_ЛАВКИ_KV');
    expect(playerLoreRes.body).not.toContain('Запрещённый гримуар');
    expect(playerLoreRes.body).not.toContain('Секретные катакомбы');

    const dmLoreRes = await app.inject({ method: 'GET', url: '/api/lore', headers: { cookie: dmCookie } });
    expect(dmLoreRes.body).toContain('СЕКРЕТ_ЛАВКИ_KV');
    expect(dmLoreRes.body).toContain('Запрещённый гримуар');

    // Compendium overrides & deletions
    const playerHiddenSpell = await app.inject({
      method: 'GET',
      url: `/api/compendium/spells/${customSpellSlug}`,
      headers: { cookie: acc1Cookie }
    });
    expect(playerHiddenSpell.statusCode).toBe(404);

    const dmHiddenSpell = await app.inject({
      method: 'GET',
      url: `/api/compendium/spells/${customSpellSlug}`,
      headers: { cookie: dmCookie }
    });
    expect(dmHiddenSpell.statusCode).toBe(200);
    expect(dmHiddenSpell.json().item.name).toBe('Тайный Луч Грейхока');

    if (baseSpellOverrideRow) {
      const [ovSpell] = await db
        .select()
        .from(compendiumSpells)
        .where(eq(compendiumSpells.slug, baseSpellOverrideRow.slug))
        .limit(1);
      expect(ovSpell?.name).toBe(`${baseSpellOverrideRow.name} [KV]`);
      expect(ovSpell?.isOverridden).toBe(true);
    }
    if (baseSpellDeleteRow) {
      const [delSpell] = await db
        .select()
        .from(compendiumSpells)
        .where(eq(compendiumSpells.slug, baseSpellDeleteRow.slug))
        .limit(1);
      expect(delSpell?.isDeleted).toBe(true);
    }

    const customFeatRes = await app.inject({
      method: 'GET',
      url: `/api/compendium/feats/${customFeatSlug}`,
      headers: { cookie: acc1Cookie }
    });
    expect(customFeatRes.statusCode).toBe(200);
    expect(customFeatRes.json().item.hasReq).toBe(true);
  });
});
