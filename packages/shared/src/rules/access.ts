import type { AccessRule, AccountPermissions, AppTab, PublicAccount } from '../types/auth.js';

export const DEFAULT_PERMISSIONS: AccountPermissions = {
  tabs: { map: true, lore: true, mechanics: true, party: true, calendar: false, dice: false, sheet: true },
  capabilities: { editOwnSheet: true, viewOtherSheets: 'summary', editPartyInventory: false }
};

export function normalizeAccess(raw: unknown, legacyVisibleToPlayers?: boolean, legacySecret?: boolean): AccessRule {
  if (raw && typeof raw === 'object' && 'mode' in raw) {
    const r = raw as { mode?: unknown; accounts?: unknown };
    const mode = r.mode === 'hidden' || r.mode === 'selected' ? r.mode : 'all';
    const accs = Array.isArray(r.accounts) ? r.accounts.map(String).filter(Boolean) : [];
    return { mode, accounts: accs };
  }
  if (legacySecret === true || legacyVisibleToPlayers === false) {
    return { mode: 'hidden', accounts: [] };
  }
  return { mode: 'all', accounts: [] };
}

export function canViewItem(
  item: { access?: unknown; visibleToPlayers?: boolean; secret?: boolean } | null | undefined,
  viewer: Pick<PublicAccount, 'id' | 'role'> | null,
  isDm: boolean
): boolean {
  if (isDm) return true;
  if (!item) return false;
  const rule = normalizeAccess(item.access, item.visibleToPlayers, item.secret);
  if (rule.mode === 'all') return true;
  if (rule.mode === 'hidden') return false;
  return Boolean(viewer?.id && rule.accounts.includes(viewer.id));
}

export function canAccessTab(tab: AppTab, viewer: Pick<PublicAccount, 'permissions'> | null, isDm: boolean): boolean {
  if (isDm) return true;
  if (tab === 'hub') return true;
  if (tab === 'combat' || tab === 'accounts' || tab === 'plot') return false;
  if (!viewer) {
    return tab === 'map' || tab === 'lore' || tab === 'mechanics' || tab === 'party';
  }
  const tabs = viewer.permissions?.tabs || DEFAULT_PERMISSIONS.tabs;
  return Boolean(tabs[tab as keyof typeof tabs]);
}
