import {
  ABILITIES,
  CONDITIONS_LIST,
  HIT_DICE_OPTIONS,
  SKILLS_ALPHA_ORDER,
  formatSigned,
  type AbilityMeta,
  type CharacterRecord,
  type DerivedSheet
} from '@greyhawk/shared';
import { Calculator, EyeOff, Settings, Star } from 'lucide-react';
import type { SpellIndex } from '../../../lib/formatters';
import {
  cycleProfRank,
  setAbilityScore,
  toggleDeathSave,
  type SheetModalState
} from '../sheetHelpers';
import { ClassicFrameBox, ClassicGridPaper } from './ClassicGridBox';
import {
  getClassicBlockTitle,
  isClassicBlockHidden,
  toggleClassicBlock
} from './classicBlocks';

interface ClassicPage1Props {
  char: CharacterRecord;
  derived: DerivedSheet;
  editable: boolean;
  spellIndex: SpellIndex;
  updateChar: (mutator: (c: CharacterRecord) => void, opts?: { immediate?: boolean }) => void;
  onOpenModal: (modal: SheetModalState) => void;
  onRoll: (formula: string, label?: string) => void;
}

function ProfCircle({ rank }: { rank: 0 | 1 | 2 }) {
  const title =
    rank === 2 ? 'Компетентность (x2 БМ)' : rank === 1 ? 'Владение (+БМ)' : 'Нет владения';
  return <span className={`lss-c-pcircle prof-${rank}`} title={title} />;
}

function DiamondMark({ checked, extraClass = '' }: { checked: boolean; extraClass?: string }) {
  return <span className={`lss-c-diamond ${checked ? 'is-checked' : ''} ${extraClass}`.trim()} />;
}

