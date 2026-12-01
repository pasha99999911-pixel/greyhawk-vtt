import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cloneDeep,
  type CombatLogEntry,
  type CombatStateDto,
  type DiceLogEntry,
  type MonsterDto,
  type SheetSummary,
  type WorldStateDto
} from '@greyhawk/shared';
import {
  ArrowUpDown,
  BarChart3,
  ChevronRight,
  Dices,
  Plus,
  RotateCcw,
  ScrollText,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  UserPlus,
  Users
} from 'lucide-react';
import { useEffectiveViewer } from '../../hooks/useAuth';
import { apiFetch } from '../../lib/api';
import { buildQueryString, rollDiceViaApi, type MonstersListResponse } from '../../lib/compendiumApi';
import { fetchSheetById, isFullSheetDto, saveSheetApi } from '../../lib/sheetApi';
import { useUiStore } from '../../stores/uiStore';
import { PartySheetsManagerModal } from '../sheet/PartySheetsManagerModal';
import {
  abilityMod,
  aggregateCombatStats,
  calculateAdjustedDamage,
  DAMAGE_TYPES,
  formatSignedMod,
  sortCombatants,
  sortCombatStats,
  type CombatantSortMode,
  type CombatStatsSortMode,
  type RollMode
} from './combatMath';
import { CombatantCard, type CombatantRecord } from './CombatantCard';
import { CombatSheetDrawer, type CombatantSheetRef } from './CombatSheetDrawer';

const CONDITIONS = [
  'Ослеплён',
  'Очарован',
  'Оглушён',
  'Испуган',
  'Захвачен',
  'Недееспособен',
  'Невидим',
  'Парализован',
  'Окаменел',
  'Отравлен',
  'Ничком',
  'Опутан',
  'Ошеломлён',
  'Без сознания'
] as const;

interface PartySheetRow {
  id: string;
  summary: SheetSummary;
}

