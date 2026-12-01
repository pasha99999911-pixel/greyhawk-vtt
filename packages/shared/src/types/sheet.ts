export type SheetEdition = '2014' | '2024';

export type AbilityKey = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
export type AbilityCode = 'STR' | 'DEX' | 'CON' | 'INT' | 'WIS' | 'CHA';

export type RollState = 'normal' | 'advantage' | 'disadvantage';

export type BonusMode =
  | 'add'
  | 'set'
  | 'upgrade'
  | 'downgrade'
  | 'multiply'
  | 'advantage'
  | 'disadvantage';

export interface ScalarField<T = string | number | boolean | null> {
  name?: string;
  value: T;
}

export interface TiptapMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface TiptapNode {
  type: string;
  attrs?: Record<string, unknown>;
  text?: string;
  marks?: TiptapMark[];
  content?: TiptapNode[];
}

export interface TiptapDoc {
  type: 'doc';
  content?: TiptapNode[];
}

export interface TextBlockEntry {
  value: {
    data: TiptapDoc;
  };
}

export interface DisabledBlocks {
  'info-left': string[];
  'info-right': string[];
  'subinfo-left': string[];
  'subinfo-right': string[];
  'notes-left': string[];
  'notes-right': string[];
  [key: string]: string[];
}

export interface ClassicLayoutConfig {
  hiddenBlocks?: string[];
  customTitles?: Record<string, string>;
}

export interface SheetBonusSource {
  type?: string;
  refId?: string;
  label?: string;
}

export interface SheetBonus {
  id?: string;
  label?: string;
  target: string;
  mode: BonusMode;
  value?: number | string;
  expr?: string;
  priority?: number;
  disabled?: boolean;
  source?: SheetBonusSource;
}

export interface SheetEffect {
  id: string;
  label?: string;
  disabled?: boolean;
  ends?: 'short-rest' | 'long-rest' | 'manual' | string;
  [key: string]: unknown;
}

export interface SheetStatEntry {
  name: AbilityKey;
  score: number;
  value?: number;
  [key: string]: unknown;
}

export interface SheetSaveEntry {
  name: AbilityKey;
  isProf: boolean | 0 | 1 | 2;
  bonus?: number;
  bonusExpr?: string;
  customModifier?: string | number | null;
  [key: string]: unknown;
}

export interface SheetSkillEntry {
  name: string;
  baseStat: AbilityKey;
  isProf: boolean | 0 | 1 | 2;
  bonus?: number;
  bonusExpr?: string;
  customModifier?: string | number | null;
  customPassive?: string | number | null;
  [key: string]: unknown;
}

export interface SheetWeapon {
  id: string;
  name: ScalarField<string>;
  dmg: ScalarField<string>;
  ability: AbilityKey | 'none';
  isProf: boolean;
  dmgType: ScalarField<string>;
  notes: ScalarField<string>;
  notesVisibility: boolean;
  modBonus?: ScalarField<number | string>;
  modCustom?: ScalarField<number | string>;
  [key: string]: unknown;
}

export interface SheetAttunement {
  id: string;
  checked: boolean;
  value: string;
}

export interface SheetResource {
  id?: string;
  name?: string;
  current?: number;
  max?: number;
  maxExpr?: string;
  shortRestRegain?: string | number;
  isShortRest?: boolean;
  isLongRest?: boolean;
  isDeleted?: boolean;
  icon?: string;
  location?: string;
  [key: string]: unknown;
}

export interface SpellSlotEntry {
  value?: number;
  filled?: number;
  [key: string]: unknown;
}

export interface CustomSpellEntry {
  id?: string;
  slug?: string;
  name: string;
  en?: string;
  name_en?: string;
  level?: number;
  school?: string;
  castingTime?: string;
  casting_time?: string;
  range?: string;
  components?: string;
  duration?: string;
  source?: string;
  concentration?: boolean;
  ritual?: boolean;
  notes?: string;
  description?: string;
  desc?: string;
  higherLevels?: string;
  higher_levels?: string;
  [key: string]: unknown;
}

export interface LssSpellsBlock {
  mode: 'cards' | 'text';
  prepared: string[];
  book: string[];
  granted: unknown[];
  slotless: string[];
  custom?: CustomSpellEntry[];
}

export interface SheetVitality {
  'hp-current': ScalarField<number>;
  'hp-temp': ScalarField<number>;
  'hp-max': ScalarField<number>;
  'hp-max-bonus': ScalarField<number>;
  'hit-die': ScalarField<string>;
  'hp-dice-current': ScalarField<number>;
  'hp-dice-multi': Record<string, { current?: number; value?: number } | number>;
  darkvision: ScalarField<number>;
  speed: ScalarField<string | number>;
  ac: ScalarField<string | number>;
  shield: { value: boolean; mod: string | number };
  initiative: ScalarField<string | number | null>;
  isDying: boolean;
  deathFails: number;
  deathSuccesses: number;
  [key: string]: unknown;
}

