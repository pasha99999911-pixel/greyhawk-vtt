import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AccessRule, FeatDto } from '@greyhawk/shared';
import {
  ArrowLeft,
  Award,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  Trash2,
  X
} from 'lucide-react';
import { useEffectiveViewer } from '../../hooks/useAuth';
import { useSpellIndex } from '../../hooks/useSpellIndex';
import { apiFetch } from '../../lib/api';
import { buildQueryString, rollDiceViaApi, type FeatsListResponse } from '../../lib/compendiumApi';
import { FormattedDiceText } from '../../lib/formatters';
import { useUiStore } from '../../stores/uiStore';
import { AccessPicker } from '../auth/AccessPicker';

const PAGE_SIZE = 60;
const ABILITY_FILTER_OPTIONS = ['', 'Сила', 'Ловкость', 'Телосложение', 'Интеллект', 'Мудрость', 'Харизма'];

export function FeatsView() {
  const { isDm } = useEffectiveViewer();
  const queryClient = useQueryClient();
  const { spellIndex } = useSpellIndex();
  const setSpellModalQuery = useUiStore((s) => s.setSpellModalQuery);
  const showToast = useUiStore((s) => s.showToast);

  const [q, setQ] = useState('');
  const [hasReq, setHasReq] = useState<'all' | 'true' | 'false'>('all');
  const [homebrew, setHomebrew] = useState<'all' | 'true' | 'false'>('all');
  const [abilityFilter, setAbilityFilter] = useState('');
  const [offset, setOffset] = useState(0);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'detail'>('list');

  // DM Modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formNameEn, setFormNameEn] = useState('');
  const [formReq, setFormReq] = useState('');
  const [formHasReq, setFormHasReq] = useState(false);
  const [formHomebrew, setFormHomebrew] = useState(true);
  const [formDesc, setFormDesc] = useState('');
  const [formAccess, setFormAccess] = useState<AccessRule>({ mode: 'all', accounts: [] });

  const listQuery = useQuery({
    queryKey: ['compendium', 'feats', { q, hasReq, homebrew, offset }],
    queryFn: () =>
      apiFetch<FeatsListResponse>(
        `/api/compendium/feats${buildQueryString({
          q: q.trim(),
          hasReq: hasReq === 'all' ? undefined : hasReq,
          homebrew: homebrew === 'all' ? undefined : homebrew,
          limit: PAGE_SIZE,
          offset
        })}`
      ),
    staleTime: 30_000
  });

  const rawItems = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;

  const items = useMemo(() => {
    if (!abilityFilter) return rawItems;
    const needle = abilityFilter.toLowerCase();
    return rawItems.filter((f) => {
      const req = String(f.data.requirements || '').toLowerCase();
      const desc = String(f.data.desc || f.data.description || '').toLowerCase();
      return req.includes(needle) || desc.includes(needle);
    });
  }, [rawItems, abilityFilter]);

  const activeFeat = items.find((f) => f.slug === selectedSlug) ?? items[0] ?? null;

  useEffect(() => {
    if (!selectedSlug && items.length > 0) {
      setSelectedSlug(items[0].slug);
    }
  }, [items, selectedSlug]);

  const handleRoll = async (formula: string, label?: string) => {
    try {
      const entry = await rollDiceViaApi(formula, label);
      showToast(`${entry.label || entry.formula}: ${entry.total} [${entry.rolls.join(', ')}]`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка броска', 'err');
    }
  };

  const saveFeatMutation = useMutation({
    mutationFn: async () => {
      const dataPatch = {
        requirements: formReq,
        desc: formDesc
      };
      if (editingSlug) {
        return apiFetch<{ ok: boolean; item: FeatDto }>(`/api/compendium/feats/${encodeURIComponent(editingSlug)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: formName,
            nameEn: formNameEn,
            hasReq: formHasReq,
            homebrew: formHomebrew,
            access: formAccess,
            data: dataPatch
          })
        });
      }
      return apiFetch<{ ok: boolean; item: FeatDto }>('/api/compendium/feats', {
        method: 'POST',
        body: JSON.stringify({
          name: formName,
          nameEn: formNameEn,
          hasReq: formHasReq,
          homebrew: formHomebrew,
          access: formAccess,
          data: dataPatch
        })
      });
    },
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['compendium', 'feats'] });
      setSelectedSlug(res.item.slug);
      setEditorOpen(false);
      showToast(editingSlug ? 'Черта обновлена' : 'Черта создана');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Ошибка сохранения', 'err');
    }
  });

  const deleteFeatMutation = useMutation({
    mutationFn: (slug: string) =>
      apiFetch(`/api/compendium/feats/${encodeURIComponent(slug)}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['compendium', 'feats'] });
      setSelectedSlug(null);
      setMobileView('list');
      showToast('Черта удалена');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Ошибка удаления', 'err');
    }
  });

  const openCreateModal = () => {
    setEditingSlug(null);
    setFormName('');
    setFormNameEn('');
    setFormReq('');
    setFormHasReq(false);
    setFormHomebrew(true);
    setFormDesc('');
    setFormAccess({ mode: 'all', accounts: [] });
    setEditorOpen(true);
  };

  const openEditModal = (f: FeatDto) => {
    setEditingSlug(f.slug);
    setFormName(f.name);
    setFormNameEn(f.nameEn);
    setFormReq(String(f.data.requirements || ''));
    setFormHasReq(f.hasReq);
    setFormHomebrew(f.homebrew);
    setFormDesc(String(f.data.desc || f.data.description || ''));
    setFormAccess(f.access ?? { mode: 'all', accounts: [] });
    setEditorOpen(true);
  };

  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const d = activeFeat?.data ?? {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <span className="form-label">Черты персонажей ({total})</span>
          {isDm && (
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreateModal}>
              <Plus size={15} />
              Новая черта
            </button>
          )}
        </div>

        <div className="mech-filters-grid">
          <div className="form-field">
            <label className="form-label" htmlFor="feat-search">Поиск</label>
            <input
              id="feat-search"
              className="input"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setOffset(0);
              }}
              placeholder="Поиск по названию..."
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="feat-req">Требования</label>
            <select
              id="feat-req"
              className="select"
              value={hasReq}
              onChange={(e) => {
                setHasReq(e.target.value as 'all' | 'true' | 'false');
                setOffset(0);
              }}
            >
              <option value="all">Все черты</option>
              <option value="false">Без требований</option>
              <option value="true">С требованиями</option>
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="feat-ability">Характеристика</label>
            <select
              id="feat-ability"
              className="select"
              value={abilityFilter}
              onChange={(e) => setAbilityFilter(e.target.value)}
            >
              {ABILITY_FILTER_OPTIONS.map((ab) => (
                <option key={ab || 'all'} value={ab}>{ab || 'Любая характеристика'}</option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="feat-hb">Источник</label>
            <select
              id="feat-hb"
              className="select"
              value={homebrew}
              onChange={(e) => {
                setHomebrew(e.target.value as 'all' | 'true' | 'false');
                setOffset(0);
              }}
            >
              <option value="all">Все</option>
              <option value="false">Официальные / UA</option>
              <option value="true">Хомбрю</option>
            </select>
          </div>
        </div>
      </div>

      <div className="split-workspace" data-mobile-view={mobileView}>
        <div className="split-list-column card" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {listQuery.isLoading ? (
            <p style={{ color: 'var(--text-muted)' }}>Загрузка черт...</p>
          ) : items.length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>Черты не найдены.</p>
          ) : (
            items.map((f) => (
              <button
                key={f.slug}
                type="button"
                className={`list-item-card ${activeFeat?.slug === f.slug ? 'active' : ''}`}
                onClick={() => {
                  setSelectedSlug(f.slug);
                  setMobileView('detail');
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {f.name}
                  </div>
                </div>
                {f.hasReq && <span className="badge badge-dm">Треб.</span>}
              </button>
            ))
          )}

          <div className="pagination-bar">
            <button
              type="button"
              className="btn btn-sm"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
            >
              <ChevronLeft size={15} />
              Назад
            </button>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Стр. {currentPage} / {totalPages}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              disabled={offset + PAGE_SIZE >= total}
              onClick={() => setOffset(offset + PAGE_SIZE)}
            >
              Вперёд
              <ChevronRight size={15} />
            </button>
          </div>
        </div>

        <div className="split-detail-column">
          <button type="button" className="btn btn-sm mobile-back-btn" onClick={() => setMobileView('list')}>
            <ArrowLeft size={15} />
            К списку черт
          </button>

          {!activeFeat ? (
            <div className="card" style={{ color: 'var(--text-muted)' }}>Выберите черту из списка.</div>
          ) : (
            <article className="statblock-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.4rem', color: 'var(--text-main)' }}>
                    <Award size={18} style={{ verticalAlign: 'middle', marginRight: '6px' }} />
                    {activeFeat.name}
                  </h2>
                </div>

                {isDm && (
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button type="button" className="btn btn-sm" onClick={() => openEditModal(activeFeat)}>
                      <Edit3 size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => deleteFeatMutation.mutate(activeFeat.slug)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {Boolean(d.source_name || d.source) && (
                  <span className="badge">{String(d.source_name || d.source)}</span>
                )}
                {activeFeat.homebrew && <span className="badge badge-dm">Хомбрю</span>}
              </div>

              {Boolean(d.requirements) && (
                <div style={{ fontSize: '0.9rem' }}>
                  <strong>Требования:</strong> {String(d.requirements)}
                </div>
              )}

              <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.55, fontSize: '0.92rem', borderTop: '1px solid var(--border-color)', paddingTop: '10px' }}>
                <FormattedDiceText
                  text={String(d.desc || d.description || 'Описание отсутствует.')}
                  labelPrefix={activeFeat.name}
                  spellIndex={spellIndex}
                  onRoll={handleRoll}
                  onSpellClick={(name) => setSpellModalQuery(name)}
                />
              </div>
            </article>
          )}
        </div>
      </div>

      {/* DM Feat Editor Modal */}
      {editorOpen && (
        <div className="modal-overlay" onClick={() => setEditorOpen(false)}>
          <div className="modal-dialog" style={{ width: 'min(620px, 100%)' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">{editingSlug ? 'Редактировать черту' : 'Новая черта'}</h2>
              <button type="button" className="btn-icon" onClick={() => setEditorOpen(false)} aria-label="Закрыть">
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
              <div className="form-field">
                <label className="form-label">Название</label>
                <input className="input" value={formName} onChange={(e) => setFormName(e.target.value)} />
              </div>
              <div className="form-field" style={{ gridColumn: '1 / -1' }}>
                <label className="form-label">Требования</label>
                <input
                  className="input"
                  value={formReq}
                  onChange={(e) => {
                    setFormReq(e.target.value);
                    setFormHasReq(Boolean(e.target.value.trim()));
                  }}
                  placeholder="Напр. Сила 13 или выше"
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <label className="checkbox-row">
                <input type="checkbox" checked={formHasReq} onChange={(e) => setFormHasReq(e.target.checked)} />
                Есть требования
              </label>
              <label className="checkbox-row">
                <input type="checkbox" checked={formHomebrew} onChange={(e) => setFormHomebrew(e.target.checked)} />
                Хомбрю
              </label>
            </div>

            <div className="form-field">
              <label className="form-label">Описание</label>
              <textarea className="textarea" rows={4} value={formDesc} onChange={(e) => setFormDesc(e.target.value)} />
            </div>

            <AccessPicker value={formAccess} onChange={setFormAccess} />

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" className="btn" onClick={() => setEditorOpen(false)}>Отмена</button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!formName.trim() || saveFeatMutation.isPending}
                onClick={() => saveFeatMutation.mutate()}
              >
                Сохранить
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
