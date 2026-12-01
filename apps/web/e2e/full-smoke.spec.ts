import { expect, test } from '@playwright/test';

const API_BASE = process.env.E2E_API_URL || 'http://127.0.0.1:3001';
const DM_PASSWORD = process.env.DM_PASSWORD || 'qwerty';
const RUN_TAG = `smoke_${Date.now().toString(36)}`;

function countPdfPages(pdfBuffer: Buffer): number {
  const latin1 = pdfBuffer.toString('latin1');
  const matches = latin1.match(/\/Type\s*\/Page\b(?!s)/g);
  return matches ? matches.length : 0;
}

function buildImportableLssV2Json(name: string) {
  return JSON.stringify({
    jsonType: 'character',
    version: '2',
    edition: '2024',
    sheetEdition: '2024',
    spells: {
      mode: 'cards',
      prepared: ['smoke_custom_bolt'],
      book: [],
      granted: [],
      slotless: [],
      custom: [
        {
          id: 'smoke_custom_bolt',
          name: 'Молния Оэрта',
          en: 'Bolt of Oerth',
          level: 2,
          school: 'Воплощение',
          castingTime: '1 действие',
          range: '120 футов',
          components: 'В, С',
          duration: 'Мгновенная',
          description: 'Разряд молнии поражает цель и наносит 4к6 урона электричеством.'
        }
      ]
    },
    data: JSON.stringify({
      name: { value: name },
      info: {
        charClass: { value: 'Волшебник' },
        charSubclass: { value: 'Школа Воплощения' },
        level: { value: 5 },
        race: { value: 'Высший эльф' },
        background: { value: 'Мудрец' },
        size: { value: 'medium' }
      },
      stats: {
        str: { name: 'str', score: 8 },
        dex: { name: 'dex', score: 14 },
        con: { name: 'con', score: 14 },
        int: { name: 'int', score: 18 },
        wis: { name: 'wis', score: 12 },
        cha: { name: 'cha', score: 10 }
      },
      vitality: {
        'hp-current': { value: 40 },
        'hp-max': { value: 40 },
        'hp-temp': { value: 0 },
        ac: { value: '15' },
        speed: { value: '30' }
      }
    })
  });
}

