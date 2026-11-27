# Phase 5: Live KV Migration, Docker/VPS Production Deploy & Full QA Implementation Plan

> **For agentic workers (новый чат):** Сначала прочитай `../AGENTS.md` и `../PROGRESS.md`. Логику маппинга `migrate-kv-dump.ts` можно проревьюить через `../plans/06-delegator-playbook.md`. В конце отметь завершение проекта в `PROGRESS.md`.

**Goal:** Перенести живое состояние кампании (мир, аккаунты игроков и все персональные листы LSS) из Cloudflare KV в PostgreSQL без потери данных и паролей, упаковать проект в Docker Compose с Caddy (HTTPS + статика + WebSockets + регулярные бэкапы) и выполнить финальную сквозную проверку всех модулей на новом сервере.

**Architecture:** Production-стек состоит из трёх контейнеров: `caddy` (терминация TLS, раздача собранной статики React + `map_tiles` + кэширование `/uploads`, проксирование `/api` и `/socket.io`), `api` (Node.js Fastify + Socket.IO + Drizzle) и `postgres` (PostgreSQL 16 + cron бэкап `pg_dump`). Миграция живых данных делается одноразовым идемпотентным CLI-скриптом из дампа Cloudflare KV.

**Tech Stack:** Docker, Docker Compose, Caddy 2, PostgreSQL 16, Playwright, Node.js 22.

---

### Task 1: Скрипт переноса живых данных из Cloudflare KV (`migrate-kv-dump.ts`)

**Files:**
- Create: `Greyhawk_VTT_3.0/apps/api/src/scripts/migrate-kv-dump.ts`
- Test: `Greyhawk_VTT_3.0/apps/api/src/__tests__/kv-migration.test.ts`

- [ ] **Step 1: Написать идемпотентный импортер JSON-дампа KV (`world_state`, `auth_accounts`, `sheet:<accountId>`)**
  - Принимает путь к папке с выгруженными ключами KV (`world_state.json`, `auth_accounts.json`, `sheets/*.json` — экспортируются через `wrangler kv key get` со старого проекта или из скачанного экспорта Мастера).
  - Переносит:
    1. `auth_accounts`: в таблицу `accounts` с `passwordAlgo = 'legacy-sha256'` (игроки продолжают заходить под старыми паролями без сброса, при первом входе пароль бесшовно перехэшируется в `scrypt`).
    2. `sheet:<accountId>`: нормализует через `@greyhawk/shared` `wrapSingleLssDoc`, записывает в `character_sheets` с сохранением `dmNotes` и `activeCharacterId`.
    3. `world_state`: переносит время/погоду/фразы в `world_settings`, маркеры/регионы/маршруты/позицию отряда в `map_state_store`, казну/рюкзак/хронику в `party_store`, заметки Мастера в `dm_notes_store`, папки/локации/персонажи/статьи лора в `lore_folders` и `lore_entries`, а также `spellOverrides`/`deletedSpells`/`featOverrides`/`deletedFeats` поверх seed-базы в `compendium_spells` и `compendium_feats`.
- [ ] **Step 2: Прогнать unit-тест миграции `kv-migration.test.ts` на реальных фикстурах v2**

Run: `pnpm --filter @greyhawk/api test kv-migration`
Expected: PASS (все сущности перенесены в БД, старые пароли проходят логин и апгрейдятся до `scrypt`).

---

### Task 2: Production Docker-сборка, Caddyfile и бэкапы PostgreSQL

**Files:**
- Create: `Greyhawk_VTT_3.0/apps/api/Dockerfile`
- Create: `Greyhawk_VTT_3.0/apps/web/Dockerfile`
- Create: `Greyhawk_VTT_3.0/Caddyfile`
- Create: `Greyhawk_VTT_3.0/docker-compose.prod.yml`
- Create: `Greyhawk_VTT_3.0/infra/backup-pg.sh`

