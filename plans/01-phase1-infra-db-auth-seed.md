# Phase 1: Infrastructure, PostgreSQL, Auth & Seed Import Implementation Plan

> **For agentic workers (новый чат):** Сначала прочитай `../AGENTS.md` и `../PROGRESS.md`. Выполняй шаги по порядку; в конце отметь выполненное `[x]` в `PROGRESS.md`. **НЕ открывай целиком** тяжёлые `.json`/`.js` файлы в `../../Программа для боя/`.

**Goal:** Развернуть монорепозиторий `Greyhawk_VTT_3.0`, локальный PostgreSQL 16 (нативно для Windows ИЛИ через Docker, без обязательной привязки к Docker), схему Drizzle ORM, сессионную авторизацию (Мастер/Игрок/Гость с апгрейдом старых SHA-256 паролей) и скрипт импорта справочников и тайлов карты из `../Программа для боя`.

**Architecture:** `pnpm` workspace из трёх пакетов (`packages/shared`, `apps/api`, `apps/web`). База данных — локальный PostgreSQL 16 (служба Windows или Docker-контейнер на `localhost:5432`) либо облачная БД (Neon/Supabase по `DATABASE_URL`). API запускается через `tsx watch` на `3001`, Vite dev server — на `5173` с прокси `/api` и `/socket.io`.

**Tech Stack:** pnpm 9, Node.js 22+, TypeScript 5, Fastify 5, Drizzle ORM (`drizzle-kit`), PostgreSQL 16 (`postgres` драйвер), Vitest, Zod.

---

### Task 1: Инициализация монорепозитория и Docker PostgreSQL

**Files:**
- Create: `Greyhawk_VTT_3.0/pnpm-workspace.yaml`
- Create: `Greyhawk_VTT_3.0/package.json`
- Create: `Greyhawk_VTT_3.0/tsconfig.base.json`
- Create: `Greyhawk_VTT_3.0/docker-compose.dev.yml`
- Create: `Greyhawk_VTT_3.0/.env.example`

- [ ] **Step 1: Создать `pnpm-workspace.yaml`, корневой `package.json` и `tsconfig.base.json`**

```yaml
# Greyhawk_VTT_3.0/pnpm-workspace.yaml
packages:
  - 'packages/*'
  - 'apps/*'
```

```json
{
  "name": "greyhawk-vtt-3",
  "private": true,
  "packageManager": "pnpm@9.12.0",
  "scripts": {
    "dev": "pnpm --parallel --filter @greyhawk/api --filter @greyhawk/web dev",
    "build": "pnpm -r build",
    "test": "pnpm -r test",
    "db:push": "pnpm --filter @greyhawk/api db:push",
    "seed": "pnpm --filter @greyhawk/api seed"
  },
  "devDependencies": {
    "typescript": "^5.7.2",
    "vitest": "^2.1.8"
  }
}
```

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "isolatedModules": true
  }
}
```

- [ ] **Step 2: Создать `docker-compose.dev.yml` и `.env.example`**

```yaml
# Greyhawk_VTT_3.0/docker-compose.dev.yml
services:
  postgres:
    image: postgres:16-alpine
    container_name: greyhawk3_pg_dev
    restart: unless-stopped
    environment:
      POSTGRES_USER: greyhawk
      POSTGRES_PASSWORD: greyhawk_dev_password
      POSTGRES_DB: greyhawk_vtt
    ports:
      - '5432:5432'
    volumes:
      - pg_dev_data:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U greyhawk -d greyhawk_vtt']
      interval: 5s
      timeout: 3s
      retries: 10

volumes:
  pg_dev_data:
