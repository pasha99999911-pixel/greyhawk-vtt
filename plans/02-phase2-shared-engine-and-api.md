# Phase 2: Shared Engine, REST API & Realtime WebSockets Implementation Plan

> **For agentic workers (новый чат):** Сначала прочитай `../AGENTS.md`, `../PROGRESS.md` и проверь `../plans/06-delegator-playbook.md` (Task 1, Task 3 security-тесты и Task 4 можно делегировать Web-модели через `ai-delegate.cmd`). Исходник расчётов v2 лежит в `../../Программа для боя/sheet_lss_engine.js` (`L1–1025` и `L1395–1580`) и `../../Программа для боя/lss_spell_slugs.js` — бери только эти диапазоны строк. По завершении обнови `PROGRESS.md`.

**Goal:** Портировать математику листа персонажа LSS (`sheet_lss_engine`) и парсер бросков в `@greyhawk/shared` с Vitest-тестами, реализовать базовый `server.ts` + `auth-guard.ts`, все REST-роуты Fastify с серверной фильтрацией секретов/`dmNotes` и Socket.IO для live-синхронизации.

**Architecture:** Вся бизнес-математика D&D 5e (`computeDerived`, слои КЗ/ХП, истощение 2014/2024, формулы `{{formula}}`, LSS JSON v2 import/export) живёт в `packages/shared`. Сервер авторизует запросы через HttpOnly cookie `gh_sid` (`getRequestSession`), отдаёт пагинированные справочники и режет `dmNotes`/`access` до сериализации.

**Tech Stack:** TypeScript 5, Fastify 5, `@fastify/cookie`, `@fastify/cors`, `@fastify/multipart`, `@fastify/static`, Drizzle ORM, Socket.IO 4, Zod, Vitest.

---

### Task 0: Базовый сервер Fastify и `auth-guard.ts` (если не созданы в Фазе 1)

**Files:**
- Create: `Greyhawk_VTT_3.0/apps/api/src/plugins/auth-guard.ts`
- Create: `Greyhawk_VTT_3.0/apps/api/src/server.ts`

- [ ] **Step 1: Реализовать `auth-guard.ts` с единым контрактом сессии**
  - `getRequestSession(req)`: читает подписанную cookie `gh_sid`, хэширует токен `sha256` и ищет активную запись в таблице `sessions` (`expiresAt > now()`), подтягивает `accounts` (при `active === false` сбрасывает в `guest`).
  - Возвращает `{ role: 'dm' | 'player' | 'guest', account: PublicAccount | null }`.
  - Хелпер `requireDm(req, reply)`: если `session.role !== 'dm'`, сразу возвращает `403 Forbidden`.
- [ ] **Step 2: Собрать `server.ts`**
  - Регистрирует `@fastify/cookie` (`COOKIE_SECRET`), `@fastify/cors` (`origin: env.CLIENT_ORIGIN, credentials: true`), `@fastify/multipart`, `@fastify/static` для `/uploads` из `env.UPLOAD_DIR`, подключает роуты `auth`, `accounts`, `compendium`, `world`, `map`, `lore`, `party`, `sheets`, `combat`, `uploads` и инициализирует Socket.IO на `fastify.server`.

---

### Task 1: Портирование `sheet_lss_engine.js` в `@greyhawk/shared`

**Files:**
- Create: `Greyhawk_VTT_3.0/packages/shared/src/types/sheet.ts`
- Create: `Greyhawk_VTT_3.0/packages/shared/src/rules/lss-engine.ts`
- Create: `Greyhawk_VTT_3.0/packages/shared/src/rules/dice.ts`
- Test: `Greyhawk_VTT_3.0/packages/shared/src/__tests__/lss-engine.test.ts`

- [ ] **Step 1: Написать тесты портированного движка (математика 2014/2024, истощение, ресурсы, импорт LSS v2)**

