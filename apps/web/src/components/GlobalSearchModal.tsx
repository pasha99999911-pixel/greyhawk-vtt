import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { canAccessTab, type CombatStateDto } from '@greyhawk/shared';
import {
  BookMarked,
  BookOpen,
  ExternalLink,
  Flag,
  Flame,
  Layers,
  Lock,
  MapPin,
  Search,
  Shield,
  Skull,
  Sparkles,
  Swords,
  X
} from 'lucide-react';
import { useEffectiveViewer } from '../hooks/useAuth';
import { apiFetch } from '../lib/api';
import { abilityMod } from '../features/combat/combatMath';
import { useUiStore, type MechanicsSubTab } from '../stores/uiStore';

type SearchResultKind =
  | 'monster'
  | 'spell'
  | 'feat'
  | 'entry'
  | 'class_feature'
  | 'lore'
  | 'map'
  | 'dm_note'
  | 'plot_session'
  | 'plot_scene_set'
  | 'plot_quest';

interface GlobalSearchItem {
  kind: SearchResultKind;
  id: string;
  title: string;
  subtitle: string;
  snippet?: string;
  category?: string;
  meta?: Record<string, unknown>;
}

const KIND_LABELS: Record<SearchResultKind, string> = {
  monster: 'Монстр',
  spell: 'Заклинание',
  feat: 'Черта',
  entry: 'Справочник',
  class_feature: 'Умение класса',
  lore: 'Лор',
  map: 'Карта',
  dm_note: 'Заметка ДМ',
  plot_session: 'Сессия',
  plot_scene_set: 'Набор сцен',
  plot_quest: 'Квест'
};

function KindIcon({ kind }: { kind: SearchResultKind }) {
  switch (kind) {
    case 'monster':
      return <Skull size={15} style={{ color: 'var(--text-crimson)' }} />;
    case 'spell':
      return <Sparkles size={15} style={{ color: 'var(--text-gold)' }} />;
    case 'class_feature':
      return <Shield size={15} style={{ color: 'var(--text-gold)' }} />;
    case 'feat':
    case 'entry':
      return <Flame size={15} />;
    case 'lore':
      return <BookOpen size={15} />;
    case 'map':
      return <MapPin size={15} />;
    case 'dm_note':
      return <Lock size={15} style={{ color: 'var(--text-gold)' }} />;
    case 'plot_session':
      return <BookMarked size={15} style={{ color: 'var(--text-gold)' }} />;
    case 'plot_scene_set':
      return <Layers size={15} style={{ color: 'var(--text-gold)' }} />;
    case 'plot_quest':
      return <Flag size={15} style={{ color: 'var(--text-gold)' }} />;
  }
}

