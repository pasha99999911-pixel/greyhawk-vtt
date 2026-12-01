import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ClassCompendiumData,
  ClassContentBlock,
  ClassFeatureDto,
  ClassSubclassDto,
  ClassSubclassSourceKind,
  CompendiumEntryDto
} from '@greyhawk/shared';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Heart,
  Layers,
  Search,
  Shield,
  Sparkles,
  Swords
} from 'lucide-react';
import { FormattedDiceText } from '../../lib/formatters';
import { useUiStore } from '../../stores/uiStore';

interface ClassDetailViewProps {
  entry: CompendiumEntryDto;
  data: ClassCompendiumData;
  searchQuery?: string;
  onRoll: (formula: string, label?: string) => void;
  spellIndex: Map<string, string>;
  onSpellClick: (spellName: string) => void;
}

type SubclassFilter = 'all' | ClassSubclassSourceKind;

const SUBCLASS_KIND_LABEL: Record<ClassSubclassSourceKind, string> = {
  official: 'Официальный',
  unofficial: 'Неофициальный',
  laserllama: 'Laserllama'
};

const SUBCLASS_FILTER_LABELS: Array<{ id: SubclassFilter; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'official', label: 'Официальные' },
  { id: 'unofficial', label: 'Неофициальные' },
  { id: 'laserllama', label: 'Laserllama' }
];

function RichInlineText({
  text,
  onRoll,
  spellIndex,
  onSpellClick
}: {
  text: string;
  onRoll: (formula: string, label?: string) => void;
  spellIndex: Map<string, string>;
  onSpellClick: (spellName: string) => void;
}) {
  // Parse **bold** and *italic* segments while keeping dice/spell formatting inside each segment
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return (
    <>
      {tokens.map((tok, idx) => {
        if (!tok) return null;
        if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
          return (
            <strong key={idx}>
              <FormattedDiceText
                text={tok.slice(2, -2)}
                onRoll={onRoll}
                spellIndex={spellIndex}
                onSpellClick={onSpellClick}
              />
            </strong>
          );
        }
        if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
          return (
            <em key={idx}>
              <FormattedDiceText
                text={tok.slice(1, -1)}
                onRoll={onRoll}
                spellIndex={spellIndex}
                onSpellClick={onSpellClick}
              />
            </em>
          );
        }
        return (
          <Fragment key={idx}>
            <FormattedDiceText
              text={tok}
              onRoll={onRoll}
              spellIndex={spellIndex}
              onSpellClick={onSpellClick}
            />
          </Fragment>
        );
      })}
    </>
  );
}

