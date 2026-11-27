import type {
  AbilityCode,
  AbilityKey,
  AppliedLayersResult,
  BonusLayerEntry,
  BonusMode,
  CharacterRecord,
  CustomSpellEntry,
  DerivedResource,
  DerivedSave,
  DerivedSheet,
  DerivedSkill,
  DerivedSpellSlot,
  DerivedStat,
  DerivedWeapon,
  DisabledBlocks,
  FormulaContext,
  LssCharacterDoc,
  LssInnerData,
  RollState,
  ScalarField,
  SheetAttunement,
  SheetBonus,
  SheetEdition,
  SheetSaveEntry,
  SheetSkillEntry,
  SheetStatEntry,
  SheetSummary,
  SheetVitality,
  SheetWeapon,
  SpellCardItem,
  TextBlockEntry,
  TiptapDoc,
  TiptapNode
} from '../types/sheet.js';
import { parseDiceSegments } from './dice.js';
import { LSS_SPELL_SLUGS } from './spell-slugs.js';

export { parseDiceSegments };

export interface AbilityMeta {
  key: AbilityKey;
  code: AbilityCode;
  label: string;
  short: string;
}

export interface SkillMeta {
  key: string;
  label: string;
  baseStat: AbilityKey;
}

export interface ConditionMeta {
  key: string;
  label: string;
  desc: string;
}

export interface SizeMeta {
  key: string;
  label: string;
  carryMult: number;
}

export interface CoinMeta {
  key: 'cp' | 'sp' | 'ep' | 'gp' | 'pp';
  short: string;
  label: string;
  gpRate: number;
}

export const ABILITIES: readonly AbilityMeta[] = [
  { key: 'str', code: 'STR', label: 'Сила', short: 'СИЛ' },
  { key: 'dex', code: 'DEX', label: 'Ловкость', short: 'ЛОВ' },
  { key: 'con', code: 'CON', label: 'Телосложение', short: 'ТЕЛ' },
  { key: 'int', code: 'INT', label: 'Интеллект', short: 'ИНТ' },
  { key: 'wis', code: 'WIS', label: 'Мудрость', short: 'МДР' },
  { key: 'cha', code: 'CHA', label: 'Харизма', short: 'ХАР' }
];

export const SKILLS_ALPHA_ORDER: readonly SkillMeta[] = [
  { key: 'acrobatics', label: 'Акробатика', baseStat: 'dex' },
  { key: 'investigation', label: 'Анализ', baseStat: 'int' },
  { key: 'athletics', label: 'Атлетика', baseStat: 'str' },
  { key: 'perception', label: 'Восприятие', baseStat: 'wis' },
  { key: 'survival', label: 'Выживание', baseStat: 'wis' },
  { key: 'performance', label: 'Выступление', baseStat: 'cha' },
  { key: 'intimidation', label: 'Запугивание', baseStat: 'cha' },
  { key: 'history', label: 'История', baseStat: 'int' },
  { key: 'sleight of hand', label: 'Ловкость рук', baseStat: 'dex' },
  { key: 'arcana', label: 'Магия', baseStat: 'int' },
  { key: 'medicine', label: 'Медицина', baseStat: 'wis' },
  { key: 'deception', label: 'Обман', baseStat: 'cha' },
  { key: 'nature', label: 'Природа', baseStat: 'int' },
  { key: 'insight', label: 'Проницательность', baseStat: 'wis' },
  { key: 'religion', label: 'Религия', baseStat: 'int' },
  { key: 'stealth', label: 'Скрытность', baseStat: 'dex' },
  { key: 'persuasion', label: 'Убеждение', baseStat: 'cha' },
  { key: 'animal handling', label: 'Уход за животными', baseStat: 'wis' }
];

export const SKILL_BY_KEY = new Map<string, SkillMeta>(
  SKILLS_ALPHA_ORDER.map((s) => [s.key, s])
);

export const CONDITIONS_LIST: readonly ConditionMeta[] = [
  { key: 'unconscious', label: 'Бессознательный', desc: 'Недееспособен, не двигается и не говорит, падает ничком; автопровал спасбросков СИЛ/ЛОВ, атаки по вам с преимуществом и критом в пределах 5 фт.' },
  { key: 'frightened', label: 'Испуганный', desc: 'Помеха проверкам характеристик и броскам атаки, пока источник страха в поле зрения; нельзя добровольно приближаться к нему.' },
  { key: 'invisible', label: 'Невидимый', desc: 'Невозможно увидеть без магии/особых чувств. Ваши атаки с преимуществом, атаки по вам с помехой.' },
  { key: 'incapacitated', label: 'Недееспособный', desc: 'Не может совершать действия, бонусные действия (в 2024) и реакции.' },
  { key: 'deafened', label: 'Оглохший', desc: 'Не слышит и автоматически проваливает проверки, зависящие от слуха.' },
  { key: 'petrified', label: 'Окаменевший', desc: 'Превращён в камень (вес x10), недееспособен, сопротивление всему урону, иммунитет к яду и болезням.' },
  { key: 'restrained', label: 'Опутанный', desc: 'Скорость равна 0; атаки по вам с преимуществом, ваши атаки и спасброски ЛОВ с помехой.' },
  { key: 'blinded', label: 'Ослеплённый', desc: 'Не видит и проваливает проверки зрения; атаки по вам с преимуществом, ваши атаки с помехой.' },
  { key: 'poisoned', label: 'Отравленный', desc: 'Помеха броскам атаки и проверкам характеристик.' },
  { key: 'charmed', label: 'Очарованный', desc: 'Не может атаковать очаровавшего; очаровавший имеет преимущество на социальные проверки с вами.' },
  { key: 'stunned', label: 'Ошеломлённый', desc: 'Недееспособен, не может двигаться, автопровал спасбросков СИЛ/ЛОВ, атаки по вам с преимуществом.' },
  { key: 'paralyzed', label: 'Парализованный', desc: 'Недееспособен, не двигается и не говорит; автопровал спасбросков СИЛ/ЛОВ; атаки с преимуществом и критом в 5 фт.' },
  { key: 'prone', label: 'Сбитый с ног', desc: 'Ползёт или встаёт за полскорости; ваши атаки с помехой; атаки в 5 фт по вам с преимуществом, дальше — с помехой.' },
  { key: 'grappled', label: 'Схваченный', desc: 'Скорость становится 0 (в 2024: также помеха атакам не по схватившему).' }
];

export const CONDITION_ALIASES = new Map<string, string>();
for (const c of CONDITIONS_LIST) {
  CONDITION_ALIASES.set(c.key, c.key);
  CONDITION_ALIASES.set(c.label.toLowerCase(), c.key);
}
CONDITION_ALIASES.set('бессознательное', 'unconscious');
CONDITION_ALIASES.set('испуг', 'frightened');
CONDITION_ALIASES.set('невидимость', 'invisible');
CONDITION_ALIASES.set('недееспособность', 'incapacitated');
CONDITION_ALIASES.set('оглохшее', 'deafened');
CONDITION_ALIASES.set('глухота', 'deafened');
CONDITION_ALIASES.set('окаменение', 'petrified');
CONDITION_ALIASES.set('опутанное', 'restrained');
CONDITION_ALIASES.set('ослепление', 'blinded');
CONDITION_ALIASES.set('отравление', 'poisoned');
CONDITION_ALIASES.set('очарование', 'charmed');
CONDITION_ALIASES.set('ошеломление', 'stunned');
CONDITION_ALIASES.set('паралич', 'paralyzed');
CONDITION_ALIASES.set('лежит ничком', 'prone');
CONDITION_ALIASES.set('захват', 'grappled');

export const SIZES_LIST: readonly SizeMeta[] = [
  { key: 'tiny', label: 'Крошечный', carryMult: 0.5 },
  { key: 'small', label: 'Маленький', carryMult: 1 },
  { key: 'medium', label: 'Средний', carryMult: 1 },
  { key: 'large', label: 'Большой', carryMult: 2 },
  { key: 'huge', label: 'Огромный', carryMult: 4 },
  { key: 'gargantuan', label: 'Громадный', carryMult: 8 }
];

export const COINS_META: readonly CoinMeta[] = [
  { key: 'cp', short: 'мм', label: 'Медь (мм)', gpRate: 0.01 },
  { key: 'sp', short: 'см', label: 'Серебро (см)', gpRate: 0.1 },
  { key: 'ep', short: 'эм', label: 'Электрум (эм)', gpRate: 0.5 },
  { key: 'gp', short: 'зм', label: 'Золото (зм)', gpRate: 1 },
  { key: 'pp', short: 'пм', label: 'Платина (пм)', gpRate: 10 }
];

export const HIT_DICE_OPTIONS = ['d4', 'd6', 'd8', 'd10', 'd12'] as const;

export const TEXT_BLOCKS_META: Record<string, { label: string; label2014?: string; hint: string }> = {
  traits: { label: 'Умения и способности', hint: 'Классовые умения, расовые особенности и таланты' },
  attacks: { label: 'Атаки и заклинания', hint: 'Боевые приёмы, особые атаки, заметки по урону' },
  feats: { label: 'Черты', hint: 'Черты персонажа (можно добавлять из справочника черт)' },
  equipment: { label: 'Снаряжение', hint: 'Доспехи, рюкзак, расходники, инструменты' },
  prof: { label: 'Владение инструментами и языками', hint: 'Инструменты, наборы, языки, особые владения' },
  appearance: { label: 'Внешность', hint: 'Описание внешности и особые приметы' },
  personality: { label: 'Предыстория и личные качества', label2014: 'Черты характера', hint: 'Характер, привычки и мотивация' },
  ideals: { label: 'Идеалы', hint: 'Убеждения и ценности персонажа' },
  bonds: { label: 'Привязанности', hint: 'Люди, места и клятвы' },
  flaws: { label: 'Слабости', hint: 'Уязвимости, пороки, страхи' },
  background: { label: 'История персонажа', hint: 'Квента, прошлое и поворотные события' },
  allies: { label: 'Союзники и организации', hint: 'Фракции, контакты, покровители' },
  quests: { label: 'Цели и задачи', hint: 'Личные квесты и текущие поручения' },
  features: { label: 'Дополнительные способности и умения', hint: 'Благословения, дары, дополнительные заметки' },
  items: { label: 'Сокровища', hint: 'Реликвии, ценности, драгоценности' },
  'notes-1': { label: 'Заметки 1', hint: 'Свободные заметки' },
  'notes-2': { label: 'Заметки 2', hint: 'Свободные заметки' },
  'notes-3': { label: 'Заметки 3', hint: 'Свободные заметки' },
  'notes-4': { label: 'Заметки 4', hint: 'Свободные заметки' },
  'notes-5': { label: 'Заметки 5', hint: 'Свободные заметки' },
  'notes-6': { label: 'Заметки 6', hint: 'Свободные заметки' }
};

