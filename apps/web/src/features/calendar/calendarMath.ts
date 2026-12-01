export interface GreyhawkPeriod {
  id: number;
  name: string;
  days: number;
  isFestival: boolean;
  season: 'Зима' | 'Весна' | 'Лето' | 'Осень';
  startDay: number;
}

export interface CalendarDate {
  totalMinutes: number;
  totalDays: number;
  year: number;
  dayOfYear: number;
  periodIndex: number;
  period: GreyhawkPeriod;
  dayInPeriod: number;
  weekdayIndex: number;
  weekdayName: string;
  weekdayShort: string;
  weekOfYear: number;
  hour: number;
  minute: number;
  dayKey: string;
  phaseName: string;
  sunriseText: string;
  sunsetText: string;
}

export interface MoonPhaseInfo {
  name: string;
  phaseIndex: number;
  age: number;
  daysToFull: number;
  isFull: boolean;
}

export interface WeatherRegionConfig {
  id: string;
  name: string;
  summerMeanTemp: number;
  winterMeanTemp: number;
  diurnalAmp: number;
  tempSigma: number;
  precipBias: number;
  windBaseMs: number;
  windBiasDeg: number;
}

export interface WeatherSnapshot {
  tempC: number;
  condition: string;
  precipMm: number;
  windMs: number;
  windDir: string;
  humidity: number;
}

export interface HourlyWeatherPoint extends WeatherSnapshot {
  hour: number;
  timeLabel: string;
  phaseLabel: string;
}

export interface DayWeatherSummary {
  hours: HourlyWeatherPoint[];
  avgTempC: number;
  minTempC: number;
  maxTempC: number;
  dominantCondition: string;
  avgWindMs: number;
  windDir: string;
  totalPrecipMm: number;
}

export const MINUTES_PER_DAY = 1440;
export const DAYS_PER_YEAR = 364;

export const GREYHAWK_PERIODS: GreyhawkPeriod[] = [
  { id: 0, name: 'Студень', days: 7, isFestival: true, season: 'Зима', startDay: 0 },
  { id: 1, name: 'Огнеискатель', days: 28, isFestival: false, season: 'Зима', startDay: 7 },
  { id: 2, name: 'Готовень', days: 28, isFestival: false, season: 'Весна', startDay: 35 },
  { id: 3, name: 'Хладень', days: 28, isFestival: false, season: 'Весна', startDay: 63 },
  { id: 4, name: 'Ростень', days: 7, isFestival: true, season: 'Весна', startDay: 91 },
  { id: 5, name: 'Посевень', days: 28, isFestival: false, season: 'Весна', startDay: 98 },
  { id: 6, name: 'Стадник', days: 28, isFestival: false, season: 'Лето', startDay: 126 },
  { id: 7, name: 'Солнечник', days: 28, isFestival: false, season: 'Лето', startDay: 154 },
  { id: 8, name: 'Щедрень', days: 7, isFestival: true, season: 'Лето', startDay: 182 },
  { id: 9, name: 'Жатвень', days: 28, isFestival: false, season: 'Лето', startDay: 189 },
  { id: 10, name: 'Добрород', days: 28, isFestival: false, season: 'Осень', startDay: 217 },
  { id: 11, name: 'Урожайник', days: 28, isFestival: false, season: 'Осень', startDay: 245 },
  { id: 12, name: 'Хмельник', days: 7, isFestival: true, season: 'Осень', startDay: 273 },
  { id: 13, name: 'Листопад', days: 28, isFestival: false, season: 'Осень', startDay: 280 },
  { id: 14, name: 'Предзимник', days: 28, isFestival: false, season: 'Зима', startDay: 308 },
  { id: 15, name: 'Солнцепад', days: 28, isFestival: false, season: 'Зима', startDay: 336 }
];

export const GREYHAWK_WEEKDAYS = [
  { full: 'Звёздный день', short: 'Зв' },
  { full: 'Солнечный день', short: 'Вс' },
  { full: 'Лунный день', short: 'Пн' },
  { full: 'День Богов', short: 'Бг' },
  { full: 'Водный день', short: 'Вд' },
  { full: 'Земной день', short: 'Зм' },
  { full: 'День Свободы', short: 'Св' }
] as const;

const MOON_PHASE_NAMES = [
  'Новолуние',
  'Молодой серп',
  'Первая четверть',
  'Прибывающая луна',
  'Полнолуние',
  'Убывающая луна',
  'Последняя четверть',
  'Старый серп'
] as const;

