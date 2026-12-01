import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AccessRule, WorldStateDto } from '@greyhawk/shared';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  CloudRain,
  CloudSnow,
  Edit3,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Sun,
  Sunrise,
  Sunset,
  Trash2,
  Wind,
  X
} from 'lucide-react';
import { useEffectiveViewer } from '../../hooks/useAuth';
import { apiFetch } from '../../lib/api';
import { useUiStore } from '../../stores/uiStore';
import { AccessPicker } from '../auth/AccessPicker';
import {
  advanceMinutesToTimeOfDay,
  computeDayWeatherSummary,
  computeWeatherForHour,
  dateToTotalDays,
  DEFAULT_TEMPERATE_REGION,
  DEFAULT_WEATHER_REGIONS,
  formatClock,
  formatDayKeyLabel,
  getMoonPhases,
  getWeatherEffectsDnd5e,
  GREYHAWK_PERIODS,
  GREYHAWK_WEEKDAYS,
  mergeWeatherRegions,
  minutesToOerthDate,
  oerthDateToMinutes,
  parseDayKey,
  STANDARD_REGION_IDS,
  type WeatherRegionConfig
} from './calendarMath';

interface CalendarNoteItem {
  id: string;
  title: string;
  body: string;
  category?: string;
  authorAccountId?: string | null;
  authorName?: string | null;
  createdAt?: string;
  access?: AccessRule;
}

const TIME_OF_DAY_PRESETS = [
  { hour: 6, label: 'Утро 06:00', icon: Sunrise },
  { hour: 12, label: 'Полдень 12:00', icon: Sun },
  { hour: 18, label: 'Вечер 18:00', icon: Sunset },
  { hour: 0, label: 'Полночь 00:00', icon: Moon }
] as const;

function renderWeatherIcon(condition: string, size = 16) {
  if (condition === 'Метель' || condition === 'Снегопад') return <CloudSnow size={size} />;
  if (condition === 'Ливень' || condition === 'Дождь') return <CloudRain size={size} />;
  if (condition === 'Облачно' || condition === 'Переменная облачность') return <Cloud size={size} />;
  return <Sun size={size} />;
}

function formatSignedTemp(temp: number): string {
  const rounded = Math.round(temp * 10) / 10;
  return `${rounded > 0 ? '+' : ''}${rounded}`;
}

