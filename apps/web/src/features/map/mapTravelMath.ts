import type { MapMarker } from '@greyhawk/shared';
import {
  DEFAULT_TEMPERATE_REGION,
  MINUTES_PER_DAY,
  computeWeatherForHour,
  formatClock,
  minutesToOerthDate,
  type CalendarDate,
  type WeatherRegionConfig
} from '../calendar/calendarMath';

export const FEET_PER_MILE = 5280;
export const ROUNDS_PER_HOUR = 600;
export const KM_PER_MILE = 1.60934;
export const HEX30_HEIGHT_SVG = 333.03557;

export interface TerrainDef {
  id: string;
  label: string;
  mult: number;
  badge: string;
}

export const TERRAINS: TerrainDef[] = [
  { id: 'road', label: 'Тракт / Дорога (×1)', mult: 1.0, badge: 'Дорога ×1' },
  { id: 'plains', label: 'Равнина / Степь (×1)', mult: 1.0, badge: 'Равнина ×1' },
  { id: 'forest_hills', label: 'Лес / Холмы (×0.75)', mult: 0.75, badge: 'Лес/Холмы ×0.75' },
  { id: 'difficult', label: 'Горы / Болота / Густой лес (×0.5)', mult: 0.5, badge: 'Труднопрох. ×0.5' },
  { id: 'snow', label: 'Глубокий снег / Бурелом (×0.5)', mult: 0.5, badge: 'Снег/Бурелом ×0.5' },
  { id: 'water_air', label: 'Вода / Воздух (без штрафа ×1)', mult: 1.0, badge: 'Вода/Воздух ×1' }
];

export const TERRAIN_MAP = new Map<string, TerrainDef>(TERRAINS.map((t) => [t.id, t]));

export interface TransportPreset {
  id: string;
  label: string;
  speedFt: number | null;
  fixedMph: number | null;
  hoursPerDay: number;
  isShip: boolean;
  isRiverCapable?: boolean;
  ignoresTerrain: boolean;
  hint: string;
}

