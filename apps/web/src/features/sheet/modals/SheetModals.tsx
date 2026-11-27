import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ABILITIES,
  BONUS_TARGETS,
  CONDITIONS_LIST,
  TEXT_BLOCKS_META,
  applyLongRest,
  applyShortRest,
  evalFormula,
  formatSigned,
  makeId,
  makeSimpleDoc,
  type AbilityKey,
  type BonusMode,
  type CharacterRecord,
  type DerivedSheet,
  type SheetBonus,
  type SheetResource,
  type SheetWeapon,
  type TiptapDoc
} from '@greyhawk/shared';
import type { Editor } from '@tiptap/react';
import {
  Bold,
  BookOpen,
  Calculator,
  Check,
  CheckSquare,
  ChevronDown,
  Copy,
  Dices,
  Download,
  Heart,
  Italic,
  List,
  Minus,
  Moon,
  Plus,
  Search,
  Shield,
  Sparkles,
  Sun,
  Swords,
  Trash2,
  Underline as UnderlineIcon,
  Upload,
  X
} from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import {
  buildQueryString,
  type FeatsListResponse,
  type SpellsListResponse
} from '../../../lib/compendiumApi';
import type { SpellIndex } from '../../../lib/formatters';
import { useUiStore } from '../../../stores/uiStore';
import {
  getTextBlockFontSize,
  setTextBlockDoc,
  setTextBlockFontSize,
  stepResourceInChar,
  type SheetModalState
} from '../sheetHelpers';
import { LssRichEditor } from '../tiptap';

interface SheetModalsProps {
  modal: SheetModalState;
  onClose: () => void;
  char: CharacterRecord;
  derived: DerivedSheet;
  editable: boolean;
  spellIndex: SpellIndex;
  updateChar: (mutator: (c: CharacterRecord) => void, opts?: { immediate?: boolean }) => void;
  onImportJson: (raw: string, mode: 'replace' | 'new') => Promise<unknown>;
  onExportJson: () => string | null;
  onRoll: (formula: string, label?: string) => void;
}

const BONUS_MODES: Array<{ value: BonusMode; label: string }> = [
  { value: 'add', label: 'Прибавить (+)' },
  { value: 'set', label: 'Установить (=)' },
  { value: 'upgrade', label: 'Не меньше (max)' },
  { value: 'downgrade', label: 'Не больше (min)' },
  { value: 'multiply', label: 'Умножить (x)' },
  { value: 'advantage', label: 'Преимущество' },
  { value: 'disadvantage', label: 'Помеха' }
];