```

```env
# Greyhawk_VTT_3.0/.env.example
DATABASE_URL=postgres://greyhawk:greyhawk_dev_password@localhost:5432/greyhawk_vtt
API_PORT=3001
COOKIE_SECRET=change_me_min_32_chars_long_random_string
DM_PASSWORD=qwerty
UPLOAD_DIR=./data/uploads
CLIENT_ORIGIN=http://localhost:5173
```

- [ ] **Step 3: Подключить PostgreSQL (без Docker или с Docker) и установить зависимости**

Выбрать **любой** из вариантов:
- **Вариант A (без Docker — нативный Windows PostgreSQL 16):** установить `PostgreSQL.PostgreSQL.16` (`winget install PostgreSQL.PostgreSQL.16` или инсталлятор EDB), создать пользователя `greyhawk` с паролем `greyhawk_dev_password` и базу `greyhawk_vtt` на `localhost:5432`.
- **Вариант B (облачный Postgres без установки на ПК):** вставить строку подключения из Neon / Supabase в `.env` как `DATABASE_URL=...`.
- **Вариант C (Docker, если поддерживается ОС):** `docker compose -f docker-compose.dev.yml up -d`.

Затем выполнить:
```powershell
Copy-Item .env.example .env
pnpm install
```
Expected: `.env` настроен на работающий PostgreSQL, `pnpm install` завершён без ошибок.

---

### Task 2: Пакет `@greyhawk/shared` с базовыми типами прав и Zod-схемами

**Files:**
- Create: `Greyhawk_VTT_3.0/packages/shared/package.json`
- Create: `Greyhawk_VTT_3.0/packages/shared/tsconfig.json`
- Create: `Greyhawk_VTT_3.0/packages/shared/src/types/auth.ts`
- Create: `Greyhawk_VTT_3.0/packages/shared/src/rules/access.ts`
- Create: `Greyhawk_VTT_3.0/packages/shared/src/index.ts`
- Test: `Greyhawk_VTT_3.0/packages/shared/src/__tests__/access.test.ts`

- [ ] **Step 0: Создать `packages/shared/package.json` и `tsconfig.json`**

```json
// packages/shared/package.json
{
  "name": "@greyhawk/shared",
  "version": "1.0.0",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": { "types": "./src/index.ts", "import": "./src/index.ts" }
  },
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "test": "vitest run"
  },
  "dependencies": {
    "zod": "^3.24.1"
  },
  "devDependencies": {
    "typescript": "^5.7.2",
    "vitest": "^2.1.8"
  }
}
```

```json
// packages/shared/tsconfig.json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src",
    "declaration": true
  },
  "include": ["src"]
}
```

- [ ] **Step 1: Написать падающий тест для `canViewItem` и `canAccessTab`**

```typescript
// packages/shared/src/__tests__/access.test.ts
import { describe, expect, it } from 'vitest';
import { canAccessTab, canViewItem, DEFAULT_PERMISSIONS } from '../rules/access.js';