export const BONUS_TARGETS: Array<{ key: string; label: string }> = [
  { key: 'ac', label: 'Класс Защиты (КД)' },
  { key: 'shield', label: 'Бонус щита' },
  { key: 'hp.max', label: 'Максимум хитов' },
  { key: 'initiative', label: 'Инициатива' },
  { key: 'speed.walk', label: 'Скорость (ходьба)' },
  { key: 'attack.all', label: 'Все броски атаки оружием' },
  { key: 'damage.weapon', label: 'Урон оружием' },
  { key: 'check.all', label: 'Все проверки характеристик' },
  { key: 'save.all', label: 'Все спасброски' },
  { key: 'spellDC', label: 'Сложность спасброска заклинаний' },
  { key: 'spellAttack', label: 'Бонус атаки заклинанием' },
  { key: 'passive.perception', label: 'Пассивное Восприятие' },
  { key: 'passive.insight', label: 'Пассивная Проницательность' },
  { key: 'passive.investigation', label: 'Пассивный Анализ' }
];
for (const a of ABILITIES) {
  BONUS_TARGETS.push({ key: `stat.${a.key}.score`, label: `Характеристика: ${a.label}` });
  BONUS_TARGETS.push({ key: `save.${a.key}`, label: `Спасбросок: ${a.label}` });
  BONUS_TARGETS.push({ key: `stat.${a.key}.check`, label: `Проверки: ${a.label}` });
  BONUS_TARGETS.push({ key: `stat.${a.key}.attack`, label: `Атаки от: ${a.label}` });
  BONUS_TARGETS.push({ key: `stat.${a.key}.damage`, label: `Урон от: ${a.label}` });
}
for (const sk of SKILLS_ALPHA_ORDER) {
  BONUS_TARGETS.push({ key: `skill.${sk.key}`, label: `Навык: ${sk.label}` });
}
for (let lvl = 1; lvl <= 9; lvl++) {
  BONUS_TARGETS.push({ key: `spellSlot.${lvl}`, label: `Ячейки заклинаний (${lvl} ур.)` });
  BONUS_TARGETS.push({ key: `pactSlot.${lvl}`, label: `Ячейки договора (${lvl} ур.)` });
}

const SRD_EN_ALIASES: Record<string, string> = {
  'arcane hand': 'bigby s hand',
  'arcane sword': 'mordenkainen s sword',
  'arcanist s magic aura': 'nystul s magic aura',
  'acid arrow': 'melf s acid arrow',
  'black tentacles': 'evard s black tentacles',
  'faithful hound': 'mordenkainen s faithful hound',
  'floating disk': 'tenser s floating disk',
  'freezing sphere': 'otiluke s freezing sphere',
  'hideous laughter': 'tasha s hideous laughter',
  'instant summons': 'drawmij s instant summons',
  'irresistible dance': 'otto s irresistible dance',
  'magnificent mansion': 'mordenkainen s magnificent mansion',
  'private sanctum': 'mordenkainen s private sanctum',
  'resilient sphere': 'otiluke s resilient sphere',
  'secret chest': 'leomund s secret chest',
  'telepathic bond': 'rary s telepathic bond',
  'tiny hut': 'leomund s tiny hut'
};

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function makeId(prefix = 'id'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function cloneDeep<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

export function formatSigned(val: number): string {
  const n = Math.trunc(Number(val) || 0);
  return n >= 0 ? `+${n}` : `${n}`;
}

export function abilityMod(score: number): number {
  const n = Number(score);
  return Math.floor(((Number.isFinite(n) ? n : 10) - 10) / 2);
}

export function defaultDisabledBlocks(): DisabledBlocks {
  return {
    'info-left': [],
    'info-right': [],
    'subinfo-left': [],
    'subinfo-right': [],
    'notes-left': [],
    'notes-right': []
  };
}

export function normalizeDisabledBlocks(raw: unknown): DisabledBlocks {
  const base = defaultDisabledBlocks();
  if (!isRecord(raw)) return base;
  const out: DisabledBlocks = { ...base };
  for (const [key, val] of Object.entries(raw)) {
    if (Array.isArray(val)) {
      out[key] = [...new Set(val.map(String).filter(Boolean))];
    }
  }
  return out;
}

export function makeSimpleDoc(plainText = ''): TextBlockEntry {
  const lines = String(plainText || '').split(/\r?\n/);
  const content: TiptapNode[] = lines.map((line) =>
    line.length
      ? { type: 'paragraph', content: [{ type: 'text', text: line }] }
      : { type: 'paragraph' }
  );
  return { value: { data: { type: 'doc', content } } };
}

export interface CreateBlankOptions {
  id?: string;
  name?: string;
  charClass?: string;
  level?: number;
  playerName?: string;
  edition?: SheetEdition;
}

export function createBlankCharacter(opts: CreateBlankOptions = {}): CharacterRecord {
  const edition: SheetEdition = opts.edition === '2024' ? '2024' : '2014';

  const skills: Record<string, SheetSkillEntry> = {};
  for (const sk of SKILLS_ALPHA_ORDER) {
    skills[sk.key] = { name: sk.key, baseStat: sk.baseStat, isProf: false };
  }

  const saves = {} as Record<AbilityKey, SheetSaveEntry>;
  const stats = {} as Record<AbilityKey, SheetStatEntry>;
  for (const ab of ABILITIES) {
    stats[ab.key] = { name: ab.key, score: 10 };
    saves[ab.key] = { name: ab.key, isProf: false };
  }

  const data: LssInnerData = {
    jsonType: 'character',
    template: 'default',
    name: { value: String(opts.name || 'Новый персонаж') },
    info: {
      charClass: { name: 'charClass', value: String(opts.charClass || '') },
      charSubclass: { name: 'charSubclass', value: '' },
      level: { name: 'level', value: Number(opts.level) || 1 },
      background: { name: 'background', value: '' },
      playerName: { name: 'playerName', value: String(opts.playerName || '') },
      race: { name: 'race', value: '' },
      subrace: { name: 'subrace', value: '' },
      alignment: { name: 'alignment', value: '' },
      experience: { name: 'experience', value: 0 },
      size: { value: 'medium' }
    },
    subInfo: {
      age: { name: 'age', value: '' },
      height: { name: 'height', value: '' },
      weight: { name: 'weight', value: '' },
      eyes: { name: 'eyes', value: '' },
      skin: { name: 'skin', value: '' },
      hair: { name: 'hair', value: '' }
    },
    spellsInfo: {
      base: { name: 'base', value: '', code: '' },
      save: { name: 'save', value: '' },
      mod: { name: 'mod', value: '' }
    },
    spells: {},
    spellsPact: {},
    bonuses: [],
    effects: [],
    proficiency: 2,
    stats,
    saves,
    skills,
    vitality: {
      'hp-current': { value: 10 },
      'hp-temp': { value: 0 },
      'hp-max': { value: 10 },
      'hp-max-bonus': { value: 0 },
      'hit-die': { value: 'd8' },
      'hp-dice-current': { value: 1 },
      'hp-dice-multi': {},
      darkvision: { value: 0 },
      speed: { value: '30' },
      ac: { value: '10+[DEX]' },
      shield: { value: false, mod: '2' },
      initiative: { value: null },
      isDying: false,
      deathFails: 0,
      deathSuccesses: 0
    },
    attunementsList: [
      { id: makeId('att'), checked: false, value: '' },
      { id: makeId('att'), checked: false, value: '' },
      { id: makeId('att'), checked: false, value: '' }
    ],
    weaponsList: [],
    text: {
      traits: makeSimpleDoc(''),
      attacks: makeSimpleDoc(''),
      feats: makeSimpleDoc(''),
      equipment: makeSimpleDoc(''),
      prof: makeSimpleDoc(''),
      appearance: makeSimpleDoc(''),
      personality: makeSimpleDoc(''),
      ideals: makeSimpleDoc(''),
      bonds: makeSimpleDoc(''),
      flaws: makeSimpleDoc(''),
      background: makeSimpleDoc(''),
      allies: makeSimpleDoc(''),
      quests: makeSimpleDoc(''),
      features: makeSimpleDoc(''),
      items: makeSimpleDoc('')
    },
    coins: {
      cp: { value: 0 },
      sp: { value: 0 },
      ep: { value: 0 },
      gp: { value: 0 },
      pp: { value: 0 }
    },
    resources: {},
    conditions: [],
    exhaustion: 0,
    inspiration: false,
    avatar: null,
    prof: {
      'armor-light': { value: false },
      'armor-medium': { value: false },
      'armor-heavy': { value: false },
      'armor-label': { value: false },
      'weapon-simple': { value: false },
      'weapon-martial': { value: false },
      'weapon-other': { value: false }
    },
    createdAt: new Date().toISOString()
  };

  return {
    id: opts.id || makeId('char'),
    updatedAt: new Date().toISOString(),
    dmNotes: '',
    lss: {
      jsonType: 'character',
      version: '2',
      edition,
      sheetEdition: edition,
      spells: {
        mode: 'cards',
        prepared: [],
        book: [],
        granted: [],
        slotless: [],
        custom: []
      },
      disabledBlocks: defaultDisabledBlocks(),
      data
    }
  };
}

// ============================================================================
// SAFE FORMULA PARSER (NO eval / new Function)
// ============================================================================

type FormulaToken =
  | { type: 'var'; val: string }
  | { type: 'num'; val: number }
  | { type: 'ident'; val: string }
  | { type: 'op'; val: string };

function tokenizeFormula(expr: string): FormulaToken[] {
  const src = String(expr || '').trim();
  const tokens: FormulaToken[] = [];
  let i = 0;

  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '[') {
      const end = src.indexOf(']', i + 1);
      if (end < 0) throw new Error('Unclosed [var]');
      const varName = src.slice(i + 1, end).trim().toUpperCase();
      tokens.push({ type: 'var', val: varName });
      i = end + 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      const num = Number(src.slice(i, j));
      if (!Number.isFinite(num)) throw new Error('Invalid number');
      tokens.push({ type: 'num', val: num });
      i = j;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i;
      while (j < src.length && /[a-zA-Z0-9_]/.test(src[j])) j++;
      const ident = src.slice(i, j).toLowerCase();
      tokens.push({ type: 'ident', val: ident });
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (two === '>=' || two === '<=' || two === '==' || two === '!=') {
      tokens.push({ type: 'op', val: two });
      i += 2;
      continue;
    }
    if ('+-*/%(),<>!'.includes(ch)) {
      tokens.push({ type: 'op', val: ch });
      i++;
      continue;
    }
    throw new Error(`Unexpected token: ${ch}`);
  }

  return tokens;
}

