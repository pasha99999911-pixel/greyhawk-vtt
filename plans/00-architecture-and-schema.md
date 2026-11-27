# Greyhawk VTT 3.0 — Архитектура и схема данных

> **Для исполнителя (AI-агента или разработчика):** это единый источник правды по структуре проекта, схеме PostgreSQL, правилам прав доступа и контрактам между `shared`, `api` и `web`. Все последующие фазы опираются строго на типы и таблицы из этого документа.

**Goal:** Спроектировать чистую модульную архитектуру D&D 5e VTT на TypeScript без лимитов Cloudflare, сохранив 100% совместимость со структурой данных v2 (`../Программа для боя`).

**Tech Stack:** pnpm workspaces, TypeScript 5, Fastify 5, Drizzle ORM, PostgreSQL 16, Socket.IO 4, React 19, Vite, `@tiptap/react`, Leaflet, Zod, Vitest, Playwright.

---

## 1. Целевая структура папок (`Greyhawk_VTT_3.0/`)

```text
Greyhawk_VTT_3.0/
├── pnpm-workspace.yaml
├── package.json
├── tsconfig.base.json
├── docker-compose.dev.yml           # Локальный Postgres 16 для разработки
├── docker-compose.prod.yml          # Caddy + API + Postgres на VPS
├── Caddyfile                        # HTTPS, проксирование /api, /socket.io, статики, /assets
├── plans/                           # Пошаговые планы всех 5 фаз
├── packages/
│   └── shared/                      # @greyhawk/shared — используется и на API, и в Web
│       ├── package.json
│       ├── tsconfig.json
│       └── src/
│           ├── index.ts
│           ├── types/
│           │   ├── auth.ts          # Account, Role, AccountPermissions, AccessRule
│           │   ├── compendium.ts    # MonsterDto, SpellDto, FeatDto, DeityDto
│           │   ├── world.ts         # CampaignWorld, MapState, LoreState, PartyState, CombatState
│           │   └── sheet.ts         # LssCharacterDoc, CharacterRecord, SheetSummary, SpellCardItem
│           ├── rules/
│           │   ├── access.ts        # canViewItem(item, viewer), canAccessTab(tab, viewer)
│           │   ├── dice.ts          # parseDiceFormula, rollDiceExpression
│           │   └── lss-engine.ts    # Порт sheet_lss_engine.js: computeDerived, calcAcLayers, LSS v2 импорт/экспорт
│           └── validation/
│               └── schemas.ts       # Zod-схемы входящих API-запросов
├── apps/
│   ├── api/                         # Fastify + Drizzle + Socket.IO сервер
│   │   ├── package.json
│   │   ├── drizzle.config.ts
│   │   └── src/
│   │       ├── server.ts
│           ├── env.ts
│           ├── db/
│           │   ├── index.ts
│           │   ├── schema.ts        # Полная PostgreSQL схема (раздел 2)
│           │   └── migrations/
│           ├── plugins/
│           │   ├── auth-guard.ts    # JWT cookie + DM password/session + legacy sha256->scrypt
│           │   └── realtime.ts      # Socket.IO комнаты (campaign, encounter, sheet)
│           ├── routes/
│           │   ├── auth.ts          # register, login, logout, me, change-password
│           │   ├── accounts.ts      # CRUD игроков Мастером, права, бан/активность
│           │   ├── compendium.ts    # Пагинированный поиск + CRUD Мастера по монстрам/спеллам/чертам/богам
│           │   ├── world.ts         # Календарь, погода, фразы фона, общие настройки мира
│           │   ├── map.ts           # Маркеры, маршруты, регионы, позиция отряда
│           │   ├── lore.ts          # Папки, локации (+ магазины), персонажи, статьи лора
│           │   ├── party.ts         # Казна, инвентарь, хроника, заметки Мастера
│           │   ├── sheets.ts        # Персональные листы LSS (own / list / DM override / dmNotes isolation)
│           │   ├── combat.ts        # Боевой трекер (инициатива, ХП, ходы, лог бросков)
│           │   └── uploads.ts       # Загрузка аватаров, токенов и кастомных карт на диск VPS
│           └── scripts/
│               ├── seed-from-v2.ts  # Импорт bestiary_data.json, spells_data.js, feats_data.js, gods, map_tiles
│               └── migrate-kv-dump.ts # Перенос live-состояния из Cloudflare (world_state, auth_accounts, sheet:*)
└── apps/
    └── web/                         # React + Vite SPA
        ├── package.json
        ├── index.html
        ├── public/
        │   ├── map_tiles/           # Скопированы 344 тайла из ../Программа для боя/map_tiles
        │   └── textures/            # Скопированы 2 текстуры из ../Программа для боя/textures
        └── src/
            ├── main.tsx
            ├── App.tsx
            ├── styles/
            │   ├── tokens.css       # Переменные тем Cyberpunk / Parchment
            │   ├── layout.css       # Левый рельс, хаб, Android <= 900px без scroll-trap
            │   ├── sheet-classic.css # Лист A4 (210x297mm, print 1:1, compact header, bottom-fill 2-col)
            │   └── spell-cards.css  # Карточки 63x88мм 3x3 A4
            ├── stores/              # Zustand + TanStack Query хуки
            ├── lib/
            │   ├── api.ts           # Типизированный fetch-клиент с cookies
            │   ├── socket.ts        # Socket.IO подписки
            │   └── formatters.ts    # Подсветка кубов/заклинаний в текстах (без XSS)
            └── features/
                ├── auth/            # Вход Гость/Игрок/Мастер, регистрация, панель #accounts, Имперсонация
                ├── combat/          # Боевой трекер + быстрый поиск бестиария + орды + лог кубов
                ├── compendium/      # Хаб Механик: Заклинания (1275+), Черты (233+), Бестиарий (2877+)
                ├── lore/            # Лор: Боги + живая аномалия Тариздуна, Локации/Магазины, Персонажи, Статьи
                ├── map/             # Leaflet карта (map_tiles 512px z0..6), маркеры, маршруты, полигоны регионов
                ├── calendar/        # Календарь Оэрта (591 ОЛ), погода, две луны
                ├── party/           # Портал партии (казна, рюкзак, хроника) + Заметки Мастера
                └── sheet/           # Лист LSS (интерактивный + классический A4 + TipTap + карточки заклинаний)
```

