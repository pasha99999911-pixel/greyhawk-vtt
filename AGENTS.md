# AGENTS.md — Архитектура и инструкции по доработке (`Greyhawk_VTT_3.0`)

> **Читай первым в каждом новом чате!** Этот документ содержит полную карту файлов монорепозитория и пошаговые инструкции, **куда именно вносить правки**, чтобы добавлять, изменять или удалять функционал без лишнего поиска.

---

## 1. Технологический стек и запуск

- **Монорепозиторий:** `pnpm` workspaces (`packages/shared`, `apps/api`, `apps/web`)
- **Бэкенд (`apps/api`):** Fastify + Drizzle ORM + PostgreSQL 16 + Socket.IO + Zod
- **Фронтенд (`apps/web`):** React 19 + Vite 6 + TypeScript + TanStack Query + Zustand + Leaflet + Tiptap + Lucide Icons
- **Тесты:** Vitest (`packages/shared`, `apps/api`, `apps/web`) + Playwright (`apps/web/e2e/`)

### Основные команды (Windows / PowerShell — разделитель `;`, поиск через `Select-String`)
```powershell
pnpm dev                                                # запуск API (:3001) и Web (:5173)
pnpm build                                              # сборка shared + api + web
pnpm test                                               # все Vitest-тесты (shared + api + web)
pnpm --filter @greyhawk/web build                       # быстрая сборка только фронтенда
pnpm --filter @greyhawk/api build                       # быстрая сборка только бэкенда
cd apps/web; pnpm exec playwright test e2e/bugfixes.spec.ts e2e/full-smoke.spec.ts --reporter=list
```
- **Локальный PostgreSQL 16:** `C:\PostgreSQL\16` (БД `greyhawk_vtt`, пользователь `greyhawk`, пароль `greyhawk_dev_password`). Проверка: `C:\PostgreSQL\16\bin\pg_isready.exe -h 127.0.0.1 -p 5432`.

---

## 2. Полная структура проекта

### `packages/shared/src/` — Общие типы, правила D&D 5e и валидация
| Файл | Назначение |
| --- | --- |
| `types/auth.ts` | `AppTab`, `AccessRule`, `PublicAccount`, роли (`guest` / `player` / `dm`) |
| `types/compendium.ts` | `MonsterDto`, `SpellDto`, `FeatDto` |
| `types/sheet.ts` | `CharacterRecord`, `LssInnerData`, `DerivedSheet`, `TiptapDoc`, `SheetEdition` (`2014`/`2024`) |
| `types/world.ts` | `WorldStateDto`, `MapStateDto`, `MapMarker`, `MapRegion`, `LoreEntryDto`, `LoreFolderDto`, `PartyStateDto`, `CombatStateDto` |
| `rules/access.ts` | `canAccessTab()`, `canViewItem()`, `normalizeAccess()` — единые правила видимости |
| `rules/dice.ts` | Парсер и движок бросков кубов (`1d20+5`, `2к6+3`, преимущество/помеха) |
| `rules/lss-engine.ts` | Расчёт производных характеристик листа персонажа LSS (модификаторы, КЗ, навыки, спасброски, бонусы, заклинания) |
| `rules/spell-slugs.ts` | Нормализация слагов заклинаний |
| `validation/schemas.ts` | Общие Zod-схемы |

