import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, eq, ne } from 'drizzle-orm';
import {
  buildSummarySnapshot,
  DEFAULT_PERMISSIONS,
  normalizeAccess,
  wrapSingleLssDoc,
  type AccountPermissions
} from '@greyhawk/shared';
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

export interface KvMigrationReport {
  dumpDir: string;
  accounts: { inserted: number; updated: number; skipped: number };
  sheets: { upserted: number; skipped: number };
  worldUpdated: boolean;
  mapUpdated: boolean;
  partyUpdated: boolean;
  dmNotesUpserted: number;
  loreFoldersUpserted: number;
  loreEntriesUpserted: number;
  spellOverridesApplied: number;
  deletedSpellsApplied: number;
  featOverridesApplied: number;
  deletedFeatsApplied: number;
}

const DEFAULT_INITIAL_MINUTE = (591 * 364 + 98) * 1440 + 9 * 60;

const DEFAULT_WEATHER_REGIONS = {
  temperate: {
    id: 'temperate',
    name: 'Умеренный',
    summerMeanTemp: 23,
    winterMeanTemp: -4,
    diurnalAmp: 6.5,
    tempSigma: 2.6,
    precipBias: 0.0,
    windBaseMs: 4.5,
    windBiasDeg: 270
  }
};

const DEFAULT_PARTY_POS = {
  x: 22000,
  y: 17000,
  visible: true,
  label: 'Отряд героев',
  iconId: 'chess-knight',
  color: '#f59e0b'
};