---

## 2. Полная схема PostgreSQL (`apps/api/src/db/schema.ts`)

Все секретные поля (`passwordHash`, `salt`, `dmNotes`) и права доступа (`access`) хранятся в явных колонках и **фильтруются на сервере до отправки HTTP/WS-ответа**.

```typescript
import {
  pgTable, text, boolean, integer, jsonb, timestamp, uuid, index, uniqueIndex
} from 'drizzle-orm/pg-core';

export const accounts = pgTable('accounts', {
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
}, (t) => [
  uniqueIndex('accounts_username_lower_uidx').on(t.usernameLower)
]);

export const sessions = pgTable('sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  tokenHash: text('token_hash').notNull(),
  accountId: text('account_id').references(() => accounts.id, { onDelete: 'cascade' }),
  role: text('role').$type<'dm' | 'player'>().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, (t) => [
  uniqueIndex('sessions_token_hash_uidx').on(t.tokenHash)
]);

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

export const compendiumMonsters = pgTable('compendium_monsters', {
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
}, (t) => [
  index('monsters_folder_idx').on(t.folder),
  index('monsters_name_idx').on(t.name)
]);

export const compendiumSpells = pgTable('compendium_spells', {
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
}, (t) => [
  index('spells_level_idx').on(t.level),
  index('spells_name_idx').on(t.name)
]);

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

export const characterSheets = pgTable('character_sheets', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  isActiveForAccount: boolean('is_active_for_account').notNull().default(false),
  dmNotes: text('dm_notes').notNull().default(''), // Защищено на сервере: только для role='dm'
  summary: jsonb('summary').notNull().default({}),
  lss: jsonb('lss').notNull(), // Полная структура LSS v2 + edition 2014/2024 + spells + disabledBlocks
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
}, (t) => [
  index('sheets_account_idx').on(t.accountId)
]);

export const combatEncounters = pgTable('combat_encounters', {
  id: text('id').primaryKey().default('active'),
  round: integer('round').notNull().default(1),
  activeTurnIdx: integer('active_turn_idx').notNull().default(0),
  combatants: jsonb('combatants').notNull().default([]),
  diceLog: jsonb('dice_log').notNull().default([]),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});
```

---

## 3. Матрица безопасности и синхронизации (обязательные правила)

1. **Авторизация через HttpOnly Cookie + Сессии в БД:**
   - Мастер входит по паролю (`DM_PASSWORD` из `.env`), игрок — по логину/паролю (`POST /api/auth/login`), гость — без куки (`role: 'guest'`, только публичные вкладки и объекты с `access.mode === 'all'`).
   - В коде клиента **никогда не хранится секретный `SYNC_TOKEN`**.
2. **Фильтрация секретов строго на бэкенде:**
   - Таблица `dm_notes_store` возвращает `403 Forbidden` для всех не-Мастеров.
   - Поля `dmNotes` у `loreEntries`, `mapStateStore.regions` и `characterSheets` удаляются в DTO-сериализаторе при `session.role !== 'dm'`.
   - При попытке игрока сделать `POST /api/sheets/:id` сервер **не затирает** колонку `dmNotes` в БД (обновляет только `lss` и `summary`).
   - Объекты с `access: { mode: 'hidden' | 'selected', accounts }` фильтруются единой функцией `canViewItem(item, viewerAccount)` из `@greyhawk/shared` и на API, и на клиенте (включая режим предпросмотра Мастера «глазами игрока»).
3. **Live-обновления по Socket.IO:**
   - Комнаты: `campaign:public` (все подключённые) и `campaign:dm` (только верифицированная сессия Мастера).
   - События: `world:updated`, `map:updated`, `combat:updated`, `dice:rolled`, `sheet:updated` (приватные или сводные — секретные `dmNotes` не транслируются в `campaign:public`).
