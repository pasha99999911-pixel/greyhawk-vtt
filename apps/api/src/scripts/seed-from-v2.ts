import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { normalizeAccess } from '@greyhawk/shared';
import { db, sql } from '../db/index.js';
import {
  combatEncounters,
  compendiumFeats,
  compendiumMonsters,
  compendiumSpells,
  loreEntries,
  mapStateStore,
  partyStore,
  worldSettings
} from '../db/schema.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(here, '../../../..');
const V2_DIR = path.resolve(REPO_ROOT, '..', 'Программа для боя');
const WEB_PUBLIC_DIR = path.resolve(REPO_ROOT, 'apps', 'web', 'public');

const BATCH_SIZE = 500;

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function loadV2WindowScript(filename: string): Record<string, unknown> {
  const fullPath = path.join(V2_DIR, filename);
  const code = fs.readFileSync(fullPath, 'utf8');
  const sandbox: { window: Record<string, unknown> } = { window: {} };
  vm.runInNewContext(code, sandbox);
  return sandbox.window;
}

function countFilesRecursive(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  let count = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      count += countFilesRecursive(full);
    } else if (entry.isFile()) {
      count += 1;
    }
  }
  return count;
}

async function seedMonsters() {
  const raw = fs.readFileSync(path.join(V2_DIR, 'bestiary_data.json'), 'utf8');
  const list = JSON.parse(raw) as Array<Record<string, unknown>>;
  if (!Array.isArray(list)) {
    throw new Error('bestiary_data.json must be an array');
  }

  const rows = list.map((m, idx) => ({
    id: String(m.id || `monster_${idx}`),
    name: String(m.name || 'Без названия'),
    nameEn: String(m.name_en ?? m.nameEn ?? ''),
    cr: String(m.cr ?? '0'),
    type: String(m.type ?? 'humanoid'),
    folder: String(m.folder ?? ''),
    isHorde: Boolean(m.isHorde ?? m.is_horde ?? false),
    isCustom: false,
    isDeleted: false,
    data: m
  }));

  for (const batch of chunkArray(rows, BATCH_SIZE)) {
    await db.insert(compendiumMonsters).values(batch).onConflictDoNothing();
  }
  return rows.length;
}

async function seedSpells() {
  const win = loadV2WindowScript('spells_data.js');
  const dict = (win.DND_SPELLS_DATABASE || {}) as Record<string, Record<string, unknown>>;
  const entries = Object.entries(dict);

  const rows = entries.map(([slug, s]) => ({
    slug,
    name: String(s.name || slug),
    nameEn: String(s.name_en ?? s.nameEn ?? ''),
    level: Number(s.level ?? 0) || 0,
    school: String(s.school ?? ''),
    sourceGroup: String(s.source_group ?? s.sourceGroup ?? ''),
    homebrew: Boolean(s.homebrew),
    isCustom: false,
    isOverridden: false,
    isDeleted: false,
    access: { mode: 'all', accounts: [] },
    data: s
  }));

  for (const batch of chunkArray(rows, BATCH_SIZE)) {
    await db.insert(compendiumSpells).values(batch).onConflictDoNothing();
  }
  return rows.length;
}

async function seedFeats() {
  const win = loadV2WindowScript('feats_data.js');
  const dict = (win.DND_FEATS_DATABASE || {}) as Record<string, Record<string, unknown>>;
  const entries = Object.entries(dict);

  const rows = entries.map(([slug, f]) => ({
    slug,
    name: String(f.name || slug),
    nameEn: String(f.name_en ?? f.nameEn ?? ''),
    hasReq: Boolean(f.has_req ?? f.hasReq ?? Boolean(f.requirements)),
    homebrew: Boolean(f.homebrew),
    isCustom: false,
    isOverridden: false,
    isDeleted: false,
    access: { mode: 'all', accounts: [] },
    data: f
  }));

  for (const batch of chunkArray(rows, BATCH_SIZE)) {
    await db.insert(compendiumFeats).values(batch).onConflictDoNothing();
  }
  return rows.length;
}

