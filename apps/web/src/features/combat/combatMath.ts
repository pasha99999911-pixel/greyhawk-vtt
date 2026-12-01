import type { CombatLogEntry } from '@greyhawk/shared';

export type AbilityKey = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
export type RollMode = 'normal' | 'adv' | 'dis';
export type CombatantSortMode =
  | 'initiative'
  | 'hp-asc'
  | 'hp-desc'
  | 'ac-desc'
  | 'name'
  | 'players-first'
  | 'monsters-first';
export type CombatStatsSortMode = 'damage' | 'heal' | 'taken' | 'name';

export interface AbilityDef {
  key: AbilityKey;
  short: string;
  full: string;
  aliases: string[];
}

export const ABILITY_DEFS: readonly AbilityDef[] = [
  { key: 'str', short: 'СИЛ', full: 'Сила', aliases: ['сил', 'сила', 'str', 'strength'] },
  { key: 'dex', short: 'ЛОВ', full: 'Ловкость', aliases: ['лов', 'ловкость', 'dex', 'dexterity'] },
  { key: 'con', short: 'ТЕЛ', full: 'Телосложение', aliases: ['тел', 'телосложение', 'con', 'constitution'] },
  { key: 'int', short: 'ИНТ', full: 'Интеллект', aliases: ['инт', 'интеллект', 'int', 'intelligence'] },
  { key: 'wis', short: 'МДР', full: 'Мудрость', aliases: ['мдр', 'мудрость', 'wis', 'wisdom'] },
  { key: 'cha', short: 'ХАР', full: 'Харизма', aliases: ['хар', 'харизма', 'cha', 'charisma'] }
] as const;

export interface SkillDef {
  key: string;
  label: string;
  ability: AbilityKey;
  aliases: string[];
}

export const SKILL_DEFS: readonly SkillDef[] = [
  { key: 'acrobatics', label: 'Акробатика', ability: 'dex', aliases: ['акробатика', 'acrobatics'] },
  { key: 'investigation', label: 'Анализ', ability: 'int', aliases: ['анализ', 'расследование', 'investigation'] },
  { key: 'athletics', label: 'Атлетика', ability: 'str', aliases: ['атлетика', 'athletics'] },
  { key: 'perception', label: 'Внимательность', ability: 'wis', aliases: ['внимательность', 'восприятие', 'perception'] },
  { key: 'survival', label: 'Выживание', ability: 'wis', aliases: ['выживание', 'survival'] },
  { key: 'performance', label: 'Выступление', ability: 'cha', aliases: ['выступление', 'performance'] },
  { key: 'intimidation', label: 'Запугивание', ability: 'cha', aliases: ['запугивание', 'intimidation'] },
  { key: 'history', label: 'История', ability: 'int', aliases: ['история', 'history'] },
  { key: 'sleight of hand', label: 'Ловкость рук', ability: 'dex', aliases: ['ловкость рук', 'sleight of hand'] },
  { key: 'arcana', label: 'Магия', ability: 'int', aliases: ['магия', 'arcana'] },
  { key: 'medicine', label: 'Медицина', ability: 'wis', aliases: ['медицина', 'medicine'] },
  { key: 'deception', label: 'Обман', ability: 'cha', aliases: ['обман', 'deception'] },
  { key: 'nature', label: 'Природа', ability: 'int', aliases: ['природа', 'nature'] },
  { key: 'insight', label: 'Проницательность', ability: 'wis', aliases: ['проницательность', 'insight'] },
  { key: 'religion', label: 'Религия', ability: 'int', aliases: ['религия', 'religion'] },
  { key: 'stealth', label: 'Скрытность', ability: 'dex', aliases: ['скрытность', 'stealth'] },
  { key: 'persuasion', label: 'Убеждение', ability: 'cha', aliases: ['убеждение', 'persuasion'] },
  { key: 'animal handling', label: 'Уход за животными', ability: 'wis', aliases: ['уход за животными', 'обращение с животными', 'animal handling'] }
] as const;

