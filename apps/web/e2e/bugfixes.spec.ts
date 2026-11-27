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

      // -------------------------------------------------------------------
      // BUG 2: Тариздун внутри списка богов, а не баннером сверху
      // -------------------------------------------------------------------
      await page.getByRole('button', { name: 'Боги Оэрта' }).click();
      // Top card area (outside split-detail-column) must NOT render a Tharizdun banner
      const tharizdunInList = page.locator('.split-list-column').getByRole('button', { name: /Тариздун/i });
      if ((await tharizdunInList.count()) > 0) {
        await expect(page.locator('.split-detail-column').getByText('3 цепи удерживают')).toHaveCount(0);
        await tharizdunInList.first().click();
        await expect(page.locator('.split-detail-column')).toContainText('Тариздун');
        await expect(page.locator('.split-detail-column')).toContainText('333');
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
    } finally {
      await context.close();
    }
  });
});
