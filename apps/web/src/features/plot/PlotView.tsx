import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CampaignPlotStateDto,
  CampaignQuestItem,
  CampaignQuestStatus,
  CampaignSceneSetItem,
  CampaignSessionItem,
  CampaignSessionStatus,
  CombatStateDto,
  MonsterDto,
  PartyStateDto,
  SessionClueItem,
  SessionEncounterMonster,
  SessionSceneItem,
  SessionSceneKind,
  WorldStateDto
} from '@greyhawk/shared';
import {
  ArrowDown,
  ArrowUp,
  BookMarked,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  Compass,
  Copy,
  Edit3,
  Eye,
  FileJson,
  Flag,
  KeyRound,
  Layers,
  Lock,
  MapPin,
  Minus,
  Plus,
  Quote,
  Save,
  ScrollText,
  Search,
  Send,
  Skull,
  Swords,
  Trash2,
  Trophy,
  Users
} from 'lucide-react';
import { useSpellIndex } from '../../hooks/useSpellIndex';
import { apiFetch } from '../../lib/api';
import { buildQueryString, rollDiceViaApi, type MonstersListResponse } from '../../lib/compendiumApi';
import { FormattedDiceText } from '../../lib/formatters';
import { useUiStore } from '../../stores/uiStore';
import { minutesToOerthDate } from '../calendar/calendarMath';
import { abilityMod } from '../combat/combatMath';
import { PlotJsonImportModal, type ParsedPlotImport } from './PlotJsonImportModal';

const SCENE_SET_CATEGORY_PRESETS = [
  'Дорога',
  'Город',
  'Таверна',
  'Подземелье',
  'Социалка',
  'Бой',
  'Тайны'
] as const;

const SESSION_STATUS_LABELS: Record<CampaignSessionStatus, string> = {
  draft: 'Черновик',
  ready: 'Готова',
  done: 'Проведена'
};

const SCENE_KIND_LABELS: Record<SessionSceneKind, string> = {
  intro: 'Вступление',
  social: 'Социалка',
  explore: 'Исследование',
  combat: 'Бой',
  climax: 'Кульминация'
};

const QUEST_STATUS_LABELS: Record<CampaignQuestStatus, string> = {
  active: 'Активен',
  background: 'В фоне',
  completed: 'Выполнен',
  failed: 'Провален'
};

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function formatWorldDate(world: WorldStateDto | undefined): string {
  if (!world) return '';
  const d = minutesToOerthDate(world.currentMinute);
  return `${d.dayInPeriod} ${d.period.name}, ${d.year} ОЛ`;
}