function ClassBlocksRenderer({
  blocks,
  onRoll,
  spellIndex,
  onSpellClick
}: {
  blocks: ClassContentBlock[];
  onRoll: (formula: string, label?: string) => void;
  spellIndex: Map<string, string>;
  onSpellClick: (spellName: string) => void;
}) {
  if (!blocks || blocks.length === 0) return null;
  return (
    <div className="class-blocks">
      {blocks.map((block, idx) => {
        if (block.type === 'paragraph') {
          return (
            <p key={idx} className="class-block-p">
              <RichInlineText
                text={block.text}
                onRoll={onRoll}
                spellIndex={spellIndex}
                onSpellClick={onSpellClick}
              />
            </p>
          );
        }

        if (block.type === 'heading') {
          if (block.level === 3) {
            return (
              <h4 key={idx} className="class-block-h3">
                {block.text}
              </h4>
            );
          }
          if (block.level === 4) {
            return (
              <h5 key={idx} className="class-block-h4">
                {block.text}
              </h5>
            );
          }
          return (
            <h6 key={idx} className="class-block-h5">
              {block.text}
            </h6>
          );
        }

        if (block.type === 'list') {
          const ListTag = block.ordered ? 'ol' : 'ul';
          return (
            <ListTag key={idx} className="class-block-list">
              {block.items.map((item, i) => (
                <li key={i}>
                  <RichInlineText
                    text={item}
                    onRoll={onRoll}
                    spellIndex={spellIndex}
                    onSpellClick={onSpellClick}
                  />
                </li>
              ))}
            </ListTag>
          );
        }

        if (block.type === 'quote') {
          return (
            <blockquote key={idx} className="class-block-quote">
              <RichInlineText
                text={block.text}
                onRoll={onRoll}
                spellIndex={spellIndex}
                onSpellClick={onSpellClick}
              />
            </blockquote>
          );
        }

        if (block.type === 'table') {
          return (
            <div key={idx} className="class-table-wrap">
              <table className="class-subtable">
                {block.caption && <caption>{block.caption}</caption>}
                {block.headers.length > 0 && (
                  <thead>
                    <tr>
                      {block.headers.map((h, hi) => (
                        <th key={hi}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                )}
                <tbody>
                  {block.rows.map((row, ri) => (
                    <tr key={ri}>
                      {row.map((cell, ci) => (
                        <td key={ci}>
                          <RichInlineText
                            text={cell}
                            onRoll={onRoll}
                            spellIndex={spellIndex}
                            onSpellClick={onSpellClick}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === 'details') {
          return (
            <details key={idx} className="class-spoiler">
              <summary className="class-spoiler-summary">
                <ChevronRight size={15} className="class-spoiler-chevron" />
                <span>{block.summary}</span>
              </summary>
              <div className="class-spoiler-body">
                <ClassBlocksRenderer
                  blocks={block.blocks}
                  onRoll={onRoll}
                  spellIndex={spellIndex}
                  onSpellClick={onSpellClick}
                />
              </div>
            </details>
          );
        }

        return null;
      })}
    </div>
  );
}

function FeatureCard({
  feature,
  domId,
  highlighted,
  subtitleLabel,
  onRoll,
  spellIndex,
  onSpellClick
}: {
  feature: ClassFeatureDto;
  domId: string;
  highlighted: boolean;
  subtitleLabel: string;
  onRoll: (formula: string, label?: string) => void;
  spellIndex: Map<string, string>;
  onSpellClick: (spellName: string) => void;
}) {
  return (
    <article
      id={domId}
      className={`class-feature-card ${highlighted ? 'class-feature-highlight' : ''}`}
      data-feature-id={feature.id}
    >
      <div className="class-feature-head">
        <span className="class-level-pill">{feature.level} ур.</span>
        <div style={{ minWidth: 0 }}>
          <h4 className="class-feature-title">{feature.name}</h4>
          <div className="class-feature-meta">{subtitleLabel}</div>
        </div>
      </div>
      <ClassBlocksRenderer
        blocks={feature.blocks}
        onRoll={onRoll}
        spellIndex={spellIndex}
        onSpellClick={onSpellClick}
      />
    </article>
  );
}

export function ClassDetailView({
  entry,
  data,
  searchQuery,
  onRoll,
  spellIndex,
  onSpellClick
}: ClassDetailViewProps) {
  const selectedClassFeature = useUiStore((s) => s.selectedClassFeature);
  const setSelectedClassFeature = useUiStore((s) => s.setSelectedClassFeature);

  const [subclassFilter, setSubclassFilter] = useState<SubclassFilter>('all');
  const [subclassQuery, setSubclassQuery] = useState('');
  const [activeSubclassId, setActiveSubclassId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const subclasses = data.subclasses ?? [];
  const subclassCounts = useMemo(() => {
    const counts: Record<SubclassFilter, number> = {
      all: subclasses.length,
      official: 0,
      unofficial: 0,
      laserllama: 0
    };
    for (const sc of subclasses) {
      counts[sc.sourceKind] = (counts[sc.sourceKind] ?? 0) + 1;
    }
    return counts;
  }, [subclasses]);

  const filteredSubclasses = useMemo(() => {
    const qLow = subclassQuery.trim().toLowerCase();
    return subclasses.filter((sc) => {
      if (subclassFilter !== 'all' && sc.sourceKind !== subclassFilter) return false;
      if (qLow) {
        const hay = `${sc.name} ${sc.source}`.toLowerCase();
        if (!hay.includes(qLow)) return false;
      }
      return true;
    });
  }, [subclasses, subclassFilter, subclassQuery]);

  const activeSubclass: ClassSubclassDto | null = useMemo(
    () => subclasses.find((s) => s.id === activeSubclassId) ?? null,
    [subclasses, activeSubclassId]
  );

  // Reset local subclass state when switching to a different class
  useEffect(() => {
    setSubclassFilter('all');
    setSubclassQuery('');
    setActiveSubclassId(null);
    setHighlightedId(null);
  }, [entry.slug]);

  const scrollToDomId = (domId: string) => {
    const el = document.getElementById(domId);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedId(domId);
    if (highlightTimerRef.current) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedId((cur) => (cur === domId ? null : cur));
    }, 2800);
  };

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  // Handle direct navigation from GlobalSearchModal (Ctrl+K)
  useEffect(() => {
    if (!selectedClassFeature || selectedClassFeature.classSlug !== entry.slug) return;

    const { featureId, subclassId } = selectedClassFeature;
    if (subclassId) {
      setSubclassFilter('all');
      setSubclassQuery('');
      setActiveSubclassId(subclassId);
    }

    const targetDomId = featureId
      ? `${entry.slug}__${featureId}`
      : subclassId
        ? `${entry.slug}__subclass__${subclassId}`
        : null;

    if (targetDomId) {
      const timer = window.setTimeout(() => {
        scrollToDomId(targetDomId);
        setSelectedClassFeature(null);
      }, 90);
      return () => window.clearTimeout(timer);
    }
    setSelectedClassFeature(null);
  }, [selectedClassFeature, entry.slug, setSelectedClassFeature]);

  const hasSpellSlots = data.progressionTable.columns.some((c) => c.kind === 'spell_slot');
  const featuresById = useMemo(() => {
    const map = new Map<string, ClassFeatureDto>();
    for (const f of data.features) {
      map.set(f.id, f);
    }
    return map;
  }, [data.features]);

  const searchMatches = useMemo(() => {
    const qNorm = (searchQuery || '').trim().toLowerCase().replace(/ё/g, 'е');
    if (qNorm.length < 2) return [];
    const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е');
    const out: Array<{
      key: string;
      label: string;
      subLabel?: string;
      featureId?: string;
      subclassId?: string;
    }> = [];

    for (const f of data.features) {
      if (norm(f.name).includes(qNorm)) {
        out.push({
          key: `base-${f.id}`,
          label: `${f.name} (${f.level} ур.)`,
          featureId: f.id
        });
      }
    }

    for (const sc of subclasses) {
      if (norm(sc.name).includes(qNorm)) {
        out.push({
          key: `sub-${sc.id}`,
          label: sc.name,
          subLabel: 'Подкласс',
          subclassId: sc.id
        });
      }
      for (const sf of sc.features) {
        if (norm(sf.name).includes(qNorm)) {
          out.push({
            key: `sf-${sc.id}-${sf.id}`,
            label: `${sf.name} (${sf.level} ур.)`,
            subLabel: sc.name,
            subclassId: sc.id,
            featureId: sf.id
          });
        }
      }
    }
    return out.slice(0, 12);
  }, [searchQuery, data.features, subclasses]);

  return (
    <div className="class-detail-root">
      {/* Meta badges row */}
      <div className="class-meta-badges">
        {data.isLaserllama && (
          <span className="class-badge class-badge-laserllama">
            <Sparkles size={13} />
            Laserllama
          </span>
        )}
        {data.source && (
          <span className="class-badge class-badge-source">
            <BookOpen size={13} />
            {data.source}
          </span>
        )}
        {data.hitDie && (
          <span className="class-badge class-badge-hitdie">
            <Heart size={13} />
            Кость хитов: {data.hitDie}
          </span>
        )}
        {data.saves.length > 0 && (
          <span className="class-badge">
            <Shield size={13} />
            Спасброски: {data.saves.join(', ')}
          </span>
        )}
      </div>

      {searchMatches.length > 0 && (
        <div className="class-info-card" style={{ borderColor: 'var(--border-gold)' }}>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-gold)', fontWeight: 700 }}>
            Совпадения по поиску «{searchQuery?.trim()}»:
          </div>
          <div className="class-filter-pills">
            {searchMatches.map((m) => (
              <button
                key={m.key}
                type="button"
                className="class-filter-pill"
                onClick={() => {
                  if (m.subclassId) {
                    setSubclassFilter('all');
                    setSubclassQuery('');
                    setActiveSubclassId(m.subclassId);
                  }
                  const domId = m.featureId
                    ? `${entry.slug}__${m.featureId}`
                    : `${entry.slug}__subclass__${m.subclassId}`;
                  window.setTimeout(() => scrollToDomId(domId), m.subclassId ? 80 : 10);
                }}
              >
                <span>{m.label}</span>
                {m.subLabel && <span className="class-filter-count">{m.subLabel}</span>}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Collapsible lore & multiclassing */}
      {data.loreBlocks && data.loreBlocks.length > 0 && (
        <details className="class-spoiler">
          <summary className="class-spoiler-summary">
            <ChevronRight size={16} className="class-spoiler-chevron" />
            <span>Описание класса и мультиклассирование</span>
          </summary>
          <div className="class-spoiler-body">
            <ClassBlocksRenderer
              blocks={data.loreBlocks}
              onRoll={onRoll}
              spellIndex={spellIndex}
              onSpellClick={onSpellClick}
            />
          </div>
        </details>
      )}

      {/* Overview cards: Hit Points, Proficiencies, Equipment */}
      <section className="class-overview-grid" aria-label="Основные характеристики класса">
        <div className="class-info-card">
          <h3 className="class-info-card-title">
            <Heart size={15} />
            Хиты и характеристики
          </h3>
          <ul className="class-kv-list">
            {data.primaryAbility && (
              <li>
                <strong>Основная характеристика:</strong> {data.primaryAbility}
              </li>
            )}
            <li>
              <strong>Кость хитов:</strong>{' '}
              <FormattedDiceText
                text={data.hitDie}
                onRoll={onRoll}
                spellIndex={spellIndex}
                onSpellClick={onSpellClick}
              />
            </li>
            {data.hpAt1stLevel && (
              <li>
                <strong>На 1 уровне:</strong> {data.hpAt1stLevel}
              </li>
            )}
            {data.hpAtHigherLevels && (
              <li>
                <strong>На следующих уровнях:</strong>{' '}
                <FormattedDiceText
                  text={data.hpAtHigherLevels}
                  onRoll={onRoll}
                  spellIndex={spellIndex}
                  onSpellClick={onSpellClick}
                />
              </li>
            )}
          </ul>
        </div>

        <div className="class-info-card">
          <h3 className="class-info-card-title">
            <Swords size={15} />
            Владения
          </h3>
          <ul className="class-kv-list">
            {data.proficiencies.armor && (
              <li>
                <strong>Доспехи:</strong> {data.proficiencies.armor}
              </li>
            )}
            {data.proficiencies.weapons && (
              <li>
                <strong>Оружие:</strong> {data.proficiencies.weapons}
              </li>
            )}
            {data.proficiencies.tools && (
              <li>
                <strong>Инструменты:</strong> {data.proficiencies.tools}
              </li>
            )}
            {data.saves.length > 0 && (
              <li>
                <strong>Спасброски:</strong> {data.saves.join(', ')}
              </li>
            )}
            {data.proficiencies.skills && (
              <li>
                <strong>Навыки:</strong> {data.proficiencies.skills}
              </li>
            )}
          </ul>
        </div>

        {((data.startingEquipment && data.startingEquipment.length > 0) || data.quickBuild) && (
          <div className="class-info-card class-info-card-wide">
            {data.startingEquipment && data.startingEquipment.length > 0 && (
              <>
                <h3 className="class-info-card-title">
                  <Layers size={15} />
                  Стартовое снаряжение
                </h3>
                <ul className="class-kv-list">
                  {data.startingEquipment.map((eq, idx) => (
                    <li key={idx}>
                      <FormattedDiceText
                        text={eq}
                        onRoll={onRoll}
                        spellIndex={spellIndex}
                        onSpellClick={onSpellClick}
                      />
                    </li>
                  ))}
                </ul>
                {data.startingGold && (
                  <p className="class-note-line">
                    <FormattedDiceText
                      text={data.startingGold}
                      onRoll={onRoll}
                      spellIndex={spellIndex}
                      onSpellClick={onSpellClick}
                    />
                  </p>
                )}
              </>
            )}
            {data.quickBuild && (
              <div style={{ marginTop: data.startingEquipment?.length ? '10px' : 0 }}>
                <h4 className="class-block-h4">Быстрое создание</h4>
                <p className="class-block-p">{data.quickBuild}</p>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Progression table 1-20 */}
      {data.progressionTable.rows.length > 0 && (
        <section className="class-section" aria-label="Таблица прогрессии класса">
          <div className="class-section-head">
            <h3 className="class-section-title">Таблица развития (1–20 уровни)</h3>
            {hasSpellSlots && (
              <span className="class-section-hint">Ячейки заклинаний по кругам указаны в правых столбцах</span>
            )}
          </div>

          <div className="class-table-wrap">
            <table className="class-progression-table">
              <thead>
                <tr>
                  {data.progressionTable.columns.map((col) => (
                    <th
                      key={col.key}
                      className={
                        col.kind === 'level'
                          ? 'col-level'
                          : col.kind === 'features'
                            ? 'col-features'
                            : col.kind === 'spell_slot'
                              ? 'col-slot'
                              : 'col-num'
                      }
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.progressionTable.rows.map((row) => (
                  <tr key={row.level}>
                    {data.progressionTable.columns.map((col) => {
                      if (col.kind === 'level') {
                        return (
                          <td key={col.key} className="col-level">
                            {row.level}
                          </td>
                        );
                      }

                      if (col.kind === 'features') {
                        const refs = row.featureRefs ?? [];
                        if (refs.length === 0) {
                          return (
                            <td key={col.key} className="col-features">
                              {row.cells[col.key] || '—'}
                            </td>
                          );
                        }
                        return (
                          <td key={col.key} className="col-features">
                            <div className="class-table-feat-list">
                              {refs.map((ref, idx) => {
                                const isKnownBase = !ref.isSubclass && featuresById.has(ref.anchorId);
                                const hasNext = idx < refs.length - 1;
                                return (
                                  <span key={`${ref.anchorId}-${idx}`} className="class-table-feat-item">
                                    {ref.isSubclass ? (
                                      <button
                                        type="button"
                                        className="class-table-feat-link is-subclass"
                                        onClick={() => scrollToDomId(`${entry.slug}__subclasses`)}
                                      >
                                        {ref.name}
                                      </button>
                                    ) : isKnownBase ? (
                                      <button
                                        type="button"
                                        className="class-table-feat-link"
                                        onClick={() => scrollToDomId(`${entry.slug}__${ref.anchorId}`)}
                                      >
                                        {ref.name}
                                      </button>
                                    ) : (
                                      <span>{ref.name}</span>
                                    )}
                                    {hasNext && <span className="class-feat-sep">, </span>}
                                  </span>
                                );
                              })}
                            </div>
                          </td>
                        );
                      }

                      const val = row.cells[col.key] ?? '—';
                      return (
                        <td
                          key={col.key}
                          className={col.kind === 'spell_slot' ? 'col-slot' : 'col-num'}
                        >
                          <FormattedDiceText
                            text={val}
                            onRoll={onRoll}
                            spellIndex={spellIndex}
                            onSpellClick={onSpellClick}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Base Class Features */}
      {data.features.length > 0 && (
        <section className="class-section" aria-label="Умения базового класса">
          <div className="class-section-head">
            <h3 className="class-section-title">Умения базового класса</h3>
            <span className="class-section-hint">{data.features.length} умений</span>
          </div>
          <div className="class-features-list">
            {data.features.map((feat) => {
              const domId = `${entry.slug}__${feat.id}`;
              return (
                <FeatureCard
                  key={feat.id}
                  feature={feat}
                  domId={domId}
                  highlighted={highlightedId === domId}
                  subtitleLabel={`${feat.level}-й уровень • Умение класса ${entry.name}`}
                  onRoll={onRoll}
                  spellIndex={spellIndex}
                  onSpellClick={onSpellClick}
                />
              );
            })}
          </div>
        </section>
      )}

      {/* Subclasses Section */}
      {subclasses.length > 0 && (
        <section
          id={`${entry.slug}__subclasses`}
          className="class-section class-subclasses-section"
          aria-label="Подклассы"
        >
          <div className="class-section-head">
            <h3 className="class-section-title">
              {data.subclassTitle || 'Подклассы'} ({subclasses.length})
            </h3>
            {data.subclassLevels.length > 0 && (
              <span className="class-section-hint">
                Уровни подкласса: {data.subclassLevels.join(', ')}
              </span>
            )}
          </div>

          {/* Subclass source filter pills */}
          <div className="class-subclass-toolbar">
            <div className="class-filter-pills" role="tablist" aria-label="Фильтр подклассов по источнику">
              {SUBCLASS_FILTER_LABELS.map((f) => {
                const count = subclassCounts[f.id] ?? 0;
                const isActive = subclassFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`class-filter-pill ${isActive ? 'active' : ''}`}
                    disabled={f.id !== 'all' && count === 0}
                    onClick={() => setSubclassFilter(f.id)}
                  >
                    {f.label}
                    <span className="class-filter-count">{count}</span>
                  </button>
                );
              })}
            </div>

            {subclasses.length > 6 && (
              <div className="class-subclass-search">
                <Search size={14} className="class-subclass-search-icon" />
                <input
                  type="text"
                  className="input"
                  value={subclassQuery}
                  onChange={(e) => setSubclassQuery(e.target.value)}
                  placeholder="Найти подкласс..."
                  aria-label="Поиск подкласса"
                />
              </div>
            )}
          </div>

          {/* Subclass selector grid */}
          {filteredSubclasses.length === 0 ? (
            <p className="class-empty-hint">Подклассы по выбранному фильтру не найдены.</p>
          ) : (
            <div className="class-subclass-grid">
              {filteredSubclasses.map((sc) => {
                const isSelected = activeSubclass?.id === sc.id;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    className={`class-subclass-chip ${isSelected ? 'active' : ''}`}
                    aria-expanded={isSelected}
                    onClick={() => setActiveSubclassId(isSelected ? null : sc.id)}
                  >
                    <span className="class-subclass-chip-top">
                      <span className="class-subclass-chip-name">{sc.name}</span>
                      {isSelected ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    </span>
                    <span className={`class-source-tag kind-${sc.sourceKind}`}>
                      {SUBCLASS_KIND_LABEL[sc.sourceKind]}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Active Subclass Expanded Panel */}
          {activeSubclass && (
            <div
              id={`${entry.slug}__subclass__${activeSubclass.id}`}
              className={`class-subclass-panel ${
                highlightedId === `${entry.slug}__subclass__${activeSubclass.id}`
                  ? 'class-feature-highlight'
                  : ''
              }`}
            >
              <div className="class-subclass-panel-head">
                <div>
                  <h4 className="class-subclass-panel-title">{activeSubclass.name}</h4>
                  <div className="class-subclass-panel-meta">
                    <span className={`class-source-tag kind-${activeSubclass.sourceKind}`}>
                      {SUBCLASS_KIND_LABEL[activeSubclass.sourceKind]}
                    </span>
                    {activeSubclass.source && (
                      <span className="class-subclass-source-book">{activeSubclass.source}</span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setActiveSubclassId(null)}
                >
                  Свернуть
                </button>
              </div>

              {activeSubclass.descriptionBlocks.length > 0 && (
                <div className="class-subclass-intro">
                  <ClassBlocksRenderer
                    blocks={activeSubclass.descriptionBlocks}
                    onRoll={onRoll}
                    spellIndex={spellIndex}
                    onSpellClick={onSpellClick}
                  />
                </div>
              )}

              <div className="class-features-list">
                {activeSubclass.features.map((sf) => {
                  const domId = `${entry.slug}__${sf.id}`;
                  return (
                    <FeatureCard
                      key={sf.id}
                      feature={sf}
                      domId={domId}
                      highlighted={highlightedId === domId}
                      subtitleLabel={`${sf.level}-й уровень • ${activeSubclass.name}`}
                      onRoll={onRoll}
                      spellIndex={spellIndex}
                      onSpellClick={onSpellClick}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
