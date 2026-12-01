import type { CompendiumEntryDto, DiceLogEntry, FeatDto, MonsterDto, SpellDto } from '@greyhawk/shared';
import { apiFetch } from './api';

export interface MonstersListResponse {
  items: MonsterDto[];
  total: number;
  limit: number;
  offset: number;
  folders: string[];
}

export interface SpellsListResponse {
  items: SpellDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface FeatsListResponse {
  items: FeatDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface CompendiumEntriesListResponse {
  items: CompendiumEntryDto[];
  total: number;
  limit: number;
  offset: number;
  groups: string[];
}

export async function rollDiceViaApi(formula: string, label?: string, secret = false): Promise<DiceLogEntry> {
  const res = await apiFetch<{ ok: boolean; entry: DiceLogEntry }>('/api/combat/roll', {
    method: 'POST',
    body: JSON.stringify({ formula, label, secret })
  });
  return res.entry;
}

export function buildQueryString(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    sp.set(k, String(v));
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}
