import {
  pgTable,
  text,
  boolean,
  integer,
  jsonb,
  timestamp,
  uuid,
  index,
  uniqueIndex
} from 'drizzle-orm/pg-core';

export const accounts = pgTable(
  'accounts',
  {
    id: text('id').primaryKey(), // Сохраняем старые id вида acc_... + новые UUID
    username: text('username').notNull(),
    usernameLower: text('username_lower').notNull(),
    displayName: text('display_name').notNull(),
    characterName: text('character_name').notNull().default(''),
    avatarColor: text('avatar_color').notNull().default('#38bdf8'),
    avatarUrl: text('avatar_url'),
    role: text('role').$type<'dm' | 'player'>().notNull().default('player'),
    active: boolean('active').notNull().default(true),
    passwordAlgo: text('password_algo').$type<'scrypt' | 'legacy-sha256'>().notNull().default('scrypt'),
    passwordHash: text('password_hash').notNull(),
    passwordSalt: text('password_salt').notNull(),
    permissions: jsonb('permissions').notNull(), // { tabs: {...}, capabilities: {...} }
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex('accounts_username_lower_uidx').on(t.usernameLower)]
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tokenHash: text('token_hash').notNull(),
    accountId: text('account_id').references(() => accounts.id, { onDelete: 'cascade' }),
    role: text('role').$type<'dm' | 'player'>().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex('sessions_token_hash_uidx').on(t.tokenHash)]
);

