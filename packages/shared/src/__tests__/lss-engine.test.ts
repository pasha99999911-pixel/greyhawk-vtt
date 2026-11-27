import { describe, expect, it } from 'vitest';
import {
  applyLongRest,
  applyShortRest,
  buildSummarySnapshot,
  computeDerived,
  evalAcLayers,
  evalFormula,
  exportLssV2Json,
  normalizeDisabledBlocks,
  plainTextToTiptap,
  resolveActiveBonuses,
  resolveSpellRef,
  tiptapToPlainText,
  toggleTaskItemAt,
  wrapSingleLssDoc
} from '../rules/lss-engine.js';
import { parseDiceFormula, parseDiceSegments, rollDiceExpression } from '../rules/dice.js';

describe('LSS Engine TS port', () => {
  it('calculates proficiency bonus, AC with shield, and 2024 exhaustion penalties', () => {
    const doc = wrapSingleLssDoc({
      edition: '2024',
      data: {
        info: { level: { value: 5 } },
        stats: { dex: { score: 16 } },
        vitality: { ac: { value: '15' }, shield: { value: true, mod: 2 }, 'hp-max': { value: 40 } },
        exhaustion: 2
      }
    });
    const derived = computeDerived(doc);
    expect(derived.proficiency).toBe(3);
    expect(derived.ac).toBe(17);
    // В редакции 2024 каждый уровень истощения даёт -2 к броскам d20 и СЛ спасбросков заклинаний
    expect(derived.d20ExhaustionPenalty).toBe(-4);
    // Скорость уменьшается на 5 фт за уровень истощения в 2024
    expect(derived.speed).toBe(20);
    // Инициатива = DEX (+3) + exhaustion (-4) = -1
    expect(derived.initiative).toBe(-1);
    // СЛ спасброска заклинаний: 8 + 3 (PROF) + 0 - 4 = 7
    expect(derived.spellcasting.dc).toBe(7);
  });

  it('round-trips LSS v2 stringified data JSON', () => {
    const doc = wrapSingleLssDoc({ data: { name: { value: 'Лаура' } } });
    const exported = JSON.parse(exportLssV2Json(doc));
    expect(exported.jsonType).toBe('character');
    expect(exported.version).toBe('2');
    expect(typeof exported.data).toBe('string');
    const reimported = wrapSingleLssDoc(exported);
    expect(reimported.lss.data.name?.value).toBe('Лаура');
  });

  it('applies 2014 exhaustion rules (disadvantage, halved speed, halved max HP)', () => {
    const doc = wrapSingleLssDoc({
      edition: '2014',
      data: {
        info: { level: { value: 6 } },
        stats: { dex: { score: 14 } },
        vitality: { 'hp-max': { value: 50 }, speed: { value: '30' } },
        exhaustion: 4
      }
    });
    const derived = computeDerived(doc);
    expect(derived.d20ExhaustionPenalty).toBe(0);
    expect(derived.hpMax).toBe(25);
    expect(derived.speed).toBe(15);
    expect(derived.skills.stealth.rollState).toBe('disadvantage');
    expect(derived.saves.dex.rollState).toBe('disadvantage');
  });

  it('evaluates layered AC bonuses with set, upgrade, add, and shield', () => {
    const doc = wrapSingleLssDoc({
      data: {
        stats: { dex: { score: 14 } },
        vitality: { ac: { value: '10+[DEX]' }, shield: { value: true, mod: 2 } },
        bonuses: [
          { id: 'b1', label: 'Кольцо защиты', target: 'ac', mode: 'add', value: 1 },
          { id: 'b2', label: 'Кора дуба', target: 'ac', mode: 'upgrade', value: 16 },
          { id: 'b3', label: 'Щит +1', target: 'shield', mode: 'add', value: 1 }
        ]
      }
    });
    const derived = computeDerived(doc);
    // Base AC = 12, shield = 2+1 = 3 -> 15; upgrade to 16; +1 ring = 17
    expect(derived.ac).toBe(17);

    const direct = evalAcLayers(
      doc.lss.data.vitality,
      derived.ctx,
      resolveActiveBonuses(doc.lss.data, derived.ctx)
    );
    expect(direct.ac).toBe(17);
    expect(direct.hasShield).toBe(true);
    expect(direct.layers.length).toBeGreaterThanOrEqual(2);
  });

  it('safely evaluates formulas with variables and functions', () => {
    const ctx = { STR: 4, DEX: 2, PROF: 3, LVL: 7 };
    expect(evalFormula('10 + [DEX] + [PROF]', ctx)).toBe(15);
    expect(evalFormula('max(1, floor([LVL] / 2) + [STR])', ctx)).toBe(7);
    expect(evalFormula('if([LVL] >= 5, [PROF] * 2, [PROF])', ctx)).toBe(6);
    expect(evalFormula('ceil(5 / 2)', ctx)).toBe(3);
    expect(evalFormula('10 + [СИЛ] + [БМ]', ctx)).toBe(17);
    // Malformed formula falls back safely without throwing
    expect(evalFormula('process.exit(1)', ctx, 42)).toBe(42);
  });

  it('computes dynamic resource caps from maxExpr and clamps current', () => {
    const doc = wrapSingleLssDoc({
      data: {
        info: { level: { value: 9 } },
        stats: { cha: { score: 18 } },
        resources: {
          ki: { id: 'ki', name: 'Ци', maxExpr: '[LVL]', current: 15, isShortRest: true },
          bardic: { id: 'bardic', name: 'Вдохновение', maxExpr: 'max(1, [CHA])', current: 2, isShortRest: true }
        }
      }
    });
    const derived = computeDerived(doc);
    expect(derived.resources.ki.resolvedMax).toBe(9);
    expect(derived.resources.ki.current).toBe(9);
    expect(derived.resources.bardic.resolvedMax).toBe(4);
    expect(derived.resources.bardic.current).toBe(2);
  });

  it('builds summary snapshot and normalizes disabledBlocks', () => {
    const doc = wrapSingleLssDoc({
      disabledBlocks: { 'info-left': ['ideals', 'ideals', ''] },
      data: {
        name: { value: 'Торвальд' },
        info: { charClass: { value: 'Паладин' }, level: { value: 7 }, race: { value: 'Дварф' } },
        stats: { wis: { score: 14 } },
        skills: { perception: { name: 'perception', baseStat: 'wis', isProf: true } },
        vitality: { 'hp-current': { value: 45 }, 'hp-max': { value: 60 }, ac: { value: '18' } }
      }
    });
    const summary = buildSummarySnapshot(doc);
    expect(summary.name).toBe('Торвальд');
    expect(summary.charClass).toBe('Паладин');
    expect(summary.level).toBe(7);
    expect(summary.hpCurrent).toBe(45);
    expect(summary.hpMax).toBe(60);
    expect(summary.ac).toBe(18);
    expect(summary.proficiency).toBe(3);
    expect(summary.passivePerception).toBe(15);

    expect(doc.lss.disabledBlocks['info-left']).toEqual(['ideals']);
    expect(normalizeDisabledBlocks(null)['notes-right']).toEqual([]);
  });

  it('toggles TipTap taskItem checkboxes and converts plain text round-trip', () => {
    const block = plainTextToTiptap('[ ] Купить факелы\n[x] Починить щит\nОбычная строка');
    const toggled = toggleTaskItemAt(block, 0, true);
    const plain = tiptapToPlainText(toggled);
    expect(plain).toContain('[x] Купить факелы');
    expect(plain).toContain('[x] Починить щит');
    expect(plain).toContain('Обычная строка');
    // Original block was not mutated
    expect(tiptapToPlainText(block)).toContain('[ ] Купить факелы');
  });

  it('handles short rest and long rest recovery rules', () => {
    const doc = wrapSingleLssDoc({
      edition: '2014',
      data: {
        info: { level: { value: 4 } },
        stats: { con: { score: 14 } },
        vitality: { 'hp-current': { value: 12 }, 'hp-max': { value: 36 }, 'hp-dice-current': { value: 4 }, 'hit-die': { value: 'd8' } },
        spells: { 'slots-1': { value: 4, filled: 3 } },
        spellsPact: { 'slots-1': { value: 2, filled: 2 } },
        resources: {
          sr: { id: 'sr', name: 'Второе дыхание', max: 1, current: 0, isShortRest: true },
          lr: { id: 'lr', name: 'Ярость', max: 3, current: 1, isLongRest: true }
        },
        exhaustion: 2
      }
    });

    const sr = applyShortRest(doc, { d8: 2 }, () => 7);
    expect(sr.healed).toBe(14);
    expect(doc.lss.data.vitality['hp-current'].value).toBe(26);
    expect(doc.lss.data.vitality['hp-dice-current'].value).toBe(2);
    expect(doc.lss.data.spellsPact['slots-1'].filled).toBe(0);
    expect(doc.lss.data.resources.sr.current).toBe(1);
    expect(doc.lss.data.resources.lr.current).toBe(1);

    const lr = applyLongRest(doc);
    expect(lr.hpRestored).toBe(36);
    expect(lr.exhaustion).toBe(1);
    expect(doc.lss.data.vitality['hp-current'].value).toBe(36);
    expect(doc.lss.data.vitality['hp-dice-current'].value).toBe(4);
    expect(doc.lss.data.spells['slots-1'].filled).toBe(0);
    expect(doc.lss.data.resources.lr.current).toBe(3);
  });

  it('resolves LSS spell IDs and slugs using built-in LSS_SPELL_SLUGS map', () => {
    const resolved = resolveSpellRef('fireball', [], {
      fireball: { name: 'Огненный шар', name_en: 'Fireball', level: 3, school: 'Воплощение' }
    });
    expect(resolved.isUnresolved).toBeFalsy();
    expect(resolved.name).toBe('Огненный шар');
    expect(resolved.level).toBe(3);

    const unresolvedMeta = resolveSpellRef('65d3c16df3d820fa1add458b');
    expect(unresolvedMeta.name).toBe('Огненный шар');
    expect(unresolvedMeta.en).toBe('Fireball');
    expect(unresolvedMeta.level).toBe(3);
  });
});