export const TRANSPORT_PRESETS: TransportPreset[] = [
  {
    id: 'custom',
    label: 'Своя скорость существа (ввод фт/ход)',
    speedFt: null,
    fixedMph: null,
    hoursPerDay: 8,
    isShip: false,
    ignoresTerrain: false,
    hint: 'Введите любую скорость существа в футах за 6-секундный ход.'
  },
  {
    id: 'foot_30',
    label: 'Пешком — обычный отряд (30 фт/ход)',
    speedFt: 30,
    fixedMph: null,
    hoursPerDay: 8,
    isShip: false,
    ignoresTerrain: false,
    hint: 'Стандарт по правилам: 3 мили/ч (обычный), 24 мили в день за 8 ч.'
  },
  {
    id: 'foot_25',
    label: 'Пешком — дварфы / медленный строй (25 фт)',
    speedFt: 25,
    fixedMph: null,
    hoursPerDay: 8,
    isShip: false,
    ignoresTerrain: false,
    hint: '2.5 мили/ч (обычный), 20 миль за 8 ч.'
  },
  {
    id: 'foot_slow_monk',
    label: 'Пешком — монахи / варвары (40 фт)',
    speedFt: 40,
    fixedMph: null,
    hoursPerDay: 8,
    isShip: false,
    ignoresTerrain: false,
    hint: '4 мили/ч (обычный), 32 мили в день за 8 ч.'
  },
  {
    id: 'cart_draft_horse',
    label: 'Телега / Повозка с тягловой лошадью (30 фт)',
    speedFt: 30,
    fixedMph: null,
    hoursPerDay: 8,
    isShip: false,
    ignoresTerrain: false,
    hint: 'Повозка движется со скоростью запряжённых животных (~24 мили/день по тракту).'
  },
  {
    id: 'riding_horse',
    label: 'Верхом: Верховая лошадь (60 фт)',
    speedFt: 60,
    fixedMph: null,
    hoursPerDay: 8,
    isShip: false,
    ignoresTerrain: false,
    hint: 'Без смены коней — обычный марш; с быстрой скачкой ~6 миль/ч.'
  },
  {
    id: 'warhorse',
    label: 'Верхом: Боевой конь (60 фт)',
    speedFt: 60,
    fixedMph: null,
    hoursPerDay: 8,
    isShip: false,
    ignoresTerrain: false,
    hint: 'Выносливый скакун: 6 миль/ч по тракту, ~48 миль/сут.'
  },
  {
    id: 'pony_mule',
    label: 'Вьючный мул / Пони (40 фт)',
    speedFt: 40,
    fixedMph: null,
    hoursPerDay: 8,
    isShip: false,
    ignoresTerrain: false,
    hint: '3–4 мили/ч, выносливый караванный переход с поклажей.'
  },
  {
    id: 'griffon_80',
    label: 'Летающий скакун: Грифон / Пегас (80 фт)',
    speedFt: 80,
    fixedMph: null,
    hoursPerDay: 8,
    isShip: false,
    ignoresTerrain: true,
    hint: 'Летающий скакун отдыхает 1 ч каждые 3 ч полёта; рельеф под ним не замедляет.'
  },
  {
    id: 'dragon_flight',
    label: 'Летающий дракон / Быстрый полёт (100 фт)',
    speedFt: 100,
    fixedMph: null,
    hoursPerDay: 8,
    isShip: false,
    ignoresTerrain: true,
    hint: 'Скорость 100 фт даёт 10 миль/ч (быстрый темп: 13.3 миль/ч).'
  },
  {
    id: 'rowboat',
    label: 'Гребная лодка / Плот (1.5 мили/ч)',
    speedFt: 15,
    fixedMph: 1.5,
    hoursPerDay: 8,
    isShip: true,
    isRiverCapable: true,
    ignoresTerrain: true,
    hint: 'Вёсельная лодка 1.5 мили/ч. Учтите течение реки при необходимости.'
  },
  {
    id: 'keelboat',
    label: 'Килевая лодка / Речная баржа (1 миль/ч)',
    speedFt: 10,
    fixedMph: 1.0,
    hoursPerDay: 24,
    isShip: true,
    isRiverCapable: true,
    ignoresTerrain: true,
    hint: '1 миль/ч (24 мили/сут со сменным экипажем; без смены укажите 8–10 ч).'
  },
  {
    id: 'sailing_ship',
    label: 'Парусный корабль (2 мили/ч)',
    speedFt: 20,
    fixedMph: 2.0,
    hoursPerDay: 24,
    isShip: true,
    isRiverCapable: false,
    ignoresTerrain: true,
    hint: 'Парусник с экипажем идёт круглосуточно (48 миль в сутки).'
  },
  {
    id: 'warship',
    label: 'Военный корабль (2.5 мили/ч)',
    speedFt: 25,
    fixedMph: 2.5,
    hoursPerDay: 24,
    isShip: true,
    isRiverCapable: false,
    ignoresTerrain: true,
    hint: '~60 миль в сутки при круглосуточном плавании.'
  },
  {
    id: 'longship',
    label: 'Драккар / Ладья (3 мили/ч)',
    speedFt: 30,
    fixedMph: 3.0,
    hoursPerDay: 24,
    isShip: true,
    isRiverCapable: true,
    ignoresTerrain: true,
    hint: 'Ход под парусом и вёслами — ~72 мили в сутки.'
  },
  {
    id: 'galley',
    label: 'Галера (4 мили/ч)',
    speedFt: 40,
    fixedMph: 4.0,
    hoursPerDay: 24,
    isShip: true,
    isRiverCapable: false,
    ignoresTerrain: true,
    hint: 'Скоростное гребно-парусное судно (~96 миль в сутки).'
  },
  {
    id: 'airship',
    label: 'Воздушный корабль / Дирижабль (8 миль/ч)',
    speedFt: 80,
    fixedMph: 8.0,
    hoursPerDay: 24,
    isShip: true,
    isRiverCapable: false,
    ignoresTerrain: true,
    hint: 'Летит круглосуточно, игнорируя рельеф (~192 мили в сутки).'
  }
];

export const PRESET_MAP = new Map<string, TransportPreset>(TRANSPORT_PRESETS.map((p) => [p.id, p]));