export const QUICK_SKILL_KEYS = ['perception', 'stealth', 'athletics', 'acrobatics'] as const;

export interface DamageTypeDef {
  id: string;
  label: string;
  isPhysical?: boolean;
  patterns: RegExp[];
}

export const DAMAGE_TYPES: readonly DamageTypeDef[] = [
  { id: 'none', label: 'Без типа', patterns: [] },
  { id: 'slashing', label: 'Рубящий', isPhysical: true, patterns: [/рубящ/i, /\bslashing\b/i] },
  { id: 'piercing', label: 'Колющий', isPhysical: true, patterns: [/колющ/i, /\bpiercing\b/i] },
  { id: 'bludgeoning', label: 'Дробящий', isPhysical: true, patterns: [/дробящ/i, /\bbludgeoning\b/i] },
  { id: 'fire', label: 'Огонь', patterns: [/огн|огонь/i, /\bfire\b/i] },
  { id: 'cold', label: 'Холод', patterns: [/холод/i, /\bcold\b/i] },
  { id: 'lightning', label: 'Электричество', patterns: [/электр|молни/i, /\blightning\b/i] },
  { id: 'acid', label: 'Кислота', patterns: [/кислот/i, /\bacid\b/i] },
  { id: 'poison', label: 'Яд', patterns: [/(?:^|[^а-яёa-z])яд/i, /\bpoison\b/i] },
  { id: 'thunder', label: 'Звук', patterns: [/звук|гром/i, /\bthunder\b/i] },
  { id: 'necrotic', label: 'Некротический', patterns: [/некрот/i, /\bnecrotic\b/i] },
  { id: 'radiant', label: 'Излучение', patterns: [/излуч/i, /\bradiant\b/i] },
  { id: 'psychic', label: 'Психический', patterns: [/психич/i, /\bpsychic\b/i] },
  { id: 'force', label: 'Силовое поле', patterns: [/силов/i, /\bforce\b/i] }
] as const;

export interface DamageDefenses {
  dr?: string;
  di?: string;
  dv?: string;
  ci?: string;
}

export type DamageMultiplierKind = 'normal' | 'immune' | 'resistant' | 'vulnerable';

export interface AdjustedDamageResult {
  rawAmount: number;
  finalAmount: number;
  kind: DamageMultiplierKind;
  damageTypeLabel: string;
  note: string;
}

function matchesDefenseClause(
  defenseText: string | undefined,
  damageType: DamageTypeDef,
  isMagical: boolean
): boolean {
  if (!defenseText || !defenseText.trim() || damageType.patterns.length === 0) return false;
  const clauses = defenseText.split(';');
  for (const clause of clauses) {
    const matchedType = damageType.patterns.some((re) => re.test(clause));
    if (!matchedType) continue;
    if (damageType.isPhysical && isMagical && /немагическ|nonmagical/i.test(clause)) {
      continue;
    }
    return true;
  }
  return false;
}

export function calculateAdjustedDamage(
  rawAmount: number,
  damageTypeId: string,
  defenses: DamageDefenses | undefined,
  isMagical = false
): AdjustedDamageResult {
  const safeRaw = Math.max(0, Math.floor(Number.isFinite(rawAmount) ? rawAmount : 0));
  const def = DAMAGE_TYPES.find((d) => d.id === damageTypeId) ?? DAMAGE_TYPES[0];
  if (def.id === 'none' || !defenses) {
    return {
      rawAmount: safeRaw,
      finalAmount: safeRaw,
      kind: 'normal',
      damageTypeLabel: def.label,
      note: ''
    };
  }

  const isImmune = matchesDefenseClause(defenses.di, def, isMagical);
  if (isImmune) {
    return {
      rawAmount: safeRaw,
      finalAmount: 0,
      kind: 'immune',
      damageTypeLabel: def.label,
      note: `${def.label}: Иммунитет (×0)`
    };
  }

  const isResistant = matchesDefenseClause(defenses.dr, def, isMagical);
  const isVulnerable = matchesDefenseClause(defenses.dv, def, isMagical);

  if (isResistant && !isVulnerable) {
    const halved = Math.floor(safeRaw / 2);
    return {
      rawAmount: safeRaw,
      finalAmount: halved,
      kind: 'resistant',
      damageTypeLabel: def.label,
      note: `${def.label}: ${safeRaw} → ${halved} (Сопротивление ÷2)`
    };
  }

  if (isVulnerable && !isResistant) {
    const doubled = safeRaw * 2;
    return {
      rawAmount: safeRaw,
      finalAmount: doubled,
      kind: 'vulnerable',
      damageTypeLabel: def.label,
      note: `${def.label}: ${safeRaw} → ${doubled} (Уязвимость ×2)`
    };
  }

  return {
    rawAmount: safeRaw,
    finalAmount: safeRaw,
    kind: 'normal',
    damageTypeLabel: def.label,
    note: def.label
  };
}

