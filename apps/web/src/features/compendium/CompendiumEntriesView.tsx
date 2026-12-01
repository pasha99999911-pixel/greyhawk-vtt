import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  isStructuredClassData,
  type AccessRule,
  type CompendiumCategory,
  type CompendiumEntryDto
} from '@greyhawk/shared';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  X
} from 'lucide-react';
import { useEffectiveViewer } from '../../hooks/useAuth';
import { useSpellIndex } from '../../hooks/useSpellIndex';
import { apiFetch } from '../../lib/api';
import {
  buildQueryString,
  rollDiceViaApi,
  type CompendiumEntriesListResponse
} from '../../lib/compendiumApi';
import { FormattedDiceText } from '../../lib/formatters';
import { useUiStore } from '../../stores/uiStore';
import { AccessPicker } from '../auth/AccessPicker';
import { ClassDetailView } from './ClassDetailView';

const PAGE_SIZE = 60;

const CATEGORY_META: Record<
  CompendiumCategory,
  { title: string; singular: string; createLabel: string; groupLabel: string; emptyText: string }
> = {
  race: {
    title: 'Расы и народы Оэрика',
    singular: 'Раса',
    createLabel: 'Новая раса',
    groupLabel: 'Категория народа',
    emptyText: 'Расы не найдены.'
  },
  class: {
    title: 'Классы и традиции',
    singular: 'Класс',
    createLabel: 'Новый класс',
    groupLabel: 'Раздел',
    emptyText: 'Классы не найдены.'
  },
  background: {
    title: 'Региональные предыстории',
    singular: 'Предыстория',
    createLabel: 'Новая предыстория',
    groupLabel: 'Группа предысторий',
    emptyText: 'Предыстории не найдены.'
  },
  equipment: {
    title: 'Снаряжение, оружие и доспехи',
    singular: 'Снаряжение',
    createLabel: 'Новое снаряжение',
    groupLabel: 'Раздел снаряжения',
    emptyText: 'Снаряжение не найдено.'
  }
};

