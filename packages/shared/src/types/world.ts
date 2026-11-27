import type { AccessRule } from './auth.js';

export interface WorldStateDto {
  id: string;
  worldSeed: number;
  currentMinute: number;
  extraSeconds: number;
  syncRoundTime: boolean;
  activeRegionId: string;
  weatherRegions: Record<string, unknown>;
  weatherOverrides: Record<string, unknown>;
  calendarNotes: Record<string, unknown>;
  customPhrases: string[];
  updatedAt: string;
}

export interface MapMarker {
  id: string;
  name: string;
  lat?: number;
  lng?: number;
  x?: number;
  y?: number;
  icon?: string;
  color?: string;
  description?: string;
  access?: AccessRule;
  visibleToPlayers?: boolean;
  secret?: boolean;
  [key: string]: unknown;
}

export interface MapRoute {
  id: string;
  name?: string;
  points: unknown[];
  color?: string;
  access?: AccessRule;
  visibleToPlayers?: boolean;
  secret?: boolean;
  [key: string]: unknown;
}

export interface MapRegion {
  id: string;
  name: string;
  points?: unknown[];
  color?: string;
  description?: string;
  dmNotes?: string;
  access?: AccessRule;
  visibleToPlayers?: boolean;
  secret?: boolean;
  [key: string]: unknown;
}

export interface MapStateDto {
  id: string;
  milesPerHex30: number;
  partyPos: Record<string, unknown>;
  markers: MapMarker[];
  routes: MapRoute[];
  regions: MapRegion[];
  updatedAt: string;
}

export interface LoreFolderDto {
  id: string;
  kind: 'locations' | 'characters' | 'lore';
  parentId: string | null;
  name: string;
  note: string;
  access: AccessRule;
  updatedAt: string;
}

export interface LoreEntryDto {
  id: string;
  kind: 'deity' | 'location' | 'character' | 'lore';
  folderId: string | null;
  name: string;
  subtitle: string;
  pinned: boolean;
  description: string;
  dmNotes?: string;
  access: AccessRule;
  meta: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface PartyStateDto {
  id: string;
  partyName: string;
  coins: Record<string, number>;
  inventory: unknown[];
  chronicle: unknown[];
  updatedAt: string;
}

export interface DmNoteDto {
  id: string;
  category: string;
  status: string;
  title: string;
  playerName: string;
  body: string;
  dmResult: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DiceLogEntry {
  id: string;
  formula: string;
  total: number;
  rolls: number[];
  modifier: number;
  label?: string;
  rollerName: string;
  rollerId: string | null;
  role: 'dm' | 'player' | 'guest';
  secret?: boolean;
  createdAt: string;
}

export interface CombatStateDto {
  id: string;
  round: number;
  activeTurnIdx: number;
  combatants: unknown[];
  diceLog: DiceLogEntry[];
  updatedAt: string;
}