export function abilityMod(score: unknown): number {
  const num = Number(score);
  if (!Number.isFinite(num)) return 0;
  return Math.floor((num - 10) / 2);
}

export function formatSignedMod(mod: number): string {
  const safe = Math.trunc(Number.isFinite(mod) ? mod : 0);
  return safe >= 0 ? `+${safe}` : `${safe}`;
}

export function buildD20Formula(modifier: number, mode: RollMode = 'normal'): string {
  const base = mode === 'adv' ? '2d20kh1' : mode === 'dis' ? '2d20kl1' : '1d20';
  const safe = Math.trunc(Number.isFinite(modifier) ? modifier : 0);
  if (safe === 0) return base;
  return `${base}${safe > 0 ? `+${safe}` : safe}`;
}

export interface ParsedCheckBonus {
  bonus: number;
  proficient: boolean;
}

export function parseMonsterSaves(
  rawSaves: unknown,
  stats: Record<string, unknown> = {}
): Record<AbilityKey, ParsedCheckBonus> {
  const out = {} as Record<AbilityKey, ParsedCheckBonus>;
  for (const ab of ABILITY_DEFS) {
    out[ab.key] = { bonus: abilityMod(stats[ab.key] ?? 10), proficient: false };
  }

  const text = typeof rawSaves === 'string' ? rawSaves : '';
  if (!text.trim()) return out;

  const parts = text.split(/[,;]+/);
  for (const part of parts) {
    const match = /([\p{L}\s]+?)\s*([+\-−–]?\s*\d+)/u.exec(part.trim());
    if (!match) continue;
    const rawName = match[1].trim().toLowerCase();
    const val = Number(match[2].replace(/\s+/g, '').replace(/[−–]/g, '-'));
    if (!Number.isFinite(val)) continue;
    const ab = ABILITY_DEFS.find((item) => item.aliases.some((al) => rawName === al || rawName.startsWith(al)));
    if (ab) {
      out[ab.key] = { bonus: val, proficient: true };
    }
  }
  return out;
}

export function parseMonsterSkills(
  rawSkills: unknown,
  stats: Record<string, unknown> = {}
): Record<string, ParsedCheckBonus> {
  const out: Record<string, ParsedCheckBonus> = {};
  for (const sk of SKILL_DEFS) {
    out[sk.key] = { bonus: abilityMod(stats[sk.ability] ?? 10), proficient: false };
  }

  const text = typeof rawSkills === 'string' ? rawSkills : '';
  if (!text.trim()) return out;

  const parts = text.split(/[,;]+/);
  for (const part of parts) {
    const match = /([\p{L}\s]+?)\s*([+\-−–]?\s*\d+)/u.exec(part.trim());
    if (!match) continue;
    const rawName = match[1].trim().toLowerCase();
    const val = Number(match[2].replace(/\s+/g, '').replace(/[−–]/g, '-'));
    if (!Number.isFinite(val)) continue;
    const sk = SKILL_DEFS.find((item) => item.aliases.some((al) => rawName === al || rawName.includes(al)));
    if (sk) {
      out[sk.key] = { bonus: val, proficient: true };
    }
  }
  return out;
}

