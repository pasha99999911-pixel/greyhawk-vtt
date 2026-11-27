# Деплой Greyhawk VTT 3.0 на Linux VPS и перенос данных из Cloudflare KV

Краткая инструкция по развёртыванию production-стека (`Caddy 2` + `Fastify/Socket.IO API` + `PostgreSQL 16`) на Linux VPS и бесшовной миграции живых данных с v2 (`Cloudflare Pages + KV`).

---

## 1. Выгрузка живых данных из Cloudflare KV (со старого проекта v2)

Выполните на машине с установленным `wrangler` (авторизованной через `wrangler login`).
Подставьте реальный `NAMESPACE_ID` вашего KV `GREYHAWK_KV` (можно посмотреть в Cloudflare Dashboard -> Workers & Pages -> KV):

```bash
export KV_NS_ID="<ВАШ_NAMESPACE_ID>"
mkdir -p kv-dump/sheets

# 1) Выгрузить аккаунты игроков и живое состояние мира
npx wrangler kv key get --namespace-id="$KV_NS_ID" "auth_accounts" --remote > kv-dump/auth_accounts.json
npx wrangler kv key get --namespace-id="$KV_NS_ID" "world_state" --remote > kv-dump/world_state.json

# 2) Выгрузить все персональные листы sheet:<accountId>
npx wrangler kv key list --namespace-id="$KV_NS_ID" --prefix="sheet:" --remote \
  | node -e "const keys = JSON.parse(require('fs').readFileSync(0,'utf8')); for (const k of keys) console.log(k.name);" \
  | while read -r KEY; do
      ACC_ID="${KEY#sheet:}"
      npx wrangler kv key get --namespace-id="$KV_NS_ID" "$KEY" --remote > "kv-dump/sheets/${ACC_ID}.json"
    done
```

> В PowerShell вместо `while read` используйте `ConvertFrom-Json` и цикл `foreach ($k in $keys)` с теми же командами `npx wrangler kv key get`.

---

## 2. Подготовка Linux VPS (Ubuntu / Debian)

1. Установите Docker Engine и плагин `docker compose`:
   ```bash
   curl -fsSL https://get.docker.com | sh
   sudo usermod -aG docker "$USER"
   ```
2. Откройте порты `80/tcp` и `443/tcp` в фаерволе (`ufw allow 80/tcp && ufw allow 443/tcp`).
3. Направьте DNS `A`-запись вашего домена (`SITE_DOMAIN`) на IP-адрес VPS (Caddy автоматически выпустит и продлит Let's Encrypt TLS-сертификат).
4. Скопируйте репозиторий `Greyhawk_VTT_3.0` на сервер (вместе с `apps/web/public/map_tiles` и `apps/web/public/textures`) и создайте `.env`:
   ```bash
   cp .env.prod.example .env
   nano .env
   ```
   Задайте сильные пароли для `POSTGRES_PASSWORD`, `COOKIE_SECRET` (минимум 32 символа), `DM_PASSWORD` и ваш домен `SITE_DOMAIN` / `CLIENT_ORIGIN`.

---

## 3. Сборка и запуск стека

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

Контейнер `api` при старте автоматически прогоняет `drizzle-kit migrate` и запускает `node dist/server.js`.
Проверить здоровье:
```bash
docker compose -f docker-compose.prod.yml ps
curl -fsS "https://${SITE_DOMAIN}/api/health"
```

---

## 4. Первичное наполнение справочников (Seed) и перенос KV-дампа

### Вариант A: Залить локальный дамп уже просидированной БД (быстрее, без копирования v2 на сервер)
На локальной машине (где уже выполнены `seed` и `migrate:kv`):
```powershell
& "C:\PostgreSQL\16\bin\pg_dump.exe" -h 127.0.0.1 -U greyhawk -d greyhawk_vtt -Fc -f greyhawk_ready.dump
scp greyhawk_ready.dump user@vps:/srv/greyhawk/
```
На VPS:
```bash
PG_CID=$(docker compose -f docker-compose.prod.yml ps -q postgres)
docker exec -i "$PG_CID" pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists < greyhawk_ready.dump
```

### Вариант B: Запустить `migrate-kv-dump.ts` напрямую на VPS
Скопируйте папку `kv-dump/` на VPS и прогоните идемпотентный скрипт миграции поверх уже просидированной базы (можно запускать повторно — пароли, уже обновившиеся до `scrypt`, не сбрасываются):
```bash
docker compose -f docker-compose.prod.yml run --rm \
  -v "$(pwd)/kv-dump:/tmp/kv-dump:ro" \
  api node dist/scripts/migrate-kv-dump.js --dir /tmp/kv-dump
```

---

## 5. Ежедневные бэкапы PostgreSQL (Cron)

Сделайте скрипт исполняемым и проверьте ручной запуск:
```bash
chmod +x infra/backup-pg.sh
./infra/backup-pg.sh
ls -lh backups/
```

Добавьте в `crontab -e` ежедневный запуск в 04:00 (хранит последние 14 копий в `./backups/`):
```cron
0 4 * * * cd /srv/greyhawk/Greyhawk_VTT_3.0 && ./infra/backup-pg.sh >> /var/log/greyhawk-backup.log 2>&1
```

Восстановление из бэкапа при необходимости:
```bash
PG_CID=$(docker compose -f docker-compose.prod.yml ps -q postgres)
docker exec -i "$PG_CID" pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists < backups/greyhawk_YYYYMMDDTHHMMSSZ.dump
```