function resolveVariable(varName: string, ctx: Partial<FormulaContext>): number {
  const k = String(varName || '').toUpperCase();
  if (Object.prototype.hasOwnProperty.call(ctx, k)) return Number(ctx[k]) || 0;
  if (k === 'СТР' || k === 'СИЛ') return Number(ctx.STR) || 0;
  if (k === 'ЛОВ') return Number(ctx.DEX) || 0;
  if (k === 'ТЕЛ') return Number(ctx.CON) || 0;
  if (k === 'ИНТ') return Number(ctx.INT) || 0;
  if (k === 'МДР') return Number(ctx.WIS) || 0;
  if (k === 'ХАР') return Number(ctx.CHA) || 0;
  if (k === 'БМ') return Number(ctx.PROF) || 0;
  if (k === 'УР') return Number(ctx.LVL) || 1;
  return 0;
}

export function evalFormula(
  expr: string | number | null | undefined,
  ctx: Partial<FormulaContext> = {},
  fallback = 0
): number {
  if (typeof expr === 'number') return Number.isFinite(expr) ? expr : fallback;
  const trimmed = String(expr ?? '').trim();
  if (!trimmed) return fallback;
  if (/^[+-]?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);

  try {
    const tokens = tokenizeFormula(trimmed);
    let pos = 0;
    const peek = (): FormulaToken | null => tokens[pos] ?? null;
    const consume = (): FormulaToken | null => tokens[pos++] ?? null;

    const parseComparison = (): number => {
      let left = parseAddSub();
      while (
        peek() &&
        peek()!.type === 'op' &&
        ['>', '<', '>=', '<=', '==', '!='].includes(String(peek()!.val))
      ) {
        const op = String(consume()!.val);
        const right = parseAddSub();
        if (op === '>') left = left > right ? 1 : 0;
        else if (op === '<') left = left < right ? 1 : 0;
        else if (op === '>=') left = left >= right ? 1 : 0;
        else if (op === '<=') left = left <= right ? 1 : 0;
        else if (op === '==') left = left === right ? 1 : 0;
        else if (op === '!=') left = left !== right ? 1 : 0;
      }
      return left;
    };

    const parseAddSub = (): number => {
      let left = parseMulDiv();
      while (peek() && peek()!.type === 'op' && (peek()!.val === '+' || peek()!.val === '-')) {
        const op = String(consume()!.val);
        const right = parseMulDiv();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    };

    const parseMulDiv = (): number => {
      let left = parseUnary();
      while (
        peek() &&
        peek()!.type === 'op' &&
        (peek()!.val === '*' || peek()!.val === '/' || peek()!.val === '%')
      ) {
        const op = String(consume()!.val);
        const right = parseUnary();
        if (op === '*') left *= right;
        else if (op === '/') left = right === 0 ? 0 : left / right;
        else left = right === 0 ? 0 : left % right;
      }
      return left;
    };

    const parseUnary = (): number => {
      if (
        peek() &&
        peek()!.type === 'op' &&
        (peek()!.val === '+' || peek()!.val === '-' || peek()!.val === '!')
      ) {
        const op = String(consume()!.val);
        const val = parseUnary();
        if (op === '-') return -val;
        if (op === '!') return val ? 0 : 1;
        return val;
      }
      return parsePrimary();
    };

    const parsePrimary = (): number => {
      const tok = consume();
      if (!tok) return 0;
      if (tok.type === 'num') return tok.val;
      if (tok.type === 'var') return resolveVariable(tok.val, ctx);
      if (tok.type === 'ident') {
        if (peek() && peek()!.type === 'op' && peek()!.val === '(') {
          consume();
          const args: number[] = [];
          if (!(peek() && peek()!.type === 'op' && peek()!.val === ')')) {
            args.push(parseComparison());
            while (peek() && peek()!.type === 'op' && peek()!.val === ',') {
              consume();
              args.push(parseComparison());
            }
          }
          if (peek() && peek()!.type === 'op' && peek()!.val === ')') consume();
          const fn = tok.val;
          if (fn === 'floor') return Math.floor(args[0] || 0);
          if (fn === 'ceil') return Math.ceil(args[0] || 0);
          if (fn === 'round') return Math.round(args[0] || 0);
          if (fn === 'abs') return Math.abs(args[0] || 0);
          if (fn === 'min') return args.length ? Math.min(...args) : 0;
          if (fn === 'max') return args.length ? Math.max(...args) : 0;
          if (fn === 'if') return args[0] ? (args[1] ?? 0) : (args[2] ?? 0);
          return 0;
        }
        return resolveVariable(tok.val, ctx);
      }
      if (tok.type === 'op' && tok.val === '(') {
        const val = parseComparison();
        if (peek() && peek()!.type === 'op' && peek()!.val === ')') consume();
        return val;
      }
      return 0;
    };

    const result = parseComparison();
    return Number.isFinite(result) ? result : fallback;
  } catch {
    return fallback;
  }
}

export function resolveDiceFormula(
  rawExpr: string,
  ctx: Partial<FormulaContext> = {},
  extraFlat = 0
): string {
  let s = String(rawExpr || '').trim();
  if (!s) s = '1d4';
  s = s.replace(/(\d*)[кК](\d+)/g, (_, cnt: string, sides: string) => `${cnt || '1'}d${sides}`);
  s = s.replace(/\[([a-zA-Z\u0400-\u04FF]+)\]/g, (_, name: string) => String(resolveVariable(name, ctx)));
  s = s.replace(/\s+/g, '');
  s = s.replace(/\+\-/g, '-').replace(/\-\-/g, '+').replace(/\+\+/g, '+');

  const terms = s.match(/[+-]?[^+-]+/g) || [];
  const diceParts: string[] = [];
  let flatSum = Number(extraFlat) || 0;

  for (const term of terms) {
    if (/\d*d\d+/i.test(term)) {
      diceParts.push(term.replace(/^(\+)/, ''));
    } else {
      const val = evalFormula(term, ctx, Number.NaN);
      if (Number.isFinite(val)) {
        flatSum += Math.trunc(val);
      } else {
        diceParts.push(term.replace(/^(\+)/, ''));
      }
    }
  }

  let out = diceParts
    .map((p, idx) => {
      if (idx === 0) return p.replace(/^\+/, '');
      return p.startsWith('-') || p.startsWith('+') ? p : `+${p}`;
    })
    .join('');

  if (!out) return String(Math.max(0, flatSum));
  if (flatSum !== 0) {
    out += flatSum > 0 ? `+${flatSum}` : `${flatSum}`;
  }
  return out;
}

// ============================================================================
// LAYERED BONUS ENGINE & DERIVED STATS
// ============================================================================

const DEFAULT_PRIORITY_BY_MODE: Record<BonusMode, number> = {
  set: 100,
  upgrade: 40,
  downgrade: 40,
  multiply: 30,
  add: 10,
  advantage: 0,
  disadvantage: 0
};

interface ResolvedBonusItem {
  id?: string;
  label: string;
  mode: BonusMode;
  priority: number;
  value: number;
  sourceKind: string;
}

interface RollModifierGroup {
  adv: number;
  dis: number;
  notes: string[];
}

export interface ResolvedBonusesContext {
  grouped: Map<string, ResolvedBonusItem[]>;
  rollByTarget: Map<string, RollModifierGroup>;
}

export function resolveActiveBonuses(
  data: Partial<LssInnerData> | undefined,
  ctx: Partial<FormulaContext>
): ResolvedBonusesContext {
  const rawBonuses = Array.isArray(data?.bonuses) ? data.bonuses : [];
  const effects = Array.isArray(data?.effects) ? data.effects : [];
  const activeEffectsMap = new Map(effects.map((e) => [e.id, e]));

  const grouped = new Map<string, ResolvedBonusItem[]>();
  const rollByTarget = new Map<string, RollModifierGroup>();

  for (const b of rawBonuses) {
    if (!b || !b.target || b.disabled) continue;
    const src = b.source as (SheetBonus['source'] & { kind?: string }) | undefined;
    if (src?.kind === 'effect' || src?.type === 'effect') {
      const eff = src.refId ? activeEffectsMap.get(src.refId) : undefined;
      if (!eff || eff.disabled) continue;
    }

    const legacyKind = (b as SheetBonus & { kind?: string }).kind;
    const mode: BonusMode = b.mode || (legacyKind === 'override' ? 'set' : 'add');
    const priority = Number.isFinite(Number(b.priority))
      ? Number(b.priority)
      : (DEFAULT_PRIORITY_BY_MODE[mode] ?? 10);
    const label = src?.label ? `${b.label || 'Бонус'} (${src.label})` : (b.label || 'Бонус');

    if (mode === 'advantage' || mode === 'disadvantage') {
      let rs = rollByTarget.get(b.target);
      if (!rs) {
        rs = { adv: 0, dis: 0, notes: [] };
        rollByTarget.set(b.target, rs);
      }
      if (mode === 'advantage') rs.adv++;
      else rs.dis++;
      rs.notes.push(`${label} (${mode})`);
      continue;
    }

    let numVal = 0;
    if (b.expr !== undefined && b.expr !== null && String(b.expr).trim() !== '') {
      numVal = evalFormula(b.expr, ctx, 0);
    } else {
      numVal = Number(b.value) || 0;
    }

    let list = grouped.get(b.target);
    if (!list) {
      list = [];
      grouped.set(b.target, list);
    }
    list.push({
      id: b.id,
      label,
      mode,
      priority,
      value: numVal,
      sourceKind: src?.kind || src?.type || 'user'
    });
  }

  for (const list of grouped.values()) {
    list.sort((a, b) => a.priority - b.priority);
  }

  return { grouped, rollByTarget };
}

export function applyLayers(
  baseVal: number,
  targets: string[],
  bonusesCtx: ResolvedBonusesContext
): AppliedLayersResult {
  const layers: BonusLayerEntry[] = [];
  let val = Number(baseVal) || 0;
  let advCount = 0;
  let disCount = 0;
  const rollNotes: string[] = [];

  const collected: ResolvedBonusItem[] = [];
  for (const t of targets) {
    const list = bonusesCtx.grouped.get(t);
    if (list) collected.push(...list);
    const rs = bonusesCtx.rollByTarget.get(t);
    if (rs) {
      advCount += rs.adv;
      disCount += rs.dis;
      rollNotes.push(...rs.notes);
    }
  }

  collected.sort((a, b) => a.priority - b.priority);
  const sets = collected.filter((x) => x.mode === 'set');
  const upgrades = collected.filter((x) => x.mode === 'upgrade');
  const downgrades = collected.filter((x) => x.mode === 'downgrade');
  const mults = collected.filter((x) => x.mode === 'multiply');
  const adds = collected.filter((x) => x.mode === 'add');

  if (sets.length > 0) {
    const lastSet = sets[sets.length - 1];
    val = lastSet.value;
    layers.push({ label: `${lastSet.label} [=]`, value: val, mode: 'set' });
  }
  for (const u of upgrades) {
    if (u.value > val) {
      val = u.value;
      layers.push({ label: `${u.label} [мин.]`, value: val, mode: 'upgrade' });
    }
  }
  for (const d of downgrades) {
    if (d.value < val) {
      val = d.value;
      layers.push({ label: `${d.label} [макс.]`, value: val, mode: 'downgrade' });
    }
  }
  for (const m of mults) {
    val = Math.floor(val * m.value);
    layers.push({ label: `${m.label} [x${m.value}]`, value: val, mode: 'multiply' });
  }
  for (const a of adds) {
    val += a.value;
    if (a.value !== 0) layers.push({ label: a.label, value: a.value, mode: 'add' });
  }

  let rollState: RollState = 'normal';
  if (advCount > 0 && disCount === 0) rollState = 'advantage';
  else if (disCount > 0 && advCount === 0) rollState = 'disadvantage';

  return { value: Math.trunc(val), layers, rollState, rollNotes };
}

export function evalAcLayers(
  vitality: Partial<SheetVitality> | undefined,
  ctx: Partial<FormulaContext>,
  bonusesCtx: ResolvedBonusesContext
): { ac: number; layers: BonusLayerEntry[]; hasShield: boolean } {
  const vit = vitality || {};
  const acExpr =
    vit.ac?.value !== undefined && vit.ac?.value !== null && String(vit.ac.value).trim() !== ''
      ? String(vit.ac.value)
      : '10+[DEX]';
  const baseAc = evalFormula(acExpr, ctx, 10 + (ctx.DEX ?? 0));
  const hasShield = Boolean(vit.shield?.value);
  const shieldBase = hasShield ? (Number(vit.shield?.mod) || 2) : 0;
  const shieldLay = hasShield
    ? applyLayers(shieldBase, ['shield'], bonusesCtx)
    : { value: 0, layers: [] as BonusLayerEntry[], rollState: 'normal' as RollState, rollNotes: [] as string[] };
  const acLay = applyLayers(baseAc + shieldLay.value, ['ac'], bonusesCtx);
  return {
    ac: acLay.value,
    layers: [...shieldLay.layers, ...acLay.layers],
    hasShield
  };
}

export function computeDerived(charEntry: CharacterRecord | { lss?: Partial<LssCharacterDoc> }): DerivedSheet {
  const lss = charEntry?.lss || {};
  const data = (lss.data || {}) as Partial<LssInnerData>;
  const edition: SheetEdition = lss.edition === '2024' ? '2024' : '2014';

  const level = Math.max(1, Math.min(20, Math.trunc(Number(data.info?.level?.value) || 1)));
  const rawProf = Number(data.proficiencyCustom);
  const autoProf = Math.ceil(level / 4) + 1;
  const proficiency = Number.isFinite(rawProf) && rawProf > 0 ? rawProf : autoProf;

  const rawCtx: FormulaContext = { PROF: proficiency, LVL: level };
  for (const ab of ABILITIES) {
    const score = Number(data.stats?.[ab.key]?.score ?? 10);
    rawCtx[ab.code] = abilityMod(score);
  }
  const preBonuses = resolveActiveBonuses(data, rawCtx);

  const stats = {} as Record<AbilityKey, DerivedStat>;
  const ctx: FormulaContext = { PROF: proficiency, LVL: level };
  for (const ab of ABILITIES) {
    const baseScore = Number(data.stats?.[ab.key]?.score ?? 10);
    const res = applyLayers(baseScore, [`stat.${ab.key}.score`], preBonuses);
    const mod = abilityMod(res.value);
    stats[ab.key] = {
      key: ab.key,
      code: ab.code,
      label: ab.label,
      short: ab.short,
      baseScore,
      score: res.value,
      mod,
      layers: res.layers
    };
    ctx[ab.code] = mod;
  }

  const bonuses = resolveActiveBonuses(data, ctx);
  const exhaustion = Math.max(0, Math.min(6, Math.trunc(Number(data.exhaustion) || 0)));
  const d20ExhaustionPenalty = edition === '2024' ? -2 * exhaustion : 0;

  const saves = {} as Record<AbilityKey, DerivedSave>;
  for (const ab of ABILITIES) {
    const rawSave = data.saves?.[ab.key] || { name: ab.key, isProf: false };
    const profRank: 0 | 1 | 2 = rawSave.isProf === 2 ? 2 : rawSave.isProf ? 1 : 0;
    let baseVal = stats[ab.key].mod + (profRank === 2 ? proficiency * 2 : profRank === 1 ? proficiency : 0);
    if (Number.isFinite(Number(rawSave.bonus))) baseVal += Number(rawSave.bonus);
    if (rawSave.bonusExpr) baseVal += evalFormula(rawSave.bonusExpr, ctx, 0);

    const lay = applyLayers(baseVal, ['save.all', `save.${ab.key}`], bonuses);
    let total = lay.value + d20ExhaustionPenalty;
    let rollState: RollState = lay.rollState;
    if (edition === '2014' && exhaustion >= 3) {
      rollState = rollState === 'advantage' ? 'normal' : 'disadvantage';
    }
    if (
      rawSave.customModifier !== undefined &&
      rawSave.customModifier !== null &&
      String(rawSave.customModifier).trim() !== ''
    ) {
      total = evalFormula(String(rawSave.customModifier), ctx, total);
    }
    saves[ab.key] = {
      key: ab.key,
      label: ab.label,
      profRank,
      total,
      rollState,
      layers: d20ExhaustionPenalty
        ? [...lay.layers, { label: `Истощение (${exhaustion})`, value: d20ExhaustionPenalty, mode: 'add' }]
        : lay.layers
    };
  }

  const skills: Record<string, DerivedSkill> = {};
  for (const sk of SKILLS_ALPHA_ORDER) {
    const rawSk = data.skills?.[sk.key] || { name: sk.key, baseStat: sk.baseStat, isProf: false };
    const baseStat: AbilityKey = rawSk.baseStat || sk.baseStat;
    const profRank: 0 | 1 | 2 = rawSk.isProf === 2 ? 2 : rawSk.isProf === 1 || rawSk.isProf === true ? 1 : 0;
    let baseVal = (stats[baseStat]?.mod || 0) + (profRank === 2 ? proficiency * 2 : profRank === 1 ? proficiency : 0);
    if (Number.isFinite(Number(rawSk.bonus))) baseVal += Number(rawSk.bonus);
    if (rawSk.bonusExpr) baseVal += evalFormula(rawSk.bonusExpr, ctx, 0);

    const lay = applyLayers(baseVal, ['check.all', `stat.${baseStat}.check`, `skill.${sk.key}`], bonuses);
    let total = lay.value + d20ExhaustionPenalty;
    let rollState: RollState = lay.rollState;
    if (edition === '2014' && exhaustion >= 1) {
      rollState = rollState === 'advantage' ? 'normal' : 'disadvantage';
    }
    if (
      rawSk.customModifier !== undefined &&
      rawSk.customModifier !== null &&
      String(rawSk.customModifier).trim() !== ''
    ) {
      total = evalFormula(String(rawSk.customModifier), ctx, total);
    }
    skills[sk.key] = {
      key: sk.key,
      label: sk.label,
      baseStat,
      profRank,
      total,
      rollState,
      layers: d20ExhaustionPenalty
        ? [...lay.layers, { label: `Истощение (${exhaustion})`, value: d20ExhaustionPenalty, mode: 'add' }]
        : lay.layers
    };
  }

  const calcPassive = (skillKey: string, targetKey: string, customOverride: string | number | null | undefined): number => {
    if (customOverride !== undefined && customOverride !== null && customOverride !== '' && Number.isFinite(Number(customOverride))) {
      return Number(customOverride);
    }
    const base = 10 + (skills[skillKey]?.total || 0);
    return applyLayers(base, [targetKey], bonuses).value;
  };

  const passives = {
    perception: calcPassive('perception', 'passive.perception', data.skills?.perception?.customPassive),
    insight: calcPassive('insight', 'passive.insight', data.skills?.insight?.customPassive),
    investigation: calcPassive('investigation', 'passive.investigation', data.skills?.investigation?.customPassive)
  };

  const vit = data.vitality || ({} as Partial<SheetVitality>);
  const acResult = evalAcLayers(vit, ctx, bonuses);

  const hpMaxBase = (Number(vit['hp-max']?.value) || 0) + (Number(vit['hp-max-bonus']?.value) || 0);
  const hpMaxLay = applyLayers(hpMaxBase, ['hp.max'], bonuses);
  let hpMax = Math.max(0, hpMaxLay.value);
  if (edition === '2014' && exhaustion >= 4) {
    hpMax = Math.floor(hpMax / 2);
  }
  const hpCurrent = Math.max(0, Number(vit['hp-current']?.value ?? 0));
  const hpTemp = Math.max(0, Number(vit['hp-temp']?.value ?? 0));

  const initRaw = vit.initiative?.value;
  const initBase =
    initRaw !== undefined && initRaw !== null && String(initRaw).trim() !== ''
      ? evalFormula(String(initRaw), ctx, stats.dex.mod)
      : stats.dex.mod;
  const initLay = applyLayers(initBase, ['initiative', 'check.all', 'stat.dex.check'], bonuses);
  let initiativeRollState: RollState = initLay.rollState;
  if (edition === '2014' && exhaustion >= 1) {
    initiativeRollState = initiativeRollState === 'advantage' ? 'normal' : 'disadvantage';
  }
  const initiative = initLay.value + d20ExhaustionPenalty;

  const speedRaw = vit.speed?.value !== undefined && vit.speed?.value !== null ? String(vit.speed.value) : '30';
  const speedNumBase = evalFormula(speedRaw.replace(/[^\d+\-*/().\s[\]a-zA-Z]/g, '') || '30', ctx, 30);
  const speedLay = applyLayers(speedNumBase, ['speed.walk'], bonuses);
  let speed = Math.max(0, speedLay.value);
  if (edition === '2024' && exhaustion > 0) speed = Math.max(0, speed - 5 * exhaustion);
  else if (edition === '2014' && exhaustion >= 5) speed = 0;
  else if (edition === '2014' && exhaustion >= 2) speed = Math.floor(speed / 2);

  const sizeKey = String(data.info?.size?.value || 'medium');
  const sizeInfo = SIZES_LIST.find((s) => s.key === sizeKey) || SIZES_LIST[2];
  const carryCapacity = Math.round((stats.str?.score || 10) * 15 * sizeInfo.carryMult);
  const jumpHigh = Math.max(0, 3 + (stats.str?.mod || 0));
  const jumpLong = Math.max(0, stats.str?.score || 10);

  const weapons: DerivedWeapon[] = (Array.isArray(data.weaponsList) ? data.weaponsList : []).map((w) => {
    const abKey: AbilityKey | 'none' = w.ability || 'none';
    const abMod = abKey !== 'none' ? (stats[abKey]?.mod || 0) : 0;
    const wProf = w.isProf ? proficiency : 0;
    const legacyAtk = Number(w.modBonus?.value ?? w.modCustom?.value ?? 0) || 0;
    const atkTargets = ['attack.all', `weapon.${w.id}.attack`];
    if (abKey !== 'none') atkTargets.push(`stat.${abKey}.attack`);
    const atkLay = applyLayers(abMod + wProf + legacyAtk, atkTargets, bonuses);
    let atkRollState: RollState = atkLay.rollState;
    if (edition === '2014' && exhaustion >= 3) {
      atkRollState = atkRollState === 'advantage' ? 'normal' : 'disadvantage';
    }
    const dmgTargets = ['damage.weapon', `weapon.${w.id}.damage`];
    if (abKey !== 'none') dmgTargets.push(`stat.${abKey}.damage`);
    const dmgFlatLay = applyLayers(0, dmgTargets, bonuses);

    return {
      raw: w,
      id: w.id,
      name: w.name?.value || 'Оружие',
      ability: abKey,
      isProf: Boolean(w.isProf),
      attackBonus: atkLay.value + d20ExhaustionPenalty,
      attackRollState: atkRollState,
      attackLayers: atkLay.layers,
      rawDamage: w.dmg?.value || '1d4',
      damageFormula: resolveDiceFormula(w.dmg?.value || '1d4', ctx, dmgFlatLay.value),
      damageType: w.dmgType?.value || '',
      notes: w.notes?.value || '',
      notesVisible: w.notesVisibility !== false
    };
  });

  const spBaseCode = String(data.spellsInfo?.base?.code || '').toLowerCase();
  const spellAbMod = (spBaseCode in stats ? stats[spBaseCode as AbilityKey].mod : 0);
  const customSaveRaw = data.spellsInfo?.save?.value;
  const customAtkRaw = data.spellsInfo?.mod?.value;
  const spellSaveBase =
    customSaveRaw !== undefined && customSaveRaw !== null && String(customSaveRaw).trim() !== ''
      ? evalFormula(String(customSaveRaw), ctx, 8 + proficiency + spellAbMod)
      : 8 + proficiency + spellAbMod;
  const spellAtkBase =
    customAtkRaw !== undefined && customAtkRaw !== null && String(customAtkRaw).trim() !== ''
      ? evalFormula(String(customAtkRaw), ctx, proficiency + spellAbMod)
      : proficiency + spellAbMod;

  const spellDCLay = applyLayers(spellSaveBase, ['spellDC'], bonuses);
  const spellAtkLay = applyLayers(spellAtkBase, ['spellAttack'], bonuses);

  const spellSlots: Record<number, DerivedSpellSlot> = {};
  const pactSlots: Record<number, DerivedSpellSlot> = {};
  for (let lvl = 1; lvl <= 9; lvl++) {
    const k = `slots-${lvl}`;
    const rawS = data.spells?.[k] || {};
    const baseMax = Number(rawS.value) || 0;
    const layMax = applyLayers(baseMax, [`spellSlot.${lvl}`], bonuses);
    spellSlots[lvl] = {
      max: Math.max(0, layMax.value),
      filled: Math.max(0, Number(rawS.filled) || 0)
    };

    const rawP = data.spellsPact?.[k] || {};
    const pBaseMax = Number(rawP.value) || 0;
    const pLayMax = applyLayers(pBaseMax, [`pactSlot.${lvl}`], bonuses);
    pactSlots[lvl] = {
      max: Math.max(0, pLayMax.value),
      filled: Math.max(0, Number(rawP.filled) || 0)
    };
  }

  const resources: Record<string, DerivedResource> = {};
  for (const [id, res] of Object.entries(data.resources || {})) {
    if (!res || res.isDeleted) continue;
    const hasMaxExpr = res.maxExpr !== undefined && res.maxExpr !== null && String(res.maxExpr).trim() !== '';
    const rMax = hasMaxExpr
      ? Math.max(0, Math.trunc(evalFormula(res.maxExpr, ctx, 0)))
      : Math.max(0, Math.trunc(Number(res.max) || 0));
    const hasShortRegain =
      res.shortRestRegain !== undefined &&
      res.shortRestRegain !== null &&
      String(res.shortRestRegain).trim() !== '';
    const shortRegain = hasShortRegain
      ? Math.max(0, Math.trunc(evalFormula(res.shortRestRegain, ctx, rMax)))
      : rMax;
    const hasCap = hasMaxExpr || Number(res.max) > 0;
    resources[id] = {
      ...res,
      id: res.id || id,
      resolvedMax: rMax,
      resolvedShortRegain: shortRegain,
      current: hasCap
        ? Math.max(0, Math.min(rMax, Math.trunc(Number(res.current) || 0)))
        : Math.max(0, Math.trunc(Number(res.current) || 0))
    };
  }

  const coins = data.coins || ({} as Partial<LssInnerData['coins']>);
  let totalGp = 0;
  for (const cm of COINS_META) {
    totalGp += (Number(coins[cm.key]?.value) || 0) * cm.gpRate;
  }

  return {
    edition,
    sheetEdition: lss.sheetEdition === '2024' ? '2024' : '2014',
    level,
    proficiency,
    d20ExhaustionPenalty,
    ctx,
    stats,
    saves,
    skills,
    passives,
    ac: acResult.ac,
    acLayers: acResult.layers,
    hasShield: acResult.hasShield,
    hpCurrent,
    hpMax,
    hpTemp,
    hpMaxLayers: hpMaxLay.layers,
    initiative,
    initiativeRollState,
    initiativeLayers: initLay.layers,
    speed,
    speedLayers: speedLay.layers,
    sizeInfo,
    carryCapacity,
    jumpHigh,
    jumpLong,
    exhaustion,
    conditions: Array.isArray(data.conditions) ? data.conditions : [],
    inspiration: Boolean(data.inspiration),
    weapons,
    spellcasting: {
      ability: spBaseCode,
      abilityMod: spellAbMod,
      dc: spellDCLay.value + d20ExhaustionPenalty,
      attack: spellAtkLay.value + d20ExhaustionPenalty,
      slots: spellSlots,
      pactSlots
    },
    resources,
    totalGp: Math.round(totalGp * 100) / 100
  };
}

export function buildSummarySnapshot(charEntry: CharacterRecord): SheetSummary {
  const derived = computeDerived(charEntry);
  const d = charEntry?.lss?.data || ({} as Partial<LssInnerData>);
  const info = d.info;
  return {
    id: charEntry.id,
    name: String(d.name?.value || 'Без имени'),
    charClass: String(info?.charClass?.value || ''),
    charSubclass: String(info?.charSubclass?.value || ''),
    level: derived.level,
    race: String(info?.race?.value || ''),
    background: String(info?.background?.value || ''),
    hpCurrent: derived.hpCurrent,
    hpMax: derived.hpMax,
    hpTemp: derived.hpTemp,
    ac: derived.ac,
    initiative: derived.initiative,
    speed: String(derived.speed),
    proficiency: derived.proficiency,
    passivePerception: derived.passives.perception,
    exhaustion: derived.exhaustion,
    conditions: derived.conditions,
    inspiration: derived.inspiration,
    updatedAt: charEntry.updatedAt
  };
}

// ============================================================================
// TIPTAP PLAIN TEXT & TASK ITEM HELPERS (NO DOM)
// ============================================================================

function extractTiptapDoc(blockVal: unknown): TiptapDoc | string | null {
  if (typeof blockVal === 'string') return blockVal;
  if (!isRecord(blockVal)) return null;
  if (isRecord(blockVal.value) && isRecord(blockVal.value.data) && blockVal.value.data.type === 'doc') {
    return blockVal.value.data as unknown as TiptapDoc;
  }
  if (isRecord(blockVal.data) && blockVal.data.type === 'doc') {
    return blockVal.data as unknown as TiptapDoc;
  }
  if (blockVal.type === 'doc') {
    return blockVal as unknown as TiptapDoc;
  }
  return null;
}

export function tiptapToPlainText(blockVal: unknown): string {
  const doc = extractTiptapDoc(blockVal);
  if (!doc) return '';
  if (typeof doc === 'string') return doc;
  const out: string[] = [];

  const walk = (node: TiptapNode | undefined): string => {
    if (!node || typeof node !== 'object') return '';
    if (node.type === 'text') return node.text || '';
    if (node.type === 'hardBreak') return '\n';
    if (node.type === 'divider' || node.type === 'horizontalRule') return '---';
    if (node.type === 'resource') return node.attrs?.id ? `{{resource:${String(node.attrs.id)}}}` : '';
    if (node.type === 'roller') return String(node.attrs?.dice || node.attrs?.formula || '');
    if (node.type === 'formula') return String(node.attrs?.formula || '');
    if (node.type === 'taskItem') {
      const mark = node.attrs?.checked ? '[x]' : '[ ]';
      const txt = (node.content || []).map(walk).join(' ').trim();
      return `${mark} ${txt}`;
    }
    if (node.type === 'listItem') {
      return `- ${(node.content || []).map(walk).join(' ').trim()}`;
    }
    if (Array.isArray(node.content)) {
      return node.content.map(walk).join('');
    }
    return '';
  };

  for (const node of doc.content || []) {
    if (!node) continue;
    if (node.type === 'bulletList' || node.type === 'orderedList' || node.type === 'taskList') {
      for (const li of node.content || []) out.push(walk(li));
    } else if (node.type === 'spoiler') {
      let sum = 'Спойлер';
      const inner: string[] = [];
      for (const ch of node.content || []) {
        if (ch.type === 'spoilerSummary') sum = walk(ch) || sum;
        else if (ch.type === 'spoilerContent') {
          for (const x of ch.content || []) inner.push(walk(x));
        } else {
          inner.push(walk(ch));
        }
      }
      out.push(`:::spoiler ${sum}`);
      out.push(...inner);
      out.push(':::');
    } else {
      out.push(walk(node));
    }
  }
  return out.join('\n');
}

function parseInlineTextRuns(line: string): TiptapNode[] {
  const runs: TiptapNode[] = [];
  const regex = /\{\{resource:([a-zA-Z0-9_-]+)\}\}|\*\*([^*]+)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(line)) !== null) {
    if (m.index > last) {
      runs.push({ type: 'text', text: line.slice(last, m.index) });
    }
    if (m[1]) {
      runs.push({ type: 'resource', attrs: { id: m[1] } });
    } else if (m[2]) {
      runs.push({ type: 'text', text: m[2], marks: [{ type: 'bold' }] });
    }
    last = regex.lastIndex;
  }
  if (last < line.length) {
    runs.push({ type: 'text', text: line.slice(last) });
  }
  return runs;
}