async function seedDeities() {
  const win = loadV2WindowScript('greyhawk_gods_data.js');
  const list = Array.isArray(win.GREYHAWK_TTG_DEITIES) ? (win.GREYHAWK_TTG_DEITIES as Array<Record<string, unknown>>) : [];

  const rows = list.map((g, idx) => ({
    id: String(g.id || `gh_deity_${idx}`),
    kind: 'deity' as const,
    folderId: g.folderId ? String(g.folderId) : null,
    name: String(g.name || 'Неизвестное божество'),
    subtitle: String(g.subtitle ?? ''),
    pinned: Boolean(g.pinned),
    description: String(g.description ?? ''),
    dmNotes: String(g.dmNotes ?? ''),
    access: normalizeAccess(g.access, g.visibleToPlayers as boolean | undefined, g.secret as boolean | undefined),
    meta: {
      pantheon: g.pantheon ?? '',
      rank: g.rank ?? '',
      alignment: g.alignment ?? '',
      symbol: g.symbol ?? '',
      domains: Array.isArray(g.domains) ? g.domains : []
    }
  }));

  if (rows.length > 0) {
    await db.insert(loreEntries).values(rows).onConflictDoNothing();
  }
  return rows.length;
}

function copyStaticAssets() {
  const tilesSrc = path.join(V2_DIR, 'map_tiles');
  const tilesDst = path.join(WEB_PUBLIC_DIR, 'map_tiles');
  const texturesSrc = path.join(V2_DIR, 'textures');
  const texturesDst = path.join(WEB_PUBLIC_DIR, 'textures');

  fs.mkdirSync(WEB_PUBLIC_DIR, { recursive: true });
  fs.cpSync(tilesSrc, tilesDst, { recursive: true, force: true });
  fs.cpSync(texturesSrc, texturesDst, { recursive: true, force: true });

  return {
    tiles: countFilesRecursive(tilesDst),
    textures: countFilesRecursive(texturesDst)
  };
}

async function seedDefaultStores() {
  // 591 OL, Посевень (period index 5, startDay 98), day 1, 09:00
  const initialMinute = (591 * 364 + 98) * 1440 + 9 * 60;

  await db
    .insert(worldSettings)
    .values({
      id: 'default',
      worldSeed: 591,
      currentMinute: initialMinute,
      extraSeconds: 0,
      syncRoundTime: true,
      activeRegionId: 'temperate',
      weatherRegions: {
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
      },
      weatherOverrides: {},
      calendarNotes: {},
      customPhrases: []
    })
    .onConflictDoNothing();

  await db
    .insert(mapStateStore)
    .values({
      id: 'greyhawk',
      milesPerHex30: 30,
      partyPos: {
        x: 22000,
        y: 17000,
        visible: true,
        label: 'Отряд героев',
        iconId: 'chess-knight',
        color: '#f59e0b'
      },
      markers: [],
      routes: [],
      regions: []
    })
    .onConflictDoNothing();

  await db
    .insert(partyStore)
    .values({
      id: 'default',
      partyName: 'Отряд Серого Ястреба',
      coins: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 },
      inventory: [],
      chronicle: []
    })
    .onConflictDoNothing();

  await db
    .insert(combatEncounters)
    .values({
      id: 'active',
      round: 1,
      activeTurnIdx: 0,
      combatants: [],
      diceLog: []
    })
    .onConflictDoNothing();
}

async function main() {
  if (!fs.existsSync(V2_DIR)) {
    throw new Error(`v2 directory not found: ${V2_DIR}`);
  }

  const monsters = await seedMonsters();
  const spells = await seedSpells();
  const feats = await seedFeats();
  const deities = await seedDeities();
  await seedDefaultStores();
  const assets = copyStaticAssets();

  console.log(
    JSON.stringify({
      seeded: { monsters, spells, feats, deities },
      copiedAssets: assets
    })
  );
}

try {
  await main();
} finally {
  await sql.end();
}
