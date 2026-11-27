import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AccessRule, LoreEntryDto, LoreFolderDto } from '@greyhawk/shared';
import {
  ArrowLeft,
  BookOpen,
  Compass,
  Crown,
  Edit3,
  Folder,
  FolderPlus,
  Link2,
  Lock,
  MapPin,
  Pin,
  Plus,
  ShoppingBag,
  Sparkles,
  Trash2,
  UserCheck,
  X
} from 'lucide-react';
import { useEffectiveViewer } from '../../hooks/useAuth';
import { useSpellIndex } from '../../hooks/useSpellIndex';
import { apiFetch } from '../../lib/api';
import { rollDiceViaApi } from '../../lib/compendiumApi';
import { FormattedDiceText } from '../../lib/formatters';
import { useUiStore } from '../../stores/uiStore';
import { AccessPicker } from '../auth/AccessPicker';
import { TharizdunGlitchCard } from './TharizdunGlitchCard';

type LoreSection = 'hub' | 'deities' | 'locations' | 'characters' | 'lore';

interface ShopItem {
  id?: string;
  name: string;
  price?: string;
  category?: string;
  stock?: string;
  note?: string;
  dmOnly?: boolean;
}

const KIND_LABELS_RU: Record<LoreEntryDto['kind'], string> = {
  deity: 'Божество',
  location: 'Локация',
  character: 'Персонаж',
  lore: 'Статья'
};

const RANK_ORDER: Record<string, number> = {
  greater: 1,
  'высшее божество': 1,
  intermediate: 2,
  'среднее божество': 2,
  lesser: 3,
  'младшее божество': 3,
  demigod: 4,
  'полубог': 4
};

function getDeityRankWeight(entry: LoreEntryDto): number {
  const raw = String(entry.meta.rank ?? entry.meta.power ?? entry.subtitle ?? '').toLowerCase();
  for (const [k, weight] of Object.entries(RANK_ORDER)) {
    if (raw.includes(k)) return weight;
  }
  return 5;
}

function isTharizdunEntry(entry: LoreEntryDto): boolean {
  const lowId = entry.id.toLowerCase();
  const lowName = entry.name.toLowerCase();
  return lowId.includes('tharizdun') || lowName.includes('тариздун') || lowName.includes('tharizdun');
}