export function plainTextToTiptap(rawText: string): TextBlockEntry {
  const lines = String(rawText || '').split(/\r?\n/);
  const content: TiptapNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed === '---') {
      content.push({ type: 'divider' });
      i++;
      continue;
    }

    if (trimmed.startsWith(':::spoiler')) {
      const title = trimmed.replace(/^:::spoiler\s*/, '').trim() || 'Подробнее';
      i++;
      const innerLines: string[] = [];
      while (i < lines.length && lines[i].trim() !== ':::') {
        innerLines.push(lines[i]);
        i++;
      }
      if (i < lines.length && lines[i].trim() === ':::') i++;
      const innerDoc = plainTextToTiptap(innerLines.join('\n')).value.data.content || [];
      content.push({
        type: 'spoiler',
        content: [
          { type: 'spoilerSummary', content: [{ type: 'text', text: title }] },
          { type: 'spoilerContent', content: innerDoc.length ? innerDoc : [{ type: 'paragraph' }] }
        ]
      });
      continue;
    }

    if (/^\[( |x|X)\]\s+/.test(trimmed)) {
      const items: TiptapNode[] = [];
      while (i < lines.length && /^\[( |x|X)\]\s+/.test(lines[i].trim())) {
        const t = lines[i].trim();
        const checked = /^\[(x|X)\]/.test(t);
        const body = t.replace(/^\[( |x|X)\]\s+/, '');
        items.push({
          type: 'taskItem',
          attrs: { checked },
          content: [{ type: 'paragraph', content: parseInlineTextRuns(body) }]
        });
        i++;
      }
      content.push({ type: 'taskList', content: items });
      continue;
    }

    if (/^[-•]\s+/.test(trimmed)) {
      const items: TiptapNode[] = [];
      while (i < lines.length && /^[-•]\s+/.test(lines[i].trim())) {
        const body = lines[i].trim().replace(/^[-•]\s+/, '');
        items.push({
          type: 'listItem',
          content: [{ type: 'paragraph', content: parseInlineTextRuns(body) }]
        });
        i++;
      }
      content.push({ type: 'bulletList', content: items });
      continue;
    }

    const inline = parseInlineTextRuns(line);
    content.push(inline.length ? { type: 'paragraph', content: inline } : { type: 'paragraph' });
    i++;
  }

  return { value: { data: { type: 'doc', content } } };
}

