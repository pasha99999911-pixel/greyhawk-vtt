import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { DmNoteDto } from '@greyhawk/shared';
import {
  BookOpen,
  Coins,
  Dices,
  Lock,
  Pin,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  X
} from 'lucide-react';
import { useEffectiveViewer } from '../../hooks/useAuth';
import { apiFetch } from '../../lib/api';
import { useUiStore } from '../../stores/uiStore';
import {
  COMBAT_RULES_QUICK,
  DC_TABLE,
  DND_CONDITIONS_REF,
  EXHAUSTION_LEVELS_2014,
  generateRandomNpc,
  generateRandomTavernAndRumor,
  PRICES_TABLE,
  type GeneratedNpc
} from './dmScreenData';

type DmScreenTab = 'conditions' | 'rules' | 'prices' | 'generators' | 'pinned';

export function DmScreenModal() {
  const { isDm } = useEffectiveViewer();
  const open = useUiStore((s) => s.dmScreenOpen);
  const setOpen = useUiStore((s) => s.setDmScreenOpen);
  const setActiveTab = useUiStore((s) => s.setActiveTab);

  const [tab, setTab] = useState<DmScreenTab>('conditions');
  const [filter, setFilter] = useState('');
  const [npcs, setNpcs] = useState<GeneratedNpc[]>(() => [generateRandomNpc(), generateRandomNpc()]);
  const [tavernInfo, setTavernInfo] = useState(() => generateRandomTavernAndRumor());

  const dmNotesQuery = useQuery({
    queryKey: ['dm-notes'],
    queryFn: () => apiFetch<{ notes: DmNoteDto[] }>('/api/dm-notes'),
    enabled: Boolean(open && isDm),
    staleTime: 30_000
  });

  const q = filter.trim().toLowerCase();

  const filteredConditions = useMemo(
    () =>
      DND_CONDITIONS_REF.filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.summary.toLowerCase().includes(q) ||
          c.effects.some((e) => e.toLowerCase().includes(q))
      ),
    [q]
  );

  const filteredRules = useMemo(
    () =>
      COMBAT_RULES_QUICK.filter(
        (r) => !q || r.title.toLowerCase().includes(q) || r.value.toLowerCase().includes(q)
      ),
    [q]
  );

  const filteredPrices = useMemo(
    () =>
      PRICES_TABLE.filter(
        (p) => !q || p.item.toLowerCase().includes(q) || p.price.toLowerCase().includes(q)
      ),
    [q]
  );

  const pinnedNotes = useMemo(() => {
    const notes = dmNotesQuery.data?.notes ?? [];
    return notes.filter((n) => n.pinned);
  }, [dmNotesQuery.data]);

  if (!open || !isDm) return null;

  return (
    <div className="modal-overlay" onClick={() => setOpen(false)}>
      <div
        className="modal-dialog"
        style={{
          width: 'min(920px, 96vw)',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Shield size={20} style={{ color: 'var(--text-gold)' }} />
            <div>
              <h2 className="modal-title" style={{ margin: 0 }}>Ширма Мастера (D&D 5e)</h2>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Быстрая шпаргалка для живой игры за столом
              </div>
            </div>
          </div>
          <button type="button" className="btn-icon" onClick={() => setOpen(false)} aria-label="Закрыть ширму">
            <X size={18} />
          </button>
        </div>

        {/* Subtabs + Quick Filter */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {([
              { id: 'conditions', label: 'Состояния', icon: Sparkles },
              { id: 'rules', label: 'СЛ и Правила', icon: BookOpen },
              { id: 'prices', label: 'Таверна и Цены', icon: Coins },
              { id: 'generators', label: 'Генератор НПС', icon: Dices },
              { id: 'pinned', label: `Закреплено (${pinnedNotes.length})`, icon: Pin }
            ] as const).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`btn btn-sm ${tab === item.id ? 'btn-primary' : ''}`}
                  onClick={() => setTab(item.id)}
                >
                  <Icon size={14} />
                  {item.label}
                </button>
              );
            })}
          </div>

          {(tab === 'conditions' || tab === 'rules' || tab === 'prices') && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Search size={14} style={{ color: 'var(--text-muted)' }} />
              <input
                className="input"
                style={{ width: '180px', padding: '4px 8px', fontSize: '0.84rem' }}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Фильтр по ширме..."
              />
            </div>
          )}
        </div>

        {/* Content */}
        <div style={{ overflowY: 'auto', maxHeight: '66vh', paddingRight: '4px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {tab === 'conditions' && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '8px' }}>
                {filteredConditions.map((c) => (
                  <div
                    key={c.name}
                    style={{
                      padding: '10px',
                      borderRadius: '8px',
                      border: '1px solid var(--border-color)',
                      background: 'var(--bg-surface, rgba(0, 0, 0, 0.14))',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px'
                    }}
                  >
                    <strong style={{ color: 'var(--text-gold)' }}>{c.name}</strong>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{c.summary}</div>
                    <ul style={{ margin: '4px 0 0 16px', padding: 0, fontSize: '0.82rem', lineHeight: 1.4 }}>
                      {c.effects.map((eff) => (
                        <li key={eff}>{eff}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              <div
                style={{
                  padding: '10px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-surface, rgba(0, 0, 0, 0.14))'
                }}
              >
                <strong style={{ display: 'block', marginBottom: '6px', color: 'var(--text-crimson)' }}>
                  Истощение (уровни накапливаются)
                </strong>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '6px', fontSize: '0.84rem' }}>
                  {EXHAUSTION_LEVELS_2014.map((ex) => (
                    <div key={ex.level} className="shop-item-row" style={{ padding: '4px 8px' }}>
                      <strong>Ур. {ex.level}</strong>
                      <span>{ex.effect}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'rules' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div
                style={{
                  padding: '10px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-surface, rgba(0, 0, 0, 0.14))'
                }}
              >
                <strong style={{ display: 'block', marginBottom: '8px', color: 'var(--text-gold)' }}>
                  Шкала сложности проверок (СЛ)
                </strong>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '6px' }}>
                  {DC_TABLE.map((row) => (
                    <div key={row.dc} className="shop-item-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '2px' }}>
                      <div>
                        <span className="badge badge-dm" style={{ marginRight: '6px' }}>СЛ {row.dc}</span>
                        <strong>{row.label}</strong>
                      </div>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{row.example}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {filteredRules.map((r) => (
                  <div key={r.title} className="shop-item-row" style={{ gap: '10px', flexWrap: 'wrap' }}>
                    <strong>{r.title}</strong>
                    <span style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>{r.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'prices' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '4px' }}>
                Курс монет: 1 пм = 10 зм • 1 зм = 2 эм = 10 см = 100 мм
              </div>
              {filteredPrices.map((row) => (
                <div key={row.item} className="shop-item-row">
                  <span>{row.item}</span>
                  <span className="badge badge-gold">{row.price}</span>
                </div>
              ))}
            </div>
          )}

          {tab === 'generators' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <strong>Быстрые НПС для импровизации</strong>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setNpcs([generateRandomNpc(), generateRandomNpc(), generateRandomNpc()])}
                >
                  <RefreshCw size={14} />
                  Сгенерировать новых НПС
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '8px' }}>
                {npcs.map((npc, idx) => (
                  <div
                    key={`${npc.name}-${idx}`}
                    style={{
                      padding: '10px',
                      borderRadius: '8px',
                      border: '1px solid var(--border-color)',
                      background: 'var(--bg-surface, rgba(0, 0, 0, 0.14))',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                      fontSize: '0.85rem'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ color: 'var(--text-gold)' }}>{npc.name}</strong>
                      <span className="badge">{npc.race}</span>
                    </div>
                    <div><strong>Деталь:</strong> {npc.trait}</div>
                    <div style={{ color: 'var(--text-muted)' }}><strong>Мотив:</strong> {npc.motive}</div>
                  </div>
                ))}
              </div>

              <div
                style={{
                  padding: '12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-surface, rgba(0, 0, 0, 0.14))',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <strong style={{ color: 'var(--text-gold)' }}>{tavernInfo.tavern}</strong>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setTavernInfo(generateRandomTavernAndRumor())}
                  >
                    <RefreshCw size={13} />
                    Другой слух / таверна
                  </button>
                </div>
                <p style={{ margin: 0, fontSize: '0.88rem' }}>
                  <strong>Слух у стойки:</strong> {tavernInfo.rumor}
                </p>
              </div>
            </div>
          )}

          {tab === 'pinned' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {pinnedNotes.length === 0 ? (
                <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                  Нет закреплённых заметок Мастера. Закрепите важные заметки в «Портале Партии → Заметки Мастера», и они появятся здесь.
                </div>
              ) : (
                pinnedNotes.map((note) => (
                  <div key={note.id} className="shop-item-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '4px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <Lock size={13} style={{ color: 'var(--text-gold)' }} />
                        {note.title}
                      </strong>
                      <span className="badge">{note.category}</span>
                    </div>
                    {note.body && <p style={{ margin: 0, fontSize: '0.86rem', whiteSpace: 'pre-wrap' }}>{note.body}</p>}
                  </div>
                ))
              )}

              <div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setOpen(false);
                    setActiveTab('party');
                  }}
                >
                  Открыть все заметки Мастера
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
