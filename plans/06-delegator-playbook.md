# План и инструкция по использованию Delegator для сокращения расхода токенов

> **Зачем это нужно:** Delegator (`C:\Users\Павел\AppData\Local\Programs\Delegator\runtime\ai-delegate.cmd`) бесплатно маршрутизирует тяжёлые задачи на сильные Web-модели (`Gemini Web`, `Z.ai GLM-5.3`, `DeepSeek-V3/R1`), пока в самой IDE работает дешёвая/быстрая модель (`Flash` / `Haiku`), которая только собирает контекст, сохраняет файлы на диск и запускает тесты.

---

## 1. Главная особенность Web-модели в Delegator (и как не прогореть)

Web-модель **НЕ видит ваш диск, структуру папок и соседние файлы**. Она видит ТОЛЬКО то, что передано в одном вызове:
- текст внутри `-PromptFile`
- опционально черновик `-DraftFile`
- опционально явно приложенные файлы в `-ContextFile "путь1;путь2"`

**Если забыть это правило**, Web-модель начнёт выдумывать несуществующие пути импорта, старые названия таблиц или ломать типы.

### 4 золотых правила промптов для Delegator

1. **Правило «Всё в коробке»:** передавай через `-ContextFile` точные контракты (например, `packages/shared/src/types/sheet.ts;apps/api/src/db/schema.ts`), а в самом `-PromptFile` перечисляй точные имена экспортируемых функций и путь сохранения файла.
2. **Ограничивай размер контекста (до ~20–40 КБ на 1 вызов):** НЕ передавай в `-ContextFile` весь `../Программа для боя/character_sheet.js` (`212 КБ`) — Web-мост может отвалиться по таймауту. Для портирования вырезай только нужный кусок (`L1-995` из `sheet_lss_engine.js`) в временный файл в `%TEMP%` и передавай его!
3. **Изолированные чистые модули и тесты = лучший ROI:** Web-модель идеальна для чистых функций (математика D&D, парсеры, Drizzle-запросы, React NodeView-компоненты, CSS A4, Vitest-тесты и код-ревью). Запись файлов на диск и починку мелких ошибок `tsc` делает локальный агент в IDE.
4. **Проверка ответа без слёпой вставки:** после получения результата от `ai-delegate.cmd` локальный агент в IDE сохраняет код и ОБЯЗАТЕЛЬНО гонит `pnpm ... test` или `tsc --noEmit`. Если Delegator выдал ненулевой exit-code (квота/таймаут двери Web), агент не застревает и продолжает задачу сам.

---

## 2. Как запускать работу через Delegator (пошагово для пользователя)

### Вариант А — Через агента в этом IDE (основной и самый удобный)
В этом IDE уже подключён скилл `delegator` (он знает пути к `ai-delegate.cmd`, Web-дверям и формату `-PromptFile`/`-ContextFile`).

1. Ставь в IDE **быструю/дешёвую модель** (например, Gemini Flash), открывай **новый чат** в папке `Greyhawk_VTT_3.0`.
2. Пиши короткую команду вроде:
   > «Прочитай `AGENTS.md`, `PROGRESS.md` и `plans/06-delegator-playbook.md`. Сделай Task X из Фазы Y, но генерацию логики/кода/тестов делегируй через `ai-delegate.cmd` по инструкции из `06-delegator-playbook.md`, затем сохрани файлы у нас и прогони `pnpm test`.»
3. Быстрый агент сам:
   - соберёт минимальный `-ContextFile` (только нужные интерфейсы/типы + кусок v2 при необходимости),
   - вызовет `ai-delegate.cmd assist -PromptFile ... -CallerModel ... -ContextFile ...` с `WaitMsBeforeAsync: 10000`,
   - подождёт 30–90 сек ответа от сильной Web-модели,
   - запишет готовый TypeScript/React код и проверит его локально тестами!