export const MARKER_CATEGORIES: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'Все категории' },
  { id: 'city', label: 'Города и крепости' },
  { id: 'village', label: 'Деревни и фермы' },
  { id: 'cave', label: 'Пещеры и шахты' },
  { id: 'dungeon', label: 'Подземелья' },
  { id: 'ruins', label: 'Руины и гробницы' },
  { id: 'tower', label: 'Башни' },
  { id: 'temple', label: 'Храмы' },
  { id: 'magic', label: 'Магия и порталы' },
  { id: 'port', label: 'Порты и мосты' },
  { id: 'nature', label: 'Природа и ориентиры' },
  { id: 'tavern', label: 'Таверны и привалы' },
  { id: 'quest', label: 'Квесты и клады' },
  { id: 'danger', label: 'Опасности и логова' }
];

export const CATEGORY_LABEL_MAP = new Map<string, string>(MARKER_CATEGORIES.map((c) => [c.id, c.label]));

export interface TravelCalcConfig {
  presetId: string;
  speedFt: number;
  fixedMph: number | null;
  formulaMode: 'phb' | 'tactical';
  pace: 'slow' | 'normal' | 'fast';
  dash: boolean;
  riverFlow: 'none' | 'downstream' | 'upstream';
  weatherPenalty: boolean;
  hoursPerDay: number;
  terrainId: string;
  ignoreTerrain: boolean;
  isShip: boolean;
}

export function pluralizeNights(n: number): string {
  const abs = Math.abs(n) % 100;
  const d = abs % 10;
  if (abs >= 11 && abs <= 14) return 'ночёвок';
  if (d === 1) return 'ночёвка';
  if (d >= 2 && d <= 4) return 'ночёвки';
  return 'ночёвок';
}

