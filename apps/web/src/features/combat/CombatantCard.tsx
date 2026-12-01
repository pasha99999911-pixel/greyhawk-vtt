import { useMemo, useState, type FormEvent, type MouseEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { computeDerived, type MonsterDto, type SheetSummary } from '@greyhawk/shared';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Copy,
  Dices,
  Heart,
  Shield,
  Skull,
  Swords,
  Trash2
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { buildQueryString, type MonstersListResponse } from '../../lib/compendiumApi';
import { fetchSheetById, isFullSheetDto } from '../../lib/sheetApi';
import {
  ABILITY_DEFS,
  buildD20Formula,
  calculateAdjustedDamage,
  DAMAGE_TYPES,
  formatSignedMod,
  parseMonsterSaves,
  parseMonsterSkills,
  SKILL_DEFS,
  type DamageDefenses,
  type RollMode
} from './combatMath';

export interface CombatantRecord {
  id: string;
  sheetId?: string;
  monsterId?: string;
  cr?: string;
  name: string;
  hp: number;
  maxHp: number;
  tempHp?: number;
  ac: number;
  initiative: number;
  dexMod?: number;
  isPlayer?: boolean;
  isHorde?: boolean;
  hordeUnits?: number;
  conditions?: string[];
  defenses?: DamageDefenses;
  [key: string]: unknown;
}

export interface ActorOption {
  value: string;
  label: string;
  isPlayer: boolean;
}

interface CombatantCardProps {
  combatant: CombatantRecord;
  isActive: boolean;
  liveSheetSummary?: SheetSummary;
  conditionsList: readonly string[];
  actorOptions: ActorOption[];
  defaultActorName: string;
  rollMode: RollMode;
  onInitiativeChange: (val: number) => void;
  onOpenSheet: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onToggleCondition: (cond: string) => void;
  onRoll: (
    formula: string,
    label: string,
    actor: { id: string; name: string; isPlayer?: boolean },
    isDamage?: boolean
  ) => void;
  onApplyDamageOrHeal: (
    targetId: string,
    amount: number,
    sign: -1 | 1,
    actorName: string,
    actorIsPlayer: boolean,
    detail?: string
  ) => void;
}

export function CombatantCard({
  combatant: c,
  isActive,
  liveSheetSummary,
  conditionsList,
  actorOptions,
  defaultActorName,
  rollMode,
  onInitiativeChange,
  onOpenSheet,
  onDuplicate,
  onDelete,
  onToggleCondition,
  onRoll,
  onApplyDamageOrHeal
}: CombatantCardProps) {
  const [hpInput, setHpInput] = useState('');
  const [actorOverride, setActorOverride] = useState<string>('');
  const [damageTypeId, setDamageTypeId] = useState<string>('none');
  const [isMagical, setIsMagical] = useState(false);
  const [skillsExpanded, setSkillsExpanded] = useState(false);
  const [quickFormula, setQuickFormula] = useState('1d8+3');

  const isPlayerSheet = Boolean(c.isPlayer && c.sheetId);
  const monsterId = !isPlayerSheet ? c.monsterId : undefined;
  const fallbackName = !isPlayerSheet && !monsterId ? c.name : undefined;

  const monsterByIdQuery = useQuery({
    queryKey: ['compendium', 'monsters', 'card', monsterId],
    queryFn: () => apiFetch<{ item: MonsterDto }>(`/api/compendium/monsters/${encodeURIComponent(monsterId!)}`),
    enabled: Boolean(monsterId),
    staleTime: 60_000
  });

  const monsterByNameQuery = useQuery({
    queryKey: ['compendium', 'monsters', 'card-name', fallbackName],
    queryFn: () =>
      apiFetch<MonstersListResponse>(
        `/api/compendium/monsters${buildQueryString({ q: fallbackName ?? '', limit: 5 })}`
      ),
    enabled: Boolean(fallbackName),
    staleTime: 60_000
  });

  const playerSheetQuery = useQuery({
    queryKey: ['sheets', 'detail', c.sheetId],
    queryFn: () => fetchSheetById(c.sheetId!),
    enabled: Boolean(isPlayerSheet && c.sheetId),
    staleTime: 30_000
  });

  const monster: MonsterDto | null = useMemo(() => {
    if (isPlayerSheet) return null;
    if (monsterByIdQuery.data?.item) return monsterByIdQuery.data.item;
    const items = monsterByNameQuery.data?.items ?? [];
    if (!items.length) return null;
    return items.find((m) => m.name.toLowerCase() === c.name.toLowerCase()) ?? items[0];
  }, [isPlayerSheet, monsterByIdQuery.data, monsterByNameQuery.data, c.name]);

  const { savesMap, skillsMap, defenses, crLabel } = useMemo(() => {
    if (isPlayerSheet && playerSheetQuery.data && isFullSheetDto(playerSheetQuery.data)) {
      const derived = computeDerived({ lss: playerSheetQuery.data.lss });
      const saves: Record<string, { bonus: number; proficient: boolean }> = {};
      for (const ab of ABILITY_DEFS) {
        saves[ab.key] = {
          bonus: derived.saves[ab.key]?.total ?? 0,
          proficient: (derived.saves[ab.key]?.profRank ?? 0) > 0
        };
      }
      const skills: Record<string, { bonus: number; proficient: boolean }> = {};
      for (const sk of SKILL_DEFS) {
        skills[sk.key] = {
          bonus: derived.skills[sk.key]?.total ?? 0,
          proficient: (derived.skills[sk.key]?.profRank ?? 0) > 0
        };
      }
      return { savesMap: saves, skillsMap: skills, defenses: c.defenses ?? {}, crLabel: '' };
    }

    if (monster) {
      const d = (monster.data ?? {}) as Record<string, unknown>;
      const stats = (d.stats && typeof d.stats === 'object' ? d.stats : {}) as Record<string, unknown>;
      return {
        savesMap: parseMonsterSaves(d.saves, stats),
        skillsMap: parseMonsterSkills(d.skills, stats),
        defenses: {
          dr: typeof d.dr === 'string' ? d.dr : c.defenses?.dr,
          di: typeof d.di === 'string' ? d.di : c.defenses?.di,
          dv: typeof d.dv === 'string' ? d.dv : c.defenses?.dv,
          ci: typeof d.ci === 'string' ? d.ci : c.defenses?.ci
        },
        crLabel: monster.cr || c.cr || ''
      };
    }

    const fallbackSaves = Object.fromEntries(ABILITY_DEFS.map((a) => [a.key, { bonus: 0, proficient: false }]));
    const fallbackSkills = Object.fromEntries(SKILL_DEFS.map((s) => [s.key, { bonus: 0, proficient: false }]));
    return {
      savesMap: fallbackSaves,
      skillsMap: fallbackSkills,
      defenses: c.defenses ?? {},
      crLabel: c.cr || ''
    };
  }, [isPlayerSheet, playerSheetQuery.data, monster, c.defenses, c.cr]);

  const conds = Array.isArray(c.conditions) ? c.conditions : [];
  const displayHp = liveSheetSummary ? liveSheetSummary.hpCurrent : c.hp;
  const displayMaxHp = liveSheetSummary ? liveSheetSummary.hpMax : c.maxHp;
  const displayTempHp = liveSheetSummary ? liveSheetSummary.hpTemp : (c.tempHp ?? 0);
  const displayAc = liveSheetSummary ? liveSheetSummary.ac : c.ac;
  const hpPct = displayMaxHp > 0 ? Math.max(0, Math.min(100, Math.round((displayHp / displayMaxHp) * 100))) : 0;

  const chosenActorName = actorOverride || defaultActorName;
  const chosenActorOpt = actorOptions.find((o) => o.value === chosenActorName);
  const selectedDamageDef = DAMAGE_TYPES.find((d) => d.id === damageTypeId) ?? DAMAGE_TYPES[0];
  const rawInputNum = Number(hpInput || 0);
  const damagePreview =
    Number.isFinite(rawInputNum) && rawInputNum > 0
      ? calculateAdjustedDamage(rawInputNum, damageTypeId, defenses, isMagical)
      : null;

  const proficientSkills = SKILL_DEFS.filter((sk) => skillsMap[sk.key]?.proficient);
  const hasDefenses = Boolean(defenses.dr || defenses.di || defenses.dv || defenses.ci);

  const resolveClickMode = (e: MouseEvent): RollMode => {
    if (e.shiftKey) return 'adv';
    if (e.altKey) return 'dis';
    return rollMode;
  };

  const handleApplyDamage = () => {
    if (!Number.isFinite(rawInputNum) || rawInputNum <= 0) return;
    const calc = calculateAdjustedDamage(rawInputNum, damageTypeId, defenses, isMagical);
    const detail = calc.note
      ? `${calc.note}${selectedDamageDef.isPhysical && isMagical ? ' (маг.)' : ''}`
      : undefined;
    onApplyDamageOrHeal(
      c.id,
      calc.finalAmount,
      -1,
      chosenActorName,
      Boolean(chosenActorOpt?.isPlayer),
      detail
    );
    setHpInput('');
  };

  const handleApplyHeal = () => {
    if (!Number.isFinite(rawInputNum) || rawInputNum <= 0) return;
    onApplyDamageOrHeal(
      c.id,
      rawInputNum,
      1,
      chosenActorName,
      Boolean(chosenActorOpt?.isPlayer)
    );
    setHpInput('');
  };

  const handleCardDamageRoll = (e: FormEvent) => {
    e.preventDefault();
    if (!quickFormula.trim()) return;
    onRoll(quickFormula.trim(), `${c.name}: Урон`, { id: c.id, name: c.name, isPlayer: c.isPlayer }, true);
  };

  return (
    <div
      className="card"
      style={{
        borderColor: isActive ? 'var(--border-gold)' : 'var(--border-color)',
        boxShadow: isActive ? '0 0 18px rgba(201, 154, 69, 0.25)' : undefined,
        opacity: displayHp <= 0 ? 0.72 : 1,
        display: 'flex',
        flexDirection: 'column',
        gap: '10px'
      }}
    >
      {/* Top Row: Initiative, Name, Badges, AC/HP, Sheet/Dup/Delete */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <input
            type="number"
            className="input"
            style={{ width: '62px', textAlign: 'center', fontWeight: 700, padding: '4px 6px' }}
            value={c.initiative}
            onChange={(e) => onInitiativeChange(Number(e.target.value) || 0)}
            title="Инициатива"
          />
          <strong style={{ fontSize: '1.08rem', color: 'var(--text-main)' }}>{c.name}</strong>
          {c.isPlayer ? (
            <span className="badge badge-player">Игрок</span>
          ) : crLabel ? (
            <span className="badge">КО {crLabel}</span>
          ) : null}
          {c.isHorde && (
            <span className="badge badge-dm">
              <Skull size={12} />
              Орда ({c.hordeUnits ?? 10} юн.)
            </span>
          )}
          {displayHp <= 0 && <span className="badge badge-dm">ПАЛ</span>}
          {isActive && <span className="badge badge-dm">Текущий ход</span>}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <span className="badge">
            <Shield size={13} />
            КЗ {displayAc}
          </span>
          <span className="badge badge-player" style={{ minWidth: '92px', justifyContent: 'center' }}>
            <Heart size={13} />
            {displayHp} / {displayMaxHp} {displayTempHp ? `(+${displayTempHp})` : ''}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: '4px 8px', fontSize: '0.78rem' }}
            onClick={onOpenSheet}
            title="Открыть статблок или лист прямо в трекере боя"
          >
            <BookOpen size={13} />
            {c.isPlayer ? 'Лист' : 'Статблок'}
          </button>
          <button
            type="button"
            className="btn-icon"
            onClick={onDuplicate}
            title="Дублировать участника"
            aria-label="Дублировать участника"
          >
            <Copy size={14} />
          </button>
          <button
            type="button"
            className="btn-icon"
            onClick={onDelete}
            aria-label="Удалить участника"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      {/* HP Bar */}
      <div style={{ height: '6px', borderRadius: '999px', background: 'rgba(128, 128, 128, 0.2)', overflow: 'hidden' }}>
        <div
          style={{
            width: `${hpPct}%`,
            height: '100%',
            background: hpPct > 50 ? '#22c55e' : hpPct > 25 ? '#eab308' : '#ef4444',
            transition: 'width 0.2s ease'
          }}
        />
      </div>

      {/* Defenses summary (Resistances / Immunities / Vulnerabilities) */}
      {hasDefenses && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px',
            fontSize: '0.78rem',
            padding: '5px 8px',
            borderRadius: '6px',
            background: 'var(--bg-surface, rgba(0, 0, 0, 0.14))',
            border: '1px solid var(--border-color)'
          }}
        >
          {defenses.dr && <span><strong>Сопротивление:</strong> {defenses.dr}</span>}
          {defenses.di && <span><strong>Иммунитет (урон):</strong> {defenses.di}</span>}
          {defenses.dv && (
            <span>
              <strong>Уязвимость:</strong>{' '}
              <span style={{ color: '#ef4444', fontWeight: 700 }}>{defenses.dv}</span>
            </span>
          )}
          {defenses.ci && <span><strong>Иммунитет (сост.):</strong> {defenses.ci}</span>}
        </div>
      )}

      {/* Damage & Heal Row with Actor + Damage Type Auto-Calculation */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
        <select
          className="select"
          aria-label={`Кто нанёс урон или похилил ${c.name}`}
          style={{ width: 'auto', maxWidth: '165px', padding: '4px 6px', fontSize: '0.8rem' }}
          value={chosenActorName}
          onChange={(e) => setActorOverride(e.target.value)}
          title="Кто наносит урон или лечит"
        >
          {actorOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              От: {opt.label}
            </option>
          ))}
        </select>

        <select
          className="select"
          aria-label={`Тип урона по ${c.name}`}
          style={{ width: 'auto', padding: '4px 6px', fontSize: '0.8rem' }}
          value={damageTypeId}
          onChange={(e) => setDamageTypeId(e.target.value)}
          title="Тип урона (автоматически учитывает сопротивления, уязвимости и иммунитет)"
        >
          {DAMAGE_TYPES.map((dt) => (
            <option key={dt.id} value={dt.id}>
              Тип: {dt.label}
            </option>
          ))}
        </select>

        {selectedDamageDef.isPhysical && (
          <label className="checkbox-row" style={{ fontSize: '0.78rem' }} title="Магическое оружие / атака (игнорирует сопротивление немагическому урону)">
            <input
              type="checkbox"
              checked={isMagical}
              onChange={(e) => setIsMagical(e.target.checked)}
            />
            Маг.
          </label>
        )}

        <input
          type="number"
          className="input"
          aria-label={`Количество ХП для ${c.name}`}
          style={{ width: '68px', padding: '4px 6px', fontSize: '0.85rem' }}
          placeholder="Урон/Хил"
          value={hpInput}
          onChange={(e) => setHpInput(e.target.value)}
        />

        <button type="button" className="btn btn-danger btn-sm" onClick={handleApplyDamage}>
          -ХП
        </button>
        <button type="button" className="btn btn-sm" onClick={handleApplyHeal}>
          +ХП
        </button>

        {damagePreview && damagePreview.kind !== 'normal' && (
          <span
            className={`badge ${damagePreview.kind === 'vulnerable' ? 'badge-dm' : 'badge-player'}`}
            style={{ fontSize: '0.76rem' }}
          >
            → {damagePreview.finalAmount} ХП ({damagePreview.kind === 'immune' ? 'Иммунитет ×0' : damagePreview.kind === 'resistant' ? 'Сопротивление ÷2' : 'Уязвимость ×2'})
          </span>
        )}
      </div>

      {/* Per-Card Quick Rolls: Saves, Skills, All 18 Skills, Quick Damage Roll (Original-style!) */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
          paddingTop: '8px',
          borderTop: '1px solid var(--border-color)'
        }}
      >
        {/* Saving Throws */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
          <span
            style={{ fontSize: '0.76rem', color: 'var(--text-muted)', minWidth: '58px' }}
            title="Клик — бросок, Shift+клик — преимущество, Alt+клик — помеха"
          >
            Спасы:
          </span>
          {ABILITY_DEFS.map((ab) => {
            const sv = savesMap[ab.key] ?? { bonus: 0, proficient: false };
            return (
              <button
                key={ab.key}
                type="button"
                className={`btn btn-sm ${sv.proficient ? 'btn-gold' : ''}`}
                style={{ padding: '2px 7px', fontSize: '0.76rem' }}
                title={`Спасбросок ${ab.full} (${sv.proficient ? 'владение' : 'базовый'})\nShift+клик — преим., Alt+клик — помеха`}
                onClick={(e) =>
                  onRoll(
                    buildD20Formula(sv.bonus, resolveClickMode(e)),
                    `${c.name}: Спасбросок ${ab.short}`,
                    { id: c.id, name: c.name, isPlayer: c.isPlayer }
                  )
                }
              >
                {ab.short} {formatSignedMod(sv.bonus)}
              </button>
            );
          })}
        </div>

        {/* Skills + All 18 Toggle + Per-Card Damage Dice */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)', minWidth: '58px' }}>Навыки:</span>
          {proficientSkills.length > 0 ? (
            proficientSkills.map((sk) => {
              const info = skillsMap[sk.key];
              return (
                <button
                  key={sk.key}
                  type="button"
                  className="btn btn-gold btn-sm"
                  style={{ padding: '2px 7px', fontSize: '0.76rem' }}
                  title="Клик — бросок, Shift+клик — преим., Alt+клик — помеха"
                  onClick={(e) =>
                    onRoll(
                      buildD20Formula(info.bonus, resolveClickMode(e)),
                      `${c.name}: ${sk.label}`,
                      { id: c.id, name: c.name, isPlayer: c.isPlayer }
                    )
                  }
                >
                  {sk.label} {formatSignedMod(info.bonus)}
                </button>
              );
            })
          ) : (
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>нет профильных</span>
          )}

          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: '2px 7px', fontSize: '0.74rem' }}
            onClick={() => setSkillsExpanded((v) => !v)}
          >
            {skillsExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            {skillsExpanded ? 'Скрыть навыки' : 'Все 18 навыков'}
          </button>

          <form
            onSubmit={handleCardDamageRoll}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', marginLeft: 'auto' }}
          >
            <Dices size={13} style={{ color: 'var(--text-muted)' }} />
            <input
              className="input"
              aria-label={`Формула урона для ${c.name}`}
              style={{ width: '78px', padding: '2px 6px', fontSize: '0.76rem', fontFamily: 'var(--font-mono)' }}
              value={quickFormula}
              onChange={(e) => setQuickFormula(e.target.value)}
              placeholder="1d8+3"
            />
            <button type="submit" className="btn btn-sm" style={{ padding: '2px 8px', fontSize: '0.76rem' }}>
              <Swords size={12} />
              Урон
            </button>
          </form>
        </div>

        {/* Expanded All 18 Skills Grid */}
        {skillsExpanded && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '5px',
              padding: '8px',
              borderRadius: '6px',
              border: '1px solid var(--border-color)',
              background: 'var(--bg-surface, rgba(0, 0, 0, 0.14))'
            }}
          >
            {SKILL_DEFS.map((sk) => {
              const info = skillsMap[sk.key] ?? { bonus: 0, proficient: false };
              return (
                <button
                  key={sk.key}
                  type="button"
                  className={`btn btn-sm ${info.proficient ? 'btn-gold' : ''}`}
                  style={{ padding: '2px 7px', fontSize: '0.74rem' }}
                  onClick={(e) =>
                    onRoll(
                      buildD20Formula(info.bonus, resolveClickMode(e)),
                      `${c.name}: ${sk.label}`,
                      { id: c.id, name: c.name, isPlayer: c.isPlayer }
                    )
                  }
                >
                  {sk.label} {formatSignedMod(info.bonus)}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Conditions Row */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
        <select
          className="select"
          style={{ width: 'auto', fontSize: '0.78rem', padding: '3px 8px' }}
          value=""
          onChange={(e) => {
            if (e.target.value) onToggleCondition(e.target.value);
          }}
        >
          <option value="">+ Состояние</option>
          {conditionsList.map((cond) => (
            <option key={cond} value={cond}>{cond}</option>
          ))}
        </select>
        {conds.map((cond) => (
          <button
            key={cond}
            type="button"
            className="badge badge-dm"
            style={{ cursor: 'pointer' }}
            onClick={() => onToggleCondition(cond)}
          >
            {cond} ×
          </button>
        ))}
      </div>
    </div>
  );
}
