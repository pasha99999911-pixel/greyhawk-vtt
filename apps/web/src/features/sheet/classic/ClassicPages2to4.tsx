import { useRef, type ChangeEvent } from 'react';
import {
  ABILITIES,
  SIZES_LIST,
  formatSigned,
  makeId,
  type CharacterRecord,
  type DerivedSheet
} from '@greyhawk/shared';
import { BookOpen, Crown, EyeOff, Settings } from 'lucide-react';
import type { SpellIndex } from '../../../lib/formatters';
import { useUiStore } from '../../../stores/uiStore';
import {
  stepSpellSlotMax,
  toggleSpellSlotPip,
  type SheetModalState
} from '../sheetHelpers';
import type { SheetSpellEntry } from '../useCharacterSheet';
import { ClassicFrameBox } from './ClassicGridBox';
import { isClassicBlockHidden, toggleClassicBlock } from './classicBlocks';

interface ClassicPages2to4Props {
  char: CharacterRecord;
  derived: DerivedSheet;
  avatarUrl: string | null;
  editable: boolean;
  isDm: boolean;
  spellIndex: SpellIndex;
  resolvedSpells: SheetSpellEntry[];
  showPage: (num: 2 | 3 | 4) => boolean;
  updateChar: (mutator: (c: CharacterRecord) => void, opts?: { immediate?: boolean }) => void;
  onOpenModal: (modal: SheetModalState) => void;
  onUploadPortrait: (file: File) => void;
  onRoll: (formula: string, label?: string) => void;
}

const COINS_CLASSIC_ORDER: Array<{ key: 'cp' | 'sp' | 'gp' | 'ep' | 'pp'; short: string }> = [
  { key: 'cp', short: 'ММ' },
  { key: 'sp', short: 'СМ' },
  { key: 'gp', short: 'ЗМ' },
  { key: 'ep', short: 'ЭМ' },
  { key: 'pp', short: 'ПМ' }
];

function DiamondMark({ checked }: { checked: boolean }) {
  return <span className={`lss-c-diamond ${checked ? 'is-checked' : ''}`} />;
}

