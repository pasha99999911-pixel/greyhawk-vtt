import fs from 'node:fs';
import { db, sql } from '../db/index.js';
import { compendiumEntries } from '../db/schema.js';

const BUNDLE_PATH =
  process.argv[2] ||
  String.raw`C:\Users\Павел\.gemini\antigravity\brain\44d28197-712c-4a8f-bca2-2d5705d79048\scratch\mechanics_bundle.json`;

interface MechBundle {
  entries: Array<{
    slug: string;
    category: 'race' | 'class' | 'background' | 'equipment';
    name: string;
    nameEn: string;
    groupName: string;
    subtitle: string;
    sourceGroup: string;
    homebrew: boolean;
    access: { mode: string; accounts: string[] };
    data: Record<string, unknown>;
  }>;
}

async function main() {
  const raw = fs.readFileSync(BUNDLE_PATH, 'utf8');
  const bundle = JSON.parse(raw) as MechBundle;

  for (const e of bundle.entries) {
    await db
      .insert(compendiumEntries)
      .values({
        slug: e.slug,
        category: e.category,
        name: e.name,
        nameEn: e.nameEn,
        groupName: e.groupName,
        subtitle: e.subtitle,
        sourceGroup: e.sourceGroup,
        homebrew: e.homebrew,
        isDeleted: false,
        access: e.access,
        data: e.data
      })
      .onConflictDoUpdate({
        target: compendiumEntries.slug,
        set: {
          category: e.category,
          name: e.name,
          groupName: e.groupName,
          subtitle: e.subtitle,
          sourceGroup: e.sourceGroup,
          homebrew: e.homebrew,
          isDeleted: false,
          access: e.access,
          data: e.data,
          updatedAt: new Date()
        }
      });
  }

  console.log(JSON.stringify({ importedMechanics: bundle.entries.length }));
}

try {
  await main();
} finally {
  await sql.end();
}