- [ ] **Step 1: Создать multi-stage Dockerfile для API и единого Web+Caddy контейнера**
  - `apps/api/Dockerfile`: собирает `@greyhawk/shared` и `@greyhawk/api`, запускает `drizzle-kit migrate && node dist/server.js` в Node 22 alpine.
  - `apps/web/Dockerfile`: на первом этапе `vite build` собирает React-приложение (автоматически включает `public/map_tiles` и `public/textures` в `dist/`), а финальный слой `FROM caddy:2-alpine` копирует `dist/` прямо в `/srv/web` и `Caddyfile` в `/etc/caddy/Caddyfile`.
- [ ] **Step 2: Настроить `Caddyfile` и `docker-compose.prod.yml`**

```caddyfile
# Greyhawk_VTT_3.0/Caddyfile
{$SITE_DOMAIN:localhost} {
    encode zstd gzip

    @realtime {
        path /api/* /socket.io/* /uploads/*
    }
    handle @realtime {
        reverse_proxy api:3001
    }

    handle /map_tiles/* {
        root * /srv/web
        header Cache-Control "public, max-age=2592000, immutable"
        file_server
    }

    handle {
        root * /srv/web
        try_files {path} /index.html
        file_server
    }
}
```

```yaml
# Greyhawk_VTT_3.0/docker-compose.prod.yml
services:
  postgres:
    image: postgres:16-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: ${POSTGRES_DB}
    volumes:
      - pg_prod_data:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U ${POSTGRES_USER} -d ${POSTGRES_DB}']
      interval: 10s
      retries: 5

  api:
    build:
      context: .
      dockerfile: apps/api/Dockerfile
    restart: unless-stopped
    depends_on:
      postgres:
        condition: service_healthy
    environment:
      NODE_ENV: production
      DATABASE_URL: postgres://${POSTGRES_USER}:${POSTGRES_PASSWORD}@postgres:5432/${POSTGRES_DB}
      COOKIE_SECRET: ${COOKIE_SECRET}
      DM_PASSWORD: ${DM_PASSWORD}
      UPLOAD_DIR: /data/uploads
    volumes:
      - uploads_data:/data/uploads

  caddy:
    build:
      context: .
      dockerfile: apps/web/Dockerfile
    restart: unless-stopped
    depends_on:
      - api
    ports:
      - '80:80'
      - '443:443'
    environment:
      SITE_DOMAIN: ${SITE_DOMAIN}
    volumes:
      - caddy_data:/data
      - caddy_config:/config

volumes:
  pg_prod_data:
  uploads_data:
  caddy_data:
  caddy_config:
```

- [ ] **Step 3: Добавить ежедневный бэкап БД `infra/backup-pg.sh`**
  - Делает `docker exec ... pg_dump -Fc` с ротацией последних 14 копий в `./backups/`.

---

### Task 3: Финальная E2E-приёмка перед переключением хостинга

**Files:**
- Create: `Greyhawk_VTT_3.0/apps/web/e2e/full-smoke.spec.ts`

- [ ] **Step 1: Проверить все критические сценарии на поднятом Docker-стенде**
  1. Гость, Саморегистрация игрока, Логин старого игрока (апгрейд SHA-256 -> `scrypt`), Логин Мастера и предпросмотр глазами игрока;
  2. Изоляция секретов (игрок не видит `dmNotes`, скрытых маркеров/регионов карты, скрытых локаций Лора/магазинов, скрытых заклинаний/черт);
  3. Live-синхронизация через WebSocket: игрок кидает куб и меняет ХП → у Мастера в браузере обновляется боевой трекер без перезагрузки;
  4. Карта Leaflet (загрузка тайлов `map_tiles/`, маркеры, полигоны регионов, клик в лор);
  5. Лист персонажа LSS (импорт `.json` с v2 / LSS, классический A4 4-стр. вид + `@media print` 1:1, карточки заклинаний `63×88мм` на стр. 5 и из Гримуара);
  6. Мобильный вьюпорт Android (`390×844`): отсутствие горизонтального скролла (`scrollWidth <= 390`), отсутствие scroll-trap во всех списках и в листе.

- [ ] **Step 2: Прогнать полный build + unit + E2E suite и убедиться, что все тесты зелёные**

Run:
```powershell
pnpm build
pnpm test
pnpm --filter @greyhawk/web exec playwright test
```
Expected: ALL GREEN (`exit code 0`), готовность к переключению DNS на VPS.
