import type { CharacterRecord, SheetEdition } from '@greyhawk/shared';

export interface ClassicBlockDef {
  id: string;
  page: 1 | 2 | 3 | 4;
  defaultTitle: string;
  /** Optional edition-specific default title (when 2014 differs from 2024). */
  defaultTitle2014?: string;
  /** Optional descriptive label shown in the settings modal (e.g. for Notes 1..6). */
  settingsLabel?: string;
  /** Whether the block title can be renamed (default: true). */
  renamable?: boolean;
}

export const CLASSIC_BLOCKS: readonly ClassicBlockDef[] = [
  // Page 1
  {
    id: 'prof',
    page: 1,
    defaultTitle: 'ВЛАДЕНИЕ ИНСТРУМЕНТАМИ И ЯЗЫКАМИ',
    settingsLabel: 'Владения (доспехи, оружие, инструменты, языки)'
  },
  {
    id: 'weapons',
    page: 1,
    defaultTitle: 'ОРУЖИЕ И БОЕВЫЕ ЗАГОВОРЫ'
  },
  {
    id: 'traits',
    page: 1,
    defaultTitle: 'УМЕНИЯ И СПОСОБНОСТИ'
  },
  {
    id: 'attacks',
    page: 1,
    defaultTitle: 'АТАКИ И ЗАКЛИНАНИЯ'
  },
  {
    id: 'feats',
    page: 1,
    defaultTitle: 'ЧЕРТЫ'
  },

  // Page 2
  {
    id: 'portrait',
    page: 2,
    defaultTitle: 'ПОРТРЕТ'
  },
  {
    id: 'quests',
    page: 2,
    defaultTitle: 'ЦЕЛИ И ЗАДАЧИ'
  },
  {
    id: 'allies',
    page: 2,
    defaultTitle: 'СОЮЗНИКИ И ОРГАНИЗАЦИИ'
  },
  {
    id: 'features',
    page: 2,
    defaultTitle: 'ДОПОЛНИТЕЛЬНЫЕ СПОСОБНОСТИ И УМЕНИЯ'
  },
  {
    id: 'items',
    page: 2,
    defaultTitle: 'СОКРОВИЩА'
  },

  // Page 3
  {
    id: 'notes-1',
    page: 3,
    defaultTitle: 'ЗАМЕТКИ',
    settingsLabel: 'Заметки 1 (левая верхняя)'
  },
  {
    id: 'notes-2',
    page: 3,
    defaultTitle: 'ЗАМЕТКИ',
    settingsLabel: 'Заметки 2 (левая средняя)'
  },
  {
    id: 'notes-3',
    page: 3,
    defaultTitle: 'ЗАМЕТКИ',
    settingsLabel: 'Заметки 3 (левая нижняя)'
  },
  {
    id: 'notes-4',
    page: 3,
    defaultTitle: 'ЗАМЕТКИ',
    settingsLabel: 'Заметки 4 (правая верхняя)'
  },
  {
    id: 'notes-5',
    page: 3,
    defaultTitle: 'ЗАМЕТКИ',
    settingsLabel: 'Заметки 5 (правая средняя)'
  },
  {
    id: 'notes-6',
    page: 3,
    defaultTitle: 'ЗАМЕТКИ',
    settingsLabel: 'Заметки 6 (правая нижняя)'
  },

  // Page 4
  {
    id: 'spellcasting',
    page: 4,
    defaultTitle: 'МАГИЯ, ЯЧЕЙКИ И ПЕРЕМЕЩЕНИЕ',
    renamable: false
  },
  {
    id: 'spells',
    page: 4,
    defaultTitle: 'ЗАКЛИНАНИЯ И ЗАГОВОРЫ'
  },
  {
    id: 'appearance',
    page: 4,
    defaultTitle: 'ВНЕШНОСТЬ'
  },
  {
    id: 'personality',
    page: 4,
    defaultTitle: 'ПРЕДЫСТОРИЯ И ЛИЧНЫЕ КАЧЕСТВА',
    defaultTitle2014: 'ЧЕРТЫ ХАРАКТЕРА'
  },
  {
    id: 'equipment',
    page: 4,
    defaultTitle: 'СНАРЯЖЕНИЕ'
  }
] as const;

export function getClassicBlockDefaultTitle(
  block: ClassicBlockDef,
  edition: SheetEdition = '2024'
): string {
  if (edition === '2014' && block.defaultTitle2014) {
    return block.defaultTitle2014;
  }
  return block.defaultTitle;
}

export function getClassicBlocksByPage(page: 1 | 2 | 3 | 4): ClassicBlockDef[] {
  return CLASSIC_BLOCKS.filter((b) => b.page === page);
}

export function isClassicBlockHidden(char: CharacterRecord, id: string): boolean {
  const hidden = char.lss.data.classicLayout?.hiddenBlocks;
  return Array.isArray(hidden) && hidden.includes(id);
}

export function getClassicBlockTitle(
  char: CharacterRecord,
  id: string,
  fallback: string
): string {
  const raw = char.lss.data.classicLayout?.customTitles?.[id];
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return raw.trim();
  }
  return fallback;
}

function cleanupClassicLayout(char: CharacterRecord): void {
  const layout = char.lss.data.classicLayout;
  if (!layout) return;
  const hasHidden = Array.isArray(layout.hiddenBlocks) && layout.hiddenBlocks.length > 0;
  const hasTitles =
    Boolean(layout.customTitles) && Object.keys(layout.customTitles ?? {}).length > 0;
  if (!hasHidden) {
    delete layout.hiddenBlocks;
  }
  if (!hasTitles) {
    delete layout.customTitles;
  }
  if (!hasHidden && !hasTitles) {
    delete char.lss.data.classicLayout;
  }
}

export function toggleClassicBlock(char: CharacterRecord, id: string): boolean {
  if (!char.lss.data.classicLayout) {
    char.lss.data.classicLayout = {};
  }
  const hidden = Array.isArray(char.lss.data.classicLayout.hiddenBlocks)
    ? [...char.lss.data.classicLayout.hiddenBlocks]
    : [];
  const idx = hidden.indexOf(id);
  let nowHidden: boolean;
  if (idx >= 0) {
    hidden.splice(idx, 1);
    nowHidden = false;
  } else {
    hidden.push(id);
    nowHidden = true;
  }
  char.lss.data.classicLayout.hiddenBlocks = hidden;
  cleanupClassicLayout(char);
  return nowHidden;
}

export function setClassicBlockTitle(char: CharacterRecord, id: string, title: string): void {
  const trimmed = title.trim();
  if (!trimmed) {
    if (char.lss.data.classicLayout?.customTitles) {
      delete char.lss.data.classicLayout.customTitles[id];
      cleanupClassicLayout(char);
    }
    return;
  }
  if (!char.lss.data.classicLayout) {
    char.lss.data.classicLayout = {};
  }
  if (!char.lss.data.classicLayout.customTitles) {
    char.lss.data.classicLayout.customTitles = {};
  }
  char.lss.data.classicLayout.customTitles[id] = trimmed;
}

export function resetClassicLayout(char: CharacterRecord): void {
  delete char.lss.data.classicLayout;
}