```typescript
// packages/shared/src/__tests__/lss-engine.test.ts
import { describe, expect, it } from 'vitest';
import { computeDerived, wrapSingleLssDoc, exportLssV2Json } from '../rules/lss-engine.js';

describe('LSS Engine TS port', () => {
  it('calculates proficiency bonus, AC with shield, and 2024 exhaustion penalties', () => {
    const doc = wrapSingleLssDoc({
      edition: '2024',
      data: {
        info: { level: { value: 5 } },
        stats: { dex: { score: 16 } },
        vitality: { ac: { value: '15' }, shield: { value: true, mod: 2 }, 'hp-max': { value: 40 } },
        exhaustion: 2
      }
    });
    const derived = computeDerived(doc);
    expect(derived.proficiency).toBe(3);
    expect(derived.ac).toBe(17);
    // В редакции 2024 каждый уровень истощения даёт -2 к броскам d20 и Сл спасбросков заклинаний
    expect(derived.d20ExhaustionPenalty).toBe(-4);
  });

  it('round-trips LSS v2 stringified data JSON', () => {
    const doc = wrapSingleLssDoc({ data: { name: { value: 'Лаура' } } });
    const exported = JSON.parse(exportLssV2Json(doc));
    expect(exported.jsonType).toBe('character');
    expect(exported.version).toBe('2');
    expect(typeof exported.data).toBe('string');
    const reimported = wrapSingleLssDoc(exported);
    expect(reimported.lss.data.name?.value).toBe('Лаура');
  });
});
```

- [ ] **Step 2: Запустить тест и убедиться, что падает**

Run: `pnpm --filter @greyhawk/shared test`
Expected: FAIL (`Cannot find module '../rules/lss-engine.js'`).

- [ ] **Step 3: Перенести функции расчётов из `../Программа для боя/sheet_lss_engine.js`**
  - Перенести чистые функции без DOM-зависимостей (`computeDerived`, `evalFormula`, `evalAcLayers`, `wrapSingleLssDoc`, `exportLssV2Json`, `buildSummarySnapshot`, `parseDiceSegments`, `toggleTaskItemAt`, `normalizeDisabledBlocks`).
  - Конвертер TipTap-HTML (`tiptapToHtml` / `htmlToTiptap`) в 3.0 **не нужен** в ручном виде: на фронте используется нативный `@tiptap/react`, который напрямую работает со структурой `type: 'doc'` LSS v2.
  - Перенести словарь слагов заклинаний `lss_spell_slugs.js` в `packages/shared/src/rules/spell-slugs.ts` для сопоставления заклинаний при импорте с LSS.

- [ ] **Step 4: Запустить Vitest для `@greyhawk/shared`**

Run: `pnpm --filter @greyhawk/shared test`
Expected: PASS.

---

### Task 2: Пагинированные API справочников и редактор Мастера (`/api/compendium/*`)

**Files:**
- Create: `Greyhawk_VTT_3.0/apps/api/src/routes/compendium.ts`
- Test: `Greyhawk_VTT_3.0/apps/api/src/__tests__/compendium-security.test.ts`

- [ ] **Step 1: Реализовать SQL-поиск и фильтрацию**
  - `GET /api/compendium/monsters?q=&folder=&cr=&type=&limit=60&offset=0`: поиск по `ILIKE`, возврат списка папок и пагинированных карточек (без отдачи всех 12 МБ разом).
  - `GET /api/compendium/spells?q=&level=&school=&sourceGroup=&homebrew=&limit=60&offset=0`: фильтрация по `canViewItem(spell, session.account, isDm)`.
  - `GET /api/compendium/feats?q=&hasReq=&homebrew=&limit=60&offset=0`: фильтрация по `canViewItem`.
  - `POST/PATCH/DELETE` для Мастера (`requireDm`): создание кастомных записей, редактирование базовых (`isOverridden = true`), мягкое удаление (`isDeleted = true`) + broadcast в Socket.IO (`compendium:updated`).

- [ ] **Step 2: Написать интеграционный тест на фильтрацию секретных хоумбрю-заклинаний/черт от Игрока**

Run: `pnpm --filter @greyhawk/api test`
Expected: PASS (секретное заклинание с `access.mode='hidden'` или `selected: ['acc_vasya']` не возвращается гостю и другому игроку).

---

### Task 3: API Мира, Карты, Лора, Партии и Заметок Мастера (`/api/world`, `/api/map`, `/api/lore`, `/api/party`, `/api/dm-notes`)