export function ClassicPage1({
  char,
  derived,
  editable,
  spellIndex,
  updateChar,
  onOpenModal,
  onRoll
}: ClassicPage1Props) {
  const d = char.lss.data;
  const info = d.info;
  const vit = d.vitality;
  const is2024 = derived.sheetEdition === '2024';

  const hitDie = String(vit['hit-die']?.value || 'd8');
  const diceCur = Math.max(0, Number(vit['hp-dice-current']?.value ?? derived.level) || 0);

  const activeCondText = derived.conditions
    .map((key) => CONDITIONS_LIST.find((c) => c.key === key)?.label ?? key)
    .join(', ');

  const renderAbilityBlock2024 = (ab: AbilityMeta) => {
    const st = derived.stats[ab.key];
    const sv = derived.saves[ab.key];
    const abSkills = SKILLS_ALPHA_ORDER.filter((s) => s.baseStat === ab.key);

    return (
      <ClassicFrameBox key={ab.key} title={ab.label.toUpperCase()}>
        <div className="lss-c-ab-core">
          <div className="lss-c-ab-mod-col">
            <button
              type="button"
              className="lss-c-mod-circle"
              onClick={() => onRoll(`1d20${formatSigned(st.mod)}`, `Проверка: ${ab.label}`)}
              title={`Бросить проверку (${ab.label})`}
            >
              <strong>{formatSigned(st.mod)}</strong>
            </button>
            <span className="lss-c-sublbl">МОДИФ.</span>
          </div>
          <div className="lss-c-ab-score-col">
            <div className="lss-c-score-rect">
              <input
                type="number"
                min={1}
                max={30}
                value={st.baseScore}
                disabled={!editable}
                onChange={(e) =>
                  updateChar((c) => setAbilityScore(c, ab.key, Number(e.target.value)))
                }
              />
            </div>
            <span className="lss-c-sublbl">ЗНАЧЕНИЕ</span>
          </div>
        </div>

        <div className="lss-c-skill-line lss-c-save-line">
          <button
            type="button"
            className="lss-c-prof-hit"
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
          >
            <ProfCircle rank={sv.profRank} />
          </button>
          <button
            type="button"
            className="lss-c-sk-btn"
            onClick={() => onRoll(`1d20${formatSigned(sv.total)}`, `Спасбросок: ${ab.label}`)}
          >
            <span className="lss-c-sk-val">{formatSigned(sv.total)}</span>
            <span className="lss-c-sk-lbl is-bold">Спасбросок</span>
          </button>
        </div>

        {abSkills.map((skM) => {
          const sk = derived.skills[skM.key];
          return (
            <div key={sk.key} className="lss-c-skill-line">
              <button
                type="button"
                className="lss-c-prof-hit"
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
              >
                <ProfCircle rank={sk.profRank} />
              </button>
              <button
                type="button"
                className="lss-c-sk-btn"
                onClick={() => onRoll(`1d20${formatSigned(sk.total)}`, `Навык: ${sk.label}`)}
              >
                <span className="lss-c-sk-val">{formatSigned(sk.total)}</span>
                <span className="lss-c-sk-lbl">{sk.label}</span>
              </button>
            </div>
          );
        })}
      </ClassicFrameBox>
    );
  };

  const renderAbilityCard2014 = (ab: AbilityMeta) => {
    const st = derived.stats[ab.key];
    return (
      <ClassicFrameBox key={ab.key} title={ab.label.toUpperCase()}>
        <div className="lss-c-ab-core">
          <div className="lss-c-ab-mod-col">
            <button
              type="button"
              className="lss-c-mod-circle"
              onClick={() => onRoll(`1d20${formatSigned(st.mod)}`, `Проверка: ${ab.label}`)}
            >
              <strong>{formatSigned(st.mod)}</strong>
            </button>
            <span className="lss-c-sublbl">МОДИФ.</span>
          </div>
          <div className="lss-c-ab-score-col">
            <div className="lss-c-score-rect">
              <input
                type="number"
                min={1}
                max={30}
                value={st.baseScore}
                disabled={!editable}
                onChange={(e) =>
                  updateChar((c) => setAbilityScore(c, ab.key, Number(e.target.value)))
                }
              />
            </div>
            <span className="lss-c-sublbl">ЗНАЧ.</span>
          </div>
        </div>
      </ClassicFrameBox>
    );
  };

  const showProf = !isClassicBlockHidden(char, 'prof');
  const showWeapons = !isClassicBlockHidden(char, 'weapons');
  const showTraits = !isClassicBlockHidden(char, 'traits');
  const showAttacks = !isClassicBlockHidden(char, 'attacks');
  const showFeats = !isClassicBlockHidden(char, 'feats');
  const profSubTitle = getClassicBlockTitle(
    char,
    'prof',
    'ВЛАДЕНИЕ ИНСТРУМЕНТАМИ И ЯЗЫКАМИ'
  );

  const profHardwareBox = showProf ? (
    <div
      className="lss-fbox lss-p1-prof-box"
      data-corner="bl"
      data-text-block="prof"
      data-layout-id="prof"
    >
      <div className="lss-p1-prof-checks">
        <div className="lss-p1-prof-row">
          <span className="lss-p1-prof-tag">ДОСПЕХИ</span>
          {[
            { key: 'armor-light', label: 'Лёг.' },
            { key: 'armor-medium', label: 'Сред.' },
            { key: 'armor-heavy', label: 'Тяж.' },
            { key: 'armor-label', label: 'Щиты' }
          ].map((item) => {
            const checked = Boolean(d.prof?.[item.key]?.value);
            return (
              <label key={item.key} className="lss-c-dchk-lbl">
                <input
                  type="checkbox"
                  className="sr-only-chk"
                  checked={checked}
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
                <DiamondMark checked={checked} />
                <span>{item.label}</span>
              </label>
            );
          })}
        </div>
        <div className="lss-p1-prof-row">
          <span className="lss-p1-prof-tag">ОРУЖИЕ</span>
          {[
            { key: 'weapon-simple', label: 'Прост.' },
            { key: 'weapon-martial', label: 'Воин.' },
            { key: 'weapon-other', label: 'Прочее' }
          ].map((item) => {
            const checked = Boolean(d.prof?.[item.key]?.value);
            return (
              <label key={item.key} className="lss-c-dchk-lbl">
                <input
                  type="checkbox"
                  className="sr-only-chk"
                  checked={checked}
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
                <DiamondMark checked={checked} />
                <span>{item.label}</span>
              </label>
            );
          })}
        </div>
      </div>
      <div className="lss-p1-prof-sub">
        <span>{profSubTitle}</span>
        {editable && (
          <button
            type="button"
            className="lss-c-head-btn lss-c-hide-btn no-print"
            title="Скрыть блок владений (можно вернуть в «Настройка блоков»)"
            aria-label="Скрыть блок владений"
            onClick={() =>
              updateChar(
                (c) => {
                  toggleClassicBlock(c, 'prof');
                },
                { immediate: true }
              )
            }
          >
            <EyeOff size={10} />
          </button>
        )}
      </div>
      <ClassicGridPaper
        char={char}
        derived={derived}
        blockKey="prof"
        titleForRoll={profSubTitle}
        editable={editable}
        spellIndex={spellIndex}
        updateChar={updateChar}
        onRoll={onRoll}
      />
    </div>
  ) : null;

  const exhaustionAndInsp = (
    <>
      <div className="lss-fbox lss-c-exh-box">
        <div className="lss-fhead">
          <span className="lss-fhead-side is-left" />
          <span className="lss-fhead-title">ИСТОЩЕНИЕ</span>
          <span className="lss-fhead-side is-right" />
        </div>
        <div className="lss-c-exh-row">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <input
              key={n}
              type="checkbox"
              checked={derived.exhaustion >= n}
              disabled={!editable}
              onChange={() =>
                updateChar(
                  (c) => {
                    c.lss.data.exhaustion = c.lss.data.exhaustion >= n ? n - 1 : n;
                  },
                  { immediate: true }
                )
              }
            />
          ))}
        </div>
      </div>
      <div className="lss-c-insp-shield">
        <div className="lss-c-insp-top">
          {is2024 ? (
            <>
              ГЕРОИЧЕСКОЕ
              <br />
              ВДОХНОВЕНИЕ
            </>
          ) : (
            'ВДОХНОВЕНИЕ'
          )}
        </div>
        <label className="lss-c-insp-ring">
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
        </label>
      </div>
    </>
  );

  const weaponEmptyRows = Math.max(0, 4 - derived.weapons.length);

  return (
    <div className="lss-classic-page" data-page="1">
      {/* Compressed Banner (~89px) */}
      <div className="lss-p1-banner">
        <div className="lss-p1-id-wrap">
          <div className="lss-fbox lss-p1-id-box" data-corner="tl">
            <div className="lss-p1-id-grid">
              <div className="lss-p1-field is-full">
                <input
                  type="text"
                  className="lss-p1-name-inp"
                  value={d.name?.value ?? ''}
                  disabled={!editable}
                  onChange={(e) =>
                    updateChar((c) => {
                      c.lss.data.name = { value: e.target.value };
                    })
                  }
                />
                <span className="lss-p1-fld-lbl">ИМЯ ПЕРСОНАЖА</span>
              </div>
              <div className="lss-p1-field">
                <input
                  type="text"
                  value={info.background?.value ?? ''}
                  disabled={!editable}
                  onChange={(e) =>
                    updateChar((c) => {
                      c.lss.data.info.background = { name: 'background', value: e.target.value };
                    })
                  }
                />
                <span className="lss-p1-fld-lbl">ПРЕДЫСТОРИЯ</span>
              </div>
              <div className="lss-p1-field">
                <input
                  type="text"
                  value={info.charClass?.value ?? ''}
                  disabled={!editable}
                  onChange={(e) =>
                    updateChar((c) => {
                      c.lss.data.info.charClass = { name: 'charClass', value: e.target.value };
                    })
                  }
                />
                <span className="lss-p1-fld-lbl">КЛАСС</span>
              </div>
              <div className="lss-p1-field">
                <input
                  type="text"
                  value={info.race?.value ?? ''}
                  disabled={!editable}
                  onChange={(e) =>
                    updateChar((c) => {
                      c.lss.data.info.race = { name: 'race', value: e.target.value };
                    })
                  }
                />
                <span className="lss-p1-fld-lbl">{is2024 ? 'ВИД' : 'РАСА'}</span>
              </div>
              <div className="lss-p1-field">
                <input
                  type="text"
                  value={info.charSubclass?.value ?? ''}
                  disabled={!editable}
                  onChange={(e) =>
                    updateChar((c) => {
                      c.lss.data.info.charSubclass = { name: 'charSubclass', value: e.target.value };
                    })
                  }
                />
                <span className="lss-p1-fld-lbl">ПОДКЛАСС</span>
              </div>
            </div>
          </div>

          <div className="lss-p1-lvl-circle">
            <div className="lss-p1-lvl-top">
              <input
                type="number"
                min={1}
                max={20}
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
              <span>УРОВЕНЬ</span>
            </div>
            <div className="lss-p1-lvl-bot">
              <input
                type="number"
                min={0}
                value={Number(info.experience?.value) || 0}
                disabled={!editable}
                onChange={(e) =>
                  updateChar((c) => {
                    c.lss.data.info.experience = {
                      name: 'experience',
                      value: Math.max(0, Number(e.target.value) || 0)
                    };
                  })
                }
              />
              <span>ОПЫТ</span>
            </div>
          </div>
        </div>

        {/* Pentagonal AC Shield */}
        <div className="lss-p1-ac-shield">
          <svg
            className="lss-ac-shield-svg"
            viewBox="0 0 92 112"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <polygon
              points="2,2 90,2 90,78 46,110 2,78"
              fill="#ffffff"
              stroke="#8f959c"
              strokeWidth="1.8"
            />
          </svg>
          <div className="lss-ac-top-row">
            <span>
              КЛАСС
              <br />
              ЗАЩИТЫ
            </span>
            {editable && (
              <button
                type="button"
                className="lss-c-mini-gear no-print"
                title="Настройка КД"
                onClick={() => onOpenModal({ type: 'ac' })}
              >
                <Settings size={10} />
              </button>
            )}
          </div>
          <button
            type="button"
            className="lss-ac-val-btn"
            onClick={() => onOpenModal({ type: 'ac' })}
          >
            {derived.ac}
          </button>
          <label className="lss-ac-shield-chk">
            <span>ЩИТ</span>
            <input
              type="checkbox"
              className="sr-only-chk"
              checked={Boolean(vit.shield?.value)}
              disabled={!editable}
              onChange={(e) =>
                updateChar(
                  (c) => {
                    c.lss.data.vitality.shield = {
                      ...(c.lss.data.vitality.shield ?? { mod: '2' }),
                      value: e.target.checked
                    };
                  },
                  { immediate: true }
                )
              }
            />
            <DiamondMark checked={Boolean(vit.shield?.value)} />
          </label>
        </div>

        {/* Triple Vitality Box */}
        <div className="lss-fbox lss-p1-vitality-group" data-corner="tr">
          <div
            className="lss-p1-vit-hp"
            onClick={() => onOpenModal({ type: 'hp' })}
            title="Калькулятор хитов"
          >
            <div className="lss-vit-head">
              <span>ХИТЫ</span>
              <span className="no-print">
                <Calculator size={10} />
              </span>
            </div>
            <div className="lss-vit-hp-cols">
              <div className="lss-vit-hp-cur">
                <strong>{derived.hpCurrent}</strong>
                <span>ТЕКУЩИЕ</span>
              </div>
              <div className="lss-vit-hp-side">
                <div>
                  <strong>{derived.hpTemp > 0 ? derived.hpTemp : ''}</strong>
                  <span>ВРЕМЕННЫЕ</span>
                </div>
                <div>
                  <strong>{derived.hpMax}</strong>
                  <span>МАКСИМУМ</span>
                </div>
              </div>
            </div>
          </div>

          <div className="lss-p1-vit-hd">
            <div className="lss-vit-head">
              <span>
                КОСТИ
                <br />
                ХИТОВ
              </span>
            </div>
            <div className="lss-vit-hd-val">
              <input
                type="number"
                min={0}
                max={derived.level}
                value={diceCur}
                disabled={!editable}
                onChange={(e) =>
                  updateChar((c) => {
                    c.lss.data.vitality['hp-dice-current'] = {
                      value: Math.max(0, Math.min(derived.level, Number(e.target.value) || 0))
                    };
                  })
                }
              />
              <span>/ {derived.level}</span>
            </div>
            <span className="lss-p1-fld-lbl">ТЕКУЩИЕ</span>
            <select
              className="lss-vit-die-sel"
              value={hitDie}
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
            <span className="lss-p1-fld-lbl">КОСТЬ</span>
          </div>

          <div className="lss-p1-vit-death">
            <div className="lss-vit-head">
              <span>
                СПАСБРОСКИ
                <br />
                ОТ СМЕРТИ
              </span>
            </div>
            <div className="lss-death-chain">
              <span className="lss-chain-line" aria-hidden="true" />
              {[1, 2, 3].map((n) => (
                <button
                  key={`ds${n}`}
                  type="button"
                  className="lss-diamond-btn"
                  disabled={!editable}
                  onClick={() =>
                    updateChar((c) => toggleDeathSave(c, 'success', n), { immediate: true })
                  }
                >
                  <DiamondMark checked={Number(vit.deathSuccesses) >= n} extraClass="is-success" />
                </button>
              ))}
            </div>
            <span className="lss-p1-fld-lbl">УСПЕХИ</span>
            <div className="lss-death-chain">
              <span className="lss-chain-line" aria-hidden="true" />
              {[1, 2, 3].map((n) => (
                <button
                  key={`df${n}`}
                  type="button"
                  className="lss-diamond-btn"
                  disabled={!editable}
                  onClick={() =>
                    updateChar((c) => toggleDeathSave(c, 'fail', n), { immediate: true })
                  }
                >
                  <DiamondMark checked={Number(vit.deathFails) >= n} extraClass="is-fail" />
                </button>
              ))}
            </div>
            <span className="lss-p1-fld-lbl">ПРОВАЛЫ</span>
          </div>
        </div>
      </div>

      {/* Ornamental Divider */}
      <div className="lss-ornament-divider" aria-hidden="true">
        <svg className="lss-orn-cap" viewBox="0 0 18 14">
          <path d="M1 13 A6 6 0 0 1 1 1 L6 7 L18 7" fill="none" stroke="#8f959c" strokeWidth="1.3" />
        </svg>
        <span className="lss-orn-line" />
        <span className="lss-orn-brand">Long Story Short</span>
        <span className="lss-orn-line" />
        <svg className="lss-orn-cap" viewBox="0 0 18 14">
          <path d="M17 13 A6 6 0 0 0 17 1 L12 7 L0 7" fill="none" stroke="#8f959c" strokeWidth="1.3" />
        </svg>
      </div>

      {/* Main 1.12fr : 1.88fr Body */}
      <div className="lss-p1-body">
        {is2024 ? (
          <div className={`lss-p1-left-pair ${showProf ? '' : 'is-no-prof'}`.trim()}>
            <div className="lss-p1-col">
              <div className="lss-fbox">
                <div className="lss-fhead">
                  <span className="lss-fhead-side is-left" />
                  <span className="lss-fhead-title">БОНУС ВЛАДЕНИЯ</span>
                  <span className="lss-fhead-side is-right" />
                </div>
                <div className="lss-c-prof-badge">
                  <span>+{derived.proficiency}</span>
                </div>
              </div>
              {renderAbilityBlock2024(ABILITIES[0])}
              {renderAbilityBlock2024(ABILITIES[1])}
              {renderAbilityBlock2024(ABILITIES[2])}
              {exhaustionAndInsp}
            </div>
            <div className="lss-p1-col">
              {renderAbilityBlock2024(ABILITIES[3])}
              {renderAbilityBlock2024(ABILITIES[4])}
              {renderAbilityBlock2024(ABILITIES[5])}
            </div>
            {profHardwareBox}
          </div>
        ) : (
          <div className={`lss-p1-left-pair is-2014 ${showProf ? '' : 'is-no-prof'}`.trim()}>
            <div className="lss-p1-col">
              {ABILITIES.map((ab) => renderAbilityCard2014(ab))}
              <div className="lss-fbox lss-c-passive-2014">
                <div className="lss-c-big-num">{derived.passives.perception}</div>
                <div className="lss-c-sublbl">ПАССИВНАЯ МУДРОСТЬ (ВОСПРИЯТИЕ)</div>
              </div>
            </div>
            <div className="lss-p1-col">
              <div className="lss-fbox">
                <div className="lss-fhead">
                  <span className="lss-fhead-side is-left" />
                  <span className="lss-fhead-title">БОНУС ВЛАДЕНИЯ</span>
                  <span className="lss-fhead-side is-right" />
                </div>
                <div className="lss-c-prof-badge">
                  <span>+{derived.proficiency}</span>
                </div>
              </div>
              <ClassicFrameBox title="СПАСБРОСКИ">
                {ABILITIES.map((ab) => {
                  const sv = derived.saves[ab.key];
                  return (
                    <div key={ab.key} className="lss-c-skill-line">
                      <button
                        type="button"
                        className="lss-c-prof-hit"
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
                      >
                        <ProfCircle rank={sv.profRank} />
                      </button>
                      <button
                        type="button"
                        className="lss-c-sk-btn"
                        onClick={() =>
                          onRoll(`1d20${formatSigned(sv.total)}`, `Спасбросок: ${ab.label}`)
                        }
                      >
                        <span className="lss-c-sk-val">{formatSigned(sv.total)}</span>
                        <span className="lss-c-sk-lbl">{ab.label}</span>
                      </button>
                    </div>
                  );
                })}
              </ClassicFrameBox>

              <ClassicFrameBox title="НАВЫКИ">
                {SKILLS_ALPHA_ORDER.map((skM) => {
                  const sk = derived.skills[skM.key];
                  const abShort = ABILITIES.find((a) => a.key === sk.baseStat)?.short ?? '';
                  return (
                    <div key={sk.key} className="lss-c-skill-line">
                      <button
                        type="button"
                        className="lss-c-prof-hit"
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
                      >
                        <ProfCircle rank={sk.profRank} />
                      </button>
                      <button
                        type="button"
                        className="lss-c-sk-btn"
                        onClick={() =>
                          onRoll(`1d20${formatSigned(sk.total)}`, `Навык: ${sk.label}`)
                        }
                      >
                        <span className="lss-c-sk-val">{formatSigned(sk.total)}</span>
                        <span className="lss-c-sk-lbl">
                          {sk.label} <small>({abShort})</small>
                        </span>
                      </button>
                    </div>
                  );
                })}
              </ClassicFrameBox>
              {exhaustionAndInsp}
            </div>
            {profHardwareBox}
          </div>
        )}

        {/* Right Wide Column */}
        <div className="lss-p1-right">
          <div className="lss-p1-top4">
            <ClassicFrameBox
              title="ИНИЦИАТИВА"
              extraClass="lss-p1-stat4"
              extraHeadRight={
                editable ? (
                  <button
                    type="button"
                    className="lss-c-mini-gear no-print"
                    onClick={() => onOpenModal({ type: 'bonuses', targetFilter: 'initiative' })}
                  >
                    <Settings size={9} />
                  </button>
                ) : null
              }
            >
              <button
                type="button"
                className="lss-c-big-val"
                onClick={() =>
                  onRoll(`1d20${formatSigned(derived.initiative)}`, 'Инициатива')
                }
              >
                {formatSigned(derived.initiative)}
              </button>
            </ClassicFrameBox>

            <ClassicFrameBox
              title="СКОРОСТЬ"
              extraClass="lss-p1-stat4"
              extraHeadRight={
                editable ? (
                  <button
                    type="button"
                    className="lss-c-mini-gear no-print"
                    onClick={() => onOpenModal({ type: 'bonuses', targetFilter: 'speed.walk' })}
                  >
                    <Settings size={9} />
                  </button>
                ) : null
              }
            >
              <div className="lss-c-big-val">
                {derived.speed} <small>фт.</small>
              </div>
            </ClassicFrameBox>

            <ClassicFrameBox
              title="П. ВОСПРИЯТИЕ"
              extraClass="lss-p1-stat4"
              extraHeadRight={
                editable ? (
                  <button
                    type="button"
                    className="lss-c-mini-gear no-print"
                    onClick={() =>
                      onOpenModal({ type: 'bonuses', targetFilter: 'passive.perception' })
                    }
                  >
                    <Settings size={9} />
                  </button>
                ) : null
              }
            >
              <div className="lss-c-big-val">{derived.passives.perception}</div>
            </ClassicFrameBox>

            <ClassicFrameBox title="СОСТОЯНИЯ" extraClass="lss-p1-stat4">
              <div
                className="lss-c-cond-mini"
                onClick={() => onOpenModal({ type: 'bonuses' })}
                title="Настроить эффекты и состояния"
              >
                {activeCondText || '\u00A0'}
              </div>
            </ClassicFrameBox>
          </div>

          {/* Weapons Table */}
          {showWeapons && (
            <ClassicFrameBox
              title="ОРУЖИЕ И БОЕВЫЕ ЗАГОВОРЫ"
              layoutId="weapons"
              extraClass="lss-p1-weapons-box"
              char={char}
              editable={editable}
              updateChar={updateChar}
              extraHeadLeft={
                editable ? (
                  <button
                    type="button"
                    className="lss-c-head-btn no-print"
                    title="Добавить оружие / заговор"
                    onClick={() => onOpenModal({ type: 'weapon' })}
                  >
                    +
                  </button>
                ) : null
              }
              extraHeadRight={
                editable && derived.weapons.length > 0 ? (
                  <button
                    type="button"
                    className="lss-c-head-btn no-print"
                    title="Убрать последнее оружие"
                    onClick={() =>
                      updateChar(
                        (c) => {
                          c.lss.data.weaponsList.pop();
                        },
                        { immediate: true }
                      )
                    }
                  >
                    &minus;
                  </button>
                ) : null
              }
            >
              <table className="lss-c-weapons-table">
                <thead>
                  <tr>
                    <th style={{ width: '28%' }}>Название</th>
                    <th style={{ width: '16%' }}>Бонус / Сл</th>
                    <th style={{ width: '26%' }}>Урон / Вид</th>
                    <th style={{ width: '30%' }}>Заметки</th>
                  </tr>
                </thead>
                <tbody>
                  {derived.weapons.map((w) => (
                    <tr key={w.id}>
                      <td>
                        <strong
                          className="lss-c-wname"
                          onClick={() =>
                            editable && onOpenModal({ type: 'weapon', weaponId: w.id })
                          }
                        >
                          {w.name}
                        </strong>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="lss-c-sk-btn"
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
                          className="lss-c-sk-btn"
                          onClick={() => onRoll(w.damageFormula, `Урон: ${w.name}`)}
                        >
                          {w.damageFormula}
                          {w.damageType ? ` ${w.damageType}` : ''}
                        </button>
                      </td>
                      <td>{w.notes}</td>
                    </tr>
                  ))}
                  {Array.from({ length: weaponEmptyRows }, (_, idx) => (
                    <tr key={`empty-${idx}`}>
                      <td>&nbsp;</td>
                      <td>&nbsp;</td>
                      <td>&nbsp;</td>
                      <td>&nbsp;</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ClassicFrameBox>
          )}

          {/* 2-Column Traits Box (flex: 1.55 with is-auto-cols) */}
          {showTraits && (
            <ClassicFrameBox
              title="УМЕНИЯ И СПОСОБНОСТИ"
              layoutId="traits"
              extraClass="lss-p1-traits-box"
              blockKey="traits"
              twoCol
              char={char}
              derived={derived}
              editable={editable}
              spellIndex={spellIndex}
              updateChar={updateChar}
              onOpenModal={onOpenModal}
              onRoll={onRoll}
            />
          )}

          {/* Enlarged Attacks & Feats Row (flex: 1) */}
          {(showAttacks || showFeats) && (
            <div
              className={`lss-p1-bottom2 ${showAttacks && showFeats ? '' : 'is-single'}`.trim()}
            >
              {showAttacks && (
                <ClassicFrameBox
                  title="АТАКИ И ЗАКЛИНАНИЯ"
                  layoutId="attacks"
                  extraClass="lss-p1-bot-box"
                  blockKey="attacks"
                  char={char}
                  derived={derived}
                  editable={editable}
                  spellIndex={spellIndex}
                  updateChar={updateChar}
                  onOpenModal={onOpenModal}
                  onRoll={onRoll}
                />
              )}
              {showFeats && (
                <ClassicFrameBox
                  title="ЧЕРТЫ"
                  layoutId="feats"
                  corner="br"
                  extraClass="lss-p1-bot-box"
                  extraHeadRight={
                    editable ? (
                      <button
                        type="button"
                        className="lss-c-head-btn no-print"
                        title="Выбрать из базы черт"
                        onClick={() => onOpenModal({ type: 'feats' })}
                      >
                        <Star size={10} />
                      </button>
                    ) : null
                  }
                  blockKey="feats"
                  char={char}
                  derived={derived}
                  editable={editable}
                  spellIndex={spellIndex}
                  updateChar={updateChar}
                  onOpenModal={onOpenModal}
                  onRoll={onRoll}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
