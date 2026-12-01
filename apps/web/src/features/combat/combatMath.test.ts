import { describe, expect, it } from 'vitest';
import type { CombatLogEntry } from '@greyhawk/shared';
import {
  aggregateCombatStats,
  buildD20Formula,
  calculateAdjustedDamage,
  parseMonsterSaves,
  parseMonsterSkills,
  sortCombatants,
  sortCombatStats
} from './combatMath';

describe('combatMath', () => {
  it('builds normal, advantage, and disadvantage d20 formulas', () => {
    expect(buildD20Formula(5, 'normal')).toBe('1d20+5');
    expect(buildD20Formula(-2, 'adv')).toBe('2d20kh1-2');
    expect(buildD20Formula(0, 'dis')).toBe('2d20kl1');
  });

  it('parses monster saving throws and skills with fallback to base ability mods', () => {
    const stats = { str: 16, dex: 14, con: 12, int: 8, wis: 10, cha: 18 };
    const saves = parseMonsterSaves('Лов +6, Мдр +4, Хар +8', stats);
    expect(saves.str).toEqual({ bonus: 3, proficient: false });
    expect(saves.dex).toEqual({ bonus: 6, proficient: true });
    expect(saves.wis).toEqual({ bonus: 4, proficient: true });
    expect(saves.cha).toEqual({ bonus: 8, proficient: true });

    const skills = parseMonsterSkills('Внимательность +7, Скрытность +5', stats);
    expect(skills.perception).toEqual({ bonus: 7, proficient: true });
    expect(skills.stealth).toEqual({ bonus: 5, proficient: true });
    expect(skills.athletics).toEqual({ bonus: 3, proficient: false });
  });

  it('aggregates and sorts damage dealt, healing done, and damage taken from combat log', () => {
    const log: CombatLogEntry[] = [
      {
        id: '1',
        round: 1,
        type: 'damage',
        actorName: 'Лаура',
        actorIsPlayer: true,
        targetName: 'Гоблин',
        amount: 14,
        createdAt: '2026-11-29T10:00:00Z'
      },
      {
        id: '2',
        round: 1,
        type: 'damage',
        actorName: 'Лаура',
        actorIsPlayer: true,
        targetName: 'Гоблин',
        amount: 9,
        createdAt: '2026-11-29T10:01:00Z'
      },
      {
        id: '3',
        round: 1,
        type: 'heal',
        actorName: 'Жрец',
        actorIsPlayer: true,
        targetName: 'Лаура',
        amount: 18,
        createdAt: '2026-11-29T10:02:00Z'
      }
    ];

    const aggregated = aggregateCombatStats(log);
    const byDamage = sortCombatStats(aggregated, 'damage');
    expect(byDamage[0].actorName).toBe('Лаура');
    expect(byDamage[0].damageDealt).toBe(23);
    expect(byDamage[0].hitsCount).toBe(2);

    const byHeal = sortCombatStats(aggregated, 'heal');
    expect(byHeal[0].actorName).toBe('Жрец');
    expect(byHeal[0].healingDone).toBe(18);

    const byTaken = sortCombatStats(aggregated, 'taken');
    expect(byTaken[0].actorName).toBe('Гоблин');
    expect(byTaken[0].damageTaken).toBe(23);
  });

  it('sorts combatants by initiative, hp, ac, and players/monsters', () => {
    const list = [
      { id: '1', name: 'Гоблин', hp: 5, maxHp: 7, ac: 15, initiative: 12, isPlayer: false },
      { id: '2', name: 'Лаура', hp: 42, maxHp: 50, ac: 16, initiative: 19, isPlayer: true },
      { id: '3', name: 'Огр', hp: 59, maxHp: 59, ac: 11, initiative: 8, isPlayer: false }
    ];

    expect(sortCombatants(list, 'initiative').map((c) => c.name)).toEqual(['Лаура', 'Гоблин', 'Огр']);
    expect(sortCombatants(list, 'hp-asc').map((c) => c.name)).toEqual(['Гоблин', 'Лаура', 'Огр']);
    expect(sortCombatants(list, 'ac-desc').map((c) => c.name)).toEqual(['Лаура', 'Гоблин', 'Огр']);
    expect(sortCombatants(list, 'monsters-first').map((c) => c.name)).toEqual(['Гоблин', 'Огр', 'Лаура']);
  });

  it('calculates resistance, vulnerability, immunity, and nonmagical physical damage', () => {
    const defenses = {
      dr: 'холод; дробящий, колющий и рубящий от немагических атак',
      di: 'огонь, яд',
      dv: 'излучение'
    };

    expect(calculateAdjustedDamage(15, 'fire', defenses)).toMatchObject({
      finalAmount: 0,
      kind: 'immune'
    });
    expect(calculateAdjustedDamage(15, 'cold', defenses)).toMatchObject({
      finalAmount: 7,
      kind: 'resistant'
    });
    expect(calculateAdjustedDamage(12, 'radiant', defenses)).toMatchObject({
      finalAmount: 24,
      kind: 'vulnerable'
    });
    expect(calculateAdjustedDamage(11, 'slashing', defenses, false)).toMatchObject({
      finalAmount: 5,
      kind: 'resistant'
    });
    expect(calculateAdjustedDamage(11, 'slashing', defenses, true)).toMatchObject({
      finalAmount: 11,
      kind: 'normal'
    });
  });
});