export function CombatTrackerView() {
  const { isDm } = useEffectiveViewer();
  const queryClient = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);
  const setDmScreenOpen = useUiStore((s) => s.setDmScreenOpen);

  const [activeView, setActiveView] = useState<'field' | 'log'>('field');
  const [monsterSearch, setMonsterSearch] = useState('');
  const [partyModalOpen, setPartyModalOpen] = useState(false);

  // Sorting & filtering
  const [combatantSort, setCombatantSort] = useState<CombatantSortMode>('initiative');
  const [statsSort, setStatsSort] = useState<CombatStatsSortMode>('damage');
  const [logTypeFilter, setLogTypeFilter] = useState<'all' | 'damage' | 'heal' | 'action'>('all');
  const [logActorFilter, setLogActorFilter] = useState<string>('');
  const [logNewestFirst, setLogNewestFirst] = useState(true);

  // Global roll mode + last roll quick-apply bar
  const [rollMode, setRollMode] = useState<RollMode>('normal');
  const [secretRoll, setSecretRoll] = useState(false);
  const [lastRoll, setLastRoll] = useState<{
    entry: DiceLogEntry;
    actorName: string;
    actorIsPlayer: boolean;
    isDamage: boolean;
  } | null>(null);
  const [quickApplyTargetId, setQuickApplyTargetId] = useState<string>('');
  const [quickApplyDamageType, setQuickApplyDamageType] = useState<string>('none');

  // Embedded Sheet/Statblock drawer
  const [openedSheetCombatantId, setOpenedSheetCombatantId] = useState<string | null>(null);

  const combatQuery = useQuery({
    queryKey: ['combat'],
    queryFn: () => apiFetch<{ combat: CombatStateDto }>('/api/combat'),
    staleTime: 10_000
  });

  const worldQuery = useQuery({
    queryKey: ['world'],
    queryFn: () => apiFetch<{ world: WorldStateDto }>('/api/world'),
    enabled: isDm,
    staleTime: 20_000
  });

  const monstersQuery = useQuery({
    queryKey: ['compendium', 'monsters', 'combat-picker', monsterSearch],
    queryFn: () =>
      apiFetch<MonstersListResponse>(
        `/api/compendium/monsters${buildQueryString({ q: monsterSearch.trim(), limit: 15 })}`
      ),
    enabled: isDm && monsterSearch.trim().length >= 2,
    staleTime: 30_000
  });

  const partySheetsQuery = useQuery({
    queryKey: ['sheets', 'party'],
    queryFn: () => apiFetch<{ sheets: PartySheetRow[] }>('/api/sheets/party'),
    enabled: isDm,
    staleTime: 30_000
  });

  const patchCombatMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<{ ok: boolean; combat: CombatStateDto }>('/api/combat', {
        method: 'PATCH',
        body: JSON.stringify(payload)
      }),
    onSuccess: (res) => {
      queryClient.setQueryData(['combat'], { combat: res.combat });
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'Ошибка обновления боя', 'err')
  });

  const combat = combatQuery.data?.combat;
  const combatants = (Array.isArray(combat?.combatants) ? combat.combatants : []) as CombatantRecord[];
  const combatLog = (Array.isArray(combat?.combatLog) ? combat.combatLog : []) as CombatLogEntry[];
  const round = combat?.round ?? 1;
  const activeTurnIdx = combat?.activeTurnIdx ?? 0;

  const partySheets = partySheetsQuery.data?.sheets ?? [];
  const partyBySheetId = useMemo(() => new Map(partySheets.map((sh) => [sh.id, sh])), [partySheets]);

  const initiativeOrder = useMemo(
    () => sortCombatants(combatants, 'initiative'),
    [combatants]
  );

  const activeTurnCombatant = initiativeOrder[activeTurnIdx] ?? initiativeOrder[0] ?? null;

  const displayedCombatants = useMemo(
    () =>
      sortCombatants(combatants, combatantSort, (c) => {
        const live = c.sheetId ? partyBySheetId.get(c.sheetId) : undefined;
        return {
          hp: live ? live.summary.hpCurrent : c.hp,
          maxHp: live ? live.summary.hpMax : c.maxHp,
          ac: live ? live.summary.ac : c.ac
        };
      }),
    [combatants, combatantSort, partyBySheetId]
  );

  const actorOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string; isPlayer: boolean }> = [];
    const seen = new Set<string>();

    for (const sh of partySheets) {
      const name = (sh.summary.name || 'Герой').trim();
      if (!seen.has(name)) {
        seen.add(name);
        opts.push({ value: name, label: `${name} (Игрок)`, isPlayer: true });
      }
    }
    for (const c of combatants) {
      const name = c.name.trim();
      if (!seen.has(name)) {
        seen.add(name);
        opts.push({ value: name, label: c.isPlayer ? `${name} (Игрок)` : name, isPlayer: Boolean(c.isPlayer) });
      }
    }
    opts.push({ value: 'Окружение / Ловушка', label: 'Окружение / Ловушка', isPlayer: false });
    return opts;
  }, [partySheets, combatants]);

  const combatStats = useMemo(
    () => sortCombatStats(aggregateCombatStats(combatLog), statsSort),
    [combatLog, statsSort]
  );

  const filteredLog = useMemo(() => {
    const list = combatLog.filter((entry) => {
      if (logTypeFilter === 'damage' && entry.type !== 'damage') return false;
      if (logTypeFilter === 'heal' && entry.type !== 'heal') return false;
      if (logTypeFilter === 'action' && entry.type !== 'action' && entry.type !== 'roll') return false;
      if (logActorFilter && entry.actorName !== logActorFilter && entry.targetName !== logActorFilter) return false;
      return true;
    });
    return logNewestFirst ? list : [...list].reverse();
  }, [combatLog, logTypeFilter, logActorFilter, logNewestFirst]);

  const syncCalendarRound = async () => {
    const world = worldQuery.data?.world;
    if (!world?.syncRoundTime) return;
    const totalSec = world.extraSeconds + 6;
    const addMin = Math.floor(totalSec / 60);
    const nextSec = totalSec % 60;
    try {
      await apiFetch('/api/world', {
        method: 'PATCH',
        body: JSON.stringify({
          currentMinute: world.currentMinute + addMin,
          extraSeconds: nextSec
        })
      });
      void queryClient.invalidateQueries({ queryKey: ['world'] });
    } catch {
      // ignore calendar sync error
    }
  };

  if (!isDm) {
    return (
      <div className="card">
        <p>Трекер боя доступен только Мастеру.</p>
      </div>
    );
  }

  const saveCombatState = (
    nextList: CombatantRecord[],
    nextRound = round,
    nextTurn = activeTurnIdx,
    nextLog?: CombatLogEntry[]
  ) => {
    const payload: Record<string, unknown> = {
      combatants: nextList,
      round: nextRound,
      activeTurnIdx: nextTurn
    };
    if (nextLog !== undefined) {
      payload.combatLog = nextLog;
    }
    patchCombatMutation.mutate(payload);
  };

  const appendLogEntry = (entry: Omit<CombatLogEntry, 'id' | 'round' | 'createdAt'>) => {
    const fullEntry: CombatLogEntry = {
      ...entry,
      id: `clog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      round,
      createdAt: new Date().toISOString()
    };
    patchCombatMutation.mutate({
      combatLog: [fullEntry, ...combatLog].slice(0, 500)
    });
  };

  const handleNextTurn = async () => {
    if (initiativeOrder.length === 0) return;
    let nextIdx = activeTurnIdx + 1;
    let nextRound = round;
    if (nextIdx >= initiativeOrder.length) {
      nextIdx = 0;
      nextRound += 1;
      await syncCalendarRound();
    }
    saveCombatState(initiativeOrder, nextRound, nextIdx);
  };

  const handleRollMonsterInitiatives = () => {
    const next = combatants.map((c) => {
      if (c.isPlayer) return c;
      const mod = typeof c.dexMod === 'number' ? c.dexMod : 0;
      return { ...c, initiative: Math.floor(Math.random() * 20) + 1 + mod };
    });
    saveCombatState(next, round, 0);
    showToast('Инициатива мобов переброшена');
  };

  const handleResetCombat = () => {
    patchCombatMutation.mutate({ round: 1, activeTurnIdx: 0, combatants: [], combatLog: [] });
    setOpenedSheetCombatantId(null);
    setLastRoll(null);
    showToast('Бой и журнал очищены');
  };

  const addMonster = (m: MonsterDto) => {
    const hpVal = Number(m.data.hp) || 10;
    const acVal = Number(m.data.ac) || 10;
    const dexMod =
      m.data.stats && typeof m.data.stats === 'object'
        ? abilityMod((m.data.stats as Record<string, unknown>).dex ?? 10)
        : 0;
    const initRoll = Math.floor(Math.random() * 20) + 1 + dexMod;
    const item: CombatantRecord = {
      id: `cmb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      monsterId: m.id,
      cr: m.cr,
      name: m.name,
      hp: hpVal,
      maxHp: hpVal,
      tempHp: 0,
      ac: acVal,
      initiative: initRoll,
      dexMod,
      isPlayer: false,
      isHorde: m.isHorde,
      hordeUnits: m.isHorde ? 10 : undefined,
      conditions: [],
      defenses: {
        dr: typeof m.data.dr === 'string' ? m.data.dr : undefined,
        di: typeof m.data.di === 'string' ? m.data.di : undefined,
        dv: typeof m.data.dv === 'string' ? m.data.dv : undefined,
        ci: typeof m.data.ci === 'string' ? m.data.ci : undefined
      }
    };
    saveCombatState([...combatants, item]);
    showToast(`Добавлен: ${m.name} (иниц. ${initRoll})`);
  };

  const addPlayerSheet = (sheet: PartySheetRow) => {
    const s = sheet.summary;
    const initRoll = Math.floor(Math.random() * 20) + 1 + (s.initiative || 0);
    const item: CombatantRecord = {
      id: `cmb_pl_${sheet.id}_${Date.now()}`,
      sheetId: sheet.id,
      name: s.name || 'Герой',
      hp: s.hpCurrent ?? s.hpMax ?? 10,
      maxHp: s.hpMax ?? 10,
      tempHp: s.hpTemp ?? 0,
      ac: s.ac ?? 10,
      initiative: initRoll,
      isPlayer: true,
      conditions: []
    };
    saveCombatState([...combatants, item]);
    showToast(`Игрок добавлен: ${item.name} (иниц. ${initRoll})`);
  };

  const duplicateCombatant = (source: CombatantRecord) => {
    const copy: CombatantRecord = {
      ...source,
      id: `cmb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${source.name} #${combatants.filter((x) => x.name.startsWith(source.name)).length + 1}`,
      hp: source.maxHp,
      tempHp: 0,
      conditions: []
    };
    saveCombatState([...combatants, copy]);
    showToast(`Дублирован: ${copy.name}`);
  };

  const syncHpToLinkedSheet = async (sheetId: string, nextHp: number, nextTemp: number) => {
    try {
      const dto = await fetchSheetById(sheetId);
      if (!isFullSheetDto(dto)) return;
      const nextLss = cloneDeep(dto.lss);
      nextLss.data.vitality['hp-current'] = { value: nextHp };
      nextLss.data.vitality['hp-temp'] = { value: nextTemp };
      nextLss.data.vitality.isDying = nextHp === 0;
      await saveSheetApi(sheetId, { lss: nextLss });
      void queryClient.invalidateQueries({ queryKey: ['sheets'] });
    } catch {
      // ignore sync error if sheet was deleted
    }
  };

  const applyDamageOrHeal = (
    targetId: string,
    amount: number,
    sign: -1 | 1,
    actorName: string,
    actorIsPlayer: boolean,
    detail?: string
  ) => {
    if (!Number.isFinite(amount) || amount < 0) return;

    let linkedSync: { sheetId: string; hp: number; tempHp: number } | null = null;
    let targetName = '';
    let effectiveAmount = amount;

    const next = combatants.map((c) => {
      if (c.id !== targetId) return c;
      targetName = c.name;
      const liveSheet = c.sheetId ? partyBySheetId.get(c.sheetId) : undefined;
      const baseHp = liveSheet ? liveSheet.summary.hpCurrent : c.hp;
      const baseMax = liveSheet ? liveSheet.summary.hpMax : c.maxHp;
      const baseTemp = liveSheet ? liveSheet.summary.hpTemp : (c.tempHp ?? 0);

      let nextHp = baseHp;
      let nextTemp = baseTemp;

      if (sign < 0) {
        let rem = amount;
        if (nextTemp > 0) {
          const absorbed = Math.min(nextTemp, rem);
          nextTemp -= absorbed;
          rem -= absorbed;
        }
        nextHp = Math.max(0, baseHp - rem);
        effectiveAmount = (baseTemp - nextTemp) + (baseHp - nextHp);
      } else {
        nextHp = Math.min(baseMax, baseHp + amount);
        effectiveAmount = nextHp - baseHp;
      }

      if (c.sheetId) {
        linkedSync = { sheetId: c.sheetId, hp: nextHp, tempHp: nextTemp };
      }

      return { ...c, hp: nextHp, maxHp: baseMax, tempHp: nextTemp };
    });

    if (!targetName) return;

    const logEntry: CombatLogEntry = {
      id: `clog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      round,
      type: sign < 0 ? 'damage' : 'heal',
      actorName: actorName.trim() || 'Мастер',
      actorIsPlayer,
      targetId,
      targetName,
      amount,
      effectiveAmount,
      detail,
      createdAt: new Date().toISOString()
    };

    saveCombatState(next, round, activeTurnIdx, [logEntry, ...combatLog].slice(0, 500));
    showToast(
      sign < 0
        ? `${actorName} → ${targetName}: -${amount} ХП${detail ? ` (${detail})` : ''}`
        : `${actorName} → ${targetName}: +${amount} ХП${detail ? ` (${detail})` : ''}`
    );

    if (linkedSync) {
      const { sheetId, hp, tempHp } = linkedSync as { sheetId: string; hp: number; tempHp: number };
      void syncHpToLinkedSheet(sheetId, hp, tempHp);
    }
  };

  const toggleCondition = (id: string, cond: string) => {
    const next = combatants.map((c) => {
      if (c.id !== id) return c;
      const cur = Array.isArray(c.conditions) ? c.conditions : [];
      const exists = cur.includes(cond);
      return { ...c, conditions: exists ? cur.filter((x) => x !== cond) : [...cur, cond] };
    });
    saveCombatState(next);
  };

  const performCombatRoll = async (
    formula: string,
    label: string,
    actor?: { id: string; name: string; isPlayer?: boolean },
    isDamage = false
  ): Promise<DiceLogEntry | null> => {
    try {
      const entry = await rollDiceViaApi(formula, label, secretRoll);
      const actorName = actor?.name || activeTurnCombatant?.name || 'Мастер';
      const actorIsPlayer = Boolean(actor?.isPlayer ?? activeTurnCombatant?.isPlayer);
      setLastRoll({ entry, actorName, actorIsPlayer, isDamage });
      showToast(`${entry.label || entry.formula}: ${entry.total} [${entry.rolls.join(', ')}]`);
      appendLogEntry({
        type: 'roll',
        actorId: actor?.id ?? activeTurnCombatant?.id ?? null,
        actorName,
        actorIsPlayer,
        amount: entry.total,
        detail: `${label} (${entry.formula}) = ${entry.total} [${entry.rolls.join(', ')}]`
      });
      void queryClient.invalidateQueries({ queryKey: ['combat'] });
      return entry;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка броска', 'err');
      return null;
    }
  };

  const openedCombatantRaw = openedSheetCombatantId
    ? combatants.find((c) => c.id === openedSheetCombatantId) ?? null
    : null;
  const openedSheetRef: CombatantSheetRef | null = openedCombatantRaw
    ? (() => {
        const live = openedCombatantRaw.sheetId ? partyBySheetId.get(openedCombatantRaw.sheetId) : undefined;
        return {
          id: openedCombatantRaw.id,
          name: openedCombatantRaw.name,
          isPlayer: openedCombatantRaw.isPlayer,
          sheetId: openedCombatantRaw.sheetId,
          monsterId: openedCombatantRaw.monsterId,
          ac: live ? live.summary.ac : openedCombatantRaw.ac,
          hp: live ? live.summary.hpCurrent : openedCombatantRaw.hp,
          maxHp: live ? live.summary.hpMax : openedCombatantRaw.maxHp
        };
      })()
    : null;

  const quickMonsters = monstersQuery.data?.items ?? [];
  const defaultActorName = activeTurnCombatant?.name || actorOptions[0]?.value || 'Мастер';
  const effectiveQuickTarget =
    (quickApplyTargetId ? combatants.find((c) => c.id === quickApplyTargetId) : null) ??
    combatants.find((c) => c.name !== lastRoll?.actorName) ??
    combatants[0] ??
    null;

  const quickApplyCalc =
    lastRoll && effectiveQuickTarget
      ? calculateAdjustedDamage(lastRoll.entry.total, quickApplyDamageType, effectiveQuickTarget.defenses, false)
      : null;

  const maxStatDamage = Math.max(1, ...combatStats.map((s) => s.damageDealt));
  const maxStatHeal = Math.max(1, ...combatStats.map((s) => s.healingDone));
  const totalDamageCount = combatLog.filter((e) => e.type === 'damage').length;
  const totalHealCount = combatLog.filter((e) => e.type === 'heal').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* Header & Turn Controls */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Swords size={22} style={{ color: 'var(--text-crimson)' }} />
            <div>
              <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.35rem', color: 'var(--text-main)' }}>
                Трекер боя — Раунд {round}
              </h1>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                Участников: {combatants.length}
                {activeTurnCombatant ? ` • Ходит: ${activeTurnCombatant.name}` : ''}
                {worldQuery.data?.world.syncRoundTime ? ' • +6 сек/раунд' : ''}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-gold btn-sm" onClick={() => setDmScreenOpen(true)}>
              <Shield size={15} />
              Ширма Мастера
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setPartyModalOpen(true)}>
              <Users size={15} />
              Листы партии
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleRollMonsterInitiatives}
              disabled={!combatants.some((c) => !c.isPlayer)}
              title="Перебросить инициативу всем мобам"
            >
              <Dices size={15} />
              Иниц. мобам
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleNextTurn}
              disabled={initiativeOrder.length === 0 || patchCombatMutation.isPending}
            >
              <ChevronRight size={16} />
              Следующий ход
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={handleResetCombat}>
              <RotateCcw size={15} />
              Сбросить бой
            </button>
          </div>
        </div>

        {/* Sub-navigation + Roll Mode + Combatant Sorting */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', paddingTop: '8px', borderTop: '1px solid var(--border-color)' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn btn-sm ${activeView === 'field' ? 'btn-primary' : ''}`}
              onClick={() => setActiveView('field')}
            >
              <Swords size={14} />
              Поле боя ({combatants.length})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${activeView === 'log' ? 'btn-primary' : ''}`}
              onClick={() => setActiveView('log')}
            >
              <BarChart3 size={14} />
              Журнал боя и Статистика ({combatLog.length})
            </button>
          </div>

          {activeView === 'field' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                {([
                  { id: 'normal', label: '1d20' },
                  { id: 'adv', label: 'Преим.' },
                  { id: 'dis', label: 'Помеха' }
                ] as const).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`btn btn-sm ${rollMode === m.id ? 'btn-primary' : ''}`}
                    style={{ padding: '3px 7px', fontSize: '0.76rem' }}
                    onClick={() => setRollMode(m.id)}
                  >
                    {m.label}
                  </button>
                ))}
                <label className="checkbox-row" style={{ fontSize: '0.78rem', marginLeft: '4px' }}>
                  <input
                    type="checkbox"
                    checked={secretRoll}
                    onChange={(e) => setSecretRoll(e.target.checked)}
                  />
                  Скрытый
                </label>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <ArrowUpDown size={14} style={{ color: 'var(--text-muted)' }} />
                <select
                  className="select"
                  aria-label="Сортировка участников боя"
                  style={{ width: 'auto', padding: '4px 8px', fontSize: '0.82rem' }}
                  value={combatantSort}
                  onChange={(e) => setCombatantSort(e.target.value as CombatantSortMode)}
                >
                  <option value="initiative">Сортировка: Инициатива ↓</option>
                  <option value="hp-asc">Сортировка: ХП ↑ (раненые сверху)</option>
                  <option value="hp-desc">Сортировка: ХП ↓</option>
                  <option value="ac-desc">Сортировка: КЗ ↓</option>
                  <option value="players-first">Сортировка: Игроки сначала</option>
                  <option value="monsters-first">Сортировка: Мобы сначала</option>
                  <option value="name">Сортировка: Имя А–Я</option>
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Last Roll Quick-Apply Banner */}
        {lastRoll && activeView === 'field' && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '8px',
              padding: '8px 10px',
              borderRadius: '8px',
              border: '1px solid var(--border-gold)',
              background: 'rgba(212, 168, 83, 0.12)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '0.88rem' }}>
              <Dices size={15} style={{ color: 'var(--text-gold)' }} />
              <strong>{lastRoll.entry.label || lastRoll.entry.formula}:</strong>
              <span className="badge badge-dm" style={{ fontSize: '0.95rem', fontFamily: 'var(--font-mono)' }}>
                {lastRoll.entry.total}
              </span>
              <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                [{lastRoll.entry.rolls.join(', ')}]
                {lastRoll.entry.modifier ? ` ${formatSignedMod(lastRoll.entry.modifier)}` : ''}
              </span>
            </div>

            {lastRoll.isDamage && lastRoll.entry.total > 0 && effectiveQuickTarget && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <select
                  className="select"
                  style={{ width: 'auto', padding: '4px 6px', fontSize: '0.78rem' }}
                  value={effectiveQuickTarget.id}
                  onChange={(e) => setQuickApplyTargetId(e.target.value)}
                >
                  {combatants.map((t) => (
                    <option key={t.id} value={t.id}>
                      Цель: {t.name}
                    </option>
                  ))}
                </select>
                <select
                  className="select"
                  style={{ width: 'auto', padding: '4px 6px', fontSize: '0.78rem' }}
                  value={quickApplyDamageType}
                  onChange={(e) => setQuickApplyDamageType(e.target.value)}
                >
                  {DAMAGE_TYPES.map((dt) => (
                    <option key={dt.id} value={dt.id}>
                      {dt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() =>
                    applyDamageOrHeal(
                      effectiveQuickTarget.id,
                      quickApplyCalc?.finalAmount ?? lastRoll.entry.total,
                      -1,
                      lastRoll.actorName,
                      lastRoll.actorIsPlayer,
                      quickApplyCalc?.note || lastRoll.entry.label || lastRoll.entry.formula
                    )
                  }
                >
                  Нанести -{quickApplyCalc?.finalAmount ?? lastRoll.entry.total} ХП
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    applyDamageOrHeal(
                      effectiveQuickTarget.id,
                      lastRoll.entry.total,
                      1,
                      lastRoll.actorName,
                      lastRoll.actorIsPlayer,
                      lastRoll.entry.label || lastRoll.entry.formula
                    )
                  }
                >
                  +{lastRoll.entry.total} ХП
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {activeView === 'field' ? (
        <>
          {/* Quick Add Bar */}
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
              <div className="form-field">
                <label className="form-label">Добавить монстра из Бестиария</label>
                <input
                  className="input"
                  value={monsterSearch}
                  onChange={(e) => setMonsterSearch(e.target.value)}
                  placeholder="Введите от 2 символов..."
                />
                {quickMonsters.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                    {quickMonsters.slice(0, 6).map((m) => (
                      <button key={m.id} type="button" className="btn btn-sm" onClick={() => addMonster(m)}>
                        <Plus size={13} />
                        {m.name} (КО {m.cr})
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="form-field">
                <span className="form-label">Добавить игрока из листов</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {partySheets.length === 0 ? (
                    <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>Нет активных листов</span>
                  ) : (
                    partySheets.map((sh) => (
                      <button key={sh.id} type="button" className="btn btn-sm" onClick={() => addPlayerSheet(sh)}>
                        <UserPlus size={13} />
                        {sh.summary.name || 'Герой'}
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Combatants List — each card has its own Saves, Skills, All 18 Skills, Damage Type Auto-Calc, and Sheet */}
          <section style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {displayedCombatants.length === 0 ? (
              <div className="card" style={{ color: 'var(--text-muted)' }}>
                Участники боя ещё не добавлены. Найдите монстра выше или нажмите «В бой» в Бестиарии.
              </div>
            ) : (
              displayedCombatants.map((c) => {
                const liveSheet = c.sheetId ? partyBySheetId.get(c.sheetId) : undefined;
                return (
                  <CombatantCard
                    key={c.id}
                    combatant={c}
                    isActive={activeTurnCombatant?.id === c.id}
                    liveSheetSummary={liveSheet?.summary}
                    conditionsList={CONDITIONS}
                    actorOptions={actorOptions}
                    defaultActorName={defaultActorName}
                    rollMode={rollMode}
                    onInitiativeChange={(val) =>
                      saveCombatState(combatants.map((x) => (x.id === c.id ? { ...x, initiative: val } : x)))
                    }
                    onOpenSheet={() => setOpenedSheetCombatantId(c.id)}
                    onDuplicate={() => duplicateCombatant(c)}
                    onDelete={() => saveCombatState(combatants.filter((x) => x.id !== c.id))}
                    onToggleCondition={(cond) => toggleCondition(c.id, cond)}
                    onRoll={(formula, label, actor, isDamage) => void performCombatRoll(formula, label, actor, isDamage)}
                    onApplyDamageOrHeal={applyDamageOrHeal}
                  />
                );
              })
            )}
          </section>
        </>
      ) : (
        /* COMBAT LOG & DAMAGE/HEAL STATS VIEW */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Damage & Healing Leaderboard */}
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <BarChart3 size={18} style={{ color: 'var(--text-gold)' }} />
                  Сводка боя: кто сколько нанёс урона и влил хила
                </h2>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Записей урона: {totalDamageCount} • Исцелений: {totalHealCount}
                </p>
              </div>

              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {([
                  { id: 'damage', label: 'По урону ↓' },
                  { id: 'heal', label: 'По хилу ↓' },
                  { id: 'taken', label: 'Получено урона ↓' },
                  { id: 'name', label: 'По имени А–Я' }
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`btn btn-sm ${statsSort === opt.id ? 'btn-primary' : ''}`}
                    onClick={() => setStatsSort(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {combatStats.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                Пока нет записей об уроне или исцелении. Нанесите урон или похильте участника на вкладке «Поле боя».
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {combatStats.map((st) => (
                  <div
                    key={st.actorName}
                    className="shop-item-row"
                    style={{ flexDirection: 'column', alignItems: 'stretch', gap: '6px' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <strong>{st.actorName}</strong>
                        {st.actorIsPlayer && <span className="badge badge-player">Игрок</span>}
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', fontSize: '0.84rem' }}>
                        <span className="badge badge-dm">Урон: {st.damageDealt} ({st.hitsCount})</span>
                        <span className="badge badge-player">Хил: {st.healingDone} ({st.healsCount})</span>
                        <span className="badge">Получено: {st.damageTaken}</span>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                      <div style={{ height: '6px', borderRadius: '999px', background: 'rgba(128,128,128,0.18)', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${Math.round((st.damageDealt / maxStatDamage) * 100)}%`,
                            height: '100%',
                            background: '#ef4444'
                          }}
                        />
                      </div>
                      <div style={{ height: '6px', borderRadius: '999px', background: 'rgba(128,128,128,0.18)', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${Math.round((st.healingDone / maxStatHeal) * 100)}%`,
                            height: '100%',
                            background: '#22c55e'
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Chronological Combat Log */}
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ScrollText size={18} />
                Журнал боя ({filteredLog.length})
              </h2>

              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                <select
                  className="select"
                  style={{ width: 'auto', padding: '4px 8px', fontSize: '0.8rem' }}
                  value={logTypeFilter}
                  onChange={(e) => setLogTypeFilter(e.target.value as 'all' | 'damage' | 'heal' | 'action')}
                >
                  <option value="all">Все события</option>
                  <option value="damage">Только урон</option>
                  <option value="heal">Только хил</option>
                  <option value="action">Броски и способности</option>
                </select>
                <select
                  className="select"
                  style={{ width: 'auto', padding: '4px 8px', fontSize: '0.8rem' }}
                  value={logActorFilter}
                  onChange={(e) => setLogActorFilter(e.target.value)}
                >
                  <option value="">Все участники</option>
                  {actorOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.value}</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setLogNewestFirst((v) => !v)}
                >
                  <ArrowUpDown size={13} />
                  {logNewestFirst ? 'Новые сверху' : 'Сначала старые'}
                </button>
                {combatLog.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => {
                      patchCombatMutation.mutate({ combatLog: [] });
                      showToast('Журнал боя очищен');
                    }}
                  >
                    <Trash2 size={13} />
                    Очистить
                  </button>
                )}
              </div>
            </div>

            {filteredLog.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Записей в журнале пока нет.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {filteredLog.map((entry) => (
                  <div key={entry.id} className="shop-item-row" style={{ gap: '8px', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span className="badge" style={{ fontSize: '0.74rem' }}>Р{entry.round}</span>
                      {entry.type === 'damage' && (
                        <span>
                          <strong>{entry.actorName}</strong> нанёс{' '}
                          <strong style={{ color: '#ef4444' }}>{entry.amount} урона</strong> →{' '}
                          <strong>{entry.targetName}</strong>
                          {entry.detail ? ` (${entry.detail})` : ''}
                        </span>
                      )}
                      {entry.type === 'heal' && (
                        <span>
                          <strong>{entry.actorName}</strong> восстановил{' '}
                          <strong style={{ color: '#22c55e' }}>+{entry.amount} ХП</strong> →{' '}
                          <strong>{entry.targetName}</strong>
                          {entry.detail ? ` (${entry.detail})` : ''}
                        </span>
                      )}
                      {entry.type === 'action' && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <Sparkles size={13} style={{ color: 'var(--text-gold)' }} />
                          <strong>{entry.actorName}</strong>: {entry.detail}
                        </span>
                      )}
                      {entry.type === 'roll' && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <Dices size={13} />
                          <strong>{entry.actorName}</strong>: {entry.detail}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Embedded Mob Statblock / Player Sheet Drawer */}
      <CombatSheetDrawer
        combatant={openedSheetRef}
        allCombatants={combatants.map((c) => ({ id: c.id, name: c.name, isPlayer: c.isPlayer }))}
        rollMode={rollMode}
        secretRoll={secretRoll}
        onRollModeChange={setRollMode}
        onSecretRollChange={setSecretRoll}
        onRoll={(formula, label, isDamage) =>
          performCombatRoll(
            formula,
            label,
            openedSheetRef ? { id: openedSheetRef.id, name: openedSheetRef.name, isPlayer: openedSheetRef.isPlayer } : undefined,
            isDamage
          )
        }
        onLogAction={(actor, title, detail) => {
          appendLogEntry({
            type: 'action',
            actorId: actor.id,
            actorName: actor.name,
            actorIsPlayer: Boolean(actor.isPlayer),
            detail: detail ? `«${title}» — ${detail}` : `«${title}»`
          });
          showToast(`${actor.name}: «${title}» записано в журнал`);
        }}
        onApplyDamageOrHeal={applyDamageOrHeal}
        onClose={() => setOpenedSheetCombatantId(null)}
      />

      <PartySheetsManagerModal
        open={partyModalOpen}
        onClose={() => setPartyModalOpen(false)}
      />
    </div>
  );
}