export function SheetModals({
  modal,
  onClose,
  char,
  derived,
  editable,
  spellIndex,
  updateChar,
  onImportJson,
  onExportJson,
  onRoll
}: SheetModalsProps) {
  useEffect(() => {
    if (!modal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, onClose]);

  if (!modal) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-dialog sheet-modal-dialog"
        style={{
          width:
            modal.type === 'richBlock' || modal.type === 'spells' || modal.type === 'feats'
              ? 'min(760px, 100%)'
              : 'min(580px, 100%)'
        }}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        {modal.type === 'ac' && (
          <AcModalBody
            char={char}
            derived={derived}
            editable={editable}
            updateChar={updateChar}
            onClose={onClose}
          />
        )}
        {modal.type === 'hp' && (
          <HpModalBody
            char={char}
            derived={derived}
            editable={editable}
            updateChar={updateChar}
            onClose={onClose}
          />
        )}
        {modal.type === 'rest' && (
          <RestModalBody
            char={char}
            derived={derived}
            editable={editable}
            updateChar={updateChar}
            onClose={onClose}
          />
        )}
        {modal.type === 'weapon' && (
          <WeaponModalBody
            char={char}
            weaponId={modal.weaponId}
            editable={editable}
            updateChar={updateChar}
            onClose={onClose}
          />
        )}
        {modal.type === 'resource' && (
          <ResourceModalBody
            char={char}
            derived={derived}
            resourceId={modal.resourceId}
            editable={editable}
            updateChar={updateChar}
            onClose={onClose}
          />
        )}
        {modal.type === 'bonuses' && (
          <BonusesEffectsModalBody
            char={char}
            derived={derived}
            targetFilter={modal.targetFilter}
            editable={editable}
            updateChar={updateChar}
            onClose={onClose}
          />
        )}
        {modal.type === 'spells' && (
          <SpellPickerModalBody
            char={char}
            editable={editable}
            updateChar={updateChar}
            onClose={onClose}
          />
        )}
        {modal.type === 'feats' && (
          <FeatPickerModalBody
            editable={editable}
            updateChar={updateChar}
            onClose={onClose}
          />
        )}
        {modal.type === 'richBlock' && (
          <RichBlockModalBody
            char={char}
            derived={derived}
            blockKey={modal.blockKey}
            editable={editable}
            spellIndex={spellIndex}
            updateChar={updateChar}
            onRoll={onRoll}
            onClose={onClose}
          />
        )}
        {modal.type === 'importExport' && (
          <ImportExportModalBody
            char={char}
            editable={editable}
            onImportJson={onImportJson}
            onExportJson={onExportJson}
            onClose={onClose}
          />
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   1. AC MODAL
   ============================================================================ */
function AcModalBody({
  char,
  derived,
  editable,
  updateChar,
  onClose
}: {
  char: CharacterRecord;
  derived: DerivedSheet;
  editable: boolean;
  updateChar: SheetModalsProps['updateChar'];
  onClose: () => void;
}) {
  const vit = char.lss.data.vitality;
  const [acFormula, setAcFormula] = useState(String(vit.ac?.value ?? '10+[DEX]'));
  const [hasShield, setHasShield] = useState(Boolean(vit.shield?.value));
  const [shieldMod, setShieldMod] = useState(String(vit.shield?.mod ?? '2'));
  const [newBonusLabel, setNewBonusLabel] = useState('');
  const [newBonusVal, setNewBonusVal] = useState('1');

  const presets = [
    { label: 'Без доспеха (10+ЛОВ)', formula: '10+[DEX]' },
    { label: 'Доспех мага (13+ЛОВ)', formula: '13+[DEX]' },
    { label: 'Варвар (10+ЛОВ+ТЕЛ)', formula: '10+[DEX]+[CON]' },
    { label: 'Монах (10+ЛОВ+МДР)', formula: '10+[DEX]+[WIS]' },
    { label: 'Полулаты (15+min(ЛОВ,2))', formula: '15+min([DEX],2)' },
    { label: 'Латы (18)', formula: '18' }
  ];

  const handleSave = () => {
    if (!editable) return;
    updateChar(
      (c) => {
        c.lss.data.vitality.ac = { value: acFormula.trim() || '10+[DEX]' };
        c.lss.data.vitality.shield = { value: hasShield, mod: shieldMod.trim() || '2' };
      },
      { immediate: true }
    );
    onClose();
  };

  const handleAddAcBonus = () => {
    if (!editable) return;
    const val = Number(newBonusVal);
    if (!Number.isFinite(val) || val === 0) return;
    updateChar(
      (c) => {
        c.lss.data.bonuses.push({
          id: makeId('b'),
          label: newBonusLabel.trim() || 'Бонус КД',
          target: 'ac',
          mode: 'add',
          value: val
        });
      },
      { immediate: true }
    );
    setNewBonusLabel('');
    setNewBonusVal('1');
  };

  return (
    <>
      <div className="modal-header">
        <h2 className="modal-title">
          <Shield size={20} />
          Класс Защиты (КД: {derived.ac})
        </h2>
        <button type="button" className="btn-icon" onClick={onClose} aria-label="Закрыть">
          <X size={18} />
        </button>
      </div>

      <div className="sheet-modal-stack">
        <div className="sheet-form-row">
          <label className="sheet-field-label">Базовая формула КД</label>
          <input
            type="text"
            className="input"
            value={acFormula}
            onChange={(e) => setAcFormula(e.target.value)}
            disabled={!editable}
            placeholder="10+[DEX]"
          />
          <div className="sheet-chip-row">
            {presets.map((p) => (
              <button
                key={p.formula}
                type="button"
                className="btn btn-sm"
                disabled={!editable}
                onClick={() => setAcFormula(p.formula)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="sheet-inline-grid">
          <label className="sheet-check-row">
            <input
              type="checkbox"
              checked={hasShield}
              disabled={!editable}
              onChange={(e) => setHasShield(e.target.checked)}
            />
            <span>Щит экипирован</span>
          </label>
          <div>
            <label className="sheet-field-label">Бонус щита</label>
            <input
              type="text"
              className="input"
              value={shieldMod}
              disabled={!editable}
              onChange={(e) => setShieldMod(e.target.value)}
            />
          </div>
        </div>

        <div className="sheet-layers-box">
          <div className="sheet-field-label">Слои расчёта КД</div>
          {derived.acLayers.length === 0 ? (
            <div className="sheet-muted">Только базовая формула</div>
          ) : (
            <ul className="sheet-layers-list">
              {derived.acLayers.map((l, idx) => (
                <li key={idx}>
                  <span>{l.label}</span>
                  <strong>
                    {l.mode === 'add' ? formatSigned(l.value) : `${l.mode}: ${l.value}`}
                  </strong>
                </li>
              ))}
            </ul>
          )}
        </div>

        {editable && (
          <div className="sheet-inline-add">
            <input
              type="text"
              className="input"
              placeholder="Новый слой (напр. Кольцо защиты)"
              value={newBonusLabel}
              onChange={(e) => setNewBonusLabel(e.target.value)}
            />
            <input
              type="number"
              className="input"
              style={{ width: '80px' }}
              value={newBonusVal}
              onChange={(e) => setNewBonusVal(e.target.value)}
            />
            <button type="button" className="btn btn-sm" onClick={handleAddAcBonus}>
              <Plus size={14} />
              Слой
            </button>
          </div>
        )}

        <div className="sheet-modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Отмена
          </button>
          {editable && (
            <button type="button" className="btn btn-primary" onClick={handleSave}>
              <Check size={15} />
              Применить
            </button>
          )}
        </div>
      </div>
    </>
  );
}

/* ============================================================================
   2. HP CALCULATOR MODAL
   ============================================================================ */
function HpModalBody({
  char,
  derived,
  editable,
  updateChar,
  onClose
}: {
  char: CharacterRecord;
  derived: DerivedSheet;
  editable: boolean;
  updateChar: SheetModalsProps['updateChar'];
  onClose: () => void;
}) {
  const vit = char.lss.data.vitality;
  const [deltaAmount, setDeltaAmount] = useState('5');
  const [hpMax, setHpMax] = useState(String(vit['hp-max']?.value ?? derived.hpMax));
  const [hpMaxBonus, setHpMaxBonus] = useState(String(vit['hp-max-bonus']?.value ?? 0));
  const [hpTemp, setHpTemp] = useState(String(derived.hpTemp));

  const amount = Math.max(0, Math.trunc(Number(deltaAmount) || 0));

  const applyDamage = () => {
    if (!editable || amount <= 0) return;
    updateChar(
      (c) => {
        const curTemp = Math.max(0, Number(c.lss.data.vitality['hp-temp']?.value) || 0);
        const curHp = Math.max(0, Number(c.lss.data.vitality['hp-current']?.value) || 0);
        const absorbed = Math.min(curTemp, amount);
        const rest = amount - absorbed;
        const nextTemp = curTemp - absorbed;
        const nextHp = Math.max(0, curHp - rest);
        c.lss.data.vitality['hp-temp'] = { value: nextTemp };
        c.lss.data.vitality['hp-current'] = { value: nextHp };
        if (nextHp === 0) {
          c.lss.data.vitality.isDying = true;
        }
        setHpTemp(String(nextTemp));
      },
      { immediate: true }
    );
  };

  const applyHeal = () => {
    if (!editable || amount <= 0) return;
    updateChar(
      (c) => {
        const curHp = Math.max(0, Number(c.lss.data.vitality['hp-current']?.value) || 0);
        const nextHp = Math.min(derived.hpMax, curHp + amount);
        c.lss.data.vitality['hp-current'] = { value: nextHp };
        if (nextHp > 0) {
          c.lss.data.vitality.isDying = false;
          c.lss.data.vitality.deathFails = 0;
          c.lss.data.vitality.deathSuccesses = 0;
        }
      },
      { immediate: true }
    );
  };

  const applySettings = () => {
    if (!editable) return;
    updateChar(
      (c) => {
        const maxVal = Math.max(1, Math.trunc(Number(hpMax) || 1));
        const bonusVal = Math.trunc(Number(hpMaxBonus) || 0);
        const tempVal = Math.max(0, Math.trunc(Number(hpTemp) || 0));
        c.lss.data.vitality['hp-max'] = { value: maxVal };
        c.lss.data.vitality['hp-max-bonus'] = { value: bonusVal };
        c.lss.data.vitality['hp-temp'] = { value: tempVal };
        const totalMax = Math.max(1, maxVal + bonusVal);
        if ((Number(c.lss.data.vitality['hp-current']?.value) || 0) > totalMax) {
          c.lss.data.vitality['hp-current'] = { value: totalMax };
        }
      },
      { immediate: true }
    );
    onClose();
  };

  return (
    <>
      <div className="modal-header">
        <h2 className="modal-title">
          <Heart size={20} />
          Калькулятор хитов ({derived.hpCurrent} / {derived.hpMax}
          {derived.hpTemp > 0 ? ` +${derived.hpTemp} вр.` : ''})
        </h2>
        <button type="button" className="btn-icon" onClick={onClose} aria-label="Закрыть">
          <X size={18} />
        </button>
      </div>

      <div className="sheet-modal-stack">
        <div className="sheet-hp-action-bar">
          <input
            type="number"
            min={0}
            className="input"
            value={deltaAmount}
            disabled={!editable}
            onChange={(e) => setDeltaAmount(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-danger"
            disabled={!editable || amount <= 0}
            onClick={applyDamage}
          >
            Урон (-{amount})
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!editable || amount <= 0}
            onClick={applyHeal}
          >
            Лечение (+{amount})
          </button>
        </div>

        <div className="sheet-inline-grid sheet-cols-3">
          <div>
            <label className="sheet-field-label">Базовый макс. ХП</label>
            <input
              type="number"
              min={1}
              className="input"
              value={hpMax}
              disabled={!editable}
              onChange={(e) => setHpMax(e.target.value)}
            />
          </div>
          <div>
            <label className="sheet-field-label">Бонус макс. ХП</label>
            <input
              type="number"
              className="input"
              value={hpMaxBonus}
              disabled={!editable}
              onChange={(e) => setHpMaxBonus(e.target.value)}
            />
          </div>
          <div>
            <label className="sheet-field-label">Временные ХП</label>
            <input
              type="number"
              min={0}
              className="input"
              value={hpTemp}
              disabled={!editable}
              onChange={(e) => setHpTemp(e.target.value)}
            />
          </div>
        </div>

        <div className="sheet-modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Закрыть
          </button>
          {editable && (
            <button type="button" className="btn btn-primary" onClick={applySettings}>
              <Check size={15} />
              Сохранить параметры
            </button>
          )}
        </div>
      </div>
    </>
  );
}

/* ============================================================================
   3. SHORT / LONG REST MODAL
   ============================================================================ */
function RestModalBody({
  char,
  derived,
  editable,
  updateChar,
  onClose
}: {
  char: CharacterRecord;
  derived: DerivedSheet;
  editable: boolean;
  updateChar: SheetModalsProps['updateChar'];
  onClose: () => void;
}) {
  const showToast = useUiStore((s) => s.showToast);
  const vit = char.lss.data.vitality;
  const hitDie = String(vit['hit-die']?.value || 'd8');
  const availDice = Math.max(0, Number(vit['hp-dice-current']?.value ?? derived.level) || 0);
  const [spendCount, setSpendCount] = useState(0);

  const shortResources = Object.values(derived.resources).filter((r) => r.isShortRest);
  const longResources = Object.values(derived.resources).filter((r) => r.isShortRest || r.isLongRest);

  const doShortRest = () => {
    if (!editable) return;
    let summary = '';
    updateChar(
      (c) => {
        const res = applyShortRest(c, spendCount > 0 ? { [hitDie]: spendCount } : {});
        summary =
          res.healed > 0
            ? `Короткий отдых: восстановлено ${res.healed} ХП (${res.rollLogs.join(', ')})`
            : 'Короткий отдых завершён (ресурсы и ячейки пакта восстановлены)';
      },
      { immediate: true }
    );
    showToast(summary || 'Короткий отдых завершён');
    onClose();
  };

  const doLongRest = () => {
    if (!editable) return;
    let summary = '';
    updateChar(
      (c) => {
        const res = applyLongRest(c);
        summary = `Длинный отдых: ХП ${res.hpRestored}, ячейки и ресурсы восстановлены`;
      },
      { immediate: true }
    );
    showToast(summary || 'Длинный отдых завершён');
    onClose();
  };

  return (
    <>
      <div className="modal-header">
        <h2 className="modal-title">
          <Moon size={20} />
          Отдых персонажа
        </h2>
        <button type="button" className="btn-icon" onClick={onClose} aria-label="Закрыть">
          <X size={18} />
        </button>
      </div>

      <div className="sheet-modal-stack">
        <div className="sheet-rest-card">
          <div className="sheet-rest-head">
            <strong>
              <Sun size={16} /> Короткий отдых (1 час)
            </strong>
            <span className="badge">
              Кости хитов: {availDice} / {derived.level} ({hitDie}, ТЕЛ {formatSigned(derived.stats.con.mod)})
            </span>
          </div>
          <div className="sheet-inline-add">
            <span className="sheet-field-label" style={{ margin: 0 }}>
              Потратить костей хитов:
            </span>
            <input
              type="number"
              min={0}
              max={availDice}
              className="input"
              style={{ width: '76px' }}
              value={spendCount}
              disabled={!editable || availDice === 0}
              onChange={(e) =>
                setSpendCount(Math.max(0, Math.min(availDice, Math.trunc(Number(e.target.value) || 0))))
              }
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!editable}
              onClick={doShortRest}
            >
              Выполнить короткий отдых
            </button>
          </div>
          {shortResources.length > 0 && (
            <div className="sheet-muted">
              Восстановятся ресурсы КР: {shortResources.map((r) => r.name || r.id).join(', ')}
            </div>
          )}
        </div>

        <div className="sheet-rest-card">
          <div className="sheet-rest-head">
            <strong>
              <Moon size={16} /> Длинный отдых (8 часов)
            </strong>
            <span className="badge badge-player">Полное восстановление</span>
          </div>
          <p className="sheet-muted" style={{ margin: 0 }}>
            Восстанавливает все ХП до {derived.hpMax}, до {Math.max(1, Math.floor(derived.level / 2))} костей
            хитов, все ячейки заклинаний, ресурсы КР/ДР ({longResources.length}) и снимает 1 степень истощения.
          </p>
          <div>
            <button
              type="button"
              className="btn btn-gold"
              disabled={!editable}
              onClick={doLongRest}
            >
              Выполнить длинный отдых
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

/* ============================================================================
   4. WEAPON MODAL
   ============================================================================ */
function WeaponModalBody({
  char,
  weaponId,
  editable,
  updateChar,
  onClose
}: {
  char: CharacterRecord;
  weaponId?: string;
  editable: boolean;
  updateChar: SheetModalsProps['updateChar'];
  onClose: () => void;
}) {
  const existing = weaponId
    ? char.lss.data.weaponsList.find((w) => w.id === weaponId)
    : undefined;

  const [name, setName] = useState(existing?.name?.value ?? '');
  const [ability, setAbility] = useState<AbilityKey | 'none'>(existing?.ability ?? 'str');
  const [isProf, setIsProf] = useState(existing?.isProf ?? true);
  const [dmg, setDmg] = useState(existing?.dmg?.value ?? '1d8+[STR]');
  const [dmgType, setDmgType] = useState(existing?.dmgType?.value ?? 'рубящий');
  const [modBonus, setModBonus] = useState(String(existing?.modBonus?.value ?? ''));
  const [notes, setNotes] = useState(existing?.notes?.value ?? '');

  const handleSave = () => {
    if (!editable || !name.trim()) return;
    const item: SheetWeapon = {
      id: existing?.id ?? makeId('w'),
      name: { value: name.trim() },
      ability,
      isProf,
      dmg: { value: dmg.trim() || '1d6' },
      dmgType: { value: dmgType.trim() },
      notes: { value: notes.trim() },
      notesVisibility: true,
      ...(modBonus.trim() !== '' ? { modBonus: { value: modBonus.trim() } } : {})
    };

    updateChar(
      (c) => {
        const list = c.lss.data.weaponsList;
        const idx = list.findIndex((w) => w.id === item.id);
        if (idx >= 0) list[idx] = item;
        else list.push(item);
      },
      { immediate: true }
    );
    onClose();
  };

  const handleDelete = () => {
    if (!editable || !existing) return;
    updateChar(
      (c) => {
        c.lss.data.weaponsList = c.lss.data.weaponsList.filter((w) => w.id !== existing.id);
      },
      { immediate: true }
    );
    onClose();
  };

  return (
    <>
      <div className="modal-header">
        <h2 className="modal-title">
          <Swords size={20} />
          {existing ? 'Редактировать оружие' : 'Новое оружие / заговор'}
        </h2>
        <button type="button" className="btn-icon" onClick={onClose} aria-label="Закрыть">
          <X size={18} />
        </button>
      </div>

      <div className="sheet-modal-stack">
        <div>
          <label className="sheet-field-label">Название</label>
          <input
            type="text"
            className="input"
            value={name}
            disabled={!editable}
            onChange={(e) => setName(e.target.value)}
            placeholder="Длинный меч +1"
          />
        </div>

        <div className="sheet-inline-grid">
          <div>
            <label className="sheet-field-label">Характеристика</label>
            <select
              className="input"
              value={ability}
              disabled={!editable}
              onChange={(e) => setAbility(e.target.value as AbilityKey | 'none')}
            >
              {ABILITIES.map((a) => (
                <option key={a.key} value={a.key}>
                  {a.label} ({a.short})
                </option>
              ))}
              <option value="none">Без характеристики</option>
            </select>
          </div>
          <div>
            <label className="sheet-field-label">Магический / доп. бонус атаки</label>
            <input
              type="text"
              className="input"
              value={modBonus}
              disabled={!editable}
              onChange={(e) => setModBonus(e.target.value)}
              placeholder="0"
            />
          </div>
        </div>

        <label className="sheet-check-row">
          <input
            type="checkbox"
            checked={isProf}
            disabled={!editable}
            onChange={(e) => setIsProf(e.target.checked)}
          />
          <span>Владение этим оружием (+БМ к попаданию)</span>
        </label>

        <div className="sheet-inline-grid">
          <div>
            <label className="sheet-field-label">Формула урона</label>
            <input
              type="text"
              className="input"
              value={dmg}
              disabled={!editable}
              onChange={(e) => setDmg(e.target.value)}
              placeholder="1d8+[STR]"
            />
          </div>
          <div>
            <label className="sheet-field-label">Тип урона</label>
            <input
              type="text"
              className="input"
              value={dmgType}
              disabled={!editable}
              onChange={(e) => setDmgType(e.target.value)}
              placeholder="рубящий"
            />
          </div>
        </div>

        <div>
          <label className="sheet-field-label">Свойства и заметки</label>
          <input
            type="text"
            className="input"
            value={notes}
            disabled={!editable}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Универсальное (1d10), Фехтовальное..."
          />
        </div>

        <div className="sheet-modal-actions">
          {existing && editable && (
            <button type="button" className="btn btn-danger" onClick={handleDelete}>
              <Trash2 size={14} />
              Удалить
            </button>
          )}
          <div style={{ flex: 1 }} />
          <button type="button" className="btn" onClick={onClose}>
            Отмена
          </button>
          {editable && (
            <button type="button" className="btn btn-primary" disabled={!name.trim()} onClick={handleSave}>
              <Check size={15} />
              Сохранить
            </button>
          )}
        </div>
      </div>
    </>
  );
}

/* ============================================================================
   5. RESOURCE MODAL
   ============================================================================ */
function ResourceModalBody({
  char,
  derived,
  resourceId,
  editable,
  updateChar,
  onClose
}: {
  char: CharacterRecord;
  derived: DerivedSheet;
  resourceId?: string;
  editable: boolean;
  updateChar: SheetModalsProps['updateChar'];
  onClose: () => void;
}) {
  const showToast = useUiStore((s) => s.showToast);
  const existing = resourceId ? char.lss.data.resources?.[resourceId] : undefined;

  const [name, setName] = useState(existing?.name ?? '');
  const [maxInput, setMaxInput] = useState(
    existing?.maxExpr ? String(existing.maxExpr) : String(existing?.max ?? 1)
  );
  const [current, setCurrent] = useState(String(existing?.current ?? 1));
  const [isShortRest, setIsShortRest] = useState(Boolean(existing?.isShortRest ?? true));
  const [isLongRest, setIsLongRest] = useState(Boolean(existing?.isLongRest ?? true));
  const [insertToTraits, setInsertToTraits] = useState(!existing);

  const previewMax = /^\d+$/.test(maxInput.trim())
    ? Number(maxInput.trim())
    : Math.max(0, Math.trunc(evalFormula(maxInput.trim(), derived.ctx, 1)));

  const handleSave = () => {
    if (!editable || !name.trim()) return;
    const rid = resourceId || makeId('res');
    const trimmedMax = maxInput.trim();
    const isFormula = !/^\d+$/.test(trimmedMax);

    const resObj: SheetResource = {
      id: rid,
      name: name.trim(),
      current: Math.max(0, Math.trunc(Number(current) || 0)),
      max: isFormula ? previewMax : Number(trimmedMax),
      ...(isFormula ? { maxExpr: trimmedMax } : {}),
      isShortRest,
      isLongRest
    };

    updateChar(
      (c) => {
        if (!c.lss.data.resources) c.lss.data.resources = {};
        c.lss.data.resources[rid] = resObj;

        if (insertToTraits) {
          const existingDoc = c.lss.data.text?.traits?.value?.data ?? makeSimpleDoc('').value.data;
          const nextContent = [
            ...(existingDoc.content ?? []),
            {
              type: 'paragraph',
              content: [{ type: 'resource', attrs: { id: rid } }]
            }
          ];
          setTextBlockDoc(c, 'traits', { type: 'doc', content: nextContent });
        }
      },
      { immediate: true }
    );
    showToast(`Ресурс «${resObj.name}» сохранён`);
    onClose();
  };

  const handleDelete = () => {
    if (!editable || !resourceId) return;
    updateChar(
      (c) => {
        if (c.lss.data.resources?.[resourceId]) {
          delete c.lss.data.resources[resourceId];
        }
      },
      { immediate: true }
    );
    onClose();
  };

  return (
    <>
      <div className="modal-header">
        <h2 className="modal-title">
          <Sparkles size={20} />
          {existing ? 'Редактировать ресурс' : 'Новый ресурс'}
        </h2>
        <button type="button" className="btn-icon" onClick={onClose} aria-label="Закрыть">
          <X size={18} />
        </button>
      </div>

      <div className="sheet-modal-stack">
        <div>
          <label className="sheet-field-label">Название ресурса</label>
          <input
            type="text"
            className="input"
            value={name}
            disabled={!editable}
            onChange={(e) => setName(e.target.value)}
            placeholder="Второе дыхание, Ярость, Очки Ци..."
          />
        </div>

        <div className="sheet-inline-grid">
          <div>
            <label className="sheet-field-label">Максимум (число или формула, сейчас = {previewMax})</label>
            <input
              type="text"
              className="input"
              value={maxInput}
              disabled={!editable}
              onChange={(e) => setMaxInput(e.target.value)}
              placeholder="[PROF] или 3"
            />
          </div>
          <div>
            <label className="sheet-field-label">Текущее значение</label>
            <input
              type="number"
              min={0}
              className="input"
              value={current}
              disabled={!editable}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </div>
        </div>

        <div className="sheet-inline-grid">
          <label className="sheet-check-row">
            <input
              type="checkbox"
              checked={isShortRest}
              disabled={!editable}
              onChange={(e) => setIsShortRest(e.target.checked)}
            />
            <span>Восстанавливается на КР</span>
          </label>
          <label className="sheet-check-row">
            <input
              type="checkbox"
              checked={isLongRest}
              disabled={!editable}
              onChange={(e) => setIsLongRest(e.target.checked)}
            />
            <span>Восстанавливается на ДР</span>
          </label>
        </div>

        {!existing && (
          <label className="sheet-check-row">
            <input
              type="checkbox"
              checked={insertToTraits}
              disabled={!editable}
              onChange={(e) => setInsertToTraits(e.target.checked)}
            />
            <span>Вставить бейдж ресурса в блок «Умения и способности»</span>
          </label>
        )}

        <div className="sheet-modal-actions">
          {existing && editable && (
            <button type="button" className="btn btn-danger" onClick={handleDelete}>
              <Trash2 size={14} />
              Удалить
            </button>
          )}
          <div style={{ flex: 1 }} />
          <button type="button" className="btn" onClick={onClose}>
            Отмена
          </button>
          {editable && (
            <button type="button" className="btn btn-primary" disabled={!name.trim()} onClick={handleSave}>
              <Check size={15} />
              Сохранить
            </button>
          )}
        </div>
      </div>
    </>
  );
}

/* ============================================================================
   6. BONUSES, CONDITIONS & EXHAUSTION MODAL
   ============================================================================ */
function BonusesEffectsModalBody({
  char,
  derived,
  targetFilter,
  editable,
  updateChar,
  onClose
}: {
  char: CharacterRecord;
  derived: DerivedSheet;
  targetFilter?: string;
  editable: boolean;
  updateChar: SheetModalsProps['updateChar'];
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'conditions' | 'bonuses'>(targetFilter ? 'bonuses' : 'conditions');
  const [target, setTarget] = useState(targetFilter || 'ac');
  const [mode, setMode] = useState<BonusMode>('add');
  const [label, setLabel] = useState('');
  const [expr, setExpr] = useState('1');

  const toggleCondition = (key: string) => {
    if (!editable) return;
    updateChar(
      (c) => {
        const list = c.lss.data.conditions ?? [];
        c.lss.data.conditions = list.includes(key)
          ? list.filter((x) => x !== key)
          : [...list, key];
      },
      { immediate: true }
    );
  };

  const setExhaustion = (lvl: number) => {
    if (!editable) return;
    updateChar(
      (c) => {
        c.lss.data.exhaustion = Math.max(0, Math.min(6, lvl));
      },
      { immediate: true }
    );
  };

  const addBonus = () => {
    if (!editable) return;
    const isFormula = !/^[+-]?\d+(\.\d+)?$/.test(expr.trim());
    const bonus: SheetBonus = {
      id: makeId('bonus'),
      label: label.trim() || 'Бонус',
      target,
      mode,
      ...(mode === 'advantage' || mode === 'disadvantage'
        ? {}
        : isFormula
          ? { expr: expr.trim() }
          : { value: Number(expr.trim()) || 0 })
    };
    updateChar(
      (c) => {
        c.lss.data.bonuses.push(bonus);
      },
      { immediate: true }
    );
    setLabel('');
    setExpr('1');
  };

  const removeBonus = (id?: string, index?: number) => {
    if (!editable) return;
    updateChar(
      (c) => {
        c.lss.data.bonuses = c.lss.data.bonuses.filter((b, i) =>
          id ? b.id !== id : i !== index
        );
      },
      { immediate: true }
    );
  };

  const toggleBonusDisabled = (id?: string, index?: number) => {
    if (!editable) return;
    updateChar(
      (c) => {
        c.lss.data.bonuses = c.lss.data.bonuses.map((b, i) =>
          (id ? b.id === id : i === index) ? { ...b, disabled: !b.disabled } : b
        );
      },
      { immediate: true }
    );
  };

  const visibleBonuses = targetFilter
    ? char.lss.data.bonuses.filter((b) => b.target === targetFilter)
    : char.lss.data.bonuses;

  return (
    <>
      <div className="modal-header">
        <h2 className="modal-title">
          <Calculator size={20} />
          Эффекты, состояния и слои бонусов
        </h2>
        <button type="button" className="btn-icon" onClick={onClose} aria-label="Закрыть">
          <X size={18} />
        </button>
      </div>

      <div className="sheet-modal-stack">
        <div className="sheet-seg-tabs">
          <button
            type="button"
            className={`btn btn-sm ${tab === 'conditions' ? 'btn-primary' : ''}`}
            onClick={() => setTab('conditions')}
          >
            Состояния и Истощение ({derived.conditions.length})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${tab === 'bonuses' ? 'btn-primary' : ''}`}
            onClick={() => setTab('bonuses')}
          >
            Бонусы ({char.lss.data.bonuses.length})
          </button>
        </div>

        {tab === 'conditions' ? (
          <>
            <div className="sheet-exhaustion-bar">
              <span className="sheet-field-label" style={{ margin: 0 }}>
                Истощение (0–6):
              </span>
              <div className="sheet-chip-row">
                {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`btn btn-sm ${derived.exhaustion === n ? 'btn-danger' : ''}`}
                    disabled={!editable}
                    onClick={() => setExhaustion(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="sheet-cond-grid">
              {CONDITIONS_LIST.map((cond) => {
                const active = derived.conditions.includes(cond.key);
                return (
                  <button
                    key={cond.key}
                    type="button"
                    className={`sheet-cond-tile ${active ? 'is-active' : ''}`}
                    disabled={!editable}
                    onClick={() => toggleCondition(cond.key)}
                    title={cond.desc}
                  >
                    <strong>{cond.label}</strong>
                    <span>{cond.desc}</span>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            {editable && (
              <div className="sheet-bonus-form">
                <select
                  className="input"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                >
                  {BONUS_TARGETS.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <select
                  className="input"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as BonusMode)}
                >
                  {BONUS_MODES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  className="input"
                  placeholder="Название (Благословение...)"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
                {mode !== 'advantage' && mode !== 'disadvantage' && (
                  <input
                    type="text"
                    className="input"
                    placeholder="Число или [PROF]"
                    value={expr}
                    onChange={(e) => setExpr(e.target.value)}
                  />
                )}
                <button type="button" className="btn btn-primary btn-sm" onClick={addBonus}>
                  <Plus size={14} />
                  Добавить
                </button>
              </div>
            )}

            <div className="sheet-list-scroll">
              {visibleBonuses.length === 0 ? (
                <div className="sheet-muted">Активных пользовательских бонусов пока нет.</div>
              ) : (
                visibleBonuses.map((b, idx) => {
                  const targetLabel =
                    BONUS_TARGETS.find((t) => t.key === b.target)?.label ?? b.target;
                  return (
                    <div
                      key={b.id || idx}
                      className={`sheet-bonus-row ${b.disabled ? 'is-disabled' : ''}`}
                    >
                      <label className="sheet-check-row" style={{ flex: 1 }}>
                        <input
                          type="checkbox"
                          checked={!b.disabled}
                          disabled={!editable}
                          onChange={() => toggleBonusDisabled(b.id, idx)}
                        />
                        <span>
                          <strong>{b.label || 'Бонус'}</strong> — {targetLabel} ({b.mode}{' '}
                          {b.expr ?? b.value ?? ''})
                        </span>
                      </label>
                      {editable && (
                        <button
                          type="button"
                          className="btn-icon"
                          onClick={() => removeBonus(b.id, idx)}
                          aria-label="Удалить бонус"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}

/* ============================================================================
   7. SPELL PICKER MODAL
   ============================================================================ */
function SpellPickerModalBody({
  char,
  editable,
  updateChar,
  onClose
}: {
  char: CharacterRecord;
  editable: boolean;
  updateChar: SheetModalsProps['updateChar'];
  onClose: () => void;
}) {
  const showToast = useUiStore((s) => s.showToast);
  const setSpellModalQuery = useUiStore((s) => s.setSpellModalQuery);
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<string>('');
  const [customName, setCustomName] = useState('');
  const [customLevel, setCustomLevel] = useState('1');

  const spellsQuery = useQuery({
    queryKey: ['compendium', 'spells', 'picker', search, levelFilter],
    queryFn: () =>
      apiFetch<SpellsListResponse>(
        `/api/compendium/spells${buildQueryString({
          q: search.trim() || undefined,
          level: levelFilter !== '' ? levelFilter : undefined,
          limit: 40
        })}`
      ),
    staleTime: 60_000
  });

  const preparedSet = useMemo(() => new Set(char.lss.spells.prepared ?? []), [char.lss.spells.prepared]);
  const bookSet = useMemo(() => new Set(char.lss.spells.book ?? []), [char.lss.spells.book]);

  const togglePrepared = (slug: string) => {
    if (!editable) return;
    updateChar(
      (c) => {
        const list = c.lss.spells.prepared ?? [];
        c.lss.spells.prepared = list.includes(slug)
          ? list.filter((x) => x !== slug)
          : [...list, slug];
      },
      { immediate: true }
    );
  };

  const toggleBook = (slug: string) => {
    if (!editable) return;
    updateChar(
      (c) => {
        const list = c.lss.spells.book ?? [];
        c.lss.spells.book = list.includes(slug)
          ? list.filter((x) => x !== slug)
          : [...list, slug];
      },
      { immediate: true }
    );
  };

  const addCustomSpell = () => {
    if (!editable || !customName.trim()) return;
    const cid = `custom_sp_${makeId('sp')}`;
    updateChar(
      (c) => {
        if (!c.lss.spells.custom) c.lss.spells.custom = [];
        c.lss.spells.custom.push({
          id: cid,
          name: customName.trim(),
          level: Math.max(0, Math.min(9, Number(customLevel) || 0))
        });
        c.lss.spells.prepared = [...(c.lss.spells.prepared ?? []), cid];
      },
      { immediate: true }
    );
    showToast(`Добавлено своё заклинание «${customName.trim()}»`);
    setCustomName('');
  };

  return (
    <>
      <div className="modal-header">
        <h2 className="modal-title">
          <BookOpen size={20} />
          Выбор заклинаний из Гримуара
        </h2>
        <button type="button" className="btn-icon" onClick={onClose} aria-label="Закрыть">
          <X size={18} />
        </button>
      </div>

      <div className="sheet-modal-stack">
        <div className="sheet-inline-add">
          <div className="sheet-search-box" style={{ flex: 1 }}>
            <Search size={15} />
            <input
              type="text"
              className="input"
              placeholder="Поиск заклинания (RU / EN)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="input"
            style={{ width: '125px' }}
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
          >
            <option value="">Все круги</option>
            <option value="0">Заговоры</option>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((lvl) => (
              <option key={lvl} value={String(lvl)}>
                {lvl} круг
              </option>
            ))}
          </select>
        </div>

        <div className="sheet-list-scroll">
          {spellsQuery.isLoading ? (
            <div className="sheet-muted">Загрузка заклинаний...</div>
          ) : (spellsQuery.data?.items ?? []).length === 0 ? (
            <div className="sheet-muted">Заклинания не найдены.</div>
          ) : (
            (spellsQuery.data?.items ?? []).map((sp) => {
              const isPrep = preparedSet.has(sp.slug);
              const isBook = bookSet.has(sp.slug);
              return (
                <div key={sp.slug} className="sheet-picker-row">
                  <button
                    type="button"
                    className="sheet-picker-name"
                    onClick={() => setSpellModalQuery(sp.name)}
                  >
                    <strong>{sp.name}</strong>
                    <small>
                      {sp.level === 0 ? 'Заговор' : `${sp.level} ур.`}
                      {sp.school ? ` · ${sp.school}` : ''}
                    </small>
                  </button>
                  <div className="sheet-chip-row">
                    <button
                      type="button"
                      className={`btn btn-sm ${isPrep ? 'btn-primary' : ''}`}
                      disabled={!editable}
                      onClick={() => togglePrepared(sp.slug)}
                    >
                      {isPrep ? 'Подготовлено' : '+ Подготовить'}
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${isBook ? 'btn-gold' : ''}`}
                      disabled={!editable}
                      onClick={() => toggleBook(sp.slug)}
                    >
                      {isBook ? 'В книге' : '+ Книга'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {editable && (
          <div className="sheet-inline-add" style={{ borderTop: '1px solid var(--border-color)', paddingTop: '10px' }}>
            <input
              type="text"
              className="input"
              placeholder="Своё homebrew-заклинание..."
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
            />
            <select
              className="input"
              style={{ width: '100px' }}
              value={customLevel}
              onChange={(e) => setCustomLevel(e.target.value)}
            >
              <option value="0">Заговор</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((lvl) => (
                <option key={lvl} value={String(lvl)}>
                  {lvl} ур.
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!customName.trim()}
              onClick={addCustomSpell}
            >
              <Plus size={14} />
              Своё
            </button>
          </div>
        )}
      </div>
    </>
  );
}

/* ============================================================================
   8. FEAT PICKER MODAL
   ============================================================================ */
function FeatPickerModalBody({
  editable,
  updateChar,
  onClose
}: {
  editable: boolean;
  updateChar: SheetModalsProps['updateChar'];
  onClose: () => void;
}) {
  const showToast = useUiStore((s) => s.showToast);
  const [search, setSearch] = useState('');

  const featsQuery = useQuery({
    queryKey: ['compendium', 'feats', 'picker', search],
    queryFn: () =>
      apiFetch<FeatsListResponse>(
        `/api/compendium/feats${buildQueryString({
          q: search.trim() || undefined,
          limit: 40
        })}`
      ),
    staleTime: 60_000
  });

  const appendFeat = (name: string, desc: string) => {
    if (!editable) return;
    updateChar(
      (c) => {
        const curDoc = c.lss.data.text?.feats?.value?.data ?? makeSimpleDoc('').value.data;
        const cleanDesc = desc.trim();
        const extra = [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: name, marks: [{ type: 'bold' }] }]
          },
          ...(cleanDesc
            ? [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: cleanDesc }]
                }
              ]
            : [])
        ];
        setTextBlockDoc(c, 'feats', {
          type: 'doc',
          content: [...(curDoc.content ?? []), ...extra]
        });
      },
      { immediate: true }
    );
    showToast(`Черта «${name}» добавлена в лист`);
  };

  return (
    <>
      <div className="modal-header">
        <h2 className="modal-title">
          <Sparkles size={20} />
          Добавить черту из справочника
        </h2>
        <button type="button" className="btn-icon" onClick={onClose} aria-label="Закрыть">
          <X size={18} />
        </button>
      </div>

      <div className="sheet-modal-stack">
        <div className="sheet-search-box">
          <Search size={15} />
          <input
            type="text"
            className="input"
            placeholder="Поиск черты..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="sheet-list-scroll">
          {featsQuery.isLoading ? (
            <div className="sheet-muted">Загрузка черт...</div>
          ) : (featsQuery.data?.items ?? []).length === 0 ? (
            <div className="sheet-muted">Черты не найдены.</div>
          ) : (
            (featsQuery.data?.items ?? []).map((f) => {
              const desc = String(f.data?.desc ?? f.data?.description ?? '');
              const metaSub = String(f.data?.source ?? f.data?.category ?? '');
              return (
                <div key={f.slug} className="sheet-picker-row">
                  <div className="sheet-picker-name">
                    <strong>{f.name}</strong>
                    {metaSub && <small>{metaSub}</small>}
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!editable}
                    onClick={() => appendFeat(f.name, desc)}
                  >
                    <Plus size={14} />
                    В лист
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </>
  );
}

/* ============================================================================
   9. RICH BLOCK EDITOR MODAL (TipTap Toolbar + Widgets)
   ============================================================================ */
function RichBlockModalBody({
  char,
  derived,
  blockKey,
  editable,
  spellIndex,
  updateChar,
  onRoll,
  onClose
}: {
  char: CharacterRecord;
  derived: DerivedSheet;
  blockKey: string;
  editable: boolean;
  spellIndex: SpellIndex;
  updateChar: SheetModalsProps['updateChar'];
  onRoll: (formula: string, label?: string) => void;
  onClose: () => void;
}) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const [formulaInput, setFormulaInput] = useState('8+[PROF]+[STR]');
  const [rollerInput, setRollerInput] = useState('1d8+[STR]');
  const [selectedResId, setSelectedResId] = useState('');

  const meta = TEXT_BLOCKS_META[blockKey] ?? { label: blockKey, hint: '' };
  const fontSize = getTextBlockFontSize(char, blockKey, 11);
  const resourceList = Object.values(derived.resources);

  const handleChangeDoc = (doc: TiptapDoc) => {
    if (!editable) return;
    updateChar((c) => {
      setTextBlockDoc(c, blockKey, doc);
    });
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

  const insertSpoiler = () => {
    if (!editor || !editable) return;
    editor
      .chain()
      .focus()
      .insertContent({
        type: 'spoiler',
        content: [
          { type: 'spoilerSummary', content: [{ type: 'text', text: 'Подробнее' }] },
          { type: 'spoilerContent', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Описание...' }] }] }
        ]
      })
      .run();
  };

  const insertFormula = () => {
    if (!editor || !editable || !formulaInput.trim()) return;
    editor
      .chain()
      .focus()
      .insertContent({ type: 'formula', attrs: { formula: formulaInput.trim() } })
      .run();
  };

  const insertRoller = () => {
    if (!editor || !editable || !rollerInput.trim()) return;
    editor
      .chain()
      .focus()
      .insertContent({ type: 'roller', attrs: { dice: rollerInput.trim() } })
      .run();
  };

  const insertResource = () => {
    const rid = selectedResId || resourceList[0]?.id;
    if (!editor || !editable || !rid) return;
    editor
      .chain()
      .focus()
      .insertContent({ type: 'resource', attrs: { id: rid } })
      .run();
  };

  return (
    <>
      <div className="modal-header">
        <h2 className="modal-title">{meta.label}</h2>
        <button type="button" className="btn-icon" onClick={onClose} aria-label="Закрыть">
          <X size={18} />
        </button>
      </div>

      <div className="sheet-modal-stack">
        {editable && (
          <div className="sheet-rt-toolbar">
            <button
              type="button"
              className={`btn btn-sm ${editor?.isActive('bold') ? 'btn-primary' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor?.chain().focus().toggleBold().run()}
              title="Жирный"
            >
              <Bold size={14} />
            </button>
            <button
              type="button"
              className={`btn btn-sm ${editor?.isActive('italic') ? 'btn-primary' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor?.chain().focus().toggleItalic().run()}
              title="Курсив"
            >
              <Italic size={14} />
            </button>
            <button
              type="button"
              className={`btn btn-sm ${editor?.isActive('underline') ? 'btn-primary' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor?.chain().focus().toggleUnderline().run()}
              title="Подчёркнутый"
            >
              <UnderlineIcon size={14} />
            </button>
            <button
              type="button"
              className={`btn btn-sm ${editor?.isActive('bulletList') ? 'btn-primary' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
              title="Список"
            >
              <List size={14} />
            </button>
            <button
              type="button"
              className={`btn btn-sm ${editor?.isActive('taskList') ? 'btn-primary' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor?.chain().focus().toggleTaskList().run()}
              title="Чек-лист"
            >
              <CheckSquare size={14} />
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onMouseDown={(e) => e.preventDefault()}
              onClick={insertSpoiler}
              title="Вставить спойлер"
            >
              <ChevronDown size={14} />
              Спойлер
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor?.chain().focus().insertContent({ type: 'divider' }).run()}
              title="Разделитель"
            >
              <Minus size={14} />
            </button>
            <div style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <span className="sheet-muted">Шрифт A4: {fontSize}px</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => updateChar((c) => setTextBlockFontSize(c, blockKey, fontSize - 1))}
              >
                -
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => updateChar((c) => setTextBlockFontSize(c, blockKey, fontSize + 1))}
              >
                +
              </button>
            </div>
          </div>
        )}

        {editable && (
          <div className="sheet-rt-inserts">
            <div className="sheet-inline-add">
              <input
                type="text"
                className="input"
                value={formulaInput}
                onChange={(e) => setFormulaInput(e.target.value)}
                placeholder="8+[PROF]+[INT]"
              />
              <button type="button" className="btn btn-sm" onClick={insertFormula}>
                <Calculator size={13} />
                Формула
              </button>
            </div>
            <div className="sheet-inline-add">
              <input
                type="text"
                className="input"
                value={rollerInput}
                onChange={(e) => setRollerInput(e.target.value)}
                placeholder="2d6+[STR]"
              />
              <button type="button" className="btn btn-sm" onClick={insertRoller}>
                <Dices size={13} />
                Бросок
              </button>
            </div>
            {resourceList.length > 0 && (
              <div className="sheet-inline-add">
                <select
                  className="input"
                  value={selectedResId || resourceList[0]?.id || ''}
                  onChange={(e) => setSelectedResId(e.target.value)}
                >
                  {resourceList.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name || r.id}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn btn-sm" onClick={insertResource}>
                  <Plus size={13} />
                  Ресурс
                </button>
              </div>
            )}
          </div>
        )}

        <div className="sheet-rt-editor-surface">
          <LssRichEditor
            value={char.lss.data.text?.[blockKey]}
            onChange={handleChangeDoc}
            derived={derived}
            spellIndex={spellIndex}
            rollLabelPrefix={meta.label}
            readOnly={!editable}
            fontSize={14}
            onStepResource={handleStepRes}
            onRoll={onRoll}
            onEditorReady={setEditor}
          />
        </div>

        <div className="sheet-modal-actions">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Готово
          </button>
        </div>
      </div>
    </>
  );
}

/* ============================================================================
   10. IMPORT / EXPORT LSS v2 JSON MODAL
   ============================================================================ */
function ImportExportModalBody({
  char,
  editable,
  onImportJson,
  onExportJson,
  onClose
}: {
  char: CharacterRecord;
  editable: boolean;
  onImportJson: (raw: string, mode: 'replace' | 'new') => Promise<unknown>;
  onExportJson: () => string | null;
  onClose: () => void;
}) {
  const showToast = useUiStore((s) => s.showToast);
  const [rawJson, setRawJson] = useState('');
  const [busy, setBusy] = useState(false);

  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawJson(reader.result);
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const runImport = async (mode: 'replace' | 'new') => {
    if (!rawJson.trim()) return;
    setBusy(true);
    try {
      await onImportJson(rawJson, mode);
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка импорта LSS JSON', 'err');
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = () => {
    const jsonStr = onExportJson();
    if (!jsonStr) return;
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = (char.lss.data.name?.value || 'character')
      .replace(/[^\p{L}\p{N}_-]+/gu, '_')
      .slice(0, 48);
    a.href = url;
    a.download = `${safeName || 'character'}_lss_v2.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Экспортирован файл LSS JSON v2');
  };

  const handleCopy = async () => {
    const jsonStr = onExportJson();
    if (!jsonStr) return;
    try {
      await navigator.clipboard.writeText(jsonStr);
      showToast('LSS JSON скопирован в буфер обмена');
    } catch {
      showToast('Не удалось скопировать в буфер', 'err');
    }
  };

  return (
    <>
      <div className="modal-header">
        <h2 className="modal-title">
          <Upload size={20} />
          Импорт и экспорт Long Story Short JSON (v1 / v2)
        </h2>
        <button type="button" className="btn-icon" onClick={onClose} aria-label="Закрыть">
          <X size={18} />
        </button>
      </div>

      <div className="sheet-modal-stack">
        <div className="sheet-rest-card">
          <div className="sheet-field-label">Экспорт текущего персонажа в формат LSS v2</div>
          <div className="sheet-chip-row">
            <button type="button" className="btn btn-primary btn-sm" onClick={handleDownload}>
              <Download size={14} />
              Скачать .json
            </button>
            <button type="button" className="btn btn-sm" onClick={handleCopy}>
              <Copy size={14} />
              Копировать JSON
            </button>
          </div>
        </div>

        <div className="sheet-rest-card">
          <div className="sheet-field-label">Импорт из longstoryshort.app (.json)</div>
          <input type="file" accept=".json,application/json" onChange={handleFile} />
          <textarea
            className="input"
            rows={7}
            placeholder="Или вставьте сюда содержимое LSS JSON..."
            value={rawJson}
            onChange={(e) => setRawJson(e.target.value)}
          />
          <div className="sheet-chip-row">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy || !rawJson.trim()}
              onClick={() => runImport('new')}
            >
              <Plus size={14} />
              Импортировать как новый лист
            </button>
            {editable && (
              <button
                type="button"
                className="btn btn-gold btn-sm"
                disabled={busy || !rawJson.trim()}
                onClick={() => runImport('replace')}
              >
                <Upload size={14} />
                Заменить текущий лист
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