export interface LssInnerData {
  jsonType: 'character';
  template: string;
  name: ScalarField<string>;
  info: {
    charClass: ScalarField<string>;
    charSubclass: ScalarField<string>;
    level: ScalarField<number>;
    background: ScalarField<string>;
    playerName: ScalarField<string>;
    race: ScalarField<string>;
    subrace: ScalarField<string>;
    alignment: ScalarField<string>;
    experience: ScalarField<number>;
    size: ScalarField<string>;
    [key: string]: ScalarField<unknown>;
  };
  subInfo: {
    age: ScalarField<string>;
    height: ScalarField<string>;
    weight: ScalarField<string>;
    eyes: ScalarField<string>;
    skin: ScalarField<string>;
    hair: ScalarField<string>;
    [key: string]: ScalarField<unknown>;
  };
  spellsInfo: {
    base: { name: string; value: string; code: string };
    save: { name: string; value: string };
    mod: { name: string; value: string };
    [key: string]: unknown;
  };
  spells: Record<string, SpellSlotEntry>;
  spellsPact: Record<string, SpellSlotEntry>;
  bonuses: SheetBonus[];
  effects: SheetEffect[];
  proficiency: number;
  proficiencyCustom?: number;
  stats: Record<AbilityKey, SheetStatEntry>;
  saves: Record<AbilityKey, SheetSaveEntry>;
  skills: Record<string, SheetSkillEntry>;
  vitality: SheetVitality;
  attunementsList: SheetAttunement[];
  weaponsList: SheetWeapon[];
  text: Record<string, TextBlockEntry>;
  coins: Record<'cp' | 'sp' | 'ep' | 'gp' | 'pp', ScalarField<number>>;
  resources: Record<string, SheetResource>;
  conditions: string[];
  exhaustion: number;
  inspiration: boolean;
  avatar: Record<string, unknown> | null;
  prof: Record<string, ScalarField<boolean>>;
  classicLayout?: ClassicLayoutConfig;
  createdAt: string;
  [key: string]: unknown;
}

export interface LssCharacterDoc {
  jsonType: 'character';
  version: '2';
  edition: SheetEdition;
  sheetEdition: SheetEdition;
  spells: LssSpellsBlock;
  disabledBlocks: DisabledBlocks;
  data: LssInnerData;
}

export interface CharacterRecord {
  id: string;
  accountId?: string;
  isActiveForAccount?: boolean;
  updatedAt: string;
  dmNotes?: string;
  lss: LssCharacterDoc;
}

export interface SheetSummary {
  id: string;
  name: string;
  charClass: string;
  charSubclass: string;
  level: number;
  race: string;
  background: string;
  hpCurrent: number;
  hpMax: number;
  hpTemp: number;
  ac: number;
  initiative: number;
  speed: string;
  proficiency: number;
  passivePerception: number;
  exhaustion: number;
  conditions: string[];
  inspiration: boolean;
  updatedAt: string;
}

export interface FormulaContext {
  PROF: number;
  LVL: number;
  STR?: number;
  DEX?: number;
  CON?: number;
  INT?: number;
  WIS?: number;
  CHA?: number;
  [key: string]: number | undefined;
}

export interface BonusLayerEntry {
  label: string;
  value: number;
  mode: BonusMode;
}

export interface AppliedLayersResult {
  value: number;
  layers: BonusLayerEntry[];
  rollState: RollState;
  rollNotes: string[];
}

export interface DerivedStat {
  key: AbilityKey;
  code: AbilityCode;
  label: string;
  short: string;
  baseScore: number;
  score: number;
  mod: number;
  layers: BonusLayerEntry[];
}

export interface DerivedSave {
  key: AbilityKey;
  label: string;
  profRank: 0 | 1 | 2;
  total: number;
  rollState: RollState;
  layers: BonusLayerEntry[];
}

export interface DerivedSkill {
  key: string;
  label: string;
  baseStat: AbilityKey;
  profRank: 0 | 1 | 2;
  total: number;
  rollState: RollState;
  layers: BonusLayerEntry[];
}

export interface DerivedWeapon {
  raw: SheetWeapon;
  id: string;
  name: string;
  ability: AbilityKey | 'none';
  isProf: boolean;
  attackBonus: number;
  attackRollState: RollState;
  attackLayers: BonusLayerEntry[];
  rawDamage: string;
  damageFormula: string;
  damageType: string;
  notes: string;
  notesVisible: boolean;
}

export interface DerivedResource extends SheetResource {
  id: string;
  resolvedMax: number;
  resolvedShortRegain: number;
  current: number;
}

export interface DerivedSpellSlot {
  max: number;
  filled: number;
}

export interface DerivedSheet {
  edition: SheetEdition;
  sheetEdition: SheetEdition;
  level: number;
  proficiency: number;
  d20ExhaustionPenalty: number;
  ctx: FormulaContext;
  stats: Record<AbilityKey, DerivedStat>;
  saves: Record<AbilityKey, DerivedSave>;
  skills: Record<string, DerivedSkill>;
  passives: {
    perception: number;
    insight: number;
    investigation: number;
  };
  ac: number;
  acLayers: BonusLayerEntry[];
  hasShield: boolean;
  hpCurrent: number;
  hpMax: number;
  hpTemp: number;
  hpMaxLayers: BonusLayerEntry[];
  initiative: number;
  initiativeRollState: RollState;
  initiativeLayers: BonusLayerEntry[];
  speed: number;
  speedLayers: BonusLayerEntry[];
  sizeInfo: { key: string; label: string; carryMult: number };
  carryCapacity: number;
  jumpHigh: number;
  jumpLong: number;
  exhaustion: number;
  conditions: string[];
  inspiration: boolean;
  weapons: DerivedWeapon[];
  spellcasting: {
    ability: string;
    abilityMod: number;
    dc: number;
    attack: number;
    slots: Record<number, DerivedSpellSlot>;
    pactSlots: Record<number, DerivedSpellSlot>;
  };
  resources: Record<string, DerivedResource>;
  totalGp: number;
}

export interface SpellCardItem {
  ref: string;
  dbKey?: string;
  isCustom?: boolean;
  isUnresolved?: boolean;
  name: string;
  en: string;
  level: number;
  school: string;
  castingTime: string;
  range: string;
  components: string;
  duration: string;
  classes?: string;
  source?: string;
  sourceName?: string;
  homebrew?: boolean;
  concentration: boolean;
  ritual: boolean;
  notes?: string;
  description: string;
  higherLevels?: string;
}
