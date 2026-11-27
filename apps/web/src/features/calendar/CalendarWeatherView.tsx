import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AccessRule, WorldStateDto } from '@greyhawk/shared';
import {
  Calendar,
  Clock,
  CloudRain,
  Moon,
  Plus,
  RefreshCw,
  Sun,
  Trash2,
  Wind
} from 'lucide-react';
import { useEffectiveViewer } from '../../hooks/useAuth';
import { apiFetch } from '../../lib/api';
import { useUiStore } from '../../stores/uiStore';
import { AccessPicker } from '../auth/AccessPicker';
import {
  computeWeatherForHour,
  DEFAULT_TEMPERATE_REGION,
  formatClock,
  getMoonPhases,
  GREYHAWK_PERIODS,
  minutesToOerthDate,
  oerthDateToMinutes,
  type WeatherRegionConfig
} from './calendarMath';

interface CalendarNoteItem {
  id: string;
  title: string;
  body: string;
  category?: string;
  access?: AccessRule;
}

export function CalendarWeatherView() {
  const { isDm } = useEffectiveViewer();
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

  const dateInfo = useMemo(() => minutesToOerthDate(currentMinute), [currentMinute]);
  const moons = useMemo(() => getMoonPhases(dateInfo.totalDays), [dateInfo.totalDays]);

  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const activeDayKey = selectedDayKey ?? dateInfo.dayKey;

  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteAccess, setNoteAccess] = useState<AccessRule>({ mode: 'all', accounts: [] });

  const regionsMap = (world?.weatherRegions ?? { temperate: DEFAULT_TEMPERATE_REGION }) as Record<string, WeatherRegionConfig>;
  const activeRegion = regionsMap[world?.activeRegionId ?? 'temperate'] ?? DEFAULT_TEMPERATE_REGION;

  const weather = useMemo(
    () => computeWeatherForHour(worldSeed, dateInfo.totalDays, dateInfo.dayOfYear, dateInfo.hour, activeRegion),
    [worldSeed, dateInfo.totalDays, dateInfo.dayOfYear, dateInfo.hour, activeRegion]
  );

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

  const advanceMinutes = (deltaMinutes: number) => {
    patchWorldMutation.mutate({ currentMinute: currentMinute + deltaMinutes });
  };

  const allNotes = (world?.calendarNotes ?? {}) as Record<string, CalendarNoteItem[]>;
  const dayNotes = Array.isArray(allNotes[activeDayKey]) ? allNotes[activeDayKey] : [];

  const handleAddNote = (e: FormEvent) => {
    e.preventDefault();
    if (!isDm || !noteTitle.trim()) return;
    const nextItem: CalendarNoteItem = {
      id: `cn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: noteTitle.trim(),
      body: noteBody.trim(),
      access: noteAccess
    };
    const nextNotes = {
      ...allNotes,
      [activeDayKey]: [nextItem, ...dayNotes]
    };
    patchWorldMutation.mutate({ calendarNotes: nextNotes });
    setNoteTitle('');
    setNoteBody('');
    setNoteAccess({ mode: 'all', accounts: [] });
    showToast('Заметка дня добавлена');
  };

  const handleDeleteNote = (noteId: string) => {
    if (!isDm) return;
    const nextList = dayNotes.filter((n) => n.id !== noteId);
    const nextNotes = { ...allNotes, [activeDayKey]: nextList };
    patchWorldMutation.mutate({ calendarNotes: nextNotes });
  };

  const currentPeriod = GREYHAWK_PERIODS[dateInfo.periodIndex];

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
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', paddingTop: '8px', borderTop: '1px solid var(--border-color)' }}>
            <button type="button" className="btn btn-sm" onClick={() => advanceMinutes(-60)}>-1 час</button>
            <button type="button" className="btn btn-sm" onClick={() => advanceMinutes(1)}>+1 мин</button>
            <button type="button" className="btn btn-sm" onClick={() => advanceMinutes(10)}>+10 мин</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => advanceMinutes(60)}>+1 час</button>
            <button type="button" className="btn btn-gold btn-sm" onClick={() => advanceMinutes(480)}>+8 ч (Отдых)</button>
            <button type="button" className="btn btn-sm" onClick={() => advanceMinutes(1440)}>+1 день</button>
          </div>
        )}
      </section>

      {/* Moons & Weather */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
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
              {weather.precipMm > 0 ? <CloudRain size={18} /> : <Sun size={18} />}
              Погода ({activeRegion.name})
            </h2>
            {isDm && Object.keys(regionsMap).length > 1 && (
              <select
                className="select"
                style={{ width: 'auto' }}
                value={activeRegion.id}
                onChange={(e) => patchWorldMutation.mutate({ activeRegionId: e.target.value })}
              >
                {Object.values(regionsMap).map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
            )}
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <span className="badge badge-player" style={{ fontSize: '0.95rem' }}>{weather.tempC > 0 ? `+${weather.tempC}` : weather.tempC} °C</span>
            <span className="badge">{weather.condition}</span>
            <span className="badge">
              <Wind size={13} />
              {weather.windDir} {weather.windMs} м/с
            </span>
            <span className="badge">Влажность {weather.humidity}%</span>
          </div>
        </section>
      </div>

      {/* Period Grid + Day Notes */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px', alignItems: 'start' }}>
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem' }}>
            {currentPeriod.name} ({currentPeriod.days} дн.)
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: '6px' }}>
            {Array.from({ length: currentPeriod.days }, (_, idx) => {
              const day = idx + 1;
              const key = `${dateInfo.year}-${dateInfo.periodIndex}-${day}`;
              const isToday = day === dateInfo.dayInPeriod;
              const isSelected = key === activeDayKey;
              const hasNotes = Array.isArray(allNotes[key]) && allNotes[key].length > 0;
              return (
                <button
                  key={key}
                  type="button"
                  className={`btn btn-sm ${isSelected ? 'btn-primary' : isToday ? 'btn-gold' : ''}`}
                  style={{ padding: '8px 4px', position: 'relative' }}
                  onClick={() => setSelectedDayKey(key)}
                >
                  {day}
                  {hasNotes && (
                    <span
                      style={{
                        position: 'absolute',
                        top: '3px',
                        right: '4px',
                        width: '6px',
                        height: '6px',
                        borderRadius: '999px',
                        background: 'var(--text-gold)'
                      }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </section>

        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem' }}>
            Заметки на день ({activeDayKey})
          </h2>

          {isDm && (
            <form onSubmit={handleAddNote} style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingBottom: '10px', borderBottom: '1px solid var(--border-color)' }}>
              <input
                className="input"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Событие или напоминание..."
                required
              />
              <textarea
                className="textarea"
                rows={2}
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                placeholder="Подробности..."
              />
              <AccessPicker value={noteAccess} onChange={setNoteAccess} label="Видимость заметки дня" />
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus size={14} />
                Добавить заметку
              </button>
            </form>
          )}

          {dayNotes.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>На этот день заметок нет.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {dayNotes.map((n) => (
                <div key={n.id} className="shop-item-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{n.title}</strong>
                    {isDm && (
                      <button type="button" className="btn-icon" onClick={() => handleDeleteNote(n.id)}>
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                  {n.body && <p style={{ fontSize: '0.86rem', whiteSpace: 'pre-wrap' }}>{n.body}</p>}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
