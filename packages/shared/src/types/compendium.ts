import type { AccessRule } from './auth.js';

export interface MonsterDto {
  id: string;
  name: string;
  nameEn: string;
  cr: string;
  type: string;
  folder: string;
  isHorde: boolean;
  isCustom: boolean;
  isDeleted: boolean;
  data: Record<string, unknown>;
  updatedAt: string;
}

export interface SpellDto {
  slug: string;
  name: string;
  nameEn: string;
  level: number;
  school: string;
  sourceGroup: string;
  homebrew: boolean;
  isCustom: boolean;
  isOverridden: boolean;
  isDeleted: boolean;
  access: AccessRule;
  data: Record<string, unknown>;
  updatedAt: string;
}

export interface FeatDto {
  slug: string;
  name: string;
  nameEn: string;
  hasReq: boolean;
  homebrew: boolean;
  isCustom: boolean;
  isOverridden: boolean;
  isDeleted: boolean;
  access: AccessRule;
  data: Record<string, unknown>;
  updatedAt: string;
}

export interface DeityDto {
  id: string;
  name: string;
  subtitle: string;
  pinned: boolean;
  description: string;
  dmNotes?: string;
  access: AccessRule;
  meta: Record<string, unknown>;
  updatedAt: string;
}

export type CompendiumCategory = 'race' | 'class' | 'background' | 'equipment';

export type ClassSubclassSourceKind = 'official' | 'unofficial' | 'laserllama';

export type ClassContentBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'heading'; level: 3 | 4 | 5; text: string }
  | { type: 'list'; ordered?: boolean; items: string[] }
  | { type: 'table'; caption?: string; headers: string[]; rows: string[][] }
  | { type: 'quote'; text: string }
  | { type: 'details'; summary: string; blocks: ClassContentBlock[] };

export interface ClassProgressionColumn {
  key: string;
  label: string;
  kind: 'level' | 'proficiency' | 'features' | 'resource' | 'spell_slot';
}

export interface ClassProgressionFeatureRef {
  name: string;
  anchorId: string;
  isSubclass?: boolean;
}

export interface ClassProgressionRow {
  level: number;
  cells: Record<string, string>;
  featureRefs: ClassProgressionFeatureRef[];
}

export interface ClassFeatureDto {
  id: string;
  level: number;
  name: string;
  blocks: ClassContentBlock[];
  snippet?: string;
}

export interface ClassSubclassDto {
  id: string;
  name: string;
  nameEn?: string;
  source: string;
  sourceKind: ClassSubclassSourceKind;
  descriptionBlocks: ClassContentBlock[];
  features: ClassFeatureDto[];
}

export interface ClassProficienciesDto {
  armor: string;
  weapons: string;
  tools: string;
  skills: string;
}

export interface ClassCompendiumData {
  schemaVersion: 1;
  source: string;
  isLaserllama: boolean;
  hitDie: string;
  hitDieValue?: number;
  hpAt1stLevel?: string;
  hpAtHigherLevels?: string;
  primaryAbility: string;
  saves: string[];
  proficiencies: ClassProficienciesDto;
  startingEquipment?: string[];
  startingGold?: string;
  quickBuild?: string;
  subclassTitle: string;
  subclassLevels: number[];
  loreBlocks?: ClassContentBlock[];
  progressionTable: {
    columns: ClassProgressionColumn[];
    rows: ClassProgressionRow[];
  };
  features: ClassFeatureDto[];
  subclasses: ClassSubclassDto[];
  description?: string;
}

export function isStructuredClassData(data: unknown): data is ClassCompendiumData {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    obj.schemaVersion === 1 &&
    Array.isArray(obj.features) &&
    typeof obj.progressionTable === 'object' &&
    obj.progressionTable !== null
  );
}

export interface CompendiumEntryDto {
  slug: string;
  category: CompendiumCategory;
  name: string;
  nameEn: string;
  groupName: string;
  subtitle: string;
  sourceGroup: string;
  homebrew: boolean;
  isDeleted: boolean;
  access: AccessRule;
  data: Record<string, unknown>;
  updatedAt: string;
}