export interface SortableCombatant {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  ac: number;
  initiative: number;
  isPlayer?: boolean;
}

export function sortCombatants<T extends SortableCombatant>(
  list: readonly T[],
  mode: CombatantSortMode,
  resolveStats?: (item: T) => { hp: number; maxHp: number; ac: number }
): T[] {
  const get = (item: T) => resolveStats ? resolveStats(item) : { hp: item.hp, maxHp: item.maxHp, ac: item.ac };
  return [...list].sort((a, b) => {
    const sa = get(a);
    const sb = get(b);
    switch (mode) {
      case 'hp-asc':
        return sa.hp - sb.hp || (b.initiative ?? 0) - (a.initiative ?? 0);
      case 'hp-desc':
        return sb.hp - sa.hp || (b.initiative ?? 0) - (a.initiative ?? 0);
      case 'ac-desc':
        return sb.ac - sa.ac || (b.initiative ?? 0) - (a.initiative ?? 0);
      case 'name':
        return a.name.localeCompare(b.name, 'ru');
      case 'players-first':
        return Number(Boolean(b.isPlayer)) - Number(Boolean(a.isPlayer)) || (b.initiative ?? 0) - (a.initiative ?? 0);
      case 'monsters-first':
        return Number(Boolean(a.isPlayer)) - Number(Boolean(b.isPlayer)) || (b.initiative ?? 0) - (a.initiative ?? 0);
      case 'initiative':
      default:
        return (b.initiative ?? 0) - (a.initiative ?? 0) || a.name.localeCompare(b.name, 'ru');
    }
  });
}

export interface CombatActorStats {
  actorName: string;
  actorIsPlayer: boolean;
  damageDealt: number;
  healingDone: number;
  damageTaken: number;
  hitsCount: number;
  healsCount: number;
}

export function aggregateCombatStats(log: readonly CombatLogEntry[]): CombatActorStats[] {
  const map = new Map<string, CombatActorStats>();

  const ensure = (name: string, isPlayer = false): CombatActorStats => {
    const clean = name.trim() || 'Неизвестно';
    const existing = map.get(clean);
    if (existing) {
      if (isPlayer) existing.actorIsPlayer = true;
      return existing;
    }
    const created: CombatActorStats = {
      actorName: clean,
      actorIsPlayer: isPlayer,
      damageDealt: 0,
      healingDone: 0,
      damageTaken: 0,
      hitsCount: 0,
      healsCount: 0
    };
    map.set(clean, created);
    return created;
  };

  for (const entry of log) {
    const amt = Math.max(0, Number(entry.amount) || 0);
    if (entry.type === 'damage' && amt > 0) {
      const actor = ensure(entry.actorName, Boolean(entry.actorIsPlayer));
      actor.damageDealt += amt;
      actor.hitsCount += 1;
      if (entry.targetName) {
        const target = ensure(entry.targetName, false);
        target.damageTaken += amt;
      }
    } else if (entry.type === 'heal' && amt > 0) {
      const actor = ensure(entry.actorName, Boolean(entry.actorIsPlayer));
      actor.healingDone += amt;
      actor.healsCount += 1;
    }
  }

  return Array.from(map.values());
}

export function sortCombatStats(stats: readonly CombatActorStats[], mode: CombatStatsSortMode): CombatActorStats[] {
  return [...stats].sort((a, b) => {
    switch (mode) {
      case 'heal':
        return b.healingDone - a.healingDone || b.damageDealt - a.damageDealt || a.actorName.localeCompare(b.actorName, 'ru');
      case 'taken':
        return b.damageTaken - a.damageTaken || b.damageDealt - a.damageDealt || a.actorName.localeCompare(b.actorName, 'ru');
      case 'name':
        return a.actorName.localeCompare(b.actorName, 'ru');
      case 'damage':
      default:
        return b.damageDealt - a.damageDealt || b.healingDone - a.healingDone || a.actorName.localeCompare(b.actorName, 'ru');
    }
  });
}