export function toggleTaskItemAt(
  blockVal: TextBlockEntry,
  targetIdx: number,
  nextChecked: boolean
): TextBlockEntry {
  const copy = blockVal ? cloneDeep(blockVal) : makeSimpleDoc('');
  const doc = extractTiptapDoc(copy);
  if (!doc || typeof doc === 'string') return copy;

  let idx = 0;
  let found = false;

  const walk = (nodes: TiptapNode[] | undefined): void => {
    if (!Array.isArray(nodes) || found) return;
    for (const n of nodes) {
      if (!n) continue;
      if (n.type === 'taskItem') {
        if (idx === targetIdx) {
          n.attrs = { ...(n.attrs || {}), checked: Boolean(nextChecked) };
          found = true;
          return;
        }
        idx++;
      }
      if (Array.isArray(n.content)) walk(n.content);
    }
  };

  walk(doc.content);
  return copy;
}

// ============================================================================
// SPELL RESOLUTION (PURE, NO WINDOW GLOBALS)
// ============================================================================

export function normalizeLookupName(str: string): string {
  return String(str || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\[.*?\]/g, '')
    .replace(/[^a-z\u0400-\u04FF0-9]+/g, ' ')
    .trim();
}

export interface SpellLookupRecord {
  slug?: string;
  name: string;
  name_en?: string;
  nameEn?: string;
  en?: string;
  level?: number;
  school?: string;
  casting_time?: string;
  castingTime?: string;
  range?: string;
  components?: string;
  duration?: string;
  classes?: string;
  source?: string;
  source_name?: string;
  sourceName?: string;
  homebrew?: boolean;
  concentration?: boolean;
  ritual?: boolean;
  desc?: string;
  description?: string;
  higher_levels?: string;
  higherLevels?: string;
  higher?: string;
}

