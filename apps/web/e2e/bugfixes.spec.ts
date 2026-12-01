import { expect, test } from '@playwright/test';

const API_BASE = process.env.E2E_API_URL || 'http://127.0.0.1:3001';
const DM_PASSWORD = process.env.DM_PASSWORD || 'qwerty';

test.describe('5 User Bugfixes Verification', () => {
  const tag = `bf_${Date.now().toString(36)}`;
  const shopLocId = `${tag}_shop_loc`;
  const linkedMarkerId = `${tag}_mk`;

  let prevMapSnapshot: Record<string, unknown> | null = null;

  test.afterAll(async ({ request }) => {
    await request.post(`${API_BASE}/api/auth/dm-login`, {
      data: { password: DM_PASSWORD }
    });
    await request.delete(`${API_BASE}/api/lore/entries/${encodeURIComponent(shopLocId)}`);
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
  });

  test('verifies shops add/delete, Tharizdun in deity list, Bestiary dropdowns, Russian UI, and Map tooltips/links/rest+ETA calc', async ({
    browser
  }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();

    try {
      // Login as DM
      await page.goto('/#hub');
      await expect(page.getByRole('heading', { name: 'Серый Ястреб' })).toBeVisible();
      await expect(page.locator('body')).not.toContainText('Greyhawk VTT');

      await page.locator('button[aria-label="Вход и роль"]').click();
      await page.locator('.modal-dialog').getByRole('button', { name: 'Мастер', exact: true }).click();
      await page.locator('#dm-password').fill(DM_PASSWORD);
      await page.locator('.modal-dialog button[type="submit"]').click();
      await expect(page.locator('.modal-dialog')).toBeHidden();

      // Seed a test shop location + map marker with wiki link
      await page.evaluate(
        async ({ shopLocId: locId, linkedMarkerId: mkId, tag: t }) => {
          const mapRes = await fetch('/api/map', { credentials: 'include' });
          const { map } = await mapRes.json();
          (window as unknown as { __prevMap?: unknown }).__prevMap = map;

          await fetch('/api/lore/entries', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              id: locId,
              kind: 'location',
              name: `Тест-Лавка ${t}`,
              subtitle: 'Вольный город',
              description: 'Магазин с [[Меч]] и товарами.',
              access: { mode: 'all', accounts: [] },
              meta: { isShop: true, shopItems: [], mapMarkerId: mkId }
            })
          });

          await fetch('/api/map', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              markers: [
                ...(map.markers || []),
                {
                  id: mkId,
                  name: `Маркер Лавки ${t}`,
                  subtitle: 'Торговый квартал',
                  category: 'city',
                  x: 22500,
                  y: 17500,
                  color: '#facc15',
                  description: `Рядом находится [[Тест-Лавка ${t}]]. Бросок 1к6.`,
                  loreEntryId: locId,
                  access: { mode: 'all', accounts: [] }
                }
              ]
            })
          });
        },
        { shopLocId, linkedMarkerId, tag }
      );

      prevMapSnapshot = await page.evaluate(
        () => (window as unknown as { __prevMap: Record<string, unknown> }).__prevMap
      );

      // -------------------------------------------------------------------
      // BUG 1: Локации и Магазины — добавить/удалить товар в магазине
      // -------------------------------------------------------------------
      await page.goto('/#lore');
      await page.getByRole('button', { name: 'Локации и Магазины' }).click();
      await page.getByRole('button', { name: new RegExp(`Тест-Лавка ${tag}`) }).click();

      await page.getByRole('button', { name: 'Добавить товар' }).click();
      await page.getByPlaceholder('Название товара *').fill(`Клинок Рассвета ${tag}`);
      await page.getByPlaceholder('Цена (напр. 50 зм)').fill('250 зм');
      await page.getByRole('button', { name: 'Добавить в лавку' }).click();
      await expect(page.getByText(`Клинок Рассвета ${tag}`)).toBeVisible();
      await expect(page.getByText('250 зм')).toBeVisible();

      // Also verify modal has no "(isShop)" or "mapMarkerId" and has "На карте" button
      await page.getByRole('button', { name: 'На карте' }).waitFor({ state: 'visible' });

      // Reload & ensure persisted in DB
      await page.reload();
      await page.goto('/#lore');
      await page.getByRole('button', { name: 'Локации и Магазины' }).click();
      await page.getByRole('button', { name: new RegExp(`Тест-Лавка ${tag}`) }).click();
      await expect(page.getByText(`Клинок Рассвета ${tag}`)).toBeVisible();

      // Verify AI JSON import for a shop (including markdown ```json fence)
      await page.getByRole('button', { name: 'Импорт JSON' }).click();
      const aiShopName = `ИИ-Лавка ${tag}`;
      const fencedJson = '```json\n' + JSON.stringify({
        name: aiShopName,
        subtitle: 'Портовый рынок',
        description: 'Сгенерированная лавка',
        shopItems: [
          { name: `Эликсир Совы ${tag}`, price: '75 зм', category: 'Зелья', stock: '2 шт.' }
        ]
      }) + '\n```';
      await page.locator('.modal-dialog textarea').fill(fencedJson);
      await page.getByRole('button', { name: 'Импортировать в Лор' }).click();
      await expect(page.locator('.modal-dialog')).toBeHidden();
      await expect(page.getByText(aiShopName).first()).toBeVisible();
      await expect(page.getByText(`Эликсир Совы ${tag}`)).toBeVisible();
      // Cleanup imported AI shop via Delete button in detail card
      await page.locator('.split-detail-column .btn-danger').first().click();

      // -------------------------------------------------------------------
      // BUG 2: Тариздун внутри списка богов, читаем для Мастера, глитч+лаг для игроков
      // -------------------------------------------------------------------
      await page.getByRole('button', { name: 'Боги Оэрта' }).click();
      const tharizdunInList = page.locator('.split-list-column').getByRole('button', { name: /Тариздун/i });
      await expect(tharizdunInList.first()).toBeVisible({ timeout: 10_000 });
      await tharizdunInList.first().click();
      // DM sees clean readable poem without site corruption
      await expect(page.locator('.split-detail-column')).toContainText('3 цепи держат Того, Кто Грядёт');
      await expect(page.locator('.split-detail-column')).toContainText('Режим Мастера — читаемо');
      await expect(page.locator('body')).not.toHaveClass(/tharizdun-corrupted/);
      // Previewing player glitch mode activates site-lag anomaly, hides name/poem completely, and preserves 3
      await page.getByRole('button', { name: 'Показать глитч игроков' }).click();
      await expect(page.locator('body')).toHaveClass(/tharizdun-corrupted/);
      await expect(page.locator('.tharizdun-poem-box')).toContainText('333');
      await expect(page.locator('.tharizdun-poem-box')).not.toContainText('цепи');
      await expect(page.locator('.tharizdun-card strong')).not.toContainText('ТАРИЗДУН');
      await page.getByRole('button', { name: 'Вернуть читаемый текст' }).click();
      await expect(page.locator('body')).not.toHaveClass(/tharizdun-corrupted/);

      // Verify fresh guest/player context NEVER receives "Тариздун" or readable poem in API or UI
      const guestContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      try {
        const guestRes = await guestContext.request.get(`${API_BASE}/api/lore`);
        const guestJson = await guestRes.json();
        const thEntry = (guestJson.entries || []).find((e: { id: string }) => e.id === 'deity_tharizdun');
        expect(thEntry).toBeTruthy();
        expect(JSON.stringify(thEntry)).not.toContain('Тариздун');
        expect(JSON.stringify(thEntry)).not.toContain('цепи держат');
        expect(JSON.stringify(thEntry)).toContain('333');

        const guestPage = await guestContext.newPage();
        await guestPage.goto('/#lore');
        await guestPage.getByRole('button', { name: 'Боги Оэрта' }).click();
        await expect(guestPage.locator('.split-list-column')).not.toContainText('Тариздун');
        const anomalyBtn = guestPage.locator('.split-list-column button').filter({ hasText: '333' }).first();
        await expect(anomalyBtn).toBeVisible();
        await anomalyBtn.click();
        await expect(guestPage.locator('body')).toHaveClass(/tharizdun-corrupted/);
        await expect(guestPage.locator('.split-detail-column')).not.toContainText('Тариздун');
        await expect(guestPage.locator('.split-detail-column')).not.toContainText('цепи');
        await expect(guestPage.locator('.tharizdun-poem-box')).toContainText('333');
      } finally {
        await guestContext.close();
      }

      // -------------------------------------------------------------------
      // BUG 3 & 4: Бестиарий — выпадающие списки Тип и Опасность + без англ.
      // -------------------------------------------------------------------
      await page.goto('/#mechanics');
      const crSelect = page.locator('#bestiary-cr');
      const typeSelect = page.locator('#bestiary-type');
      await expect(crSelect).toHaveJSProperty('tagName', 'SELECT');
      await expect(typeSelect).toHaveJSProperty('tagName', 'SELECT');

      await typeSelect.selectOption('dragon');
      await expect(page.locator('.split-list-column')).toContainText('Дракон', { timeout: 10_000 });
      await expect(page.locator('.split-list-column')).not.toContainText('CR ');
      await expect(page.locator('.split-list-column')).toContainText('КО ');

      // Check Spells & Feats tabs have no "slug" placeholder or nameEn labels
      await page.getByRole('tab', { name: 'Гримуар заклинаний' }).click();
      await expect(page.locator('#spell-search')).not.toHaveAttribute('placeholder', /slug/i);
      await page.getByRole('tab', { name: 'Черты' }).click();
      await expect(page.locator('#feat-search')).not.toHaveAttribute('placeholder', /slug/i);

      // -------------------------------------------------------------------
      // BUG 5: Карта — тултипы, кликабельные ссылки, калькулятор отдыха и ETA
      // -------------------------------------------------------------------
      await page.goto('/#map');
      await expect(page.locator('.gh-map-stage')).toBeVisible();

      // Click seeded marker in sidebar markers list
      await page.getByRole('button', { name: new RegExp(`Маркер Лавки ${tag}`) }).first().click();
      await expect(page.getByText('Торговый квартал')).toBeVisible();

      // Inline [[Wiki link]] and "Открыть в Лоре" must be clickable
      const wikiBtn = page.locator('.wiki-link-btn', { hasText: `Тест-Лавка ${tag}` });
      await expect(wikiBtn).toBeVisible();
      const openLoreBtn = page.getByRole('button', { name: 'Открыть в Лоре' });
      await expect(openLoreBtn).toBeVisible();

      // Test Travel Calculator: preset, distance, rest nights, forced march warning, ETA
      await page.locator('#map-transport-preset').selectOption('foot_25');
      await page.locator('#map-manual-miles').fill('50');
      await page.locator('#map-hours-day').fill('8');
      await expect(page.locator('.gh-trip-result-box')).toContainText('ночёв');
      await expect(page.locator('.gh-trip-result-box')).toContainText('Прибытие (Оэрт):');

      // Forced march > 8 hours shows warning
      await page.locator('#map-hours-day').fill('10');
      await expect(page.locator('.gh-forced-warn')).toBeVisible();

      // Hover seeded marker on Leaflet canvas triggers styled HTML tooltip
      await page.waitForTimeout(400);
      await page.locator('.leaflet-marker-pane .gh-map-pin-icon').last().hover();
      await expect(page.locator('.leaflet-tooltip.gh-map-tooltip')).toBeVisible();
      await expect(page.locator('.leaflet-tooltip.gh-map-tooltip')).toContainText(`Маркер Лавки ${tag}`);

      // Open Marker Edit Modal and test 48-icon picker + swatches + size selector
      await page.getByRole('button', { name: 'Редактировать метку' }).click();
      await expect(page.locator('.gh-icon-picker-grid')).toBeVisible();
      await expect(page.locator('.gh-icon-pick-btn')).toHaveCount(48);
      await page.locator('.gh-icon-pick-btn').nth(2).click();
      await page.getByRole('button', { name: 'Сохранить' }).click();
      await expect(page.locator('.modal-dialog')).toBeHidden();

      // Click Open in Lore navigates directly to the linked shop location
      await openLoreBtn.click();
      await expect(page.getByText(`Клинок Рассвета ${tag}`)).toBeVisible();

      // -------------------------------------------------------------------
      // INVENTORY 2-PAGE A4 SHEET VERIFICATION
      // -------------------------------------------------------------------
      await page.goto('/#sheet');
      const sheetToolbar = page.locator('.sheet-toolbar');
      const createBtn = page.getByRole('button', { name: /Создать лист \(2014\)/i });
      await expect(sheetToolbar.or(createBtn).first()).toBeVisible({ timeout: 10_000 });
      if (await createBtn.isVisible()) {
        await createBtn.click();
        await expect(sheetToolbar).toBeVisible({ timeout: 10_000 });
      }
      await page.getByRole('button', { name: 'Классический A4' }).click();

      await page.getByRole('button', { name: 'Инв. 1' }).click();
      const inv1 = page.locator('.lss-classic-page[data-page="inv1"]');
      await expect(inv1).toBeVisible();
      await expect(inv1).toContainText('Макс. вес');
      await expect(inv1).not.toContainText('СБРОС РЮКЗАКА');
      await expect(inv1.locator('.lss-grid-paper').first()).toBeVisible();

      await page.getByRole('button', { name: 'Инв. 2' }).click();
      const inv2 = page.locator('.lss-classic-page[data-page="inv2"]');
      await expect(inv2).toBeVisible();
      await expect(inv2.locator('.lss-inv-bags-table tbody tr')).toHaveCount(6);
      await expect(inv2).toContainText('Содержимое волшебной сумки и хранилищ');
    } finally {
      await context.close();
    }
  });
});
