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
