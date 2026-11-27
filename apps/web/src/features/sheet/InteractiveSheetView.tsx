import { useRef, useState, type ChangeEvent } from 'react';
import {
  ABILITIES,
  COINS_META,
  CONDITIONS_LIST,
  HIT_DICE_OPTIONS,
  SIZES_LIST,
  SKILLS_ALPHA_ORDER,
  TEXT_BLOCKS_META,
  formatSigned,
  makeId,
  type CharacterRecord,
  type DerivedSheet,
  type TiptapDoc
} from '@greyhawk/shared';
import {
  Backpack,
  BookOpen,
  Calculator,
  Camera,
  CheckSquare,
  Crown,
  Dices,
  Flame,
  Heart,
  Minus,
  Moon,
  Pencil,
  Plus,
  ScrollText,
  Settings,
  Shield,
  Sparkles,
  Square,
  Swords,
  UserRound
} from 'lucide-react';
import type { SpellIndex } from '../../lib/formatters';
import { useUiStore } from '../../stores/uiStore';
import {
  cycleProfRank,
  setAbilityScore,
  setTextBlockDoc,
  stepResourceInChar,
  stepSpellSlotMax,
  toggleDeathSave,
  toggleSpellSlotPip,
  type SheetModalState
} from './sheetHelpers';
import { LssRichEditor } from './tiptap';
import type { SheetSpellEntry } from './useCharacterSheet';

type InteractiveSubTab = 'main' | 'combat' | 'spells' | 'inventory' | 'bio';

interface InteractiveSheetViewProps {
  char: CharacterRecord;
  derived: DerivedSheet;
  avatarUrl: string | null;
  editable: boolean;
  isDm: boolean;
  spellIndex: SpellIndex;
  resolvedSpells: SheetSpellEntry[];
  updateChar: (mutator: (c: CharacterRecord) => void, opts?: { immediate?: boolean }) => void;
  onOpenModal: (modal: SheetModalState) => void;
  onUploadPortrait: (file: File) => void;
  onRoll: (formula: string, label?: string) => void;
}