export function formatDurationHours(hoursFloat: number): string {
  if (!Number.isFinite(hoursFloat) || hoursFloat <= 0) return '0 мин';
  const totalMinutes = Math.round(hoursFloat * 60);
  const days = Math.floor(totalMinutes / 1440);
  const remM = totalMinutes % 1440;
  const hrs = Math.floor(remM / 60);
  const mins = remM % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} дн.`);
  if (hrs > 0) parts.push(`${hrs} ч`);
  if (mins > 0 || parts.length === 0) parts.push(`${mins} мин`);
  return parts.join(' ');
}

export function computeElapsedMinutesWithRests(activeHours: number, hoursPerDay: number): {
  elapsedMinutes: number;
  nightsCount: number;
} {
  if (!Number.isFinite(activeHours) || activeHours <= 0) {
    return { elapsedMinutes: 0, nightsCount: 0 };
  }
  const hpd = Math.max(1, Math.min(24, Number(hoursPerDay) || 8));
  if (hpd >= 24 || activeHours <= hpd) {
    return { elapsedMinutes: Math.round(activeHours * 60), nightsCount: 0 };
  }
  const fullDays = Math.floor((activeHours - 1e-7) / hpd);
  const remActiveHours = activeHours - fullDays * hpd;
  return {
    elapsedMinutes: fullDays * MINUTES_PER_DAY + Math.round(remActiveHours * 60),
    nightsCount: fullDays
  };
}

export function formatTripWithRests(activeHours: number, hoursPerDay: number): string {
  if (!Number.isFinite(activeHours) || activeHours <= 0) return '0 мин';
  const { elapsedMinutes, nightsCount } = computeElapsedMinutesWithRests(activeHours, hoursPerDay);
  const txt = formatDurationHours(elapsedMinutes / 60);
  return nightsCount > 0 ? `${txt} (${nightsCount} ${pluralizeNights(nightsCount)})` : txt;
}

export function computeEffectiveMph(cfg: TravelCalcConfig): number {
  let baseMph: number;
  if (cfg.fixedMph !== null && Number.isFinite(cfg.fixedMph) && cfg.fixedMph > 0) {
    baseMph = cfg.fixedMph;
  } else if (cfg.formulaMode === 'tactical') {
    baseMph = (cfg.speedFt * ROUNDS_PER_HOUR) / FEET_PER_MILE;
    if (cfg.dash) baseMph *= 2;
  } else {
    const normalMph = cfg.speedFt / 10;
    const paceFactor = cfg.pace === 'slow' ? 2 / 3 : cfg.pace === 'fast' ? 4 / 3 : 1;
    baseMph = normalMph * paceFactor;
  }

  const preset = PRESET_MAP.get(cfg.presetId);
  if (preset?.isRiverCapable) {
    if (cfg.riverFlow === 'downstream') baseMph += 1.5;
    else if (cfg.riverFlow === 'upstream') baseMph = Math.max(0.25, baseMph - 1.0);
  }
  return Math.max(0.05, baseMph);
}

export function computeArrivalDate(
  currentMinute: number | undefined,
  activeHours: number,
  hoursPerDay: number
): CalendarDate | null {
  if (currentMinute === undefined || !Number.isFinite(currentMinute) || activeHours <= 0) return null;
  const { elapsedMinutes } = computeElapsedMinutesWithRests(activeHours, hoursPerDay);
  return minutesToOerthDate(Math.round(currentMinute + elapsedMinutes));
}

export function getWeatherSummaryForWorld(world: {
  currentMinute: number;
  worldSeed: number;
  activeRegionId: string;
  weatherRegions: Record<string, unknown>;
  weatherOverrides: Record<string, unknown>;
} | null | undefined): {
  dateText: string;
  clockText: string;
  tempC: number;
  condition: string;
  isSevere: boolean;
} | null {
  if (!world) return null;
  const dt = minutesToOerthDate(world.currentMinute);
  const rawReg = world.weatherRegions?.[world.activeRegionId];
  const region: WeatherRegionConfig =
    rawReg && typeof rawReg === 'object'
      ? { ...DEFAULT_TEMPERATE_REGION, ...(rawReg as Partial<WeatherRegionConfig>) }
      : DEFAULT_TEMPERATE_REGION;
  const wx = computeWeatherForHour(world.worldSeed, dt.totalDays, dt.dayOfYear, dt.hour, region);
  const ov = world.weatherOverrides?.[dt.dayKey];
  const condition =
    ov && typeof ov === 'object' && typeof (ov as Record<string, unknown>).condition === 'string'
      ? String((ov as Record<string, unknown>).condition)
      : wx.condition;
  const lowCond = condition.toLowerCase();
  const isSevere =
    lowCond.includes('ливень') ||
    lowCond.includes('метель') ||
    lowCond.includes('гроза') ||
    lowCond.includes('буря') ||
    wx.windMs >= 11;
  return {
    dateText: `${dt.dayInPeriod} ${dt.period.name} ${dt.year} ОЛ (${dt.weekdayShort})`,
    clockText: formatClock(dt.hour, dt.minute),
    tempC: wx.tempC,
    condition,
    isSevere
  };
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function extractWikiLinks(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const re = /\[\[([^\]]+)\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const clean = match[1].trim();
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      out.push(clean);
    }
  }
  return out;
}

export function stripWikiSyntaxForPreview(raw: string, maxLen = 140): string {
  const plain = raw.replace(/\[\[([^\]]+)\]\]/g, '$1').replace(/\s+/g, ' ').trim();
  if (plain.length <= maxLen) return plain;
  return `${plain.slice(0, maxLen).trim()}…`;
}

export function buildMarkerTooltipHtml(marker: MapMarker, linkedLoreName?: string): string {
  const cat = String(marker.category || marker.icon || '');
  const catLabel = CATEGORY_LABEL_MAP.get(cat) || '';
  const sub = typeof marker.subtitle === 'string' ? marker.subtitle.trim() : '';
  const color = escapeHtml(String(marker.color || '#facc15'));
  const rawDesc = String(marker.description || marker.notes || '').trim();
  const preview = rawDesc ? stripWikiSyntaxForPreview(rawDesc, 130) : '';

  return `
    <div class="gh-tt-wrap">
      <div class="gh-tt-head">
        <span class="gh-tt-dot" style="background:${color};"></span>
        <div class="gh-tt-titles">
          <div class="gh-tt-title">${escapeHtml(marker.name)}</div>
          ${catLabel || sub ? `<div class="gh-tt-sub">${escapeHtml([catLabel, sub].filter(Boolean).join(' • '))}</div>` : ''}
        </div>
      </div>
      ${preview ? `<div class="gh-tt-desc">${escapeHtml(preview)}</div>` : ''}
      ${linkedLoreName ? `<div class="gh-tt-hint">Связь с Лором: ${escapeHtml(linkedLoreName)} • Нажмите для перехода</div>` : ''}
    </div>
  `;
}