describe('access rules parity with v2', () => {
  it('hides hidden items from guests and players, allows selected account only', () => {
    const vasya = { id: 'acc_vasya', role: 'player' as const, permissions: DEFAULT_PERMISSIONS };
    const petya = { id: 'acc_petya', role: 'player' as const, permissions: DEFAULT_PERMISSIONS };

    expect(canViewItem({ access: { mode: 'hidden', accounts: [] } }, vasya, false)).toBe(false);
    expect(canViewItem({ access: { mode: 'hidden', accounts: [] } }, null, true)).toBe(true);
    expect(canViewItem({ access: { mode: 'selected', accounts: ['acc_vasya'] } }, vasya, false)).toBe(true);
    expect(canViewItem({ access: { mode: 'selected', accounts: ['acc_vasya'] } }, petya, false)).toBe(false);
    expect(canViewItem({ access: { mode: 'selected', accounts: ['acc_vasya'] } }, null, false)).toBe(false);
  });

  it('respects guest vs account tab permissions', () => {
    expect(canAccessTab('calendar', null, false)).toBe(false);
    expect(canAccessTab('map', null, false)).toBe(true);
    expect(canAccessTab('sheet', null, false)).toBe(false);
    const acc = { id: 'acc_1', role: 'player' as const, permissions: { ...DEFAULT_PERMISSIONS, tabs: { ...DEFAULT_PERMISSIONS.tabs, calendar: true } } };
    expect(canAccessTab('calendar', acc, false)).toBe(true);
    expect(canAccessTab('sheet', acc, false)).toBe(true);
  });
});
```

- [ ] **Step 2: Запустить тест и убедиться, что падает (модуль ещё не создан)**

Run: `pnpm --filter @greyhawk/shared test`
Expected: FAIL (`Cannot find module '../rules/access.js'`).

- [ ] **Step 3: Реализовать `auth.ts`, `access.ts` и `index.ts`**

```typescript
// packages/shared/src/types/auth.ts
export type AppTab = 'hub' | 'combat' | 'map' | 'lore' | 'mechanics' | 'party' | 'calendar' | 'dice' | 'sheet' | 'accounts';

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
```

```typescript
// packages/shared/src/rules/access.ts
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
  if (tab === 'combat' || tab === 'accounts') return false;
  if (!viewer) {
    return tab === 'map' || tab === 'lore' || tab === 'mechanics' || tab === 'party';
  }
  const tabs = viewer.permissions?.tabs || DEFAULT_PERMISSIONS.tabs;
  return Boolean(tabs[tab as keyof typeof tabs]);
}
```

- [ ] **Step 4: Повторно запустить тесты `@greyhawk/shared`**

Run: `pnpm --filter @greyhawk/shared test`
Expected: PASS (2/2 tests passed).

---

### Task 3: Подключение Drizzle ORM в `apps/api` и плагин авторизации (`scrypt` + совместимость со старыми SHA-256)

**Files:**
- Create: `Greyhawk_VTT_3.0/apps/api/package.json`
- Create: `Greyhawk_VTT_3.0/apps/api/tsconfig.json`
- Create: `Greyhawk_VTT_3.0/apps/api/drizzle.config.ts`
- Create: `Greyhawk_VTT_3.0/apps/api/src/env.ts`
- Create: `Greyhawk_VTT_3.0/apps/api/src/db/schema.ts` (из `plans/00-architecture-and-schema.md`)
- Create: `Greyhawk_VTT_3.0/apps/api/src/db/index.ts`
- Create: `Greyhawk_VTT_3.0/apps/api/src/lib/passwords.ts`
- Create: `Greyhawk_VTT_3.0/apps/api/src/routes/auth.ts`
- Create: `Greyhawk_VTT_3.0/apps/api/src/routes/accounts.ts`
- Test: `Greyhawk_VTT_3.0/apps/api/src/__tests__/passwords-auth.test.ts`

- [ ] **Step 0: Создать конфиги `apps/api` (`package.json`, `tsconfig.json`, `drizzle.config.ts`, `src/db/index.ts`)**

```json
// apps/api/package.json
{
  "name": "@greyhawk/api",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "tsx watch --env-file=../../.env src/server.ts",
    "build": "tsc -p tsconfig.json",
    "test": "vitest run",
    "db:push": "node --env-file=../../.env ./node_modules/drizzle-kit/bin.cjs push",
    "seed": "tsx --env-file=../../.env src/scripts/seed-from-v2.ts"
  },
  "dependencies": {
    "@fastify/cookie": "^11.0.1",
    "@fastify/cors": "^10.0.1",
    "@fastify/multipart": "^9.0.1",
    "@fastify/static": "^8.0.2",
    "@greyhawk/shared": "workspace:*",
    "drizzle-orm": "^0.38.3",
    "fastify": "^5.2.0",
    "postgres": "^3.4.5",
    "socket.io": "^4.8.1",
    "zod": "^3.24.1"
  },
  "devDependencies": {
    "@types/node": "^22.10.2",
    "drizzle-kit": "^0.30.1",
    "tsx": "^4.19.2",
    "typescript": "^5.7.2",
    "vitest": "^2.1.8"
  }
}
```

```typescript
// apps/api/drizzle.config.ts
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
  dialect: 'postgresql',
  dbCredentials: { url: process.env.DATABASE_URL! }
});
```

```typescript
// apps/api/src/db/index.ts
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from './schema.js';
import { env } from '../env.js';