export function LoreHubView() {
  const { isDm } = useEffectiveViewer();
  const queryClient = useQueryClient();
  const { spellIndex } = useSpellIndex();

  const selectedGlobalEntryId = useUiStore((s) => s.selectedLoreEntryId);
  const setSelectedGlobalEntryId = useUiStore((s) => s.setSelectedLoreEntryId);
  const setSelectedMapMarkerId = useUiStore((s) => s.setSelectedMapMarkerId);
  const setActiveTab = useUiStore((s) => s.setActiveTab);
  const setSpellModalQuery = useUiStore((s) => s.setSpellModalQuery);
  const showToast = useUiStore((s) => s.showToast);

  const [section, setSection] = useState<LoreSection>('hub');
  const [search, setSearch] = useState('');
  const [deityRankFilter, setDeityRankFilter] = useState('');
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'detail'>('list');

  // Entry Editor Modal
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<LoreEntryDto | null>(null);
  const [eKind, setEKind] = useState<LoreEntryDto['kind']>('lore');
  const [eFolderId, setEFolderId] = useState<string | null>(null);
  const [eName, setEName] = useState('');
  const [eSubtitle, setESubtitle] = useState('');
  const [ePinned, setEPinned] = useState(false);
  const [eDesc, setEDesc] = useState('');
  const [eDmNotes, setEDmNotes] = useState('');
  const [eAccess, setEAccess] = useState<AccessRule>({ mode: 'all', accounts: [] });
  const [eIsShop, setEIsShop] = useState(false);
  const [eMapMarkerId, setEMapMarkerId] = useState('');
  const [eShopItems, setEShopItems] = useState<ShopItem[]>([]);

  // Draft for adding/editing a shop item (used both in modal and inline shop panel)
  const [inlineShopOpen, setInlineShopOpen] = useState(false);
  const [editingShopIdx, setEditingShopIdx] = useState<number | null>(null);
  const [shopDraftName, setShopDraftName] = useState('');
  const [shopDraftPrice, setShopDraftPrice] = useState('');
  const [shopDraftCategory, setShopDraftCategory] = useState('');
  const [shopDraftStock, setShopDraftStock] = useState('');
  const [shopDraftNote, setShopDraftNote] = useState('');
  const [shopDraftDmOnly, setShopDraftDmOnly] = useState(false);

  const resetShopDraft = () => {
    setEditingShopIdx(null);
    setShopDraftName('');
    setShopDraftPrice('');
    setShopDraftCategory('');
    setShopDraftStock('');
    setShopDraftNote('');
    setShopDraftDmOnly(false);
  };

  const buildDraftShopItem = (): ShopItem | null => {
    const cleanName = shopDraftName.trim();
    if (!cleanName) return null;
    return {
      id:
        editingShopIdx !== null && eShopItems[editingShopIdx]?.id
          ? eShopItems[editingShopIdx].id
          : `item_${Date.now().toString(36)}`,
      name: cleanName,
      price: shopDraftPrice.trim() || undefined,
      category: shopDraftCategory.trim() || undefined,
      stock: shopDraftStock.trim() || undefined,
      note: shopDraftNote.trim() || undefined,
      dmOnly: shopDraftDmOnly || undefined
    };
  };

  // Folder Editor Modal
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [fName, setFName] = useState('');
  const [fNote, setFNote] = useState('');
  const [fKind, setFKind] = useState<LoreFolderDto['kind']>('lore');
  const [fAccess, setFAccess] = useState<AccessRule>({ mode: 'all', accounts: [] });

  const loreQuery = useQuery({
    queryKey: ['lore'],
    queryFn: () => apiFetch<{ folders: LoreFolderDto[]; entries: LoreEntryDto[] }>('/api/lore'),
    staleTime: 30_000
  });

  const folders = loreQuery.data?.folders ?? [];
  const entries = loreQuery.data?.entries ?? [];

  const tharizdunEntry = useMemo(() => entries.find(isTharizdunEntry) ?? null, [entries]);
  const tharizdunVisibleToPlayers = tharizdunEntry
    ? tharizdunEntry.meta.tharizdunVisibleToPlayers !== false && tharizdunEntry.access.mode !== 'hidden'
    : false;

  const entriesByNameLower = useMemo(() => {
    const map = new Map<string, LoreEntryDto>();
    for (const e of entries) {
      map.set(e.name.toLowerCase(), e);
    }
    return map;
  }, [entries]);

  const activeEntry = useMemo(
    () => entries.find((e) => e.id === selectedGlobalEntryId) ?? null,
    [entries, selectedGlobalEntryId]
  );

  useEffect(() => {
    if (activeEntry && section === 'hub') {
      const targetSection: LoreSection =
        activeEntry.kind === 'deity'
          ? 'deities'
          : activeEntry.kind === 'location'
            ? 'locations'
            : activeEntry.kind === 'character'
              ? 'characters'
              : 'lore';
      setSection(targetSection);
      setCurrentFolderId(activeEntry.folderId ?? null);
      setMobileView('detail');
    }
  }, [activeEntry, section]);

  const backlinks = useMemo(() => {
    if (!activeEntry) return [];
    const needle = `[[${activeEntry.name.toLowerCase()}]]`;
    return entries.filter(
      (e) => e.id !== activeEntry.id && e.description.toLowerCase().includes(needle)
    );
  }, [activeEntry, entries]);

  const sectionKind: LoreEntryDto['kind'] | null =
    section === 'deities'
      ? 'deity'
      : section === 'locations'
        ? 'location'
        : section === 'characters'
          ? 'character'
          : section === 'lore'
            ? 'lore'
            : null;

  const folderKind: LoreFolderDto['kind'] | null =
    section === 'locations'
      ? 'locations'
      : section === 'characters'
        ? 'characters'
        : section === 'lore'
          ? 'lore'
          : null;

  const visibleSubFolders = useMemo(() => {
    if (!folderKind) return [];
    return folders.filter((f) => f.kind === folderKind && (f.parentId ?? null) === currentFolderId);
  }, [folders, folderKind, currentFolderId]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = entries;
    if (sectionKind) {
      list = list.filter((e) => e.kind === sectionKind);
    }
    if (folderKind && !q) {
      list = list.filter((e) => (e.folderId ?? null) === currentFolderId);
    }
    if (q) {
      list = list.filter(
        (e) =>
          e.name.toLowerCase().includes(q) ||
          e.subtitle.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q)
      );
    }
    if (section === 'deities') {
      if (deityRankFilter) {
        list = list.filter((e) =>
          String(e.meta.rank ?? e.meta.power ?? e.subtitle ?? '').toLowerCase().includes(deityRankFilter)
        );
      }
      return [...list].sort((a, b) => getDeityRankWeight(a) - getDeityRankWeight(b) || a.name.localeCompare(b.name, 'ru'));
    }
    return list;
  }, [entries, sectionKind, folderKind, currentFolderId, search, section, deityRankFilter]);

  const tharizdunToggleMutation = useMutation({
    mutationFn: (visibleToPlayers: boolean) =>
      apiFetch('/api/lore/tharizdun', {
        method: 'PATCH',
        body: JSON.stringify({ visibleToPlayers })
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['lore'] });
      showToast('Видимость Тариздуна обновлена');
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'Ошибка переключения', 'err')
  });

  const saveShopItemsMutation = useMutation({
    mutationFn: ({ entry, nextItems }: { entry: LoreEntryDto; nextItems: ShopItem[] }) =>
      apiFetch<{ ok: boolean; entry: LoreEntryDto }>(`/api/lore/entries/${encodeURIComponent(entry.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          meta: {
            ...entry.meta,
            isShop: true,
            shopItems: nextItems
          }
        })
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['lore'] });
      resetShopDraft();
      setInlineShopOpen(false);
      showToast('Ассортимент магазина обновлён');
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'Не удалось обновить ассортимент', 'err')
  });

  const saveEntryMutation = useMutation({
    mutationFn: async () => {
      const nextMeta: Record<string, unknown> = {
        ...(editingEntry?.meta ?? {}),
        isShop: eIsShop,
        shopItems: eShopItems,
        mapMarkerId: eMapMarkerId.trim() || undefined
      };

      if (editingEntry) {
        return apiFetch<{ ok: boolean; entry: LoreEntryDto }>(`/api/lore/entries/${encodeURIComponent(editingEntry.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            kind: eKind,
            folderId: eFolderId,
            name: eName,
            subtitle: eSubtitle,
            pinned: ePinned,
            description: eDesc,
            dmNotes: eDmNotes,
            access: eAccess,
            meta: nextMeta
          })
        });
      }

      return apiFetch<{ ok: boolean; entry: LoreEntryDto }>('/api/lore/entries', {
        method: 'POST',
        body: JSON.stringify({
          kind: eKind,
          folderId: eFolderId,
          name: eName,
          subtitle: eSubtitle,
          pinned: ePinned,
          description: eDesc,
          dmNotes: eDmNotes,
          access: eAccess,
          meta: nextMeta
        })
      });
    },
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['lore'] });
      setSelectedGlobalEntryId(res.entry.id);
      setEntryModalOpen(false);
      showToast(editingEntry ? 'Запись обновлена' : 'Запись создана');
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'Ошибка сохранения', 'err')
  });

  const deleteEntryMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/lore/entries/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['lore'] });
      setSelectedGlobalEntryId(null);
      setMobileView('list');
      showToast('Запись удалена');
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'Ошибка удаления', 'err')
  });

  const createFolderMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/lore/folders', {
        method: 'POST',
        body: JSON.stringify({
          kind: fKind,
          parentId: currentFolderId,
          name: fName,
          note: fNote,
          access: fAccess
        })
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['lore'] });
      setFolderModalOpen(false);
      setFName('');
      setFNote('');
      showToast('Папка создана');
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'Ошибка создания папки', 'err')
  });

  const handleRoll = async (formula: string, label?: string) => {
    try {
      const entry = await rollDiceViaApi(formula, label);
      showToast(`${entry.label || entry.formula}: ${entry.total}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка броска', 'err');
    }
  };

  const openEntry = (entry: LoreEntryDto) => {
    setSelectedGlobalEntryId(entry.id);
    if (section === 'hub') {
      setSection(
        entry.kind === 'deity'
          ? 'deities'
          : entry.kind === 'location'
            ? 'locations'
            : entry.kind === 'character'
              ? 'characters'
              : 'lore'
      );
    }
    setMobileView('detail');
  };

  const renderDescriptionWithWikiLinks = (text: string, prefix: string): ReactNode[] => {
    const parts: ReactNode[] = [];
    const re = /\[\[([^\]]+)\]\]/g;
    let last = 0;
    let idx = 0;
    for (const m of text.matchAll(re)) {
      const mIdx = m.index ?? 0;
      if (mIdx > last) {
        parts.push(
          <FormattedDiceText
            key={`txt-${idx++}`}
            text={text.slice(last, mIdx)}
            labelPrefix={prefix}
            spellIndex={spellIndex}
            onRoll={handleRoll}
            onSpellClick={(sp) => setSpellModalQuery(sp)}
          />
        );
      }
      const targetName = m[1].trim();
      const targetEntry = entriesByNameLower.get(targetName.toLowerCase());
      parts.push(
        <button
          key={`wiki-${idx++}`}
          type="button"
          className="wiki-link-btn"
          onClick={() => {
            if (targetEntry) {
              openEntry(targetEntry);
            } else {
              showToast(`Статья «${targetName}» не найдена`, 'err');
            }
          }}
        >
          {targetName}
        </button>
      );
      last = mIdx + m[0].length;
    }
    if (last < text.length) {
      parts.push(
        <FormattedDiceText
          key={`txt-${idx++}`}
          text={text.slice(last)}
          labelPrefix={prefix}
          spellIndex={spellIndex}
          onRoll={handleRoll}
          onSpellClick={(sp) => setSpellModalQuery(sp)}
        />
      );
    }
    return parts;
  };

  const openCreateEntryModal = () => {
    setEditingEntry(null);
    setEKind(sectionKind ?? 'lore');
    setEFolderId(currentFolderId);
    setEName('');
    setESubtitle('');
    setEPinned(false);
    setEDesc('');
    setEDmNotes('');
    setEAccess({ mode: 'all', accounts: [] });
    setEIsShop(false);
    setEMapMarkerId('');
    setEShopItems([]);
    resetShopDraft();
    setInlineShopOpen(false);
    setEntryModalOpen(true);
  };

  const openEditEntryModal = (entry: LoreEntryDto) => {
    setEditingEntry(entry);
    setEKind(entry.kind);
    setEFolderId(entry.folderId);
    setEName(entry.name);
    setESubtitle(entry.subtitle);
    setEPinned(entry.pinned);
    setEDesc(entry.description);
    setEDmNotes(entry.dmNotes ?? '');
    setEAccess(entry.access);
    setEIsShop(Boolean(entry.meta.isShop));
    setEMapMarkerId(String(entry.meta.mapMarkerId || ''));
    setEShopItems(Array.isArray(entry.meta.shopItems) ? (entry.meta.shopItems as ShopItem[]) : []);
    resetShopDraft();
    setEntryModalOpen(true);
  };

  const currentFolder = currentFolderId ? folders.find((f) => f.id === currentFolderId) ?? null : null;
  const shopItems = activeEntry && Array.isArray(activeEntry.meta.shopItems)
    ? (activeEntry.meta.shopItems as ShopItem[])
    : [];
  const mapMarkerId = activeEntry?.meta.mapMarkerId ? String(activeEntry.meta.mapMarkerId) : '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* Sub-navigation */}
      <div className="mech-subtabs" role="tablist">
        {[
          { id: 'hub', label: 'Хаб лора', icon: Compass },
          { id: 'deities', label: 'Боги Оэрта', icon: Crown },
          { id: 'locations', label: 'Локации и Магазины', icon: MapPin },
          { id: 'characters', label: 'Персонажи', icon: UserCheck },
          { id: 'lore', label: 'Статьи и Хроники', icon: BookOpen }
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              className={`btn ${section === tab.id ? 'btn-primary' : ''}`}
              onClick={() => {
                setSection(tab.id as LoreSection);
                setCurrentFolderId(null);
                setMobileView('list');
              }}
            >
              <Icon size={16} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* HUB */}
      {section === 'hub' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.2rem' }}>Закреплённые материалы и быстрый поиск</h2>
              {isDm && (
                <button type="button" className="btn btn-primary btn-sm" onClick={openCreateEntryModal}>
                  <Plus size={15} />
                  Новая запись
                </button>
              )}
            </div>

            <input
              className="input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск по всему лору Оэрта..."
            />

            <div className="hub-grid">
              {(search.trim() ? filteredEntries.slice(0, 12) : entries.filter((e) => e.pinned).slice(0, 12)).map((e) => (
                <button key={e.id} type="button" className="hub-card" onClick={() => openEntry(e)}>
                  <div className="hub-card-top">
                    <span className="badge">{KIND_LABELS_RU[e.kind] ?? e.kind}</span>
                    {e.pinned && <Pin size={14} style={{ color: 'var(--text-gold)' }} />}
                  </div>
                  <strong className="hub-card-title">{e.name}</strong>
                  {e.subtitle && <span className="hub-card-desc">{e.subtitle}</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* LIST + DETAIL SECTIONS */}
      {section !== 'hub' && (
        <>
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {currentFolder && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setCurrentFolderId(currentFolder.parentId ?? null)}
                  >
                    <ArrowLeft size={14} />
                    {currentFolder.name}
                  </button>
                )}
                <span className="form-label">Записей: {filteredEntries.length}</span>
              </div>

              {isDm && (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {folderKind && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setFKind(folderKind);
                        setFolderModalOpen(true);
                      }}
                    >
                      <FolderPlus size={15} />
                      Папка
                    </button>
                  )}
                  <button type="button" className="btn btn-primary btn-sm" onClick={openCreateEntryModal}>
                    <Plus size={15} />
                    Запись
                  </button>
                </div>
              )}
            </div>

            <div className="mech-filters-grid">
              <input
                className="input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск..."
              />
              {section === 'deities' && (
                <select className="select" value={deityRankFilter} onChange={(e) => setDeityRankFilter(e.target.value)}>
                  <option value="">Все ранги божеств</option>
                  <option value="высш">Высшие божества</option>
                  <option value="средн">Средние божества</option>
                  <option value="младш">Младшие божества</option>
                  <option value="полубог">Полубоги</option>
                </select>
              )}
            </div>
          </div>

          <div className="split-workspace" data-mobile-view={mobileView}>
            <div className="split-list-column card" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {visibleSubFolders.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className="list-item-card"
                  onClick={() => setCurrentFolderId(f.id)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Folder size={16} style={{ color: 'var(--text-gold)' }} />
                    <strong>{f.name}</strong>
                  </div>
                  <span className="badge">Папка</span>
                </button>
              ))}

              {filteredEntries.length === 0 && visibleSubFolders.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Ничего не найдено.</p>
              ) : (
                filteredEntries.map((entry) => {
                  const tharizdunItem = isTharizdunEntry(entry);
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      className={`list-item-card ${activeEntry?.id === entry.id ? 'active' : ''}`}
                      style={
                        tharizdunItem
                          ? {
                              borderColor: 'rgba(220, 38, 38, 0.55)',
                              background:
                                activeEntry?.id === entry.id
                                  ? 'rgba(127, 29, 29, 0.28)'
                                  : 'rgba(127, 29, 29, 0.14)'
                            }
                          : undefined
                      }
                      onClick={() => openEntry(entry)}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 700,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            color: tharizdunItem ? '#fca5a5' : undefined
                          }}
                        >
                          {entry.name}
                        </div>
                        {entry.subtitle && (
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{entry.subtitle}</div>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: '4px', flexShrink: 0, alignItems: 'center' }}>
                        {tharizdunItem && <span className="badge badge-dm">333</span>}
                        {tharizdunItem && isDm && !tharizdunVisibleToPlayers && (
                          <Lock size={13} style={{ color: '#f87171' }} />
                        )}
                        {Boolean(entry.meta.isShop) && <ShoppingBag size={14} style={{ color: 'var(--text-gold)' }} />}
                        {entry.pinned && <Pin size={14} style={{ color: 'var(--text-gold)' }} />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="split-detail-column">
              <button type="button" className="btn btn-sm mobile-back-btn" onClick={() => setMobileView('list')}>
                <ArrowLeft size={15} />
                К списку
              </button>

              {!activeEntry ? (
                <div className="card" style={{ color: 'var(--text-muted)' }}>Выберите запись из списка слева.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {isTharizdunEntry(activeEntry) && (
                    <TharizdunGlitchCard
                      visibleToPlayers={tharizdunVisibleToPlayers}
                      isDm={isDm}
                      onToggleVisibility={(next) => tharizdunToggleMutation.mutate(next)}
                    />
                  )}
                  <article className="statblock-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
                    <div>
                      <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.45rem', color: 'var(--text-main)' }}>
                        {activeEntry.name}
                      </h2>
                      {activeEntry.subtitle && (
                        <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>{activeEntry.subtitle}</p>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {mapMarkerId && (
                        <button
                          type="button"
                          className="btn btn-gold btn-sm"
                          onClick={() => {
                            setSelectedMapMarkerId(mapMarkerId);
                            setActiveTab('map');
                          }}
                        >
                          <MapPin size={14} />
                          На карте
                        </button>
                      )}
                      {isDm && (
                        <>
                          <button type="button" className="btn btn-sm" onClick={() => openEditEntryModal(activeEntry)}>
                            <Edit3 size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => deleteEntryMutation.mutate(activeEntry.id)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6, fontSize: '0.94rem' }}>
                    {renderDescriptionWithWikiLinks(activeEntry.description || 'Описание отсутствует.', activeEntry.name)}
                  </div>

                  {/* Shop items */}
                  {(Boolean(activeEntry.meta.isShop) || (isDm && activeEntry.kind === 'location')) && (
                    <section style={{ borderTop: '1px solid var(--border-color)', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <h3 className="statblock-section-title" style={{ display: 'flex', alignItems: 'center', gap: '6px', margin: 0 }}>
                          <ShoppingBag size={16} />
                          {Boolean(activeEntry.meta.isShop) ? `Товары лавки (${shopItems.length})` : 'Торговля и товары'}
                        </h3>
                        {isDm && (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => {
                              resetShopDraft();
                              setInlineShopOpen((v) => !v);
                            }}
                          >
                            <Plus size={14} />
                            Добавить товар
                          </button>
                        )}
                      </div>

                      {isDm && inlineShopOpen && (
                        <div
                          className="card"
                          style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px', background: 'var(--bg-input)' }}
                        >
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '8px' }}>
                            <input
                              className="input"
                              placeholder="Название товара *"
                              value={shopDraftName}
                              onChange={(e) => setShopDraftName(e.target.value)}
                            />
                            <input
                              className="input"
                              placeholder="Цена (напр. 50 зм)"
                              value={shopDraftPrice}
                              onChange={(e) => setShopDraftPrice(e.target.value)}
                            />
                            <input
                              className="input"
                              placeholder="Категория (Зелья...)"
                              value={shopDraftCategory}
                              onChange={(e) => setShopDraftCategory(e.target.value)}
                            />
                            <input
                              className="input"
                              placeholder="Остаток (напр. 3 шт.)"
                              value={shopDraftStock}
                              onChange={(e) => setShopDraftStock(e.target.value)}
                            />
                          </div>
                          <input
                            className="input"
                            placeholder="Описание или свойство"
                            value={shopDraftNote}
                            onChange={(e) => setShopDraftNote(e.target.value)}
                          />
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                            <label className="checkbox-row">
                              <input
                                type="checkbox"
                                checked={shopDraftDmOnly}
                                onChange={(e) => setShopDraftDmOnly(e.target.checked)}
                              />
                              Скрыть от игроков
                            </label>
                            <div style={{ display: 'flex', gap: '6px' }}>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => {
                                  resetShopDraft();
                                  setInlineShopOpen(false);
                                }}
                              >
                                Отмена
                              </button>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={!shopDraftName.trim() || saveShopItemsMutation.isPending}
                                onClick={() => {
                                  const nextItem = buildDraftShopItem();
                                  if (!nextItem) return;
                                  const nextList =
                                    editingShopIdx !== null
                                      ? shopItems.map((it, i) => (i === editingShopIdx ? nextItem : it))
                                      : [...shopItems, nextItem];
                                  saveShopItemsMutation.mutate({ entry: activeEntry, nextItems: nextList });
                                }}
                              >
                                {editingShopIdx !== null ? 'Сохранить товар' : 'Добавить в лавку'}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {Boolean(activeEntry.meta.isShop) && (
                        shopItems.length === 0 ? (
                          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>Ассортимент пока пуст.</p>
                        ) : (
                          shopItems.map((item, idx) => (
                            <div key={`${item.id ?? item.name}-${idx}`} className="shop-item-row">
                              <div style={{ minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                  <strong>{item.name}</strong>
                                  {item.category && <span className="badge">{item.category}</span>}
                                  {item.stock && <span className="badge">{item.stock}</span>}
                                  {item.dmOnly && isDm && <span className="badge badge-dm">Скрыто</span>}
                                </div>
                                {item.note && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{item.note}</div>}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                                {item.price && <span className="badge badge-player">{item.price}</span>}
                                {isDm && (
                                  <>
                                    <button
                                      type="button"
                                      className="btn-icon"
                                      aria-label="Редактировать товар"
                                      onClick={() => {
                                        setEditingShopIdx(idx);
                                        setShopDraftName(item.name);
                                        setShopDraftPrice(item.price ?? '');
                                        setShopDraftCategory(item.category ?? '');
                                        setShopDraftStock(item.stock ?? '');
                                        setShopDraftNote(item.note ?? '');
                                        setShopDraftDmOnly(Boolean(item.dmOnly));
                                        setInlineShopOpen(true);
                                      }}
                                    >
                                      <Edit3 size={13} />
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-icon"
                                      aria-label="Удалить товар"
                                      onClick={() => {
                                        const nextList = shopItems.filter((_, i) => i !== idx);
                                        saveShopItemsMutation.mutate({ entry: activeEntry, nextItems: nextList });
                                      }}
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          ))
                        )
                      )}
                    </section>
                  )}

                  {/* Backlinks */}
                  {backlinks.length > 0 && (
                    <section style={{ borderTop: '1px solid var(--border-color)', paddingTop: '10px', display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <Link2 size={14} />
                        Упоминается в:
                      </span>
                      {backlinks.map((bl) => (
                        <button key={bl.id} type="button" className="btn btn-sm" onClick={() => openEntry(bl)}>
                          <Sparkles size={13} />
                          {bl.name}
                        </button>
                      ))}
                    </section>
                  )}

                  {/* DM Notes strictly DM-only */}
                  {isDm && activeEntry.dmNotes && (
                    <section className="dm-only-panel">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, color: 'var(--text-gold)', marginBottom: '6px' }}>
                        <Lock size={14} />
                        Заметки Мастера
                      </div>
                      <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.9rem' }}>{activeEntry.dmNotes}</div>
                    </section>
                  )}
                </article>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Entry Editor Modal */}
      {entryModalOpen && (
        <div className="modal-overlay" onClick={() => setEntryModalOpen(false)}>
          <div className="modal-dialog" style={{ width: 'min(660px, 100%)' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">{editingEntry ? 'Редактировать запись лора' : 'Новая запись лора'}</h2>
              <button type="button" className="btn-icon" onClick={() => setEntryModalOpen(false)} aria-label="Закрыть">
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
              <div className="form-field">
                <label className="form-label">Название</label>
                <input className="input" value={eName} onChange={(e) => setEName(e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">Подзаголовок / Ранг</label>
                <input className="input" value={eSubtitle} onChange={(e) => setESubtitle(e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">Раздел</label>
                <select className="select" value={eKind} onChange={(e) => setEKind(e.target.value as LoreEntryDto['kind'])}>
                  <option value="lore">Статья / Хроника</option>
                  <option value="location">Локация</option>
                  <option value="character">Персонаж</option>
                  <option value="deity">Божество</option>
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">ID метки на карте</label>
                <input className="input" value={eMapMarkerId} onChange={(e) => setEMapMarkerId(e.target.value)} placeholder="Привязка к метке карты (необяз.)" />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <label className="checkbox-row">
                <input type="checkbox" checked={ePinned} onChange={(e) => setEPinned(e.target.checked)} />
                Закрепить в Хабе
              </label>
              <label className="checkbox-row">
                <input type="checkbox" checked={eIsShop} onChange={(e) => setEIsShop(e.target.checked)} />
                Локация является магазином
              </label>
            </div>

            {eIsShop && (
              <div
                style={{
                  border: '1px solid var(--border-color)',
                  borderRadius: '8px',
                  padding: '10px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  background: 'var(--bg-input)'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="form-label" style={{ margin: 0 }}>
                    <ShoppingBag size={14} style={{ verticalAlign: 'middle', marginRight: '5px' }} />
                    Товары магазина ({eShopItems.length})
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '6px' }}>
                  <input
                    className="input"
                    placeholder="Название товара *"
                    value={shopDraftName}
                    onChange={(e) => setShopDraftName(e.target.value)}
                  />
                  <input
                    className="input"
                    placeholder="Цена (50 зм)"
                    value={shopDraftPrice}
                    onChange={(e) => setShopDraftPrice(e.target.value)}
                  />
                  <input
                    className="input"
                    placeholder="Категория"
                    value={shopDraftCategory}
                    onChange={(e) => setShopDraftCategory(e.target.value)}
                  />
                  <input
                    className="input"
                    placeholder="Остаток"
                    value={shopDraftStock}
                    onChange={(e) => setShopDraftStock(e.target.value)}
                  />
                </div>
                <input
                  className="input"
                  placeholder="Заметка о товаре"
                  value={shopDraftNote}
                  onChange={(e) => setShopDraftNote(e.target.value)}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={shopDraftDmOnly}
                      onChange={(e) => setShopDraftDmOnly(e.target.checked)}
                    />
                    Скрыть от игроков
                  </label>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    {editingShopIdx !== null && (
                      <button type="button" className="btn btn-sm" onClick={resetShopDraft}>
                        Отмена
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!shopDraftName.trim()}
                      onClick={() => {
                        const nextItem = buildDraftShopItem();
                        if (!nextItem) return;
                        setEShopItems((prev) =>
                          editingShopIdx !== null
                            ? prev.map((it, i) => (i === editingShopIdx ? nextItem : it))
                            : [...prev, nextItem]
                        );
                        resetShopDraft();
                      }}
                    >
                      <Plus size={14} />
                      {editingShopIdx !== null ? 'Обновить товар' : 'Добавить товар'}
                    </button>
                  </div>
                </div>

                {eShopItems.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '160px', overflowY: 'auto' }}>
                    {eShopItems.map((it, idx) => (
                      <div key={`${it.id ?? it.name}-${idx}`} className="shop-item-row" style={{ padding: '5px 8px' }}>
                        <div style={{ fontSize: '0.84rem' }}>
                          <strong>{it.name}</strong>
                          {it.price ? ` — ${it.price}` : ''}
                          {it.dmOnly ? ' [Скрыто]' : ''}
                        </div>
                        <div style={{ display: 'flex', gap: '4px' }}>
                          <button
                            type="button"
                            className="btn-icon"
                            aria-label="Редактировать"
                            onClick={() => {
                              setEditingShopIdx(idx);
                              setShopDraftName(it.name);
                              setShopDraftPrice(it.price ?? '');
                              setShopDraftCategory(it.category ?? '');
                              setShopDraftStock(it.stock ?? '');
                              setShopDraftNote(it.note ?? '');
                              setShopDraftDmOnly(Boolean(it.dmOnly));
                            }}
                          >
                            <Edit3 size={12} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon"
                            aria-label="Удалить"
                            onClick={() => {
                              setEShopItems((prev) => prev.filter((_, i) => i !== idx));
                              if (editingShopIdx === idx) resetShopDraft();
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="form-field">
              <label className="form-label">Описание (поддерживает [[Вики-ссылки]])</label>
              <textarea className="textarea" rows={5} value={eDesc} onChange={(e) => setEDesc(e.target.value)} />
            </div>

            <div className="form-field">
              <label className="form-label">Заметки Мастера (скрыто от игроков)</label>
              <textarea className="textarea" rows={3} value={eDmNotes} onChange={(e) => setEDmNotes(e.target.value)} />
            </div>

            <AccessPicker value={eAccess} onChange={setEAccess} />

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" className="btn" onClick={() => setEntryModalOpen(false)}>Отмена</button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!eName.trim() || saveEntryMutation.isPending}
                onClick={() => saveEntryMutation.mutate()}
              >
                Сохранить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Folder Editor Modal */}
      {folderModalOpen && (
        <div className="modal-overlay" onClick={() => setFolderModalOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Новая папка</h2>
              <button type="button" className="btn-icon" onClick={() => setFolderModalOpen(false)} aria-label="Закрыть">
                <X size={18} />
              </button>
            </div>
            <div className="form-field">
              <label className="form-label">Название папки</label>
              <input className="input" value={fName} onChange={(e) => setFName(e.target.value)} />
            </div>
            <div className="form-field">
              <label className="form-label">Примечание</label>
              <input className="input" value={fNote} onChange={(e) => setFNote(e.target.value)} />
            </div>
            <AccessPicker value={fAccess} onChange={setFAccess} />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" className="btn" onClick={() => setFolderModalOpen(false)}>Отмена</button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!fName.trim() || createFolderMutation.isPending}
                onClick={() => createFolderMutation.mutate()}
              >
                Создать
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
