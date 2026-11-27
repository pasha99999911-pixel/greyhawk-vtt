import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cloneDeep,
  computeDerived,
  createBlankCharacter,
  exportLssV2Json,
  resolveSpellRef,
  wrapSingleLssDoc,
  type CharacterRecord,
  type DerivedSheet,
  type SheetEdition,
  type SpellCardItem,
  type SpellLookupRecord
} from '@greyhawk/shared';
import { useEffectiveViewer } from '../../hooks/useAuth';
import { useSpellIndex } from '../../hooks/useSpellIndex';
import { apiFetch } from '../../lib/api';
import { rollDiceViaApi } from '../../lib/compendiumApi';
import {
  createSheetApi,
  deleteSheetApi,
  fetchOwnSheets,
  fetchPartySheets,
  isFullSheetDto,
  saveSheetApi,
  uploadPortraitApi,
  type FullSheetDto,
  type SheetSummaryDto
} from '../../lib/sheetApi';
import { getSocket } from '../../lib/socket';
import { useUiStore } from '../../stores/uiStore';

export type SheetViewMode = 'interactive' | 'classic';
export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

const VIEW_MODE_STORAGE_KEY = 'greyhawk_sheet_view_mode';
const LAST_SHEET_STORAGE_KEY = 'greyhawk_last_sheet_id';

function readStoredViewMode(): SheetViewMode {
  try {
    const val = localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    if (val === 'classic' || val === 'interactive') return val;
  } catch {
    // ignore
  }
  return 'interactive';
}

function readStoredSheetId(): string | null {
  try {
    return localStorage.getItem(LAST_SHEET_STORAGE_KEY);
  } catch {
    return null;
  }
}

function dtoToRecord(dto: FullSheetDto): CharacterRecord {
  const normalized = wrapSingleLssDoc({
    id: dto.id,
    updatedAt: dto.updatedAt,
    dmNotes: dto.dmNotes ?? '',
    lss: dto.lss
  });
  normalized.id = dto.id;
  normalized.accountId = dto.accountId;
  normalized.isActiveForAccount = dto.isActiveForAccount;
  normalized.updatedAt = dto.updatedAt;
  if (dto.dmNotes !== undefined) {
    normalized.dmNotes = dto.dmNotes;
  }
  return normalized;
}

export interface SheetSpellEntry {
  ref: string;
  card: SpellCardItem;
  prepared: boolean;
  inBook: boolean;
  slotless: boolean;
  granted: boolean;
}