function formatResolvedDbSpell(ref: string, key: string, sp: SpellLookupRecord): SpellCardItem {
  return {
    ref: ref || key,
    dbKey: key,
    name: String(sp.name || key),
    en: String(sp.name_en || sp.nameEn || sp.en || ''),
    level: Number(sp.level) || 0,
    school: String(sp.school || ''),
    castingTime: String(sp.casting_time || sp.castingTime || ''),
    range: String(sp.range || ''),
    components: String(sp.components || ''),
    duration: String(sp.duration || ''),
    classes: String(sp.classes || ''),
    source: String(sp.source || (sp.homebrew ? 'HB' : '')),
    sourceName: String(sp.source_name || sp.sourceName || ''),
    homebrew: Boolean(sp.homebrew),
    concentration: Boolean(sp.concentration),
    ritual: Boolean(sp.ritual),
    description: String(sp.desc || sp.description || ''),
    higherLevels: String(sp.higher_levels || sp.higherLevels || sp.higher || '')
  };
}

export function resolveSpellRef(
  ref: string | { id?: string; _id?: string; slug?: string; name?: string },
  customList: CustomSpellEntry[] = [],
  spellDb: Record<string, SpellLookupRecord> = {}
): SpellCardItem {
  let rawId = '';
  let rawSlug = '';
  let fallbackName = '';

  if (ref && typeof ref === 'object') {
    rawId = String(ref.id || ref._id || '').trim();
    rawSlug = String(ref.slug || '').trim().toLowerCase();
    fallbackName = String(ref.name || rawSlug || rawId).trim();
  } else {
    const s = String(ref || '').trim();
    rawId = s;
    rawSlug = s.toLowerCase();
    fallbackName = s;
  }

  const customHit = customList.find(
    (c) =>
      c &&
      (c.id === rawId || (c.slug && c.slug.toLowerCase() === rawSlug) || c.name === fallbackName)
  );
  if (customHit) {
    return {
      ref: rawId || rawSlug || customHit.name,
      isCustom: true,
      name: String(customHit.name || fallbackName || 'Заклинание'),
      en: String(customHit.en || customHit.name_en || ''),
      level: Number(customHit.level) || 0,
      school: String(customHit.school || ''),
      castingTime: String(customHit.castingTime || customHit.casting_time || ''),
      range: String(customHit.range || ''),
      components: String(customHit.components || ''),
      duration: String(customHit.duration || ''),
      source: String(customHit.source || 'Своё'),
      concentration: Boolean(customHit.concentration),
      ritual: Boolean(customHit.ritual),
      notes: String(customHit.notes || ''),
      description: String(customHit.description || customHit.desc || ''),
      higherLevels: String(customHit.higherLevels || customHit.higher_levels || '')
    };
  }

  const metaById = LSS_SPELL_SLUGS.byId[rawId];
  const metaBySlug =
    LSS_SPELL_SLUGS.bySlug[rawSlug] || (metaById?.[2] ? LSS_SPELL_SLUGS.bySlug[metaById[2]] : undefined);
  const lssRu = metaById?.[0] || metaBySlug?.[0] || '';
  const lssEn = metaById?.[1] || metaBySlug?.[1] || '';
  const lssLvl = metaById?.[3] ?? metaBySlug?.[2] ?? 0;

  const entries = Object.entries(spellDb);
  if (entries.length > 0) {
    const byRu = new Map<string, [string, SpellLookupRecord]>();
    const byEn = new Map<string, [string, SpellLookupRecord]>();
    const bySlug = new Map<string, [string, SpellLookupRecord]>();
    for (const [key, sp] of entries) {
      if (!sp?.name) continue;
      const ruNorm = normalizeLookupName(sp.name);
      if (ruNorm && !byRu.has(ruNorm)) byRu.set(ruNorm, [key, sp]);
      const enRaw = String(sp.name_en || sp.nameEn || sp.en || '').trim();
      if (enRaw) {
        const cleanEn = normalizeLookupName(enRaw);
        if (cleanEn && !byEn.has(cleanEn)) byEn.set(cleanEn, [key, sp]);
        const slugEn = enRaw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        if (slugEn && !bySlug.has(slugEn)) bySlug.set(slugEn, [key, sp]);
      }
    }

    if (lssRu) {
      const hitRu = byRu.get(normalizeLookupName(lssRu));
      if (hitRu) return formatResolvedDbSpell(rawId || rawSlug, hitRu[0], hitRu[1]);
    }
    if (lssEn) {
      const enNorm = normalizeLookupName(lssEn);
      const hitEn = byEn.get(enNorm) || (SRD_EN_ALIASES[enNorm] ? byEn.get(SRD_EN_ALIASES[enNorm]) : undefined);
      if (hitEn) return formatResolvedDbSpell(rawId || rawSlug, hitEn[0], hitEn[1]);
    }

    const normKey = normalizeLookupName(fallbackName).replace(/\s+/g, '_');
    if (spellDb[normKey]) return formatResolvedDbSpell(rawId || rawSlug || normKey, normKey, spellDb[normKey]);

    const directNorm = normalizeLookupName(fallbackName);
    const hitDirectRu = directNorm ? byRu.get(directNorm) : undefined;
    if (hitDirectRu) return formatResolvedDbSpell(rawId || rawSlug || hitDirectRu[0], hitDirectRu[0], hitDirectRu[1]);
    const hitDirectEn = directNorm ? byEn.get(directNorm) : undefined;
    if (hitDirectEn) return formatResolvedDbSpell(rawId || rawSlug || hitDirectEn[0], hitDirectEn[0], hitDirectEn[1]);
    const hitSlug = rawSlug ? bySlug.get(rawSlug) : undefined;
    if (hitSlug) return formatResolvedDbSpell(rawId || rawSlug, hitSlug[0], hitSlug[1]);
  }

  return {
    ref: rawId || rawSlug || fallbackName,
    isUnresolved: true,
    name: String(lssRu || fallbackName || 'Неизвестное заклинание'),
    en: String(lssEn || ''),
    level: Number(lssLvl) || 0,
    school: '',
    castingTime: '',
    range: '',
    components: '',
    duration: '',
    concentration: false,
    ritual: false,
    description: ''
  };
}

export function extractSpellRefString(item: unknown): string {
  if (!item) return '';
  if (typeof item === 'string') return item.trim();
  if (isRecord(item)) return String(item.id || item.slug || item.name || '').trim();
  return '';
}

// ============================================================================
// LSS JSON v1/v2 IMPORT & EXPORT
// ============================================================================

function wrapScalarField<T>(v: unknown, fallbackValue: T, keyName = ''): ScalarField<T> {
  if (isRecord(v) && 'value' in v) {
    const out: ScalarField<T> = { ...(v as unknown as ScalarField<T>) };
    if (keyName && !out.name) out.name = keyName;
    return out;
  }
  const out: ScalarField<T> = { value: (v ?? fallbackValue) as T };
  if (keyName) out.name = keyName;
  return out;
}