const BASE_LORE_KEYS = new Set([
  'id',
  'kind',
  'folderId',
  'name',
  'subtitle',
  'pinned',
  'description',
  'dmNotes',
  'dm_notes',
  'access',
  'visibleToPlayers',
  'secret',
  'createdAt',
  'updatedAt',
  'meta'
]);

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function safeDate(raw: unknown, fallback = new Date()): Date {
  if (typeof raw === 'string' || typeof raw === 'number') {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return fallback;
}

function readJsonFile(filePath: string): unknown | null {
  if (!fs.existsSync(filePath)) return null;
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  if (!raw) return null;
  return JSON.parse(raw) as unknown;
}

function normalizePermissions(raw: unknown): AccountPermissions {
  const src = isRecord(raw) ? raw : {};
  const t = isRecord(src.tabs) ? src.tabs : {};
  const c = isRecord(src.capabilities) ? src.capabilities : {};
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

function extractLoreMeta(raw: Record<string, unknown>): Record<string, unknown> {
  const meta: Record<string, unknown> = isRecord(raw.meta) ? { ...raw.meta } : {};
  for (const [k, v] of Object.entries(raw)) {
    if (BASE_LORE_KEYS.has(k)) continue;
    meta[k] = v;
  }
  return meta;
}

async function migrateAccounts(dumpDir: string, report: KvMigrationReport): Promise<void> {
  const raw = readJsonFile(path.join(dumpDir, 'auth_accounts.json'));
  if (!raw) return;

  const list = Array.isArray(raw)
    ? raw
    : isRecord(raw) && Array.isArray(raw.accounts)
      ? raw.accounts
      : [];

  for (const item of list) {
    if (!isRecord(item)) {
      report.accounts.skipped += 1;
      continue;
    }

    const id = String(item.id || '').trim();
    const username = String(item.username || '').trim();
    const passwordHash = String(item.passwordHash || '').trim();
    const passwordSalt = String(item.salt ?? item.passwordSalt ?? '').trim();

    if (!id || !username || !passwordHash) {
      report.accounts.skipped += 1;
      continue;
    }

    const usernameLower = username.toLowerCase();
    const displayName = String(item.displayName || username).trim() || username;
    const characterName = String(item.characterName || '').trim();
    const avatarColor = /^#[0-9a-fA-F]{6}$/.test(String(item.avatarColor || ''))
      ? String(item.avatarColor)
      : '#38bdf8';
    const avatarUrl = typeof item.avatarUrl === 'string' && item.avatarUrl.trim() ? item.avatarUrl.trim() : null;
    const role: 'dm' | 'player' = item.role === 'dm' ? 'dm' : 'player';
    const active = item.active !== false;
    const permissions = normalizePermissions(item.permissions);
    const createdAt = safeDate(item.createdAt);
    const updatedAt = safeDate(item.updatedAt, createdAt);

    const [existingById] = await db.select().from(accounts).where(eq(accounts.id, id)).limit(1);
    const [existingByUsername] = existingById
      ? [existingById]
      : await db.select().from(accounts).where(eq(accounts.usernameLower, usernameLower)).limit(1);

    if (existingByUsername) {
      // Preserve already-upgraded scrypt hashes on re-runs for strict idempotency
      const keepExistingPassword = existingByUsername.passwordAlgo === 'scrypt';
      await db
        .update(accounts)
        .set({
          username,
          usernameLower,
          displayName,
          characterName,
          avatarColor,
          avatarUrl,
          role,
          active,
          permissions,
          ...(keepExistingPassword
            ? {}
            : {
                passwordAlgo: 'legacy-sha256' as const,
                passwordHash,
                passwordSalt
              }),
          updatedAt
        })
        .where(eq(accounts.id, existingByUsername.id));
      report.accounts.updated += 1;
    } else {
      await db.insert(accounts).values({
        id,
        username,
        usernameLower,
        displayName,
        characterName,
        avatarColor,
        avatarUrl,
        role,
        active,
        passwordAlgo: 'legacy-sha256',
        passwordHash,
        passwordSalt,
        permissions,
        createdAt,
        updatedAt
      });
      report.accounts.inserted += 1;
    }
  }
}

function collectSheetFiles(dumpDir: string): Array<{ filePath: string; fallbackAccountId: string }> {
  const results: Array<{ filePath: string; fallbackAccountId: string }> = [];
  const sheetsDir = path.join(dumpDir, 'sheets');

  const deriveAccountId = (filename: string): string => {
    const base = path.basename(filename, '.json');
    return base.replace(/^sheet[:__-]+/i, '');
  };

  if (fs.existsSync(sheetsDir) && fs.statSync(sheetsDir).isDirectory()) {
    for (const entry of fs.readdirSync(sheetsDir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.toLowerCase().endsWith('.json')) {
        results.push({
          filePath: path.join(sheetsDir, entry.name),
          fallbackAccountId: deriveAccountId(entry.name)
        });
      }
    }
  }

  for (const entry of fs.readdirSync(dumpDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue;
    if (/^sheet[:__-]/i.test(entry.name)) {
      results.push({
        filePath: path.join(dumpDir, entry.name),
        fallbackAccountId: deriveAccountId(entry.name)
      });
    }
  }

  return results;
}

async function migrateSheets(dumpDir: string, report: KvMigrationReport): Promise<void> {
  const files = collectSheetFiles(dumpDir);
  if (files.length === 0) return;

  for (const { filePath, fallbackAccountId } of files) {
    const raw = readJsonFile(filePath);
    if (!isRecord(raw)) {
      report.sheets.skipped += 1;
      continue;
    }

    const accountId = String(raw.accountId || fallbackAccountId || '').trim();
    if (!accountId) {
      report.sheets.skipped += 1;
      continue;
    }

    const [owner] = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.id, accountId))
      .limit(1);
    if (!owner) {
      report.sheets.skipped += 1;
      continue;
    }

    const rawChars: unknown[] = Array.isArray(raw.characters) ? raw.characters : [raw];
    const requestedActiveId = typeof raw.activeCharacterId === 'string' ? raw.activeCharacterId : null;
    const preparedChars: Array<{
      id: string;
      dmNotes: string;
      summary: ReturnType<typeof buildSummarySnapshot>;
      lss: ReturnType<typeof wrapSingleLssDoc>['lss'];
      updatedAt: Date;
    }> = [];

    for (let idx = 0; idx < rawChars.length; idx += 1) {
      const ch = rawChars[idx];
      if (!isRecord(ch)) {
        report.sheets.skipped += 1;
        continue;
      }

      try {
        const record = wrapSingleLssDoc(ch);
        const charId =
          typeof ch.id === 'string' && ch.id.trim()
            ? ch.id.trim()
            : `${accountId}_char_${idx + 1}`;
        record.id = charId;

        const dmNotes =
          typeof ch.dmNotes === 'string'
            ? ch.dmNotes
            : typeof record.dmNotes === 'string'
              ? record.dmNotes
              : '';
        const updatedAt = safeDate(ch.updatedAt ?? record.updatedAt);
        record.updatedAt = updatedAt.toISOString();

        const summary = buildSummarySnapshot(record);
        preparedChars.push({
          id: charId,
          dmNotes,
          summary,
          lss: record.lss,
          updatedAt
        });
      } catch {
        report.sheets.skipped += 1;
      }
    }

    if (preparedChars.length === 0) continue;

    const activeCharId = preparedChars.some((c) => c.id === requestedActiveId)
      ? requestedActiveId
      : preparedChars[0]!.id;

    for (const ch of preparedChars) {
      const isActiveForAccount = ch.id === activeCharId;
      if (isActiveForAccount) {
        await db
          .update(characterSheets)
          .set({ isActiveForAccount: false })
          .where(and(eq(characterSheets.accountId, accountId), ne(characterSheets.id, ch.id)));
      }

      await db
        .insert(characterSheets)
        .values({
          id: ch.id,
          accountId,
          isActiveForAccount,
          dmNotes: ch.dmNotes,
          summary: ch.summary,
          lss: ch.lss,
          updatedAt: ch.updatedAt
        })
        .onConflictDoUpdate({
          target: characterSheets.id,
          set: {
            accountId,
            isActiveForAccount,
            dmNotes: ch.dmNotes,
            summary: ch.summary,
            lss: ch.lss,
            updatedAt: ch.updatedAt
          }
        });

      report.sheets.upserted += 1;
    }
  }
}

async function migrateWorldState(dumpDir: string, report: KvMigrationReport): Promise<void> {
  const raw = readJsonFile(path.join(dumpDir, 'world_state.json'));
  if (!isRecord(raw)) return;

  const ws = isRecord(raw.worldState) ? raw.worldState : raw;
  const updatedAt = safeDate(ws.updatedAt ?? raw.updatedAt);
  const customPhrasesRaw = Array.isArray(raw.customPhrases)
    ? raw.customPhrases
    : Array.isArray(ws.customPhrases)
      ? ws.customPhrases
      : [];

  // 1. world_settings
  const worldSeed = Number.isFinite(Number(ws.worldSeed)) ? Math.trunc(Number(ws.worldSeed)) : 591;
  const currentMinute = Number.isFinite(Number(ws.currentMinute))
    ? Math.trunc(Number(ws.currentMinute))
    : DEFAULT_INITIAL_MINUTE;
  const extraSeconds = Number.isFinite(Number(ws.extraSeconds))
    ? Math.max(0, Math.min(59, Math.trunc(Number(ws.extraSeconds))))
    : 0;
  const syncRoundTime = ws.syncRoundTime !== false;
  const activeRegionId =
    typeof ws.activeRegionId === 'string' && ws.activeRegionId.trim()
      ? ws.activeRegionId.trim()
      : 'temperate';
  const weatherRegions = isRecord(ws.regions)
    ? ws.regions
    : isRecord(ws.weatherRegions)
      ? ws.weatherRegions
      : DEFAULT_WEATHER_REGIONS;
  const weatherOverrides = isRecord(ws.weatherOverrides) ? ws.weatherOverrides : {};
  const calendarNotes = isRecord(ws.notes)
    ? ws.notes
    : isRecord(ws.calendarNotes)
      ? ws.calendarNotes
      : {};
  const customPhrases = customPhrasesRaw.map(String);

  await db
    .insert(worldSettings)
    .values({
      id: 'default',
      worldSeed,
      currentMinute,
      extraSeconds,
      syncRoundTime,
      activeRegionId,
      weatherRegions,
      weatherOverrides,
      calendarNotes,
      customPhrases,
      updatedAt
    })
    .onConflictDoUpdate({
      target: worldSettings.id,
      set: {
        worldSeed,
        currentMinute,
        extraSeconds,
        syncRoundTime,
        activeRegionId,
        weatherRegions,
        weatherOverrides,
        calendarNotes,
        customPhrases,
        updatedAt
      }
    });
  report.worldUpdated = true;

  // 2. map_state_store
  if (isRecord(ws.mapState)) {
    const ms = ws.mapState;
    const milesPerHex30 = Number.isFinite(Number(ms.milesPerHex30))
      ? Math.max(1, Math.trunc(Number(ms.milesPerHex30)))
      : 30;
    const partyPos = isRecord(ms.party)
      ? ms.party
      : isRecord(ms.partyPos)
        ? ms.partyPos
        : DEFAULT_PARTY_POS;

    const markers = (Array.isArray(ms.markers) ? ms.markers : []).filter(isRecord).map((m) => ({
      ...m,
      access: normalizeAccess(
        m.access,
        typeof m.visibleToPlayers === 'boolean' ? m.visibleToPlayers : undefined,
        typeof m.secret === 'boolean' ? m.secret : undefined
      )
    }));

    const routes = (Array.isArray(ms.routes) ? ms.routes : []).filter(isRecord).map((r) => ({
      ...r,
      access: normalizeAccess(
        r.access,
        typeof r.visibleToPlayers === 'boolean' ? r.visibleToPlayers : undefined,
        typeof r.secret === 'boolean' ? r.secret : undefined
      )
    }));

    const regions = (Array.isArray(ms.regions) ? ms.regions : []).filter(isRecord).map((reg) => ({
      ...reg,
      access: normalizeAccess(
        reg.access,
        typeof reg.visibleToPlayers === 'boolean' ? reg.visibleToPlayers : undefined,
        typeof reg.secret === 'boolean' ? reg.secret : undefined
      )
    }));

    await db
      .insert(mapStateStore)
      .values({
        id: 'greyhawk',
        milesPerHex30,
        partyPos,
        markers,
        routes,
        regions,
        updatedAt
      })
      .onConflictDoUpdate({
        target: mapStateStore.id,
        set: {
          milesPerHex30,
          partyPos,
          markers,
          routes,
          regions,
          updatedAt
        }
      });
    report.mapUpdated = true;
  }

  // 3. party_store
  if (isRecord(ws.partyState)) {
    const ps = ws.partyState;
    const partyName =
      typeof ps.partyName === 'string' && ps.partyName.trim()
        ? ps.partyName.trim()
        : 'Отряд Серого Ястреба';
    const rawCoins = isRecord(ps.coins) ? ps.coins : {};
    const coins = {
      pp: Number(rawCoins.pp) || 0,
      gp: Number(rawCoins.gp) || 0,
      ep: Number(rawCoins.ep) || 0,
      sp: Number(rawCoins.sp) || 0,
      cp: Number(rawCoins.cp) || 0
    };
    const inventory = (Array.isArray(ps.inventory) ? ps.inventory : []).filter(isRecord).map((item) => ({
      ...item,
      access: normalizeAccess(
        item.access,
        typeof item.visibleToPlayers === 'boolean' ? item.visibleToPlayers : undefined,
        typeof item.secret === 'boolean' ? item.secret : undefined
      )
    }));
    const chronicle = (Array.isArray(ps.chronicle) ? ps.chronicle : []).filter(isRecord).map((item) => ({
      ...item,
      access: normalizeAccess(
        item.access,
        typeof item.visibleToPlayers === 'boolean' ? item.visibleToPlayers : undefined,
        typeof item.secret === 'boolean' ? item.secret : undefined
      )
    }));

    await db
      .insert(partyStore)
      .values({
        id: 'default',
        partyName,
        coins,
        inventory,
        chronicle,
        updatedAt
      })
      .onConflictDoUpdate({
        target: partyStore.id,
        set: {
          partyName,
          coins,
          inventory,
          chronicle,
          updatedAt
        }
      });
    report.partyUpdated = true;
  }

  // 4. dm_notes_store
  if (isRecord(ws.dmNotesState) && Array.isArray(ws.dmNotesState.items)) {
    for (let idx = 0; idx < ws.dmNotesState.items.length; idx += 1) {
      const note = ws.dmNotesState.items[idx];
      if (!isRecord(note)) continue;
      const id = String(note.id || `dmn_kv_${idx + 1}`).trim();
      const title = String(note.title || 'Без заголовка').trim() || 'Без заголовка';
      const createdAt = safeDate(note.createdAt, updatedAt);
      const noteUpdatedAt = safeDate(note.updatedAt, createdAt);

      await db
        .insert(dmNotesStore)
        .values({
          id,
          category: String(note.category || 'note'),
          status: String(note.status || 'new'),
          title,
          playerName: String(note.playerName || ''),
          body: String(note.body || ''),
          dmResult: String(note.dmResult || ''),
          pinned: Boolean(note.pinned),
          createdAt,
          updatedAt: noteUpdatedAt
        })
        .onConflictDoUpdate({
          target: dmNotesStore.id,
          set: {
            category: String(note.category || 'note'),
            status: String(note.status || 'new'),
            title,
            playerName: String(note.playerName || ''),
            body: String(note.body || ''),
            dmResult: String(note.dmResult || ''),
            pinned: Boolean(note.pinned),
            updatedAt: noteUpdatedAt
          }
        });
      report.dmNotesUpserted += 1;
    }
  }

  // 5. lore_folders and lore_entries
  if (isRecord(ws.loreState)) {
    const ls = ws.loreState;

    const folderBuckets: Array<{ kind: 'locations' | 'characters' | 'lore'; list: unknown[] }> = [];
    if (isRecord(ls.folders)) {
      if (Array.isArray(ls.folders.locations)) {
        folderBuckets.push({ kind: 'locations', list: ls.folders.locations });
      }
      if (Array.isArray(ls.folders.characters)) {
        folderBuckets.push({ kind: 'characters', list: ls.folders.characters });
      }
      if (Array.isArray(ls.folders.lore)) {
        folderBuckets.push({ kind: 'lore', list: ls.folders.lore });
      }
    } else if (Array.isArray(ls.folders)) {
      for (const f of ls.folders) {
        if (!isRecord(f)) continue;
        const kind =
          f.kind === 'locations' || f.kind === 'characters' || f.kind === 'lore' ? f.kind : 'lore';
        folderBuckets.push({ kind, list: [f] });
      }
    }

    for (const bucket of folderBuckets) {
      for (let idx = 0; idx < bucket.list.length; idx += 1) {
        const f = bucket.list[idx];
        if (!isRecord(f)) continue;
        const id = String(f.id || `lf_kv_${bucket.kind}_${idx + 1}`).trim();
        const name = String(f.name || 'Папка').trim() || 'Папка';
        const folderAccess = normalizeAccess(
          f.access,
          typeof f.visibleToPlayers === 'boolean' ? f.visibleToPlayers : undefined,
          typeof f.secret === 'boolean' ? f.secret : undefined
        );
        const fUpdated = safeDate(f.updatedAt, updatedAt);

        await db
          .insert(loreFolders)
          .values({
            id,
            kind: bucket.kind,
            parentId: f.parentId ? String(f.parentId) : null,
            name,
            note: String(f.note || ''),
            access: folderAccess,
            updatedAt: fUpdated
          })
          .onConflictDoUpdate({
            target: loreFolders.id,
            set: {
              kind: bucket.kind,
              parentId: f.parentId ? String(f.parentId) : null,
              name,
              note: String(f.note || ''),
              access: folderAccess,
              updatedAt: fUpdated
            }
          });
        report.loreFoldersUpserted += 1;
      }
    }

    const entryBuckets: Array<{ kind: 'deity' | 'location' | 'character' | 'lore'; list: unknown[] }> = [
      { kind: 'deity', list: Array.isArray(ls.deities) ? ls.deities : [] },
      { kind: 'location', list: Array.isArray(ls.locations) ? ls.locations : [] },
      { kind: 'character', list: Array.isArray(ls.characters) ? ls.characters : [] },
      { kind: 'lore', list: Array.isArray(ls.loreArticles) ? ls.loreArticles : [] }
    ];

    for (const bucket of entryBuckets) {
      for (let idx = 0; idx < bucket.list.length; idx += 1) {
        const e = bucket.list[idx];
        if (!isRecord(e)) continue;
        const id = String(e.id || `le_kv_${bucket.kind}_${idx + 1}`).trim();
        const name = String(e.name || 'Без названия').trim() || 'Без названия';
        const access = normalizeAccess(
          e.access,
          typeof e.visibleToPlayers === 'boolean' ? e.visibleToPlayers : undefined,
          typeof e.secret === 'boolean' ? e.secret : undefined
        );
        const dmNotes = String(e.dmNotes ?? e.dm_notes ?? '');
        const meta = extractLoreMeta(e);
        const createdAt = safeDate(e.createdAt, updatedAt);
        const eUpdated = safeDate(e.updatedAt, createdAt);

        await db
          .insert(loreEntries)
          .values({
            id,
            kind: bucket.kind,
            folderId: e.folderId ? String(e.folderId) : null,
            name,
            subtitle: String(e.subtitle || ''),
            pinned: Boolean(e.pinned),
            description: String(e.description || ''),
            dmNotes,
            access,
            meta,
            createdAt,
            updatedAt: eUpdated
          })
          .onConflictDoUpdate({
            target: loreEntries.id,
            set: {
              kind: bucket.kind,
              folderId: e.folderId ? String(e.folderId) : null,
              name,
              subtitle: String(e.subtitle || ''),
              pinned: Boolean(e.pinned),
              description: String(e.description || ''),
              dmNotes,
              access,
              meta,
              updatedAt: eUpdated
            }
          });
        report.loreEntriesUpserted += 1;
      }
    }

    if (typeof ls.tharizdunVisibleToPlayers === 'boolean') {
      const deities = await db.select().from(loreEntries).where(eq(loreEntries.kind, 'deity'));
      const tharizdun = deities.find(
        (d) =>
          d.id.toLowerCase().includes('tharizdun') ||
          d.name.toLowerCase().includes('тариздун') ||
          d.name.toLowerCase().includes('tharizdun')
      );
      if (tharizdun) {
        const prevMeta = isRecord(tharizdun.meta) ? tharizdun.meta : {};
        await db
          .update(loreEntries)
          .set({
            access: ls.tharizdunVisibleToPlayers
              ? { mode: 'all', accounts: [] }
              : { mode: 'hidden', accounts: [] },
            pinned: typeof ls.tharizdunPinned === 'boolean' ? ls.tharizdunPinned : tharizdun.pinned,
            meta: { ...prevMeta, tharizdunVisibleToPlayers: ls.tharizdunVisibleToPlayers },
            updatedAt
          })
          .where(eq(loreEntries.id, tharizdun.id));
      }
    }
  }

  // 6. mechanicsState (spellOverrides / deletedSpells / featOverrides / deletedFeats)
  if (isRecord(ws.mechanicsState)) {
    const mech = ws.mechanicsState;

    if (isRecord(mech.spellOverrides)) {
      for (const [slug, ov] of Object.entries(mech.spellOverrides)) {
        if (!slug.trim() || !isRecord(ov)) continue;
        const access = normalizeAccess(
          ov.access,
          typeof ov.visibleToPlayers === 'boolean' ? ov.visibleToPlayers : undefined,
          typeof ov.secret === 'boolean' ? ov.secret : undefined
        );
        const [prev] = await db
          .select()
          .from(compendiumSpells)
          .where(eq(compendiumSpells.slug, slug))
          .limit(1);

        if (prev) {
          const prevData = isRecord(prev.data) ? prev.data : {};
          await db
            .update(compendiumSpells)
            .set({
              name: String(ov.name || prev.name),
              nameEn: String(ov.name_en ?? ov.nameEn ?? prev.nameEn),
              level: Number.isFinite(Number(ov.level)) ? Math.trunc(Number(ov.level)) : prev.level,
              school: String(ov.school ?? prev.school),
              sourceGroup: String(ov.source_group ?? ov.sourceGroup ?? prev.sourceGroup),
              homebrew: typeof ov.homebrew === 'boolean' ? ov.homebrew : prev.homebrew,
              isOverridden: prev.isCustom ? prev.isOverridden : true,
              isDeleted: false,
              access,
              data: { ...prevData, ...ov },
              updatedAt
            })
            .where(eq(compendiumSpells.slug, slug));
        } else {
          await db.insert(compendiumSpells).values({
            slug,
            name: String(ov.name || slug),
            nameEn: String(ov.name_en ?? ov.nameEn ?? ''),
            level: Number.isFinite(Number(ov.level)) ? Math.trunc(Number(ov.level)) : 0,
            school: String(ov.school ?? ''),
            sourceGroup: String(ov.source_group ?? ov.sourceGroup ?? 'HB'),
            homebrew: typeof ov.homebrew === 'boolean' ? ov.homebrew : true,
            isCustom: true,
            isOverridden: false,
            isDeleted: false,
            access,
            data: ov,
            updatedAt
          });
        }
        report.spellOverridesApplied += 1;
      }
    }

    if (Array.isArray(mech.deletedSpells)) {
      for (const rawSlug of mech.deletedSpells) {
        const slug = String(rawSlug || '').trim();
        if (!slug) continue;
        const updated = await db
          .update(compendiumSpells)
          .set({ isDeleted: true, updatedAt })
          .where(eq(compendiumSpells.slug, slug))
          .returning({ slug: compendiumSpells.slug });
        if (updated.length > 0) {
          report.deletedSpellsApplied += 1;
        }
      }
    }

    if (isRecord(mech.featOverrides)) {
      for (const [slug, ov] of Object.entries(mech.featOverrides)) {
        if (!slug.trim() || !isRecord(ov)) continue;
        const access = normalizeAccess(
          ov.access,
          typeof ov.visibleToPlayers === 'boolean' ? ov.visibleToPlayers : undefined,
          typeof ov.secret === 'boolean' ? ov.secret : undefined
        );
        const [prev] = await db
          .select()
          .from(compendiumFeats)
          .where(eq(compendiumFeats.slug, slug))
          .limit(1);

        const inferredHasReq =
          typeof ov.has_req === 'boolean'
            ? ov.has_req
            : typeof ov.hasReq === 'boolean'
              ? ov.hasReq
              : typeof ov.requirements === 'string'
                ? ov.requirements.trim().length > 0 && ov.requirements.trim().toLowerCase() !== 'нет'
                : undefined;

        if (prev) {
          const prevData = isRecord(prev.data) ? prev.data : {};
          await db
            .update(compendiumFeats)
            .set({
              name: String(ov.name || prev.name),
              nameEn: String(ov.name_en ?? ov.nameEn ?? prev.nameEn),
              hasReq: inferredHasReq ?? prev.hasReq,
              homebrew: typeof ov.homebrew === 'boolean' ? ov.homebrew : prev.homebrew,
              isOverridden: prev.isCustom ? prev.isOverridden : true,
              isDeleted: false,
              access,
              data: { ...prevData, ...ov },
              updatedAt
            })
            .where(eq(compendiumFeats.slug, slug));
        } else {
          await db.insert(compendiumFeats).values({
            slug,
            name: String(ov.name || slug),
            nameEn: String(ov.name_en ?? ov.nameEn ?? ''),
            hasReq: inferredHasReq ?? false,
            homebrew: typeof ov.homebrew === 'boolean' ? ov.homebrew : true,
            isCustom: true,
            isOverridden: false,
            isDeleted: false,
            access,
            data: ov,
            updatedAt
          });
        }
        report.featOverridesApplied += 1;
      }
    }

    if (Array.isArray(mech.deletedFeats)) {
      for (const rawSlug of mech.deletedFeats) {
        const slug = String(rawSlug || '').trim();
        if (!slug) continue;
        const updated = await db
          .update(compendiumFeats)
          .set({ isDeleted: true, updatedAt })
          .where(eq(compendiumFeats.slug, slug))
          .returning({ slug: compendiumFeats.slug });
        if (updated.length > 0) {
          report.deletedFeatsApplied += 1;
        }
      }
    }
  }
}

export async function migrateKvDump(dumpDirInput: string): Promise<KvMigrationReport> {
  const dumpDir = path.resolve(dumpDirInput);
  if (!fs.existsSync(dumpDir) || !fs.statSync(dumpDir).isDirectory()) {
    throw new Error(`KV dump directory not found: ${dumpDir}`);
  }

  const report: KvMigrationReport = {
    dumpDir,
    accounts: { inserted: 0, updated: 0, skipped: 0 },
    sheets: { upserted: 0, skipped: 0 },
    worldUpdated: false,
    mapUpdated: false,
    partyUpdated: false,
    dmNotesUpserted: 0,
    loreFoldersUpserted: 0,
    loreEntriesUpserted: 0,
    spellOverridesApplied: 0,
    deletedSpellsApplied: 0,
    featOverridesApplied: 0,
    deletedFeatsApplied: 0
  };

  await migrateAccounts(dumpDir, report);
  await migrateSheets(dumpDir, report);
  await migrateWorldState(dumpDir, report);

  return report;
}

function parseCliDumpDir(argv: string[]): string {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dir' || arg === '-d') {
      const next = argv[i + 1];
      if (next) return next;
    } else if (!arg.startsWith('-')) {
      return arg;
    }
  }
  throw new Error('Usage: migrate-kv-dump.ts [--dir] <path-to-kv-dump-dir>');
}

const isMain = process.argv[1] && path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);

if (isMain) {
  try {
    const targetDir = parseCliDumpDir(process.argv.slice(2));
    const report = await migrateKvDump(targetDir);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await sql.end();
  }
}