const COMPASS_DIRS = ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'] as const;

export const DEFAULT_TEMPERATE_REGION: WeatherRegionConfig = {
  id: 'temperate',
  name: 'Умеренный',
  summerMeanTemp: 23,
  winterMeanTemp: -4,
  diurnalAmp: 6.5,
  tempSigma: 2.6,
  precipBias: 0,
  windBaseMs: 4.5,
  windBiasDeg: 270
};

export const DEFAULT_WEATHER_REGIONS: Record<string, WeatherRegionConfig> = {
  temperate: DEFAULT_TEMPERATE_REGION,
  desert: {
    id: 'desert',
    name: 'Пустыня',
    summerMeanTemp: 39,
    winterMeanTemp: 12,
    diurnalAmp: 14,
    tempSigma: 3.0,
    precipBias: -0.35,
    windBaseMs: 6.0,
    windBiasDeg: 180
  },
  northern: {
    id: 'northern',
    name: 'Северный',
    summerMeanTemp: 11,
    winterMeanTemp: -19,
    diurnalAmp: 5.0,
    tempSigma: 3.5,
    precipBias: 0.12,
    windBaseMs: 7.5,
    windBiasDeg: 0
  },
  mountains: {
    id: 'mountains',
    name: 'Горы',
    summerMeanTemp: 13,
    winterMeanTemp: -14,
    diurnalAmp: 9.5,
    tempSigma: 3.8,
    precipBias: 0.18,
    windBaseMs: 8.5,
    windBiasDeg: 315
  },
  forest: {
    id: 'forest',
    name: 'Леса',
    summerMeanTemp: 21,
    winterMeanTemp: -5,
    diurnalAmp: 5.5,
    tempSigma: 2.2,
    precipBias: 0.08,
    windBaseMs: 2.5,
    windBiasDeg: 240
  },
  swamp: {
    id: 'swamp',
    name: 'Болота',
    summerMeanTemp: 24,
    winterMeanTemp: 0,
    diurnalAmp: 4.5,
    tempSigma: 2.0,
    precipBias: 0.28,
    windBaseMs: 2.8,
    windBiasDeg: 210
  }
};

export const STANDARD_REGION_IDS = new Set(Object.keys(DEFAULT_WEATHER_REGIONS));

export function mergeWeatherRegions(
  raw: Record<string, unknown> | undefined | null
): Record<string, WeatherRegionConfig> {
  const rec = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const keys = Object.keys(rec);
  const useDefaultBase = keys.length === 0 || (keys.length === 1 && keys[0] === 'temperate');
  const merged: Record<string, WeatherRegionConfig> = useDefaultBase
    ? { ...DEFAULT_WEATHER_REGIONS }
    : {};

  for (const [key, val] of Object.entries(rec)) {
    if (val && typeof val === 'object' && 'name' in val) {
      const v = val as Partial<WeatherRegionConfig>;
      merged[key] = {
        id: typeof v.id === 'string' && v.id.trim() ? v.id : key,
        name: typeof v.name === 'string' && v.name.trim() ? v.name.trim() : key,
        summerMeanTemp: Number.isFinite(Number(v.summerMeanTemp)) ? Number(v.summerMeanTemp) : 22,
        winterMeanTemp: Number.isFinite(Number(v.winterMeanTemp)) ? Number(v.winterMeanTemp) : -2,
        diurnalAmp: Number.isFinite(Number(v.diurnalAmp)) ? Number(v.diurnalAmp) : 6,
        tempSigma: Number.isFinite(Number(v.tempSigma)) ? Number(v.tempSigma) : 2.5,
        precipBias: Number.isFinite(Number(v.precipBias)) ? Number(v.precipBias) : 0,
        windBaseMs: Number.isFinite(Number(v.windBaseMs)) ? Number(v.windBaseMs) : 4.5,
        windBiasDeg: Number.isFinite(Number(v.windBiasDeg)) ? Number(v.windBiasDeg) : 270
      };
    }
  }
  return Object.keys(merged).length > 0 ? merged : { ...DEFAULT_WEATHER_REGIONS };
}

export function formatClock(hour: number, minute: number, extraSeconds = 0): string {
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  if (extraSeconds > 0) {
    return `${hh}:${mm}:${String(extraSeconds).padStart(2, '0')}`;
  }
  return `${hh}:${mm}`;
}