### Вариант Б — Быстрая диагностика Delegator (если кажется, что Web-модель не отвечает)
Выполнить в PowerShell:
```powershell
& "C:\Users\Павел\AppData\Local\Programs\Delegator\runtime\ai-delegate.cmd" ping
Invoke-RestMethod -Uri "http://127.0.0.1:1380/api/web/doors" | Select-Object -ExpandProperty doors | Select-Object id, enabled, resting_sec, last_error
```
- Если у нужной двери `resting_sec > 0` — дверь временно отдыхает после лимита (обычно 5–10 минут).
- Убедись, что в браузере/расширении `gemini-web-bridge` выполнена авторизация на `gemini.google.com/app`, `chat.z.ai` или `chat.deepseek.com`.

### Вариант В — Прямой ручной вызов PowerShell (если хочешь сам прогнать промпт)
```powershell
$taskPath = Join-Path $env:TEMP "dg-task.txt"
$prompt = @"
Перепиши переданный JS-код расчётов LSS на строгий TypeScript с использованием типов из ContextFile...
"@
[System.IO.File]::WriteAllText($taskPath, $prompt, [System.Text.UTF8Encoding]::new($false))

& "C:\Users\Павел\AppData\Local\Programs\Delegator\runtime\ai-delegate.cmd" assist `
  -PromptFile $taskPath `
  -CallerModel "gemini-flash" `
  -ContextFile "C:\Users\Павел\Desktop\Днд грейхок 2.0\Greyhawk_VTT_3.0\packages\shared\src\types\sheet.ts"
```

---

## 3. Карта задач: что отдавать Delegator, а что оставлять IDE-агенту

| Фаза / Задача | Делегировать в Delegator? | Что передать в `-ContextFile` | Что делает локальный агент в IDE |
|---|---|---|---|
| **Фаза 1: Task 1–2** (`pnpm`, Docker, `auth.ts`/`access.ts`) | Нет (уже написано в плане `01`) | — | Создаёт файлы из `plans/01`, поднимает Docker Postgres, прогоняет `vitest` |
| **Фаза 1: Task 3–4** (`/api/auth`, `/api/accounts`, `seed-from-v2.ts`) | Опционально (генерация `accounts.ts` / ревью безопасности) | `apps/api/src/db/schema.ts;packages/shared/src/types/auth.ts;apps/api/src/lib/passwords.ts` | Подключает роуты в `server.ts`, запускает `pnpm seed` на реальной папке v2 |
| **Фаза 2: Task 1** (порт `sheet_lss_engine.js` -> `lss-engine.ts` + Vitest) | **ДА! Главная экономия №1** | Вырезка `L1-1000` + `L1400-1980` `sheet_lss_engine.js` во временный файл `%TEMP%\lss_src.js` + `packages/shared/src/types/sheet.ts` | Разбивает ответ на `lss-engine.ts` и `lss-engine.test.ts`, гоняет `pnpm --filter @greyhawk/shared test` |
| **Фаза 2: Task 2–4** (API-роуты + тесты изоляции `dmNotes`) | **ДА (частично)** — генерация `isolation.test.ts`, `sheets.ts`, `combat.ts` + security-ревью | `apps/api/src/db/schema.ts;packages/shared/src/rules/access.ts` | Встраивает в Fastify, запускает Vitest по БД |
| **Фаза 3: Task 1** (оболочка Vite, CSS тем, Android `<= 900px`) | **ДА (ревью CSS)** | `apps/web/src/styles/layout.css` | Делает сборку и проверяет `scrollWidth <= 390` |
| **Фаза 3: Task 3** (`formatters.ts` — безопасный React-парсер бросков и заклинаний) | **ДА!** | Контракт пропсов + 40 строк примеров текста бестиария/заклинаний | Подключает компонент в карточки монстров/заклинаний |
| **Фаза 3: Task 4** (`calendarMath.ts` 591 ОЛ, `TharizdunGlitchCard.tsx`, калькулятор миль карты) | **ДА!** | Вырезка формул календаря/лун из `../Программа для боя/calendar_weather.js` | Подключает к React-компонентам и Leaflet |
| **Фаза 4: Task 1** (кастомные TipTap-ноды `ResourceNode`, `FormulaNode`, `SpoilerNode`, `Roller`) | **ДА! Главная экономия №2** | `packages/shared/src/types/sheet.ts` + `packages/shared/src/rules/lss-engine.ts` | Ставит npm-пакеты `@tiptap/react`, встраивает ноды, гоняет тест LSS JSON v2 |
| **Фаза 4: Task 2–3** (`ClassicSheet` CSS A4 + `SpellCardsPrintPages.tsx` 63×88мм перенос строк) | **ДА (алгоритм нарезки 63×88мм и CSS-ревью)** | Вырезка CSS `style.css#L9270-10460` во временный `%TEMP%` + `../Программа для боя/spell_cards.js` | Правит JSX, прогоняет Playwright `page.pdf()` и проверяет 4 / 5+ страниц |
| **Фаза 5: Task 1** (`migrate-kv-dump.ts`) | **ДА (ревью маппинга полей)** | `apps/api/src/db/schema.ts;packages/shared/src/rules/lss-engine.ts` + 1 пример JSON `world_state` | Прогоняет скрипт миграции на реальном дампе KV в Docker Postgres |