### `apps/api/src/` — Сервер Fastify, БД и WebSocket
| Файл | Назначение |
| --- | --- |
| `server.ts` | Точка входа Fastify: CORS, cookies, регистрация всех маршрутов `/api/*` и Socket.IO |
| `env.ts` | Переменные окружения (`.env`: `DATABASE_URL`, `DM_PASSWORD`, `API_PORT`, `CLIENT_ORIGIN`) |
| `db/schema.ts` | Схема всех таблиц PostgreSQL (Drizzle ORM) |
| `db/index.ts` | Подключение к PostgreSQL (`db`) |
| `db/migrations/` | SQL-миграции Drizzle (`drizzle-kit generate` / `migrate`) |
| `plugins/auth-guard.ts` | Проверка HttpOnly cookie, `request.auth`, `requireDm()`, `requireAuth()` |
| `plugins/realtime.ts` | Socket.IO: `emitPublic()`, `emitDm()`, live-события (`combat:updated`, `lore:updated`, `map:updated`, `sheet:updated`) |
| `lib/passwords.ts` | Хеширование паролей (`scrypt`) |
| `routes/auth.ts` | `/api/auth/me`, `/api/auth/dm-login`, `/api/auth/login`, `/api/auth/register`, `/api/auth/logout` |
| `routes/accounts.ts` | `/api/accounts` (управление аккаунтами игроков для Мастера) |
| `routes/compendium.ts` | `/api/compendium/monsters` (с `MONSTER_TYPE_ALIASES`), `/spells`, `/feats` |
| `routes/lore.ts` | `/api/lore`, CRUD папок и записей (включая `shopItems` с фильтрацией `dmOnly`), автосидинг и серверная маскировка Тариздуна (`deity_tharizdun`) |
| `routes/map.ts` | `/api/map` (GET/PATCH меток, регионов, маршрутов, позиции отряда с фильтрацией скрытого) |
| `routes/world.ts` | `/api/world` (календарь Оэрта 591 ОЛ, погода, заметки календаря, фразы фона) |
| `routes/combat.ts` | `/api/combat` (трекер боя) и `/api/combat/roll` (серверные броски кубов) |
| `routes/party.ts` | `/api/party` (казна, рюкзак отряда, хроника) и `/api/dm-notes` (строго только DM) |
| `routes/sheets.ts` | `/api/sheets/own`, `/api/sheets/:id`, импорт/экспорт LSS JSON, `dmNotes` скрыты от игроков |
| `routes/uploads.ts` | Загрузка аватаров/портретов |
| `scripts/seed-from-v2.ts` | Одноразовый импорт базы из старой версии `../Программа для боя` |

### `apps/web/src/` — Клиент React + Vite
| Файл / Папка | Назначение |
| --- | --- |
| `App.tsx` | Главный переключатель вкладок по `useUiStore(s => s.activeTab)` и проверка прав `canAccessTab` |
| `config/tabs.ts` | Массив `APP_TABS` (id, заголовок, описание, иконка `lucide-react`) |
| `stores/uiStore.ts` | Zustand-состояние: `activeTab`, `theme` (`cyberpunk` / `parchment` / `pony`), `toast`, выбранные сущности для переходов между вкладками, `impersonateAccountId` |
| `components/NavigationShell.tsx` | Боковая панель, мобильная шапка, шторка меню, баннер «глазами игрока», стикер пони в теме `pony` |
| `components/HubView.tsx` | Главный Хаб: логотип, переключение тем, карточки разделов |
| `components/BlackwallCanvas.tsx` | Анимированный фон (матрица + плавающие фразы) |
| `components/ToastBanner.tsx` | Всплывающие уведомления |
| `hooks/useAuth.ts` | `useEffectiveViewer()` (учитывает режим предпросмотра глазами игрока) |
| `hooks/useSpellIndex.ts` | Индекс всех заклинаний для автоподсветки ссылок в тексте |
| `lib/api.ts`, `compendiumApi.ts`, `sheetApi.ts`, `socket.ts` | Клиент `apiFetch`, вызовы API и Socket.IO синхронизация |
| `lib/formatters.tsx` | `<FormattedDiceText />` — автоссылки на броски кубов (`1к20+5`) и заклинания |
| `features/auth/` | `RoleLoginModal.tsx`, `AccessPicker.tsx` (выбор видимости: Все / Выбранные / Скрыто), `AccountsAdminPanel.tsx` |
| `features/lore/` | `LoreHubView.tsx` (Хаб, Боги, Локации и Магазины, Персонажи, Статьи, вики-ссылки `[[...]]`, inline+modal редактор товаров), `TharizdunGlitchCard.tsx` (анонимный 100% глитч+лаг сайта для игроков с инвариантом `3`, читаемый стих для Мастера) |
| `features/compendium/` | `MechanicsHubView.tsx`, `BestiaryView.tsx` (фильтры КО и Типа через `<select>`, русские типы/размеры), `SpellsGrimoireView.tsx`, `FeatsView.tsx`, `SpellModal.tsx` |
| `features/map/` | `GreyhawkMapView.tsx` (Leaflet `preferCanvas: true`, тултипы `.gh-map-tooltip`, ссылки в Лор, калькулятор маршрута), `mapIcons.ts` (48 SVG-иконок), `mapTravelMath.ts` (пресеты транспорта, темп, река, погода, отдых/ночёвки, ETA по календарю) |
| `features/calendar/` | `CalendarWeatherView.tsx`, `calendarMath.ts` (календарь Оэрта, луны Луна/Селена, генератор погоды) |
| `features/combat/` | `CombatTrackerView.tsx`, `DicePanel.tsx` |
| `features/party/` | `PartyPortalView.tsx`, `DmNotesView.tsx` |
| `features/sheet/` | `CharacterSheetView.tsx`, `useCharacterSheet.ts`, `InteractiveSheetView.tsx`, `modals/SheetModals.tsx`, `PartySheetsManagerModal.tsx`, `tiptap/` (редактор `LssRichEditor` + ноды `FormulaNode`, `ResourceNode`, `RollerNode`, `SpoilerNode`), `cards/` (печать карточек 63×88 мм), `classic/` (`ClassicSheetView.tsx`, `ClassicPage1.tsx`, `ClassicPages2to4.tsx`, `ClassicInventoryPages.tsx`, `ClassicGridBox.tsx`) |
| `styles/` | `tokens.css` (палитры 3 тем и фоны), `layout.css` (сетки, карта, тултипы, эффекты Тариздуна, Android `<= 900px`), `sheet-classic.css` (A4 196×284.5 мм + 2 стр. инвентаря), `sheet-interactive.css`, `spell-cards.css`, `lss-editor.css` |
| `apps/web/public/` | Статика: `map_tiles/` (игнор в git), `textures/` (игнор в git), `themes/pony/` (`pony_bg.jpg`, `pony_mascot.jpg`) |

