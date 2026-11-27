import { describe, expect, it } from 'vitest';
import {
  computeWeatherForHour,
  DAYS_PER_YEAR,
  DEFAULT_TEMPERATE_REGION,
  getMoonPhases,
  minutesToOerthDate,
  oerthDateToMinutes
} from './calendarMath';

describe('calendarMath', () => {
  it('converts Oerth date to minutes and back losslessly', () => {
    const mins = oerthDateToMinutes({ year: 591, periodIndex: 5, dayInPeriod: 12, hour: 14, minute: 35 });
    const parsed = minutesToOerthDate(mins);
    expect(parsed.year).toBe(591);
    expect(parsed.periodIndex).toBe(5);
    expect(parsed.period.name).toBe('Посевень');
    expect(parsed.dayInPeriod).toBe(12);
    expect(parsed.hour).toBe(14);
    expect(parsed.minute).toBe(35);
  });

  it('uses 364 days per year across 16 periods', () => {
    const startOf591 = oerthDateToMinutes({ year: 591, dayOfYear: 0, hour: 0, minute: 0 });
    const startOf592 = oerthDateToMinutes({ year: 592, dayOfYear: 0, hour: 0, minute: 0 });
    expect((startOf592 - startOf591) / 1440).toBe(DAYS_PER_YEAR);
    const lastDay = minutesToOerthDate(startOf592 - 60);
    expect(lastDay.year).toBe(591);
    expect(lastDay.dayOfYear).toBe(363);
    expect(lastDay.period.name).toBe('Солнцепад');
  });

  it('cycles Luna in 28 days and Celene in 91 days', () => {
    const d0 = getMoonPhases(1000);
    const d28 = getMoonPhases(1028);
    expect(d28.luna.age).toBe(d0.luna.age);
    expect(d28.luna.name).toBe(d0.luna.name);

    const d91 = getMoonPhases(1091);
    expect(d91.celene.age).toBe(d0.celene.age);
    expect(d91.celene.name).toBe(d0.celene.name);
  });

  it('generates deterministic weather for the same seed, day, hour and region', () => {
    const w1 = computeWeatherForHour(591, 215222, 98, 12, DEFAULT_TEMPERATE_REGION);
    const w2 = computeWeatherForHour(591, 215222, 98, 12, DEFAULT_TEMPERATE_REGION);
    expect(w1).toEqual(w2);
  });
});
