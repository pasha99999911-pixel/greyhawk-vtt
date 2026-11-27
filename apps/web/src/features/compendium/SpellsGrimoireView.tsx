import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DEFAULT_PERMISSIONS, type AccessRule, type SpellCardItem, type SpellDto } from '@greyhawk/shared';
import {
  ArrowLeft,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  Printer,
  Skull,
  Sparkles,
  Square,
  Trash2,
  X
} from 'lucide-react';
import { useEffectiveViewer } from '../../hooks/useAuth';
import { useSpellIndex } from '../../hooks/useSpellIndex';
import { apiFetch } from '../../lib/api';
import { buildQueryString, rollDiceViaApi, type SpellsListResponse } from '../../lib/compendiumApi';
import { FormattedDiceText } from '../../lib/formatters';
import { useUiStore } from '../../stores/uiStore';
import { AccessPicker } from '../auth/AccessPicker';
import { SpellCardsPreviewModal } from '../sheet/cards/SpellCardsPrintPages';
import { spellDtoToCardItem } from '../sheet/cards/spellCardSlicer';

const PAGE_SIZE = 60;

function extractMonsterChips(data: Record<string, unknown>): Array<{ id?: string; name: string }> {
  const raw = data.monsterChips ?? data.monsters ?? data.owners;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === 'string') return { name: item };
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        const name = String(obj.name || obj.title || '');
        const id = obj.id ? String(obj.id) : undefined;
        return name ? { id, name } : null;
      }
      return null;
    })
    .filter((v): v is { id?: string; name: string } => Boolean(v));
}