const sql = postgres(env.DATABASE_URL);
export const db = drizzle(sql, { schema });
export { sql };
```

```json
// apps/api/tsconfig.json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src"]
}
```

```typescript
// apps/api/src/env.ts
import { z } from 'zod';

const EnvSchema = z.object({
  DATABASE_URL: z.string().min(1),
  API_PORT: z.coerce.number().default(3001),
  COOKIE_SECRET: z.string().min(16),
  DM_PASSWORD: z.string().min(1),
  UPLOAD_DIR: z.string().default('./data/uploads'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173')
});

export const env = EnvSchema.parse(process.env);
```

- [ ] **Step 1: Написать тест проверки хеширования паролей (новый `scrypt` и миграция `legacy-sha256` из v2)**

```typescript
// apps/api/src/__tests__/passwords-auth.test.ts
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { hashScryptPassword, verifyAndMaybeUpgradePassword } from '../lib/passwords.js';

describe('password hashing & legacy v2 compatibility', () => {
  it('verifies new scrypt passwords', async () => {
    const { hash, salt } = await hashScryptPassword('secret123');
    const res = await verifyAndMaybeUpgradePassword('secret123', {
      passwordAlgo: 'scrypt',
      passwordHash: hash,
      passwordSalt: salt
    });
    expect(res.valid).toBe(true);
    expect(res.upgraded).toBeNull();
  });

  it('verifies v2 SHA-256(salt:pass) and returns upgraded scrypt hash', async () => {
    const salt = '0123456789abcdef';
    const legacyHash = createHash('sha256').update(`${salt}:oldpass`).digest('hex');
    const res = await verifyAndMaybeUpgradePassword('oldpass', {
      passwordAlgo: 'legacy-sha256',
      passwordHash: legacyHash,
      passwordSalt: salt
    });
    expect(res.valid).toBe(true);
    expect(res.upgraded?.algo).toBe('scrypt');
    expect(res.upgraded?.hash).not.toBe(legacyHash);
  });
});
```

- [ ] **Step 2: Реализовать `apps/api/src/lib/passwords.ts`**

```typescript
// apps/api/src/lib/passwords.ts
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);

export async function hashScryptPassword(password: string): Promise<{ hash: string; salt: string }> {
  const salt = randomBytes(16).toString('hex');
  const buf = (await scryptAsync(password, salt, 64)) as Buffer;
  return { hash: buf.toString('hex'), salt };
}

