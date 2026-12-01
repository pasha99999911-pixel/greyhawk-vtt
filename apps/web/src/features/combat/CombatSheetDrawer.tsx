import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { computeDerived, type DiceLogEntry, type MonsterDto } from '@greyhawk/shared';
import {
  BookOpen,
  Dices,
  ExternalLink,
  Heart,
  Send,
  Shield,
  Sparkles,
  Swords,
  X
} from 'lucide-react';
import { useSpellIndex } from '../../hooks/useSpellIndex';
import { apiFetch } from '../../lib/api';
import { buildQueryString, type MonstersListResponse } from '../../lib/compendiumApi';
import { FormattedDiceText } from '../../lib/formatters';
import { fetchSheetById, isFullSheetDto } from '../../lib/sheetApi';
import { useUiStore } from '../../stores/uiStore';
import {
  ABILITY_DEFS,
  buildD20Formula,
  formatSignedMod,
  parseMonsterSaves,
  parseMonsterSkills,
  SKILL_DEFS,
  type RollMode
} from './combatMath';

export interface CombatantSheetRef {
  id: string;
  name: string;
  isPlayer?: boolean;
  sheetId?: string;
  monsterId?: string;
  ac: number;
  hp: number;
  maxHp: number;
}

interface CombatSheetDrawerProps {
  combatant: CombatantSheetRef | null;
  allCombatants: Array<{ id: string; name: string; isPlayer?: boolean }>;
  rollMode: RollMode;
  secretRoll: boolean;
  onRollModeChange: (mode: RollMode) => void;
  onSecretRollChange: (secret: boolean) => void;
  onRoll: (formula: string, label: string, isDamage?: boolean) => Promise<DiceLogEntry | null>;
  onLogAction: (actor: CombatantSheetRef, actionTitle: string, detail?: string) => void;
  onApplyDamageOrHeal: (
    targetId: string,
    amount: number,
    sign: -1 | 1,
    actorName: string,
    actorIsPlayer: boolean,
    detail?: string
  ) => void;
  onClose: () => void;
}

