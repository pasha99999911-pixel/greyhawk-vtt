import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cloneDeep, type CombatStateDto, type MonsterDto, type SheetSummary, type WorldStateDto } from '@greyhawk/shared';
import {
  ChevronRight,
  Heart,
  Plus,
  RotateCcw,
  Shield,
  Skull,
  Swords,
  Trash2,
  UserPlus,
  Users
} from 'lucide-react';
import { useEffectiveViewer } from '../../hooks/useAuth';
import { apiFetch } from '../../lib/api';
import { buildQueryString, type MonstersListResponse } from '../../lib/compendiumApi';
import { fetchSheetById, isFullSheetDto, saveSheetApi } from '../../lib/sheetApi';
import { useUiStore } from '../../stores/uiStore';
import { PartySheetsManagerModal } from '../sheet/PartySheetsManagerModal';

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

interface CombatantItem {
  id: string;
  sheetId?: string;
  name: string;
  hp: number;
  maxHp: number;
  tempHp?: number;
  ac: number;
  initiative: number;
  isPlayer?: boolean;
  isHorde?: boolean;
  hordeUnits?: number;
  conditions?: string[];
  [key: string]: unknown;
}

interface PartySheetRow {
  id: string;
  summary: SheetSummary;
}

export function CombatTrackerView() {
  const { isDm } = useEffectiveViewer();
  const queryClient = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const [monsterSearch, setMonsterSearch] = useState('');
  const [hpDeltaInputs, setHpDeltaInputs] = useState<Record<string, string>>({});
  const [partyModalOpen, setPartyModalOpen] = useState(false);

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

  const combat = combatQuery.data?.combat;
  const combatants = (Array.isArray(combat?.combatants) ? combat.combatants : []) as CombatantItem[];
  const round = combat?.round ?? 1;
  const activeTurnIdx = combat?.activeTurnIdx ?? 0;

  const sortedCombatants = [...combatants].sort((a, b) => (b.initiative ?? 0) - (a.initiative ?? 0));

  const saveCombatants = (nextList: CombatantItem[], nextRound = round, nextTurn = activeTurnIdx) => {
    patchCombatMutation.mutate({
      combatants: nextList,
      round: nextRound,
      activeTurnIdx: nextTurn
    });
  };

  const handleNextTurn = async () => {
    if (sortedCombatants.length === 0) return;
    let nextIdx = activeTurnIdx + 1;
    let nextRound = round;
    if (nextIdx >= sortedCombatants.length) {
      nextIdx = 0;
      nextRound += 1;
      await syncCalendarRound();
    }
    saveCombatants(sortedCombatants, nextRound, nextIdx);
  };

  const handleResetCombat = () => {
    patchCombatMutation.mutate({ round: 1, activeTurnIdx: 0, combatants: [] });
    showToast('Бой очищен');
  };

  const addMonster = (m: MonsterDto) => {
    const hpVal = Number(m.data.hp) || 10;
    const acVal = Number(m.data.ac) || 10;
    const initRoll = Math.floor(Math.random() * 20) + 1;
    const item: CombatantItem = {
      id: `cmb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: m.name,
      hp: hpVal,
      maxHp: hpVal,
      tempHp: 0,
      ac: acVal,
      initiative: initRoll,
      isPlayer: false,
      isHorde: m.isHorde,
      hordeUnits: m.isHorde ? 10 : undefined,
      conditions: []
    };
    saveCombatants([...combatants, item]);
    showToast(`Добавлен: ${m.name}`);
  };

  const addPlayerSheet = (sheet: PartySheetRow) => {
    const s = sheet.summary;
    const initRoll = Math.floor(Math.random() * 20) + 1 + (s.initiative || 0);
    const item: CombatantItem = {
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
    saveCombatants([...combatants, item]);
    showToast(`Игрок добавлен: ${item.name}`);
  };

  const syncHpToLinkedSheet = async (sheetId: string, nextHp: number, nextTemp: number) => {
    try {
      const dto = await fetchSheetById(sheetId);
      if (!isFullSheetDto(dto)) return;
      const nextLss = cloneDeep(dto.lss);
      nextLss.data.vitality['hp-current'] = { value: nextHp };
      nextLss.data.vitality['hp-temp'] = { value: nextTemp };
      if (nextHp === 0) {
        nextLss.data.vitality.isDying = true;
      } else {
        nextLss.data.vitality.isDying = false;
      }
      await saveSheetApi(sheetId, { lss: nextLss });
      void queryClient.invalidateQueries({ queryKey: ['sheets'] });
    } catch {
      // ignore sync error if sheet was deleted
    }
  };

  const partySheets = partySheetsQuery.data?.sheets ?? [];
  const partyBySheetId = new Map(partySheets.map((sh) => [sh.id, sh]));

  const applyHpDelta = (id: string, sign: 1 | -1) => {
    const raw = Number(hpDeltaInputs[id] || 0);
    if (!Number.isFinite(raw) || raw <= 0) return;

    let linkedSync: { sheetId: string; hp: number; tempHp: number } | null = null;

    const next = combatants.map((c) => {
      if (c.id !== id) return c;
      const liveSheet = c.sheetId ? partyBySheetId.get(c.sheetId) : undefined;
      const baseHp = liveSheet ? liveSheet.summary.hpCurrent : c.hp;
      const baseMax = liveSheet ? liveSheet.summary.hpMax : c.maxHp;
      const baseTemp = liveSheet ? liveSheet.summary.hpTemp : (c.tempHp ?? 0);

      let nextHp = baseHp;
      let nextTemp = baseTemp;

      if (sign < 0) {
        let rem = raw;
        if (nextTemp > 0) {
          const absorbed = Math.min(nextTemp, rem);
          nextTemp -= absorbed;
          rem -= absorbed;
        }
        nextHp = Math.max(0, baseHp - rem);
      } else {
        nextHp = Math.min(baseMax, baseHp + raw);
      }

      if (c.sheetId) {
        linkedSync = { sheetId: c.sheetId, hp: nextHp, tempHp: nextTemp };
      }

      return { ...c, hp: nextHp, maxHp: baseMax, tempHp: nextTemp };
    });

    saveCombatants(next);
    setHpDeltaInputs((prev) => ({ ...prev, [id]: '' }));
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
    saveCombatants(next);
  };

  const quickMonsters = monstersQuery.data?.items ?? [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Header & Turn Controls */}
      <section className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Swords size={22} style={{ color: 'var(--text-crimson)' }} />
          <div>
            <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.35rem', color: 'var(--text-main)' }}>
              Трекер боя — Раунд {round}
            </h1>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              Участников: {sortedCombatants.length}
              {worldQuery.data?.world.syncRoundTime ? ' • Синхронизация с календарём (+6 сек/раунд)' : ''}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn"
            onClick={() => setPartyModalOpen(true)}
          >
            <Users size={15} />
            Листы партии
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleNextTurn}
            disabled={sortedCombatants.length === 0 || patchCombatMutation.isPending}
          >
            <ChevronRight size={16} />
            Следующий ход
          </button>
          <button type="button" className="btn btn-danger" onClick={handleResetCombat}>
            <RotateCcw size={15} />
            Сбросить бой
          </button>
        </div>
      </section>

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

      {/* Combatants List */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {sortedCombatants.length === 0 ? (
          <div className="card" style={{ color: 'var(--text-muted)' }}>
            Участники боя ещё не добавлены. Найдите монстра выше или нажмите «В бой» в Бестиарии.
          </div>
        ) : (
          sortedCombatants.map((c, idx) => {
            const isActive = idx === activeTurnIdx;
            const conds = Array.isArray(c.conditions) ? c.conditions : [];
            const liveSheet = c.sheetId ? partyBySheetId.get(c.sheetId) : undefined;
            const displayHp = liveSheet ? liveSheet.summary.hpCurrent : c.hp;
            const displayMaxHp = liveSheet ? liveSheet.summary.hpMax : c.maxHp;
            const displayTempHp = liveSheet ? liveSheet.summary.hpTemp : (c.tempHp ?? 0);
            const displayAc = liveSheet ? liveSheet.summary.ac : c.ac;
            return (
              <div
                key={c.id}
                className="card"
                style={{
                  borderColor: isActive ? 'var(--border-gold)' : 'var(--border-color)',
                  boxShadow: isActive ? '0 0 18px rgba(201, 154, 69, 0.25)' : undefined,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <input
                      type="number"
                      className="input"
                      style={{ width: '68px', textAlign: 'center', fontWeight: 700 }}
                      value={c.initiative}
                      onChange={(e) => {
                        const val = Number(e.target.value) || 0;
                        saveCombatants(combatants.map((x) => (x.id === c.id ? { ...x, initiative: val } : x)));
                      }}
                      title="Инициатива"
                    />
                    <strong style={{ fontSize: '1.08rem', color: 'var(--text-main)' }}>{c.name}</strong>
                    {c.isPlayer && <span className="badge badge-player">Игрок</span>}
                    {c.isHorde && (
                      <span className="badge badge-dm">
                        <Skull size={12} />
                        Орда ({c.hordeUnits ?? 10} юн.)
                      </span>
                    )}
                    {isActive && <span className="badge badge-dm">Текущий ход</span>}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span className="badge">
                      <Shield size={13} />
                      КЗ {displayAc}
                    </span>
                    <span className="badge badge-player">
                      <Heart size={13} />
                      {displayHp} / {displayMaxHp} {displayTempHp ? `(+${displayTempHp})` : ''}
                    </span>

                    <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                      <input
                        type="number"
                        className="input"
                        style={{ width: '64px' }}
                        placeholder="Урон"
                        value={hpDeltaInputs[c.id] ?? ''}
                        onChange={(e) => setHpDeltaInputs((p) => ({ ...p, [c.id]: e.target.value }))}
                      />
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => applyHpDelta(c.id, -1)}>
                        -ХП
                      </button>
                      <button type="button" className="btn btn-sm" onClick={() => applyHpDelta(c.id, 1)}>
                        +ХП
                      </button>
                    </div>

                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() => saveCombatants(combatants.filter((x) => x.id !== c.id))}
                      aria-label="Удалить участника"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                  <select
                    className="select"
                    style={{ width: 'auto', fontSize: '0.8rem', padding: '4px 8px' }}
                    value=""
                    onChange={(e) => {
                      if (e.target.value) toggleCondition(c.id, e.target.value);
                    }}
                  >
                    <option value="">+ Состояние</option>
                    {CONDITIONS.map((cond) => (
                      <option key={cond} value={cond}>{cond}</option>
                    ))}
                  </select>
                  {conds.map((cond) => (
                    <button
                      key={cond}
                      type="button"
                      className="badge badge-dm"
                      style={{ cursor: 'pointer' }}
                      onClick={() => toggleCondition(c.id, cond)}
                    >
                      {cond} ×
                    </button>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </section>

      <PartySheetsManagerModal
        open={partyModalOpen}
        onClose={() => setPartyModalOpen(false)}
      />
    </div>
  );
}