export function getSunTimes(dayOfYear: number): {
  sunriseHour: number;
  sunsetHour: number;
  sunriseText: string;
  sunsetText: string;
} {
  const angle = (2 * Math.PI * (dayOfYear - 3)) / DAYS_PER_YEAR;
  const sunrise = 6.25 + 1.75 * Math.cos(angle);
  const sunset = 18.5 - 2.0 * Math.cos(angle);
  const fmt = (hFloat: number) => {
    const totalM = Math.round(hFloat * 60);
    return formatClock(Math.floor(totalM / 60), totalM % 60);
  };
  return { sunriseHour: sunrise, sunsetHour: sunset, sunriseText: fmt(sunrise), sunsetText: fmt(sunset) };
}

export function getDayPhaseLabel(hour: number, minute: number, dayOfYear: number): string {
  const h = hour + minute / 60;
  const { sunriseHour, sunsetHour } = getSunTimes(dayOfYear);
  if (h < sunriseHour - 0.75) return 'Ночь';
  if (h < sunriseHour + 0.75) return 'Рассвет';
  if (h < 12) return 'Утро';
  if (h < sunsetHour - 2) return 'День';
  if (h < sunsetHour + 0.5) return 'Вечер';
  if (h < sunsetHour + 1.5) return 'Сумерки';
  return 'Ночь';
}

export function dateToTotalDays(year: number, periodIndex: number, dayInPeriod: number): number {
  const safePeriodIndex = ((periodIndex % GREYHAWK_PERIODS.length) + GREYHAWK_PERIODS.length) % GREYHAWK_PERIODS.length;
  const p = GREYHAWK_PERIODS[safePeriodIndex] ?? GREYHAWK_PERIODS[0];
  const clampedDay = Math.max(1, Math.min(p.days, Math.trunc(dayInPeriod)));
  return year * DAYS_PER_YEAR + p.startDay + (clampedDay - 1);
}

