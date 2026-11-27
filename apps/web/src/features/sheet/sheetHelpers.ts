import {
  makeSimpleDoc,
  type AbilityKey,
  type CharacterRecord,
  type DerivedSheet,
  type TiptapDoc
} from '@greyhawk/shared';

export type SheetModalState =
  | null
  | { type: 'ac' }
  | { type: 'hp' }
  | { type: 'rest' }
  | { type: 'weapon'; weaponId?: string }
  | { type: 'resource'; resourceId?: string }
  | { type: 'bonuses'; targetFilter?: string }
  | { type: 'spells' }
  | { type: 'feats' }
  | { type: 'richBlock'; blockKey: string }
  | { type: 'importExport' };

export function cycleProfRank(current: boolean | 0 | 1 | 2 | undefined): false | true | 2 {
  if (current === 2) return false;
  if (current === 1 || current === true) return 2;
  return true;
}

export function stepResourceInChar(
  char: CharacterRecord,
  derived: DerivedSheet | null,
  resourceId: string,
  delta: number
): void {
  const res = char.lss.data.resources?.[resourceId];
  if (!res) return;
  const max = derived?.resources?.[resourceId]?.resolvedMax ?? (Number(res.max) || 0);
  const cur = Number(res.current) || 0;
  const next = cur + delta;
  res.current = max > 0 ? Math.max(0, Math.min(max, next)) : Math.max(0, next);
}

export function setTextBlockDoc(
  char: CharacterRecord,
  blockKey: string,
  doc: TiptapDoc
): void {
  if (!char.lss.data.text) char.lss.data.text = {};
  const prev = char.lss.data.text[blockKey] as unknown as { size?: number } | undefined;
  const size = prev && typeof prev.size === 'number' ? prev.size : undefined;
  char.lss.data.text[blockKey] = {
    ...(size !== undefined ? { size } : {}),
    value: { data: doc }
  } as CharacterRecord['lss']['data']['text'][string];
}

export function getTextBlockFontSize(char: CharacterRecord, blockKey: string, fallback = 11): number {
  const entry = char.lss.data.text?.[blockKey] as { size?: number } | undefined;
  const n = Number(entry?.size);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.max(8, Math.min(22, Math.round(n)));
}

export function setTextBlockFontSize(
  char: CharacterRecord,
  blockKey: string,
  nextSize: number
): void {
  if (!char.lss.data.text) char.lss.data.text = {};
  const clamped = Math.max(8, Math.min(22, Math.round(nextSize)));
  const prev = char.lss.data.text[blockKey] ?? makeSimpleDoc('');
  char.lss.data.text[blockKey] = {
    ...prev,
    size: clamped
  } as CharacterRecord['lss']['data']['text'][string];
}

export function toggleSpellSlotPip(
  char: CharacterRecord,
  level: number,
  pipIndex1Based: number,
  isPact: boolean
): void {
  const key = `slots-${level}`;
  const container = isPact ? char.lss.data.spellsPact : char.lss.data.spells;
  const entry = container[key] ?? { value: 0, filled: 0 };
  const currentFilled = Number(entry.filled) || 0;
  entry.filled = currentFilled >= pipIndex1Based ? pipIndex1Based - 1 : pipIndex1Based;
  container[key] = entry;
}

export function stepSpellSlotMax(
  char: CharacterRecord,
  level: number,
  delta: number,
  isPact: boolean
): void {
  const key = `slots-${level}`;
  const container = isPact ? char.lss.data.spellsPact : char.lss.data.spells;
  const entry = container[key] ?? { value: 0, filled: 0 };
  const nextMax = Math.max(0, Math.min(12, (Number(entry.value) || 0) + delta));
  entry.value = nextMax;
  entry.filled = Math.min(nextMax, Number(entry.filled) || 0);
  container[key] = entry;
}

export function toggleDeathSave(
  char: CharacterRecord,
  kind: 'success' | 'fail',
  num: number
): void {
  const vit = char.lss.data.vitality;
  if (kind === 'success') {
    vit.deathSuccesses = Number(vit.deathSuccesses) >= num ? num - 1 : num;
  } else {
    vit.deathFails = Number(vit.deathFails) >= num ? num - 1 : num;
  }
}

export function setAbilityScore(char: CharacterRecord, key: AbilityKey, score: number): void {
  const clamped = Math.max(1, Math.min(30, Math.trunc(score) || 10));
  if (!char.lss.data.stats[key]) {
    char.lss.data.stats[key] = { name: key, score: clamped };
  } else {
    char.lss.data.stats[key].score = clamped;
  }
}
