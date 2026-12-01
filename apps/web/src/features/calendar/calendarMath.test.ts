import { describe, expect, it } from 'vitest';
import {
  advanceMinutesToTimeOfDay,
  computeDayHourlyWeather,
  computeDayWeatherSummary,
  computeWeatherForHour,
  DAYS_PER_YEAR,
  DEFAULT_TEMPERATE_REGION,
  DEFAULT_WEATHER_REGIONS,
  formatDayKeyLabel,
  getMoonPhases,
  mergeWeatherRegions,
  minutesToOerthDate,
  oerthDateToMinutes,
  parseDayKey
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

  it('advances forward cleanly to morning 06, noon 12, evening 18, and midnight 00', () => {
    const morning9 = oerthDateToMinutes({ year: 591, periodIndex: 5, dayInPeriod: 1, hour: 9, minute: 30 });

    const noonSameDay = minutesToOerthDate(advanceMinutesToTimeOfDay(morning9, 12));
    expect(noonSameDay.dayInPeriod).toBe(1);
    expect(noonSameDay.hour).toBe(12);
    expect(noonSameDay.minute).toBe(0);

    const eveningSameDay = minutesToOerthDate(advanceMinutesToTimeOfDay(morning9, 18));
    expect(eveningSameDay.dayInPeriod).toBe(1);
    expect(eveningSameDay.hour).toBe(18);

    const midnightNextDay = minutesToOerthDate(advanceMinutesToTimeOfDay(morning9, 0));
    expect(midnightNextDay.dayInPeriod).toBe(2);
    expect(midnightNextDay.hour).toBe(0);
    expect(midnightNextDay.minute).toBe(0);

    const morningNextDay = minutesToOerthDate(advanceMinutesToTimeOfDay(morning9, 6));
    expect(morningNextDay.dayInPeriod).toBe(2);
    expect(morningNextDay.hour).toBe(6);

    const exactNoon = oerthDateToMinutes({ year: 591, periodIndex: 5, dayInPeriod: 1, hour: 12, minute: 0 });
    const nextNoon = minutesToOerthDate(advanceMinutesToTimeOfDay(exactNoon, 12));
    expect(nextNoon.dayInPeriod).toBe(2);
    expect(nextNoon.hour).toBe(12);
  });

  it('builds 24 hourly weather entries and formats day keys cleanly', () => {
    const hourly = computeDayHourlyWeather(591, 215222, 98, DEFAULT_TEMPERATE_REGION);
    expect(hourly).toHaveLength(24);
    expect(hourly[0].hour).toBe(0);
    expect(hourly[0].timeLabel).toBe('00:00');
    expect(hourly[23].hour).toBe(23);
    expect(hourly[23].timeLabel).toBe('23:00');
    expect(hourly[12]).toMatchObject(computeWeatherForHour(591, 215222, 98, 12, DEFAULT_TEMPERATE_REGION));

    expect(parseDayKey('591-5-12')).toEqual({ year: 591, periodIndex: 5, dayInPeriod: 12 });
    expect(formatDayKeyLabel('591-5-12')).toBe('12 Посевень, 591 ОЛ');
  });

  it('provides standard climate regions and merges custom regions cleanly', () => {
    expect(Object.keys(DEFAULT_WEATHER_REGIONS)).toEqual(
      expect.arrayContaining(['temperate', 'desert', 'northern', 'mountains', 'forest', 'swamp'])
    );
    const baseMerged = mergeWeatherRegions(undefined);
    expect(baseMerged.desert.name).toBe('Пустыня');
    expect(baseMerged.swamp.name).toBe('Болота');

    const merged = mergeWeatherRegions({
      ...DEFAULT_WEATHER_REGIONS,
      custom_ash: { id: 'custom_ash', name: 'Пепельные земли', summerMeanTemp: 42, winterMeanTemp: 15 }
    });
    expect(merged.desert.name).toBe('Пустыня');
    expect(merged.swamp.name).toBe('Болота');
    expect(merged.custom_ash.name).toBe('Пепельные земли');

    const desertNoon = computeWeatherForHour(591, 215222, 160, 14, merged.desert);
    const northernNoon = computeWeatherForHour(591, 215222, 160, 14, merged.northern);
    expect(desertNoon.tempC).toBeGreaterThan(northernNoon.tempC);
  });

  it('computes daily average weather summary and preserves edited/deleted regions', () => {
    const summary = computeDayWeatherSummary(591, 215222, 98, DEFAULT_TEMPERATE_REGION);
    expect(summary.hours).toHaveLength(24);
    expect(summary.minTempC).toBeLessThanOrEqual(summary.avgTempC);
    expect(summary.avgTempC).toBeLessThanOrEqual(summary.maxTempC);
    expect(summary.dominantCondition.length).toBeGreaterThan(0);

    const editedRegions = mergeWeatherRegions({
      desert: { ...DEFAULT_WEATHER_REGIONS.desert, name: 'Пылающая пустыня', summerMeanTemp: 45 },
      custom_1: { id: 'custom_1', name: 'Арктика', summerMeanTemp: -2, winterMeanTemp: -35 }
    });
    expect(editedRegions.desert.name).toBe('Пылающая пустыня');
    expect(editedRegions.desert.summerMeanTemp).toBe(45);
    expect(editedRegions.northern).toBeUndefined();
    expect(editedRegions.custom_1.name).toBe('Арктика');
  });
});
