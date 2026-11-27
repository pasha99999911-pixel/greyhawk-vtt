# PROGRESS.md — Трекер состояния между чатами

> Каждый новый чат начинает с чтения этого файла, а завершается обновлением статусов `[x]` и кратким комментарием «Что дальше».

## Статус фаз

- [x] **Phase 1:** Infrastructure, Postgres, Shared Access, Auth & Seed Import (`plans/01-phase1-infra-db-auth-seed.md`)
  - [x] Task 1: Монорепозиторий (`pnpm`, `docker-compose.dev.yml`, `.env`)
  - [x] Task 2: `@greyhawk/shared` типы `auth` и правила `access` + Vitest
  - [x] Task 3: `apps/api` Drizzle `schema.ts`, `passwords.ts` (`scrypt` + `legacy-sha256`), `/api/auth`, `/api/accounts`
  - [x] Task 4: `seed-from-v2.ts` (БД справочники + копирование `map_tiles` и `textures`)
- [x] **Phase 2:** Shared Engine, REST API & Realtime WebSockets (`plans/02-phase2-shared-engine-and-api.md`)
  - [x] Task 1: Порт `sheet_lss_engine` и `lss_spell_slugs` в `@greyhawk/shared` + Vitest
  - [x] Task 2: `/api/compendium/*` (пагинированный поиск + CRUD Мастера)
  - [x] Task 3: `/api/world`, `/api/map`, `/api/lore`, `/api/party`, `/api/dm-notes`, `/api/uploads` + тест изоляции
  - [x] Task 4: `/api/sheets`, `/api/combat` + Socket.IO `campaign:public` / `campaign:dm`
- [x] **Phase 3:** Frontend Core, Themes, VTT Modules & WS (`plans/03-phase3-frontend-core-vtt-ws.md`)
  - [x] Task 1: React + Vite оболочка, темы Cyberpunk/Parchment, Android `<= 900px`
  - [x] Task 2: Авторизация, Панель аккаунтов `#accounts`, Имперсонация, `AccessPicker`
  - [x] Task 3: Бестиарий, Гримуар (1275+ с чекбоксами), Черты (233+), `formatters.ts`
  - [x] Task 4: Лор + Тариздун + Магазины, Карта Leaflet, Календарь Оэрта, Партия, Live Бой
- [x] **Phase 4:** LSS Sheet, TipTap Editor, Classic A4 Print & Spell Cards (`plans/04-phase4-lss-sheet-tiptap-print.md`)
  - [x] Task 1: Кастомные TipTap NodeViews (`resource`, `formula`, `roller`, `spoiler`, `taskList`)
  - [x] Task 2: Интерактивный + Классический 4-стр. лист A4 (`2014/2024`, `is-auto-cols`, `@media print` 1:1)
  - [x] Task 3: Карточки заклинаний `63×88 мм` (3×3), DM Party Sheets и Playwright PDF тесты
- [x] **Phase 5:** Live KV Migration, Docker/VPS & QA (`plans/05-phase5-migration-docker-vps-and-qa.md`)
  - [x] Task 1: `migrate-kv-dump.ts` (перенос `world_state`, `auth_accounts`, `sheet:*`)
  - [x] Task 2: Production Dockerfiles + `Caddyfile` + `docker-compose.prod.yml` + `backup-pg.sh`
  - [x] Task 3: Финальный E2E прогон и переключение домена

---

## Журнал переходов между чатами (последняя сессия)

- **Текущая точка:** **Фаза 5 и весь проект Greyhawk VTT 3.0 полностью завершены (`[x]`)** и готовы к деплою на Linux VPS. В Task 1 реализован идемпотентный мигратор `apps/api/src/scripts/migrate-kv-dump.ts` (`auth_accounts` -> `legacy-sha256` без отката уже обновлённых `scrypt`, `sheet:*` через `wrapSingleLssDoc` с сохранением `dmNotes`, `world_state` в `world_settings`/`map_state_store`/`party_store`/`dm_notes_store`/`lore_*`/`compendium_*`) и Vitest-тест `apps/api/src/__tests__/kv-migration.test.ts` (включая вход и авто-апгрейд SHA-256 -> `scrypt`). В Task 2 подготовлены production-конфиги: `apps/api/Dockerfile` (Node 22 alpine + `drizzle-kit migrate`), сгенерирована первичная SQL-миграция `apps/api/src/db/migrations/0000_cheerful_mister_fear.sql`, `apps/web/Dockerfile` (`vite build` + `caddy:2-alpine`), `Caddyfile`, `docker-compose.prod.yml`, `.dockerignore`, `.env.prod.example`, `infra/backup-pg.sh` (LF, ротация 14 копий) и памятка `DEPLOY_VPS.md` (с экспортом Cloudflare KV через `wrangler`). В Task 3 написан сквозной Playwright E2E `apps/web/e2e/full-smoke.spec.ts` и попутно исправлены: `packages/shared` `exports` -> `./dist/index.js` для нативного запуска `node dist/server.js`, `hashchange`-навигация в `uiStore.ts`, переход с метки карты сразу в нужную секцию Лора в `LoreHubView.tsx` и последовательный прогон API-тестов (`apps/api/vitest.config.ts`). Проверены локально против PostgreSQL 16 + собранного API + preview/dist Web: `pnpm build` (3/3 PASS), `pnpm test` (`@greyhawk/shared` 15/15, `@greyhawk/web` 10/10, `@greyhawk/api` 14/14 — всего 39/39 PASS) и Playwright E2E (`full-smoke.spec.ts` + `sheet-classic-a4.spec.ts`, 2/2 PASS).
- **Следующий шаг для нового чата:** Выгрузить live-ключи из Cloudflare KV по инструкции в `DEPLOY_VPS.md`, развернуть стек на Linux VPS (`docker compose -f docker-compose.prod.yml up -d --build`), прогнать `migrate-kv-dump` и переключить DNS-запись домена.