export function CalendarWeatherView() {
  const { isDm, role, viewer } = useEffectiveViewer();
  const canCreateNotes = isDm || role === 'player';
  const queryClient = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const worldQuery = useQuery({
    queryKey: ['world'],
    queryFn: () => apiFetch<{ world: WorldStateDto }>('/api/world'),
    staleTime: 20_000
  });

  const world = worldQuery.data?.world;
  const currentMinute = world?.currentMinute ?? oerthDateToMinutes({ year: 591, periodIndex: 5, dayInPeriod: 1, hour: 9 });
  const extraSeconds = world?.extraSeconds ?? 0;
  const worldSeed = world?.worldSeed ?? 591;
  const weatherOverrides = (world?.weatherOverrides && typeof world.weatherOverrides === 'object'
    ? world.weatherOverrides
    : {}) as Record<string, number>;

  const dateInfo = useMemo(() => minutesToOerthDate(currentMinute), [currentMinute]);
  const moons = useMemo(() => getMoonPhases(dateInfo.totalDays), [dateInfo.totalDays]);

  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [browsePeriod, setBrowsePeriod] = useState<{ year: number; periodIndex: number } | null>(null);
  const [hourlyScope, setHourlyScope] = useState<'current' | 'selected'>('current');

  const [jumpYear, setJumpYear] = useState<number>(dateInfo.year);
  const [jumpPeriodIndex, setJumpPeriodIndex] = useState<number>(dateInfo.periodIndex);
  const [jumpDay, setJumpDay] = useState<number>(dateInfo.dayInPeriod);
  const [jumpHour, setJumpHour] = useState<number>(dateInfo.hour);

  useEffect(() => {
    setJumpYear(dateInfo.year);
    setJumpPeriodIndex(dateInfo.periodIndex);
    setJumpDay(dateInfo.dayInPeriod);
    setJumpHour(dateInfo.hour);
  }, [dateInfo.year, dateInfo.periodIndex, dateInfo.dayInPeriod, dateInfo.hour]);

  const activeDayKey = selectedDayKey ?? dateInfo.dayKey;
  const selectedDayParsed = useMemo(() => parseDayKey(activeDayKey) ?? {
    year: dateInfo.year,
    periodIndex: dateInfo.periodIndex,
    dayInPeriod: dateInfo.dayInPeriod
  }, [activeDayKey, dateInfo.year, dateInfo.periodIndex, dateInfo.dayInPeriod]);

  const viewYear = browsePeriod?.year ?? dateInfo.year;
  const viewPeriodIndex = browsePeriod?.periodIndex ?? dateInfo.periodIndex;
  const viewPeriod = GREYHAWK_PERIODS[viewPeriodIndex] ?? GREYHAWK_PERIODS[0];

  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteAccess, setNoteAccess] = useState<AccessRule>({ mode: 'all', accounts: [] });

  // Region editor state (supports editing any existing region or creating a new one)
  const [regionEditorMode, setRegionEditorMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [editingRegionId, setEditingRegionId] = useState<string>('');
  const [regionName, setRegionName] = useState('');
  const [regionSummerTemp, setRegionSummerTemp] = useState(23);
  const [regionWinterTemp, setRegionWinterTemp] = useState(-4);
  const [regionDiurnalAmp, setRegionDiurnalAmp] = useState(6.5);
  const [regionTempSigma, setRegionTempSigma] = useState(2.6);
  const [regionPrecipBias, setRegionPrecipBias] = useState(0);
  const [regionWindBase, setRegionWindBase] = useState(4.5);
  const [regionWindDeg, setRegionWindDeg] = useState(270);

  const regionsMap = useMemo(() => mergeWeatherRegions(world?.weatherRegions), [world?.weatherRegions]);
  const regionsList = useMemo(() => Object.values(regionsMap), [regionsMap]);
  const activeRegion =
    regionsMap[world?.activeRegionId ?? 'temperate'] ?? regionsList[0] ?? DEFAULT_TEMPERATE_REGION;

  const currentDaySalt = Number(weatherOverrides[dateInfo.dayKey]) || 0;
  const weather = useMemo(
    () =>
      computeWeatherForHour(
        worldSeed,
        dateInfo.totalDays,
        dateInfo.dayOfYear,
        dateInfo.hour,
        activeRegion,
        currentDaySalt
      ),
    [worldSeed, dateInfo.totalDays, dateInfo.dayOfYear, dateInfo.hour, activeRegion, currentDaySalt]
  );

  const currentDaySummary = useMemo(
    () =>
      computeDayWeatherSummary(
        worldSeed,
        dateInfo.totalDays,
        dateInfo.dayOfYear,
        activeRegion,
        currentDaySalt
      ),
    [worldSeed, dateInfo.totalDays, dateInfo.dayOfYear, activeRegion, currentDaySalt]
  );

  const weatherEffects = useMemo(() => getWeatherEffectsDnd5e(weather), [weather]);

  const hourlyTarget = useMemo(() => {
    if (hourlyScope === 'selected' && activeDayKey !== dateInfo.dayKey) {
      const p = GREYHAWK_PERIODS[selectedDayParsed.periodIndex] ?? GREYHAWK_PERIODS[0];
      return {
        isCurrentDay: false,
        dayKey: activeDayKey,
        label: formatDayKeyLabel(activeDayKey),
        totalDays: dateToTotalDays(selectedDayParsed.year, selectedDayParsed.periodIndex, selectedDayParsed.dayInPeriod),
        dayOfYear: p.startDay + (selectedDayParsed.dayInPeriod - 1)
      };
    }
    return {
      isCurrentDay: true,
      dayKey: dateInfo.dayKey,
      label: `${dateInfo.dayInPeriod} ${dateInfo.period.name}, ${dateInfo.year} ОЛ`,
      totalDays: dateInfo.totalDays,
      dayOfYear: dateInfo.dayOfYear
    };
  }, [hourlyScope, activeDayKey, dateInfo, selectedDayParsed]);

  const hourlySummary = useMemo(
    () =>
      computeDayWeatherSummary(
        worldSeed,
        hourlyTarget.totalDays,
        hourlyTarget.dayOfYear,
        activeRegion,
        Number(weatherOverrides[hourlyTarget.dayKey]) || 0
      ),
    [worldSeed, hourlyTarget, activeRegion, weatherOverrides]
  );

  // Compute daily weather & moon info for every day in the currently browsed period grid
  const monthGridDays = useMemo(() => {
    return Array.from({ length: viewPeriod.days }, (_, idx) => {
      const day = idx + 1;
      const key = `${viewYear}-${viewPeriod.id}-${day}`;
      const totalDays = dateToTotalDays(viewYear, viewPeriod.id, day);
      const dayOfYear = viewPeriod.startDay + (day - 1);
      const salt = Number(weatherOverrides[key]) || 0;
      const summary = computeDayWeatherSummary(worldSeed, totalDays, dayOfYear, activeRegion, salt);
      const dayMoons = getMoonPhases(totalDays);
      return { day, key, summary, dayMoons };
    });
  }, [viewPeriod, viewYear, worldSeed, activeRegion, weatherOverrides]);

  const selectedDayInfo = useMemo(() => {
    const p = GREYHAWK_PERIODS[selectedDayParsed.periodIndex] ?? GREYHAWK_PERIODS[0];
    const totalDays = dateToTotalDays(selectedDayParsed.year, p.id, selectedDayParsed.dayInPeriod);
    const dayOfYear = p.startDay + (selectedDayParsed.dayInPeriod - 1);
    const salt = Number(weatherOverrides[activeDayKey]) || 0;
    return {
      summary: computeDayWeatherSummary(worldSeed, totalDays, dayOfYear, activeRegion, salt),
      moons: getMoonPhases(totalDays),
      diffDays: totalDays - dateInfo.totalDays
    };
  }, [selectedDayParsed, activeDayKey, worldSeed, activeRegion, weatherOverrides, dateInfo.totalDays]);

  const patchWorldMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<{ ok: boolean; world: WorldStateDto }>('/api/world', {
        method: 'PATCH',
        body: JSON.stringify(payload)
      }),
    onSuccess: (res) => {
      queryClient.setQueryData(['world'], { world: res.world });
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'Ошибка обновления мира', 'err')
  });

  const addNoteMutation = useMutation({
    mutationFn: (payload: { dayKey: string; title: string; body: string; access?: AccessRule }) =>
      apiFetch<{ ok: boolean; world: WorldStateDto }>('/api/world/calendar-notes', {
        method: 'POST',
        body: JSON.stringify(payload)
      }),
    onSuccess: (res) => {
      queryClient.setQueryData(['world'], { world: res.world });
      setNoteTitle('');
      setNoteBody('');
      setNoteAccess({ mode: 'all', accounts: [] });
      showToast('Заметка дня добавлена');
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'Ошибка добавления заметки', 'err')
  });

  const deleteNoteMutation = useMutation({
    mutationFn: ({ dayKey, noteId }: { dayKey: string; noteId: string }) =>
      apiFetch<{ ok: boolean; world: WorldStateDto }>(
        `/api/world/calendar-notes/${encodeURIComponent(dayKey)}/${encodeURIComponent(noteId)}`,
        { method: 'DELETE' }
      ),
    onSuccess: (res) => {
      queryClient.setQueryData(['world'], { world: res.world });
      showToast('Заметка удалена');
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'Ошибка удаления заметки', 'err')
  });

  const advanceMinutes = (deltaMinutes: number) => {
    patchWorldMutation.mutate({ currentMinute: currentMinute + deltaMinutes });
  };

  const setWorldMinutes = (nextTotalMinutes: number) => {
    patchWorldMutation.mutate({ currentMinute: nextTotalMinutes });
  };

  const jumpToDate = (year: number, periodIndex: number, dayInPeriod: number, hour: number, minute = 0) => {
    const clampedYear = Math.max(1, Math.min(9999, Math.trunc(year) || 591));
    const safePeriod = GREYHAWK_PERIODS[periodIndex] ?? GREYHAWK_PERIODS[0];
    const clampedDay = Math.max(1, Math.min(safePeriod.days, Math.trunc(dayInPeriod) || 1));
    const clampedHour = Math.max(0, Math.min(23, Math.trunc(hour) || 0));
    const targetMinutes = oerthDateToMinutes({
      year: clampedYear,
      periodIndex: safePeriod.id,
      dayInPeriod: clampedDay,
      hour: clampedHour,
      minute
    });
    patchWorldMutation.mutate({ currentMinute: targetMinutes });
    setSelectedDayKey(`${clampedYear}-${safePeriod.id}-${clampedDay}`);
    setBrowsePeriod(null);
  };

  const shiftBrowsePeriod = (delta: number) => {
    let nextIdx = viewPeriodIndex + delta;
    let nextYear = viewYear;
    while (nextIdx < 0) {
      nextIdx += GREYHAWK_PERIODS.length;
      nextYear -= 1;
    }
    while (nextIdx >= GREYHAWK_PERIODS.length) {
      nextIdx -= GREYHAWK_PERIODS.length;
      nextYear += 1;
    }
    setBrowsePeriod({ year: Math.max(1, nextYear), periodIndex: nextIdx });
  };

  const openRegionEditor = (region: WeatherRegionConfig | null) => {
    if (region) {
      setRegionEditorMode('edit');
      setEditingRegionId(region.id);
      setRegionName(region.name);
      setRegionSummerTemp(region.summerMeanTemp);
      setRegionWinterTemp(region.winterMeanTemp);
      setRegionDiurnalAmp(region.diurnalAmp);
      setRegionTempSigma(region.tempSigma);
      setRegionPrecipBias(region.precipBias);
      setRegionWindBase(region.windBaseMs);
      setRegionWindDeg(region.windBiasDeg);
    } else {
      setRegionEditorMode('create');
      setEditingRegionId('');
      setRegionName('');
      setRegionSummerTemp(23);
      setRegionWinterTemp(-4);
      setRegionDiurnalAmp(6.5);
      setRegionTempSigma(2.6);
      setRegionPrecipBias(0);
      setRegionWindBase(4.5);
      setRegionWindDeg(270);
    }
  };

  const handleSaveRegion = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = regionName.trim();
    if (!isDm || !trimmed) return;
    const isEdit = regionEditorMode === 'edit' && editingRegionId;
    const id = isEdit
      ? editingRegionId
      : `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;

    const nextRegion: WeatherRegionConfig = {
      id,
      name: trimmed,
      summerMeanTemp: Math.max(-60, Math.min(60, Number.isFinite(Number(regionSummerTemp)) ? Number(regionSummerTemp) : 22)),
      winterMeanTemp: Math.max(-70, Math.min(55, Number.isFinite(Number(regionWinterTemp)) ? Number(regionWinterTemp) : -4)),
      diurnalAmp: Math.max(0, Math.min(30, Number.isFinite(Number(regionDiurnalAmp)) ? Number(regionDiurnalAmp) : 6)),
      tempSigma: Math.max(0, Math.min(12, Number.isFinite(Number(regionTempSigma)) ? Number(regionTempSigma) : 2.5)),
      precipBias: Math.max(-0.5, Math.min(0.5, Number.isFinite(Number(regionPrecipBias)) ? Number(regionPrecipBias) : 0)),
      windBaseMs: Math.max(0.5, Math.min(35, Number.isFinite(Number(regionWindBase)) ? Number(regionWindBase) : 4.5)),
      windBiasDeg: ((Math.trunc(Number(regionWindDeg) || 0) % 360) + 360) % 360
    };

    const nextRegions: Record<string, WeatherRegionConfig> = {
      ...regionsMap,
      [id]: nextRegion
    };
    patchWorldMutation.mutate({ weatherRegions: nextRegions, activeRegionId: id });
    setRegionEditorMode('closed');
    showToast(isEdit ? `Регион «${trimmed}» обновлён` : `Регион «${trimmed}» создан`);
  };

  const handleDeleteRegion = (regionId: string) => {
    if (!isDm || regionsList.length <= 1) return;
    const nextRegions = { ...regionsMap };
    const removedName = nextRegions[regionId]?.name ?? regionId;
    delete nextRegions[regionId];
    const remainingKeys = Object.keys(nextRegions);
    const nextActive = activeRegion.id === regionId ? remainingKeys[0] : activeRegion.id;
    patchWorldMutation.mutate({ weatherRegions: nextRegions, activeRegionId: nextActive });
    setRegionEditorMode('closed');
    showToast(`Регион «${removedName}» удалён`);
  };

  const handleResetPresetRegion = (regionId: string) => {
    const preset = DEFAULT_WEATHER_REGIONS[regionId];
    if (!preset) return;
    openRegionEditor(preset);
    const nextRegions = { ...regionsMap, [regionId]: preset };
    patchWorldMutation.mutate({ weatherRegions: nextRegions, activeRegionId: regionId });
    showToast(`Настройки «${preset.name}» сброшены к стандартным`);
  };

  const handleRestoreAllStandardRegions = () => {
    if (!isDm) return;
    const nextRegions = { ...regionsMap, ...DEFAULT_WEATHER_REGIONS };
    patchWorldMutation.mutate({ weatherRegions: nextRegions });
    showToast('Все 6 стандартных регионов восстановлены');
  };

  const handleRerollDayWeather = () => {
    if (!isDm) return;
    const prevSalt = Number(weatherOverrides[dateInfo.dayKey]) || 0;
    patchWorldMutation.mutate({
      weatherOverrides: {
        ...weatherOverrides,
        [dateInfo.dayKey]: prevSalt + 1
      }
    });
    showToast('Погода на текущий день перегенерирована');
  };

  const allNotes = (world?.calendarNotes ?? {}) as Record<string, CalendarNoteItem[]>;
  const dayNotes = Array.isArray(allNotes[activeDayKey]) ? allNotes[activeDayKey] : [];
  const missingStandardCount = Object.keys(DEFAULT_WEATHER_REGIONS).filter((id) => !regionsMap[id]).length;

  const handleAddNote = (e: FormEvent) => {
    e.preventDefault();
    if (!canCreateNotes || !noteTitle.trim()) return;
    addNoteMutation.mutate({
      dayKey: activeDayKey,
      title: noteTitle.trim(),
      body: noteBody.trim(),
      access: isDm ? noteAccess : undefined
    });
  };

  const handleDeleteNote = (noteId: string) => {
    deleteNoteMutation.mutate({ dayKey: activeDayKey, noteId });
  };

  const jumpPeriodObj = GREYHAWK_PERIODS[jumpPeriodIndex] ?? GREYHAWK_PERIODS[0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Clock & Date Header */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <Calendar size={24} style={{ color: 'var(--text-gold)' }} />
            <div>
              <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.45rem', color: 'var(--text-main)' }}>
                {dateInfo.dayInPeriod} {dateInfo.period.name}, {dateInfo.year} ОЛ
              </h1>
              <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>
                {dateInfo.weekdayName} • {dateInfo.period.season} • {dateInfo.phaseName} (рассвет {dateInfo.sunriseText}, закат {dateInfo.sunsetText})
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span className="badge badge-player" style={{ fontSize: '1rem', padding: '6px 12px', fontFamily: 'var(--font-mono)' }}>
              <Clock size={16} />
              {formatClock(dateInfo.hour, dateInfo.minute, extraSeconds)}
            </span>

            {isDm && (
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={Boolean(world?.syncRoundTime)}
                  onChange={(e) => patchWorldMutation.mutate({ syncRoundTime: e.target.checked })}
                />
                <RefreshCw size={14} />
                Синхронизировать с раундами боя (+6 сек)
              </label>
            )}
          </div>
        </div>

        {isDm && (
          <>
            {/* Quick Time-of-Day Jump + Steps */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '10px', borderTop: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginRight: '4px' }}>Перемотать к:</span>
                {TIME_OF_DAY_PRESETS.map((preset) => {
                  const Icon = preset.icon;
                  const targetMins = advanceMinutesToTimeOfDay(currentMinute, preset.hour);
                  const deltaH = Math.round(((targetMins - currentMinute) / 60) * 10) / 10;
                  return (
                    <button
                      key={preset.hour}
                      type="button"
                      className="btn btn-gold btn-sm"
                      title={`Перемотать вперёд (+${deltaH} ч)`}
                      onClick={() => setWorldMinutes(targetMins)}
                    >
                      <Icon size={14} />
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginRight: '4px' }}>Шаг времени:</span>
                <button type="button" className="btn btn-sm" onClick={() => advanceMinutes(-1440)}>-1 день</button>
                <button type="button" className="btn btn-sm" onClick={() => advanceMinutes(-60)}>-1 час</button>
                <button type="button" className="btn btn-sm" onClick={() => advanceMinutes(1)}>+1 мин</button>
                <button type="button" className="btn btn-sm" onClick={() => advanceMinutes(10)}>+10 мин</button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => advanceMinutes(60)}>+1 час</button>
                <button type="button" className="btn btn-sm" onClick={() => advanceMinutes(480)}>+8 ч (Отдых)</button>
                <button type="button" className="btn btn-sm" onClick={() => advanceMinutes(1440)}>+1 день</button>
              </div>
            </div>

            {/* Jump directly to a specific date */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                jumpToDate(jumpYear, jumpPeriodIndex, jumpDay, jumpHour, 0);
              }}
              style={{
                display: 'flex',
                gap: '8px',
                flexWrap: 'wrap',
                alignItems: 'center',
                paddingTop: '10px',
                borderTop: '1px solid var(--border-color)'
              }}
            >
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginRight: '4px' }}>Переключиться на день:</span>
              <input
                type="number"
                className="input"
                aria-label="Год ОЛ"
                min={1}
                max={9999}
                style={{ width: '84px', padding: '5px 8px' }}
                value={jumpYear}
                onChange={(e) => setJumpYear(Number(e.target.value) || 591)}
              />
              <select
                className="select"
                aria-label="Месяц или праздник Оэрта"
                style={{ width: 'auto', padding: '5px 10px' }}
                value={jumpPeriodIndex}
                onChange={(e) => {
                  const nextIdx = Number(e.target.value);
                  const maxDays = GREYHAWK_PERIODS[nextIdx]?.days ?? 28;
                  setJumpPeriodIndex(nextIdx);
                  if (jumpDay > maxDays) setJumpDay(maxDays);
                }}
              >
                {GREYHAWK_PERIODS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.season}{p.isFestival ? ', праздник' : ''})
                  </option>
                ))}
              </select>
              <select
                className="select"
                aria-label="День периода"
                style={{ width: 'auto', padding: '5px 10px' }}
                value={Math.min(jumpDay, jumpPeriodObj.days)}
                onChange={(e) => setJumpDay(Number(e.target.value))}
              >
                {Array.from({ length: jumpPeriodObj.days }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>
                    {d} день
                  </option>
                ))}
              </select>
              <select
                className="select"
                aria-label="Час дня"
                style={{ width: 'auto', padding: '5px 10px' }}
                value={jumpHour}
                onChange={(e) => setJumpHour(Number(e.target.value))}
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>
                    {formatClock(h, 0)}
                  </option>
                ))}
              </select>
              <button type="submit" className="btn btn-primary btn-sm">
                Установить дату
              </button>
            </form>
          </>
        )}
      </section>

      {/* Moons & Current Weather */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '16px' }}>
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Moon size={18} />
            Луны Оэрта
          </h2>
          <div className="shop-item-row">
            <div>
              <strong>Луна (28 дн.)</strong>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                {moons.luna.name} • до полнолуния {moons.luna.daysToFull} дн.
              </div>
            </div>
            <span className={`badge ${moons.luna.isFull ? 'badge-dm' : ''}`}>День {moons.luna.age}/28</span>
          </div>
          <div className="shop-item-row">
            <div>
              <strong>Селена (91 дн.)</strong>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                {moons.celene.name} • до полнолуния {moons.celene.daysToFull} дн.
              </div>
            </div>
            <span className={`badge ${moons.celene.isFull ? 'badge-dm' : ''}`}>День {moons.celene.age}/91</span>
          </div>
        </section>

        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
              {renderWeatherIcon(weather.condition, 18)}
              Погода сейчас ({activeRegion.name})
            </h2>
            {isDm && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <select
                  className="select"
                  aria-label="Регион погоды"
                  style={{ width: 'auto', padding: '5px 10px' }}
                  value={activeRegion.id}
                  onChange={(e) => {
                    patchWorldMutation.mutate({ activeRegionId: e.target.value });
                    if (regionEditorMode === 'edit') {
                      const nextReg = regionsMap[e.target.value];
                      if (nextReg) openRegionEditor(nextReg);
                    }
                  }}
                >
                  {regionsList.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    regionEditorMode === 'edit' && editingRegionId === activeRegion.id
                      ? setRegionEditorMode('closed')
                      : openRegionEditor(activeRegion)
                  }
                  title="Редактировать параметры выбранного региона"
                >
                  <Edit3 size={13} />
                  Редактировать
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    regionEditorMode === 'create'
                      ? setRegionEditorMode('closed')
                      : openRegionEditor(null)
                  }
                  title="Создать новый регион погоды"
                >
                  <Plus size={14} />
                  Новый
                </button>
                <button
                  type="button"
                  className="btn-icon"
                  onClick={handleRerollDayWeather}
                  title="Перегенерировать погоду на текущий день"
                  aria-label="Перегенерировать погоду на текущий день"
                >
                  <RefreshCw size={14} />
                </button>
              </div>
            )}
          </div>

          {isDm && regionEditorMode !== 'closed' && (
            <form
              onSubmit={handleSaveRegion}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                padding: '10px',
                borderRadius: '8px',
                border: '1px solid var(--border-gold)',
                background: 'var(--bg-surface, rgba(0, 0, 0, 0.14))'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <strong style={{ fontSize: '0.92rem' }}>
                  {regionEditorMode === 'edit' ? `Редактирование региона: ${activeRegion.name}` : 'Новый регион погоды'}
                </strong>
                <button type="button" className="btn-icon" onClick={() => setRegionEditorMode('closed')} aria-label="Закрыть редактор региона">
                  <X size={15} />
                </button>
              </div>

              <input
                className="input"
                value={regionName}
                onChange={(e) => setRegionName(e.target.value)}
                placeholder="Название (напр. Пустыня, Море Пыли, Леса)..."
                required
              />

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '8px' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  Средняя летом (°C)
                  <input
                    type="number"
                    step="0.5"
                    className="input"
                    value={regionSummerTemp}
                    onChange={(e) => setRegionSummerTemp(Number(e.target.value))}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  Средняя зимой (°C)
                  <input
                    type="number"
                    step="0.5"
                    className="input"
                    value={regionWinterTemp}
                    onChange={(e) => setRegionWinterTemp(Number(e.target.value))}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  Перепад день/ночь (°C)
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={30}
                    className="input"
                    value={regionDiurnalAmp}
                    onChange={(e) => setRegionDiurnalAmp(Number(e.target.value))}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  Разброс по дням (°C)
                  <input
                    type="number"
                    step="0.2"
                    min={0}
                    max={12}
                    className="input"
                    value={regionTempSigma}
                    onChange={(e) => setRegionTempSigma(Number(e.target.value))}
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: '8px' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  Сдвиг осадков (-0.5..+0.5)
                  <input
                    type="number"
                    step="0.05"
                    min={-0.5}
                    max={0.5}
                    className="input"
                    value={regionPrecipBias}
                    onChange={(e) => setRegionPrecipBias(Number(e.target.value))}
                    title="-0.35 очень сухо, 0 обычно, +0.28 очень сыро"
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  Базовый ветер (м/с)
                  <input
                    type="number"
                    step="0.5"
                    min={0.5}
                    max={35}
                    className="input"
                    value={regionWindBase}
                    onChange={(e) => setRegionWindBase(Number(e.target.value))}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  Преобладающий ветер
                  <select
                    className="select"
                    value={regionWindDeg}
                    onChange={(e) => setRegionWindDeg(Number(e.target.value))}
                  >
                    <option value={0}>Северный (С)</option>
                    <option value={45}>Северо-восточный (СВ)</option>
                    <option value={90}>Восточный (В)</option>
                    <option value={135}>Юго-восточный (ЮВ)</option>
                    <option value={180}>Южный (Ю)</option>
                    <option value={225}>Юго-западный (ЮЗ)</option>
                    <option value={270}>Западный (З)</option>
                    <option value={315}>Северо-западный (СЗ)</option>
                  </select>
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', paddingTop: '4px' }}>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {regionEditorMode === 'edit' && STANDARD_REGION_IDS.has(editingRegionId) && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => handleResetPresetRegion(editingRegionId)}
                    >
                      <RotateCcw size={13} />
                      Сбросить пресет
                    </button>
                  )}
                  {regionEditorMode === 'edit' && regionsList.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => handleDeleteRegion(editingRegionId)}
                    >
                      <Trash2 size={13} />
                      Удалить регион
                    </button>
                  )}
                  {missingStandardCount > 0 && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={handleRestoreAllStandardRegions}
                    >
                      Вернуть стандартные ({missingStandardCount})
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '6px' }}>
                  <button type="button" className="btn btn-sm" onClick={() => setRegionEditorMode('closed')}>
                    Отмена
                  </button>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={patchWorldMutation.isPending}>
                    {regionEditorMode === 'edit' ? 'Сохранить изменения' : 'Создать и выбрать'}
                  </button>
                </div>
              </div>
            </form>
          )}

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <span className="badge badge-player" style={{ fontSize: '0.98rem' }}>
              {formatSignedTemp(weather.tempC)} °C
            </span>
            <span className="badge">{weather.condition}</span>
            {weather.precipMm > 0 && <span className="badge">Осадки {weather.precipMm} мм</span>}
            <span className="badge">
              <Wind size={13} />
              {weather.windDir} {weather.windMs} м/с
            </span>
            <span className="badge">Влажность {weather.humidity}%</span>
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '8px',
              fontSize: '0.82rem',
              padding: '6px 10px',
              borderRadius: '6px',
              background: 'var(--bg-surface, rgba(0, 0, 0, 0.14))',
              border: '1px solid var(--border-color)'
            }}
          >
            <span>
              <strong>Средняя за день:</strong> {formatSignedTemp(currentDaySummary.avgTempC)} °C ({formatSignedTemp(currentDaySummary.minTempC)}° … {formatSignedTemp(currentDaySummary.maxTempC)}°)
            </span>
            <span>• Днём: <strong>{currentDaySummary.dominantCondition}</strong></span>
            <span>• Ветер ср. {currentDaySummary.avgWindMs} м/с</span>
          </div>

          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: '2px' }}>
            {weatherEffects.map((eff) => (
              <div key={eff}>{eff}</div>
            ))}
          </div>
        </section>
      </div>

      {/* Hourly Weather for Current / Selected Day */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Clock size={18} />
              Почасовая погода — {hourlyTarget.label}
            </h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Регион: {activeRegion.name} • Средняя за сутки: {formatSignedTemp(hourlySummary.avgTempC)} °C (от {formatSignedTemp(hourlySummary.minTempC)}° до {formatSignedTemp(hourlySummary.maxTempC)}°)
              {isDm ? ' • Клик по часу перематывает время' : ''}
            </p>
          </div>

          {activeDayKey !== dateInfo.dayKey && (
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                className={`btn btn-sm ${hourlyScope === 'current' ? 'btn-primary' : ''}`}
                onClick={() => setHourlyScope('current')}
              >
                Текущий день
              </button>
              <button
                type="button"
                className={`btn btn-sm ${hourlyScope === 'selected' ? 'btn-primary' : ''}`}
                onClick={() => setHourlyScope('selected')}
              >
                Выбранный ({formatDayKeyLabel(activeDayKey)})
              </button>
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(126px, 1fr))', gap: '8px' }}>
          {hourlySummary.hours.map((h) => {
            const isNowHour = hourlyTarget.isCurrentDay && h.hour === dateInfo.hour;
            const isPresetAnchor = h.hour === 0 || h.hour === 6 || h.hour === 12 || h.hour === 18;
            return (
              <button
                key={h.hour}
                type="button"
                disabled={!isDm}
                onClick={() => {
                  if (!isDm) return;
                  if (hourlyTarget.isCurrentDay) {
                    jumpToDate(dateInfo.year, dateInfo.periodIndex, dateInfo.dayInPeriod, h.hour, 0);
                  } else {
                    jumpToDate(selectedDayParsed.year, selectedDayParsed.periodIndex, selectedDayParsed.dayInPeriod, h.hour, 0);
                  }
                }}
                style={{
                  textAlign: 'left',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: isNowHour
                    ? '2px solid var(--text-gold)'
                    : isPresetAnchor
                      ? '1px solid var(--accent-primary, var(--border-color))'
                      : '1px solid var(--border-color)',
                  background: isNowHour ? 'rgba(212, 168, 83, 0.14)' : 'var(--bg-surface, rgba(0, 0, 0, 0.14))',
                  color: 'inherit',
                  cursor: isDm ? 'pointer' : 'default',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px'
                }}
                title={isDm ? `Переключиться на ${h.timeLabel}` : undefined}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontFamily: 'var(--font-mono)', fontSize: '0.86rem' }}>
                  <strong>{h.timeLabel}</strong>
                  {renderWeatherIcon(h.condition, 14)}
                </div>
                <div style={{ fontSize: '0.96rem', fontWeight: 700, color: 'var(--text-main)' }}>
                  {formatSignedTemp(h.tempC)} °C
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', lineHeight: 1.2 }}>
                  {h.condition}{h.precipMm > 0 ? ` (${h.precipMm} мм)` : ''}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  {h.windDir} {h.windMs} м/с • {h.humidity}%
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Period Grid (with daily average weather on each day) + Selected Day Panel & Notes */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px', alignItems: 'start' }}>
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem' }}>
              {viewPeriod.name}, {viewYear} ОЛ ({viewPeriod.days} дн.)
            </h2>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Предыдущий период"
                onClick={() => shiftBrowsePeriod(-1)}
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setBrowsePeriod(null);
                  setSelectedDayKey(dateInfo.dayKey);
                }}
              >
                Сегодня
              </button>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Следующий период"
                onClick={() => shiftBrowsePeriod(1)}
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <select
              className="select"
              style={{ flex: '1 1 170px', padding: '5px 8px' }}
              value={viewPeriod.id}
              onChange={(e) => setBrowsePeriod({ year: viewYear, periodIndex: Number(e.target.value) })}
            >
              {GREYHAWK_PERIODS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.season}{p.isFestival ? ', праздник' : ''})
                </option>
              ))}
            </select>
            <input
              type="number"
              className="input"
              aria-label="Год просмотра календаря"
              min={1}
              max={9999}
              style={{ width: '84px', padding: '5px 8px' }}
              value={viewYear}
              onChange={(e) => setBrowsePeriod({ year: Math.max(1, Number(e.target.value) || 591), periodIndex: viewPeriod.id })}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: '6px', textAlign: 'center', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
            {GREYHAWK_WEEKDAYS.map((wd) => (
              <span key={wd.short} title={wd.full}>{wd.short}</span>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: '6px' }}>
            {monthGridDays.map(({ day, key, summary, dayMoons }) => {
              const isToday = key === dateInfo.dayKey;
              const isSelected = key === activeDayKey;
              const notesCount = Array.isArray(allNotes[key]) ? allNotes[key].length : 0;
              const avgRound = Math.round(summary.avgTempC);
              return (
                <button
                  key={key}
                  type="button"
                  className={`btn btn-sm ${isSelected ? 'btn-primary' : isToday ? 'btn-gold' : ''}`}
                  style={{
                    padding: '6px 4px',
                    position: 'relative',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '2px',
                    minHeight: '52px',
                    justifyContent: 'space-between'
                  }}
                  title={`${day} ${viewPeriod.name}: ${summary.dominantCondition}, ср. ${formatSignedTemp(summary.avgTempC)} °C (${formatSignedTemp(summary.minTempC)}°…${formatSignedTemp(summary.maxTempC)}°)`}
                  onClick={() => setSelectedDayKey(key)}
                >
                  <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.84rem' }}>
                    <strong>{day}</strong>
                    {notesCount > 0 && (
                      <span
                        style={{
                          width: '6px',
                          height: '6px',
                          borderRadius: '999px',
                          background: 'var(--text-gold)'
                        }}
                        title={`Заметок: ${notesCount}`}
                      />
                    )}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '3px',
                      fontSize: '0.72rem',
                      opacity: 0.92,
                      fontFamily: 'var(--font-mono)'
                    }}
                  >
                    {renderWeatherIcon(summary.dominantCondition, 11)}
                    <span>{avgRound > 0 ? `+${avgRound}` : avgRound}°</span>
                  </div>
                  {(dayMoons.luna.isFull || dayMoons.celene.isFull) && (
                    <span
                      style={{
                        position: 'absolute',
                        bottom: '2px',
                        right: '3px',
                        fontSize: '0.62rem',
                        color: 'var(--text-gold)'
                      }}
                      title={dayMoons.luna.isFull ? 'Полнолуние Луны' : 'Полнолуние Селены'}
                    >
                      ●
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {isDm && activeDayKey !== dateInfo.dayKey && (
            <button
              type="button"
              className="btn btn-gold btn-sm"
              onClick={() =>
                jumpToDate(
                  selectedDayParsed.year,
                  selectedDayParsed.periodIndex,
                  selectedDayParsed.dayInPeriod,
                  dateInfo.hour,
                  dateInfo.minute
                )
              }
            >
              Переключить дату мира на {formatDayKeyLabel(activeDayKey)}
            </button>
          )}
        </section>

        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem', margin: 0 }}>
              {formatDayKeyLabel(activeDayKey)}
            </h2>
            <span className="badge" style={{ fontSize: '0.76rem' }}>
              {selectedDayInfo.diffDays === 0
                ? 'Сегодня'
                : selectedDayInfo.diffDays > 0
                  ? `Через ${selectedDayInfo.diffDays} дн.`
                  : `${Math.abs(selectedDayInfo.diffDays)} дн. назад`}
            </span>
          </div>

          {/* Selected Day Average Weather Summary */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '8px',
              padding: '8px 10px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              background: 'var(--bg-surface, rgba(0, 0, 0, 0.14))',
              fontSize: '0.82rem'
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              {renderWeatherIcon(selectedDayInfo.summary.dominantCondition, 14)}
              <strong>{selectedDayInfo.summary.dominantCondition}</strong>
            </span>
            <span>
              • Ср. <strong>{formatSignedTemp(selectedDayInfo.summary.avgTempC)} °C</strong> ({formatSignedTemp(selectedDayInfo.summary.minTempC)}°…{formatSignedTemp(selectedDayInfo.summary.maxTempC)}°)
            </span>
            <span>• Ветер {selectedDayInfo.summary.windDir} {selectedDayInfo.summary.avgWindMs} м/с</span>
            <span>• Луна: {selectedDayInfo.moons.luna.name}, Селена: {selectedDayInfo.moons.celene.name}</span>
          </div>

          {canCreateNotes ? (
            <form onSubmit={handleAddNote} style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingBottom: '10px', borderBottom: '1px solid var(--border-color)' }}>
              <input
                className="input"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Событие, встреча или напоминание..."
                required
              />
              <textarea
                className="textarea"
                rows={2}
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                placeholder="Подробности..."
              />
              {isDm && <AccessPicker value={noteAccess} onChange={setNoteAccess} label="Видимость заметки дня" />}
              <button type="submit" className="btn btn-primary btn-sm" disabled={addNoteMutation.isPending}>
                <Plus size={14} />
                Добавить заметку
              </button>
            </form>
          ) : (
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', paddingBottom: '8px', borderBottom: '1px solid var(--border-color)' }}>
              Войдите под аккаунтом игрока или Мастера, чтобы оставлять заметки в календаре.
            </p>
          )}

          {dayNotes.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>На этот день заметок нет.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {dayNotes.map((n) => {
                const canDelete = isDm || Boolean(viewer?.id && n.authorAccountId === viewer.id);
                return (
                  <div key={n.id} className="shop-item-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '4px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <strong>{n.title}</strong>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {n.authorName && (
                          <span className="badge" style={{ fontSize: '0.72rem' }}>{n.authorName}</span>
                        )}
                        {canDelete && (
                          <button type="button" className="btn-icon" aria-label="Удалить заметку" onClick={() => handleDeleteNote(n.id)}>
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                    {n.body && <p style={{ fontSize: '0.86rem', whiteSpace: 'pre-wrap' }}>{n.body}</p>}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