function SceneMonsterPicker({
  monsters,
  onChange,
  onLaunchCombat,
  isLaunching
}: {
  monsters: SessionEncounterMonster[];
  onChange: (next: SessionEncounterMonster[]) => void;
  onLaunchCombat: () => void;
  isLaunching: boolean;
}) {
  const [search, setSearch] = useState('');
  const [addCount, setAddCount] = useState(1);

  const searchQuery = useQuery({
    queryKey: ['compendium', 'monsters', 'plot-picker', search],
    queryFn: () =>
      apiFetch<MonstersListResponse>(
        `/api/compendium/monsters${buildQueryString({ q: search.trim(), limit: 8 })}`
      ),
    enabled: search.trim().length >= 2,
    staleTime: 30_000
  });

  const handleAddMonster = (m: MonsterDto) => {
    const qty = Math.max(1, Math.min(50, addCount || 1));
    const idx = monsters.findIndex((item) => item.monsterId === m.id || item.name === m.name);
    if (idx >= 0) {
      const next = monsters.map((item, i) =>
        i === idx ? { ...item, count: Math.min(50, item.count + qty) } : item
      );
      onChange(next);
    } else {
      onChange([
        ...monsters,
        { monsterId: m.id, name: m.name, count: qty, cr: m.cr }
      ]);
    }
    setSearch('');
    setAddCount(1);
  };

  const handleAddCustom = () => {
    const name = search.trim();
    if (!name) return;
    const qty = Math.max(1, Math.min(50, addCount || 1));
    onChange([...monsters, { name, count: qty }]);
    setSearch('');
    setAddCount(1);
  };

  const adjustCount = (idx: number, delta: number) => {
    const item = monsters[idx];
    if (!item) return;
    const nextCount = item.count + delta;
    if (nextCount <= 0) {
      onChange(monsters.filter((_, i) => i !== idx));
    } else {
      onChange(monsters.map((m, i) => (i === idx ? { ...m, count: Math.min(50, nextCount) } : m)));
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        padding: '10px',
        borderRadius: '8px',
        border: '1px solid var(--border-color)',
        background: 'rgba(0, 0, 0, 0.14)'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '0.88rem' }}>
          <Skull size={15} style={{ color: 'var(--text-crimson)' }} />
          Энкаунтер сцены
        </div>
        {monsters.length > 0 && (
          <button
            type="button"
            className="btn btn-gold btn-sm"
            disabled={isLaunching}
            onClick={onLaunchCombat}
          >
            <Swords size={14} />
            {isLaunching ? 'Запуск...' : 'Запустить в Трекер боя'}
          </button>
        )}
      </div>

      {monsters.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {monsters.map((m, idx) => (
            <div
              key={`${m.monsterId ?? m.name}-${idx}`}
              className="badge"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '4px 8px',
                fontSize: '0.82rem'
              }}
            >
              <strong>{m.count} ×</strong>
              <span>{m.name}</span>
              {m.cr && <span style={{ color: 'var(--text-muted)' }}>(КО {m.cr})</span>}
              <button
                type="button"
                className="btn-icon"
                style={{ padding: '2px' }}
                title="Уменьшить количество"
                onClick={() => adjustCount(idx, -1)}
              >
                <Minus size={12} />
              </button>
              <button
                type="button"
                className="btn-icon"
                style={{ padding: '2px' }}
                title="Увеличить количество"
                onClick={() => adjustCount(idx, 1)}
              >
                <Plus size={12} />
              </button>
              <button
                type="button"
                className="btn-icon"
                style={{ padding: '2px', color: 'var(--text-crimson)' }}
                title="Удалить из энкаунтера"
                onClick={() => onChange(monsters.filter((_, i) => i !== idx))}
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          className="input"
          style={{ width: '68px' }}
          type="number"
          min={1}
          max={50}
          value={addCount}
          onChange={(e) => setAddCount(Math.max(1, Number(e.target.value) || 1))}
          aria-label="Количество монстров"
          title="Количество"
        />
        <div style={{ position: 'relative', flex: 1, minWidth: '180px' }}>
          <input
            className="input"
            style={{ width: '100%' }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск монстра в Бестиарии (от 2 букв)..."
          />
        </div>
        {search.trim().length > 0 && (
          <button type="button" className="btn btn-sm" onClick={handleAddCustom}>
            <Plus size={14} />
            Свой моб
          </button>
        )}
      </div>

      {search.trim().length >= 2 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {searchQuery.isLoading ? (
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Поиск в Бестиарии...</span>
          ) : (searchQuery.data?.items ?? []).length === 0 ? (
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Монстры не найдены. Можно добавить кнопкой «Свой моб».
            </span>
          ) : (
            (searchQuery.data?.items ?? []).map((m) => (
              <button
                key={m.id}
                type="button"
                className="btn btn-sm"
                onClick={() => handleAddMonster(m)}
              >
                <Plus size={13} />
                {m.name} (КО {m.cr})
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export function PlotView() {
  const queryClient = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);
  const setActiveTab = useUiStore((s) => s.setActiveTab);
  const setSpellModalQuery = useUiStore((s) => s.setSpellModalQuery);
  const selectedPlotSessionId = useUiStore((s) => s.selectedPlotSessionId);
  const setSelectedPlotSessionId = useUiStore((s) => s.setSelectedPlotSessionId);
  const selectedPlotSceneSetId = useUiStore((s) => s.selectedPlotSceneSetId);
  const setSelectedPlotSceneSetId = useUiStore((s) => s.setSelectedPlotSceneSetId);
  const plotSubTab = useUiStore((s) => s.plotSubTab);
  const setPlotSubTab = useUiStore((s) => s.setPlotSubTab);

  const { spellIndex } = useSpellIndex();

  const [sessionFilter, setSessionFilter] = useState<'all' | CampaignSessionStatus>('all');
  const [sessionSearch, setSessionSearch] = useState('');
  const [runMode, setRunMode] = useState(false);

  const [sessionsDraft, setSessionsDraft] = useState<CampaignSessionItem[]>([]);
  const [sceneSetsDraft, setSceneSetsDraft] = useState<CampaignSceneSetItem[]>([]);
  const [questsDraft, setQuestsDraft] = useState<CampaignQuestItem[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  const [newClueText, setNewClueText] = useState('');
  const [sceneSetCategoryFilter, setSceneSetCategoryFilter] = useState<string>('all');
  const [sceneSetSearch, setSceneSetSearch] = useState('');
  const [scenePickerOpen, setScenePickerOpen] = useState(false);
  const [scenePickerQuery, setScenePickerQuery] = useState('');
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [questFilter, setQuestFilter] = useState<'all' | CampaignQuestStatus>('all');
  const [questSearch, setQuestSearch] = useState('');
  const [editingQuestId, setEditingQuestId] = useState<string | null>(null);
  const [launchingSceneId, setLaunchingSceneId] = useState<string | null>(null);

  const plotQuery = useQuery({
    queryKey: ['plot'],
    queryFn: () => apiFetch<{ plot: CampaignPlotStateDto }>('/api/plot'),
    staleTime: 15_000
  });

  const worldQuery = useQuery({
    queryKey: ['world'],
    queryFn: () => apiFetch<{ world: WorldStateDto }>('/api/world'),
    staleTime: 30_000
  });

  useEffect(() => {
    if (plotQuery.data?.plot && !hasUnsavedChanges) {
      setSessionsDraft(plotQuery.data.plot.sessions ?? []);
      setSceneSetsDraft(plotQuery.data.plot.sceneSets ?? []);
      setQuestsDraft(plotQuery.data.plot.quests ?? []);
    }
  }, [plotQuery.data, hasUnsavedChanges]);

  useEffect(() => {
    if (!selectedPlotSessionId && sessionsDraft.length > 0) {
      setSelectedPlotSessionId(sessionsDraft[0].id);
    } else if (
      selectedPlotSessionId &&
      sessionsDraft.length > 0 &&
      !sessionsDraft.some((s) => s.id === selectedPlotSessionId)
    ) {
      setSelectedPlotSessionId(sessionsDraft[0].id);
    }
  }, [selectedPlotSessionId, sessionsDraft, setSelectedPlotSessionId]);

  useEffect(() => {
    if (!selectedPlotSceneSetId && sceneSetsDraft.length > 0) {
      setSelectedPlotSceneSetId(sceneSetsDraft[0].id);
    } else if (
      selectedPlotSceneSetId &&
      sceneSetsDraft.length > 0 &&
      !sceneSetsDraft.some((s) => s.id === selectedPlotSceneSetId)
    ) {
      setSelectedPlotSceneSetId(sceneSetsDraft[0].id);
    }
  }, [selectedPlotSceneSetId, sceneSetsDraft, setSelectedPlotSceneSetId]);

  const savePlotMutation = useMutation({
    mutationFn: (payload: {
      sessions?: CampaignSessionItem[];
      sceneSets?: CampaignSceneSetItem[];
      quests?: CampaignQuestItem[];
    }) =>
      apiFetch<{ ok: boolean; plot: CampaignPlotStateDto }>('/api/plot', {
        method: 'PATCH',
        body: JSON.stringify(payload)
      }),
    onSuccess: (res) => {
      queryClient.setQueryData(['plot'], { plot: res.plot });
      setSessionsDraft(res.plot.sessions ?? []);
      setSceneSetsDraft(res.plot.sceneSets ?? []);
      setQuestsDraft(res.plot.quests ?? []);
      setHasUnsavedChanges(false);
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Ошибка сохранения сюжета', 'err');
    }
  });

  const publishRecapMutation = useMutation({
    mutationFn: async (session: CampaignSessionItem) => {
      const recapBody = session.recap.trim();
      if (!recapBody) {
        throw new Error('Заполните текст итога сессии перед публикацией');
      }
      const { party } = await apiFetch<{ party: PartyStateDto }>('/api/party');
      const prevChronicle = Array.isArray(party.chronicle) ? party.chronicle : [];
      const nextEntry = {
        id: makeId('chr'),
        title: `Сессия #${session.number}: ${session.title}`,
        date: session.oerthDate.trim() || undefined,
        body: recapBody,
        access: { mode: 'all', accounts: [] }
      };
      return apiFetch<{ ok: boolean; party: PartyStateDto }>('/api/party', {
        method: 'PATCH',
        body: JSON.stringify({ chronicle: [nextEntry, ...prevChronicle] })
      });
    },
    onSuccess: (res) => {
      queryClient.setQueryData(['party'], { party: res.party });
      showToast('Пересказ опубликован в Хронику партии');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Ошибка публикации в Хронику', 'err');
    }
  });

  const handleDiceRoll = async (formula: string, label?: string) => {
    try {
      const entry = await rollDiceViaApi(formula, label || 'Сюжет Мастера', true);
      showToast(`${label ? `${label}: ` : ''}${formula} → ${entry.total}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка броска куба', 'err');
    }
  };

  const persistPlot = (
    nextSessions: CampaignSessionItem[],
    nextQuests: CampaignQuestItem[],
    toastText?: string,
    nextSceneSets: CampaignSceneSetItem[] = sceneSetsDraft
  ) => {
    setSessionsDraft(nextSessions);
    setSceneSetsDraft(nextSceneSets);
    setQuestsDraft(nextQuests);
    setHasUnsavedChanges(false);
    savePlotMutation.mutate(
      { sessions: nextSessions, sceneSets: nextSceneSets, quests: nextQuests },
      {
        onSuccess: () => {
          if (toastText) showToast(toastText);
        }
      }
    );
  };

  const activeSession = useMemo(
    () => sessionsDraft.find((s) => s.id === selectedPlotSessionId) ?? null,
    [sessionsDraft, selectedPlotSessionId]
  );

  const activeSceneSet = useMemo(
    () => sceneSetsDraft.find((s) => s.id === selectedPlotSceneSetId) ?? null,
    [sceneSetsDraft, selectedPlotSceneSetId]
  );

  const sceneSetCategories = useMemo(() => {
    const unique = new Set<string>();
    sceneSetsDraft.forEach((s) => {
      if (s.category.trim()) unique.add(s.category.trim());
    });
    return Array.from(unique);
  }, [sceneSetsDraft]);

  const filteredSceneSets = useMemo(() => {
    const q = sceneSetSearch.trim().toLowerCase();
    return sceneSetsDraft.filter((set) => {
      if (sceneSetCategoryFilter !== 'all' && set.category !== sceneSetCategoryFilter) return false;
      if (!q) return true;
      const hay = `${set.title} ${set.category} ${set.description} ${set.scenes.map((sc) => sc.title).join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [sceneSetsDraft, sceneSetCategoryFilter, sceneSetSearch]);

  const allPreparedScenes = useMemo(() => {
    const q = scenePickerQuery.trim().toLowerCase();
    const list: Array<{ setId: string; setTitle: string; category: string; scene: SessionSceneItem }> = [];
    for (const set of sceneSetsDraft) {
      for (const sc of set.scenes) {
        if (q) {
          const hay = `${set.title} ${set.category} ${sc.title} ${sc.readAloud} ${sc.dmNotes}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        list.push({ setId: set.id, setTitle: set.title, category: set.category, scene: sc });
      }
    }
    return list;
  }, [sceneSetsDraft, scenePickerQuery]);

  const filteredSessions = useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    return sessionsDraft.filter((s) => {
      if (sessionFilter !== 'all' && s.status !== sessionFilter) return false;
      if (!q) return true;
      const hay = `${s.number} ${s.title} ${s.oerthDate} ${s.hook} ${s.npcs}`.toLowerCase();
      return hay.includes(q);
    });
  }, [sessionsDraft, sessionFilter, sessionSearch]);

  const filteredQuests = useMemo(() => {
    const q = questSearch.trim().toLowerCase();
    return questsDraft.filter((quest) => {
      if (questFilter !== 'all' && quest.status !== questFilter) return false;
      if (!q) return true;
      const hay = `${quest.title} ${quest.giver} ${quest.location} ${quest.reward} ${quest.description} ${quest.dmNotes}`.toLowerCase();
      return hay.includes(q);
    });
  }, [questsDraft, questFilter, questSearch]);

  const updateSessionLocal = (sessionId: string, updater: (prev: CampaignSessionItem) => CampaignSessionItem) => {
    setSessionsDraft((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...updater(s), updatedAt: new Date().toISOString() } : s))
    );
    setHasUnsavedChanges(true);
  };

  const updateSessionAndSave = (
    sessionId: string,
    updater: (prev: CampaignSessionItem) => CampaignSessionItem,
    toastText?: string
  ) => {
    const nextSessions = sessionsDraft.map((s) =>
      s.id === sessionId ? { ...updater(s), updatedAt: new Date().toISOString() } : s
    );
    persistPlot(nextSessions, questsDraft, toastText);
  };

  const handleCreateSession = () => {
    const maxNum = sessionsDraft.reduce((acc, s) => Math.max(acc, s.number), 0);
    const created: CampaignSessionItem = {
      id: makeId('sess'),
      number: maxNum + 1,
      title: `Новая сессия #${maxNum + 1}`,
      status: 'draft',
      oerthDate: formatWorldDate(worldQuery.data?.world),
      hook: '',
      goals: '',
      scenes: [],
      clues: [],
      npcs: '',
      loot: '',
      recap: '',
      updatedAt: new Date().toISOString()
    };
    const nextSessions = [created, ...sessionsDraft];
    setSelectedPlotSessionId(created.id);
    setRunMode(false);
    persistPlot(nextSessions, questsDraft, `Сессия #${created.number} создана`);
  };

  const handleDeleteSession = (sessionId: string) => {
    const target = sessionsDraft.find((s) => s.id === sessionId);
    if (!target) return;
    if (!window.confirm(`Удалить сессию «#${target.number}: ${target.title}»?`)) return;
    const nextSessions = sessionsDraft.filter((s) => s.id !== sessionId);
    setSelectedPlotSessionId(nextSessions[0]?.id ?? null);
    persistPlot(nextSessions, questsDraft, 'Сессия удалена');
  };

  const handleAddClue = () => {
    if (!activeSession || !newClueText.trim()) return;
    const clue: SessionClueItem = {
      id: makeId('clue'),
      text: newClueText.trim(),
      found: false
    };
    setNewClueText('');
    updateSessionAndSave(activeSession.id, (s) => ({
      ...s,
      clues: [...s.clues, clue]
    }));
  };

  const handleAddScene = () => {
    if (!activeSession) return;
    const scene: SessionSceneItem = {
      id: makeId('scn'),
      title: `Сцена ${activeSession.scenes.length + 1}`,
      kind: 'explore',
      done: false,
      readAloud: '',
      dmNotes: '',
      encounterMonsters: []
    };
    updateSessionAndSave(activeSession.id, (s) => ({
      ...s,
      scenes: [...s.scenes, scene]
    }));
  };

  const handleMoveScene = (sceneIdx: number, direction: -1 | 1) => {
    if (!activeSession) return;
    const targetIdx = sceneIdx + direction;
    if (targetIdx < 0 || targetIdx >= activeSession.scenes.length) return;
    updateSessionAndSave(activeSession.id, (s) => {
      const copy = [...s.scenes];
      const [moved] = copy.splice(sceneIdx, 1);
      copy.splice(targetIdx, 0, moved);
      return { ...s, scenes: copy };
    });
  };

  const handleLaunchSceneToCombat = async (scene: SessionSceneItem) => {
    if (scene.encounterMonsters.length === 0) return;
    setLaunchingSceneId(scene.id);
    try {
      const { combat } = await apiFetch<{ combat: CombatStateDto }>('/api/combat');
      const existing = Array.isArray(combat.combatants) ? combat.combatants : [];

      const uniqueIds = Array.from(
        new Set(scene.encounterMonsters.map((m) => m.monsterId).filter((id): id is string => Boolean(id)))
      );
      const monsterById = new Map<string, MonsterDto>();
      await Promise.all(
        uniqueIds.map(async (id) => {
          try {
            const res = await apiFetch<{ monster: MonsterDto }>(`/api/compendium/monsters/${encodeURIComponent(id)}`);
            if (res.monster) monsterById.set(id, res.monster);
          } catch {
            // Fallback to basic values if monster was deleted
          }
        })
      );

      const newCombatants: Record<string, unknown>[] = [];
      for (const entry of scene.encounterMonsters) {
        const full = entry.monsterId ? monsterById.get(entry.monsterId) : undefined;
        const mData = (full?.data ?? {}) as Record<string, unknown>;
        const hpVal = Number(mData.hp) || 12;
        const acVal = Number(mData.ac) || 12;
        const dexMod =
          mData.stats && typeof mData.stats === 'object'
            ? abilityMod((mData.stats as Record<string, unknown>).dex ?? 10)
            : 0;

        for (let i = 0; i < entry.count; i += 1) {
          const initRoll = Math.floor(Math.random() * 20) + 1 + dexMod;
          newCombatants.push({
            id: makeId('cmb'),
            monsterId: entry.monsterId,
            cr: entry.cr ?? full?.cr,
            name: entry.count > 1 ? `${entry.name} #${i + 1}` : entry.name,
            hp: hpVal,
            maxHp: hpVal,
            tempHp: 0,
            ac: acVal,
            initiative: initRoll,
            dexMod,
            isPlayer: false,
            isHorde: Boolean(full?.isHorde),
            defenses: {
              dr: typeof mData.dr === 'string' ? mData.dr : undefined,
              di: typeof mData.di === 'string' ? mData.di : undefined,
              dv: typeof mData.dv === 'string' ? mData.dv : undefined,
              ci: typeof mData.ci === 'string' ? mData.ci : undefined
            },
            conditions: []
          });
        }
      }

      await apiFetch('/api/combat', {
        method: 'PATCH',
        body: JSON.stringify({
          combatants: [...existing, ...newCombatants]
        })
      });
      await queryClient.invalidateQueries({ queryKey: ['combat'] });
      showToast(`Добавлено в Трекер боя: ${newCombatants.length} шт. из сцены «${scene.title}»`);
      setActiveTab('combat');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка запуска боя', 'err');
    } finally {
      setLaunchingSceneId(null);
    }
  };

  const handleCreateQuest = () => {
    const created: CampaignQuestItem = {
      id: makeId('qst'),
      title: 'Новый квест',
      status: 'active',
      giver: '',
      location: '',
      reward: '',
      oerthDate: formatWorldDate(worldQuery.data?.world),
      description: '',
      dmNotes: '',
      updatedAt: new Date().toISOString()
    };
    const nextQuests = [created, ...questsDraft];
    setEditingQuestId(created.id);
    persistPlot(sessionsDraft, nextQuests, 'Квест добавлен');
  };

  const updateQuestLocal = (questId: string, updater: (prev: CampaignQuestItem) => CampaignQuestItem) => {
    setQuestsDraft((prev) =>
      prev.map((q) => (q.id === questId ? { ...updater(q), updatedAt: new Date().toISOString() } : q))
    );
    setHasUnsavedChanges(true);
  };

  const handleDeleteQuest = (questId: string) => {
    const target = questsDraft.find((q) => q.id === questId);
    if (!target) return;
    if (!window.confirm(`Удалить квест «${target.title}»?`)) return;
    const nextQuests = questsDraft.filter((q) => q.id !== questId);
    if (editingQuestId === questId) setEditingQuestId(null);
    persistPlot(sessionsDraft, nextQuests, 'Квест удалён');
  };

  // ---------------- SCENE SETS HANDLERS ----------------
  const updateSceneSetLocal = (setId: string, updater: (prev: CampaignSceneSetItem) => CampaignSceneSetItem) => {
    setSceneSetsDraft((prev) =>
      prev.map((s) => (s.id === setId ? { ...updater(s), updatedAt: new Date().toISOString() } : s))
    );
    setHasUnsavedChanges(true);
  };

  const updateSceneSetAndSave = (
    setId: string,
    updater: (prev: CampaignSceneSetItem) => CampaignSceneSetItem,
    toastText?: string
  ) => {
    const nextSets = sceneSetsDraft.map((s) =>
      s.id === setId ? { ...updater(s), updatedAt: new Date().toISOString() } : s
    );
    persistPlot(sessionsDraft, questsDraft, toastText, nextSets);
  };

  const handleCreateSceneSet = () => {
    const created: CampaignSceneSetItem = {
      id: makeId('set'),
      title: `Новый набор сцен #${sceneSetsDraft.length + 1}`,
      category: 'Дорога',
      description: '',
      scenes: [],
      updatedAt: new Date().toISOString()
    };
    const nextSets = [created, ...sceneSetsDraft];
    setSelectedPlotSceneSetId(created.id);
    setRunMode(false);
    persistPlot(sessionsDraft, questsDraft, 'Набор сцен создан', nextSets);
  };

  const handleDeleteSceneSet = (setId: string) => {
    const target = sceneSetsDraft.find((s) => s.id === setId);
    if (!target) return;
    if (!window.confirm(`Удалить набор сцен «${target.title}»?`)) return;
    const nextSets = sceneSetsDraft.filter((s) => s.id !== setId);
    setSelectedPlotSceneSetId(nextSets[0]?.id ?? null);
    persistPlot(sessionsDraft, questsDraft, 'Набор сцен удалён', nextSets);
  };

  const handleAddSceneToSet = () => {
    if (!activeSceneSet) return;
    const scene: SessionSceneItem = {
      id: makeId('scn'),
      title: `Сцена ${activeSceneSet.scenes.length + 1}`,
      kind: 'explore',
      done: false,
      readAloud: '',
      dmNotes: '',
      encounterMonsters: []
    };
    updateSceneSetAndSave(activeSceneSet.id, (s) => ({
      ...s,
      scenes: [...s.scenes, scene]
    }));
  };

  const handleMoveSceneInSet = (sceneIdx: number, direction: -1 | 1) => {
    if (!activeSceneSet) return;
    const targetIdx = sceneIdx + direction;
    if (targetIdx < 0 || targetIdx >= activeSceneSet.scenes.length) return;
    updateSceneSetAndSave(activeSceneSet.id, (s) => {
      const copy = [...s.scenes];
      const [moved] = copy.splice(sceneIdx, 1);
      copy.splice(targetIdx, 0, moved);
      return { ...s, scenes: copy };
    });
  };

  const handleCopySceneToSession = (scene: SessionSceneItem, targetSessionId: string) => {
    const target = sessionsDraft.find((s) => s.id === targetSessionId);
    if (!target) return;
    const cloned: SessionSceneItem = {
      ...scene,
      id: makeId('scn'),
      done: false,
      encounterMonsters: scene.encounterMonsters.map((m) => ({ ...m }))
    };
    updateSessionAndSave(
      target.id,
      (s) => ({ ...s, scenes: [...s.scenes, cloned] }),
      `Сцена «${scene.title}» добавлена в сессию #${target.number}`
    );
  };

  const handleImportJson = (imported: ParsedPlotImport, matchedMonsters: number) => {
    const nextSets = [...imported.sceneSets, ...sceneSetsDraft];
    const nextSessions = [...imported.sessions, ...sessionsDraft];
    const nextQuests = [...imported.quests, ...questsDraft];

    const parts: string[] = [];
    if (imported.sceneSets.length > 0) parts.push(`наборов сцен: ${imported.sceneSets.length}`);
    if (imported.sessions.length > 0) parts.push(`сессий: ${imported.sessions.length}`);
    if (imported.quests.length > 0) parts.push(`квестов: ${imported.quests.length}`);
    const bestiaryNote = matchedMonsters > 0 ? ` (привязано монстров Бестиария: ${matchedMonsters})` : '';

    if (imported.sceneSets.length > 0) {
      setPlotSubTab('sceneSets');
      setSelectedPlotSceneSetId(imported.sceneSets[0].id);
    } else if (imported.sessions.length > 0) {
      setPlotSubTab('sessions');
      setSelectedPlotSessionId(imported.sessions[0].id);
    } else if (imported.quests.length > 0) {
      setPlotSubTab('quests');
    }

    persistPlot(nextSessions, nextQuests, `Импортировано (${parts.join(', ')})${bestiaryNote}`, nextSets);
  };

  const nextSessionNumber = useMemo(
    () => sessionsDraft.reduce((acc, s) => Math.max(acc, s.number), 0) + 1,
    [sessionsDraft]
  );

  const currentWorldDateLabel = formatWorldDate(worldQuery.data?.world);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Header */}
      <div
        className="card"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <BookMarked size={22} style={{ color: 'var(--text-gold)' }} />
          <div>
            <h1 style={{ margin: 0, fontFamily: 'var(--font-heading)', fontSize: '1.35rem' }}>
              Сюжет и Сессии
            </h1>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Планировщик кампании для Мастера: сцены, улики, энкаунтеры и квестовые ветки
            </div>
          </div>
          <span className="badge badge-dm">
            <Lock size={12} />
            Только Мастер
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn btn-sm ${plotSubTab === 'sessions' ? 'btn-primary' : ''}`}
              onClick={() => setPlotSubTab('sessions')}
            >
              <ScrollText size={15} />
              Сессии ({sessionsDraft.length})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${plotSubTab === 'sceneSets' ? 'btn-primary' : ''}`}
              onClick={() => setPlotSubTab('sceneSets')}
            >
              <Layers size={15} />
              Наборы сцен ({sceneSetsDraft.length})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${plotSubTab === 'quests' ? 'btn-primary' : ''}`}
              onClick={() => setPlotSubTab('quests')}
            >
              <Flag size={15} />
              Квесты и ветки ({questsDraft.length})
            </button>
          </div>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setImportModalOpen(true)}
            title="Импорт JSON и готовый промпт для генерации в ИИ"
          >
            <FileJson size={14} />
            ИИ-импорт JSON
          </button>

          {hasUnsavedChanges && (
            <button
              type="button"
              className="btn btn-gold btn-sm"
              disabled={savePlotMutation.isPending}
              onClick={() => persistPlot(sessionsDraft, questsDraft, 'Изменения сюжета сохранены')}
            >
              <Save size={14} />
              Сохранить изменения
            </button>
          )}
        </div>
      </div>

      {plotQuery.isLoading ? (
        <div className="card" style={{ color: 'var(--text-muted)' }}>
          Загрузка данных сюжета...
        </div>
      ) : plotSubTab === 'sessions' ? (
        <div className="plot-split-layout">
          {/* Left: Sessions List */}
          <aside className="card plot-sidebar" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <button type="button" className="btn btn-primary" onClick={handleCreateSession}>
              <Plus size={16} />
              Новая сессия
            </button>

            <div style={{ position: 'relative' }}>
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: '10px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)'
                }}
              />
              <input
                className="input"
                style={{ width: '100%', paddingLeft: '30px' }}
                value={sessionSearch}
                onChange={(e) => setSessionSearch(e.target.value)}
                placeholder="Поиск сессий..."
              />
            </div>

            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
              {(['all', 'draft', 'ready', 'done'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`btn btn-sm ${sessionFilter === st ? 'btn-gold' : ''}`}
                  style={{ fontSize: '0.75rem', padding: '4px 8px' }}
                  onClick={() => setSessionFilter(st)}
                >
                  {st === 'all' ? 'Все' : SESSION_STATUS_LABELS[st]}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {filteredSessions.length === 0 ? (
                <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)', padding: '12px 4px' }}>
                  Сессий пока нет. Нажмите «Новая сессия», чтобы спланировать игру.
                </div>
              ) : (
                filteredSessions.map((s) => {
                  const isActive = s.id === activeSession?.id;
                  const doneScenes = s.scenes.filter((sc) => sc.done).length;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className={`list-item-card ${isActive ? 'active' : ''}`}
                      style={{
                        textAlign: 'left',
                        flexDirection: 'column',
                        alignItems: 'stretch',
                        gap: '4px',
                        padding: '10px'
                      }}
                      onClick={() => setSelectedPlotSessionId(s.id)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                        <strong style={{ fontSize: '0.92rem' }}>
                          #{s.number}. {s.title}
                        </strong>
                        <span
                          className={`badge ${s.status === 'ready' ? 'badge-dm' : ''}`}
                          style={{ fontSize: '0.7rem', flexShrink: 0 }}
                        >
                          {SESSION_STATUS_LABELS[s.status]}
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        <span>{s.oerthDate || 'Дата не указана'}</span>
                        <span>
                          Сцены: {doneScenes}/{s.scenes.length}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right: Active Session Workspace */}
          <section style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
            {!activeSession ? (
              <div className="card" style={{ color: 'var(--text-muted)', padding: '24px' }}>
                Выберите сессию слева или создайте новую.
              </div>
            ) : (
              <>
                {/* Session Header & Metadata */}
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${!runMode ? 'btn-primary' : ''}`}
                        onClick={() => setRunMode(false)}
                      >
                        <Edit3 size={14} />
                        Редактор
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${runMode ? 'btn-gold' : ''}`}
                        onClick={() => setRunMode(true)}
                      >
                        <Eye size={14} />
                        Режим ведения
                      </button>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={savePlotMutation.isPending}
                        onClick={() => persistPlot(sessionsDraft, questsDraft, 'Сессия сохранена')}
                      >
                        <Save size={14} />
                        {savePlotMutation.isPending ? 'Сохранение...' : 'Сохранить'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ color: 'var(--text-crimson)' }}
                        onClick={() => handleDeleteSession(activeSession.id)}
                      >
                        <Trash2 size={14} />
                        Удалить
                      </button>
                    </div>
                  </div>

                  {runMode ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <h2 style={{ margin: 0, fontFamily: 'var(--font-heading)', fontSize: '1.3rem' }}>
                          Сессия #{activeSession.number}: {activeSession.title}
                        </h2>
                        <span className="badge badge-dm">{SESSION_STATUS_LABELS[activeSession.status]}</span>
                        {activeSession.oerthDate && (
                          <span className="badge">
                            <Calendar size={12} />
                            {activeSession.oerthDate}
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.82rem' }}>
                        <span>Номер сессии</span>
                        <input
                          className="input"
                          type="number"
                          min={0}
                          value={activeSession.number}
                          onChange={(e) =>
                            updateSessionLocal(activeSession.id, (s) => ({
                              ...s,
                              number: Math.max(0, Number(e.target.value) || 0)
                            }))
                          }
                        />
                      </label>

                      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.82rem', gridColumn: 'span 2' }}>
                        <span>Название сессии</span>
                        <input
                          className="input"
                          value={activeSession.title}
                          onChange={(e) =>
                            updateSessionLocal(activeSession.id, (s) => ({ ...s, title: e.target.value }))
                          }
                          placeholder="Например: Тени под Свободным Городом"
                        />
                      </label>

                      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.82rem' }}>
                        <span>Статус</span>
                        <select
                          className="input"
                          value={activeSession.status}
                          onChange={(e) =>
                            updateSessionAndSave(activeSession.id, (s) => ({
                              ...s,
                              status: e.target.value as CampaignSessionStatus
                            }))
                          }
                        >
                          <option value="draft">Черновик</option>
                          <option value="ready">Готова</option>
                          <option value="done">Проведена</option>
                        </select>
                      </label>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.82rem', gridColumn: 'span 2' }}>
                        <span>Игровая дата Оэрта</span>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          <input
                            className="input"
                            style={{ flex: 1, minWidth: '160px' }}
                            value={activeSession.oerthDate}
                            onChange={(e) =>
                              updateSessionLocal(activeSession.id, (s) => ({ ...s, oerthDate: e.target.value }))
                            }
                            placeholder="14 Готовень, 591 ОЛ"
                          />
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={!currentWorldDateLabel}
                            onClick={() =>
                              updateSessionLocal(activeSession.id, (s) => ({
                                ...s,
                                oerthDate: currentWorldDateLabel
                              }))
                            }
                            title="Подставить текущую дату из Календаря Оэрта"
                          >
                            <Calendar size={14} />
                            Текущая дата Оэрта
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Hook, Goals, NPCs, Loot */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px' }}>
                  <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
                      <Compass size={16} style={{ color: 'var(--text-gold)' }} />
                      Завязка и цели
                    </div>
                    {runMode ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.9rem' }}>
                        {activeSession.hook && (
                          <div>
                            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: '2px' }}>Завязка</div>
                            <div style={{ whiteSpace: 'pre-wrap' }}>
                              <FormattedDiceText
                                text={activeSession.hook}
                                spellIndex={spellIndex}
                                onRoll={handleDiceRoll}
                                onSpellClick={setSpellModalQuery}
                              />
                            </div>
                          </div>
                        )}
                        {activeSession.goals && (
                          <div>
                            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: '2px' }}>Цели сессии</div>
                            <div style={{ whiteSpace: 'pre-wrap' }}>
                              <FormattedDiceText
                                text={activeSession.goals}
                                spellIndex={spellIndex}
                                onRoll={handleDiceRoll}
                                onSpellClick={setSpellModalQuery}
                              />
                            </div>
                          </div>
                        )}
                        {!activeSession.hook && !activeSession.goals && (
                          <span style={{ color: 'var(--text-muted)' }}>Не заполнено</span>
                        )}
                      </div>
                    ) : (
                      <>
                        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.82rem' }}>
                          <span>Завязка (сильный старт)</span>
                          <textarea
                            className="input"
                            rows={3}
                            value={activeSession.hook}
                            onChange={(e) =>
                              updateSessionLocal(activeSession.id, (s) => ({ ...s, hook: e.target.value }))
                            }
                            placeholder="С чего начинается сессия..."
                          />
                        </label>
                        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.82rem' }}>
                          <span>Цели партии и Мастера</span>
                          <textarea
                            className="input"
                            rows={3}
                            value={activeSession.goals}
                            onChange={(e) =>
                              updateSessionLocal(activeSession.id, (s) => ({ ...s, goals: e.target.value }))
                            }
                            placeholder="Ключевые вопросы, на которые должна ответить сессия..."
                          />
                        </label>
                      </>
                    )}
                  </div>

                  <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
                      <Users size={16} style={{ color: 'var(--text-gold)' }} />
                      Ключевые НПС и награды
                    </div>
                    {runMode ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.9rem' }}>
                        {activeSession.npcs && (
                          <div>
                            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: '2px' }}>Ключевые НПС</div>
                            <div style={{ whiteSpace: 'pre-wrap' }}>{activeSession.npcs}</div>
                          </div>
                        )}
                        {activeSession.loot && (
                          <div>
                            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: '2px' }}>Награды и лут</div>
                            <div style={{ whiteSpace: 'pre-wrap' }}>{activeSession.loot}</div>
                          </div>
                        )}
                        {!activeSession.npcs && !activeSession.loot && (
                          <span style={{ color: 'var(--text-muted)' }}>Не заполнено</span>
                        )}
                      </div>
                    ) : (
                      <>
                        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.82rem' }}>
                          <span>Ключевые НПС</span>
                          <textarea
                            className="input"
                            rows={3}
                            value={activeSession.npcs}
                            onChange={(e) =>
                              updateSessionLocal(activeSession.id, (s) => ({ ...s, npcs: e.target.value }))
                            }
                            placeholder="Имена, мотивации, голоса и секреты НПС..."
                          />
                        </label>
                        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.82rem' }}>
                          <span>Награды и сокровища</span>
                          <textarea
                            className="input"
                            rows={3}
                            value={activeSession.loot}
                            onChange={(e) =>
                              updateSessionLocal(activeSession.id, (s) => ({ ...s, loot: e.target.value }))
                            }
                            placeholder="Золото, магические предметы, зацепки..."
                          />
                        </label>
                      </>
                    )}
                  </div>
                </div>

                {/* Clues & Secrets */}
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
                      <KeyRound size={16} style={{ color: 'var(--text-gold)' }} />
                      Улики и тайны ({activeSession.clues.filter((c) => c.found).length}/{activeSession.clues.length})
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <input
                      className="input"
                      style={{ flex: 1, minWidth: '220px' }}
                      value={newClueText}
                      onChange={(e) => setNewClueText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddClue();
                        }
                      }}
                      placeholder="Добавить улику или тайну, которую игроки могут раскрыть..."
                    />
                    <button type="button" className="btn btn-primary btn-sm" onClick={handleAddClue}>
                      <Plus size={14} />
                      Добавить улику
                    </button>
                  </div>

                  {activeSession.clues.length === 0 ? (
                    <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                      Улики ещё не добавлены.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {activeSession.clues.map((clue) => (
                        <div
                          key={clue.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            padding: '8px 10px',
                            borderRadius: '8px',
                            border: '1px solid var(--border-color)',
                            background: clue.found ? 'rgba(34, 197, 94, 0.08)' : 'rgba(0, 0, 0, 0.12)'
                          }}
                        >
                          <label
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              cursor: 'pointer',
                              fontSize: '0.82rem',
                              whiteSpace: 'nowrap',
                              color: clue.found ? 'var(--text-gold)' : 'var(--text-muted)'
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={clue.found}
                              onChange={(e) =>
                                updateSessionAndSave(activeSession.id, (s) => ({
                                  ...s,
                                  clues: s.clues.map((c) =>
                                    c.id === clue.id ? { ...c, found: e.target.checked } : c
                                  )
                                }))
                              }
                            />
                            Найдено игроками
                          </label>

                          {runMode ? (
                            <span
                              style={{
                                flex: 1,
                                fontSize: '0.9rem',
                                textDecoration: clue.found ? 'line-through' : 'none',
                                opacity: clue.found ? 0.75 : 1
                              }}
                            >
                              {clue.text}
                            </span>
                          ) : (
                            <input
                              className="input"
                              style={{ flex: 1 }}
                              value={clue.text}
                              onChange={(e) =>
                                updateSessionLocal(activeSession.id, (s) => ({
                                  ...s,
                                  clues: s.clues.map((c) =>
                                    c.id === clue.id ? { ...c, text: e.target.value } : c
                                  )
                                }))
                              }
                            />
                          )}

                          <button
                            type="button"
                            className="btn-icon"
                            style={{ color: 'var(--text-crimson)' }}
                            title="Удалить улику"
                            onClick={() =>
                              updateSessionAndSave(activeSession.id, (s) => ({
                                ...s,
                                clues: s.clues.filter((c) => c.id !== clue.id)
                              }))
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Scenes in Order */}
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
                      <BookOpen size={16} style={{ color: 'var(--text-gold)' }} />
                      Сцены по порядку ({activeSession.scenes.filter((sc) => sc.done).length}/{activeSession.scenes.length})
                    </div>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {sceneSetsDraft.length > 0 && (
                        <button
                          type="button"
                          className={`btn btn-sm ${scenePickerOpen ? 'btn-gold' : ''}`}
                          onClick={() => setScenePickerOpen((v) => !v)}
                        >
                          <Layers size={14} />
                          Из набора сцен
                        </button>
                      )}
                      <button type="button" className="btn btn-primary btn-sm" onClick={handleAddScene}>
                        <Plus size={14} />
                        Добавить сцену
                      </button>
                    </div>
                  </div>

                  {scenePickerOpen && (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                        padding: '10px',
                        borderRadius: '8px',
                        border: '1px solid var(--border-gold, var(--border-color))',
                        background: 'rgba(201, 154, 69, 0.08)'
                      }}
                    >
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '0.84rem' }}>Вставить готовую сцену в эту сессию:</strong>
                        <input
                          className="input"
                          style={{ flex: 1, minWidth: '180px' }}
                          value={scenePickerQuery}
                          onChange={(e) => setScenePickerQuery(e.target.value)}
                          placeholder="Фильтр по названию набора или сцены..."
                        />
                      </div>
                      {allPreparedScenes.length === 0 ? (
                        <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                          Подходящих сцен в наборах не найдено.
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', maxHeight: '180px', overflowY: 'auto' }}>
                          {allPreparedScenes.map(({ setId, setTitle, scene }) => (
                            <button
                              key={`${setId}-${scene.id}`}
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                handleCopySceneToSession(scene, activeSession.id);
                                setScenePickerOpen(false);
                              }}
                              title={`Из набора «${setTitle}»`}
                            >
                              <Plus size={13} />
                              {scene.title}
                              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>({setTitle})</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {activeSession.scenes.length === 0 ? (
                    <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                      Сцен пока нет. Добавьте первую сцену, чтобы выстроить ход сессии.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      {activeSession.scenes.map((scene, idx) => (
                        <div
                          key={scene.id}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '10px',
                            padding: '12px',
                            borderRadius: '10px',
                            border: '1px solid var(--border-color)',
                            background: scene.done ? 'rgba(34, 197, 94, 0.06)' : 'rgba(0, 0, 0, 0.14)',
                            opacity: scene.done ? 0.85 : 1
                          }}
                        >
                          {/* Scene Header Row */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', gap: '2px' }}>
                              <button
                                type="button"
                                className="btn-icon"
                                disabled={idx === 0}
                                title="Переместить выше"
                                onClick={() => handleMoveScene(idx, -1)}
                              >
                                <ArrowUp size={14} />
                              </button>
                              <button
                                type="button"
                                className="btn-icon"
                                disabled={idx === activeSession.scenes.length - 1}
                                title="Переместить ниже"
                                onClick={() => handleMoveScene(idx, 1)}
                              >
                                <ArrowDown size={14} />
                              </button>
                            </div>

                            <label
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                cursor: 'pointer',
                                fontSize: '0.82rem',
                                fontWeight: 600
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={scene.done}
                                onChange={(e) =>
                                  updateSessionAndSave(activeSession.id, (s) => ({
                                    ...s,
                                    scenes: s.scenes.map((sc) =>
                                      sc.id === scene.id ? { ...sc, done: e.target.checked } : sc
                                    )
                                  }))
                                }
                              />
                              Пройдено
                            </label>

                            {runMode ? (
                              <>
                                <strong style={{ flex: 1, fontSize: '1rem' }}>
                                  {idx + 1}. {scene.title}
                                </strong>
                                <span className="badge">{SCENE_KIND_LABELS[scene.kind]}</span>
                              </>
                            ) : (
                              <>
                                <input
                                  className="input"
                                  style={{ flex: 1, minWidth: '180px', fontWeight: 700 }}
                                  value={scene.title}
                                  onChange={(e) =>
                                    updateSessionLocal(activeSession.id, (s) => ({
                                      ...s,
                                      scenes: s.scenes.map((sc) =>
                                        sc.id === scene.id ? { ...sc, title: e.target.value } : sc
                                      )
                                    }))
                                  }
                                  placeholder="Название сцены"
                                />
                                <select
                                  className="input"
                                  value={scene.kind}
                                  onChange={(e) =>
                                    updateSessionAndSave(activeSession.id, (s) => ({
                                      ...s,
                                      scenes: s.scenes.map((sc) =>
                                        sc.id === scene.id
                                          ? { ...sc, kind: e.target.value as SessionSceneKind }
                                          : sc
                                      )
                                    }))
                                  }
                                >
                                  {Object.entries(SCENE_KIND_LABELS).map(([k, label]) => (
                                    <option key={k} value={k}>
                                      {label}
                                    </option>
                                  ))}
                                </select>
                              </>
                            )}

                            <button
                              type="button"
                              className="btn-icon"
                              style={{ color: 'var(--text-crimson)' }}
                              title="Удалить сцену"
                              onClick={() =>
                                updateSessionAndSave(activeSession.id, (s) => ({
                                  ...s,
                                  scenes: s.scenes.filter((sc) => sc.id !== scene.id)
                                }))
                              }
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>

                          {/* Read Aloud Box */}
                          {(!runMode || scene.readAloud.trim()) && (
                            <div className="plot-read-aloud">
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  fontSize: '0.78rem',
                                  fontWeight: 700,
                                  color: 'var(--text-gold)',
                                  marginBottom: '6px'
                                }}
                              >
                                <Quote size={14} />
                                Зачитать вслух
                              </div>
                              {runMode ? (
                                <div style={{ fontStyle: 'italic', whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>
                                  {scene.readAloud}
                                </div>
                              ) : (
                                <textarea
                                  className="input"
                                  rows={2}
                                  style={{ width: '100%', fontStyle: 'italic' }}
                                  value={scene.readAloud}
                                  onChange={(e) =>
                                    updateSessionLocal(activeSession.id, (s) => ({
                                      ...s,
                                      scenes: s.scenes.map((sc) =>
                                        sc.id === scene.id ? { ...sc, readAloud: e.target.value } : sc
                                      )
                                    }))
                                  }
                                  placeholder="Художественное описание сцены, которое вы зачитаете игрокам..."
                                />
                              )}
                            </div>
                          )}

                          {/* DM Notes with FormattedDiceText */}
                          {(!runMode || scene.dmNotes.trim()) && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                                Заметки Мастера (поддерживаются кубы, напр. 1к20+5, и названия заклинаний)
                              </div>
                              {!runMode && (
                                <textarea
                                  className="input"
                                  rows={3}
                                  value={scene.dmNotes}
                                  onChange={(e) =>
                                    updateSessionLocal(activeSession.id, (s) => ({
                                      ...s,
                                      scenes: s.scenes.map((sc) =>
                                        sc.id === scene.id ? { ...sc, dmNotes: e.target.value } : sc
                                      )
                                    }))
                                  }
                                  placeholder="Сложности проверок, тактика врагов, тайные события (например: Спасбросок Ловкости СЛ 14 или 2к6 урона огнём)..."
                                />
                              )}
                              {scene.dmNotes.trim() && (
                                <div
                                  style={{
                                    padding: '8px 10px',
                                    borderRadius: '6px',
                                    background: 'rgba(0, 0, 0, 0.12)',
                                    fontSize: '0.88rem',
                                    lineHeight: 1.55,
                                    whiteSpace: 'pre-wrap'
                                  }}
                                >
                                  <FormattedDiceText
                                    text={scene.dmNotes}
                                    labelPrefix={scene.title}
                                    spellIndex={spellIndex}
                                    onRoll={handleDiceRoll}
                                    onSpellClick={setSpellModalQuery}
                                  />
                                </div>
                              )}
                            </div>
                          )}

                          {/* Scene Encounter Monsters */}
                          <SceneMonsterPicker
                            monsters={scene.encounterMonsters}
                            isLaunching={launchingSceneId === scene.id}
                            onLaunchCombat={() => void handleLaunchSceneToCombat(scene)}
                            onChange={(nextMonsters) =>
                              updateSessionAndSave(activeSession.id, (s) => ({
                                ...s,
                                scenes: s.scenes.map((sc) =>
                                  sc.id === scene.id ? { ...sc, encounterMonsters: nextMonsters } : sc
                                )
                              }))
                            }
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Session Recap + Publish to Party Chronicle */}
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
                      <ScrollText size={16} style={{ color: 'var(--text-gold)' }} />
                      Итог сессии
                    </div>
                    <button
                      type="button"
                      className="btn btn-gold btn-sm"
                      disabled={publishRecapMutation.isPending || !activeSession.recap.trim()}
                      onClick={() => publishRecapMutation.mutate(activeSession)}
                    >
                      <Send size={14} />
                      {publishRecapMutation.isPending
                        ? 'Публикация...'
                        : 'Опубликовать пересказ в Хронику партии'}
                    </button>
                  </div>

                  <textarea
                    className="input"
                    rows={4}
                    value={activeSession.recap}
                    onChange={(e) =>
                      updateSessionLocal(activeSession.id, (s) => ({ ...s, recap: e.target.value }))
                    }
                    placeholder="Краткий пересказ произошедшего на сессии для Хроники партии..."
                  />
                </div>
              </>
            )}
          </section>
        </div>
      ) : plotSubTab === 'sceneSets' ? (
        /* Prepared Scene Sets Subtab */
        <div className="plot-split-layout">
          {/* Left: Scene Sets List */}
          <aside className="card plot-sidebar" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <button type="button" className="btn btn-primary" onClick={handleCreateSceneSet}>
              <Plus size={16} />
              Новый набор сцен
            </button>

            <div style={{ position: 'relative' }}>
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: '10px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)'
                }}
              />
              <input
                className="input"
                style={{ width: '100%', paddingLeft: '30px' }}
                value={sceneSetSearch}
                onChange={(e) => setSceneSetSearch(e.target.value)}
                placeholder="Поиск наборов и сцен..."
              />
            </div>

            {sceneSetCategories.length > 0 && (
              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${sceneSetCategoryFilter === 'all' ? 'btn-gold' : ''}`}
                  style={{ fontSize: '0.75rem', padding: '4px 8px' }}
                  onClick={() => setSceneSetCategoryFilter('all')}
                >
                  Все
                </button>
                {sceneSetCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`btn btn-sm ${sceneSetCategoryFilter === cat ? 'btn-gold' : ''}`}
                    style={{ fontSize: '0.75rem', padding: '4px 8px' }}
                    onClick={() => setSceneSetCategoryFilter(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {filteredSceneSets.length === 0 ? (
                <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)', padding: '12px 4px' }}>
                  Наборов сцен пока нет. Создайте вручную или импортируйте пачку сцен через «ИИ-импорт JSON».
                </div>
              ) : (
                filteredSceneSets.map((set) => {
                  const isActive = set.id === activeSceneSet?.id;
                  const usedScenes = set.scenes.filter((sc) => sc.done).length;
                  return (
                    <button
                      key={set.id}
                      type="button"
                      className={`list-item-card ${isActive ? 'active' : ''}`}
                      style={{
                        textAlign: 'left',
                        flexDirection: 'column',
                        alignItems: 'stretch',
                        gap: '4px',
                        padding: '10px'
                      }}
                      onClick={() => setSelectedPlotSceneSetId(set.id)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                        <strong style={{ fontSize: '0.92rem' }}>{set.title}</strong>
                        {set.category && (
                          <span className="badge" style={{ fontSize: '0.7rem', flexShrink: 0 }}>
                            {set.category}
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        <span>Сцен: {set.scenes.length}</span>
                        <span>Использовано: {usedScenes}/{set.scenes.length}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right: Active Scene Set Workspace */}
          <section style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
            {!activeSceneSet ? (
              <div className="card" style={{ color: 'var(--text-muted)', padding: '24px' }}>
                Выберите набор сцен слева, создайте новый или воспользуйтесь кнопкой «ИИ-импорт JSON».
              </div>
            ) : (
              <>
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${!runMode ? 'btn-primary' : ''}`}
                        onClick={() => setRunMode(false)}
                      >
                        <Edit3 size={14} />
                        Редактор
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${runMode ? 'btn-gold' : ''}`}
                        onClick={() => setRunMode(true)}
                      >
                        <Eye size={14} />
                        Режим ведения
                      </button>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={savePlotMutation.isPending}
                        onClick={() => persistPlot(sessionsDraft, questsDraft, 'Набор сцен сохранён')}
                      >
                        <Save size={14} />
                        {savePlotMutation.isPending ? 'Сохранение...' : 'Сохранить'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ color: 'var(--text-crimson)' }}
                        onClick={() => handleDeleteSceneSet(activeSceneSet.id)}
                      >
                        <Trash2 size={14} />
                        Удалить набор
                      </button>
                    </div>
                  </div>

                  {runMode ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <h2 style={{ margin: 0, fontFamily: 'var(--font-heading)', fontSize: '1.3rem' }}>
                          {activeSceneSet.title}
                        </h2>
                        {activeSceneSet.category && <span className="badge badge-dm">{activeSceneSet.category}</span>}
                      </div>
                      {activeSceneSet.description && (
                        <div style={{ fontSize: '0.88rem', color: 'var(--text-muted)', whiteSpace: 'pre-wrap' }}>
                          {activeSceneSet.description}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.82rem', gridColumn: 'span 2' }}>
                        <span>Название набора сцен</span>
                        <input
                          className="input"
                          value={activeSceneSet.title}
                          onChange={(e) =>
                            updateSceneSetLocal(activeSceneSet.id, (s) => ({ ...s, title: e.target.value }))
                          }
                          placeholder="Например: Дорожные засады и встречи на тракте"
                        />
                      </label>

                      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.82rem' }}>
                        <span>Категория / тег</span>
                        <input
                          className="input"
                          list="plot-sceneset-categories"
                          value={activeSceneSet.category}
                          onChange={(e) =>
                            updateSceneSetLocal(activeSceneSet.id, (s) => ({ ...s, category: e.target.value }))
                          }
                          placeholder="Дорога, Город, Таверна..."
                        />
                        <datalist id="plot-sceneset-categories">
                          {SCENE_SET_CATEGORY_PRESETS.map((c) => (
                            <option key={c} value={c} />
                          ))}
                        </datalist>
                      </label>

                      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.82rem', gridColumn: '1 / -1' }}>
                        <span>Описание набора (уровень отряда, регион, когда использовать)</span>
                        <textarea
                          className="input"
                          rows={2}
                          value={activeSceneSet.description}
                          onChange={(e) =>
                            updateSceneSetLocal(activeSceneSet.id, (s) => ({ ...s, description: e.target.value }))
                          }
                          placeholder="Краткая заметка, для каких ситуаций подходит этот набор..."
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* Scenes inside Scene Set */}
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
                      <Layers size={16} style={{ color: 'var(--text-gold)' }} />
                      Готовые сцены ({activeSceneSet.scenes.filter((sc) => sc.done).length}/{activeSceneSet.scenes.length} использовано)
                    </div>
                    <button type="button" className="btn btn-primary btn-sm" onClick={handleAddSceneToSet}>
                      <Plus size={14} />
                      Добавить сцену
                    </button>
                  </div>

                  {activeSceneSet.scenes.length === 0 ? (
                    <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                      В этом наборе пока нет сцен. Добавьте первую сцену или загрузите через «ИИ-импорт JSON».
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      {activeSceneSet.scenes.map((scene, idx) => (
                        <div
                          key={scene.id}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '10px',
                            padding: '12px',
                            borderRadius: '10px',
                            border: '1px solid var(--border-color)',
                            background: scene.done ? 'rgba(34, 197, 94, 0.06)' : 'rgba(0, 0, 0, 0.14)',
                            opacity: scene.done ? 0.85 : 1
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', gap: '2px' }}>
                              <button
                                type="button"
                                className="btn-icon"
                                disabled={idx === 0}
                                title="Переместить выше"
                                onClick={() => handleMoveSceneInSet(idx, -1)}
                              >
                                <ArrowUp size={14} />
                              </button>
                              <button
                                type="button"
                                className="btn-icon"
                                disabled={idx === activeSceneSet.scenes.length - 1}
                                title="Переместить ниже"
                                onClick={() => handleMoveSceneInSet(idx, 1)}
                              >
                                <ArrowDown size={14} />
                              </button>
                            </div>

                            <label
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                cursor: 'pointer',
                                fontSize: '0.82rem',
                                fontWeight: 600
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={scene.done}
                                onChange={(e) =>
                                  updateSceneSetAndSave(activeSceneSet.id, (s) => ({
                                    ...s,
                                    scenes: s.scenes.map((sc) =>
                                      sc.id === scene.id ? { ...sc, done: e.target.checked } : sc
                                    )
                                  }))
                                }
                              />
                              Использовано
                            </label>

                            {runMode ? (
                              <>
                                <strong style={{ flex: 1, fontSize: '1rem' }}>
                                  {idx + 1}. {scene.title}
                                </strong>
                                <span className="badge">{SCENE_KIND_LABELS[scene.kind]}</span>
                              </>
                            ) : (
                              <>
                                <input
                                  className="input"
                                  style={{ flex: 1, minWidth: '180px', fontWeight: 700 }}
                                  value={scene.title}
                                  onChange={(e) =>
                                    updateSceneSetLocal(activeSceneSet.id, (s) => ({
                                      ...s,
                                      scenes: s.scenes.map((sc) =>
                                        sc.id === scene.id ? { ...sc, title: e.target.value } : sc
                                      )
                                    }))
                                  }
                                  placeholder="Название сцены"
                                />
                                <select
                                  className="input"
                                  value={scene.kind}
                                  onChange={(e) =>
                                    updateSceneSetAndSave(activeSceneSet.id, (s) => ({
                                      ...s,
                                      scenes: s.scenes.map((sc) =>
                                        sc.id === scene.id
                                          ? { ...sc, kind: e.target.value as SessionSceneKind }
                                          : sc
                                      )
                                    }))
                                  }
                                >
                                  {Object.entries(SCENE_KIND_LABELS).map(([k, label]) => (
                                    <option key={k} value={k}>
                                      {label}
                                    </option>
                                  ))}
                                </select>
                              </>
                            )}

                            {sessionsDraft.length > 0 && (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                <Copy size={13} style={{ color: 'var(--text-gold)' }} />
                                <select
                                  className="input"
                                  style={{ width: 'auto', padding: '4px 8px', fontSize: '0.78rem' }}
                                  defaultValue=""
                                  onChange={(e) => {
                                    if (!e.target.value) return;
                                    handleCopySceneToSession(scene, e.target.value);
                                    e.target.value = '';
                                  }}
                                >
                                  <option value="">Вставить в сессию...</option>
                                  {sessionsDraft.map((sess) => (
                                    <option key={sess.id} value={sess.id}>
                                      #{sess.number}. {sess.title}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}

                            <button
                              type="button"
                              className="btn-icon"
                              style={{ color: 'var(--text-crimson)' }}
                              title="Удалить сцену"
                              onClick={() =>
                                updateSceneSetAndSave(activeSceneSet.id, (s) => ({
                                  ...s,
                                  scenes: s.scenes.filter((sc) => sc.id !== scene.id)
                                }))
                              }
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>

                          {(!runMode || scene.readAloud.trim()) && (
                            <div className="plot-read-aloud">
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  fontSize: '0.78rem',
                                  fontWeight: 700,
                                  color: 'var(--text-gold)',
                                  marginBottom: '6px'
                                }}
                              >
                                <Quote size={14} />
                                Зачитать вслух
                              </div>
                              {runMode ? (
                                <div style={{ fontStyle: 'italic', whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>
                                  {scene.readAloud}
                                </div>
                              ) : (
                                <textarea
                                  className="input"
                                  rows={2}
                                  style={{ width: '100%', fontStyle: 'italic' }}
                                  value={scene.readAloud}
                                  onChange={(e) =>
                                    updateSceneSetLocal(activeSceneSet.id, (s) => ({
                                      ...s,
                                      scenes: s.scenes.map((sc) =>
                                        sc.id === scene.id ? { ...sc, readAloud: e.target.value } : sc
                                      )
                                    }))
                                  }
                                  placeholder="Художественное описание сцены, которое вы зачитаете игрокам..."
                                />
                              )}
                            </div>
                          )}

                          {(!runMode || scene.dmNotes.trim()) && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                                Заметки Мастера (кубы 1к20+5 и заклинания кликабельны)
                              </div>
                              {!runMode && (
                                <textarea
                                  className="input"
                                  rows={3}
                                  value={scene.dmNotes}
                                  onChange={(e) =>
                                    updateSceneSetLocal(activeSceneSet.id, (s) => ({
                                      ...s,
                                      scenes: s.scenes.map((sc) =>
                                        sc.id === scene.id ? { ...sc, dmNotes: e.target.value } : sc
                                      )
                                    }))
                                  }
                                  placeholder="СЛ проверок, тактика врагов, награды, развилки..."
                                />
                              )}
                              {scene.dmNotes.trim() && (
                                <div
                                  style={{
                                    padding: '8px 10px',
                                    borderRadius: '6px',
                                    background: 'rgba(0, 0, 0, 0.12)',
                                    fontSize: '0.88rem',
                                    lineHeight: 1.55,
                                    whiteSpace: 'pre-wrap'
                                  }}
                                >
                                  <FormattedDiceText
                                    text={scene.dmNotes}
                                    labelPrefix={scene.title}
                                    spellIndex={spellIndex}
                                    onRoll={handleDiceRoll}
                                    onSpellClick={setSpellModalQuery}
                                  />
                                </div>
                              )}
                            </div>
                          )}

                          <SceneMonsterPicker
                            monsters={scene.encounterMonsters}
                            isLaunching={launchingSceneId === scene.id}
                            onLaunchCombat={() => void handleLaunchSceneToCombat(scene)}
                            onChange={(nextMonsters) =>
                              updateSceneSetAndSave(activeSceneSet.id, (s) => ({
                                ...s,
                                scenes: s.scenes.map((sc) =>
                                  sc.id === scene.id ? { ...sc, encounterMonsters: nextMonsters } : sc
                                )
                              }))
                            }
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      ) : (
        /* Quests & Plot Threads Subtab */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div
            className="card"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px'
            }}
          >
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {(['all', 'active', 'background', 'completed', 'failed'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`btn btn-sm ${questFilter === st ? 'btn-gold' : ''}`}
                  onClick={() => setQuestFilter(st)}
                >
                  {st === 'all' ? 'Все' : QUEST_STATUS_LABELS[st]}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                className="input"
                style={{ minWidth: '200px' }}
                value={questSearch}
                onChange={(e) => setQuestSearch(e.target.value)}
                placeholder="Поиск по квестам..."
              />
              <button type="button" className="btn btn-primary btn-sm" onClick={handleCreateQuest}>
                <Plus size={14} />
                Новый квест
              </button>
            </div>
          </div>

          {filteredQuests.length === 0 ? (
            <div className="card" style={{ color: 'var(--text-muted)', padding: '24px' }}>
              Квестов по выбранному фильтру пока нет. Нажмите «Новый квест», чтобы добавить сюжетную ветку.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '14px' }}>
              {filteredQuests.map((quest) => {
                const isEditing = editingQuestId === quest.id;
                return (
                  <div
                    key={quest.id}
                    className="card"
                    style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flex: 1 }}>
                        {quest.status === 'completed' ? (
                          <CheckCircle2 size={16} style={{ color: '#22c55e', flexShrink: 0 }} />
                        ) : (
                          <Circle size={16} style={{ color: 'var(--text-gold)', flexShrink: 0 }} />
                        )}
                        {isEditing ? (
                          <input
                            className="input"
                            style={{ flex: 1, fontWeight: 700 }}
                            value={quest.title}
                            onChange={(e) =>
                              updateQuestLocal(quest.id, (q) => ({ ...q, title: e.target.value }))
                            }
                            placeholder="Название квеста"
                          />
                        ) : (
                          <h3 style={{ margin: 0, fontSize: '1.05rem', fontFamily: 'var(--font-heading)' }}>
                            {quest.title}
                          </h3>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                        {isEditing ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              setEditingQuestId(null);
                              persistPlot(sessionsDraft, questsDraft, 'Квест сохранён');
                            }}
                          >
                            <Check size={14} />
                            Готово
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setEditingQuestId(quest.id)}
                          >
                            <Edit3 size={14} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-icon"
                          style={{ color: 'var(--text-crimson)' }}
                          title="Удалить квест"
                          onClick={() => handleDeleteQuest(quest.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <select
                        className="input"
                        style={{ width: 'auto', padding: '4px 8px', fontSize: '0.8rem' }}
                        value={quest.status}
                        onChange={(e) => {
                          const nextStatus = e.target.value as CampaignQuestStatus;
                          const nextQuests = questsDraft.map((q) =>
                            q.id === quest.id
                              ? { ...q, status: nextStatus, updatedAt: new Date().toISOString() }
                              : q
                          );
                          persistPlot(sessionsDraft, nextQuests);
                        }}
                      >
                        {Object.entries(QUEST_STATUS_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>

                      {!isEditing && quest.oerthDate && (
                        <span className="badge" style={{ fontSize: '0.75rem' }}>
                          <Calendar size={12} />
                          {quest.oerthDate}
                        </span>
                      )}
                    </div>

                    {isEditing ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <input
                          className="input"
                          value={quest.giver}
                          onChange={(e) =>
                            updateQuestLocal(quest.id, (q) => ({ ...q, giver: e.target.value }))
                          }
                          placeholder="Заказчик / источник"
                        />
                        <input
                          className="input"
                          value={quest.location}
                          onChange={(e) =>
                            updateQuestLocal(quest.id, (q) => ({ ...q, location: e.target.value }))
                          }
                          placeholder="Локация"
                        />
                        <input
                          className="input"
                          value={quest.reward}
                          onChange={(e) =>
                            updateQuestLocal(quest.id, (q) => ({ ...q, reward: e.target.value }))
                          }
                          placeholder="Награда"
                        />
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <input
                            className="input"
                            style={{ flex: 1 }}
                            value={quest.oerthDate}
                            onChange={(e) =>
                              updateQuestLocal(quest.id, (q) => ({ ...q, oerthDate: e.target.value }))
                            }
                            placeholder="Дата Оэрта"
                          />
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={!currentWorldDateLabel}
                            onClick={() =>
                              updateQuestLocal(quest.id, (q) => ({ ...q, oerthDate: currentWorldDateLabel }))
                            }
                          >
                            <Calendar size={13} />
                          </button>
                        </div>
                        <textarea
                          className="input"
                          rows={3}
                          value={quest.description}
                          onChange={(e) =>
                            updateQuestLocal(quest.id, (q) => ({ ...q, description: e.target.value }))
                          }
                          placeholder="Описание квеста и зацепки..."
                        />
                        <textarea
                          className="input"
                          rows={3}
                          value={quest.dmNotes}
                          onChange={(e) =>
                            updateQuestLocal(quest.id, (q) => ({ ...q, dmNotes: e.target.value }))
                          }
                          placeholder="Секретные заметки Мастера (истинная подоплёка, последствия)..."
                        />
                      </div>
                    ) : (
                      <>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                          {quest.giver && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <Users size={13} /> {quest.giver}
                            </span>
                          )}
                          {quest.location && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <MapPin size={13} /> {quest.location}
                            </span>
                          )}
                          {quest.reward && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: 'var(--text-gold)' }}>
                              <Trophy size={13} /> {quest.reward}
                            </span>
                          )}
                        </div>

                        {quest.description && (
                          <div style={{ fontSize: '0.88rem', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                            {quest.description}
                          </div>
                        )}

                        {quest.dmNotes && (
                          <div
                            style={{
                              padding: '8px 10px',
                              borderRadius: '8px',
                              border: '1px dashed var(--border-color)',
                              background: 'rgba(0, 0, 0, 0.14)',
                              fontSize: '0.84rem',
                              lineHeight: 1.5
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontSize: '0.75rem',
                                fontWeight: 700,
                                color: 'var(--text-gold)',
                                marginBottom: '4px'
                              }}
                            >
                              <Lock size={12} />
                              Секретные заметки Мастера
                            </div>
                            <div style={{ whiteSpace: 'pre-wrap' }}>
                              <FormattedDiceText
                                text={quest.dmNotes}
                                labelPrefix={quest.title}
                                spellIndex={spellIndex}
                                onRoll={handleDiceRoll}
                                onSpellClick={setSpellModalQuery}
                              />
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <PlotJsonImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        nextSessionNumber={nextSessionNumber}
        currentPlotData={{
          sceneSets: sceneSetsDraft,
          sessions: sessionsDraft,
          quests: questsDraft
        }}
        onImport={handleImportJson}
      />
    </div>
  );
}