describe('Dice formula parser and roller', () => {
  it('parses Cyrillic and Latin dice formulas with keep-highest and modifiers', () => {
    const p1 = parseDiceFormula('2к6 + 3');
    expect(p1).not.toBeNull();
    expect(p1!.normalized).toBe('2d6+3');
    expect(p1!.modifier).toBe(3);

    const p2 = parseDiceFormula('2d20kh1 + 5');
    expect(p2).not.toBeNull();
    expect(p2!.dice[0].keepMode).toBe('kh');
    expect(p2!.dice[0].keepCount).toBe(1);

    expect(parseDiceFormula('not-a-dice')).toBeNull();
  });

  it('rolls dice deterministically with custom rng and detects crits/fumbles', () => {
    const crit = rollDiceExpression('1d20+5', () => 0.99);
    expect(crit.total).toBe(25);
    expect(crit.isCritical).toBe(true);
    expect(crit.isFumble).toBe(false);

    const fumble = rollDiceExpression('1d20+5', () => 0.0);
    expect(fumble.total).toBe(6);
    expect(fumble.isCritical).toBe(false);
    expect(fumble.isFumble).toBe(true);

    const seq = [0.1, 0.95];
    let i = 0;
    const adv = rollDiceExpression('2d20kh1+2', () => seq[i++]);
    expect(adv.rolls).toEqual([3, 20]);
    expect(adv.total).toBe(22);
    expect(adv.isCritical).toBe(true);
  });

  it('splits prose into text and inline dice segments', () => {
    const segs = parseDiceSegments('Наносит 2к6+3 урона огнём и 1d8 холода.');
    const diceSegs = segs.filter((s) => s.type === 'dice');
    expect(diceSegs).toHaveLength(2);
    expect(diceSegs[0].normalized).toBe('2d6+3');
    expect(diceSegs[1].normalized).toBe('1d8');
  });
});
