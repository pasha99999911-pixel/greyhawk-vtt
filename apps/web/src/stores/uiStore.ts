import { create } from 'zustand';
import type { AppTab } from '@greyhawk/shared';

export type ThemeMode = 'cyberpunk' | 'parchment';
export type MechanicsSubTab = 'bestiary' | 'spells' | 'feats';

export interface ToastState {
  text: string;
  kind: 'ok' | 'err';
}

const DEFAULT_MEME_PHRASES = [
  'Опять на единичку...',
  'Мастер душит',
  'Критический провал',
  'Бард соблазнил дракона',
  'ТКП уже близко (TPK)',
  'Плут опять спёр лут',
  'Мастер, а можно перебросить?',
  'Фаербол в закрытую комнату',
  'Паладин потерял клятву',
  'Колдун без ячеек',
  'План был надёжный как швейцарские часы',
  'Чек на внимательность: 1',
  'Д20 проклят',
  'Где мой лут?!'
];

const VALID_TABS: ReadonlySet<AppTab> = new Set<AppTab>([
  'hub',
  'combat',
  'map',
  'lore',
  'mechanics',
  'party',
  'calendar',
  'dice',
  'sheet',
  'accounts'
]);

function readInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem('greyhawk_theme');
    if (saved === 'parchment' || saved === 'cyberpunk') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'cyberpunk';
}

function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', theme);
  document.body.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme === 'parchment' ? '#ebe0c8' : '#0c1116');
  }
}

function readInitialTab(): AppTab {
  if (typeof window === 'undefined') return 'hub';
  const hash = window.location.hash.replace(/^#/, '') as AppTab;
  return VALID_TABS.has(hash) ? hash : 'hub';
}

function readInitialPhrases(): string[] {
  try {
    const raw = localStorage.getItem('dnd_custom_phrases');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map(String);
      }
    }
  } catch {
    // ignore storage errors
  }
  return [...DEFAULT_MEME_PHRASES];
}

function readInitialPrintSlugs(): string[] {
  try {
    const raw = localStorage.getItem('greyhawk_spell_print_slugs');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(String);
    }
  } catch {
    // ignore
  }
  return [];
}

export interface UiState {
  theme: ThemeMode;
  activeTab: AppTab;
  mechanicsSubTab: MechanicsSubTab;
  selectedBestiaryMonsterId: string | null;
  selectedLoreEntryId: string | null;
  selectedMapMarkerId: string | null;
  selectedSpellPrintSlugs: string[];
  spellModalQuery: string | null;
  toast: ToastState | null;
  impersonateAccountId: string | null;
  loginModalOpen: boolean;
  customPhrases: string[];
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setActiveTab: (tab: AppTab) => void;
  setMechanicsSubTab: (subTab: MechanicsSubTab) => void;
  setSelectedBestiaryMonsterId: (id: string | null) => void;
  setSelectedLoreEntryId: (id: string | null) => void;
  setSelectedMapMarkerId: (id: string | null) => void;
  toggleSpellPrintSlug: (slug: string) => void;
  setSpellPrintSlugs: (slugs: string[]) => void;
  setSpellModalQuery: (query: string | null) => void;
  showToast: (text: string, kind?: 'ok' | 'err') => void;
  clearToast: () => void;
  setImpersonateAccountId: (accountId: string | null) => void;
  setLoginModalOpen: (open: boolean) => void;
  setCustomPhrases: (phrases: string[]) => void;
}

const initialTheme = readInitialTheme();
applyThemeToDocument(initialTheme);

export const useUiStore = create<UiState>((set, get) => ({
  theme: initialTheme,
  activeTab: readInitialTab(),
  mechanicsSubTab: 'bestiary',
  selectedBestiaryMonsterId: null,
  selectedLoreEntryId: null,
  selectedMapMarkerId: null,
  selectedSpellPrintSlugs: readInitialPrintSlugs(),
  spellModalQuery: null,
  toast: null,
  impersonateAccountId: null,
  loginModalOpen: false,
  customPhrases: readInitialPhrases(),

  setTheme: (theme) => {
    applyThemeToDocument(theme);
    try {
      localStorage.setItem('greyhawk_theme', theme);
    } catch {
      // ignore
    }
    set({ theme });
  },

  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'cyberpunk' ? 'parchment' : 'cyberpunk';
    get().setTheme(next);
  },

  setActiveTab: (tab) => {
    if (typeof window !== 'undefined') {
      const nextHash = `#${tab}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, '', nextHash);
      }
    }
    set({ activeTab: tab });
  },

  setMechanicsSubTab: (mechanicsSubTab) => set({ mechanicsSubTab }),

  setSelectedBestiaryMonsterId: (selectedBestiaryMonsterId) => set({ selectedBestiaryMonsterId }),

  setSelectedLoreEntryId: (selectedLoreEntryId) => set({ selectedLoreEntryId }),

  setSelectedMapMarkerId: (selectedMapMarkerId) => set({ selectedMapMarkerId }),

  toggleSpellPrintSlug: (slug) => {
    const prev = get().selectedSpellPrintSlugs;
    const next = prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug];
    try {
      localStorage.setItem('greyhawk_spell_print_slugs', JSON.stringify(next));
    } catch {
      // ignore
    }
    set({ selectedSpellPrintSlugs: next });
  },

  setSpellPrintSlugs: (slugs) => {
    const unique = Array.from(new Set(slugs));
    try {
      localStorage.setItem('greyhawk_spell_print_slugs', JSON.stringify(unique));
    } catch {
      // ignore
    }
    set({ selectedSpellPrintSlugs: unique });
  },

  setSpellModalQuery: (spellModalQuery) => set({ spellModalQuery }),

  showToast: (text, kind = 'ok') => {
    set({ toast: { text, kind } });
    window.setTimeout(() => {
      if (get().toast?.text === text) {
        set({ toast: null });
      }
    }, 3500);
  },

  clearToast: () => set({ toast: null }),

  setImpersonateAccountId: (accountId) => {
    set({ impersonateAccountId: accountId });
  },

  setLoginModalOpen: (open) => {
    set({ loginModalOpen: open });
  },

  setCustomPhrases: (phrases) => {
    const cleaned = phrases.map((p) => p.trim()).filter(Boolean);
    const next = cleaned.length > 0 ? cleaned : [...DEFAULT_MEME_PHRASES];
    try {
      localStorage.setItem('dnd_custom_phrases', JSON.stringify(next));
    } catch {
      // ignore
    }
    set({ customPhrases: next });
  }
}));

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    const hash = window.location.hash.replace(/^#/, '') as AppTab;
    if (VALID_TABS.has(hash) && useUiStore.getState().activeTab !== hash) {
      useUiStore.setState({ activeTab: hash });
    }
  });
}
