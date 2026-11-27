import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { SpellDto } from '@greyhawk/shared';
import { BookOpen, CheckSquare, ExternalLink, Sparkles, Square, X } from 'lucide-react';
import { useSpellIndex } from '../../hooks/useSpellIndex';
import { apiFetch } from '../../lib/api';
import { buildQueryString, rollDiceViaApi, type SpellsListResponse } from '../../lib/compendiumApi';
import { FormattedDiceText } from '../../lib/formatters';
import { useUiStore } from '../../stores/uiStore';

export function SpellModal() {
  const spellModalQuery = useUiStore((s) => s.spellModalQuery);
  const setSpellModalQuery = useUiStore((s) => s.setSpellModalQuery);
  const setActiveTab = useUiStore((s) => s.setActiveTab);
  const setMechanicsSubTab = useUiStore((s) => s.setMechanicsSubTab);
  const selectedPrintSlugs = useUiStore((s) => s.selectedSpellPrintSlugs);
  const togglePrintSlug = useUiStore((s) => s.toggleSpellPrintSlug);
  const showToast = useUiStore((s) => s.showToast);

  const { spellIndex, spellsByLowerName } = useSpellIndex();

  useEffect(() => {
    if (!spellModalQuery) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSpellModalQuery(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [spellModalQuery, setSpellModalQuery]);

  const cachedSpell = spellModalQuery
    ? spellsByLowerName.get(spellModalQuery.toLowerCase()) ?? null
    : null;

  const lookupQuery = useQuery({
    queryKey: ['compendium', 'spells', 'modal-lookup', spellModalQuery],
    queryFn: async () => {
      if (!spellModalQuery) return null;
      const res = await apiFetch<SpellsListResponse>(
        `/api/compendium/spells${buildQueryString({ q: spellModalQuery, limit: 10 })}`
      );
      const exact = res.items.find(
        (s) =>
          s.slug === spellModalQuery ||
          s.name.toLowerCase() === spellModalQuery.toLowerCase() ||
          s.nameEn.toLowerCase() === spellModalQuery.toLowerCase()
      );
      return exact ?? res.items[0] ?? null;
    },
    enabled: Boolean(spellModalQuery && !cachedSpell)
  });

  if (!spellModalQuery) return null;

  const spell: SpellDto | null = cachedSpell ?? lookupQuery.data ?? null;
  const data = spell?.data ?? {};
  const isSelectedForPrint = spell ? selectedPrintSlugs.includes(spell.slug) : false;

  const handleRoll = async (formula: string, label?: string) => {
    try {
      const entry = await rollDiceViaApi(formula, label || spell?.name);
      showToast(`${entry.label || entry.formula}: ${entry.total} [${entry.rolls.join(', ')}]`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка броска', 'err');
    }
  };

  return (
    <div className="modal-overlay" onClick={() => setSpellModalQuery(null)}>
      <div
        className="modal-dialog"
        style={{ width: 'min(640px, 100%)' }}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 className="modal-title">
            <Sparkles size={20} />
            {spell ? spell.name : spellModalQuery}
          </h2>
          <button type="button" className="btn-icon" onClick={() => setSpellModalQuery(null)} aria-label="Закрыть">
            <X size={18} />
          </button>
        </div>

        {!spell && lookupQuery.isLoading ? (
          <p style={{ color: 'var(--text-muted)' }}>Поиск заклинания...</p>
        ) : !spell ? (
          <p style={{ color: 'var(--text-muted)' }}>Заклинание «{spellModalQuery}» не найдено в базе.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              <span className="badge badge-player">
                {spell.level === 0 ? 'Заговор' : `${spell.level} круг`}
              </span>
              {spell.school && <span className="badge">{spell.school.replace(/\s*\([A-Za-z\s-]+\)/g, '').trim()}</span>}
              {spell.sourceGroup && <span className="badge">{spell.sourceGroup}</span>}
              {Boolean(data.ritual) && <span className="badge badge-dm">Ритуал</span>}
              {Boolean(data.concentration) && <span className="badge badge-dm">Концентрация</span>}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', fontSize: '0.88rem' }}>
              {Boolean(data.casting_time) && (
                <div><strong>Время:</strong> {String(data.casting_time)}</div>
              )}
              {Boolean(data.range) && (
                <div><strong>Дистанция:</strong> {String(data.range)}</div>
              )}
              {Boolean(data.components) && (
                <div><strong>Компоненты:</strong> {String(data.components)}</div>
              )}
              {Boolean(data.duration) && (
                <div><strong>Длительность:</strong> {String(data.duration)}</div>
              )}
              {Boolean(data.classes) && (
                <div style={{ gridColumn: '1 / -1' }}><strong>Классы:</strong> {String(data.classes)}</div>
              )}
            </div>

            <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.55, fontSize: '0.92rem', borderTop: '1px solid var(--border-color)', paddingTop: '10px' }}>
              <FormattedDiceText
                text={String(data.desc || data.description || 'Описание отсутствует.')}
                labelPrefix={spell.name}
                spellIndex={spellIndex}
                onRoll={handleRoll}
                onSpellClick={(name) => setSpellModalQuery(name)}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', borderTop: '1px solid var(--border-color)', paddingTop: '10px' }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => togglePrintSlug(spell.slug)}
              >
                {isSelectedForPrint ? <CheckSquare size={15} /> : <Square size={15} />}
                {isSelectedForPrint ? 'В печати 63×88 мм' : 'Выбрать для печати'}
              </button>

              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setSpellModalQuery(null);
                  setMechanicsSubTab('spells');
                  setActiveTab('mechanics');
                }}
              >
                <BookOpen size={15} />
                Открыть в Гримуаре
                <ExternalLink size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
