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
  const p = GREYHAWK_PERIODS[periodIndex] ?? GREYHAWK_PERIODS[0];
  return year * DAYS_PER_YEAR + p.startDay + (dayInPeriod - 1);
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
  region: WeatherRegionConfig = DEFAULT_TEMPERATE_REGION
): WeatherSnapshot {
  const hAbs = totalDays * 24 + hour;
  const seasonAngle = (2 * Math.PI * (dayOfYear - 3)) / DAYS_PER_YEAR;
  const midTemp = (region.summerMeanTemp + region.winterMeanTemp) / 2;
  const seasonAmp = (region.summerMeanTemp - region.winterMeanTemp) / 2;
  const seasonalMean = midTemp - seasonAmp * Math.cos(seasonAngle);

  const diurnal = -region.diurnalAmp * Math.cos((2 * Math.PI * (hour - 2)) / 24);
  const dayNoise = normalSample(hash32(`${worldSeed}:${region.id}:day:${totalDays}`)) * region.tempSigma;
  const hourNoise = normalSample(hash32(`${worldSeed}:${region.id}:hr:${hAbs}`)) * 0.8;

  const frontRoll = uniformSample(hash32(`${worldSeed}:${region.id}:front:${Math.floor(hAbs / 24)}`));
  const frontWet = frontRoll < 0.25 ? 0.55 : frontRoll < 0.45 ? 0.25 : 0;
  const wetness = Math.max(0, Math.min(1, 0.35 + region.precipBias + frontWet + (uniformSample(hash32(`${worldSeed}:${region.id}:wet:${hAbs}`)) - 0.5) * 0.4));

  const tempC = Math.round((seasonalMean + diurnal + dayNoise + hourNoise) * 10) / 10;
  const windMs = Math.max(
    0.5,
    Math.round((region.windBaseMs + frontWet * 7 + uniformSample(hash32(`${worldSeed}:${region.id}:wind:${hAbs}`)) * 4) * 10) / 10
  );
  const windDeg = (region.windBiasDeg + Math.round((uniformSample(hash32(`${worldSeed}:${region.id}:wdir:${totalDays}`)) - 0.5) * 90) + 360) % 360;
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