export function advanceMinutesToTimeOfDay(currentTotalMinutes: number, targetHour: number): number {
  const minuteOfDay = ((currentTotalMinutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const normalizedHour = ((Math.trunc(targetHour) % 24) + 24) % 24;
  const targetMinuteOfDay = normalizedHour * 60;
  let delta = targetMinuteOfDay - minuteOfDay;
  if (delta <= 0) {
    delta += MINUTES_PER_DAY;
  }
  return currentTotalMinutes + delta;
}

export function parseDayKey(dayKey: string): { year: number; periodIndex: number; dayInPeriod: number } | null {
  const match = /^(-?\d+)-(\d+)-(\d+)$/.exec(dayKey.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const periodIndex = Number(match[2]);
  const dayInPeriod = Number(match[3]);
  const period = GREYHAWK_PERIODS[periodIndex];
  if (!period || !Number.isFinite(year) || dayInPeriod < 1 || dayInPeriod > period.days) {
    return null;
  }
  return { year, periodIndex, dayInPeriod };
}

export function formatDayKeyLabel(dayKey: string): string {
  const parsed = parseDayKey(dayKey);
  if (!parsed) return dayKey;
  const period = GREYHAWK_PERIODS[parsed.periodIndex];
  return `${parsed.dayInPeriod} ${period.name}, ${parsed.year} ОЛ`;
}

export function oerthDateToMinutes(input: {
  year: number;
  periodIndex?: number;
  dayInPeriod?: number;
  dayOfYear?: number;
  hour?: number;
  minute?: number;
}): number {
  const hour = input.hour ?? 9;
  const minute = input.minute ?? 0;
  const totalDays =
    input.dayOfYear !== undefined
      ? input.year * DAYS_PER_YEAR + input.dayOfYear
      : dateToTotalDays(input.year, input.periodIndex ?? 0, input.dayInPeriod ?? 1);
  return totalDays * MINUTES_PER_DAY + hour * 60 + minute;
}

export function minutesToOerthDate(totalMinutes: number): CalendarDate {
  const totalDays = Math.floor(totalMinutes / MINUTES_PER_DAY);
  const minuteOfDay = ((totalMinutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hour = Math.floor(minuteOfDay / 60);
  const minute = minuteOfDay % 60;
  const year = Math.floor(totalDays / DAYS_PER_YEAR);
  const dayOfYear = ((totalDays % DAYS_PER_YEAR) + DAYS_PER_YEAR) % DAYS_PER_YEAR;

  let periodIndex = 0;
  for (let i = GREYHAWK_PERIODS.length - 1; i >= 0; i -= 1) {
    if (dayOfYear >= GREYHAWK_PERIODS[i].startDay) {
      periodIndex = i;
      break;
    }
  }

  const period = GREYHAWK_PERIODS[periodIndex];
  const dayInPeriod = dayOfYear - period.startDay + 1;
  const weekdayIndex = dayOfYear % 7;
  const weekday = GREYHAWK_WEEKDAYS[weekdayIndex];
  const weekOfYear = Math.floor(dayOfYear / 7) + 1;
  const sun = getSunTimes(dayOfYear);

  return {
    totalMinutes,
    totalDays,
    year,
    dayOfYear,
    periodIndex,
    period,
    dayInPeriod,
    weekdayIndex,
    weekdayName: weekday.full,
    weekdayShort: weekday.short,
    weekOfYear,
    hour,
    minute,
    dayKey: `${year}-${periodIndex}-${dayInPeriod}`,
    phaseName: getDayPhaseLabel(hour, minute, dayOfYear),
    sunriseText: sun.sunriseText,
    sunsetText: sun.sunsetText
  };
}

export function getMoonPhases(totalDays: number): { luna: MoonPhaseInfo; celene: MoonPhaseInfo } {
  const lunaAge = ((totalDays + 4) % 28 + 28) % 28;
  const lunaIdx = Math.floor(((lunaAge / 28) * 8 + 0.5) % 8);
  const lunaToFull = (14 - lunaAge + 28) % 28;

  const celeneAge = ((totalDays + 42) % 91 + 91) % 91;
  const celeneIdx = Math.floor(((celeneAge / 91) * 8 + 0.5) % 8);
  const celeneToFull = Math.round((45.5 - celeneAge + 91) % 91);

  return {
    luna: {
      name: MOON_PHASE_NAMES[lunaIdx],
      phaseIndex: lunaIdx,
      age: lunaAge,
      daysToFull: lunaToFull,
      isFull: lunaIdx === 4
    },
    celene: {
      name: MOON_PHASE_NAMES[celeneIdx],
      phaseIndex: celeneIdx,
      age: celeneAge,
      daysToFull: celeneToFull,
      isFull: celeneIdx === 4
    }
  };
}

function hash32(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(a: number): () => number {
  let t = a >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function normalSample(seedNum: number): number {
  const rng = mulberry32(seedNum);
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

function uniformSample(seedNum: number): number {
  return mulberry32(seedNum)();
}

export function computeWeatherForHour(
  worldSeed: number,
  totalDays: number,
  dayOfYear: number,
  hour: number,
  region: WeatherRegionConfig = DEFAULT_TEMPERATE_REGION,
  dayOverrideSalt = 0
): WeatherSnapshot {
  const effectiveSeed = worldSeed + (Number(dayOverrideSalt) || 0) * 7919;
  const hAbs = totalDays * 24 + hour;
  const seasonAngle = (2 * Math.PI * (dayOfYear - 3)) / DAYS_PER_YEAR;
  const midTemp = (region.summerMeanTemp + region.winterMeanTemp) / 2;
  const seasonAmp = (region.summerMeanTemp - region.winterMeanTemp) / 2;
  const seasonalMean = midTemp - seasonAmp * Math.cos(seasonAngle);

  const diurnal = -region.diurnalAmp * Math.cos((2 * Math.PI * (hour - 2)) / 24);
  const dayNoise = normalSample(hash32(`${effectiveSeed}:${region.id}:day:${totalDays}`)) * region.tempSigma;
  const hourNoise = normalSample(hash32(`${effectiveSeed}:${region.id}:hr:${hAbs}`)) * 0.8;

  const frontRoll = uniformSample(hash32(`${effectiveSeed}:${region.id}:front:${Math.floor(hAbs / 24)}`));
  const frontWet = frontRoll < 0.25 ? 0.55 : frontRoll < 0.45 ? 0.25 : 0;
  const wetness = Math.max(0, Math.min(1, 0.35 + region.precipBias + frontWet + (uniformSample(hash32(`${effectiveSeed}:${region.id}:wet:${hAbs}`)) - 0.5) * 0.4));

  const tempC = Math.round((seasonalMean + diurnal + dayNoise + hourNoise) * 10) / 10;
  const windMs = Math.max(
    0.5,
    Math.round((region.windBaseMs + frontWet * 7 + uniformSample(hash32(`${effectiveSeed}:${region.id}:wind:${hAbs}`)) * 4) * 10) / 10
  );
  const windDeg = (region.windBiasDeg + Math.round((uniformSample(hash32(`${effectiveSeed}:${region.id}:wdir:${totalDays}`)) - 0.5) * 90) + 360) % 360;
  const windDir = COMPASS_DIRS[Math.round(windDeg / 45) % 8];

  let condition = 'Ясно';
  let precipMm = 0;
  if (wetness > 0.8) {
    condition = tempC <= 0 ? 'Метель' : 'Ливень';
    precipMm = Math.round((3 + wetness * 6) * 10) / 10;
  } else if (wetness > 0.62) {
    condition = tempC <= 0 ? 'Снегопад' : 'Дождь';
    precipMm = Math.round((1 + wetness * 3) * 10) / 10;
  } else if (wetness > 0.45) {
    condition = 'Облачно';
  } else if (wetness > 0.3) {
    condition = 'Переменная облачность';
  }

  return {
    tempC,
    condition,
    precipMm,
    windMs,
    windDir,
    humidity: Math.round(Math.min(98, Math.max(25, 42 + wetness * 52)))
  };
}

export function computeDayHourlyWeather(
  worldSeed: number,
  totalDays: number,
  dayOfYear: number,
  region: WeatherRegionConfig = DEFAULT_TEMPERATE_REGION,
  dayOverrideSalt = 0
): HourlyWeatherPoint[] {
  return Array.from({ length: 24 }, (_, hour) => {
    const snap = computeWeatherForHour(worldSeed, totalDays, dayOfYear, hour, region, dayOverrideSalt);
    return {
      ...snap,
      hour,
      timeLabel: formatClock(hour, 0),
      phaseLabel: getDayPhaseLabel(hour, 0, dayOfYear)
    };
  });
}

export function computeDayWeatherSummary(
  worldSeed: number,
  totalDays: number,
  dayOfYear: number,
  region: WeatherRegionConfig = DEFAULT_TEMPERATE_REGION,
  dayOverrideSalt = 0
): DayWeatherSummary {
  const hours = computeDayHourlyWeather(worldSeed, totalDays, dayOfYear, region, dayOverrideSalt);
  let sumTemp = 0;
  let sumWind = 0;
  let totalPrecip = 0;
  let minTempC = Infinity;
  let maxTempC = -Infinity;
  const condCounts = new Map<string, number>();

  for (const h of hours) {
    sumTemp += h.tempC;
    sumWind += h.windMs;
    totalPrecip += h.precipMm;
    if (h.tempC < minTempC) minTempC = h.tempC;
    if (h.tempC > maxTempC) maxTempC = h.tempC;
    const weight = h.hour >= 9 && h.hour <= 19 ? 2 : 1;
    condCounts.set(h.condition, (condCounts.get(h.condition) ?? 0) + weight);
  }

  let dominantCondition = hours[13]?.condition ?? 'Ясно';
  let bestCount = -1;
  for (const [cond, count] of condCounts.entries()) {
    if (count > bestCount) {
      bestCount = count;
      dominantCondition = cond;
    }
  }

  return {
    hours,
    avgTempC: Math.round((sumTemp / hours.length) * 10) / 10,
    minTempC: Math.round(minTempC * 10) / 10,
    maxTempC: Math.round(maxTempC * 10) / 10,
    dominantCondition,
    avgWindMs: Math.round((sumWind / hours.length) * 10) / 10,
    windDir: hours[13]?.windDir ?? 'З',
    totalPrecipMm: Math.round(totalPrecip * 10) / 10
  };
}

export function getWeatherEffectsDnd5e(w: WeatherSnapshot): string[] {
  const effects: string[] = [];
  if (w.windMs >= 12) {
    effects.push('Сильный ветер: помеха на дальнобойные атаки оружием и Внимательность (слух), гасит открытое пламя.');
  }
  if (w.condition === 'Ливень' || w.condition === 'Метель') {
    effects.push('Сильные осадки: сильно заслонённая местность на дистанции, помеха на Внимательность.');
  } else if (w.condition === 'Дождь' || w.condition === 'Снегопад') {
    effects.push('Осадки: слабо заслонённая местность на дальней дистанции, помеха на Внимательность.');
  }
  if (w.tempC <= -15) {
    effects.push('Экстремальный холод: спас ТЕЛ СЛ 10 каждый час без тёплой одежды.');
  } else if (w.tempC >= 35) {
    effects.push('Экстремальная жара: спас ТЕЛ (СЛ 5 + 1/час) без воды и тени.');
  }
  if (effects.length === 0) {
    effects.push('Спокойные условия: стандартная видимость и передвижение без штрафов.');
  }
  return effects;
}
