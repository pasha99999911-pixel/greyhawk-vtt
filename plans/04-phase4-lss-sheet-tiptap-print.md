# Phase 4: LSS Character Sheet, TipTap Editor, Classic A4 Print & Spell Cards Implementation Plan

> **For agentic workers (новый чат):** Сначала прочитай `../AGENTS.md`, `../PROGRESS.md` и проверь `../plans/06-delegator-playbook.md` (кастомные TipTap NodeViews и алгоритм нарезки карточек `63×88 мм` отлично делегируются через `ai-delegate.cmd`). Точные эталоны в старом v2 (не читать файл целиком!): стили классического A4-листа `../../Программа для боя/style.css#L9270-10650` и `#L11820-12160`, модуль карточек `../../Программа для боя/spell_cards.js#L1-479`. В конце обнови `PROGRESS.md`.

**Goal:** Реализовать в React полноценный лист персонажа LSS (интерактивный и классический 4-страничный 2014/2024 1-в-1) с нативным `@tiptap/react` вместо самописного парсера HTML, точной вёрсткой печати A4/PDF, карточками заклинаний `63×88 мм` и живой синхронизацией ХП/ячеек в боевой трекер.

**Architecture:** В качестве документа во всех текстовых блоках (Умения, Черты, Атаки, Прочие владения, Заметки 1–6) используется нативный TipTap JSON-документ из LSS v2. Инлайн-виджеты (`resource`, `formula`, `roller`, `taskItem`, `spoiler`) оформлены как кастомные NodeView-компоненты React без хаков с перегенерацией `innerHTML` на `blur`. Классический вид рендерит фиксированные страницы A4 (`210×297 мм`) с точными пропорциями экрана и `@media print`.

**Tech Stack:** `@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-task-list`, `@tiptap/extension-task-item`, `@greyhawk/shared`, Playwright (`page.pdf()`).

---

### Task 1: Кастомные ноды TipTap для совместимости с JSON LSS v2 1-в-1

