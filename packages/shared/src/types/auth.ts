export type AppTab = 'hub' | 'combat' | 'plot' | 'map' | 'lore' | 'mechanics' | 'party' | 'calendar' | 'dice' | 'sheet' | 'accounts';

export interface AccessRule {
  mode: 'all' | 'hidden' | 'selected';
  accounts: string[];
}

export interface AccountPermissions {
  tabs: {
    map: boolean;
    lore: boolean;
    mechanics: boolean;
    party: boolean;
    calendar: boolean;
    dice: boolean;
    sheet: boolean;
  };
  capabilities: {
    editOwnSheet: boolean;
    viewOtherSheets: 'none' | 'summary' | 'full';
    editPartyInventory: boolean;
  };
}

export interface PublicAccount {
  id: string;
  username: string;
  displayName: string;
  characterName: string;
  avatarColor: string;
  avatarUrl: string | null;
  role: 'dm' | 'player';
  active: boolean;
  permissions: AccountPermissions;
}