export function GlobalSearchModal() {
  const open = useUiStore((s) => s.globalSearchOpen);
  const setOpen = useUiStore((s) => s.setGlobalSearchOpen);
  const setActiveTab = useUiStore((s) => s.setActiveTab);
  const setMechanicsSubTab = useUiStore((s) => s.setMechanicsSubTab);
  const setSelectedBestiaryMonsterId = useUiStore((s) => s.setSelectedBestiaryMonsterId);
  const setSelectedCompendiumEntrySlug = useUiStore((s) => s.setSelectedCompendiumEntrySlug);
  const setSelectedClassFeature = useUiStore((s) => s.setSelectedClassFeature);
  const setSelectedLoreEntryId = useUiStore((s) => s.setSelectedLoreEntryId);
  const setSelectedMapMarkerId = useUiStore((s) => s.setSelectedMapMarkerId);
  const setSelectedPlotSessionId = useUiStore((s) => s.setSelectedPlotSessionId);
  const setSelectedPlotSceneSetId = useUiStore((s) => s.setSelectedPlotSceneSetId);
  const setPlotSubTab = useUiStore((s) => s.setPlotSubTab);
  const setSpellModalQuery = useUiStore((s) => s.setSpellModalQuery);
  const showToast = useUiStore((s) => s.showToast);

  const { isDm, viewer } = useEffectiveViewer();
  const queryClient = useQueryClient();

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Global Ctrl+K / Cmd+K shortcut (works regardless of keyboard layout via e.code)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') {
        e.preventDefault();
        setOpen(!useUiStore.getState().globalSearchOpen);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setOpen]);

  useEffect(() => {
    if (open) {
      setSelectedIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query.trim()), 180);
    return () => window.clearTimeout(t);
  }, [query]);

  const searchQuery = useQuery({
    queryKey: ['global-search', debouncedQuery, isDm, viewer?.id ?? 'guest'],
    queryFn: () =>
      apiFetch<{ items: GlobalSearchItem[]; total: number }>(
        `/api/search?q=${encodeURIComponent(debouncedQuery)}&limit=32`
      ),
    enabled: open && debouncedQuery.length >= 2,
    staleTime: 15_000
  });

  const addMonsterToCombatMutation = useMutation({
    mutationFn: async (item: GlobalSearchItem) => {
      const current = await apiFetch<{ combat: CombatStateDto }>('/api/combat');
      const m = item.meta ?? {};
      const hpVal = Number(m.hp) || 10;
      const acVal = Number(m.ac) || 10;
      const dexMod =
        m.stats && typeof m.stats === 'object'
          ? abilityMod((m.stats as Record<string, unknown>).dex ?? 10)
          : 0;
      const initRoll = Math.floor(Math.random() * 20) + 1 + dexMod;
      const newCombatant = {
        id: `cmb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        monsterId: item.id,
        cr: typeof m.cr === 'string' ? m.cr : undefined,
        name: item.title,
        hp: hpVal,
        maxHp: hpVal,
        tempHp: 0,
        ac: acVal,
        initiative: initRoll,
        dexMod,
        isPlayer: false,
        isHorde: Boolean(m.isHorde),
        defenses: {
          dr: typeof m.dr === 'string' ? m.dr : undefined,
          di: typeof m.di === 'string' ? m.di : undefined,
          dv: typeof m.dv === 'string' ? m.dv : undefined,
          ci: typeof m.ci === 'string' ? m.ci : undefined
        },
        conditions: []
      };
      await apiFetch('/api/combat', {
        method: 'PATCH',
        body: JSON.stringify({
          combatants: [...current.combat.combatants, newCombatant]
        })
      });
      return newCombatant;
    },
    onSuccess: (added) => {
      void queryClient.invalidateQueries({ queryKey: ['combat'] });
      showToast(`«${added.name}» добавлен в бой (иниц. ${added.initiative})`);
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'Ошибка добавления в бой', 'err')
  });

  const items = searchQuery.data?.items ?? [];
  const activeItem = items[selectedIndex] ?? items[0] ?? null;

  const navigateToItem = (item: GlobalSearchItem) => {
    if (item.kind === 'spell') {
      setOpen(false);
      setSpellModalQuery(item.title);
      return;
    }

    if (item.kind === 'monster') {
      if (canAccessTab('mechanics', viewer, isDm)) {
        setMechanicsSubTab('bestiary');
        setSelectedBestiaryMonsterId(item.id);
        setActiveTab('mechanics');
      }
      setOpen(false);
      return;
    }

    if (item.kind === 'feat') {
      if (canAccessTab('mechanics', viewer, isDm)) {
        setMechanicsSubTab('feats');
        setActiveTab('mechanics');
      }
      setOpen(false);
      return;
    }

    if (item.kind === 'entry') {
      const cat = item.category;
      const subMap: Record<string, MechanicsSubTab> = {
        race: 'races',
        class: 'classes',
        background: 'backgrounds',
        equipment: 'equipment'
      };
      if (canAccessTab('mechanics', viewer, isDm)) {
        setSelectedCompendiumEntrySlug(item.id);
        setSelectedClassFeature(null);
        setMechanicsSubTab(subMap[cat ?? ''] ?? 'equipment');
        setActiveTab('mechanics');
      }
      setOpen(false);
      return;
    }

    if (item.kind === 'class_feature') {
      const meta = item.meta ?? {};
      const classSlug = typeof meta.classSlug === 'string' ? meta.classSlug : '';
      if (classSlug && canAccessTab('mechanics', viewer, isDm)) {
        setSelectedCompendiumEntrySlug(classSlug);
        setSelectedClassFeature({
          classSlug,
          featureId: typeof meta.featureId === 'string' ? meta.featureId : undefined,
          featureName: typeof meta.featureName === 'string' ? meta.featureName : undefined,
          subclassId: typeof meta.subclassId === 'string' ? meta.subclassId : undefined,
          subclassName: typeof meta.subclassName === 'string' ? meta.subclassName : undefined,
          nonce: Date.now()
        });
        setMechanicsSubTab('classes');
        setActiveTab('mechanics');
      }
      setOpen(false);
      return;
    }

    if (item.kind === 'lore') {
      if (canAccessTab('lore', viewer, isDm)) {
        setSelectedLoreEntryId(item.id);
        setActiveTab('lore');
      }
      setOpen(false);
      return;
    }

    if (item.kind === 'map') {
      if (canAccessTab('map', viewer, isDm)) {
        setSelectedMapMarkerId(item.id);
        setActiveTab('map');
      }
      setOpen(false);
      return;
    }

    if (item.kind === 'dm_note') {
      if (canAccessTab('party', viewer, isDm)) {
        setActiveTab('party');
      }
      setOpen(false);
      return;
    }

    if (item.kind === 'plot_session') {
      if (canAccessTab('plot', viewer, isDm)) {
        const sessionId = typeof item.meta?.sessionId === 'string' ? item.meta.sessionId : item.id;
        setPlotSubTab('sessions');
        setSelectedPlotSessionId(sessionId);
        setActiveTab('plot');
      }
      setOpen(false);
      return;
    }

    if (item.kind === 'plot_scene_set') {
      if (canAccessTab('plot', viewer, isDm)) {
        const sceneSetId = typeof item.meta?.sceneSetId === 'string' ? item.meta.sceneSetId : item.id;
        setPlotSubTab('sceneSets');
        setSelectedPlotSceneSetId(sceneSetId);
        setActiveTab('plot');
      }
      setOpen(false);
      return;
    }

    if (item.kind === 'plot_quest') {
      if (canAccessTab('plot', viewer, isDm)) {
        setPlotSubTab('quests');
        setActiveTab('plot');
      }
      setOpen(false);
    }
  };

  if (!open) return null;

  return (
    <div className="modal-overlay" onClick={() => setOpen(false)}>
      <div
        className="modal-dialog"
        style={{
          width: 'min(820px, 96vw)',
          maxHeight: '86vh',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px'
        }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            setOpen(false);
          } else if (e.key === 'ArrowDown' && items.length > 0) {
            e.preventDefault();
            setSelectedIndex((prev) => (prev + 1) % items.length);
          } else if (e.key === 'ArrowUp' && items.length > 0) {
            e.preventDefault();
            setSelectedIndex((prev) => (prev - 1 + items.length) % items.length);
          } else if (e.key === 'Enter' && activeItem) {
            e.preventDefault();
            navigateToItem(activeItem);
          }
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', borderBottom: '1px solid var(--border-color)', paddingBottom: '10px' }}>
          <Search size={18} style={{ color: 'var(--text-gold)', flexShrink: 0 }} />
          <input
            ref={inputRef}
            className="input"
            style={{ flex: 1, fontSize: '1rem' }}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Быстрый поиск по всему сайту: заклинания, монстры, лор, снаряжение, карта..."
          />
          <span className="badge" style={{ fontSize: '0.72rem' }}>Esc</span>
          <button type="button" className="btn-icon" onClick={() => setOpen(false)} aria-label="Закрыть поиск">
            <X size={18} />
          </button>
        </div>

        {debouncedQuery.length < 2 ? (
          <div style={{ padding: '20px 8px', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            Введите от 2 символов (например: <strong>Огненный шар</strong>, <strong>Гоблин</strong>, <strong>Верёвка</strong>, <strong>Тариздун</strong>).
            Работает из любого раздела по клавише <strong>Ctrl+K</strong>.
          </div>
        ) : searchQuery.isLoading ? (
          <div style={{ padding: '20px 8px', color: 'var(--text-muted)' }}>Идёт поиск...</div>
        ) : items.length === 0 ? (
          <div style={{ padding: '20px 8px', color: 'var(--text-muted)' }}>
            По запросу «{debouncedQuery}» ничего не найдено.
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '12px',
              minHeight: 0,
              overflow: 'hidden'
            }}
          >
            {/* Results list */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', overflowY: 'auto', maxHeight: '56vh', paddingRight: '4px' }}>
              {items.map((item, idx) => {
                const isSel = idx === selectedIndex;
                return (
                  <button
                    key={`${item.kind}-${item.id}`}
                    type="button"
                    className={`list-item-card ${isSel ? 'active' : ''}`}
                    style={{ textAlign: 'left', padding: '8px 10px' }}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => navigateToItem(item)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
                      <KindIcon kind={item.kind} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.title}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.subtitle}
                        </div>
                      </div>
                    </div>
                    <span className="badge" style={{ fontSize: '0.7rem', flexShrink: 0 }}>
                      {KIND_LABELS[item.kind]}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Quick Preview Pane */}
            {activeItem && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  padding: '12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-surface, rgba(0, 0, 0, 0.14))',
                  overflowY: 'auto',
                  maxHeight: '56vh'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <KindIcon kind={activeItem.kind} />
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.05rem', fontFamily: 'var(--font-heading)' }}>{activeItem.title}</h3>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{activeItem.subtitle}</div>
                  </div>
                </div>

                {activeItem.snippet && (
                  <p style={{ fontSize: '0.88rem', lineHeight: 1.5, margin: 0, whiteSpace: 'pre-wrap' }}>
                    {activeItem.snippet}
                  </p>
                )}

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: 'auto', paddingTop: '8px' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => navigateToItem(activeItem)}
                  >
                    <ExternalLink size={14} />
                    {activeItem.kind === 'spell' ? 'Открыть карточку' : 'Открыть в разделе'}
                  </button>

                  {isDm && activeItem.kind === 'monster' && (
                    <button
                      type="button"
                      className="btn btn-gold btn-sm"
                      disabled={addMonsterToCombatMutation.isPending}
                      onClick={() => addMonsterToCombatMutation.mutate(activeItem)}
                    >
                      <Swords size={14} />
                      Добавить в бой
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