export function ClassicPages2to4({
  char,
  derived,
  avatarUrl,
  editable,
  isDm,
  spellIndex,
  resolvedSpells,
  showPage,
  updateChar,
  onOpenModal,
  onUploadPortrait,
  onRoll
}: ClassicPages2to4Props) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const setSpellModalQuery = useUiStore((s) => s.setSpellModalQuery);

  const d = char.lss.data;
  const info = d.info;
  const sc = derived.spellcasting;
  const is2024 = derived.sheetEdition === '2024';

  const handleAvatarFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onUploadPortrait(file);
    e.target.value = '';
  };

  const spellMinRows = 28;
  const spellEmptyRows = Math.max(0, spellMinRows - resolvedSpells.length);

  // Page 2 visibility
  const showPortrait = !isClassicBlockHidden(char, 'portrait');
  const showQuests = !isClassicBlockHidden(char, 'quests');
  const showAllies = !isClassicBlockHidden(char, 'allies');
  const showFeatures = !isClassicBlockHidden(char, 'features');
  const showItems = !isClassicBlockHidden(char, 'items');
  const showP2Left = showPortrait || showQuests;
  const showP2Right = showAllies || showFeatures || showItems;

  // Page 3 visibility
  const showNotes1 = !isClassicBlockHidden(char, 'notes-1');
  const showNotes2 = !isClassicBlockHidden(char, 'notes-2');
  const showNotes3 = !isClassicBlockHidden(char, 'notes-3');
  const showNotes4 = !isClassicBlockHidden(char, 'notes-4');
  const showNotes5 = !isClassicBlockHidden(char, 'notes-5');
  const showNotes6 = !isClassicBlockHidden(char, 'notes-6');
  const showP3Left = showNotes1 || showNotes2 || showNotes3;
  const showP3Right = showNotes4 || showNotes5 || showNotes6;

  // Page 4 visibility
  const showSpellcasting = !isClassicBlockHidden(char, 'spellcasting');
  const showSpells = !isClassicBlockHidden(char, 'spells');
  const showAppearance = !isClassicBlockHidden(char, 'appearance');
  const showPersonality = !isClassicBlockHidden(char, 'personality');
  const showEquipment = !isClassicBlockHidden(char, 'equipment');
  const showP4Left = showSpellcasting || showSpells;
  const showP4Right = showAppearance || showPersonality || showEquipment;

  const renderSlotCol = (levels: number[]) => (
    <div className="lss-p4-slot-col">
      <div className="lss-p4-slot-hdr">
        <span>Ур.</span>
        <span>Ячейки</span>
      </div>
      {levels.map((lvl) => {
        const sl = sc.slots[lvl] ?? { max: 0, filled: 0 };
        return (
          <div key={lvl} className="lss-p4-slot-row">
            <span className="lss-p4-slot-lvl">{lvl}-й</span>
            <span className="lss-p4-slot-track">
              {sl.max > 0 ? (
                Array.from({ length: sl.max }, (_, idx) => {
                  const isSpent = idx < sl.filled;
                  return (
                    <button
                      key={idx}
                      type="button"
                      className={`lss-c-slot-pip ${isSpent ? 'is-spent' : ''}`}
                      disabled={!editable}
                      onClick={() =>
                        updateChar((c) => toggleSpellSlotPip(c, lvl, idx + 1, false), {
                          immediate: true
                        })
                      }
                      title="Отметить ячейку"
                    />
                  );
                })
              ) : (
                <span className="lss-c-slot-line" />
              )}
              {editable && (
                <span className="lss-p4-slot-ctrl no-print">
                  <button
                    type="button"
                    onClick={() =>
                      updateChar((c) => stepSpellSlotMax(c, lvl, -1, false), { immediate: true })
                    }
                  >
                    &minus;
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateChar((c) => stepSpellSlotMax(c, lvl, 1, false), { immediate: true })
                    }
                  >
                    +
                  </button>
                </span>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );

  return (
    <>
      {/* PAGE 2: PORTRAIT, QUESTS, ALLIES, EXTRA FEATURES, TREASURES */}
      {showPage(2) && (
        <div className="lss-classic-page" data-page="2">
          <div className={`lss-p2-layout ${showP2Left && showP2Right ? '' : 'is-single-col'}`.trim()}>
            {showP2Left && (
              <div className="lss-p2-col">
                {showPortrait && (
                  <ClassicFrameBox
                    title="ПОРТРЕТ"
                    layoutId="portrait"
                    corner="tl"
                    extraClass="lss-p2-portrait-box"
                    char={char}
                    editable={editable}
                    updateChar={updateChar}
                  >
                    <div
                      className="lss-c-portrait-wrap"
                      onClick={() => editable && fileRef.current?.click()}
                      title={editable ? 'Нажмите, чтобы загрузить портрет' : 'Портрет'}
                    >
                      {avatarUrl ? (
                        <img src={avatarUrl} alt="Портрет" />
                      ) : (
                        <svg viewBox="0 0 120 140" width="96" height="112" aria-hidden="true">
                          <path d="M40 52 L66 12 L74 52 Z" fill="#5b6678" />
                          <ellipse cx="60" cy="54" rx="38" ry="8" fill="#5b6678" />
                          <rect x="44" y="45" width="30" height="5" fill="#d1d5db" />
                          <circle cx="60" cy="70" r="16" fill="#5b6678" />
                          <path d="M24 128 C24 102 40 92 60 92 C80 92 96 102 96 128 Z" fill="#5b6678" />
                        </svg>
                      )}
                      <input
                        ref={fileRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        style={{ display: 'none' }}
                        onChange={handleAvatarFile}
                      />
                    </div>
                  </ClassicFrameBox>
                )}

                {showQuests && (
                  <ClassicFrameBox
                    title="ЦЕЛИ И ЗАДАЧИ"
                    layoutId="quests"
                    corner="bl"
                    extraClass="lss-p2-quests-box"
                    blockKey="quests"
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

            {showP2Right && (
              <div className="lss-p2-col">
                {showAllies && (
                  <ClassicFrameBox
                    title="СОЮЗНИКИ И ОРГАНИЗАЦИИ"
                    layoutId="allies"
                    corner="tr"
                    extraClass="lss-p2-right-box"
                    blockKey="allies"
                    char={char}
                    derived={derived}
                    editable={editable}
                    spellIndex={spellIndex}
                    updateChar={updateChar}
                    onOpenModal={onOpenModal}
                    onRoll={onRoll}
                  />
                )}
                {showFeatures && (
                  <ClassicFrameBox
                    title="ДОПОЛНИТЕЛЬНЫЕ СПОСОБНОСТИ И УМЕНИЯ"
                    layoutId="features"
                    extraClass="lss-p2-right-box"
                    blockKey="features"
                    char={char}
                    derived={derived}
                    editable={editable}
                    spellIndex={spellIndex}
                    updateChar={updateChar}
                    onOpenModal={onOpenModal}
                    onRoll={onRoll}
                  />
                )}
                {showItems && (
                  <ClassicFrameBox
                    title="СОКРОВИЩА"
                    layoutId="items"
                    corner="br"
                    extraClass="lss-p2-right-box"
                    blockKey="items"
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
      )}

      {/* PAGE 3: NOTES 1..6 + DM NOTES (NO PRINT) */}
      {showPage(3) && (
        <div className="lss-classic-page" data-page="3">
          <div className={`lss-p3-layout ${showP3Left && showP3Right ? '' : 'is-single-col'}`.trim()}>
            {showP3Left && (
              <div className="lss-p3-col">
                {showNotes1 && (
                  <ClassicFrameBox
                    title="ЗАМЕТКИ"
                    layoutId="notes-1"
                    corner="tl"
                    extraClass="lss-p3-note-box"
                    blockKey="notes-1"
                    char={char}
                    derived={derived}
                    editable={editable}
                    spellIndex={spellIndex}
                    updateChar={updateChar}
                    onOpenModal={onOpenModal}
                    onRoll={onRoll}
                  />
                )}
                {showNotes2 && (
                  <ClassicFrameBox
                    title="ЗАМЕТКИ"
                    layoutId="notes-2"
                    extraClass="lss-p3-note-box"
                    blockKey="notes-2"
                    char={char}
                    derived={derived}
                    editable={editable}
                    spellIndex={spellIndex}
                    updateChar={updateChar}
                    onOpenModal={onOpenModal}
                    onRoll={onRoll}
                  />
                )}
                {showNotes3 && (
                  <ClassicFrameBox
                    title="ЗАМЕТКИ"
                    layoutId="notes-3"
                    corner="bl"
                    extraClass="lss-p3-note-box"
                    blockKey="notes-3"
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

            {showP3Right && (
              <div className="lss-p3-col">
                {showNotes4 && (
                  <ClassicFrameBox
                    title="ЗАМЕТКИ"
                    layoutId="notes-4"
                    corner="tr"
                    extraClass="lss-p3-note-box"
                    blockKey="notes-4"
                    char={char}
                    derived={derived}
                    editable={editable}
                    spellIndex={spellIndex}
                    updateChar={updateChar}
                    onOpenModal={onOpenModal}
                    onRoll={onRoll}
                  />
                )}
                {showNotes5 && (
                  <ClassicFrameBox
                    title="ЗАМЕТКИ"
                    layoutId="notes-5"
                    extraClass="lss-p3-note-box"
                    blockKey="notes-5"
                    char={char}
                    derived={derived}
                    editable={editable}
                    spellIndex={spellIndex}
                    updateChar={updateChar}
                    onOpenModal={onOpenModal}
                    onRoll={onRoll}
                  />
                )}
                {showNotes6 && (
                  <ClassicFrameBox
                    title="ЗАМЕТКИ"
                    layoutId="notes-6"
                    corner="br"
                    extraClass="lss-p3-note-box"
                    blockKey="notes-6"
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

          {isDm && (
            <div className="lss-dm-notes-card no-print">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontWeight: 700,
                  fontSize: '11px',
                  marginBottom: '4px'
                }}
              >
                <Crown size={13} />
                Заметки Мастера о персонаже (не печатается)
              </div>
              <textarea
                rows={2}
                value={char.dmNotes ?? ''}
                onChange={(e) =>
                  updateChar((c) => {
                    c.dmNotes = e.target.value;
                  })
                }
              />
            </div>
          )}
        </div>
      )}

      {/* PAGE 4: SPELLCASTING, SPELLS TABLE, APPEARANCE, PERSONALITY, EQUIPMENT, COINS */}
      {showPage(4) && (
        <div className="lss-classic-page" data-page="4">
          <div className={`lss-p4-layout ${showP4Left && showP4Right ? '' : 'is-single-col'}`.trim()}>
            {showP4Left && (
              <div className="lss-p4-col-left">
                {showSpellcasting && (
                  <div className="lss-p4-top-subgrid" data-layout-id="spellcasting">
                    <div className="lss-fbox lss-p4-spell-box" data-corner="tl">
                      <div className="lss-p4-sp-base">
                        <select
                          value={sc.ability}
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
                          <option value="">&mdash;</option>
                          {ABILITIES.map((a) => (
                            <option key={a.key} value={a.key}>
                              {a.label}
                            </option>
                          ))}
                        </select>
                        <span>ХАРАКТЕРИСТИКА</span>
                      </div>
                      <div className="lss-p4-sp-stat">
                        <div className="lss-p4-sp-num">
                          {sc.ability ? formatSigned(sc.abilityMod) : ''}
                        </div>
                        <div className="lss-p4-sp-lbl">
                          ЗАКЛИНАТЕЛЬНЫЙ
                          <br />
                          МОДИФИКАТОР
                        </div>
                      </div>
                      <div className="lss-p4-sp-stat">
                        <div className="lss-p4-sp-num">
                          <span>{sc.ability ? sc.dc : ''}</span>
                          {editable && (
                            <button
                              type="button"
                              className="lss-c-mini-gear no-print"
                              onClick={() => onOpenModal({ type: 'bonuses', targetFilter: 'spellDC' })}
                            >
                              <Settings size={9} />
                            </button>
                          )}
                        </div>
                        <div className="lss-p4-sp-lbl">
                          СЛОЖНОСТЬ
                          <br />
                          СПАСБРОСКА
                        </div>
                      </div>
                      <div className="lss-p4-sp-stat">
                        <div className="lss-p4-sp-num">
                          <button
                            type="button"
                            className="lss-c-sk-btn"
                            disabled={!sc.ability}
                            onClick={() =>
                              onRoll(`1d20${formatSigned(sc.attack)}`, 'Атака заклинанием')
                            }
                          >
                            {sc.ability ? formatSigned(sc.attack) : ''}
                          </button>
                          {editable && (
                            <button
                              type="button"
                              className="lss-c-mini-gear no-print"
                              onClick={() =>
                                onOpenModal({ type: 'bonuses', targetFilter: 'spellAttack' })
                              }
                            >
                              <Settings size={9} />
                            </button>
                          )}
                        </div>
                        <div className="lss-p4-sp-lbl">
                          БОНУС АТАКИ
                          <br />
                          ЗАКЛИНАНИЕМ
                        </div>
                      </div>
                    </div>

                    <div className="lss-p4-top-right">
                      <div className="lss-p4-move-row">
                        <div className="lss-fbox lss-p4-mv-box">
                          <div className="lss-fhead">
                            <span className="lss-fhead-title">РАЗМЕР</span>
                          </div>
                          <select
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
                        <div className="lss-fbox lss-p4-mv-box">
                          <div className="lss-fhead">
                            <span className="lss-fhead-title">ГРУЗОПОДЪЁМНОСТЬ</span>
                          </div>
                          <div className="lss-p4-mv-val">{derived.carryCapacity} фнт</div>
                        </div>
                        <div className="lss-fbox lss-p4-mv-box">
                          <div className="lss-fhead">
                            <span className="lss-fhead-title">В ВЫСОТУ</span>
                          </div>
                          <div className="lss-p4-mv-val">{derived.jumpHigh} фт.</div>
                        </div>
                        <div className="lss-fbox lss-p4-mv-box">
                          <div className="lss-fhead">
                            <span className="lss-fhead-title">В ДЛИНУ</span>
                          </div>
                          <div className="lss-p4-mv-val">{derived.jumpLong} фт.</div>
                        </div>
                      </div>

                      <div className="lss-fbox lss-p4-slots-box">
                        <div className="lss-fhead">
                          <span className="lss-fhead-side is-left" />
                          <span className="lss-fhead-title">ЯЧЕЙКИ ЗАКЛИНАНИЙ</span>
                          <span className="lss-fhead-side is-right">
                            {editable && (
                              <button
                                type="button"
                                className="lss-c-head-btn lss-c-hide-btn no-print"
                                title="Скрыть блок магии, ячеек и перемещения"
                                aria-label="Скрыть блок магии и ячеек"
                                onClick={() =>
                                  updateChar(
                                    (c) => {
                                      toggleClassicBlock(c, 'spellcasting');
                                    },
                                    { immediate: true }
                                  )
                                }
                              >
                                <EyeOff size={10} />
                              </button>
                            )}
                          </span>
                        </div>
                        <div className="lss-p4-slots-3col">
                          {renderSlotCol([1, 2, 3])}
                          {renderSlotCol([4, 5, 6])}
                          {renderSlotCol([7, 8, 9])}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Spells Table */}
                {showSpells && (
                  <ClassicFrameBox
                    title="ЗАКЛИНАНИЯ И ЗАГОВОРЫ"
                    layoutId="spells"
                    corner="bl"
                    extraClass="lss-p4-spells-box"
                    char={char}
                    editable={editable}
                    updateChar={updateChar}
                    extraHeadLeft={
                      editable ? (
                        <button
                          type="button"
                          className="lss-c-head-btn no-print"
                          title="Выбрать заклинания"
                          onClick={() => onOpenModal({ type: 'spells' })}
                        >
                          <BookOpen size={10} />
                        </button>
                      ) : null
                    }
                  >
                    <div className="lss-p4-spells-scroll">
                      <table className="lss-p4-spells-table">
                        <thead>
                          <tr>
                            <th style={{ width: '7%' }}>Ур.</th>
                            <th style={{ width: '32%' }}>Название</th>
                            <th style={{ width: '14%' }}>Время</th>
                            <th style={{ width: '13%' }}>Дист.</th>
                            <th style={{ width: '14%' }}>К / Р / М</th>
                            <th style={{ width: '20%' }}>Заметки</th>
                          </tr>
                        </thead>
                        <tbody>
                          {resolvedSpells.map((entry) => {
                            const sp = entry.card;
                            const hasMat = /м|m/i.test(sp.components || '');
                            return (
                              <tr key={entry.ref}>
                                <td className="is-center">{sp.level === 0 ? 'Заг' : sp.level}</td>
                                <td>
                                  <button
                                    type="button"
                                    className="lss-sp-link"
                                    onClick={() => setSpellModalQuery(sp.name)}
                                  >
                                    {sp.name}
                                  </button>
                                </td>
                                <td>{sp.castingTime}</td>
                                <td>{sp.range}</td>
                                <td className="is-center">
                                  <span className="lss-krm-cell">
                                    <DiamondMark checked={Boolean(sp.concentration)} />
                                    <DiamondMark checked={Boolean(sp.ritual)} />
                                    <DiamondMark checked={hasMat} />
                                  </span>
                                </td>
                                <td>{sp.notes || ''}</td>
                              </tr>
                            );
                          })}
                          {Array.from({ length: spellEmptyRows }, (_, idx) => (
                            <tr key={`sp-empty-${idx}`}>
                              <td>&nbsp;</td>
                              <td>&nbsp;</td>
                              <td>&nbsp;</td>
                              <td>&nbsp;</td>
                              <td>&nbsp;</td>
                              <td>&nbsp;</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </ClassicFrameBox>
                )}
              </div>
            )}

            {/* Right Column Page 4 */}
            {showP4Right && (
              <div className="lss-p4-col-right">
                {showAppearance && (
                  <ClassicFrameBox
                    title="ВНЕШНОСТЬ"
                    layoutId="appearance"
                    corner="tr"
                    extraClass="lss-p4-app-box"
                    blockKey="appearance"
                    char={char}
                    derived={derived}
                    editable={editable}
                    spellIndex={spellIndex}
                    updateChar={updateChar}
                    onOpenModal={onOpenModal}
                    onRoll={onRoll}
                  />
                )}

                {showPersonality && (
                  <ClassicFrameBox
                    title={is2024 ? 'ПРЕДЫСТОРИЯ И ЛИЧНЫЕ КАЧЕСТВА' : 'ЧЕРТЫ ХАРАКТЕРА'}
                    layoutId="personality"
                    extraClass="lss-p4-pers-box"
                    blockKey="personality"
                    char={char}
                    derived={derived}
                    editable={editable}
                    spellIndex={spellIndex}
                    updateChar={updateChar}
                    onOpenModal={onOpenModal}
                    onRoll={onRoll}
                    footer={
                      <div className="lss-p4-align-foot">
                        <span className="lss-p4-align-lbl">МИРОВОЗЗРЕНИЕ</span>
                        <input
                          type="text"
                          className="lss-p4-align-inp"
                          value={info.alignment?.value ?? ''}
                          disabled={!editable}
                          onChange={(e) =>
                            updateChar((c) => {
                              c.lss.data.info.alignment = {
                                name: 'alignment',
                                value: e.target.value
                              };
                            })
                          }
                        />
                      </div>
                    }
                  />
                )}

                {showEquipment && (
                  <ClassicFrameBox
                    title="СНАРЯЖЕНИЕ"
                    layoutId="equipment"
                    corner="br"
                    extraClass="lss-p4-equip-box"
                    blockKey="equipment"
                    char={char}
                    derived={derived}
                    editable={editable}
                    spellIndex={spellIndex}
                    updateChar={updateChar}
                    onOpenModal={onOpenModal}
                    onRoll={onRoll}
                    footer={
                      <>
                        <div className="lss-p4-att-foot">
                          <div className="lss-p4-att-head">
                            <span>НАСТРОЙКА НА МАГ. ПРЕДМЕТЫ</span>
                            {editable && (
                              <span className="no-print" style={{ display: 'inline-flex', gap: '2px' }}>
                                <button
                                  type="button"
                                  className="lss-c-head-btn"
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
                                  +
                                </button>
                                <button
                                  type="button"
                                  className="lss-c-head-btn"
                                  onClick={() =>
                                    updateChar((c) => {
                                      if (c.lss.data.attunementsList.length > 1) {
                                        c.lss.data.attunementsList.pop();
                                      }
                                    })
                                  }
                                >
                                  &minus;
                                </button>
                              </span>
                            )}
                          </div>
                          <div className="lss-p4-att-list">
                            {(d.attunementsList ?? []).map((att, idx) => (
                              <div key={att.id || idx} className="lss-p4-att-item">
                                <label className="lss-c-dchk-lbl">
                                  <input
                                    type="checkbox"
                                    className="sr-only-chk"
                                    checked={Boolean(att.checked)}
                                    disabled={!editable}
                                    onChange={(e) =>
                                      updateChar((c) => {
                                        c.lss.data.attunementsList[idx].checked = e.target.checked;
                                      })
                                    }
                                  />
                                  <DiamondMark checked={Boolean(att.checked)} />
                                </label>
                                <input
                                  type="text"
                                  className="lss-p4-att-inp"
                                  value={att.value}
                                  disabled={!editable}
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

                        <div className="lss-p4-coins-bar">
                          {COINS_CLASSIC_ORDER.map((coin) => (
                            <div key={coin.key} className="lss-p4-coin-cell">
                              <input
                                type="number"
                                min={0}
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
                              <span>{coin.short}</span>
                            </div>
                          ))}
                        </div>
                      </>
                    }
                  />
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