test.describe('Phase 5 Full E2E Smoke Suite', () => {
  const playerUsername = `${RUN_TAG}_hero`;
  const playerPassword = 'SmokePass2026!';
  const playerDisplayName = 'Аэлин Дым';

  const publicLocId = `${RUN_TAG}_loc_shop`;
  const secretLocId = `${RUN_TAG}_loc_secret`;
  const hiddenSpellSlug = `${RUN_TAG}_spell_hidden`;
  const hiddenFeatSlug = `${RUN_TAG}_feat_hidden`;
  const publicMarkerId = `${RUN_TAG}_mk_pub`;
  const secretMarkerId = `${RUN_TAG}_mk_secret`;
  const publicRegionId = `${RUN_TAG}_reg_pub`;
  const secretRegionId = `${RUN_TAG}_reg_secret`;

  let registeredAccountId = '';
  let playerSheetId = '';
  const createdSheetIds: string[] = [];

  let prevMapSnapshot: Record<string, unknown> | null = null;
  let prevCombatSnapshot: Record<string, unknown> | null = null;

  test.afterAll(async ({ request }) => {
    await request.post(`${API_BASE}/api/auth/dm-login`, {
      data: { password: DM_PASSWORD }
    });

    for (const sid of createdSheetIds) {
      await request.delete(`${API_BASE}/api/sheets/${encodeURIComponent(sid)}`);
    }

    if (registeredAccountId) {
      await request.post(`${API_BASE}/api/accounts`, {
        data: { action: 'delete', id: registeredAccountId }
      });
    }

    await request.delete(`${API_BASE}/api/lore/entries/${encodeURIComponent(publicLocId)}`);
    await request.delete(`${API_BASE}/api/lore/entries/${encodeURIComponent(secretLocId)}`);
    await request.delete(`${API_BASE}/api/compendium/spells/${encodeURIComponent(hiddenSpellSlug)}`);
    await request.delete(`${API_BASE}/api/compendium/feats/${encodeURIComponent(hiddenFeatSlug)}`);

    if (prevMapSnapshot) {
      await request.patch(`${API_BASE}/api/map`, {
        data: {
          milesPerHex30: prevMapSnapshot.milesPerHex30,
          partyPos: prevMapSnapshot.partyPos,
          markers: prevMapSnapshot.markers,
          routes: prevMapSnapshot.routes,
          regions: prevMapSnapshot.regions
        }
      });
    }

    if (prevCombatSnapshot) {
      await request.patch(`${API_BASE}/api/combat`, {
        data: {
          round: prevCombatSnapshot.round,
          activeTurnIdx: prevCombatSnapshot.activeTurnIdx,
          combatants: prevCombatSnapshot.combatants,
          diceLog: prevCombatSnapshot.diceLog
        }
      });
    }
  });

  test('covers Guest, registration, DM impersonation, secret isolation, WS live combat/dice, Leaflet map, LSS A4 + 63x88mm cards, and Android 390x844', async ({
    browser
  }) => {
    const dmContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const playerContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const dmPage = await dmContext.newPage();
    const playerPage = await playerContext.newPage();

    try {
      // =====================================================================
      // 1. GUEST ACCESS & SELF-REGISTRATION (playerPage)
      // =====================================================================
      await playerPage.goto('/#combat');
      await expect(playerPage.getByText('Доступ ограничен')).toBeVisible();

      await playerPage.goto('/#hub');
      await playerPage.locator('button[aria-label="Вход и роль"]').click();
      await playerPage.locator('.modal-dialog').getByRole('button', { name: 'Регистрация', exact: true }).click();
      await playerPage.locator('#auth-username').fill(playerUsername);
      await playerPage.locator('#auth-display').fill(playerDisplayName);
      await playerPage.locator('#auth-char').fill('Аэлин Волшебник');
      await playerPage.locator('#auth-password').fill(playerPassword);
      await playerPage.locator('.modal-dialog button[type="submit"]').click();

      await expect(playerPage.locator('.modal-dialog')).toBeHidden();
      const playerMe = await playerPage.evaluate(async () => {
        const res = await fetch('/api/auth/me', { credentials: 'include' });
        return res.json();
      });
      expect(playerMe.role).toBe('player');
      expect(playerMe.account?.username).toBe(playerUsername);
      registeredAccountId = playerMe.account.id;

      // =====================================================================
      // 2. DM LOGIN & IMPERSONATION (dmPage)
      // =====================================================================
      await dmPage.goto('/#hub');
      await dmPage.locator('button[aria-label="Вход и роль"]').click();
      await dmPage.locator('.modal-dialog').getByRole('button', { name: 'Мастер', exact: true }).click();
      await dmPage.locator('#dm-password').fill(DM_PASSWORD);
      await dmPage.locator('.modal-dialog button[type="submit"]').click();
      await expect(dmPage.locator('.modal-dialog')).toBeHidden();

      await dmPage.goto('/#accounts');
      await expect(dmPage.getByText(playerDisplayName).first()).toBeVisible();
      await dmPage.getByText(playerDisplayName).first().click();
      await dmPage.getByRole('button', { name: 'Смотреть глазами игрока' }).click();

      const impBanner = dmPage.locator('.impersonate-banner');
      await expect(impBanner).toBeVisible();
      await expect(impBanner).toContainText(playerDisplayName);
      await dmPage.getByRole('button', { name: 'Вернуться в режим Мастера' }).click();
      await expect(impBanner).toBeHidden();

      // =====================================================================
      // 3. DM SEEDS SECRET & PUBLIC DATA FOR ISOLATION, MAP & WS TESTS
      // =====================================================================
      const seeded = await dmPage.evaluate(
        async (cfg) => {
          const prevMapRes = await fetch('/api/map', { credentials: 'include' });
          const prevMap = (await prevMapRes.json()).map;

          const prevCombatRes = await fetch('/api/combat', { credentials: 'include' });
          const prevCombat = (await prevCombatRes.json()).combat;

          // Create public shop location with dmNotes + dmOnly item
          await fetch('/api/lore/entries', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              id: cfg.publicLocId,
              kind: 'location',
              name: `Лавка Звёзд ${cfg.tag}`,
              subtitle: 'Вольный город Грейхок',
              description: 'Магическая лавка для героев.',
              dmNotes: 'SMOKE_SECRET_LORE_DM_NOTE',
              access: { mode: 'all', accounts: [] },
              meta: {
                isShop: true,
                shopTitle: 'Товары лавки',
                shopItems: [
                  { id: 'pub_item', name: `Зелье света ${cfg.tag}`, price: '50 зм', dmOnly: false },
                  { id: 'dm_item', name: `Запретный филактерий ${cfg.tag}`, price: '9999 зм', dmOnly: true }
                ]
              }
            })
          });

          // Create hidden lore entry
          await fetch('/api/lore/entries', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              id: cfg.secretLocId,
              kind: 'location',
              name: `Тайный алтарь ${cfg.tag}`,
              description: 'Секрет Мастера.',
              dmNotes: 'SMOKE_HIDDEN_LOC_NOTE',
              access: { mode: 'hidden', accounts: [] }
            })
          });

          // Create hidden spell & hidden feat
          await fetch('/api/compendium/spells', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              slug: cfg.hiddenSpellSlug,
              name: `Запретный Луч ${cfg.tag}`,
              level: 5,
              school: 'Некромантия',
              homebrew: true,
              access: { mode: 'hidden', accounts: [] },
              data: { desc: 'Доступно только Мастеру.' }
            })
          });

          await fetch('/api/compendium/feats', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              slug: cfg.hiddenFeatSlug,
              name: `Тайная Черта ${cfg.tag}`,
              homebrew: true,
              access: { mode: 'hidden', accounts: [] },
              data: { desc: 'Скрытая черта Мастера.' }
            })
          });

          // Update map with public + secret marker & public (with dmNotes) + secret region
          await fetch('/api/map', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              markers: [
                ...(Array.isArray(prevMap.markers) ? prevMap.markers : []),
                {
                  id: cfg.publicMarkerId,
                  name: `Лавка Звёзд ${cfg.tag}`,
                  x: 22000,
                  y: 17000,
                  icon: 'crown',
                  color: '#ffd700',
                  description: 'Публичная точка интереса',
                  loreEntryId: cfg.publicLocId,
                  access: { mode: 'all', accounts: [] }
                },
                {
                  id: cfg.secretMarkerId,
                  name: `Секретная Засада ${cfg.tag}`,
                  x: 23000,
                  y: 17500,
                  icon: 'skull',
                  color: '#ef4444',
                  dmNotes: 'SMOKE_SECRET_MARKER_NOTE',
                  access: { mode: 'hidden', accounts: [] }
                }
              ],
              regions: [
                ...(Array.isArray(prevMap.regions) ? prevMap.regions : []),
                {
                  id: cfg.publicRegionId,
                  name: `Провинция Оэрта ${cfg.tag}`,
                  color: '#38bdf8',
                  points: [
                    { x: 20500, y: 15500 },
                    { x: 23500, y: 15500 },
                    { x: 23500, y: 18500 },
                    { x: 20500, y: 18500 }
                  ],
                  dmNotes: 'SMOKE_SECRET_REGION_DM_NOTE',
                  access: { mode: 'all', accounts: [] }
                },
                {
                  id: cfg.secretRegionId,
                  name: `Тайный Регион ${cfg.tag}`,
                  color: '#dc2626',
                  points: [
                    { x: 18000, y: 15000 },
                    { x: 19000, y: 15000 },
                    { x: 19000, y: 16000 }
                  ],
                  dmNotes: 'SMOKE_HIDDEN_REGION_NOTE',
                  access: { mode: 'hidden', accounts: [] }
                }
              ]
            })
          });

          // Create character sheet for registered player with secret dmNotes
          const sheetRes = await fetch('/api/sheets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              accountId: cfg.accountId,
              isActiveForAccount: true,
              dmNotes: 'SMOKE_SECRET_SHEET_DM_NOTE',
              lss: JSON.parse(cfg.lssJson)
            })
          });
          const sheetData = await sheetRes.json();
          const sheetId = sheetData.sheet?.id as string;

          // Grant dice tab permission to player so player can also open #dice if needed
          await fetch('/api/accounts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              action: 'update',
              id: cfg.accountId,
              permissions: {
                tabs: { map: true, lore: true, mechanics: true, party: true, calendar: false, dice: true, sheet: true },
                capabilities: { editOwnSheet: true, viewOtherSheets: 'summary', editPartyInventory: false }
              }
            })
          });

          // Put player's sheet into active combat encounter
          await fetch('/api/combat', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              round: 1,
              activeTurnIdx: 0,
              combatants: [
                {
                  id: `cmb_${cfg.tag}`,
                  sheetId,
                  name: 'Аэлин Волшебник',
                  hp: 40,
                  maxHp: 40,
                  ac: 15,
                  initiative: 17,
                  isPlayer: true
                }
              ]
            })
          });

          return { prevMap, prevCombat, sheetId };
        },
        {
          tag: RUN_TAG,
          publicLocId,
          secretLocId,
          hiddenSpellSlug,
          hiddenFeatSlug,
          publicMarkerId,
          secretMarkerId,
          publicRegionId,
          secretRegionId,
          accountId: registeredAccountId,
          lssJson: buildImportableLssV2Json('Аэлин Волшебник')
        }
      );

      prevMapSnapshot = seeded.prevMap;
      prevCombatSnapshot = seeded.prevCombat;
      playerSheetId = seeded.sheetId;
      createdSheetIds.push(playerSheetId);

      // =====================================================================
      // 4. VERIFY SECRET ISOLATION FOR PLAYER (API + UI)
      // =====================================================================
      const isolationCheck = await playerPage.evaluate(
        async (cfg) => {
          const dmNotesStatus = (await fetch('/api/dm-notes', { credentials: 'include' })).status;
          const loreText = await (await fetch('/api/lore', { credentials: 'include' })).text();
          const mapText = await (await fetch('/api/map', { credentials: 'include' })).text();
          const spellStatus = (
            await fetch(`/api/compendium/spells/${encodeURIComponent(cfg.hiddenSpellSlug)}`, {
              credentials: 'include'
            })
          ).status;
          const featStatus = (
            await fetch(`/api/compendium/feats/${encodeURIComponent(cfg.hiddenFeatSlug)}`, {
              credentials: 'include'
            })
          ).status;
          const sheetsText = await (await fetch('/api/sheets/own', { credentials: 'include' })).text();
          return { dmNotesStatus, loreText, mapText, spellStatus, featStatus, sheetsText };
        },
        { hiddenSpellSlug, hiddenFeatSlug }
      );

      expect(isolationCheck.dmNotesStatus).toBe(403);
      expect(isolationCheck.spellStatus).toBe(404);
      expect(isolationCheck.featStatus).toBe(404);
      expect(isolationCheck.loreText).toContain(`Лавка Звёзд ${RUN_TAG}`);
      expect(isolationCheck.loreText).toContain(`Зелье света ${RUN_TAG}`);
      expect(isolationCheck.loreText).not.toContain('SMOKE_SECRET_LORE_DM_NOTE');
      expect(isolationCheck.loreText).not.toContain(`Запретный филактерий ${RUN_TAG}`);
      expect(isolationCheck.loreText).not.toContain(`Тайный алтарь ${RUN_TAG}`);
      expect(isolationCheck.mapText).toContain(`Лавка Звёзд ${RUN_TAG}`);
      expect(isolationCheck.mapText).not.toContain(`Секретная Засада ${RUN_TAG}`);
      expect(isolationCheck.mapText).not.toContain('SMOKE_SECRET_REGION_DM_NOTE');
      expect(isolationCheck.mapText).not.toContain(`Тайный Регион ${RUN_TAG}`);
      expect(isolationCheck.sheetsText).not.toContain('SMOKE_SECRET_SHEET_DM_NOTE');

      // =====================================================================
      // 5. LIVE WEBSOCKET SYNCHRONIZATION (HP & DICE ROLL WITHOUT RELOAD)
      // =====================================================================
      const dmDicePage = await dmContext.newPage();
      await dmPage.goto('/#combat');
      await expect(dmPage.locator('strong', { hasText: 'Аэлин Волшебник' }).first()).toBeVisible();
      await expect(dmPage.getByText('40 / 40').first()).toBeVisible();

      await dmDicePage.goto('/#dice');
      await expect(dmDicePage.getByRole('heading', { name: 'Броски кубов' })).toBeVisible();

      // Player rolls a dice and updates their sheet HP to 27
      const wsRollLabel = `WS_ROLL_${RUN_TAG}`;
      await playerPage.evaluate(
        async ({ sheetId, rollLabel }) => {
          const sheetRes = await fetch(`/api/sheets/${encodeURIComponent(sheetId)}`, { credentials: 'include' });
          const { sheet } = await sheetRes.json();
          sheet.lss.data.vitality['hp-current'] = { value: 27 };
          await fetch(`/api/sheets/${encodeURIComponent(sheetId)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ lss: sheet.lss })
          });

          await fetch('/api/combat/roll', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ formula: '1d20+5', label: rollLabel })
          });
        },
        { sheetId: playerSheetId, rollLabel: wsRollLabel }
      );

      // DM browser tabs update automatically via Socket.IO with NO reload
      await expect(dmPage.getByText('27 / 40').first()).toBeVisible({ timeout: 10_000 });
      await expect(dmDicePage.getByText(wsRollLabel).first()).toBeVisible({ timeout: 10_000 });
      await dmDicePage.close();

      // =====================================================================
      // 6. LEAFLET MAP: map_tiles/, REGIONS TOGGLE, CLICK MARKER -> LORE
      // =====================================================================
      await playerPage.goto('/#map');
      const mapStage = playerPage.locator('.gh-map-stage');
      await expect(mapStage).toBeVisible();

      // Wait for at least one real tile from /map_tiles/ to finish loading
      await expect
        .poll(
          async () =>
            playerPage.evaluate(() => {
              const tiles = Array.from(document.querySelectorAll<HTMLImageElement>('.gh-map-stage img.leaflet-tile'));
              return tiles.filter((img) => img.src.includes('/map_tiles/') && img.complete && img.naturalWidth > 0).length;
            }),
          { timeout: 12_000 }
        )
        .toBeGreaterThan(0);

      // Toggle regions ON and confirm Leaflet canvas overlay renders region polygons
      const regionsBtn = playerPage.getByRole('button', { name: /Регионы \([1-9]/ });
      await expect(regionsBtn).toBeVisible();
      await regionsBtn.click();
      await expect(regionsBtn).toHaveClass(/btn-primary/);
      await expect(playerPage.locator('.gh-map-stage .leaflet-overlay-pane canvas').first()).toBeVisible();

      // Select public marker from sidebar and click "Открыть в Лоре"
      await playerPage.getByRole('button', { name: new RegExp(`Лавка Звёзд ${RUN_TAG}`) }).first().click();
      await playerPage.getByRole('button', { name: 'Открыть в Лоре' }).click();
      await expect(playerPage.getByText('Магическая лавка для героев.').first()).toBeVisible();
      await expect(playerPage.locator('body')).not.toContainText('SMOKE_SECRET_LORE_DM_NOTE');

      // =====================================================================
      // 7. LSS SHEET: JSON IMPORT, CLASSIC A4 4-PAGE + 63x88mm SPELL CARDS
      // =====================================================================
      await playerPage.goto('/#sheet');
      await expect(playerPage.locator('.sheet-toolbar')).toBeVisible();

      // Import a v2 LSS JSON via modal as a new sheet
      await playerPage.getByRole('button', { name: 'JSON', exact: true }).click();
      const importTextarea = playerPage.locator('.modal-dialog textarea');
      await importTextarea.fill(buildImportableLssV2Json(`Импорт Герой ${RUN_TAG}`));
      await playerPage.getByRole('button', { name: 'Импортировать как новый лист' }).click();
      await expect(playerPage.locator('.modal-dialog')).toBeHidden();

      // Track newly imported sheet for cleanup
      const ownAfterImport = await playerPage.evaluate(async () => {
        const res = await fetch('/api/sheets/own', { credentials: 'include' });
        return res.json();
      });
      for (const s of ownAfterImport.sheets || []) {
        if (!createdSheetIds.includes(s.id)) createdSheetIds.push(s.id);
      }

      // Switch to Classic A4 view
      await playerPage.getByRole('button', { name: 'Классический A4' }).click();
      const page1 = playerPage.locator('.lss-classic-page[data-page="1"]');
      await expect(page1).toBeVisible();
      const p1Box = await page1.boundingBox();
      expect(p1Box).not.toBeNull();
      expect(p1Box!.width).toBeGreaterThanOrEqual(790);
      expect(p1Box!.width).toBeLessThanOrEqual(798);
      expect(p1Box!.height).toBeGreaterThanOrEqual(1118);
      expect(p1Box!.height).toBeLessThanOrEqual(1127);

      // Verify 4-page PDF without spell cards AND ensure A4 print layout keeps multi-column desktop grid (not mobile 1-col)
      await playerPage.emulateMedia({ media: 'print' });
      const printGridCols = await playerPage.evaluate(() => {
        const body = document.querySelector('.lss-p1-body');
        const banner = document.querySelector('.lss-p1-banner');
        const bodyCols = body ? getComputedStyle(body).gridTemplateColumns.trim().split(/\s+/).length : 0;
        const bannerCols = banner ? getComputedStyle(banner).gridTemplateColumns.trim().split(/\s+/).length : 0;
        return { bodyCols, bannerCols };
      });
      expect(printGridCols.bodyCols).toBeGreaterThanOrEqual(2);
      expect(printGridCols.bannerCols).toBeGreaterThanOrEqual(2);
      const pdf4 = await playerPage.pdf({ format: 'A4', printBackground: true });
      expect(countPdfPages(pdf4)).toBe(4);

      // Enable Page 5+ spell cards and verify 63x88mm card
      await playerPage.emulateMedia({ media: 'screen' });
      await playerPage.locator('.lss-classic-page-bar input[type="checkbox"]').first().check();
      const sheetCard = playerPage.locator('.lss-spellcard').first();
      await expect(sheetCard).toBeVisible();
      await expect(sheetCard).toContainText('Молния Оэрта');
      const cardBox = await sheetCard.boundingBox();
      expect(cardBox).not.toBeNull();
      expect(cardBox!.width).toBeGreaterThanOrEqual(235);
      expect(cardBox!.width).toBeLessThanOrEqual(242);
      expect(cardBox!.height).toBeGreaterThanOrEqual(329);
      expect(cardBox!.height).toBeLessThanOrEqual(336);

      // Also verify Spell Cards 63x88mm preview from Grimoire (#mechanics)
      await playerPage.goto('/#mechanics');
      await playerPage.getByRole('tab', { name: 'Гримуар заклинаний' }).click();
      const firstSpellCheckbox = playerPage.locator('button[aria-label="Выбрать для печати"]').first();
      await expect(firstSpellCheckbox).toBeVisible();
      await firstSpellCheckbox.click();
      const printCardsBtn = playerPage.getByRole('button', { name: /Печать карточек \([1-9]/ });
      await expect(printCardsBtn).toBeVisible();
      await printCardsBtn.click();
      await expect(playerPage.locator('.lss-spellcard').first()).toBeVisible();
      await playerPage.keyboard.press('Escape');

      // =====================================================================
      // 8. ANDROID MOBILE VIEWPORT (390x844): ZERO HORIZONTAL SCROLL
      // =====================================================================
      await playerPage.setViewportSize({ width: 390, height: 844 });
      for (const hash of ['/#hub', '/#map', '/#lore', '/#mechanics', '/#party', '/#sheet']) {
        await playerPage.goto(hash);
        await playerPage.waitForTimeout(250);
        const metrics = await playerPage.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          topbarVisible: Boolean(
            document.querySelector('.ttg-mobile-topbar') &&
              getComputedStyle(document.querySelector('.ttg-mobile-topbar')!).display !== 'none'
          )
        }));
        expect(metrics.topbarVisible, `Mobile topbar should be visible on ${hash}`).toBe(true);
        expect(metrics.scrollWidth, `No horizontal overflow on ${hash}`).toBeLessThanOrEqual(metrics.innerWidth);
      }
    } finally {
      await dmContext.close();
      await playerContext.close();
    }
  });
});