---

## 3. Инструкции: как добавлять и удалять функционал

### A. Как ДОБАВИТЬ новую вкладку (раздел сайта)
1. **`packages/shared/src/types/auth.ts`** — добавить новый `id` в union-тип `AppTab`.
2. **`packages/shared/src/rules/access.ts`** — прописать доступность новой вкладки в `canAccessTab()` (гость / игрок / только Мастер).
3. **`apps/web/src/config/tabs.ts`** — добавить объект в `APP_TABS` (id, title, shortTitle, description, icon из `lucide-react`).
4. **`apps/web/src/stores/uiStore.ts`** — добавить `id` в `VALID_TABS` (чтобы работал URL-хэш `/#<id>`).
5. **`apps/web/src/features/<module>/<View>.tsx`** — создать React-компонент раздела.
6. **`apps/web/src/App.tsx`** — подключить рендер `<View />` в `switch (activeTab)`.

> **Как УДАЛИТЬ вкладку:** пройти те же 6 файлов в обратном порядке (убрать из `App.tsx`, `tabs.ts`, `uiStore.ts`, `access.ts`, `auth.ts` и удалить папку `features/<module>/`).

### B. Как ДОБАВИТЬ или УДАЛИТЬ API-эндпоинт и таблицу БД
1. **Схема БД:** добавить таблицу в `apps/api/src/db/schema.ts`, сгенерировать миграцию (`pnpm --filter @greyhawk/api exec drizzle-kit generate`) и применить (`drizzle-kit migrate`).
2. **Общие типы:** добавить DTO в `packages/shared/src/types/` и экспортировать из `packages/shared/src/index.ts`.
3. **Роут Fastify:** создать `apps/api/src/routes/<name>.ts`, валидировать вход через Zod, обязательно проверять права (`requireDm` / `requireAuth` / `canViewItem`) и **вырезать `dmNotes` / `dmOnly` для не-Мастера** до отправки JSON.
4. **Регистрация:** подключить `await fastify.register(<name>Routes)` в `apps/api/src/server.ts`.
5. **Realtime (если нужно живое обновление у всех игроков):** вызвать `fastify.realtime?.emitPublic('<event>', payload)` или `emitDm(...)` и подписаться в `apps/web/src/lib/socket.ts` с инвалидацией нужного `queryKey` TanStack Query.
6. **Удаление:** убрать регистрацию в `server.ts`, удалить файл роута, убрать обращения в `apps/web/src/lib/` и `features/`, затем удалить таблицу новой миграцией (если не нужна).

### C. Как ДОБАВИТЬ новую тему оформления (или удалить тему)
1. Положить фоны/картинки в `apps/web/public/themes/<theme-id>/`.
2. **`apps/web/src/stores/uiStore.ts`**: добавить `<theme-id>` в `ThemeMode`, в `readInitialTheme()`, в `applyThemeToDocument()` (`meta[name="theme-color"]`) и в цикл `toggleTheme()`.
3. **`apps/web/src/styles/tokens.css`**: добавить блок `:root[data-theme="<theme-id>"], [data-theme="<theme-id>"] { ... }` со всеми CSS-переменными и стилями `body[data-theme="<theme-id>"]`.
4. **`apps/web/src/components/HubView.tsx`** и **`NavigationShell.tsx`**: обновить подпись/иконку кнопки переключения темы (и декоративные элементы, обязательно скрывая их в `@media print`).