export function SpellsGrimoireView() {
  const { isDm } = useEffectiveViewer();
  const queryClient = useQueryClient();
  const { spellIndex, spellsByLowerName } = useSpellIndex();

  const selectedPrintSlugs = useUiStore((s) => s.selectedSpellPrintSlugs);
  const togglePrintSlug = useUiStore((s) => s.toggleSpellPrintSlug);
  const setSpellPrintSlugs = useUiStore((s) => s.setSpellPrintSlugs);
  const setMechanicsSubTab = useUiStore((s) => s.setMechanicsSubTab);
  const setSelectedBestiaryMonsterId = useUiStore((s) => s.setSelectedBestiaryMonsterId);
  const setSpellModalQuery = useUiStore((s) => s.setSpellModalQuery);
  const showToast = useUiStore((s) => s.showToast);

  const [cardsPreviewOpen, setCardsPreviewOpen] = useState(false);

  const [q, setQ] = useState('');
  const [level, setLevel] = useState<string>('');
  const [school, setSchool] = useState('');
  const [sourceGroup, setSourceGroup] = useState('');
  const [homebrew, setHomebrew] = useState<'all' | 'true' | 'false'>('all');
  const [offset, setOffset] = useState(0);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'detail'>('list');

  // DM Modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formNameEn, setFormNameEn] = useState('');
  const [formLevel, setFormLevel] = useState(1);
  const [formSchool, setFormSchool] = useState('Воплощение (Evocation)');
  const [formSourceGroup, setFormSourceGroup] = useState('Хомбрю');
  const [formHomebrew, setFormHomebrew] = useState(true);
  const [formCastingTime, setFormCastingTime] = useState('1 действие');
  const [formRange, setFormRange] = useState('60 футов');
  const [formComponents, setFormComponents] = useState('В, С');
  const [formDuration, setFormDuration] = useState('Мгновенная');
  const [formClasses, setFormClasses] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formAccess, setFormAccess] = useState<AccessRule>({ mode: 'all', accounts: [] });

  const listQuery = useQuery({
    queryKey: ['compendium', 'spells', { q, level, school, sourceGroup, homebrew, offset }],
    queryFn: () =>
      apiFetch<SpellsListResponse>(
        `/api/compendium/spells${buildQueryString({
          q: q.trim(),
          level: level === '' ? undefined : level,
          school: school.trim(),
          sourceGroup,
          homebrew: homebrew === 'all' ? undefined : homebrew,
          limit: PAGE_SIZE,
          offset
        })}`
      ),
    staleTime: 30_000
  });

  const items = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;
  const activeSpell = items.find((s) => s.slug === selectedSlug) ?? items[0] ?? null;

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

  const openMonsterFromChip = async (chip: { id?: string; name: string }) => {
    if (chip.id) {
      setSelectedBestiaryMonsterId(chip.id);
      setMechanicsSubTab('bestiary');
      return;
    }
    try {
      const res = await apiFetch<{ items: Array<{ id: string }> }>(
        `/api/compendium/monsters${buildQueryString({ q: chip.name, limit: 1 })}`
      );
      if (res.items[0]?.id) {
        setSelectedBestiaryMonsterId(res.items[0].id);
        setMechanicsSubTab('bestiary');
      }
    } catch {
      showToast(`Монстр «${chip.name}» не найден`, 'err');
    }
  };

  const saveSpellMutation = useMutation({
    mutationFn: async () => {
      const dataPatch = {
        casting_time: formCastingTime,
        range: formRange,
        components: formComponents,
        duration: formDuration,
        classes: formClasses,
        desc: formDesc
      };

      if (editingSlug) {
        return apiFetch<{ ok: boolean; item: SpellDto }>(`/api/compendium/spells/${encodeURIComponent(editingSlug)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: formName,
            nameEn: formNameEn,
            level: formLevel,
            school: formSchool,
            sourceGroup: formSourceGroup,
            homebrew: formHomebrew,
            access: formAccess,
            data: dataPatch
          })
        });
      }

      return apiFetch<{ ok: boolean; item: SpellDto }>('/api/compendium/spells', {
        method: 'POST',
        body: JSON.stringify({
          name: formName,
          nameEn: formNameEn,
          level: formLevel,
          school: formSchool,
          sourceGroup: formSourceGroup,
          homebrew: formHomebrew,
          access: formAccess,
          data: dataPatch
        })
      });
    },
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['compendium', 'spells'] });
      setSelectedSlug(res.item.slug);
      setEditorOpen(false);
      showToast(editingSlug ? 'Заклинание обновлено' : 'Заклинание создано');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Ошибка сохранения', 'err');
    }
  });

  const deleteSpellMutation = useMutation({
    mutationFn: (slug: string) =>
      apiFetch(`/api/compendium/spells/${encodeURIComponent(slug)}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['compendium', 'spells'] });
      setSelectedSlug(null);
      setMobileView('list');
      showToast('Заклинание удалено');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Ошибка удаления', 'err');
    }
  });

  const openCreateModal = () => {
    setEditingSlug(null);
    setFormName('');
    setFormNameEn('');
    setFormLevel(1);
    setFormSchool('Воплощение');
    setFormSourceGroup('Хомбрю');
    setFormHomebrew(true);
    setFormCastingTime('1 действие');
    setFormRange('60 футов');
    setFormComponents('В, С');
    setFormDuration('Мгновенная');
    setFormClasses('');
    setFormDesc('');
    setFormAccess({ mode: 'all', accounts: [] });
    setEditorOpen(true);
  };

  const openEditModal = (sp: SpellDto) => {
    setEditingSlug(sp.slug);
    setFormName(sp.name);
    setFormNameEn(sp.nameEn);
    setFormLevel(sp.level);
    setFormSchool(sp.school);
    setFormSourceGroup(sp.sourceGroup);
    setFormHomebrew(sp.homebrew);
    setFormCastingTime(String(sp.data.casting_time || ''));
    setFormRange(String(sp.data.range || ''));
    setFormComponents(String(sp.data.components || ''));
    setFormDuration(String(sp.data.duration || ''));
    setFormClasses(String(sp.data.classes || ''));
    setFormDesc(String(sp.data.desc || sp.data.description || ''));
    setFormAccess(sp.access ?? { mode: 'all', accounts: [] });
    setEditorOpen(true);
  };

  const selectAllOnPage = () => {
    const merged = Array.from(new Set([...selectedPrintSlugs, ...items.map((i) => i.slug)]));
    setSpellPrintSlugs(merged);
  };

  const selectedSpellCards = useMemo<SpellCardItem[]>(() => {
    if (selectedPrintSlugs.length === 0) return [];
    const bySlug = new Map<string, SpellDto>();
    for (const sp of spellsByLowerName.values()) {
      bySlug.set(sp.slug, sp);
    }
    for (const sp of items) {
      bySlug.set(sp.slug, sp);
    }
    const list: SpellCardItem[] = [];
    for (const slug of selectedPrintSlugs) {
      const hit = bySlug.get(slug);
      if (hit) list.push(spellDtoToCardItem(hit));
    }
    return list;
  }, [selectedPrintSlugs, spellsByLowerName, items]);

  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const d = activeSpell?.data ?? {};
  const monsterChips = activeSpell ? extractMonsterChips(d) : [];

  // Keep unused import check clean if DEFAULT_PERMISSIONS is not needed directly
  void DEFAULT_PERMISSIONS;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <span className="form-label">Гримуар заклинаний ({total})</span>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="badge badge-player">
              <Printer size={13} />
              Выбрано для 63×88 мм: {selectedPrintSlugs.length}
            </span>
            <button
              type="button"
              className="btn btn-gold btn-sm"
              disabled={selectedPrintSlugs.length === 0}
              onClick={() => setCardsPreviewOpen(true)}
            >
              <Printer size={14} />
              Печать карточек ({selectedPrintSlugs.length})
            </button>
            <button type="button" className="btn btn-sm" onClick={selectAllOnPage} disabled={items.length === 0}>
              Выбрать страницу
            </button>
            {selectedPrintSlugs.length > 0 && (
              <button type="button" className="btn btn-sm" onClick={() => setSpellPrintSlugs([])}>
                Очистить
              </button>
            )}
            {isDm && (
              <button type="button" className="btn btn-primary btn-sm" onClick={openCreateModal}>
                <Plus size={15} />
                Новое заклинание
              </button>
            )}
          </div>
        </div>

        <div className="mech-filters-grid">
          <div className="form-field">
            <label className="form-label" htmlFor="spell-search">Поиск</label>
            <input
              id="spell-search"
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
            <label className="form-label" htmlFor="spell-level">Круг</label>
            <select
              id="spell-level"
              className="select"
              value={level}
              onChange={(e) => {
                setLevel(e.target.value);
                setOffset(0);
              }}
            >
              <option value="">Любой круг</option>
              <option value="0">Заговор (0)</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((lvl) => (
                <option key={lvl} value={String(lvl)}>{lvl} круг</option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="spell-school">Школа</label>
            <input
              id="spell-school"
              className="input"
              value={school}
              onChange={(e) => {
                setSchool(e.target.value);
                setOffset(0);
              }}
              placeholder="Воплощение, Некромантия..."
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="spell-source">Источник</label>
            <select
              id="spell-source"
              className="select"
              value={sourceGroup}
              onChange={(e) => {
                setSourceGroup(e.target.value);
                setOffset(0);
              }}
            >
              <option value="">Все источники</option>
              <option value="Официальные источники">Официальные (PHB/XGE/TCE)</option>
              <option value="Хомбрю">Хомбрю (MHH/Telegram)</option>
              <option value="Тестовый материал">Тестовый материал (UA)</option>
              <option value="Из бестиария">Из бестиария</option>
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="spell-hb">Тип базы</label>
            <select
              id="spell-hb"
              className="select"
              value={homebrew}
              onChange={(e) => {
                setHomebrew(e.target.value as 'all' | 'true' | 'false');
                setOffset(0);
              }}
            >
              <option value="all">Все</option>
              <option value="false">Официальные</option>
              <option value="true">Хомбрю</option>
            </select>
          </div>
        </div>
      </div>

      <div className="split-workspace" data-mobile-view={mobileView}>
        <div className="split-list-column card" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {listQuery.isLoading ? (
            <p style={{ color: 'var(--text-muted)' }}>Загрузка заклинаний...</p>
          ) : items.length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>Заклинания не найдены.</p>
          ) : (
            items.map((sp) => {
              const checked = selectedPrintSlugs.includes(sp.slug);
              return (
                <div
                  key={sp.slug}
                  className={`list-item-card ${activeSpell?.slug === sp.slug ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedSlug(sp.slug);
                    setMobileView('detail');
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    <button
                      type="button"
                      className="btn-icon"
                      style={{ padding: '4px', flexShrink: 0 }}
                      aria-label="Выбрать для печати"
                      onClick={(e) => {
                        e.stopPropagation();
                        togglePrintSlug(sp.slug);
                      }}
                    >
                      {checked ? <CheckSquare size={15} /> : <Square size={15} />}
                    </button>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {sp.name}
                      </div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        {sp.school ? sp.school.replace(/\s*\([A-Za-z\s-]+\)/g, '').trim() : 'Без школы'}
                      </div>
                    </div>
                  </div>
                  <span className="badge" style={{ flexShrink: 0 }}>
                    {sp.level === 0 ? 'Заг.' : `${sp.level} кр.`}
                  </span>
                </div>
              );
            })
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
            К списку заклинаний
          </button>

          {!activeSpell ? (
            <div className="card" style={{ color: 'var(--text-muted)' }}>Выберите заклинание из списка.</div>
          ) : (
            <article className="statblock-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.4rem', color: 'var(--text-main)' }}>
                    <Sparkles size={18} style={{ verticalAlign: 'middle', marginRight: '6px' }} />
                    {activeSpell.name}
                  </h2>
                </div>

                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => togglePrintSlug(activeSpell.slug)}
                  >
                    {selectedPrintSlugs.includes(activeSpell.slug) ? <CheckSquare size={15} /> : <Square size={15} />}
                    Печать 63×88
                  </button>
                  {isDm && (
                    <>
                      <button type="button" className="btn btn-sm" onClick={() => openEditModal(activeSpell)}>
                        <Edit3 size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => deleteSpellMutation.mutate(activeSpell.slug)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                <span className="badge badge-player">
                  {activeSpell.level === 0 ? 'Заговор' : `${activeSpell.level} круг`}
                </span>
                {activeSpell.school && <span className="badge">{activeSpell.school.replace(/\s*\([A-Za-z\s-]+\)/g, '').trim()}</span>}
                {activeSpell.sourceGroup && <span className="badge">{activeSpell.sourceGroup}</span>}
                {Boolean(d.ritual) && <span className="badge badge-dm">Ритуал</span>}
                {Boolean(d.concentration) && <span className="badge badge-dm">Концентрация</span>}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', fontSize: '0.88rem' }}>
                {Boolean(d.casting_time) && <div><strong>Время:</strong> {String(d.casting_time)}</div>}
                {Boolean(d.range) && <div><strong>Дистанция:</strong> {String(d.range)}</div>}
                {Boolean(d.components) && <div><strong>Компоненты:</strong> {String(d.components)}</div>}
                {Boolean(d.duration) && <div><strong>Длительность:</strong> {String(d.duration)}</div>}
                {Boolean(d.classes) && <div style={{ gridColumn: '1 / -1' }}><strong>Классы:</strong> {String(d.classes)}</div>}
              </div>

              {monsterChips.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-muted)' }}>Кто владеет:</span>
                  {monsterChips.map((chip, idx) => (
                    <button
                      key={`${chip.name}-${idx}`}
                      type="button"
                      className="btn btn-sm"
                      onClick={() => openMonsterFromChip(chip)}
                    >
                      <Skull size={13} />
                      {chip.name}
                    </button>
                  ))}
                </div>
              )}

              <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.55, fontSize: '0.92rem', borderTop: '1px solid var(--border-color)', paddingTop: '10px' }}>
                <FormattedDiceText
                  text={String(d.desc || d.description || 'Описание отсутствует.')}
                  labelPrefix={activeSpell.name}
                  spellIndex={spellIndex}
                  onRoll={handleRoll}
                  onSpellClick={(name) => setSpellModalQuery(name)}
                />
              </div>
            </article>
          )}
        </div>
      </div>

      {/* DM Spell Editor Modal */}
      {editorOpen && (
        <div className="modal-overlay" onClick={() => setEditorOpen(false)}>
          <div className="modal-dialog" style={{ width: 'min(640px, 100%)' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">{editingSlug ? 'Редактировать заклинание' : 'Новое заклинание'}</h2>
              <button type="button" className="btn-icon" onClick={() => setEditorOpen(false)} aria-label="Закрыть">
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
              <div className="form-field">
                <label className="form-label">Название</label>
                <input className="input" value={formName} onChange={(e) => setFormName(e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">Круг (0–9)</label>
                <input
                  type="number"
                  min={0}
                  max={9}
                  className="input"
                  value={formLevel}
                  onChange={(e) => setFormLevel(Number(e.target.value) || 0)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Школа</label>
                <input className="input" value={formSchool} onChange={(e) => setFormSchool(e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">Источник</label>
                <input className="input" value={formSourceGroup} onChange={(e) => setFormSourceGroup(e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">Время накладывания</label>
                <input className="input" value={formCastingTime} onChange={(e) => setFormCastingTime(e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">Дистанция</label>
                <input className="input" value={formRange} onChange={(e) => setFormRange(e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">Компоненты</label>
                <input className="input" value={formComponents} onChange={(e) => setFormComponents(e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">Длительность</label>
                <input className="input" value={formDuration} onChange={(e) => setFormDuration(e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">Классы</label>
                <input className="input" value={formClasses} onChange={(e) => setFormClasses(e.target.value)} />
              </div>
            </div>

            <label className="checkbox-row">
              <input type="checkbox" checked={formHomebrew} onChange={(e) => setFormHomebrew(e.target.checked)} />
              Хомбрю
            </label>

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
                disabled={!formName.trim() || saveSpellMutation.isPending}
                onClick={() => saveSpellMutation.mutate()}
              >
                Сохранить
              </button>
            </div>
          </div>
        </div>
      )}

      <SpellCardsPreviewModal
        open={cardsPreviewOpen}
        spells={selectedSpellCards}
        title="Печать карточек из Гримуара (63×88 мм)"
        onClose={() => setCardsPreviewOpen(false)}
        onClearSelection={() => setSpellPrintSlugs([])}
      />
    </div>
  );
}
