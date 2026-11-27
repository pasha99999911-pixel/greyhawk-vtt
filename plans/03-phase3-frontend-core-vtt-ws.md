# Phase 3: Frontend Core, Themes, VTT Modules & WebSockets Implementation Plan

> **For agentic workers (новый чат):** Сначала прочитай `../AGENTS.md`, `../PROGRESS.md` и проверь `../plans/06-delegator-playbook.md` (чистые модули `formatters.ts`, `calendarMath`, `TharizdunGlitchCard` удобно генерировать через `ai-delegate.cmd`). Точные ориентиры в старом коде v2: темы `../../Программа для боя/style.css#L1-L260`, карта `map_greyhawk.js#L295-L330` (`tileSize: 512`, `map_tiles/{z}/{x}/{y}.webp`) и SVG пины `map_icons.js`. В конце обнови `PROGRESS.md`.

**Goal:** Построить клиентское React + Vite + TS приложение в `apps/web` со всеми VTT-модулями (Хаб, Авторизация/Аккаунты, Бестиарий, Гримуар, Черты, Лор/Магазины/Тариздун, Карта Оэрта, Календарь, Портал Партии и Live-трекер боя) с сохранением обеих тем и мобильной вёрстки под Android (`390x844`).

**Architecture:** Состояние сервера и кэш справочников ведёт TanStack Query; UI-состояние (активная вкладка, тема `cyberpunk` / `parchment`, предпросмотр Мастера `impersonateAccountId`, открытые модалки) — Zustand. Socket.IO-клиент подписывается на события `world:updated`, `map:updated`, `combat:updated`, `dice:rolled`, `sheet:updated` и инвалидирует соответствующие query-ключи.

**Tech Stack:** React 19, Vite 6, TypeScript 5, Zustand 5, `@tanstack/react-query`, `socket.io-client`, `lucide-react`, `leaflet`, Playwright.

---

### Task 1: Оболочка React, темы, иконки и адаптация Android (`<= 900px`)

**Files:**
- Create: `Greyhawk_VTT_3.0/apps/web/package.json`
- Create: `Greyhawk_VTT_3.0/apps/web/vite.config.ts`
- Create: `Greyhawk_VTT_3.0/apps/web/src/styles/tokens.css`
- Create: `Greyhawk_VTT_3.0/apps/web/src/styles/layout.css`
- Create: `Greyhawk_VTT_3.0/apps/web/src/stores/uiStore.ts`
- Create: `Greyhawk_VTT_3.0/apps/web/src/lib/socket.ts`
- Create: `Greyhawk_VTT_3.0/apps/web/src/components/NavigationShell.tsx`

- [ ] **Step 1: Настроить `vite.config.ts` с прокси на Fastify API и Socket.IO**

```typescript
// apps/web/vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3001',
      '/uploads': 'http://localhost:3001',
      '/socket.io': { target: 'http://localhost:3001', ws: true }
    }
  }
});
```

- [ ] **Step 2: Перенести CSS-токены обеих тем и мобильные правила Android из v2**
  - Перенести `:root[data-theme="cyberpunk"]` и `:root[data-theme="parchment"]` (включая фон `textures/` и матричный `BlackwallCanvas.tsx` с `custom_phrases`).
  - Жесткое правило мобильной вёрстки (`@media screen and (max-width: 900px)`):
    - Списки и детали имеют `overflow-y: visible; overscroll-behavior-y: auto` (единый скролл страницы без scroll-trap);
    - Все гриды с `minmax(0, 1fr)`, проверка `scrollWidth <= innerWidth`;
    - Атрибут `data-mobile-view="list" | "detail"` для двухоконных разделов (Бестиарий, Гримуар, Черты, Лор, Аккаунты).
  - Запрет Unicode-эмодзи в компонентах: использовать исключительно `<Icon />` поверх `lucide-react` + скрипт статической проверки (аналог проверки из `dev_check_and_sync.py`).

- [ ] **Step 3: Поднять Vite + API и проверить переключение тем и Хаб**

Run: `pnpm --filter @greyhawk/web build`
Expected: сборка Vite проходит без TS/CSS ошибок, стартовый JS-бандл `< 500 КБ` gzip (вместо ~16 МБ в v2).

---

### Task 2: Авторизация, Панель аккаунтов и Режим предпросмотра Мастера