function normalizeTextBlockEntry(entry: unknown): TextBlockEntry {
  if (!entry) return makeSimpleDoc('');
  if (typeof entry === 'string') return makeSimpleDoc(entry);
  if (!isRecord(entry)) return makeSimpleDoc('');
  if (typeof entry.value === 'string') return makeSimpleDoc(entry.value);
  if (isRecord(entry.value) && isRecord(entry.value.data) && entry.value.data.type === 'doc') {
    return entry as unknown as TextBlockEntry;
  }
  if (isRecord(entry.data) && entry.data.type === 'doc') {
    return { value: { data: entry.data as unknown as TiptapDoc } };
  }
  if (entry.type === 'doc') {
    return { value: { data: entry as unknown as TiptapDoc } };
  }
  return makeSimpleDoc('');
}

export function wrapSingleLssDoc(rawInput: unknown): CharacterRecord {
  let parsed: unknown = rawInput;
  if (typeof rawInput === 'string') {
    parsed = JSON.parse(rawInput);
  }
  if (!isRecord(parsed)) {
    throw new Error('Файл не является корректным JSON объектом персонажа.');
  }

  let existingId: string | undefined;
  let existingUpdatedAt: string | undefined;
  let existingDmNotes = '';
  let sourceObj: Record<string, unknown> = parsed;

  // Support already-wrapped CharacterRecord ({ id, lss: { ... } })
  if (isRecord(parsed.lss)) {
    existingId = typeof parsed.id === 'string' ? parsed.id : undefined;
    existingUpdatedAt = typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined;
    existingDmNotes = typeof parsed.dmNotes === 'string' ? parsed.dmNotes : '';
    sourceObj = parsed.lss;
  }

  let wrapper: Record<string, unknown>;
  let inner: Record<string, unknown>;

  if (typeof sourceObj.data === 'string') {
    wrapper = sourceObj;
    const decoded = JSON.parse(sourceObj.data) as unknown;
    if (!isRecord(decoded)) throw new Error('Поле data не содержит объект персонажа.');
    inner = decoded;
  } else if (isRecord(sourceObj.data)) {
    wrapper = sourceObj;
    inner = sourceObj.data;
  } else if (sourceObj.stats || sourceObj.vitality || sourceObj.name || sourceObj.info) {
    wrapper = sourceObj;
    inner = sourceObj;
  } else {
    throw new Error('Не найден формат LSS (ожидается поле data или stats/vitality).');
  }

  const edition: SheetEdition = wrapper.edition === '2024' ? '2024' : '2014';
  const sheetEdition: SheetEdition = wrapper.sheetEdition === '2024' ? '2024' : edition;
  const blank = createBlankCharacter({ edition, id: existingId });
  const baseData = blank.lss.data;

  const infoIn = isRecord(inner.info) ? inner.info : {};
  const info = { ...baseData.info };
  const scalarInfoKeys = [
    'charClass',
    'charSubclass',
    'level',
    'background',
    'playerName',
    'race',
    'subrace',
    'alignment',
    'experience'
  ] as const;
  for (const k of scalarInfoKeys) {
    if (infoIn[k] !== undefined) {
      const wrapped = wrapScalarField(infoIn[k], info[k].value, k);
      info[k] = { ...info[k], ...wrapped, name: k } as never;
    }
  }
  if (infoIn.size !== undefined) {
    info.size = wrapScalarField(infoIn.size, 'medium');
  }

  const subInfoIn = isRecord(inner.subInfo) ? inner.subInfo : {};
  const subInfo = { ...baseData.subInfo };
  for (const k of ['age', 'height', 'weight', 'eyes', 'skin', 'hair'] as const) {
    if (subInfoIn[k] !== undefined) {
      const wrapped = wrapScalarField(subInfoIn[k], '', k);
      subInfo[k] = { ...subInfo[k], ...wrapped, name: k };
    }
  }

  const statsIn = isRecord(inner.stats) ? inner.stats : {};
  const stats = { ...baseData.stats };
  for (const ab of ABILITIES) {
    const sIn = statsIn[ab.key];
    if (sIn !== undefined) {
      const score = isRecord(sIn) ? Number(sIn.score ?? sIn.value ?? 10) : Number(sIn ?? 10);
      stats[ab.key] = {
        ...(isRecord(sIn) ? sIn : {}),
        name: ab.key,
        score: Number.isFinite(score) ? score : 10
      };
    }
  }

  const savesIn = isRecord(inner.saves) ? inner.saves : {};
  const saves = { ...baseData.saves };
  for (const ab of ABILITIES) {
    const svIn = savesIn[ab.key];
    if (isRecord(svIn)) {
      saves[ab.key] = {
        ...svIn,
        name: ab.key,
        isProf: svIn.isProf === 2 ? 2 : Boolean(svIn.isProf)
      };
    }
  }

  const skillsIn = isRecord(inner.skills) ? inner.skills : {};
  const skills = { ...baseData.skills };
  for (const sk of SKILLS_ALPHA_ORDER) {
    const skIn = skillsIn[sk.key];
    if (isRecord(skIn)) {
      const bs = typeof skIn.baseStat === 'string' ? (skIn.baseStat as AbilityKey) : sk.baseStat;
      skills[sk.key] = {
        ...skIn,
        name: sk.key,
        baseStat: bs,
        isProf: skIn.isProf === 2 ? 2 : skIn.isProf === 1 || skIn.isProf === true ? true : false
      };
    }
  }

  const vitIn = isRecord(inner.vitality) ? inner.vitality : {};
  const shieldIn = isRecord(vitIn.shield) ? vitIn.shield : null;
  const vitality: SheetVitality = {
    ...baseData.vitality,
    ...vitIn,
    'hp-current': wrapScalarField<number>(vitIn['hp-current'] ?? baseData.vitality['hp-current'], 10),
    'hp-temp': wrapScalarField<number>(vitIn['hp-temp'] ?? 0, 0),
    'hp-max': wrapScalarField<number>(vitIn['hp-max'] ?? 10, 10),
    'hp-max-bonus': wrapScalarField<number>(vitIn['hp-max-bonus'] ?? 0, 0),
    'hit-die': wrapScalarField<string>(vitIn['hit-die'] ?? 'd8', 'd8'),
    'hp-dice-current': wrapScalarField<number>(vitIn['hp-dice-current'] ?? info.level.value ?? 1, 1),
    'hp-dice-multi': isRecord(vitIn['hp-dice-multi'])
      ? (vitIn['hp-dice-multi'] as SheetVitality['hp-dice-multi'])
      : {},
    darkvision: wrapScalarField<number>(vitIn.darkvision ?? 0, 0),
    speed: wrapScalarField<string | number>(vitIn.speed ?? '30', '30'),
    ac: wrapScalarField<string | number>(vitIn.ac ?? '10+[DEX]', '10+[DEX]'),
    shield: shieldIn
      ? { value: Boolean(shieldIn.value), mod: String(shieldIn.mod ?? '2') }
      : { value: false, mod: '2' },
    initiative: wrapScalarField<string | number | null>(vitIn.initiative ?? null, null),
    isDying: Boolean(vitIn.isDying),
    deathFails: Math.max(0, Math.min(3, Number(vitIn.deathFails) || 0)),
    deathSuccesses: Math.max(0, Math.min(3, Number(vitIn.deathSuccesses) || 0))
  };

  const text: Record<string, TextBlockEntry> = { ...baseData.text };
  if (isRecord(inner.text)) {
    for (const [k, v] of Object.entries(inner.text)) {
      if (k.startsWith('spells-level-')) continue;
      text[k] = normalizeTextBlockEntry(v);
    }
  }

  const coinsIn = isRecord(inner.coins) ? inner.coins : {};
  const coins = { ...baseData.coins };
  for (const c of COINS_META) {
    const cv = coinsIn[c.key];
    if (cv !== undefined) {
      const rawNum = isRecord(cv) ? Number(cv.value) : Number(cv);
      coins[c.key] = { value: Math.max(0, Number.isFinite(rawNum) ? rawNum : 0) };
    }
  }

  const conds: string[] = Array.isArray(inner.conditions)
    ? [
        ...new Set(
          inner.conditions
            .map((c) => CONDITION_ALIASES.get(String(c || '').trim().toLowerCase()) || String(c || '').trim())
            .filter(Boolean)
        )
      ]
    : [];

  const weaponsList: SheetWeapon[] = (Array.isArray(inner.weaponsList) ? inner.weaponsList : [])
    .filter(isRecord)
    .map((w, idx) => ({
      id: typeof w.id === 'string' && w.id ? w.id : makeId(`w${idx}`),
      name: wrapScalarField<string>(w.name ?? 'Оружие', 'Оружие'),
      dmg: wrapScalarField<string>(w.dmg ?? '1d6+[STR]', '1d6+[STR]'),
      ability: (typeof w.ability === 'string' ? w.ability : 'str') as AbilityKey | 'none',
      isProf: Boolean(w.isProf),
      dmgType: wrapScalarField<string>(w.dmgType ?? '', ''),
      notes: wrapScalarField<string>(w.notes ?? '', ''),
      notesVisibility: w.notesVisibility !== false,
      ...(isRecord(w.modBonus) ? { modBonus: wrapScalarField<number | string>(w.modBonus, 0) } : {}),
      ...(isRecord(w.modCustom) ? { modCustom: wrapScalarField<number | string>(w.modCustom, 0) } : {})
    }));

  const attunementsList: SheetAttunement[] =
    Array.isArray(inner.attunementsList) && inner.attunementsList.length
      ? inner.attunementsList.filter(isRecord).map((a, idx) => ({
          id: typeof a.id === 'string' && a.id ? a.id : makeId(`att${idx}`),
          checked: Boolean(a.checked),
          value: String(a.value || '')
        }))
      : baseData.attunementsList;

  const spIn =
    isRecord(wrapper.spells) && ('prepared' in wrapper.spells || 'book' in wrapper.spells)
      ? wrapper.spells
      : { mode: 'cards', prepared: [], book: [], granted: [], slotless: [] };
  const customSpells: CustomSpellEntry[] = Array.isArray(spIn.custom) ? cloneDeep(spIn.custom as CustomSpellEntry[]) : [];
  const prepared = Array.isArray(spIn.prepared) ? spIn.prepared.map(extractSpellRefString).filter(Boolean) : [];
  const book = Array.isArray(spIn.book) ? spIn.book.map(extractSpellRefString).filter(Boolean) : [];
  const granted = Array.isArray(spIn.granted) ? cloneDeep(spIn.granted) : [];
  const slotless = Array.isArray(spIn.slotless) ? spIn.slotless.map(extractSpellRefString).filter(Boolean) : [];

  if (!prepared.length && !book.length && isRecord(inner.text)) {
    for (let lvl = 0; lvl <= 9; lvl++) {
      const blk = inner.text[`spells-level-${lvl}`];
      if (!blk) continue;
      const lines = tiptapToPlainText(blk)
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const line of lines) {
        const cleanName = line.replace(/^[-•*[\]xX\s]+/, '').trim();
        if (!cleanName) continue;
        const resolved = resolveSpellRef(cleanName, customSpells);
        if (resolved.isUnresolved) {
          const cid = `custom_sp_${makeId('sp')}`;
          customSpells.push({ id: cid, name: cleanName, level: lvl });
          prepared.push(cid);
        } else {
          prepared.push(resolved.ref);
        }
      }
    }
  }

  const nameVal = isRecord(inner.name)
    ? String(inner.name.value || 'Импортированный персонаж')
    : String(inner.name || 'Импортированный персонаж');

  const spInfoIn = isRecord(inner.spellsInfo) ? inner.spellsInfo : {};
  const spBaseIn = isRecord(spInfoIn.base) ? spInfoIn.base : {};
  const spSaveIn = isRecord(spInfoIn.save) ? spInfoIn.save : {};
  const spModIn = isRecord(spInfoIn.mod) ? spInfoIn.mod : {};

  const autoProf = Math.ceil((Number(info.level.value) || 1) / 4) + 1;
  const customProf =
    Number(inner.proficiencyCustom) > 0
      ? Number(inner.proficiencyCustom)
      : Number(inner.proficiency) > 0 && Number(inner.proficiency) !== autoProf
        ? Number(inner.proficiency)
        : undefined;

  const normalizedData: LssInnerData = {
    ...baseData,
    ...inner,
    jsonType: 'character',
    template: typeof inner.template === 'string' ? inner.template : 'default',
    name: { value: nameVal },
    info,
    subInfo,
    spellsInfo: {
      ...spInfoIn,
      base: { name: 'base', value: String(spBaseIn.value || ''), code: String(spBaseIn.code || '') },
      save: { name: 'save', value: String(spSaveIn.value ?? '') },
      mod: { name: 'mod', value: String(spModIn.value ?? '') }
    },
    spells: isRecord(inner.spells) ? (cloneDeep(inner.spells) as LssInnerData['spells']) : {},
    spellsPact: isRecord(inner.spellsPact) ? (cloneDeep(inner.spellsPact) as LssInnerData['spellsPact']) : {},
    bonuses: Array.isArray(inner.bonuses) ? cloneDeep(inner.bonuses as SheetBonus[]) : [],
    effects: Array.isArray(inner.effects) ? cloneDeep(inner.effects as LssInnerData['effects']) : [],
    proficiency: autoProf,
    ...(customProf !== undefined ? { proficiencyCustom: customProf } : {}),
    stats,
    saves,
    skills,
    vitality,
    attunementsList,
    weaponsList,
    text,
    coins,
    resources: isRecord(inner.resources) ? (cloneDeep(inner.resources) as LssInnerData['resources']) : {},
    conditions: conds,
    exhaustion: Math.max(0, Math.min(6, Number(inner.exhaustion) || 0)),
    inspiration: Boolean(inner.inspiration),
    avatar: isRecord(inner.avatar) ? cloneDeep(inner.avatar) : null,
    prof: { ...baseData.prof, ...(isRecord(inner.prof) ? (inner.prof as LssInnerData['prof']) : {}) },
    createdAt: typeof inner.createdAt === 'string' ? inner.createdAt : new Date().toISOString()
  };

  return {
    id: existingId || makeId('char'),
    updatedAt: existingUpdatedAt || new Date().toISOString(),
    dmNotes: existingDmNotes,
    lss: {
      jsonType: 'character',
      version: '2',
      edition,
      sheetEdition,
      spells: {
        mode: spIn.mode === 'text' ? 'text' : 'cards',
        prepared,
        book,
        granted,
        slotless,
        custom: customSpells
      },
      disabledBlocks: normalizeDisabledBlocks(wrapper.disabledBlocks),
      data: normalizedData
    }
  };
}

