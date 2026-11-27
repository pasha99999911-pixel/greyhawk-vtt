# Greyhawk VTT 3.0 — Проект миграции

Отдельная папка для переписывания сайта из `../Программа для боя` (Vanilla JS + Cloudflare Pages/KV) в полноценное масштабируемое веб-приложение на **TypeScript + React + Fastify + PostgreSQL + WebSockets** под собственный хостинг (VPS / Docker).

> Текущая рабочая версия на Cloudflare в папке `../Программа для боя` остаётся полностью нетронутой до полного завершения переноса и проверки всех сценариев.

---

## Зачем переезжаем (что ограничивает v2 сейчас)

1. **Тяжёлый старт на клиенте (~16+ МБ статики):** при каждом открытии браузер загружает и парсит `bestiary_data.js` (`11.9 МБ`), `spells_data.js` (`2.7 МБ`), `feats_data.js` (`373 КБ`), `greyhawk_gods_data.js` (`204 КБ`) и монолитные скрипты вроде `character_sheet.js` (`212 КБ`) и `app.js` (`196 КБ`).
2. **Ограничения Cloudflare KV + плоских JSON:** весь мир (`world_state`) хранится одним JSON-документом, нет реляционного поиска по монстрам/заклинаниям, нет реального времени через WebSockets и нельзя свободно загружать аватары, токены и новые карты.
3. **Самописный Tiptap поверх `contenteditable`:** в React подключается настоящий `@tiptap/react` с нативными кастомными нодами (ресурсы, формулы, броски кубов, задачи) без хаков сериализации HTML.

---

## Целевой стек 3.0

- **Монорепозиторий:** `pnpm workspaces` + **TypeScript 5**
- **Frontend (`apps/web`):** React 19 + Vite + TypeScript + Zustand + TanStack Query + `@tiptap/react` + `leaflet` + `lucide-react`
- **Backend (`apps/api`):** Node.js 22 + Fastify + Socket.IO (real-time) + Drizzle ORM
- **БД и файлы:** PostgreSQL 16 (таблицы справочников/прав + `JSONB` для листов LSS) + локальный Volume / S3 для портретов, токенов и `map_tiles`
- **Общее ядро (`packages/shared`):** математика LSS (`sheetEngine`), формулы/кубы, права доступа `canViewItem`, Zod-схемы и типы
- **Тесты и деплой:** Vitest + Playwright + Docker Compose + Caddy/Nginx

---

## Документация и пошаговый план перехода (`plans/`)

План составлен пошагово (без заглушек, с готовыми схемами БД, контрактами API и тестами):

1. [plans/00-architecture-and-schema.md](plans/00-architecture-and-schema.md) — архитектура монорепозитория, полная схема PostgreSQL (Drizzle ORM), WebSocket-события и модель прав доступа.
2. [plans/01-phase1-infra-db-auth-seed.md](plans/01-phase1-infra-db-auth-seed.md) — Фаза 1: каркас монорепозитория, Docker Postgres, авторизация (с бесшовной миграцией старых SHA-256 паролей из `auth_accounts`) и скрипт импорта справочников/тайлов из `../Программа для боя`.
3. [plans/02-phase2-shared-engine-and-api.md](plans/02-phase2-shared-engine-and-api.md) — Фаза 2: перенос `sheet_lss_engine` в типизированный `@greyhawk/shared` + серверные REST/WebSocket эндпоинты с фильтрацией `dmNotes` и `access`.
4. [plans/03-phase3-frontend-core-vtt-ws.md](plans/03-phase3-frontend-core-vtt-ws.md) — Фаза 3: оболочка React (темы Киберпанк / Пергамент, Android `<= 900px`), Бестиарий, Гримуар, Черты, Лор/Магазины/Тариздун, Календарь Оэрта, Карта Leaflet, Портал Партии и Live-трекер боя.
5. [plans/04-phase4-lss-sheet-tiptap-print.md](plans/04-phase4-lss-sheet-tiptap-print.md) — Фаза 4: лист персонажа LSS на `@tiptap/react`, классический 4-страничный лист A4 1-в-1 (с пропорциями v2 и печатью PDF), карточки заклинаний `63x88 мм` и панель Мастера.
6. [plans/05-phase5-migration-docker-vps-and-qa.md](plans/05-phase5-migration-docker-vps-and-qa.md) — Фаза 5: перенос живого состояния из Cloudflare KV (`world_state`, `auth_accounts`, `sheet:*`), production `Dockerfile`/`docker-compose.prod.yml`/Caddy, автобэкапы и финальный E2E-прогон перед переключением домена.
7. [plans/06-delegator-playbook.md](plans/06-delegator-playbook.md) — план экономии токенов через Delegator (`ai-delegate.cmd` / бесплатные Web-модели) и готовая инструкция запуска с шаблонами промптов.

> Перед стартом любого нового чата агент должен прочитать [AGENTS.md](AGENTS.md) и [PROGRESS.md](PROGRESS.md).