export function CombatSheetDrawer({
  combatant,
  allCombatants,
  rollMode,
  secretRoll,
  onRollModeChange,
  onSecretRollChange,
  onRoll,
  onLogAction,
  onApplyDamageOrHeal,
  onClose
}: CombatSheetDrawerProps) {
  const { spellIndex } = useSpellIndex();
  const setSpellModalQuery = useUiStore((s) => s.setSpellModalQuery);
  const setActiveTab = useUiStore((s) => s.setActiveTab);

  const [lastRoll, setLastRoll] = useState<{ entry: DiceLogEntry; isDamage: boolean } | null>(null);
  const [applyTargetId, setApplyTargetId] = useState<string>('');
  const [showAllSkills, setShowAllSkills] = useState(false);

  const isPlayer = Boolean(combatant?.isPlayer && combatant?.sheetId);
  const monsterId = !isPlayer ? combatant?.monsterId : undefined;
  const fallbackMonsterName = !isPlayer && !monsterId ? combatant?.name : undefined;

  const monsterByIdQuery = useQuery({
    queryKey: ['compendium', 'monsters', 'combat-sheet', monsterId],
    queryFn: () => apiFetch<{ item: MonsterDto }>(`/api/compendium/monsters/${encodeURIComponent(monsterId!)}`),
    enabled: Boolean(combatant && monsterId),
    staleTime: 60_000
  });

  const monsterByNameQuery = useQuery({
    queryKey: ['compendium', 'monsters', 'combat-sheet-name', fallbackMonsterName],
    queryFn: () =>
      apiFetch<MonstersListResponse>(
        `/api/compendium/monsters${buildQueryString({ q: fallbackMonsterName ?? '', limit: 5 })}`
      ),
    enabled: Boolean(combatant && fallbackMonsterName),
    staleTime: 60_000
  });

  const playerSheetQuery = useQuery({
    queryKey: ['sheets', 'detail', combatant?.sheetId],
    queryFn: () => fetchSheetById(combatant!.sheetId!),
    enabled: Boolean(combatant && isPlayer && combatant.sheetId),
    staleTime: 20_000
  });

  const monster: MonsterDto | null = useMemo(() => {
    if (isPlayer) return null;
    if (monsterByIdQuery.data?.item) return monsterByIdQuery.data.item;
    const found = monsterByNameQuery.data?.items ?? [];
    if (!found.length) return null;
    const exact = found.find((m) => m.name.toLowerCase() === (combatant?.name ?? '').toLowerCase());
    return exact ?? found[0];
  }, [isPlayer, monsterByIdQuery.data, monsterByNameQuery.data, combatant?.name]);

  const playerDerived = useMemo(() => {
    const dto = playerSheetQuery.data;
    if (!isPlayer || !dto || !isFullSheetDto(dto)) return null;
    return {
      dto,
      derived: computeDerived({ lss: dto.lss })
    };
  }, [isPlayer, playerSheetQuery.data]);

  if (!combatant) return null;

  const effectiveTargetId =
    applyTargetId && allCombatants.some((c) => c.id === applyTargetId)
      ? applyTargetId
      : (allCombatants.find((c) => c.id !== combatant.id)?.id ?? combatant.id);

  const triggerRoll = async (formula: string, label: string, isDamage = false) => {
    const entry = await onRoll(formula, label, isDamage);
    if (entry) {
      setLastRoll({ entry, isDamage });
    }
  };

  const isLikelyDamageFormula = (formula: string, label?: string): boolean => {
    const clean = formula.trim().toLowerCase();
    if (/^[12]d20(?:k[hl]1)?(?:[+-]\d+)?$/.test(clean)) return false;
    if (label && /(попадан|атак|спасброс|проверк)/i.test(label)) return false;
    return true;
  };

  const renderMonsterBlocks = (blocks: unknown, sectionTitle: string) => {
    if (!Array.isArray(blocks) || blocks.length === 0) return null;
    return (
      <section style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <h3 className="statblock-section-title">{sectionTitle}</h3>
        {blocks.map((entry, idx) => {
          if (!entry || typeof entry !== 'object') return null;
          const obj = entry as Record<string, unknown>;
          const title = String(obj.name || obj.title || `Способность ${idx + 1}`);
          const text = String(obj.desc || obj.description || obj.text || '');
          return (
            <div
              key={`${title}-${idx}`}
              style={{
                padding: '8px 10px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-surface, rgba(0, 0, 0, 0.14))',
                fontSize: '0.9rem',
                lineHeight: 1.5
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                <strong>{title}</strong>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '2px 8px', fontSize: '0.75rem' }}
                  onClick={() => onLogAction(combatant, title, text.slice(0, 120))}
                  title="Записать использование способности в журнал боя"
                >
                  <Sparkles size={12} />
                  Применить
                </button>
              </div>
              <FormattedDiceText
                text={text}
                labelPrefix={`${combatant.name}: ${title}`}
                spellIndex={spellIndex}
                onRoll={(formula, lbl) => {
                  const finalLabel = lbl || `${combatant.name}: ${title}`;
                  void triggerRoll(formula, finalLabel, isLikelyDamageFormula(formula, finalLabel));
                }}
                onSpellClick={(spellName) => {
                  setSpellModalQuery(spellName);
                  onLogAction(combatant, `Заклинание: ${spellName}`);
                }}
              />
            </div>
          );
        })}
      </section>
    );
  };

  const monsterData = (monster?.data ?? {}) as Record<string, unknown>;
  const monsterStats = (monsterData.stats && typeof monsterData.stats === 'object'
    ? monsterData.stats
    : {}) as Record<string, unknown>;
  const monsterSaves = parseMonsterSaves(monsterData.saves, monsterStats);
  const monsterSkills = parseMonsterSkills(monsterData.skills, monsterStats);
  const proficientMonsterSkills = SKILL_DEFS.filter((sk) => monsterSkills[sk.key]?.proficient);

  const playerSpells: Array<{ name: string; level?: number }> = [];
  if (playerDerived) {
    const rawSpells = (playerDerived.dto.lss.data as unknown as Record<string, unknown>).spells;
    if (Array.isArray(rawSpells)) {
      for (const sp of rawSpells) {
        if (sp && typeof sp === 'object') {
          const obj = sp as Record<string, unknown>;
          const name = String(obj.name ?? obj.title ?? '').trim();
          if (name) {
            playerSpells.push({ name, level: typeof obj.level === 'number' ? obj.level : undefined });
          }
        }
      }
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-dialog"
        style={{ width: 'min(780px, 96vw)', maxHeight: '90vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header" style={{ position: 'sticky', top: 0, zIndex: 2, background: 'var(--bg-card, var(--bg-panel))', paddingBottom: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <BookOpen size={20} style={{ color: 'var(--text-gold)' }} />
            <div>
              <h2 className="modal-title" style={{ margin: 0 }}>{combatant.name}</h2>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {isPlayer ? 'Лист игрока в бою' : `Статблок моба${monster?.cr ? ` • КО ${monster.cr}` : ''}`}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: '4px' }}>
              {([
                { id: 'normal', label: '1d20' },
                { id: 'adv', label: 'Преим.' },
                { id: 'dis', label: 'Помеха' }
              ] as const).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`btn btn-sm ${rollMode === m.id ? 'btn-primary' : ''}`}
                  style={{ padding: '4px 8px', fontSize: '0.76rem' }}
                  onClick={() => onRollModeChange(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <label className="checkbox-row" style={{ fontSize: '0.78rem' }}>
              <input
                type="checkbox"
                checked={secretRoll}
                onChange={(e) => onSecretRollChange(e.target.checked)}
              />
              Скрытый
            </label>
            <button type="button" className="btn-icon" onClick={onClose} aria-label="Закрыть лист">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Last roll quick-apply bar */}
        {lastRoll && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '8px',
              padding: '10px 12px',
              borderRadius: '8px',
              border: '1px solid var(--border-gold)',
              background: 'rgba(212, 168, 83, 0.14)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <Dices size={16} style={{ color: 'var(--text-gold)' }} />
              <strong>{lastRoll.entry.label || lastRoll.entry.formula}:</strong>
              <span className="badge badge-dm" style={{ fontSize: '0.96rem', fontFamily: 'var(--font-mono)' }}>
                {lastRoll.entry.total}
              </span>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                [{lastRoll.entry.rolls.join(', ')}]{lastRoll.entry.modifier ? ` ${formatSignedMod(lastRoll.entry.modifier)}` : ''}
              </span>
            </div>

            {lastRoll.isDamage && lastRoll.entry.total > 0 && allCombatants.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <select
                  className="select"
                  style={{ width: 'auto', padding: '4px 8px', fontSize: '0.8rem' }}
                  value={effectiveTargetId}
                  onChange={(e) => setApplyTargetId(e.target.value)}
                >
                  {allCombatants.map((t) => (
                    <option key={t.id} value={t.id}>
                      Цель: {t.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() =>
                    onApplyDamageOrHeal(
                      effectiveTargetId,
                      lastRoll.entry.total,
                      -1,
                      combatant.name,
                      Boolean(combatant.isPlayer),
                      lastRoll.entry.label || lastRoll.entry.formula
                    )
                  }
                >
                  <Swords size={13} />
                  -{lastRoll.entry.total} ХП
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    onApplyDamageOrHeal(
                      effectiveTargetId,
                      lastRoll.entry.total,
                      1,
                      combatant.name,
                      Boolean(combatant.isPlayer),
                      lastRoll.entry.label || lastRoll.entry.formula
                    )
                  }
                >
                  <Heart size={13} />
                  +{lastRoll.entry.total} ХП
                </button>
              </div>
            )}
          </div>
        )}

        {/* MONSTER SHEET */}
        {!isPlayer && (
          <>
            {(monsterByIdQuery.isLoading || monsterByNameQuery.isLoading) ? (
              <p style={{ color: 'var(--text-muted)' }}>Загрузка статблока...</p>
            ) : !monster ? (
              <p style={{ color: 'var(--text-muted)' }}>
                Статблок для «{combatant.name}» не найден в Бестиарии. Вы всё равно можете бросать кубы в панели трекера боя.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', fontSize: '0.88rem' }}>
                  <span className="badge"><Shield size={13} /> КЗ {String(monsterData.ac ?? combatant.ac)}</span>
                  <span className="badge badge-player"><Heart size={13} /> {combatant.hp} / {combatant.maxHp} ХП</span>
                  <span className="badge">Скорость: {String(monsterData.speed ?? '30 фт.')}</span>
                  {Boolean(monsterData.senses) && <span className="badge">Чувства: {String(monsterData.senses)}</span>}
                </div>

                {(Boolean(monsterData.dr) || Boolean(monsterData.di) || Boolean(monsterData.dv) || Boolean(monsterData.ci)) && (
                  <div style={{ fontSize: '0.84rem', display: 'flex', flexDirection: 'column', gap: '3px', color: 'var(--text-muted)' }}>
                    {Boolean(monsterData.dv) && <div><strong>Уязвимость:</strong> {String(monsterData.dv)}</div>}
                    {Boolean(monsterData.dr) && <div><strong>Сопротивление:</strong> {String(monsterData.dr)}</div>}
                    {Boolean(monsterData.di) && <div><strong>Иммунитет к урону:</strong> {String(monsterData.di)}</div>}
                    {Boolean(monsterData.ci) && <div><strong>Иммунитет к состояниям:</strong> {String(monsterData.ci)}</div>}
                  </div>
                )}

                {/* Abilities + Saving Throws */}
                <div className="statblock-abilities">
                  {ABILITY_DEFS.map((ab) => {
                    const score = Number(monsterStats[ab.key] ?? 10);
                    const mod = Math.floor((score - 10) / 2);
                    const save = monsterSaves[ab.key];
                    return (
                      <div key={ab.key} className="statblock-ability-cell" style={{ gap: '4px' }}>
                        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>{ab.short}</span>
                        <span style={{ fontWeight: 700, fontSize: '1rem' }}>{score}</span>
                        <button
                          type="button"
                          className="dice-roll-btn"
                          title={`Проверка ${ab.full}`}
                          onClick={() => void triggerRoll(buildD20Formula(mod, rollMode), `${combatant.name}: Проверка ${ab.short}`)}
                        >
                          Пров {formatSignedMod(mod)}
                        </button>
                        <button
                          type="button"
                          className="dice-roll-btn"
                          style={save.proficient ? { borderColor: 'var(--text-gold)', fontWeight: 700 } : undefined}
                          title={`Спасбросок ${ab.full}`}
                          onClick={() => void triggerRoll(buildD20Formula(save.bonus, rollMode), `${combatant.name}: Спасбросок ${ab.short}`)}
                        >
                          Спас {formatSignedMod(save.bonus)}
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Skills */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.86rem' }}>Быстрые проверки навыков</strong>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: '2px 8px', fontSize: '0.76rem' }}
                      onClick={() => setShowAllSkills((v) => !v)}
                    >
                      {showAllSkills ? 'Только профильные' : 'Показать все 18 навыков'}
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {(showAllSkills || proficientMonsterSkills.length === 0 ? SKILL_DEFS : proficientMonsterSkills).map((sk) => {
                      const info = monsterSkills[sk.key];
                      return (
                        <button
                          key={sk.key}
                          type="button"
                          className={`btn btn-sm ${info.proficient ? 'btn-gold' : ''}`}
                          style={{ padding: '4px 8px', fontSize: '0.78rem' }}
                          onClick={() => void triggerRoll(buildD20Formula(info.bonus, rollMode), `${combatant.name}: ${sk.label}`)}
                        >
                          {sk.label} {formatSignedMod(info.bonus)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {renderMonsterBlocks(monsterData.traits, 'Способности и заклинания')}
                {renderMonsterBlocks(monsterData.actions, 'Действия')}
                {renderMonsterBlocks(monsterData.bonus_actions, 'Бонусные действия')}
                {renderMonsterBlocks(monsterData.reactions, 'Реакции')}
                {renderMonsterBlocks(monsterData.legendary, 'Легендарные действия')}
              </div>
            )}
          </>
        )}

        {/* PLAYER SHEET */}
        {isPlayer && (
          <>
            {playerSheetQuery.isLoading ? (
              <p style={{ color: 'var(--text-muted)' }}>Загрузка листа персонажа...</p>
            ) : !playerDerived ? (
              <p style={{ color: 'var(--text-muted)' }}>Лист персонажа недоступен.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <span className="badge"><Shield size={13} /> КЗ {playerDerived.derived.ac}</span>
                    <span className="badge badge-player">
                      <Heart size={13} /> {playerDerived.derived.hpCurrent} / {playerDerived.derived.hpMax} ХП
                    </span>
                    <span className="badge">Скорость {playerDerived.derived.speed} фт.</span>
                    <span className="badge">БМ {formatSignedMod(playerDerived.derived.proficiency)}</span>
                    {playerDerived.derived.spellcasting.dc > 0 && (
                      <span className="badge">Сл закл. {playerDerived.derived.spellcasting.dc}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      onClose();
                      setActiveTab('sheet');
                    }}
                  >
                    <ExternalLink size={13} />
                    Полный лист
                  </button>
                </div>

                <div className="statblock-abilities">
                  {ABILITY_DEFS.map((ab) => {
                    const st = playerDerived.derived.stats[ab.key];
                    const sv = playerDerived.derived.saves[ab.key];
                    return (
                      <div key={ab.key} className="statblock-ability-cell" style={{ gap: '4px' }}>
                        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>{ab.short}</span>
                        <span style={{ fontWeight: 700, fontSize: '1rem' }}>{st?.score ?? 10}</span>
                        <button
                          type="button"
                          className="dice-roll-btn"
                          onClick={() => void triggerRoll(buildD20Formula(st?.mod ?? 0, rollMode), `${combatant.name}: Проверка ${ab.short}`)}
                        >
                          Пров {formatSignedMod(st?.mod ?? 0)}
                        </button>
                        <button
                          type="button"
                          className="dice-roll-btn"
                          style={(sv?.profRank ?? 0) > 0 ? { borderColor: 'var(--text-gold)', fontWeight: 700 } : undefined}
                          onClick={() => void triggerRoll(buildD20Formula(sv?.total ?? 0, rollMode), `${combatant.name}: Спасбросок ${ab.short}`)}
                        >
                          Спас {formatSignedMod(sv?.total ?? 0)}
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Player Weapons */}
                {playerDerived.derived.weapons.length > 0 && (
                  <section style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <h3 className="statblock-section-title">Оружие и атаки</h3>
                    {playerDerived.derived.weapons.map((w) => (
                      <div key={w.id} className="shop-item-row" style={{ gap: '8px', flexWrap: 'wrap' }}>
                        <div>
                          <strong>{w.name}</strong>
                          {w.damageType && <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}> • {w.damageType}</span>}
                        </div>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => void triggerRoll(buildD20Formula(w.attackBonus, rollMode), `${combatant.name}: Атака (${w.name})`)}
                          >
                            Атака {formatSignedMod(w.attackBonus)}
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => void triggerRoll(w.damageFormula || '1d4', `${combatant.name}: Урон (${w.name})`, true)}
                          >
                            Урон {w.damageFormula}
                          </button>
                        </div>
                      </div>
                    ))}
                  </section>
                )}

                {/* Player Skills */}
                <section style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <h3 className="statblock-section-title">Навыки</h3>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {SKILL_DEFS.map((sk) => {
                      const info = playerDerived.derived.skills[sk.key];
                      const bonus = info?.total ?? 0;
                      const prof = (info?.profRank ?? 0) > 0;
                      return (
                        <button
                          key={sk.key}
                          type="button"
                          className={`btn btn-sm ${prof ? 'btn-gold' : ''}`}
                          style={{ padding: '4px 8px', fontSize: '0.78rem' }}
                          onClick={() => void triggerRoll(buildD20Formula(bonus, rollMode), `${combatant.name}: ${sk.label}`)}
                        >
                          {sk.label} {formatSignedMod(bonus)}
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Player Spells */}
                {playerSpells.length > 0 && (
                  <section style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <h3 className="statblock-section-title">Заклинания ({playerSpells.length})</h3>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {playerSpells.map((sp, i) => (
                        <button
                          key={`${sp.name}-${i}`}
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            setSpellModalQuery(sp.name);
                            onLogAction(combatant, `Заклинание: ${sp.name}`);
                          }}
                        >
                          <Send size={12} />
                          {sp.name}{sp.level !== undefined ? ` (${sp.level} ур.)` : ''}
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
