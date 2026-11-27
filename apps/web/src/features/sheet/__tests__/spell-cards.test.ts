import { describe, expect, it } from 'vitest';
import type { SpellCardItem } from '@greyhawk/shared';
import { buildCardEntries, normalizeSpellCardData } from '../cards/spellCardSlicer';

describe('spellCardSlicer', () => {
  it('normalizes casting time, components, school and duration concisely', () => {
    const normalized = normalizeSpellCardData({
      ref: 'fireball',
      name: 'Огненный шар',
      en: 'Fireball',
      level: 3,
      school: 'Воплощение (Evocation)',
      castingTime: '1 действие',
      range: '150 футов',
      components: 'В, С, М (шарик гуано и серы)',
      duration: 'Концентрация, вплоть до 1 минуты',
      concentration: true,
      ritual: false,
      description: 'Яркий луч вылетает из вашего пальца.'
    });

    expect(normalized).not.toBeNull();
    expect(normalized?.school).toBe('Воплощение');
    expect(normalized?.castingTime).toBe('Действие');
    expect(normalized?.components).toBe('В С М (шарик гуано и серы)');
    expect(normalized?.duration).toBe('до 1 минуты');
  });

  it('splits long spells into multiple parts with 1/N..N/N counters', () => {
    const longDesc = Array.from(
      { length: 18 },
      (_, idx) =>
        `Абзац ${idx + 1}: Вы творите сложную формулу магии Грейхока, охватывающую 30-футовую сферу и наносящую 8к6 урона огнём всем целям в области действия.`
    ).join('\n');

    const spells: SpellCardItem[] = [
      {
        ref: 'shield',
        name: 'Щит',
        en: 'Shield',
        level: 1,
        school: 'Ограждение',
        castingTime: '1 реакция',
        range: 'На себя',
        components: 'В, С',
        duration: '1 раунд',
        concentration: false,
        ritual: false,
        description: 'Невидимый барьер защищает вас и даёт +5 к КД.'
      },
      {
        ref: 'wish_long',
        name: 'Исполнение желаний',
        en: 'Wish',
        level: 9,
        school: 'Вызов',
        castingTime: '1 действие',
        range: 'На себя',
        components: 'В',
        duration: 'Мгновенная',
        concentration: false,
        ritual: false,
        description: longDesc,
        higherLevels: 'Эффект усиливается при наложении с ячейкой 9 круга.'
      }
    ];

    const entries = buildCardEntries(spells);
    const shortParts = entries.filter((e) => e.sp.ref === 'shield');
    const longParts = entries.filter((e) => e.sp.ref === 'wish_long');

    expect(shortParts).toHaveLength(1);
    expect(shortParts[0].partIdx).toBe(1);
    expect(shortParts[0].totalParts).toBe(1);

    expect(longParts.length).toBeGreaterThanOrEqual(2);
    expect(longParts[0].partIdx).toBe(1);
    expect(longParts[0].totalParts).toBe(longParts.length);
    expect(longParts[longParts.length - 1].partIdx).toBe(longParts.length);
  });
});