export function CompendiumEntriesView({ category }: { category: CompendiumCategory }) {
  const { isDm } = useEffectiveViewer();
  const queryClient = useQueryClient();
  const { spellIndex } = useSpellIndex();
  const setSpellModalQuery = useUiStore((s) => s.setSpellModalQuery);
  const selectedCompendiumEntrySlug = useUiStore((s) => s.selectedCompendiumEntrySlug);
  const setSelectedCompendiumEntrySlug = useUiStore((s) => s.setSelectedCompendiumEntrySlug);
  const showToast = useUiStore((s) => s.showToast);

  const meta = CATEGORY_META[category];

  const [q, setQ] = useState('');
  const [groupName, setGroupName] = useState('');
  const [classSourceKind, setClassSourceKind] = useState<'' | 'official' | 'laserllama'>('');
  const [offset, setOffset] = useState(0);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'detail'>('list');

  // DM Modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formGroupName, setFormGroupName] = useState('');
  const [formSubtitle, setFormSubtitle] = useState('');
  const [formSourceGroup, setFormSourceGroup] = useState('Greyhawk Rebooted');
  const [formDesc, setFormDesc] = useState('');
  const [formAccess, setFormAccess] = useState<AccessRule>({ mode: 'hidden', accounts: [] });

  useEffect(() => {
    setQ('');
    setGroupName('');
    setClassSourceKind('');
    setOffset(0);
    if (!useUiStore.getState().selectedCompendiumEntrySlug) {
      setSelectedSlug(null);
      setMobileView('list');
    }
  }, [category]);

  useEffect(() => {
    if (!selectedCompendiumEntrySlug) return;
    setSelectedSlug(selectedCompendiumEntrySlug);
    setMobileView('detail');
    if (q || groupName || classSourceKind || offset !== 0) {
      setQ('');
      setGroupName('');
      setClassSourceKind('');
      setOffset(0);
    }
  }, [selectedCompendiumEntrySlug]);

  const listQuery = useQuery({
    queryKey: ['compendium', 'entries', category, { q, groupName, classSourceKind, offset }],
    queryFn: () =>
      apiFetch<CompendiumEntriesListResponse>(
        `/api/compendium/entries${buildQueryString({
          category,
          q: q.trim(),
          groupName: category === 'class' ? '' : groupName,
          sourceKind: category === 'class' ? classSourceKind : '',
          limit: PAGE_SIZE,
          offset
        })}`
      ),
    staleTime: 30_000
  });

  const items = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;
  const groups = listQuery.data?.groups ?? [];
  const activeItem = items.find((i) => i.slug === selectedSlug) ?? items[0] ?? null;

  useEffect(() => {
    if (selectedCompendiumEntrySlug && items.some((i) => i.slug === selectedCompendiumEntrySlug)) {
      setSelectedSlug(selectedCompendiumEntrySlug);
      setSelectedCompendiumEntrySlug(null);
      return;
    }
    if (!selectedSlug && items.length > 0) {
      setSelectedSlug(items[0].slug);
    }
  }, [items, selectedSlug, selectedCompendiumEntrySlug, setSelectedCompendiumEntrySlug]);

  const handleRoll = async (formula: string, label?: string) => {
    try {
      const entry = await rollDiceViaApi(formula, label);
      showToast(`${entry.label || entry.formula}: ${entry.total} [${entry.rolls.join(', ')}]`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка броска', 'err');
    }
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const dataPatch = { description: formDesc };
      if (editingSlug) {
        return apiFetch<{ ok: boolean; item: CompendiumEntryDto }>(
          `/api/compendium/entries/${encodeURIComponent(editingSlug)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              name: formName,
              groupName: formGroupName,
              subtitle: formSubtitle,
              sourceGroup: formSourceGroup,
              access: formAccess,
              data: dataPatch
            })
          }
        );
      }
      return apiFetch<{ ok: boolean; item: CompendiumEntryDto }>('/api/compendium/entries', {
        method: 'POST',
        body: JSON.stringify({
          category,
          name: formName,
          groupName: formGroupName,
          subtitle: formSubtitle,
          sourceGroup: formSourceGroup,
          access: formAccess,
          data: dataPatch
        })
      });
    },
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['compendium', 'entries', category] });
      setSelectedSlug(res.item.slug);
      setEditorOpen(false);
      showToast(editingSlug ? 'Запись обновлена' : 'Запись создана');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Ошибка сохранения', 'err');
    }
  });

  const quickToggleAccessMutation = useMutation({
    mutationFn: async (entry: CompendiumEntryDto) => {
      const nextMode = entry.access.mode === 'all' ? 'hidden' : 'all';
      return apiFetch<{ ok: boolean; item: CompendiumEntryDto }>(
        `/api/compendium/entries/${encodeURIComponent(entry.slug)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            access: { mode: nextMode, accounts: [] }
          })
        }
      );
    },
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['compendium', 'entries', category] });
      showToast(res.item.access.mode === 'all' ? 'Открыто для игроков' : 'Скрыто от игроков');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Ошибка обновления доступа', 'err');
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (slug: string) =>
      apiFetch(`/api/compendium/entries/${encodeURIComponent(slug)}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['compendium', 'entries', category] });
      setSelectedSlug(null);
      setMobileView('list');
      showToast('Запись удалена');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Ошибка удаления', 'err');
    }
  });

  const openCreateModal = () => {
    setEditingSlug(null);
    setFormName('');
    setFormGroupName(groupName || '');
    setFormSubtitle('');
    setFormSourceGroup('Greyhawk Rebooted');
    setFormDesc('');
    setFormAccess({ mode: 'hidden', accounts: [] });
    setEditorOpen(true);
  };

  const openEditModal = (entry: CompendiumEntryDto) => {
    setEditingSlug(entry.slug);
    setFormName(entry.name);
    setFormGroupName(entry.groupName);
    setFormSubtitle(entry.subtitle);
    setFormSourceGroup(entry.sourceGroup);
    setFormDesc(String(entry.data.description || entry.data.desc || ''));
    setFormAccess(entry.access ?? { mode: 'hidden', accounts: [] });
    setEditorOpen(true);
  };

  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const d = activeItem?.data ?? {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <span className="form-label">
            {meta.title} ({total})
          </span>
          {isDm && (
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreateModal}>
              <Plus size={15} />
              {meta.createLabel}
            </button>
          )}
        </div>

        <div className="mech-filters-grid">
          <div className="form-field">
            <label className="form-label" htmlFor={`comp-search-${category}`}>Поиск</label>
            <input
              id={`comp-search-${category}`}
              className="input"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setOffset(0);
              }}
              placeholder={
                category === 'class'
                  ? 'Поиск по классу, подклассу или способности...'
                  : 'Поиск по названию...'
              }
            />
          </div>

          {category === 'class' ? (
            <div className="form-field">
              <span className="form-label">Источник классов</span>
              <div className="class-filter-pills" role="tablist" aria-label="Фильтр классов по источнику">
                {(
                  [
                    { id: '', label: 'Все' },
                    { id: 'official', label: 'Официальные' },
                    { id: 'laserllama', label: 'Laserllama' }
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id || 'all'}
                    type="button"
                    role="tab"
                    aria-selected={classSourceKind === opt.id}
                    className={`class-filter-pill ${classSourceKind === opt.id ? 'active' : ''}`}
                    onClick={() => {
                      setClassSourceKind(opt.id);
                      setOffset(0);
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="form-field">
              <label className="form-label" htmlFor={`comp-group-${category}`}>{meta.groupLabel}</label>
              <select
                id={`comp-group-${category}`}
                className="select"
                value={groupName}
                onChange={(e) => {
                  setGroupName(e.target.value);
                  setOffset(0);
                }}
              >
                <option value="">Все разделы</option>
                {groups.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      <div className="split-workspace" data-mobile-view={mobileView}>
        <div className="split-list-column card" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {listQuery.isLoading ? (
            <p style={{ color: 'var(--text-muted)' }}>Загрузка...</p>
          ) : items.length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>{meta.emptyText}</p>
          ) : (
            items.map((item) => (
              <button
                key={item.slug}
                type="button"
                className={`list-item-card ${activeItem?.slug === item.slug ? 'active' : ''}`}
                onClick={() => {
                  setSelectedSlug(item.slug);
                  setMobileView('detail');
                }}
              >
                <div style={{ minWidth: 0, textAlign: 'left' }}>
                  <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.name}
                  </div>
                  {(item.groupName || item.subtitle) && (
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {[item.groupName, item.subtitle].filter(Boolean).join(' • ')}
                    </div>
                  )}
                </div>
                {item.access.mode !== 'all' && <span className="badge badge-dm">Скрыто</span>}
              </button>
            ))
          )}

          {totalPages > 1 && (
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
          )}
        </div>

        <div className="split-detail-column">
          {!activeItem ? (
            <div className="card" style={{ color: 'var(--text-muted)' }}>
              Выберите запись слева для просмотра.
            </div>
          ) : (
            <div className="statblock-card">
              <button
                type="button"
                className="btn btn-sm mobile-back-btn"
                onClick={() => setMobileView('list')}
              >
                <ArrowLeft size={15} />
                К списку
              </button>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap' }}>
                <div>
                  <h2 style={{ margin: 0, color: 'var(--text-gold)' }}>{activeItem.name}</h2>
                  <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                    {Array.from(new Set([activeItem.groupName, activeItem.subtitle].filter(Boolean))).join(' • ')}
                  </p>
                </div>

                {isDm && (
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => quickToggleAccessMutation.mutate(activeItem)}
                      disabled={quickToggleAccessMutation.isPending}
                    >
                      {activeItem.access.mode === 'all' ? <EyeOff size={15} /> : <Eye size={15} />}
                      {activeItem.access.mode === 'all' ? 'Скрыть' : 'Открыть всем'}
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => openEditModal(activeItem)}>
                      <Edit3 size={15} />
                      Редактировать
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => {
                        if (window.confirm(`Удалить «${activeItem.name}»?`)) {
                          deleteMutation.mutate(activeItem.slug);
                        }
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                )}
              </div>

              {category === 'class' && isStructuredClassData(d) ? (
                <ClassDetailView
                  entry={activeItem}
                  data={d}
                  searchQuery={q}
                  onRoll={handleRoll}
                  spellIndex={spellIndex}
                  onSpellClick={setSpellModalQuery}
                />
              ) : (
                <>
                  {d.statsLine ? (
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <span className="badge">{String(d.statsLine)}</span>
                    </div>
                  ) : null}

                  <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.65 }}>
                    <FormattedDiceText
                      text={String(d.description || d.desc || 'Описание отсутствует.')}
                      onRoll={handleRoll}
                      spellIndex={spellIndex}
                      onSpellClick={setSpellModalQuery}
                    />
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {editorOpen && isDm && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={editingSlug ? 'Редактировать запись' : meta.createLabel}>
          <div className="modal-dialog card" style={{ maxWidth: '640px', width: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>{editingSlug ? `Редактировать: ${formName}` : meta.createLabel}</h3>
              <button type="button" className="btn btn-sm" onClick={() => setEditorOpen(false)} aria-label="Закрыть">
                <X size={16} />
              </button>
            </div>

            <form
              style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
              onSubmit={(e) => {
                e.preventDefault();
                if (!formName.trim()) {
                  showToast('Введите название', 'err');
                  return;
                }
                saveMutation.mutate();
              }}
            >
              <div className="form-field">
                <label className="form-label" htmlFor="ce-name">Название *</label>
                <input id="ce-name" className="input" value={formName} onChange={(e) => setFormName(e.target.value)} required />
              </div>

              <div className="mech-filters-grid">
                <div className="form-field">
                  <label className="form-label" htmlFor="ce-group">{meta.groupLabel}</label>
                  <input id="ce-group" className="input" value={formGroupName} onChange={(e) => setFormGroupName(e.target.value)} />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="ce-sub">Подзаголовок</label>
                  <input id="ce-sub" className="input" value={formSubtitle} onChange={(e) => setFormSubtitle(e.target.value)} />
                </div>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="ce-src">Источник</label>
                <input id="ce-src" className="input" value={formSourceGroup} onChange={(e) => setFormSourceGroup(e.target.value)} />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="ce-desc">Описание</label>
                <textarea id="ce-desc" className="textarea" rows={10} value={formDesc} onChange={(e) => setFormDesc(e.target.value)} />
              </div>

              <AccessPicker value={formAccess} onChange={setFormAccess} label="Видимость для игроков" />

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="btn" onClick={() => setEditorOpen(false)}>Отмена</button>
                <button type="submit" className="btn btn-primary" disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? 'Сохранение...' : 'Сохранить'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