**Files:**
- Create: `Greyhawk_VTT_3.0/apps/api/src/routes/world.ts`
- Create: `Greyhawk_VTT_3.0/apps/api/src/routes/map.ts`
- Create: `Greyhawk_VTT_3.0/apps/api/src/routes/lore.ts`
- Create: `Greyhawk_VTT_3.0/apps/api/src/routes/party.ts`
- Create: `Greyhawk_VTT_3.0/apps/api/src/routes/uploads.ts`
- Test: `Greyhawk_VTT_3.0/apps/api/src/__tests__/isolation.test.ts`

- [ ] **Step 1: Реализовать роуты модулей с жёсткой очисткой секретов на сервере**
  - `/api/world`: `GET` (текущее время Оэрта `currentMinute`, регион погоды, фразы фона), `PATCH` (`requireDm`).
  - `/api/lore`: `GET` возвращает папки + записи Лора, прошедшие `canViewItem`; для `session.role !== 'dm'` принудительно удаляет `dmNotes` и скрывает `shopItems` с `dmOnly: true`. Мастер может создавать/двигать папки, переключать `tharizdunVisibleToPlayers`.
  - `/api/map`: `GET` отфильтровывает секретные `markers` и `regions` через `canViewItem` и вырезает `dmNotes` у регионов; `PATCH` (`requireDm`) обновляет маркеры, отряд, маршруты и регионы с мгновенным push `map:updated`.
  - `/api/party` и `/api/dm-notes`: инвентарь (правку инвентаря можно разрешить игроку через `permissions.capabilities.editPartyInventory`), хроника с `canViewItem`, `/api/dm-notes` строго `requireDm` (`403` для игроков и гостей).
  - `/api/uploads`: загрузка `.webp`/`.png`/`.jpg` (аватары персонажей, токены, портреты, новые карты) до 15 МБ в `UPLOAD_DIR` с проверкой MIME-сигнатуры.

- [ ] **Step 2: Проверить изоляцию секретов в `isolation.test.ts`**
  - Убедиться тестом, что `GET /api/lore`, `GET /api/map` и `GET /api/dm-notes` от имени Игрока не содержат ни одного `dmNotes` или скрытого маркера/региона/магазина.

Run: `pnpm --filter @greyhawk/api test`
Expected: PASS.

---

### Task 4: API Персональных Листов и Live Боевого Трекера (`/api/sheets`, `/api/combat`, Socket.IO)

**Files:**
- Create: `Greyhawk_VTT_3.0/apps/api/src/routes/sheets.ts`
- Create: `Greyhawk_VTT_3.0/apps/api/src/routes/combat.ts`
- Create: `Greyhawk_VTT_3.0/apps/api/src/plugins/realtime.ts`
- Test: `Greyhawk_VTT_3.0/apps/api/src/__tests__/sheets-combat.test.ts`

- [ ] **Step 1: Реализовать `/api/sheets` без конфликта перезаписи между игроками**
  - Каждое сохранение обновляет конкретную строку таблицы `character_sheets` с пересчётом `summary = buildSummarySnapshot(doc)` через `@greyhawk/shared`.
  - `GET /api/sheets/party`: для Мастера — все листы с `dmNotes`; для игрока — в зависимости от `viewOtherSheets` (`none` -> только свои, `summary` -> карточки ХП/КЗ/уровня без `dmNotes`, `full` -> полные листы без `dmNotes`).
  - `POST /api/sheets/:id`: при `role !== 'dm'` проверяет `ownerId === session.accountId` и `editOwnSheet !== false`, **сохраняет прежний `dmNotes` в БД нетронутым**, рассылает `sheet:updated` в комнату.

- [ ] **Step 2: Реализовать `/api/combat` и Socket.IO комнату `campaign`**
  - Подключить `@socket.io/fast-adapter` или встроенный `socket.io` к `fastify.server`.
  - Аутентификация WS-соединения по подписанной cookie `gh_sid`: Мастер попадает в `campaign:dm`, остальные — в `campaign:public`.
  - Событие `dice:roll` сохраняет бросок в `combat_encounters.dice_log` (до 200 последних записей) и транслирует всем подключённым игрокам в реальном времени.

- [ ] **Step 3: Запустить полный тестовый прогон API и shared**

Run: `pnpm --filter @greyhawk/shared test; pnpm --filter @greyhawk/api test`
Expected: ALL PASSED.