---

## 4. Готовые шаблоны промптов для Delegator (копируй/адаптируй)

### Шаблон 1 — Портирование `lss-engine.ts` (Фаза 2, Task 1)
> *Контекст в `-ContextFile`: `%TEMP%\lss_pure.js` (чистые функции из `sheet_lss_engine.js`) и `packages/shared/src/types/sheet.ts`.*
```text
Перед тобой чистые функции расчёта листа D&D 5e LSS (в ContextFile) и целевые интерфейсы TypeScript.
Задача: перепиши логику на строгий TypeScript (без зависимостей от `window` и DOM) в два блока кода:
1) `packages/shared/src/rules/lss-engine.ts`: функции `computeDerived`, `evalFormula`, `wrapSingleLssDoc`, `exportLssV2Json`, `buildSummarySnapshot`, `toggleTaskItemAt`.
2) `packages/shared/src/__tests__/lss-engine.test.ts`: минимум 8 Vitest-тестов (слои КЗ с щитом/без, бонус мастерства, 2024 истощение `-2 * lvl` к d20 и СЛ спеллов, ресурсы, импорт/экспорт LSS v2 со stringified `data`).
Не используй `any`, `TODO` и внешние библиотеки кроме `vitest` в тесте.
```

### Шаблон 2 — Безопасный ревьюер API на утечки `dmNotes` (Фаза 2, Task 3–4)
> *Использовать через `-DraftFile apps/api/src/routes/sheets.ts` и `-ContextFile apps/api/src/db/schema.ts;packages/shared/src/rules/access.ts`.*
```text
Проведи жёсткий аудит безопасности этого роута Fastify для D&D VTT:
1) Может ли игрок (`role === 'player'`) или гость прочитать поле `dmNotes` или скрытые по `access` элементы?
2) Может ли игрок при POST-запросе перезаписать/удалить `dmNotes` Мастера в БД?
3) Может ли игрок обновить чужой лист при `editOwnSheet: false` или подмене `accountId` в body?
4) Выдай список найденных дыр и сразу исправленный код файла целиком.
```

### Шаблон 3 — Кастомные TipTap NodeViews (Фаза 4, Task 1)
> *Контекст в `-ContextFile`: `packages/shared/src/types/sheet.ts`.*
```text
Реализуй на React 19 + `@tiptap/react` v2 кастомные узлы для совместимости со структурой JSON Long Story Short:
- `ResourceNode` (`type: 'resource'`, `atom: true`, `attrs: { id: string }`) — однострочный бейдж (`white-space: nowrap`) с кнопками `+` / `-`, которые вызывают callback изменения ресурса без потери фокуса редактора.
- `FormulaNode` (`type: 'formula'`, `atom: true`, `attrs: { formula: string }`) — вычисляемый модификатор из `derived.ctx`.
- `LssRichEditor` — компонент с `StarterKit`, `TaskList`, `TaskItem`, этими двумя нодами и автоматической декорацией бросков (`1d20+5`, `2к6`) без мутации JSON-документа.
Верни полный код 3 файлов на TypeScript с точными импортами `@tiptap/react`.
```