**Files:**
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/sheet/tiptap/ResourceNode.tsx`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/sheet/tiptap/FormulaNode.tsx`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/sheet/tiptap/RollerNode.tsx`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/sheet/tiptap/SpoilerNode.tsx`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/sheet/tiptap/LssRichEditor.tsx`
- Test: `Greyhawk_VTT_3.0/apps/web/src/features/sheet/__tests__/tiptap-compat.test.ts`

- [ ] **Step 1: Реализовать `ResourceNode.tsx` (`atom: true`, ReactNodeViewRenderer)**
  - Читает `node.attrs.id` из контекста листа (`derived.resources[id]`).
  - Рендерит однострочный бейдж (`display: inline-flex; white-space: nowrap`) с названием, типом отдыха (`КР`/`ДР`), кнопками `-`/`+` (обновляют ресурс в сторе без потери фокуса редактора).
- [ ] **Step 2: Реализовать `FormulaNode.tsx`, `RollerNode.tsx` и `SpoilerNode.tsx`**
  - `FormulaNode` вычисляет `evalFormula(node.attrs.formula, derived.ctx)` на лету при каждом изменении характеристик/уровня.
  - Авто-подсветка кубиков и заклинаний через TipTap Decoration Plugin (просто декорация поверх текста без мутации исходного JSON при редактировании!).
- [ ] **Step 3: Написать тест совместимости с JSON-документами Long Story Short**
  - Загрузить фикстуру реального LSS JSON v2 в `LssRichEditor`, проверить сохранение типов узлов `resource`, `formula`, `taskList`, `spoiler` после правки текста и сериализации `editor.getJSON()`.

---

### Task 2: Классический 4-страничный лист A4 (2014/2024) + прямое редактирование

**Files:**
- Create: `Greyhawk_VTT_3.0/apps/web/src/styles/sheet-classic.css`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/sheet/classic/ClassicSheetView.tsx`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/sheet/classic/ClassicGridBox.tsx`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/sheet/classic/ClassicPage1.tsx`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/sheet/classic/ClassicPages2to4.tsx`

- [ ] **Step 1: Перенести точные A4-пропорции из v2 в `sheet-classic.css` и `ClassicGridBox.tsx`**
  - Десктоп (`min-width: 901px`): `.lss-classic-page` строго `210mm × 297mm`, `padding: 8mm 11mm` (`188mm` внутренняя ширина, как при печати `@page { margin: 6mm 7mm }`, `@media print { width: 196mm; height: 284.5mm; padding: 2mm 4mm }`).
  - Пропорции Стр. 1:
    - Сжатая шапка `.lss-p1-banner` (~`89px`, 72px круг уровня, 5-угольный щит КЗ, ХП/Кости хитов/Спасброски от смерти).
    - Колонки `.lss-p1-body` `minmax(0, 1.12fr) minmax(0, 1.88fr)` (`left ~262px`, `right ~440px`), `.lss-p1-left-pair` `0.84fr : 1.19fr`.
    - Правая колонка: `.lss-p1-traits-box` (`flex: 1.55`, 2 колонки с `is-auto-cols` `ResizeObserver`, чтобы левая колонка заполнялась до самого низа до перехода в правую и отключалась при переполнении с `!`) и `.lss-p1-bottom2` (`flex: 1`, увеличенные «Атаки и заклинания» и «Черты»).
  - Наличие кнопок `+ / -` размера шрифта (`8..22px`) в каждом текстовом окне `ClassicGridBox` и модалки расширенного редактора по кнопке карандаша.
  - Наследовать `font-size: inherit` внутрь `.ProseMirror` / TipTap, чтобы размер шрифта на экране и в PDF совпадал 1:1.

- [ ] **Step 2: Сделать интерактивный цифровой лист (`InteractiveSheetView.tsx`) и переключатель вида / редакции (2014 / 2024)**
  - Модалки КЗ (слои брони), ХП (лечение/урон/временные), Отдыха (Короткий/Длинный + восстановление ресурсов `isShortRest`/`isLongRest` и снятие 1 истощения), Редактора оружия, Пикера заклинаний и черт, Импорта/Экспорта LSS v2 `.json`.

---

### Task 3: Карточки заклинаний (`63×88 мм` 3×3) и DM Party Sheets

**Files:**
- Create: `Greyhawk_VTT_3.0/apps/web/src/styles/spell-cards.css`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/sheet/cards/SpellCardsPrintPages.tsx`
- Create: `Greyhawk_VTT_3.0/apps/web/src/features/sheet/PartySheetsManagerModal.tsx`
- Test: `Greyhawk_VTT_3.0/apps/web/e2e/sheet-classic-a4.spec.ts`

- [ ] **Step 1: Портировать `SpellCardsPrintPages.tsx`**
  - Размер карточки строго `63mm × 88mm` (`~238.1px × 332.6px` на `96dpi`), сетка 3×3 (до 9 карточек на лист A4), тонкая аккуратная чёрная рамка (`1px`).
  - Автоматический расчёт переполнения текста и нарезка длинных заклинаний на несколько карточек с бейджами `1/N`, `2/N`.
  - Работает как страница 5+ классического листа (с тумблером вкл/выкл) И как изолированная печать выбранных галочками карточек из листа персонажа или Гримуара Механик.
- [ ] **Step 2: Реализовать `PartySheetsManagerModal.tsx` и live-синхронизацию с боем**
  - Мастер открывает и редактирует листы всех игроков + приватную колонку `dmNotes` (никогда не видна игрокам).
  - Изменение ХП в боевом трекере или в листе персонажа мгновенно синхронизируется по Socket.IO (`sheet:updated` / `combat:updated`).
- [ ] **Step 3: Написать Playwright E2E-тест классического листа, печати PDF и карточек**
  - Проверить:
    - Ровно `210mm` ширина на десктопе, отсутствие вылезания рамок при `18px` шрифте, совпадение `featsBoxW` и `fontSize` в режиме `@media print` и `page.pdf()`;
    - Заполнение левой колонки «Умений и способностей» до низа при уменьшении шрифта (`is-auto-cols`);
    - Печать 4-страничного PDF (без спеллов) и 5+-страничного PDF (с карточками `63×88мм` ровно `238px × 333px`);
    - Прямое редактирование через `@tiptap/react` с сохранением виджета ресурса и скроллом на Android `390×844`.

Run: `pnpm --filter @greyhawk/web exec playwright test e2e/sheet-classic-a4.spec.ts`
Expected: PASS.