export const worldSettings = pgTable('world_settings', {
  id: text('id').primaryKey().default('default'),
  worldSeed: integer('world_seed').notNull().default(591),
  currentMinute: integer('current_minute').notNull(),
  extraSeconds: integer('extra_seconds').notNull().default(0),
  syncRoundTime: boolean('sync_round_time').notNull().default(true),
  activeRegionId: text('active_region_id').notNull().default('temperate'),
  weatherRegions: jsonb('weather_regions').notNull(),
  weatherOverrides: jsonb('weather_overrides').notNull().default({}),
  calendarNotes: jsonb('calendar_notes').notNull().default({}),
  customPhrases: jsonb('custom_phrases').notNull().default([]),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

export const compendiumMonsters = pgTable(
  'compendium_monsters',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    nameEn: text('name_en').notNull().default(''),
    cr: text('cr').notNull().default('0'),
    type: text('type').notNull().default('humanoid'),
    folder: text('folder').notNull().default(''),
    isHorde: boolean('is_horde').notNull().default(false),
    isCustom: boolean('is_custom').notNull().default(false),
    isDeleted: boolean('is_deleted').notNull().default(false),
    data: jsonb('data').notNull(), // Полная карточка монстра (stats, actions, horde, traits)
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [index('monsters_folder_idx').on(t.folder), index('monsters_name_idx').on(t.name)]
);

export const compendiumSpells = pgTable(
  'compendium_spells',
  {
    slug: text('slug').primaryKey(),
    name: text('name').notNull(),
    nameEn: text('name_en').notNull().default(''),
    level: integer('level').notNull().default(0),
    school: text('school').notNull().default(''),
    sourceGroup: text('source_group').notNull().default(''),
    homebrew: boolean('homebrew').notNull().default(false),
    isCustom: boolean('is_custom').notNull().default(false),
    isOverridden: boolean('is_overridden').notNull().default(false),
    isDeleted: boolean('is_deleted').notNull().default(false),
    access: jsonb('access').notNull().default({ mode: 'all', accounts: [] }),
    data: jsonb('data').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [index('spells_level_idx').on(t.level), index('spells_name_idx').on(t.name)]
);

export const compendiumFeats = pgTable('compendium_feats', {
  slug: text('slug').primaryKey(),
  name: text('name').notNull(),
  nameEn: text('name_en').notNull().default(''),
  hasReq: boolean('has_req').notNull().default(false),
  homebrew: boolean('homebrew').notNull().default(false),
  isCustom: boolean('is_custom').notNull().default(false),
  isOverridden: boolean('is_overridden').notNull().default(false),
  isDeleted: boolean('is_deleted').notNull().default(false),
  access: jsonb('access').notNull().default({ mode: 'all', accounts: [] }),
  data: jsonb('data').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

export const compendiumEntries = pgTable(
  'compendium_entries',
  {
    slug: text('slug').primaryKey(),
    category: text('category').$type<'race' | 'class' | 'background' | 'equipment'>().notNull(),
    name: text('name').notNull(),
    nameEn: text('name_en').notNull().default(''),
    groupName: text('group_name').notNull().default(''),
    subtitle: text('subtitle').notNull().default(''),
    sourceGroup: text('source_group').notNull().default('Greyhawk Rebooted'),
    homebrew: boolean('homebrew').notNull().default(true),
    isDeleted: boolean('is_deleted').notNull().default(false),
    access: jsonb('access').notNull().default({ mode: 'hidden', accounts: [] }),
    data: jsonb('data').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    index('compendium_entries_cat_name_idx').on(t.category, t.name),
    index('compendium_entries_cat_group_idx').on(t.category, t.groupName)
  ]
);

export const loreFolders = pgTable('lore_folders', {
  id: text('id').primaryKey(),
  kind: text('kind').$type<'locations' | 'characters' | 'lore'>().notNull(),
  parentId: text('parent_id'),
  name: text('name').notNull(),
  note: text('note').notNull().default(''),
  access: jsonb('access').notNull().default({ mode: 'all', accounts: [] }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

export const loreEntries = pgTable('lore_entries', {
  id: text('id').primaryKey(),
  kind: text('kind').$type<'deity' | 'location' | 'character' | 'lore'>().notNull(),
  folderId: text('folder_id'),
  name: text('name').notNull(),
  subtitle: text('subtitle').notNull().default(''),
  pinned: boolean('pinned').notNull().default(false),
  description: text('description').notNull().default(''),
  dmNotes: text('dm_notes').notNull().default(''), // Никогда не отдаётся игрокам!
  access: jsonb('access').notNull().default({ mode: 'all', accounts: [] }),
  meta: jsonb('meta').notNull().default({}), // domains, isShop, shopItems, region, faction и т.д.
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

export const mapStateStore = pgTable('map_state_store', {
  id: text('id').primaryKey().default('greyhawk'),
  milesPerHex30: integer('miles_per_hex30').notNull().default(30),
  partyPos: jsonb('party_pos').notNull(),
  markers: jsonb('markers').notNull().default([]), // Фильтруются по item.access на API
  routes: jsonb('routes').notNull().default([]),
  regions: jsonb('regions').notNull().default([]), // Фильтруются по item.access + чистится dmNotes
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

export const partyStore = pgTable('party_store', {
  id: text('id').primaryKey().default('default'),
  partyName: text('party_name').notNull().default('Отряд Серого Ястреба'),
  coins: jsonb('coins').notNull(),
  inventory: jsonb('inventory').notNull().default([]),
  chronicle: jsonb('chronicle').notNull().default([]), // Фильтруется по item.access
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

export const dmNotesStore = pgTable('dm_notes_store', {
  id: text('id').primaryKey(),
  category: text('category').notNull().default('note'),
  status: text('status').notNull().default('new'),
  title: text('title').notNull(),
  playerName: text('player_name').notNull().default(''),
  body: text('body').notNull().default(''),
  dmResult: text('dm_result').notNull().default(''),
  pinned: boolean('pinned').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

export const characterSheets = pgTable(
  'character_sheets',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    isActiveForAccount: boolean('is_active_for_account').notNull().default(false),
    dmNotes: text('dm_notes').notNull().default(''), // Защищено на сервере: только для role='dm'
    summary: jsonb('summary').notNull().default({}),
    lss: jsonb('lss').notNull(), // Полная структура LSS v2 + edition 2014/2024 + spells + disabledBlocks
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [index('sheets_account_idx').on(t.accountId)]
);

export const combatEncounters = pgTable('combat_encounters', {
  id: text('id').primaryKey().default('active'),
  round: integer('round').notNull().default(1),
  activeTurnIdx: integer('active_turn_idx').notNull().default(0),
  combatants: jsonb('combatants').notNull().default([]),
  diceLog: jsonb('dice_log').notNull().default([]),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

export const campaignPlotStore = pgTable('campaign_plot_store', {
  id: text('id').primaryKey().default('default'),
  sessions: jsonb('sessions').notNull().default([]),
  sceneSets: jsonb('scene_sets').notNull().default([]),
  quests: jsonb('quests').notNull().default([]),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});
