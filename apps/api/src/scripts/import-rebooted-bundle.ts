import fs from 'node:fs';
import { db, sql } from '../db/index.js';
import { compendiumSpells, loreEntries, loreFolders } from '../db/schema.js';

const BUNDLE_PATH =
  process.argv[2] ||
  String.raw`C:\Users\Павел\.gemini\antigravity\brain\44d28197-712c-4a8f-bca2-2d5705d79048\scratch\rebooted_lore_spells_bundle.json`;

interface Bundle {
  spells: Array<{
    slug: string;
    name: string;
    nameEn: string;
    level: number;
    school: string;
    sourceGroup: string;
    homebrew: boolean;
    access: { mode: string; accounts: string[] };
    data: Record<string, unknown>;
  }>;
  folders: Array<{
    id: string;
    kind: 'locations' | 'characters' | 'lore';
    parentId: string | null;
    name: string;
    note: string;
    access: { mode: string; accounts: string[] };
  }>;
  entries: Array<{
    id: string;
    kind: 'deity' | 'location' | 'character' | 'lore';
    folderId: string | null;
    name: string;
    subtitle: string;
    pinned: boolean;
    description: string;
    dmNotes: string;
    access: { mode: string; accounts: string[] };
    meta: Record<string, unknown>;
  }>;
}

async function main() {
  const raw = fs.readFileSync(BUNDLE_PATH, 'utf8');
  const bundle = JSON.parse(raw) as Bundle;

  for (const sp of bundle.spells) {
    await db
      .insert(compendiumSpells)
      .values({
        slug: sp.slug,
        name: sp.name,
        nameEn: sp.nameEn,
        level: sp.level,
        school: sp.school,
        sourceGroup: sp.sourceGroup,
        homebrew: sp.homebrew,
        isCustom: true,
        isOverridden: false,
        isDeleted: false,
        access: sp.access,
        data: sp.data
      })
      .onConflictDoUpdate({
        target: compendiumSpells.slug,
        set: {
          name: sp.name,
          level: sp.level,
          school: sp.school,
          sourceGroup: sp.sourceGroup,
          homebrew: sp.homebrew,
          access: sp.access,
          data: sp.data,
          isDeleted: false,
          updatedAt: new Date()
        }
      });
  }

  // Insert root folders first, then child folders
  const roots = bundle.folders.filter((f) => !f.parentId);
  const children = bundle.folders.filter((f) => Boolean(f.parentId));
  for (const f of [...roots, ...children]) {
    await db
      .insert(loreFolders)
      .values({
        id: f.id,
        kind: f.kind,
        parentId: f.parentId,
        name: f.name,
        note: f.note,
        access: f.access
      })
      .onConflictDoUpdate({
        target: loreFolders.id,
        set: {
          kind: f.kind,
          parentId: f.parentId,
          name: f.name,
          note: f.note,
          access: f.access,
          updatedAt: new Date()
        }
      });
  }

  for (const e of bundle.entries) {
    await db
      .insert(loreEntries)
      .values({
        id: e.id,
        kind: e.kind,
        folderId: e.folderId,
        name: e.name,
        subtitle: e.subtitle,
        pinned: e.pinned,
        description: e.description,
        dmNotes: e.dmNotes,
        access: e.access,
        meta: e.meta
      })
      .onConflictDoUpdate({
        target: loreEntries.id,
        set: {
          kind: e.kind,
          folderId: e.folderId,
          name: e.name,
          subtitle: e.subtitle,
          description: e.description,
          dmNotes: e.dmNotes,
          access: e.access,
          meta: e.meta,
          updatedAt: new Date()
        }
      });
  }

  console.log(
    JSON.stringify({
      imported: {
        spells: bundle.spells.length,
        folders: bundle.folders.length,
        entries: bundle.entries.length
      }
    })
  );
}

try {
  await main();
} finally {
  await sql.end();
}