### D. Как ДОБАВИТЬ блок или страницу в Лист персонажа A4
- **Новое текстовое поле в клеточку (с сохранением и печатью):** используй `<ClassicFrameBox title="..." blockKey="уникальныйКлюч" char={char} derived={derived} ... />` из `apps/web/src/features/sheet/classic/ClassicGridBox.tsx`. Данные автоматически сохраняются в `char.lss.data.text[blockKey]` без изменения схемы БД.
- **Новые числовые/структурные поля листа:** сохраняй в `char.lss.data.<section>` через `updateChar(c => { ... })` (пример — `inventorySheet` в `ClassicInventoryPages.tsx`).
- **Новая печатная страница A4:** добавь `<section className="lss-classic-page" data-page="...">` и подключи в `ClassicSheetView.tsx` (в `PageFilter` + опциональный чекбокс печати, чтобы базовый 4-страничный PDF не ломал существующий smoke-тест).
- **КРИТИЧНО ДЛЯ ПЕЧАТИ A4:** любые мобильные медиа-запросы в CSS листа (`sheet-classic.css`, `spell-cards.css`, `lss-editor.css`, `sheet-interactive.css`) **ОБЯЗАТЕЛЬНО** писать как `@media screen and (max-width: 900px)`, иначе ширина A4 (`196 мм ≈ 741 px <= 900 px`) попадёт под мобильный брейкпоинт и сломает печать!

### E. Где править ключевые модули
- **Лор, магазины и Тариздун:**
  - Магазины (`shopItems`, `dmOnly`): `apps/web/src/features/lore/LoreHubView.tsx` + фильтрация `sanitizeMetaForPlayer()` в `apps/api/src/routes/lore.ts`.
  - Тариздун (`deity_tharizdun`): стих и серверная маскировка для игроков — `apps/api/src/routes/lore.ts` (`THARIZDUN_POEM`, `toEntryDto`), клиентский 100% глитч + эффект лагов сайта (`body.tharizdun-corrupted`) — `apps/web/src/features/lore/TharizdunGlitchCard.tsx` и `apps/web/src/styles/layout.css`.
- **Бестиарий / Заклинания / Черты:**
  - Фильтры, русские типы/размеры, `КО`: `apps/web/src/features/compendium/BestiaryView.tsx` + `MONSTER_TYPE_ALIASES` в `apps/api/src/routes/compendium.ts`.
  - Заклинания и печать карточек 63×88 мм: `SpellsGrimoireView.tsx`, `SpellModal.tsx`, `features/sheet/cards/`.
- **Карта Оэрта:**
  - Основной компонент и Leaflet-слои (`preferCanvas: true`): `apps/web/src/features/map/GreyhawkMapView.tsx`.
  - 48 векторных SVG-иконок и палитра цветов: `apps/web/src/features/map/mapIcons.ts`.
  - Калькулятор скорости, пресеты, погода, отдых/ночёвки и ETA по календарю, HTML-тултипы: `apps/web/src/features/map/mapTravelMath.ts`.

---

## 4. Железные правила и инварианты проекта

1. **Только русский интерфейс:** не выводить `nameEn`, `(isShop)`, `mapMarkerId`, `loreEntryId`, `slug`, `CR` (использовать `КО`), английские типы существ (`humanoid` → `Гуманоид`).
2. **0 Unicode-эмодзи в коде:** в `.ts/.tsx/.css/.html` использовать только иконки `lucide-react` или векторные SVG из `mapIcons.ts`.
3. **Серверная изоляция секретов:** никогда не отдавать не-Мастеру `passwordHash`, `passwordSalt`, `dmNotes`, `dm_notes_store`, `dmOnly`-товары, скрытые записи (`canViewItem`), реальное имя и стих Тариздуна.
4. **Печать A4 и мобильная вёрстка (`390×844`):**
   - Мобильные стили — строго `@media screen and (max-width: 900px)` (никогда без `screen and`!).
   - На мобильном: без scroll-trap (`overflow-y: visible`), без горизонтального скролла (`scrollWidth <= innerWidth`).
5. **Обязательная проверка после правок:**
   - `pnpm build` (или `pnpm --filter @greyhawk/web build` / `@greyhawk/api build`),
   - `pnpm test` (Vitest),
   - `pnpm exec playwright test e2e/bugfixes.spec.ts e2e/full-smoke.spec.ts` (из `apps/web`).
6. **Старый проект `../Программа для боя`:** только для чтения при необходимости; не изменять и не читать целиком тяжёлые файлы (`bestiary_data.js`, `spells_data.js`, `greyhawk_map_data.js`).