**Files:**
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/auth/RoleLoginModal.tsx`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/auth/AccountsAdminPanel.tsx`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/auth/AccessPicker.tsx`
- Test: `Greyhawk_VTT_3.0/apps/web/e2e/auth-access.spec.ts`

- [ ] **Step 1: Реализовать `RoleLoginModal.tsx`**
  - Три сценария входа: «Войти как Мастер» (пароль -> `/api/auth/dm-login`), «Вход / Регистрация игрока» (`/api/auth/login` / `/api/auth/register` / смена пароля), «Войти как Гость» (очистка сессии).
- [ ] **Step 2: Реализовать `AccountsAdminPanel.tsx` + баннер имперсонации**
  - Для Мастера: список аккаунтов, чекбоксы прав на вкладки (`map`, `lore`, `mechanics`, `party`, `calendar`, `dice`, `sheet`), права `editOwnSheet`, `viewOtherSheets` (`none|summary|full`), `editPartyInventory`, кнопка «Смотреть глазами игрока» (сохраняет `impersonateAccountId` в `uiStore`, перерисовывает UI и ограничивает видимость через `canAccessTab`/`canViewItem` как у выбранного игрока) и кнопка «Вернуться в режим Мастера».
- [ ] **Step 3: Реализовать переиспользуемый `AccessPicker.tsx`**
  - Компонент для встраивания в редакторы Лора, Папок, Меток/Регионов карты, Заклинаний, Черт и Хроники (`all` / `hidden` / `selected` с мультивыбором аккаунтов).

---

### Task 3: Бестиарий, Механики (Заклинания / Черты) и Модалки взаимопереходов

**Files:**
- Create: `Greyhawk_VTT_3.0/apps/web/src/lib/formatters.ts`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/compendium/BestiaryView.tsx`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/compendium/SpellsGrimoireView.tsx`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/compendium/FeatsView.tsx`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/compendium/SpellModal.tsx`

- [ ] **Step 1: Реализовать `formatters.ts` (безопасный React-рендер бросков кубов и ссылок на заклинания)**
  - Заменить HTML-строки `window.dndApp.formatTextWithRolls` на чистые React-токены: парсит `+X к попаданию`, `N (XdY + Z)`, `XdY`/`XкY` (кликабельный бросок в сокет `dice:roll`) и точные названия заклинаний из индекса словаря (открывает `SpellModal` с кнопкой возврата/перехода в Гримуар).
- [ ] **Step 2: Перенести Бестиарий (`BestiaryView.tsx`)**
  - Серверный поиск/фильтр через `useInfiniteQuery` / пагинацию (60 карточек на страницу), сохранение папок CR и Легендарных, поддержка орд (`isHorde`), кнопка «В бой» (добавляет в `combat_encounters`), модалка создания/импорта монстра от ИИ.
- [ ] **Step 3: Перенести Гримуар (1275+ спеллов) и Черты (233+)**
  - Фильтры по источнику (`PHB`/`MHH`/`Telegram` Хомбрю), кругу, школе, фильтру «Из бестиария» + чипы «Кто владеет» (`monsterChips` с переходом в Бестиарий).
  - Чекбоксы выбора заклинаний для мгновенной печати карточек (`63x88мм`) + CRUD-редактор Мастера.

---

### Task 4: Лор, Тариздун, Карта Leaflet, Календарь, Партия и Live Боевой Трекер

**Files:**
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/lore/LoreHubView.tsx`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/lore/TharizdunGlitchCard.tsx`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/map/GreyhawkMapView.tsx`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/calendar/CalendarWeatherView.tsx`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/party/PartyPortalView.tsx`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/combat/CombatTrackerView.tsx`

- [ ] **Step 1: Лор + Магазины + Тариздун (`LoreHubView.tsx`, `TharizdunGlitchCard.tsx`)**
  - Вложенные папки, 24 бога Оэрта, живая аномалия `TharizdunGlitchCard` (периодическое искажение текста при инвариантной цифре `3`), вики-ссылки `[[Имя]]` + бэклинки, магазины в локациях (`isShop`, фильтрация `dmOnly` позиций), двусторонние ссылки Карта <-> Локация Лора.
- [ ] **Step 2: Карта Leaflet (`GreyhawkMapView.tsx`)**
  - Тот же конфиг тайлов `L.tileLayer('/map_tiles/{z}/{x}/{y}.webp', { minZoom: 0, maxZoom: 6, maxNativeZoom: 5, tileSize: 512 })`, 344 тайла из `public/map_tiles/`.
  - Кастомные SVG-маркеры (вкл. природу: `swamp`, `lake`, `river`, `waterfall`), масштабирование пинов от зума, калькулятор маршрута (мили/гексы/дни с учетом погоды и местности), скрываемые по умолчанию полигоны регионов (отдельный тумблер).
- [ ] **Step 3: Календарь/Погода, Портал Партии и Live-трекер боя**
  - Календарь 591 ОЛ + Луна/Селена + синхронизация раунда боя со временем суток.
  - Портал партии: монеты (`pp`, `gp`, `ep`, `sp`, `cp`), рюкзак, хроника. Заметки Мастера (`#panel-dm-notes` — строго `.dm-only-ui` и отдельный роут `/api/dm-notes`).
  - Live-трекер боя (`CombatTrackerView.tsx`): инициатива, ХП/временные ХП, состояния, орды, мгновенное добавление игроков из листов персонажей, общий live-лог бросков по Socket.IO.

- [ ] **Step 4: Сборка и проверка Web**

Run: `pnpm --filter @greyhawk/web build`
Expected: PASS без TS ошибок.
