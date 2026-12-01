import { formatSigned, type CharacterRecord, type DerivedSheet } from '@greyhawk/shared';
import type { SpellIndex } from '../../../lib/formatters';
import type { SheetModalState } from '../sheetHelpers';
import { ClassicFrameBox } from './ClassicGridBox';

export interface InventoryAttunementSlot {
  active?: boolean;
  name?: string;
  props?: string;
}

export interface InventoryMagicBagRow {
  name?: string;
  ownWeight?: string;
  limit?: string;
  currentWeight?: string;
}

export interface InventorySheetMeta {
  powerfulBuild?: boolean;
  equippedWeight?: string;
  beltWeight?: string;
  backpackWeight?: string;
  treasureWeight?: string;
  magicBagTotalWeight?: string;
  attunement?: InventoryAttunementSlot[];
  magicBags?: InventoryMagicBagRow[];
  mountName?: string;
  mountStr?: string;
  mountLimit?: string;
  mountGear?: string;
  mountCargoWeight?: string;
  mountNotes?: string;
  rationsCount?: string;
  rationsWeight?: string;
  waterCount?: string;
  waterWeight?: string;
}

interface ClassicInventoryPagesProps {
  char: CharacterRecord;
  derived: DerivedSheet;
  editable: boolean;
  spellIndex: SpellIndex;
  showInv1: boolean;
  showInv2: boolean;
  updateChar: (mutator: (c: CharacterRecord) => void, opts?: { immediate?: boolean }) => void;
  onOpenModal: (modal: SheetModalState) => void;
  onRoll: (formula: string, label?: string) => void;
}

const COINS_ORDER: Array<{ key: 'cp' | 'sp' | 'ep' | 'gp' | 'pp'; short: string }> = [
  { key: 'cp', short: 'ММ' },
  { key: 'sp', short: 'СМ' },
  { key: 'ep', short: 'ЭМ' },
  { key: 'gp', short: 'ЗМ' },
  { key: 'pp', short: 'ПМ' }
];

const ATTUNEMENT_SLOTS_COUNT = 6;
const MAGIC_BAGS_ROWS_COUNT = 6;

function parseWeightNum(raw: unknown): number {
  if (raw === null || raw === undefined || raw === '') return 0;
  const n = Number(String(raw).replace(',', '.').trim());
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function getInventoryMeta(char: CharacterRecord): InventorySheetMeta {
  const raw = (char.lss.data as Record<string, unknown>).inventorySheet;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as InventorySheetMeta;
  }
  return {};
}