export function InteractiveSheetView({
  char,
  derived,
  avatarUrl,
  editable,
  isDm,
  spellIndex,
  resolvedSpells,
  updateChar,
  onOpenModal,
  onUploadPortrait,
  onRoll
}: InteractiveSheetViewProps) {
  const [subTab, setSubTab] = useState<InteractiveSubTab>('main');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const setSpellModalQuery = useUiStore((s) => s.setSpellModalQuery);
  const selectedPrintSlugs = useUiStore((s) => s.selectedSpellPrintSlugs);
  const togglePrintSlug = useUiStore((s) => s.toggleSpellPrintSlug);

  const d = char.lss.data;
  const info = d.info;
  const vit = d.vitality;
  const is2024 = derived.sheetEdition === '2024';

  const hpPct = derived.hpMax > 0 ? Math.min(100, Math.round((derived.hpCurrent / derived.hpMax) * 100)) : 0;
  const hpBarClass = hpPct <= 25 ? 'is-low' : hpPct <= 55 ? 'is-mid' : '';

  const handleAvatarFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onUploadPortrait(file);
    e.target.value = '';
  };

  const handleStepRes = (rid: string, delta: number) => {
    if (!editable) return;
    updateChar(
      (c) => {
        stepResourceInChar(c, derived, rid, delta);
      },
      { immediate: true }
    );
  };

  const handleTextChange = (blockKey: string) => (doc: TiptapDoc) => {
    if (!editable) return;
    updateChar((c) => {
      setTextBlockDoc(c, blockKey, doc);
    });
  };

  const renderRichBlockCard = (blockKey: string, extraAction?: React.ReactNode) => {
    const meta = TEXT_BLOCKS_META[blockKey] ?? { label: blockKey, hint: '' };
    const title = !is2024 && meta.label2014 ? meta.label2014 : meta.label;
    return (
      <div className="lss-card" key={blockKey}>
        <div className="lss-card-head">
          <h3>{title}</h3>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            {extraAction}
            {editable && (
              <button
                type="button"
                className="btn-icon"
                title="Расширенный редактор (виджеты, формулы, спойлеры)"
                onClick={() => onOpenModal({ type: 'richBlock', blockKey })}
              >
                <Pencil size={14} />
              </button>
            )}
          </div>
        </div>
        <div className="lss-rich-box">
          <LssRichEditor
            value={d.text?.[blockKey]}
            onChange={handleTextChange(blockKey)}
            derived={derived}
            spellIndex={spellIndex}
            rollLabelPrefix={title}
            readOnly={!editable}
            onStepResource={handleStepRes}
            onRoll={onRoll}
          />
        </div>
      </div>
    );
  };

  const activeConditionsLabels = derived.conditions
    .map((key) => CONDITIONS_LIST.find((c) => c.key === key)?.label ?? key);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* Hero & Identity Card */}
      <section className="lss-hero-card">
        <div className="lss-hero-identity">
          <div
            className="lss-avatar-box"
            onClick={() => editable && fileInputRef.current?.click()}
            title={editable ? 'Загрузить портрет (/api/uploads)' : 'Портрет персонажа'}
          >
            {avatarUrl ? <img src={avatarUrl} alt="Портрет" /> : <UserRound size={36} />}
            {editable && (
              <div className="lss-avatar-overlay">
                <Camera size={12} style={{ verticalAlign: 'middle' }} /> Фото
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              style={{ display: 'none' }}
              onChange={handleAvatarFile}
            />
          </div>

          <div className="lss-hero-fields">
            <div className="lss-name-row">
              <input
                type="text"
                className="input lss-char-name-input"
                value={d.name?.value ?? ''}
                disabled={!editable}
                placeholder="Имя персонажа"
                onChange={(e) =>
                  updateChar((c) => {
                    c.lss.data.name = { value: e.target.value };
                  })
                }
              />
              <span className="badge badge-player">Ур. {derived.level}</span>
              <span className="badge">БМ +{derived.proficiency}</span>
              <span className="badge">{is2024 ? 'D&D 2024' : 'D&D 2014'}</span>
            </div>

            <div className="lss-meta-inputs">
              <div className="lss-field-mini">
                <label>Класс</label>
                <input
                  type="text"
                  className="input"
                  value={info.charClass?.value ?? ''}
                  disabled={!editable}
                  onChange={(e) =>
                    updateChar((c) => {
                      c.lss.data.info.charClass = { name: 'charClass', value: e.target.value };
                    })
                  }
                />
              </div>
              <div className="lss-field-mini">
                <label>Подкласс</label>
                <input
                  type="text"
                  className="input"
                  value={info.charSubclass?.value ?? ''}
                  disabled={!editable}
                  onChange={(e) =>
                    updateChar((c) => {
                      c.lss.data.info.charSubclass = { name: 'charSubclass', value: e.target.value };
                    })
                  }
                />
              </div>
              <div className="lss-field-mini">
                <label>{is2024 ? 'Вид' : 'Раса'}</label>
                <input
                  type="text"
                  className="input"
                  value={info.race?.value ?? ''}
                  disabled={!editable}
                  onChange={(e) =>
                    updateChar((c) => {
                      c.lss.data.info.race = { name: 'race', value: e.target.value };
                    })
                  }
                />
              </div>
              <div className="lss-field-mini">
                <label>Предыстория</label>
                <input
                  type="text"
                  className="input"
                  value={info.background?.value ?? ''}
                  disabled={!editable}
                  onChange={(e) =>
                    updateChar((c) => {
                      c.lss.data.info.background = { name: 'background', value: e.target.value };
                    })
                  }
                />
              </div>
              <div className="lss-field-mini">
                <label>Уровень / Опыт</label>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    className="input"
                    style={{ width: '58px', textAlign: 'center' }}
                    value={derived.level}
                    disabled={!editable}
                    onChange={(e) =>
                      updateChar((c) => {
                        c.lss.data.info.level = {
                          name: 'level',
                          value: Math.max(1, Math.min(20, Number(e.target.value) || 1))
                        };
                      })
                    }
                  />
                  <input
                    type="number"
                    min={0}
                    className="input"
                    style={{ flex: 1, minWidth: 0 }}
                    value={Number(info.experience?.value) || 0}
                    disabled={!editable}
                    placeholder="Опыт"
                    onChange={(e) =>
                      updateChar((c) => {
                        c.lss.data.info.experience = {
                          name: 'experience',
                          value: Math.max(0, Number(e.target.value) || 0)
                        };
                      })
                    }
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Vitals Strip */}
        <div className="lss-vitals-strip">
          <button
            type="button"
            className="lss-vital-tile is-clickable"
            onClick={() => onOpenModal({ type: 'ac' })}
          >
            <span className="lss-vital-kicker">
              <Shield size={12} style={{ verticalAlign: 'middle' }} /> Класс Защиты
            </span>
            <span className="lss-vital-big">{derived.ac}</span>
            <span className="sheet-muted" style={{ fontSize: '0.72rem' }}>
              {derived.hasShield ? 'Со щитом' : 'Настроить слои'}
            </span>
          </button>

          <button
            type="button"
            className="lss-vital-tile is-clickable"
            onClick={() => onOpenModal({ type: 'hp' })}
          >
            <span className="lss-vital-kicker">
              <Heart size={12} style={{ verticalAlign: 'middle' }} /> Хиты
            </span>
            <span className="lss-vital-big">
              {derived.hpCurrent} / {derived.hpMax}
            </span>
            <div className="lss-hp-bar-track">
              <div className={`lss-hp-bar-fill ${hpBarClass}`} style={{ width: `${hpPct}%` }} />
            </div>
            {derived.hpTemp > 0 && (
              <span className="sheet-muted" style={{ fontSize: '0.72rem' }}>
                +{derived.hpTemp} врем.
              </span>
            )}
          </button>

          <button
            type="button"
            className="lss-vital-tile is-clickable"
            onClick={() => onRoll(`1d20${formatSigned(derived.initiative)}`, 'Инициатива')}
          >
            <span className="lss-vital-kicker">
              <Dices size={12} style={{ verticalAlign: 'middle' }} /> Инициатива
            </span>
            <span className="lss-vital-big">{formatSigned(derived.initiative)}</span>
            <span className="sheet-muted" style={{ fontSize: '0.72rem' }}>
              Клик — бросок
            </span>
          </button>

          <div className="lss-vital-tile">
            <span className="lss-vital-kicker">Скорость</span>
            <input
              type="text"
              className="input"
              style={{ textAlign: 'center', fontWeight: 700, maxWidth: '86px' }}
              value={String(vit.speed?.value ?? '30')}
              disabled={!editable}
              onChange={(e) =>
                updateChar((c) => {
                  c.lss.data.vitality.speed = { value: e.target.value };
                })
              }
            />
            <span className="sheet-muted" style={{ fontSize: '0.72rem' }}>
              {derived.speed} фт.
            </span>
          </div>

          <div className="lss-vital-tile">
            <span className="lss-vital-kicker">Кости хитов</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <input
                type="number"
                min={0}
                max={derived.level}
                className="input"
                style={{ width: '50px', textAlign: 'center', fontWeight: 700 }}
                value={Number(vit['hp-dice-current']?.value ?? derived.level)}
                disabled={!editable}
                onChange={(e) =>
                  updateChar((c) => {
                    c.lss.data.vitality['hp-dice-current'] = {
                      value: Math.max(0, Math.min(derived.level, Number(e.target.value) || 0))
                    };
                  })
                }
              />
              <select
                className="input"
                style={{ width: '64px' }}
                value={String(vit['hit-die']?.value || 'd8')}
                disabled={!editable}
                onChange={(e) =>
                  updateChar((c) => {
                    c.lss.data.vitality['hit-die'] = { value: e.target.value };
                  })
                }
              >
                {HIT_DICE_OPTIONS.map((hd) => (
                  <option key={hd} value={hd}>
                    {hd}
                  </option>
                ))}
              </select>
            </div>
            <span className="sheet-muted" style={{ fontSize: '0.72rem' }}>
              из {derived.level}
            </span>
          </div>

          <button
            type="button"
            className="lss-vital-tile is-clickable"
            onClick={() => onOpenModal({ type: 'bonuses' })}
          >
            <span className="lss-vital-kicker">Состояния / Вдохн.</span>
            <span className="lss-vital-big" style={{ fontSize: '1.05rem' }}>
              {activeConditionsLabels.length > 0
                ? `${activeConditionsLabels.length} активн.`
                : derived.inspiration
                  ? 'Вдохновение'
                  : 'Норма'}
            </span>
            <span className="sheet-muted" style={{ fontSize: '0.72rem' }}>
              Истощение: {derived.exhaustion}/6
            </span>
          </button>
        </div>

        {/* Quick status bar: Inspiration, Death Saves, Rest */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
          <label className="sheet-check-row">
            <input
              type="checkbox"
              checked={derived.inspiration}
              disabled={!editable}
              onChange={(e) =>
                updateChar(
                  (c) => {
                    c.lss.data.inspiration = e.target.checked;
                  },
                  { immediate: true }
                )
              }
            />
            <span>{is2024 ? 'Героическое вдохновение' : 'Вдохновение'}</span>
          </label>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem' }}>
            <span className="sheet-muted">Смерть (успехи):</span>
            {[1, 2, 3].map((n) => (
              <button
                key={`s${n}`}
                type="button"
                className={`lss-pip-btn ${Number(vit.deathSuccesses) >= n ? '' : 'is-spent'}`}
                disabled={!editable}
                onClick={() =>
                  updateChar((c) => toggleDeathSave(c, 'success', n), { immediate: true })
                }
                title={`Успех ${n}`}
              />
            ))}
            <span className="sheet-muted" style={{ marginLeft: '6px' }}>
              провалы:
            </span>
            {[1, 2, 3].map((n) => (
              <button
                key={`f${n}`}
                type="button"
                className={`lss-pip-btn ${Number(vit.deathFails) >= n ? '' : 'is-spent'}`}
                style={
                  Number(vit.deathFails) >= n
                    ? { background: 'var(--accent-red)', borderColor: 'var(--accent-red)' }
                    : undefined
                }
                disabled={!editable}
                onClick={() =>
                  updateChar((c) => toggleDeathSave(c, 'fail', n), { immediate: true })
                }
                title={`Провал ${n}`}
              />
            ))}
          </div>

          <div style={{ marginLeft: 'auto', display: 'inline-flex', flexWrap: 'wrap', gap: '6px' }}>
            <button type="button" className="btn btn-sm" onClick={() => onOpenModal({ type: 'rest' })}>
              <Moon size={14} />
              Отдых
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onOpenModal({ type: 'bonuses' })}>
              <Calculator size={14} />
              Бонусы и эффекты
            </button>
          </div>
        </div>
      </section>

      {/* Subtabs */}
      <div className="lss-subtabs">
        <button
          type="button"
          className={`btn btn-sm ${subTab === 'main' ? 'btn-primary' : ''}`}
          onClick={() => setSubTab('main')}
        >
          <ScrollText size={14} />
          Характеристики и Навыки
        </button>
        <button
          type="button"
          className={`btn btn-sm ${subTab === 'combat' ? 'btn-primary' : ''}`}
          onClick={() => setSubTab('combat')}
        >
          <Swords size={14} />
          Бой, Ресурсы и Умения
        </button>
        <button
          type="button"
          className={`btn btn-sm ${subTab === 'spells' ? 'btn-primary' : ''}`}
          onClick={() => setSubTab('spells')}
        >
          <Flame size={14} />
          Заклинания ({resolvedSpells.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${subTab === 'inventory' ? 'btn-primary' : ''}`}
          onClick={() => setSubTab('inventory')}
        >
          <Backpack size={14} />
          Снаряжение и Монеты
        </button>
        <button
          type="button"
          className={`btn btn-sm ${subTab === 'bio' ? 'btn-primary' : ''}`}
          onClick={() => setSubTab('bio')}
        >
          <BookOpen size={14} />
          Биография и Заметки
        </button>
      </div>

      {/* TAB 1: ABILITIES & SKILLS */}
      {subTab === 'main' && (
        <>
          <div className="lss-abilities-grid">
            {ABILITIES.map((ab) => {
              const st = derived.stats[ab.key];
              const sv = derived.saves[ab.key];
              const abSkills = is2024
                ? SKILLS_ALPHA_ORDER.filter((sk) => sk.baseStat === ab.key)
                : [];
              return (
                <div key={ab.key} className="lss-ability-card">
                  <div className="lss-ab-head">
                    <span>{ab.label}</span>
                    <span>{ab.short}</span>
                  </div>
                  <div className="lss-ab-core">
                    <button
                      type="button"
                      className="lss-ab-mod-btn"
                      onClick={() =>
                        onRoll(`1d20${formatSigned(st.mod)}`, `Проверка: ${ab.label}`)
                      }
                      title={`Бросить проверку (${ab.label})`}
                    >
                      {formatSigned(st.mod)}
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      className="input lss-ab-score-input"
                      value={st.baseScore}
                      disabled={!editable}
                      onChange={(e) =>
                        updateChar((c) => setAbilityScore(c, ab.key, Number(e.target.value)))
                      }
                    />
                  </div>

                  {/* Saving Throw */}
                  <div className="lss-skill-row" style={{ borderTop: '1px solid var(--border-color)', paddingTop: '6px' }}>
                    <button
                      type="button"
                      className={`lss-prof-dot prof-${sv.profRank}`}
                      disabled={!editable}
                      onClick={() =>
                        updateChar(
                          (c) => {
                            c.lss.data.saves[ab.key].isProf = cycleProfRank(
                              c.lss.data.saves[ab.key].isProf
                            );
                          },
                          { immediate: true }
                        )
                      }
                      title="Переключить владение спасброском"
                    />
                    <button
                      type="button"
                      className="lss-skill-roll-btn"
                      onClick={() =>
                        onRoll(`1d20${formatSigned(sv.total)}`, `Спасбросок: ${ab.label}`)
                      }
                    >
                      <span>Спасбросок</span>
                      <strong>{formatSigned(sv.total)}</strong>
                    </button>
                  </div>

                  {/* 2024 Grouped Skills */}
                  {is2024 &&
                    abSkills.map((skMeta) => {
                      const sk = derived.skills[skMeta.key];
                      return (
                        <div key={sk.key} className="lss-skill-row">
                          <button
                            type="button"
                            className={`lss-prof-dot prof-${sk.profRank}`}
                            disabled={!editable}
                            onClick={() =>
                              updateChar(
                                (c) => {
                                  c.lss.data.skills[sk.key].isProf = cycleProfRank(
                                    c.lss.data.skills[sk.key].isProf
                                  );
                                },
                                { immediate: true }
                              )
                            }
                            title="Переключить владение / компетентность"
                          />
                          <button
                            type="button"
                            className="lss-skill-roll-btn"
                            onClick={() =>
                              onRoll(`1d20${formatSigned(sk.total)}`, `Навык: ${sk.label}`)
                            }
                          >
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {sk.label}
                            </span>
                            <strong>{formatSigned(sk.total)}</strong>
                          </button>
                        </div>
                      );
                    })}
                </div>
              );
            })}
          </div>

          {/* 2014 Alphabetical Skills Card */}
          {!is2024 && (
            <div className="lss-card">
              <div className="lss-card-head">
                <h3>Навыки (2014)</h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', fontSize: '0.8rem' }}>
                  <span className="badge">П. Восприятие: {derived.passives.perception}</span>
                  <span className="badge">П. Проницательность: {derived.passives.insight}</span>
                  <span className="badge">П. Анализ: {derived.passives.investigation}</span>
                </div>
              </div>
              <div className="lss-skills-grid-2014">
                {SKILLS_ALPHA_ORDER.map((skMeta) => {
                  const sk = derived.skills[skMeta.key];
                  const abShort = ABILITIES.find((a) => a.key === sk.baseStat)?.short ?? '';
                  return (
                    <div key={sk.key} className="lss-skill-row">
                      <button
                        type="button"
                        className={`lss-prof-dot prof-${sk.profRank}`}
                        disabled={!editable}
                        onClick={() =>
                          updateChar(
                            (c) => {
                              c.lss.data.skills[sk.key].isProf = cycleProfRank(
                                c.lss.data.skills[sk.key].isProf
                              );
                            },
                            { immediate: true }
                          )
                        }
                        title="Переключить владение / компетентность"
                      />
                      <button
                        type="button"
                        className="lss-skill-roll-btn"
                        onClick={() =>
                          onRoll(`1d20${formatSigned(sk.total)}`, `Навык: ${sk.label}`)
                        }
                      >
                        <span>
                          {sk.label} <small className="sheet-muted">({abShort})</small>
                        </span>
                        <strong>{formatSigned(sk.total)}</strong>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Passives + Proficiencies */}
          <div className="lss-section-grid">
            <div className="lss-card">
              <div className="lss-card-head">
                <h3>Пассивные чувства и Владения</h3>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <span className="badge">Восприятие: {derived.passives.perception}</span>
                <span className="badge">Проницательность: {derived.passives.insight}</span>
                <span className="badge">Анализ: {derived.passives.investigation}</span>
                <span className="badge">Тёмное зрение: {Number(vit.darkvision?.value) || 0} фт.</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '4px' }}>
                {[
                  { key: 'armor-light', label: 'Лёгкие доспехи' },
                  { key: 'armor-medium', label: 'Средние доспехи' },
                  { key: 'armor-heavy', label: 'Тяжёлые доспехи' },
                  { key: 'armor-label', label: 'Щиты' },
                  { key: 'weapon-simple', label: 'Простое оружие' },
                  { key: 'weapon-martial', label: 'Воинское оружие' }
                ].map((item) => (
                  <label key={item.key} className="sheet-check-row" style={{ fontSize: '0.82rem' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(d.prof?.[item.key]?.value)}
                      disabled={!editable}
                      onChange={(e) =>
                        updateChar(
                          (c) => {
                            if (!c.lss.data.prof) c.lss.data.prof = {};
                            c.lss.data.prof[item.key] = { value: e.target.checked };
                          },
                          { immediate: true }
                        )
                      }
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {renderRichBlockCard('prof')}
          </div>
        </>
      )}

      {/* TAB 2: COMBAT, WEAPONS, RESOURCES, TRAITS & FEATS */}
      {subTab === 'combat' && (
        <>
          <div className="lss-card">
            <div className="lss-card-head">
              <h3>
                <Swords size={16} /> Оружие и боевые заговоры
              </h3>
              {editable && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onOpenModal({ type: 'weapon' })}
                >
                  <Plus size={14} />
                  Добавить
                </button>
              )}
            </div>

            {derived.weapons.length === 0 ? (
              <div className="sheet-muted">Оружие ещё не добавлено.</div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="lss-weapons-table">
                  <thead>
                    <tr>
                      <th>Название</th>
                      <th>Атака</th>
                      <th>Урон</th>
                      <th>Заметки</th>
                      {editable && <th style={{ width: '42px' }} />}
                    </tr>
                  </thead>
                  <tbody>
                    {derived.weapons.map((w) => (
                      <tr key={w.id}>
                        <td>
                          <strong>{w.name}</strong>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="dice-roll-btn"
                            onClick={() =>
                              onRoll(`1d20${formatSigned(w.attackBonus)}`, `Атака: ${w.name}`)
                            }
                          >
                            {formatSigned(w.attackBonus)}
                          </button>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="dice-roll-btn"
                            onClick={() => onRoll(w.damageFormula, `Урон: ${w.name}`)}
                          >
                            {w.damageFormula}
                            {w.damageType ? ` (${w.damageType})` : ''}
                          </button>
                        </td>
                        <td className="sheet-muted">{w.notes}</td>
                        {editable && (
                          <td>
                            <button
                              type="button"
                              className="btn-icon"
                              onClick={() => onOpenModal({ type: 'weapon', weaponId: w.id })}
                              aria-label="Редактировать оружие"
                            >
                              <Pencil size={13} />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Resources Panel */}
          <div className="lss-card">
            <div className="lss-card-head">
              <h3>
                <Sparkles size={16} /> Ресурсы персонажа
              </h3>
              {editable && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onOpenModal({ type: 'resource' })}
                >
                  <Plus size={14} />
                  Новый ресурс
                </button>
              )}
            </div>

            {Object.keys(derived.resources).length === 0 ? (
              <div className="sheet-muted">
                Нет ресурсов. Создайте ресурс (например, «Ярость» или «Второе дыхание») — он также
                отображается бейджами внутри TipTap-блоков.
              </div>
            ) : (
              <div className="lss-resources-grid">
                {Object.values(derived.resources).map((res) => (
                  <div key={res.id} className="lss-resource-card">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{res.name || 'Ресурс'}</div>
                      <div className="sheet-muted" style={{ fontSize: '0.74rem' }}>
                        {res.isShortRest ? 'КР' : ''}
                        {res.isShortRest && res.isLongRest ? ' / ' : ''}
                        {res.isLongRest ? 'ДР' : ''}
                      </div>
                    </div>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      {editable && (
                        <button
                          type="button"
                          className="btn-icon"
                          disabled={res.current <= 0}
                          onClick={() => handleStepRes(res.id, -1)}
                        >
                          <Minus size={12} />
                        </button>
                      )}
                      <strong style={{ fontFamily: 'var(--font-mono)', minWidth: '42px', textAlign: 'center' }}>
                        {res.current}
                        {res.resolvedMax > 0 ? `/${res.resolvedMax}` : ''}
                      </strong>
                      {editable && (
                        <button
                          type="button"
                          className="btn-icon"
                          disabled={res.resolvedMax > 0 && res.current >= res.resolvedMax}
                          onClick={() => handleStepRes(res.id, 1)}
                        >
                          <Plus size={12} />
                        </button>
                      )}
                      {editable && (
                        <button
                          type="button"
                          className="btn-icon"
                          onClick={() => onOpenModal({ type: 'resource', resourceId: res.id })}
                          aria-label="Настроить ресурс"
                        >
                          <Settings size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lss-section-grid">
            {renderRichBlockCard('traits')}
            {renderRichBlockCard('attacks')}
            {renderRichBlockCard(
              'feats',
              editable ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onOpenModal({ type: 'feats' })}
                >
                  <Plus size={13} />
                  Из базы черт
                </button>
              ) : null
            )}
            {renderRichBlockCard('features')}
          </div>
        </>
      )}

      {/* TAB 3: SPELLS */}
      {subTab === 'spells' && (
        <>
          <div className="lss-card">
            <div className="lss-card-head">
              <h3>
                <Flame size={16} /> Заклинательные параметры
              </h3>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onOpenModal({ type: 'spells' })}
              >
                <BookOpen size={14} />
                Выбрать заклинания
              </button>
            </div>

            <div className="lss-vitals-strip" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
              <div className="lss-vital-tile">
                <span className="lss-vital-kicker">Характеристика</span>
                <select
                  className="input"
                  value={derived.spellcasting.ability}
                  disabled={!editable}
                  onChange={(e) =>
                    updateChar((c) => {
                      c.lss.data.spellsInfo.base = {
                        name: 'base',
                        code: e.target.value,
                        value: e.target.value
                      };
                    })
                  }
                >
                  <option value="">Нет</option>
                  {ABILITIES.map((a) => (
                    <option key={a.key} value={a.key}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lss-vital-tile">
                <span className="lss-vital-kicker">Сложность спасброска</span>
                <span className="lss-vital-big">
                  {derived.spellcasting.ability ? derived.spellcasting.dc : '—'}
                </span>
              </div>
              <button
                type="button"
                className="lss-vital-tile is-clickable"
                disabled={!derived.spellcasting.ability}
                onClick={() =>
                  onRoll(
                    `1d20${formatSigned(derived.spellcasting.attack)}`,
                    'Атака заклинанием'
                  )
                }
              >
                <span className="lss-vital-kicker">Бонус атаки</span>
                <span className="lss-vital-big">
                  {derived.spellcasting.ability
                    ? formatSigned(derived.spellcasting.attack)
                    : '—'}
                </span>
              </button>
              <div className="lss-vital-tile">
                <span className="lss-vital-kicker">Модификатор</span>
                <span className="lss-vital-big">
                  {derived.spellcasting.ability
                    ? formatSigned(derived.spellcasting.abilityMod)
                    : '—'}
                </span>
              </div>
            </div>

            <div className="lss-slots-grid">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((lvl) => {
                const slot = derived.spellcasting.slots[lvl] ?? { max: 0, filled: 0 };
                return (
                  <div key={lvl} className="lss-slot-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ fontSize: '0.82rem' }}>{lvl} круг</strong>
                      {editable && (
                        <span style={{ display: 'inline-flex', gap: '3px' }}>
                          <button
                            type="button"
                            className="btn-icon"
                            onClick={() =>
                              updateChar((c) => stepSpellSlotMax(c, lvl, -1, false), {
                                immediate: true
                              })
                            }
                          >
                            <Minus size={11} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon"
                            onClick={() =>
                              updateChar((c) => stepSpellSlotMax(c, lvl, 1, false), {
                                immediate: true
                              })
                            }
                          >
                            <Plus size={11} />
                          </button>
                        </span>
                      )}
                    </div>
                    <div className="lss-slot-pips">
                      {slot.max === 0 ? (
                        <span className="sheet-muted" style={{ fontSize: '0.75rem' }}>
                          Нет ячеек
                        </span>
                      ) : (
                        Array.from({ length: slot.max }, (_, idx) => {
                          const isSpent = idx < slot.filled;
                          return (
                            <button
                              key={idx}
                              type="button"
                              className={`lss-pip-btn ${isSpent ? 'is-spent' : ''}`}
                              disabled={!editable}
                              onClick={() =>
                                updateChar((c) => toggleSpellSlotPip(c, lvl, idx + 1, false), {
                                  immediate: true
                                })
                              }
                              title={isSpent ? 'Восстановить ячейку' : 'Потратить ячейку'}
                            />
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lss-card">
            <div className="lss-card-head">
              <h3>Список заклинаний персонажа</h3>
              <span className="sheet-muted">{resolvedSpells.length} шт.</span>
            </div>
            {resolvedSpells.length === 0 ? (
              <div className="sheet-muted">
                Заклинания ещё не выбраны. Нажмите «Выбрать заклинания» выше.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {resolvedSpells.map((entry) => {
                  const slug = entry.card.dbKey || entry.ref;
                  const inPrint = selectedPrintSlugs.includes(slug);
                  return (
                    <div key={entry.ref} className="sheet-picker-row">
                      <button
                        type="button"
                        className="sheet-picker-name"
                        onClick={() => setSpellModalQuery(entry.card.name)}
                      >
                        <strong>
                          {entry.card.level === 0 ? 'Заг.' : `${entry.card.level} ур.`} —{' '}
                          {entry.card.name}
                        </strong>
                        <small>
                          {[
                            entry.card.castingTime,
                            entry.card.range,
                            entry.card.concentration ? 'Концентрация' : '',
                            entry.card.ritual ? 'Ритуал' : ''
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </button>
                      <div className="sheet-chip-row" style={{ marginTop: 0 }}>
                        {entry.prepared && <span className="badge badge-player">Подг.</span>}
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => togglePrintSlug(slug)}
                          title="Выбрать карточку 63×88 мм для печати"
                        >
                          {inPrint ? <CheckSquare size={13} /> : <Square size={13} />}
                          63×88
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* TAB 4: INVENTORY & COINS */}
      {subTab === 'inventory' && (
        <>
          <div className="lss-card">
            <div className="lss-card-head">
              <h3>Монеты (итого ≈ {derived.totalGp.toFixed(2)} зм)</h3>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', fontSize: '0.8rem' }}>
                <span className="badge">Груз: {derived.carryCapacity} фнт</span>
                <span className="badge">Прыжок: {derived.jumpLong} / {derived.jumpHigh} фт.</span>
              </div>
            </div>
            <div className="lss-coins-row">
              {COINS_META.map((coin) => (
                <div key={coin.key} className="lss-coin-box">
                  <label>{coin.label}</label>
                  <input
                    type="number"
                    min={0}
                    className="input"
                    value={Number(d.coins?.[coin.key]?.value) || 0}
                    disabled={!editable}
                    onChange={(e) =>
                      updateChar((c) => {
                        c.lss.data.coins[coin.key] = {
                          value: Math.max(0, Math.trunc(Number(e.target.value) || 0))
                        };
                      })
                    }
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="lss-card">
            <div className="lss-card-head">
              <h3>Настройка на магические предметы</h3>
              {editable && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    updateChar((c) => {
                      c.lss.data.attunementsList.push({
                        id: makeId('att'),
                        checked: false,
                        value: ''
                      });
                    })
                  }
                >
                  <Plus size={13} />
                  Слот
                </button>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {(d.attunementsList ?? []).map((att, idx) => (
                <div key={att.id || idx} className="sheet-inline-add">
                  <input
                    type="checkbox"
                    checked={Boolean(att.checked)}
                    disabled={!editable}
                    onChange={(e) =>
                      updateChar((c) => {
                        c.lss.data.attunementsList[idx].checked = e.target.checked;
                      })
                    }
                  />
                  <input
                    type="text"
                    className="input"
                    style={{ flex: 1 }}
                    value={att.value}
                    disabled={!editable}
                    placeholder={`Магический предмет #${idx + 1}`}
                    onChange={(e) =>
                      updateChar((c) => {
                        c.lss.data.attunementsList[idx].value = e.target.value;
                      })
                    }
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="lss-section-grid">
            {renderRichBlockCard('equipment')}
            {renderRichBlockCard('items')}
          </div>
        </>
      )}

      {/* TAB 5: BIOGRAPHY & NOTES */}
      {subTab === 'bio' && (
        <>
          <div className="lss-card">
            <div className="lss-card-head">
              <h3>Основные сведения</h3>
            </div>
            <div className="lss-meta-inputs">
              <div className="lss-field-mini">
                <label>Мировоззрение</label>
                <input
                  type="text"
                  className="input"
                  value={info.alignment?.value ?? ''}
                  disabled={!editable}
                  onChange={(e) =>
                    updateChar((c) => {
                      c.lss.data.info.alignment = { name: 'alignment', value: e.target.value };
                    })
                  }
                />
              </div>
              <div className="lss-field-mini">
                <label>Размер</label>
                <select
                  className="input"
                  value={derived.sizeInfo.key}
                  disabled={!editable}
                  onChange={(e) =>
                    updateChar((c) => {
                      c.lss.data.info.size = { value: e.target.value };
                    })
                  }
                >
                  {SIZES_LIST.map((sz) => (
                    <option key={sz.key} value={sz.key}>
                      {sz.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lss-field-mini">
                <label>Возраст</label>
                <input
                  type="text"
                  className="input"
                  value={d.subInfo?.age?.value ?? ''}
                  disabled={!editable}
                  onChange={(e) =>
                    updateChar((c) => {
                      c.lss.data.subInfo.age = { name: 'age', value: e.target.value };
                    })
                  }
                />
              </div>
              <div className="lss-field-mini">
                <label>Рост</label>
                <input
                  type="text"
                  className="input"
                  value={d.subInfo?.height?.value ?? ''}
                  disabled={!editable}
                  onChange={(e) =>
                    updateChar((c) => {
                      c.lss.data.subInfo.height = { name: 'height', value: e.target.value };
                    })
                  }
                />
              </div>
              <div className="lss-field-mini">
                <label>Вес</label>
                <input
                  type="text"
                  className="input"
                  value={d.subInfo?.weight?.value ?? ''}
                  disabled={!editable}
                  onChange={(e) =>
                    updateChar((c) => {
                      c.lss.data.subInfo.weight = { name: 'weight', value: e.target.value };
                    })
                  }
                />
              </div>
            </div>
          </div>

          <div className="lss-section-grid">
            {renderRichBlockCard('appearance')}
            {renderRichBlockCard('personality')}
            {renderRichBlockCard('background')}
            {renderRichBlockCard('allies')}
            {renderRichBlockCard('quests')}
            {renderRichBlockCard('notes-1')}
            {renderRichBlockCard('notes-2')}
            {renderRichBlockCard('notes-3')}
          </div>

          {isDm && (
            <div className="lss-card" style={{ borderColor: 'var(--border-gold)' }}>
              <div className="lss-card-head">
                <h3>
                  <Crown size={16} /> Приватные заметки Мастера (скрыты от игроков)
                </h3>
              </div>
              <textarea
                className="input"
                rows={4}
                value={char.dmNotes ?? ''}
                placeholder="Секреты персонажа, сюжетные зацепки, личные заметки Мастера..."
                onChange={(e) =>
                  updateChar((c) => {
                    c.dmNotes = e.target.value;
                  })
                }
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