export function useCharacterSheet() {
  const queryClient = useQueryClient();
  const { isDm, actualIsDm, role, viewer, isLoading: authLoading } = useEffectiveViewer();
  const { spellIndex, spellsByLowerName } = useSpellIndex();
  const showToast = useUiStore((s) => s.showToast);

  const isAuthenticated = role === 'dm' || role === 'player';

  const [viewMode, setViewModeState] = useState<SheetViewMode>(readStoredViewMode);
  const [selectedSheetId, setSelectedSheetIdState] = useState<string | null>(readStoredSheetId);
  const [localGuestChar, setLocalGuestChar] = useState<CharacterRecord | null>(null);
  const [draft, setDraft] = useState<CharacterRecord | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');

  const dirtyRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const latestDraftRef = useRef<CharacterRecord | null>(null);
  const lastRemoteUpdatedAtRef = useRef<string | null>(null);
  const lastSavedUpdatedAtRef = useRef<string | null>(null);

  const setViewMode = useCallback((mode: SheetViewMode) => {
    setViewModeState(mode);
    try {
      localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // ignore
    }
  }, []);

  const setSelectedSheetId = useCallback((id: string | null) => {
    setSelectedSheetIdState(id);
    try {
      if (id) localStorage.setItem(LAST_SHEET_STORAGE_KEY, id);
      else localStorage.removeItem(LAST_SHEET_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const ownSheetsQuery = useQuery({
    queryKey: ['sheets', 'own', viewer?.id ?? (isDm ? 'dm' : 'guest')],
    queryFn: fetchOwnSheets,
    enabled: isAuthenticated,
    staleTime: 15_000
  });

  const partySheetsQuery = useQuery({
    queryKey: ['sheets', 'party', viewer?.id ?? (isDm ? 'dm' : 'guest')],
    queryFn: fetchPartySheets,
    enabled: isAuthenticated,
    staleTime: 15_000
  });

  // Merge accessible full sheets (own + party full sheets for DM / full-view players)
  const accessibleSheets = useMemo<FullSheetDto[]>(() => {
    const map = new Map<string, FullSheetDto>();
    for (const s of ownSheetsQuery.data ?? []) {
      map.set(s.id, s);
    }
    for (const s of partySheetsQuery.data?.sheets ?? []) {
      if (isFullSheetDto(s) && !map.has(s.id)) {
        map.set(s.id, s);
      }
    }
    return Array.from(map.values());
  }, [ownSheetsQuery.data, partySheetsQuery.data]);

  const summaryOnlySheets = useMemo<SheetSummaryDto[]>(() => {
    const list: SheetSummaryDto[] = [];
    for (const s of partySheetsQuery.data?.sheets ?? []) {
      if (!isFullSheetDto(s)) {
        list.push(s);
      }
    }
    return list;
  }, [partySheetsQuery.data]);

  // Auto-select initial sheet when list arrives
  useEffect(() => {
    if (!isAuthenticated) return;
    if (accessibleSheets.length === 0) return;

    const stillExists = selectedSheetId && accessibleSheets.some((s) => s.id === selectedSheetId);
    if (!stillExists) {
      const ownActive =
        accessibleSheets.find((s) => s.accountId === viewer?.id && s.isActiveForAccount) ??
        accessibleSheets.find((s) => s.accountId === viewer?.id) ??
        accessibleSheets.find((s) => s.isActiveForAccount) ??
        accessibleSheets[0];
      if (ownActive) {
        setSelectedSheetId(ownActive.id);
      }
    }
  }, [isAuthenticated, accessibleSheets, selectedSheetId, viewer?.id, setSelectedSheetId]);

  const activeDto = useMemo<FullSheetDto | null>(() => {
    if (!isAuthenticated) return null;
    if (!selectedSheetId) return accessibleSheets[0] ?? null;
    return accessibleSheets.find((s) => s.id === selectedSheetId) ?? accessibleSheets[0] ?? null;
  }, [isAuthenticated, accessibleSheets, selectedSheetId]);

  // Sync activeDto -> local draft (without overwriting unsaved typing)
  useEffect(() => {
    if (!isAuthenticated) {
      setDraft(localGuestChar);
      latestDraftRef.current = localGuestChar;
      return;
    }

    if (!activeDto) {
      setDraft(null);
      latestDraftRef.current = null;
      dirtyRef.current = false;
      return;
    }

    const switchingSheet = latestDraftRef.current?.id !== activeDto.id;
    const isNewRemote =
      activeDto.updatedAt !== lastRemoteUpdatedAtRef.current &&
      activeDto.updatedAt !== lastSavedUpdatedAtRef.current;

    if (switchingSheet || (!dirtyRef.current && isNewRemote)) {
      const rec = dtoToRecord(activeDto);
      setDraft(rec);
      latestDraftRef.current = rec;
      lastRemoteUpdatedAtRef.current = activeDto.updatedAt;
      dirtyRef.current = false;
      setSaveStatus('idle');
    }
  }, [isAuthenticated, activeDto, localGuestChar]);

  // Direct Socket.IO listener for instant refresh when another client updates this sheet
  useEffect(() => {
    if (!isAuthenticated) return;
    const socket = getSocket();
    const onSheetUpdated = (payload?: { id?: string; updatedAt?: string }) => {
      if (payload?.id && payload.id === latestDraftRef.current?.id) {
        if (payload.updatedAt && payload.updatedAt === lastSavedUpdatedAtRef.current) {
          return;
        }
      }
      void queryClient.invalidateQueries({ queryKey: ['sheets'] });
    };
    socket.on('sheet:updated', onSheetUpdated);
    return () => {
      socket.off('sheet:updated', onSheetUpdated);
    };
  }, [isAuthenticated, queryClient]);

  // Determine edit permission
  const editable = useMemo(() => {
    if (!draft) return false;
    if (!isAuthenticated) return Boolean(localGuestChar);
    if (isDm) return true;
    if (!viewer) return false;
    if (draft.accountId && draft.accountId !== viewer.id) return false;
    return viewer.permissions.capabilities.editOwnSheet !== false;
  }, [draft, isAuthenticated, localGuestChar, isDm, viewer]);

  const flushSave = useCallback(
    async (recordToSave?: CharacterRecord) => {
      const target = recordToSave ?? latestDraftRef.current;
      if (!target) return;

      if (!isAuthenticated) {
        setLocalGuestChar(target);
        dirtyRef.current = false;
        setSaveStatus('saved');
        return;
      }

      setSaveStatus('saving');
      try {
        const saved = await saveSheetApi(target.id, {
          accountId: target.accountId,
          isActiveForAccount: target.isActiveForAccount,
          lss: target.lss,
          ...(isDm && target.dmNotes !== undefined ? { dmNotes: target.dmNotes } : {})
        });
        lastSavedUpdatedAtRef.current = saved.updatedAt;
        lastRemoteUpdatedAtRef.current = saved.updatedAt;
        dirtyRef.current = false;
        setSaveStatus('saved');
        void queryClient.invalidateQueries({ queryKey: ['sheets'] });
      } catch (err) {
        setSaveStatus('error');
        showToast(err instanceof Error ? err.message : 'Ошибка сохранения листа', 'err');
      }
    },
    [isAuthenticated, isDm, queryClient, showToast]
  );

  // Clean up debounce timer on unmount
  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const updateChar = useCallback(
    (mutator: (char: CharacterRecord) => void, opts?: { immediate?: boolean }) => {
      const base = latestDraftRef.current;
      if (!base) return;
      const next = cloneDeep(base);
      mutator(next);
      next.updatedAt = new Date().toISOString();
      latestDraftRef.current = next;
      setDraft(next);
      dirtyRef.current = true;
      setSaveStatus('dirty');

      if (!isAuthenticated) {
        setLocalGuestChar(next);
        dirtyRef.current = false;
        setSaveStatus('saved');
        return;
      }

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      if (opts?.immediate) {
        void flushSave(next);
      } else {
        saveTimerRef.current = window.setTimeout(() => {
          saveTimerRef.current = null;
          void flushSave();
        }, 650);
      }
    },
    [isAuthenticated, flushSave]
  );

  const createNewSheet = useCallback(
    async (opts?: { name?: string; charClass?: string; edition?: SheetEdition; accountId?: string }) => {
      const blank = createBlankCharacter({
        name: opts?.name || 'Новый персонаж',
        charClass: opts?.charClass || '',
        edition: opts?.edition || '2014',
        playerName: viewer?.displayName || ''
      });

      if (!isAuthenticated) {
        setLocalGuestChar(blank);
        setDraft(blank);
        latestDraftRef.current = blank;
        showToast('Создан локальный демо-лист (войдите, чтобы сохранять в БД)');
        return blank;
      }

      try {
        const created = await createSheetApi({
          accountId: opts?.accountId ?? viewer?.id,
          isActiveForAccount: true,
          lss: blank.lss
        });
        const rec = dtoToRecord(created);
        lastSavedUpdatedAtRef.current = created.updatedAt;
        lastRemoteUpdatedAtRef.current = created.updatedAt;
        dirtyRef.current = false;
        setDraft(rec);
        latestDraftRef.current = rec;
        setSelectedSheetId(created.id);
        await queryClient.invalidateQueries({ queryKey: ['sheets'] });
        showToast(`Создан лист «${rec.lss.data.name.value}»`);
        return rec;
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Не удалось создать лист', 'err');
        return null;
      }
    },
    [isAuthenticated, viewer?.displayName, viewer?.id, queryClient, setSelectedSheetId, showToast]
  );

  const importLssFromJson = useCallback(
    async (rawJson: string, mode: 'replace' | 'new' = 'replace', targetAccountId?: string) => {
      const parsed = wrapSingleLssDoc(rawJson);

      if (!isAuthenticated) {
        setLocalGuestChar(parsed);
        setDraft(parsed);
        latestDraftRef.current = parsed;
        showToast(`Импортирован локальный лист «${parsed.lss.data.name.value}»`);
        return parsed;
      }

      if (mode === 'new' || !latestDraftRef.current) {
        const created = await createSheetApi({
          accountId: targetAccountId ?? viewer?.id,
          isActiveForAccount: true,
          lss: parsed.lss
        });
        const rec = dtoToRecord(created);
        lastSavedUpdatedAtRef.current = created.updatedAt;
        lastRemoteUpdatedAtRef.current = created.updatedAt;
        dirtyRef.current = false;
        setDraft(rec);
        latestDraftRef.current = rec;
        setSelectedSheetId(created.id);
        await queryClient.invalidateQueries({ queryKey: ['sheets'] });
        showToast(`Импортирован новый лист «${rec.lss.data.name.value}»`);
        return rec;
      }

      const current = latestDraftRef.current;
      const merged: CharacterRecord = {
        ...parsed,
        id: current.id,
        accountId: current.accountId,
        isActiveForAccount: current.isActiveForAccount,
        dmNotes: current.dmNotes,
        updatedAt: new Date().toISOString()
      };
      latestDraftRef.current = merged;
      setDraft(merged);
      await flushSave(merged);
      showToast(`Лист обновлён из LSS JSON («${merged.lss.data.name.value}»)`);
      return merged;
    },
    [isAuthenticated, viewer?.id, queryClient, setSelectedSheetId, flushSave, showToast]
  );

  const exportCurrentJson = useCallback((): string | null => {
    const current = latestDraftRef.current;
    if (!current) return null;
    return exportLssV2Json(current);
  }, []);

  const deleteCurrentSheet = useCallback(async () => {
    const current = latestDraftRef.current;
    if (!current) return;
    if (!isAuthenticated) {
      setLocalGuestChar(null);
      setDraft(null);
      latestDraftRef.current = null;
      return;
    }
    try {
      await deleteSheetApi(current.id);
      dirtyRef.current = false;
      setSelectedSheetId(null);
      await queryClient.invalidateQueries({ queryKey: ['sheets'] });
      showToast('Лист персонажа удалён');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка удаления листа', 'err');
    }
  }, [isAuthenticated, queryClient, setSelectedSheetId, showToast]);

  const uploadPortrait = useCallback(
    async (file: File) => {
      if (!editable) return;
      if (!isAuthenticated) {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            updateChar(
              (c) => {
                c.lss.data.avatar = { jpeg: reader.result, url: reader.result };
              },
              { immediate: true }
            );
            showToast('Портрет обновлён локально');
          }
        };
        reader.readAsDataURL(file);
        return;
      }

      try {
        const res = await uploadPortraitApi(file);
        updateChar(
          (c) => {
            c.lss.data.avatar = {
              ...(c.lss.data.avatar ?? {}),
              url: res.url,
              jpeg: res.url
            };
          },
          { immediate: true }
        );
        showToast('Портрет загружен');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Не удалось загрузить портрет', 'err');
      }
    },
    [editable, isAuthenticated, updateChar, showToast]
  );

  const rollFormula = useCallback(
    async (formula: string, label?: string) => {
      const current = latestDraftRef.current;
      const charName = current?.lss.data.name?.value;
      const fullLabel = charName && label ? `${charName}: ${label}` : label || charName || formula;
      try {
        const entry = await rollDiceViaApi(formula, fullLabel);
        showToast(`${entry.label || entry.formula}: ${entry.total} [${entry.rolls.join(', ')}]`);

        // Live sync Initiative roll to Combat Tracker when DM rolls for a character in active combat
        if (isDm && current?.id && label && /инициатив/i.test(label)) {
          try {
            const combatRes = await apiFetch<{
              combat: { combatants?: Array<Record<string, unknown>> };
            }>('/api/combat');
            const list = Array.isArray(combatRes.combat?.combatants)
              ? combatRes.combat.combatants
              : [];
            const hasMatch = list.some((c) => c.sheetId === current.id);
            if (hasMatch) {
              const nextCombatants = list.map((c) =>
                c.sheetId === current.id ? { ...c, initiative: entry.total } : c
              );
              await apiFetch('/api/combat', {
                method: 'PATCH',
                body: JSON.stringify({ combatants: nextCombatants })
              });
              void queryClient.invalidateQueries({ queryKey: ['combat'] });
            }
          } catch {
            // ignore optional combat sync error
          }
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Ошибка броска', 'err');
      }
    },
    [isDm, queryClient, showToast]
  );

  const derived = useMemo<DerivedSheet | null>(() => {
    if (!draft) return null;
    return computeDerived(draft);
  }, [draft]);

  // Build spell lookup dictionary for resolveSpellRef
  const spellDb = useMemo<Record<string, SpellLookupRecord>>(() => {
    const db: Record<string, SpellLookupRecord> = {};
    for (const sp of spellsByLowerName.values()) {
      const data = sp.data ?? {};
      db[sp.slug] = {
        slug: sp.slug,
        name: sp.name,
        nameEn: sp.nameEn,
        level: sp.level,
        school: sp.school,
        castingTime: String(data.casting_time ?? ''),
        range: String(data.range ?? ''),
        components: String(data.components ?? ''),
        duration: String(data.duration ?? ''),
        classes: String(data.classes ?? ''),
        source: sp.sourceGroup,
        concentration: Boolean(data.concentration),
        ritual: Boolean(data.ritual),
        description: String(data.desc ?? data.description ?? ''),
        higherLevels: String(data.higher_levels ?? '')
      };
    }
    return db;
  }, [spellsByLowerName]);

  const resolvedSpells = useMemo<SheetSpellEntry[]>(() => {
    if (!draft) return [];
    const sp = draft.lss.spells;
    const customList = sp.custom ?? [];
    const prepSet = new Set(sp.prepared ?? []);
    const bookSet = new Set(sp.book ?? []);
    const slotlessSet = new Set(sp.slotless ?? []);
    const grantedRefs = (sp.granted ?? [])
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          return String(obj.id || obj.slug || obj.name || '');
        }
        return '';
      })
      .filter(Boolean);
    const grantedSet = new Set(grantedRefs);

    const allRefs = Array.from(
      new Set([...prepSet, ...bookSet, ...slotlessSet, ...grantedSet])
    );

    return allRefs
      .map((ref) => ({
        ref,
        card: resolveSpellRef(ref, customList, spellDb),
        prepared: prepSet.has(ref),
        inBook: bookSet.has(ref),
        slotless: slotlessSet.has(ref),
        granted: grantedSet.has(ref)
      }))
      .sort((a, b) => a.card.level - b.card.level || a.card.name.localeCompare(b.card.name, 'ru'));
  }, [draft, spellDb]);

  const avatarUrl = useMemo<string | null>(() => {
    const av = draft?.lss.data.avatar;
    if (!av || typeof av !== 'object') return null;
    const raw = av.url ?? av.jpeg ?? av.webp ?? av.src;
    return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
  }, [draft]);

  return {
    authLoading,
    isAuthenticated,
    isDm,
    actualIsDm,
    viewer,
    isLoadingSheets: ownSheetsQuery.isLoading || partySheetsQuery.isLoading,
    accessibleSheets,
    summaryOnlySheets,
    selectedSheetId: draft?.id ?? selectedSheetId,
    setSelectedSheetId,
    char: draft,
    derived,
    avatarUrl,
    editable,
    saveStatus,
    viewMode,
    setViewMode,
    spellIndex,
    resolvedSpells,
    updateChar,
    flushSave,
    createNewSheet,
    importLssFromJson,
    exportCurrentJson,
    deleteCurrentSheet,
    uploadPortrait,
    rollFormula,
    openLocalDemo: () => createNewSheet({ name: 'Авантюрист Оэрта', charClass: 'Воин' })
  };
}
