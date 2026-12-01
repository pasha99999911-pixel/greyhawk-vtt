import { expect, test } from '@playwright/test';

test.describe('Step 2: All 37 Classes UI, Filters & Ctrl+K Cross-Class Search', () => {
  test('filters, 6 diverse classes, unofficial subclass, and Ctrl+K navigation work without overflow or console errors', async ({
    page
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/#mechanics');
    await expect(page.locator('body')).toBeVisible();

    // Open Classes subtab
    await page.getByRole('tab', { name: 'Классы', exact: true }).click();

    // Source filter pills: Все (37), Официальные (13), Laserllama (24)
    const countHeader = page.locator('span.form-label', { hasText: 'Классы и традиции' });
    await expect(countHeader).toContainText('(37)');

    await page.getByRole('tab', { name: 'Официальные', exact: true }).click();
    await expect(countHeader).toContainText('(13)');

    await page.getByRole('tab', { name: 'Laserllama', exact: true }).click();
    await expect(countHeader).toContainText('(24)');

    await page.getByRole('tab', { name: 'Все', exact: true }).click();
    await expect(countHeader).toContainText('(37)');

    // Quick search inside Classes tab by ability name ("Божественная кара")
    const classSearch = page.locator('#comp-search-class');
    await classSearch.fill('Божественная кара');
    await expect(page.locator('.split-list-column button.list-item-card', { hasText: 'Паладин' }).first()).toBeVisible();
    await classSearch.fill('');
    await expect(countHeader).toContainText('(37)');

    // 1. Воин (official martial, 3 columns, 20 rows)
    await page.locator('.split-list-column button.list-item-card', { hasText: /^ВоинОфициальные классы/ }).first().click();
    await expect(page.locator('.statblock-card h2', { hasText: 'Воин' })).toBeVisible();
    await expect(page.locator('table.class-progression-table thead th')).toHaveCount(3);
    await expect(page.locator('table.class-progression-table tbody tr')).toHaveCount(20);

    // 2. Волшебник (official full caster, 13 columns 1-9 slots, 20 rows)
    await page.locator('.split-list-column button.list-item-card', { hasText: /^ВолшебникОфициальные классы/ }).first().click();
    await expect(page.locator('.statblock-card h2', { hasText: 'Волшебник' })).toBeVisible();
    await expect(page.locator('table.class-progression-table thead th')).toHaveCount(13);
    await expect(page.locator('table.class-progression-table tbody tr')).toHaveCount(20);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)).toBe(false);

    // 3. Колдун (official pact caster, 8 columns, 39 subclasses)
    await page.locator('.split-list-column button.list-item-card', { hasText: /^КолдунОфициальные классы/ }).first().click();
    await expect(page.locator('.statblock-card h2', { hasText: 'Колдун' })).toBeVisible();
    await expect(page.locator('table.class-progression-table thead th')).toHaveCount(8);
    await expect(page.locator('table.class-progression-table tbody tr')).toHaveCount(20);

    // 4. Альтернативный воин (Laserllama, 7 columns, spoilers)
    await page.locator('.split-list-column button.list-item-card', { hasText: 'Альтернативный воин' }).first().click();
    await expect(page.locator('.statblock-card h2', { hasText: 'Альтернативный воин' })).toBeVisible();
    await expect(page.locator('.class-badge-laserllama')).toBeVisible();
    await expect(page.locator('table.class-progression-table thead th')).toHaveCount(7);
    await expect(page.locator('table.class-progression-table tbody tr')).toHaveCount(20);

    // 5. Магус (Laserllama, 10 columns)
    await page.locator('.split-list-column button.list-item-card', { hasText: /^МагусКлассы Laserllama/ }).first().click();
    await expect(page.locator('.statblock-card h2', { hasText: 'Магус' })).toBeVisible();
    await expect(page.locator('table.class-progression-table thead th')).toHaveCount(10);

    // 6. Плут -> Неофициальный подкласс
    await page.locator('.split-list-column button.list-item-card', { hasText: /^ПлутОфициальные классы/ }).first().click();
    await expect(page.locator('.statblock-card h2', { hasText: 'Плут' })).toBeVisible();
    await page.getByRole('tab', { name: /^Неофициальные\s/ }).click();
    const firstUnofficial = page.locator('button.class-subclass-chip').first();
    await expect(firstUnofficial).toBeVisible();
    await firstUnofficial.click();
    await expect(page.locator('.class-subclass-panel .class-source-tag.kind-unofficial')).toBeVisible();

    // Ctrl+K cross-class search #1: "Второе дыхание" -> Воин
    await page.keyboard.press('Control+KeyK');
    const searchInput = page.locator('input[placeholder*="Быстрый поиск"]');
    await expect(searchInput).toBeVisible();
    await searchInput.fill('Второе дыхание');
    const secondWind = page.locator('.modal-dialog button.list-item-card', { hasText: 'Второе дыхание' }).filter({ hasText: 'Воин •' }).first();
    await expect(secondWind).toBeVisible();
    await secondWind.click();
    await expect(page.locator('.statblock-card h2', { hasText: 'Воин' })).toBeVisible();
    await expect(page.locator('article.class-feature-card', { hasText: 'Второе дыхание' }).first()).toHaveClass(/class-feature-highlight/);

    // Ctrl+K cross-class search #2: "Таинственные воззвания" -> Колдун
    await page.keyboard.press('Control+KeyK');
    await searchInput.fill('Таинственные воззвания');
    const invocations = page.locator('.modal-dialog button.list-item-card', { hasText: 'Таинственные воззвания' }).filter({ hasText: 'Колдун •' }).first();
    await expect(invocations).toBeVisible();
    await invocations.click();
    await expect(page.locator('.statblock-card h2', { hasText: 'Колдун' })).toBeVisible();
    await expect(page.locator('article.class-feature-card', { hasText: 'Таинственные воззвания' }).first()).toHaveClass(/class-feature-highlight/);

    // Ctrl+K cross-class search #3: "Скрытая атака" -> Плут
    await page.keyboard.press('Control+KeyK');
    await searchInput.fill('Скрытая атака');
    const sneak = page.locator('.modal-dialog button.list-item-card', { hasText: 'Скрытая атака' }).filter({ hasText: 'Плут •' }).first();
    await expect(sneak).toBeVisible();
    await sneak.click();
    await expect(page.locator('.statblock-card h2', { hasText: 'Плут' })).toBeVisible();
    await expect(page.locator('article.class-feature-card', { hasText: 'Скрытая атака' }).first()).toHaveClass(/class-feature-highlight/);

    expect(consoleErrors).toEqual([]);
  });
});