export async function verifyAndMaybeUpgradePassword(
  password: string,
  acc: { passwordAlgo: 'scrypt' | 'legacy-sha256'; passwordHash: string; passwordSalt: string }
): Promise<{ valid: boolean; upgraded: { algo: 'scrypt'; hash: string; salt: string } | null }> {
  if (acc.passwordAlgo === 'legacy-sha256') {
    const candidateHex = createHash('sha256').update(`${acc.passwordSalt}:${password}`).digest('hex');
    const a = Buffer.from(candidateHex, 'hex');
    const b = Buffer.from(acc.passwordHash, 'hex');
    const valid = a.length === b.length && timingSafeEqual(a, b);
    if (!valid) return { valid: false, upgraded: null };
    const next = await hashScryptPassword(password);
    return { valid: true, upgraded: { algo: 'scrypt', ...next } };
  }
  const buf = (await scryptAsync(password, acc.passwordSalt, 64)) as Buffer;
  const expected = Buffer.from(acc.passwordHash, 'hex');
  return { valid: buf.length === expected.length && timingSafeEqual(buf, expected), upgraded: null };
}
```

- [ ] **Step 3: Применить схему к PostgreSQL и прогнать тест паролей**

Run:
```powershell
pnpm --filter @greyhawk/api db:push
pnpm --filter @greyhawk/api test
```
Expected: таблицы созданы в Postgres, `passwords-auth.test.ts` — PASS.

- [ ] **Step 4: Реализовать эндпоинты `/api/auth` и `/api/accounts`**
  - `POST /api/auth/register`: валидация логина (`2..32`, зарезервированные имена `dm`, `master`, `admin`, `guest`, `гость`, `мастер`, `system`), `hashScryptPassword`, создание сессии с HttpOnly cookie (`gh_sid`).
  - `POST /api/auth/login`: вход по логину/паролю; при успешном входе с `legacy-sha256` сразу обновляет запись в таблице `accounts` на `scrypt`.
  - `POST /api/auth/dm-login`: сверяет `password === env.DM_PASSWORD` через `timingSafeEqual`, выдает HttpOnly cookie `role='dm'`.
  - `POST /api/auth/change-password`: смена пароля с проверкой текущего пароля и рехэшем в `scrypt`.
  - `POST /api/auth/logout` и `GET /api/auth/me`.
  - `GET /api/accounts` (отдает только `PublicAccount`, без хешей/соли) и `POST /api/accounts` (`create` / `update` / `delete` / `reset_password`, строго для `session.role === 'dm'`).

---

### Task 4: Скрипт переноса справочников и тайлов карты из v2 (`seed-from-v2.ts`)

**Files:**
- Create: `Greyhawk_VTT_3.0/apps/api/src/scripts/seed-from-v2.ts`

- [ ] **Step 1: Написать скрипт импорта статических данных v2 в PostgreSQL и `apps/web/public`**

Логика `seed-from-v2.ts`:
1. Читает `../Программа для боя/bestiary_data.json` (JSON-массив 2877+ монстров) и делает батч `onConflictDoNothing` по 500 строк в `compendium_monsters`.
2. Загружает `.js` справочники через `node:vm` с фейковым `window` (без чтения этих файлов в чат!):
   ```typescript
   const sandbox: { window: Record<string, any> } = { window: {} };
   vm.runInNewContext(fs.readFileSync(path.join(V2_DIR, 'spells_data.js'), 'utf8'), sandbox);
   vm.runInNewContext(fs.readFileSync(path.join(V2_DIR, 'feats_data.js'), 'utf8'), sandbox);
   vm.runInNewContext(fs.readFileSync(path.join(V2_DIR, 'greyhawk_gods_data.js'), 'utf8'), sandbox);
   // window.DND_SPELLS_DATABASE -> словарь { [slug]: SpellObj } (1275 шт.)
   // window.DND_FEATS_DATABASE -> словарь { [slug]: FeatObj } (233 шт.)
   // window.GREYHAWK_TTG_DEITIES -> массив DeityObj[] (24 бога) -> lore_entries с kind = 'deity'
   ```
   *(Критично: legacy-файл `greyhawk_map_data.js` на 21.8 МБ НЕ трогать — используется `map_tiles/`!)*
3. Копирует рекурсивно `../Программа для боя/map_tiles` (344 `.webp`) в `apps/web/public/map_tiles` и `../Программа для боя/textures` (2 файла) в `apps/web/public/textures`.
4. Инициализирует дефолтные строки `world_settings` (`worldSeed: 591`, начальная минута Грейхока `currentMinute: 5 * 28 * 1440 + 9 * 60` или по `dateToMinutes(591, 5, 1, 9, 0)`), `map_state_store` (`milesPerHex30: 30`), `party_store`, `combat_encounters`.

- [ ] **Step 2: Запустить seed и проверить количество записей в БД (работает и без Docker)**

Run:
```powershell
pnpm --filter @greyhawk/api seed
pnpm --filter @greyhawk/api exec tsx --env-file=../../.env -e "import { db, sql } from './src/db/index.js'; const r = await sql\`SELECT (SELECT count(*)::int FROM compendium_monsters) AS monsters, (SELECT count(*)::int FROM compendium_spells) AS spells, (SELECT count(*)::int FROM compendium_feats) AS feats, (SELECT count(*)::int FROM lore_entries WHERE kind='deity') AS deities\`; console.log(r[0]); await sql.end();"
```
Expected: `{ monsters: >= 2877, spells: 1275, feats: 233, deities: 24 }`.