export function ClassicInventoryPages({
  char,
  derived,
  editable,
  spellIndex,
  showInv1,
  showInv2,
  updateChar,
  onOpenModal,
  onRoll
}: ClassicInventoryPagesProps) {
  const d = char.lss.data;
  const info = d.info;
  const inv = getInventoryMeta(char);

  const patchInv = (mutator: (meta: InventorySheetMeta) => void) => {
    if (!editable) return;
    updateChar((c) => {
      const dataObj = c.lss.data as Record<string, unknown>;
      const prev =
        dataObj.inventorySheet && typeof dataObj.inventorySheet === 'object'
          ? { ...(dataObj.inventorySheet as InventorySheetMeta) }
          : {};
      mutator(prev);
      dataObj.inventorySheet = prev;
    });
  };

  const strStat = derived.stats.str;
  const strScore = strStat?.score ?? 10;
  const strMod = strStat?.mod ?? 0;
  const powerfulBuild = Boolean(inv.powerfulBuild);
  const maxCarryLb = Math.max(0, strScore * (powerfulBuild ? 30 : 15));

  const coins = d.coins ?? { cp: { value: 0 }, sp: { value: 0 }, ep: { value: 0 }, gp: { value: 0 }, pp: { value: 0 } };
  const totalCoinsCount = COINS_ORDER.reduce((sum, c) => sum + Math.max(0, Number(coins[c.key]?.value) || 0), 0);
  const coinsWeightLb = Math.round((totalCoinsCount / 50) * 100) / 100;

  const equippedLb = parseWeightNum(inv.equippedWeight);
  const beltLb = parseWeightNum(inv.beltWeight);
  const backpackLb = parseWeightNum(inv.backpackWeight);
  const treasureLb = parseWeightNum(inv.treasureWeight);

  const magicBags: InventoryMagicBagRow[] = Array.from({ length: MAGIC_BAGS_ROWS_COUNT }, (_, i) =>
    inv.magicBags?.[i] ? { ...inv.magicBags[i] } : {}
  );
  const magicBagsOwnLb = magicBags.reduce((sum, row) => sum + parseWeightNum(row.ownWeight), 0);

  const totalCarriedLb =
    Math.round((equippedLb + beltLb + backpackLb + treasureLb + coinsWeightLb + magicBagsOwnLb) * 10) / 10;
  const isOverloaded = maxCarryLb > 0 && totalCarriedLb > maxCarryLb;

  const attunementSlots: InventoryAttunementSlot[] = Array.from({ length: ATTUNEMENT_SLOTS_COUNT }, (_, i) =>
    inv.attunement?.[i] ? { ...inv.attunement[i] } : {}
  );

  const charName = d.name?.value || '';
  const classAndLvl = [info.charClass?.value, info.level?.value ? `${info.level.value} ур.` : '']
    .filter(Boolean)
    .join(' • ');
  const raceName = info.race?.value || '';

  return (
    <>
      {/* =====================================================================
          INVENTORY PAGE 1: ЭКИПИРОВКА, ПОЯС, НАСТРОЙКА И МОНЕТЫ
          ===================================================================== */}
      {showInv1 && (
        <section className="lss-classic-page lss-inv-page" data-page="inv1">
          {/* Compact Top Header in Character Sheet style */}
          <div className="lss-inv-banner">
            <div className="lss-fbox lss-inv-id-box">
              <div className="lss-inv-title-row">
                <span className="lss-inv-page-title">ЛИСТ ИНВЕНТАРЯ И СНАРЯЖЕНИЯ</span>
                <span className="lss-inv-page-tag">ИНВЕНТАРЬ • СТР. 1</span>
              </div>
              <div className="lss-inv-char-meta">
                <span>
                  <small>Имя:</small> <strong>{charName || '—'}</strong>
                </span>
                <span>
                  <small>Класс / Ур.:</small> <strong>{classAndLvl || '—'}</strong>
                </span>
                <span>
                  <small>Раса:</small> <strong>{raceName || '—'}</strong>
                </span>
              </div>
            </div>

            {/* Single Max Carry Weight Box (ONLY 1 maximum carry weight!) */}
            <div className={`lss-fbox lss-inv-carry-box ${isOverloaded ? 'is-overloaded' : ''}`}>
              <div className="lss-fhead">
                <span className="lss-fhead-side is-left" />
                <span className="lss-fhead-title">Грузоподъёмность</span>
                <span className="lss-fhead-side is-right" />
              </div>
              <div className="lss-inv-carry-body">
                <div className="lss-inv-carry-top">
                  <div className="lss-inv-stat-pill">
                    <span>СИЛ</span>
                    <strong>{strScore}</strong>
                    <small>({formatSigned(strMod)})</small>
                  </div>
                  <label className="lss-inv-check">
                    <input
                      type="checkbox"
                      checked={powerfulBuild}
                      disabled={!editable}
                      onChange={(e) => patchInv((m) => { m.powerfulBuild = e.target.checked; })}
                    />
                    <span>Мощное телосл. (×2)</span>
                  </label>
                  <div className="lss-inv-max-pill">
                    <span>Макс. вес</span>
                    <strong>{maxCarryLb} фнт</strong>
                  </div>
                </div>
                <div className="lss-inv-carry-sum">
                  <span>
                    Экип {equippedLb} + Пояс {beltLb} + Рюкзак {backpackLb} + Монеты {coinsWeightLb}
                    {treasureLb > 0 ? ` + Ценн. ${treasureLb}` : ''}
                    {magicBagsOwnLb > 0 ? ` + Сумки ${magicBagsOwnLb}` : ''} =
                  </span>
                  <strong className={isOverloaded ? 'is-danger' : ''}>
                    {totalCarriedLb} / {maxCarryLb} фнт
                  </strong>
                </div>
              </div>
            </div>
          </div>

          {/* 2-Column Body: NO Backpack Drop section! */}
          <div className="lss-inv-p1-body">
            {/* LEFT COLUMN: Equipped + Attunement + Coins & Treasure */}
            <div className="lss-inv-col">
              <ClassicFrameBox
                title="Экипировка на теле (надето / в руках)"
                corner="tl"
                extraClass="lss-inv-flex-grow-2"
                blockKey="invEquipped"
                char={char}
                derived={derived}
                editable={editable}
                spellIndex={spellIndex}
                updateChar={updateChar}
                onOpenModal={onOpenModal}
                onRoll={onRoll}
                footer={
                  <div className="lss-inv-box-footer">
                    <span>Суммарный вес экипировки на теле:</span>
                    <label className="lss-inv-weight-field">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={inv.equippedWeight ?? ''}
                        disabled={!editable}
                        placeholder="0"
                        onChange={(e) => patchInv((m) => { m.equippedWeight = e.target.value; })}
                      />
                      <span>фнт</span>
                    </label>
                  </div>
                }
              />

              {/* Attunement 6 slots */}
              <ClassicFrameBox title="Настройка на магию (6 слотов)" extraClass="lss-inv-attune-box">
                <div className="lss-inv-attune-list">
                  {attunementSlots.map((slot, idx) => (
                    <div key={idx} className="lss-inv-attune-row">
                      <input
                        type="checkbox"
                        checked={Boolean(slot.active)}
                        disabled={!editable}
                        aria-label={`Слот настройки ${idx + 1}`}
                        onChange={(e) =>
                          patchInv((m) => {
                            const next = Array.from({ length: ATTUNEMENT_SLOTS_COUNT }, (_, i) => ({
                              ...(m.attunement?.[i] ?? {})
                            }));
                            next[idx].active = e.target.checked;
                            m.attunement = next;
                          })
                        }
                      />
                      <span className="lss-inv-attune-idx">{idx + 1}.</span>
                      <input
                        type="text"
                        className="lss-inv-line-inp is-name"
                        value={slot.name ?? ''}
                        disabled={!editable}
                        placeholder="Предмет..."
                        onChange={(e) =>
                          patchInv((m) => {
                            const next = Array.from({ length: ATTUNEMENT_SLOTS_COUNT }, (_, i) => ({
                              ...(m.attunement?.[i] ?? {})
                            }));
                            next[idx].name = e.target.value;
                            m.attunement = next;
                          })
                        }
                      />
                      <input
                        type="text"
                        className="lss-inv-line-inp is-props"
                        value={slot.props ?? ''}
                        disabled={!editable}
                        placeholder="Свойства"
                        onChange={(e) =>
                          patchInv((m) => {
                            const next = Array.from({ length: ATTUNEMENT_SLOTS_COUNT }, (_, i) => ({
                              ...(m.attunement?.[i] ?? {})
                            }));
                            next[idx].props = e.target.value;
                            m.attunement = next;
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
              </ClassicFrameBox>

              {/* Coins synced with character + Treasure grid */}
              <ClassicFrameBox
                title="Кошелёк, монеты и драгоценности"
                corner="bl"
                extraClass="lss-inv-flex-grow-1"
              >
                <div className="lss-inv-coins-strip">
                  {COINS_ORDER.map((coin) => (
                    <label key={coin.key} className="lss-inv-coin-cell">
                      <span>{coin.short}</span>
                      <input
                        type="number"
                        min={0}
                        value={Number(coins[coin.key]?.value) || 0}
                        disabled={!editable}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          updateChar((c) => {
                            if (!c.lss.data.coins[coin.key]) {
                              c.lss.data.coins[coin.key] = { value: val };
                            } else {
                              c.lss.data.coins[coin.key].value = val;
                            }
                          });
                        }}
                      />
                    </label>
                  ))}
                </div>
                <div className="lss-inv-coins-meta">
                  <span>Всего монет: <strong>{totalCoinsCount}</strong></span>
                  <span>Вес монет: <strong>{coinsWeightLb} фнт</strong></span>
                </div>
                <div className="lss-inv-subgrid-wrap">
                  <ClassicFrameBox
                    title="Драгоценные камни, слитки и сокровища"
                    extraClass="lss-inv-inner-grid"
                    blockKey="invTreasure"
                    char={char}
                    derived={derived}
                    editable={editable}
                    spellIndex={spellIndex}
                    updateChar={updateChar}
                    onOpenModal={onOpenModal}
                    onRoll={onRoll}
                    footer={
                      <div className="lss-inv-box-footer">
                        <span>Вес ценностей и камней:</span>
                        <label className="lss-inv-weight-field">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={inv.treasureWeight ?? ''}
                            disabled={!editable}
                            placeholder="0"
                            onChange={(e) => patchInv((m) => { m.treasureWeight = e.target.value; })}
                          />
                          <span>фнт</span>
                        </label>
                      </div>
                    }
                  />
                </div>
              </ClassicFrameBox>
            </div>

            {/* RIGHT COLUMN: Belt / Quick Access + Combat Potions & Consumables */}
            <div className="lss-inv-col">
              <ClassicFrameBox
                title="Поясной инвентарь и быстрый доступ"
                corner="tr"
                extraClass="lss-inv-flex-grow-1"
                blockKey="invBelt"
                char={char}
                derived={derived}
                editable={editable}
                spellIndex={spellIndex}
                updateChar={updateChar}
                onOpenModal={onOpenModal}
                onRoll={onRoll}
                footer={
                  <div className="lss-inv-box-footer">
                    <span>Суммарный вес пояса и быстрого доступа:</span>
                    <label className="lss-inv-weight-field">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={inv.beltWeight ?? ''}
                        disabled={!editable}
                        placeholder="0"
                        onChange={(e) => patchInv((m) => { m.beltWeight = e.target.value; })}
                      />
                      <span>фнт</span>
                    </label>
                  </div>
                }
              />

              <ClassicFrameBox
                title="Боевые зелья, расходники и свитки"
                corner="br"
                extraClass="lss-inv-flex-grow-1"
                blockKey="invConsumables"
                char={char}
                derived={derived}
                editable={editable}
                spellIndex={spellIndex}
                updateChar={updateChar}
                onOpenModal={onOpenModal}
                onRoll={onRoll}
              />
            </div>
          </div>
        </section>
      )}

      {/* =====================================================================
          INVENTORY PAGE 2: РЮКЗАК, УВЕЛИЧЕННАЯ ВОЛШЕБНАЯ СУМКА, ПРИПАСЫ
          ===================================================================== */}
      {showInv2 && (
        <section className="lss-classic-page lss-inv-page" data-page="inv2">
          <div className="lss-inv-banner is-compact">
            <div className="lss-fbox lss-inv-id-box">
              <div className="lss-inv-title-row">
                <span className="lss-inv-page-title">ХРАНИЛИЩА, ВОЛШЕБНАЯ СУМКА И ПРИПАСЫ</span>
                <span className="lss-inv-page-tag">ИНВЕНТАРЬ • СТР. 2</span>
              </div>
              <div className="lss-inv-char-meta">
                <span>
                  <small>Персонаж:</small> <strong>{charName || '—'}</strong>
                </span>
                <span>
                  <small>Рюкзак:</small> <strong>{backpackLb} фнт</strong>
                </span>
                <span>
                  <small>В экстрамерных сумках:</small> <strong>{inv.magicBagTotalWeight || '0'} фнт (вне нагрузки)</strong>
                </span>
              </div>
            </div>
          </div>

          <div className="lss-inv-p2-body">
            {/* LEFT COLUMN: Main Backpack + Rations/Water + Mount/Transport */}
            <div className="lss-inv-col">
              <ClassicFrameBox
                title="Основной рюкзак (вещевой мешок)"
                corner="tl"
                extraClass="lss-inv-flex-grow-3"
                blockKey="invBackpack"
                char={char}
                derived={derived}
                editable={editable}
                spellIndex={spellIndex}
                updateChar={updateChar}
                onOpenModal={onOpenModal}
                onRoll={onRoll}
                footer={
                  <div className="lss-inv-box-footer">
                    <span>Итого вес в рюкзаке (входит в нагрузку):</span>
                    <label className="lss-inv-weight-field">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={inv.backpackWeight ?? ''}
                        disabled={!editable}
                        placeholder="0"
                        onChange={(e) => patchInv((m) => { m.backpackWeight = e.target.value; })}
                      />
                      <span>фнт</span>
                    </label>
                  </div>
                }
              />

              {/* Supplies (Food & Water) */}
              <ClassicFrameBox title="Походные припасы (еда и вода)" extraClass="lss-inv-compact-box">
                <div className="lss-inv-mini-grid">
                  <label>
                    <span>Суточные рационы (шт)</span>
                    <input
                      type="text"
                      value={inv.rationsCount ?? ''}
                      disabled={!editable}
                      placeholder="0"
                      onChange={(e) => patchInv((m) => { m.rationsCount = e.target.value; })}
                    />
                  </label>
                  <label>
                    <span>Вес рационов (фнт)</span>
                    <input
                      type="text"
                      value={inv.rationsWeight ?? ''}
                      disabled={!editable}
                      placeholder="0"
                      onChange={(e) => patchInv((m) => { m.rationsWeight = e.target.value; })}
                    />
                  </label>
                  <label>
                    <span>Питьевая вода (фляг/порц.)</span>
                    <input
                      type="text"
                      value={inv.waterCount ?? ''}
                      disabled={!editable}
                      placeholder="0"
                      onChange={(e) => patchInv((m) => { m.waterCount = e.target.value; })}
                    />
                  </label>
                  <label>
                    <span>Вес воды (фнт)</span>
                    <input
                      type="text"
                      value={inv.waterWeight ?? ''}
                      disabled={!editable}
                      placeholder="0"
                      onChange={(e) => patchInv((m) => { m.waterWeight = e.target.value; })}
                    />
                  </label>
                </div>
              </ClassicFrameBox>

              {/* Mounts & Transport */}
              <ClassicFrameBox title="Вьючные животные и транспорт" corner="bl" extraClass="lss-inv-compact-box">
                <div className="lss-inv-mount-grid">
                  <label className="is-wide">
                    <span>Животное / Транспорт</span>
                    <input
                      type="text"
                      value={inv.mountName ?? ''}
                      disabled={!editable}
                      placeholder="Лошадь, мул, повозка..."
                      onChange={(e) => patchInv((m) => { m.mountName = e.target.value; })}
                    />
                  </label>
                  <label>
                    <span>СИЛ</span>
                    <input
                      type="text"
                      value={inv.mountStr ?? ''}
                      disabled={!editable}
                      placeholder="—"
                      onChange={(e) => patchInv((m) => { m.mountStr = e.target.value; })}
                    />
                  </label>
                  <label>
                    <span>Лимит (фнт)</span>
                    <input
                      type="text"
                      value={inv.mountLimit ?? ''}
                      disabled={!editable}
                      placeholder="—"
                      onChange={(e) => patchInv((m) => { m.mountLimit = e.target.value; })}
                    />
                  </label>
                  <label className="is-wide">
                    <span>Снаряжение / Стойло / Заметки</span>
                    <input
                      type="text"
                      value={inv.mountNotes ?? ''}
                      disabled={!editable}
                      placeholder="Седло, перемётные сумы..."
                      onChange={(e) => patchInv((m) => { m.mountNotes = e.target.value; })}
                    />
                  </label>
                  <label className="is-span2">
                    <span>Вес груза (фнт)</span>
                    <input
                      type="text"
                      value={inv.mountCargoWeight ?? ''}
                      disabled={!editable}
                      placeholder="0"
                      onChange={(e) => patchInv((m) => { m.mountCargoWeight = e.target.value; })}
                    />
                  </label>
                </div>
              </ClassicFrameBox>
            </div>

            {/* RIGHT COLUMN: ENLARGED Magic Bag / Extradimensional Storage + Story Relics */}
            <div className="lss-inv-col">
              {/* 6-slot Magic Bags table */}
              <ClassicFrameBox title="Волшебные сумки и экстрамерные хранилища" corner="tr" extraClass="lss-inv-bags-table-box">
                <div className="lss-inv-bags-note">
                  В экстрамерных сумках вес содержимого не прибавляется к нагрузке персонажа (учитывается только собственный вес сумки).
                </div>
                <table className="lss-inv-bags-table">
                  <thead>
                    <tr>
                      <th>Хранилище / Волшебная сумка</th>
                      <th style={{ width: '52px' }}>Собств.</th>
                      <th style={{ width: '54px' }}>Лимит</th>
                      <th style={{ width: '54px' }}>Тек. вес</th>
                    </tr>
                  </thead>
                  <tbody>
                    {magicBags.map((row, idx) => (
                      <tr key={idx}>
                        <td>
                          <input
                            type="text"
                            value={row.name ?? ''}
                            disabled={!editable}
                            placeholder={idx === 0 ? 'Сумка хранения...' : ''}
                            onChange={(e) =>
                              patchInv((m) => {
                                const next = Array.from({ length: MAGIC_BAGS_ROWS_COUNT }, (_, i) => ({
                                  ...(m.magicBags?.[i] ?? {})
                                }));
                                next[idx].name = e.target.value;
                                m.magicBags = next;
                              })
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={row.ownWeight ?? ''}
                            disabled={!editable}
                            placeholder="—"
                            onChange={(e) =>
                              patchInv((m) => {
                                const next = Array.from({ length: MAGIC_BAGS_ROWS_COUNT }, (_, i) => ({
                                  ...(m.magicBags?.[i] ?? {})
                                }));
                                next[idx].ownWeight = e.target.value;
                                m.magicBags = next;
                              })
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            value={row.limit ?? ''}
                            disabled={!editable}
                            placeholder="500"
                            onChange={(e) =>
                              patchInv((m) => {
                                const next = Array.from({ length: MAGIC_BAGS_ROWS_COUNT }, (_, i) => ({
                                  ...(m.magicBags?.[i] ?? {})
                                }));
                                next[idx].limit = e.target.value;
                                m.magicBags = next;
                              })
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={row.currentWeight ?? ''}
                            disabled={!editable}
                            placeholder="0"
                            onChange={(e) =>
                              patchInv((m) => {
                                const next = Array.from({ length: MAGIC_BAGS_ROWS_COUNT }, (_, i) => ({
                                  ...(m.magicBags?.[i] ?? {})
                                }));
                                next[idx].currentWeight = e.target.value;
                                m.magicBags = next;
                              })
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ClassicFrameBox>

              {/* ENLARGED Magic Bag Contents Grid Box (takes majority of right column!) */}
              <ClassicFrameBox
                title="Содержимое волшебной сумки и хранилищ"
                extraClass="lss-inv-flex-grow-4"
                blockKey="invMagicBag"
                twoCol
                char={char}
                derived={derived}
                editable={editable}
                spellIndex={spellIndex}
                updateChar={updateChar}
                onOpenModal={onOpenModal}
                onRoll={onRoll}
                footer={
                  <div className="lss-inv-box-footer">
                    <span>Итого вес внутри хранилищ (не входит в нагрузку):</span>
                    <label className="lss-inv-weight-field">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={inv.magicBagTotalWeight ?? ''}
                        disabled={!editable}
                        placeholder="0"
                        onChange={(e) => patchInv((m) => { m.magicBagTotalWeight = e.target.value; })}
                      />
                      <span>фнт</span>
                    </label>
                  </div>
                }
              />

              {/* Story Relics, Keys & Notes */}
              <ClassicFrameBox
                title="Сюжетные реликвии, ключи и заметки"
                corner="br"
                extraClass="lss-inv-flex-grow-1"
                blockKey="invRelics"
                char={char}
                derived={derived}
                editable={editable}
                spellIndex={spellIndex}
                updateChar={updateChar}
                onOpenModal={onOpenModal}
                onRoll={onRoll}
              />
            </div>
          </div>
        </section>
      )}
    </>
  );
}