export const importLssJson = wrapSingleLssDoc;

export function exportLssV2Json(charEntry: CharacterRecord): string {
  const lss = charEntry?.lss ? cloneDeep(charEntry.lss) : createBlankCharacter().lss;
  const dataCopy = cloneDeep(lss.data);
  dataCopy.jsonType = 'character';

  const sp = lss.spells || { mode: 'cards', prepared: [], book: [], granted: [], slotless: [] };
  const exportObj = {
    jsonType: 'character',
    version: '2',
    edition: lss.edition === '2024' ? '2024' : '2014',
    sheetEdition: lss.sheetEdition === '2024' ? '2024' : '2014',
    spells: {
      mode: sp.mode === 'text' ? 'text' : 'cards',
      prepared: Array.isArray(sp.prepared) ? sp.prepared : [],
      book: Array.isArray(sp.book) ? sp.book : [],
      granted: Array.isArray(sp.granted) ? sp.granted : [],
      slotless: Array.isArray(sp.slotless) ? sp.slotless : [],
      ...(Array.isArray(sp.custom) && sp.custom.length ? { custom: sp.custom } : {})
    },
    disabledBlocks: normalizeDisabledBlocks(lss.disabledBlocks),
    data: JSON.stringify(dataCopy)
  };
  return JSON.stringify(exportObj, null, 2);
}

export const exportLssJson = exportLssV2Json;

// ============================================================================
// SHORT & LONG REST
// ============================================================================

export type HitDieRollFn = (sides: number, conMod: number, label: string) => number;

export function applyShortRest(
  charEntry: CharacterRecord,
  hitDiceSpendMap: Record<string, number> = {},
  rollFn: HitDieRollFn | null = null
): { healed: number; rollLogs: string[]; disabledEffects: number } {
  const derived = computeDerived(charEntry);
  const data = charEntry.lss.data;
  const vit = data.vitality;
  const conMod = derived.stats.con?.mod || 0;

  let healed = 0;
  const rollLogs: string[] = [];
  const primaryDie = String(vit['hit-die']?.value || 'd8').toLowerCase();
  const multi = vit['hp-dice-multi'];
  const hasMulti = isRecord(multi) && Object.keys(multi).length > 0;

  for (const [dieKey, countRaw] of Object.entries(hitDiceSpendMap || {})) {
    const cnt = Math.max(0, Math.trunc(Number(countRaw) || 0));
    if (!cnt) continue;

    if (hasMulti && multi[dieKey] !== undefined) {
      const entry = multi[dieKey];
      const avail = Math.max(
        0,
        Math.trunc(Number(isRecord(entry) ? (entry.current ?? entry.value ?? 0) : entry) || 0)
      );
      const spend = Math.min(cnt, avail);
      if (spend <= 0) continue;
      if (isRecord(entry)) entry.current = avail - spend;
      else multi[dieKey] = avail - spend;

      const sides = parseInt(String(dieKey).replace(/\D/g, ''), 10) || 8;
      for (let i = 0; i < spend; i++) {
        const r = rollFn
          ? rollFn(sides, conMod, `Кость хитов (${dieKey})`)
          : Math.floor(Math.random() * sides) + 1 + conMod;
        healed += Math.max(0, r);
        rollLogs.push(`${dieKey}: +${Math.max(0, r)}`);
      }
    } else {
      const avail = Math.max(0, Math.trunc(Number(vit['hp-dice-current']?.value ?? derived.level)));
      const spend = Math.min(cnt, avail);
      if (spend <= 0) continue;
      vit['hp-dice-current'] = { value: avail - spend };
      const sides = parseInt(String(dieKey || primaryDie).replace(/\D/g, ''), 10) || 8;
      for (let i = 0; i < spend; i++) {
        const r = rollFn
          ? rollFn(sides, conMod, `Кость хитов (${dieKey || primaryDie})`)
          : Math.floor(Math.random() * sides) + 1 + conMod;
        healed += Math.max(0, r);
        rollLogs.push(`${dieKey || primaryDie}: +${Math.max(0, r)}`);
      }
    }
  }

  if (healed > 0) {
    const nextHp = Math.min(derived.hpMax, derived.hpCurrent + healed);
    vit['hp-current'] = { value: nextHp };
    if (nextHp > 0) {
      vit.isDying = false;
      vit.deathFails = 0;
      vit.deathSuccesses = 0;
    }
  }

  for (const k of Object.keys(data.spellsPact || {})) {
    const slot = data.spellsPact[k];
    if (slot && typeof slot === 'object') {
      slot.filled = 0;
    }
  }

  for (const [id, res] of Object.entries(data.resources || {})) {
    if (!res || res.isDeleted || !res.isShortRest) continue;
    const calc = derived.resources[id];
    const maxVal = calc?.resolvedMax ?? (Number(res.max) || 0);
    const gain = calc?.resolvedShortRegain ?? maxVal;
    res.current = Math.min(maxVal, Math.max(0, (Number(res.current) || 0) + gain));
  }

  let disabledEffects = 0;
  for (const eff of data.effects || []) {
    if (!eff.disabled && eff.ends === 'short-rest') {
      eff.disabled = true;
      disabledEffects++;
    }
  }

  charEntry.updatedAt = new Date().toISOString();
  return { healed, rollLogs, disabledEffects };
}

export function applyLongRest(charEntry: CharacterRecord): {
  hpRestored: number;
  disabledEffects: number;
  exhaustion: number;
} {
  const data = charEntry.lss.data;
  const vit = data.vitality;

  if ((Number(data.exhaustion) || 0) > 0) {
    data.exhaustion = Math.max(0, Number(data.exhaustion) - 1);
  }

  let disabledEffects = 0;
  for (const eff of data.effects || []) {
    if (!eff.disabled && (eff.ends === 'short-rest' || eff.ends === 'long-rest')) {
      eff.disabled = true;
      disabledEffects++;
    }
  }

  const derived = computeDerived(charEntry);

  vit['hp-current'] = { value: derived.hpMax };
  vit['hp-temp'] = { value: 0 };
  vit.isDying = false;
  vit.deathFails = 0;
  vit.deathSuccesses = 0;

  const regainDice = Math.max(1, Math.floor(derived.level / 2));
  const curDice = Number(vit['hp-dice-current']?.value ?? 0);
  vit['hp-dice-current'] = { value: Math.min(derived.level, curDice + regainDice) };

  for (let lvl = 1; lvl <= 9; lvl++) {
    const k = `slots-${lvl}`;
    if (data.spells?.[k]) data.spells[k].filled = 0;
    if (data.spellsPact?.[k]) data.spellsPact[k].filled = 0;
  }

  for (const [id, res] of Object.entries(data.resources || {})) {
    if (!res || res.isDeleted) continue;
    if (res.isShortRest || res.isLongRest) {
      const calc = derived.resources[id];
      res.current = calc?.resolvedMax ?? (Number(res.max) || 0);
    }
  }

  charEntry.updatedAt = new Date().toISOString();
  return { hpRestored: derived.hpMax, disabledEffects, exhaustion: data.exhaustion };
}
