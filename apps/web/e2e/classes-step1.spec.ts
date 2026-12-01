import { expect, test } from '@playwright/test';

test.describe('Step 1: Classes UI & Ctrl+K feature search', () => {
  test('Ctrl+K search for "скрытая атака" opens Rogue and highlights feature, and Magus renders 10-col table', async ({
    page
  }) => {
    await page.goto('/');
    await expect(page.locator('body')).toBeVisible();

    // Open Ctrl+K global search
    await page.keyboard.press('Control+KeyK');
    const searchInput = page.locator('input[placeholder*="Быстрый поиск"]');
    await expect(searchInput).toBeVisible();
    await searchInput.fill('скрытая атака');

    // Expect "Скрытая атака" for Rogue level 1
    const sneakResult = page.locator('.modal-dialog button.list-item-card', {
      hasText: 'Скрытая атака'
    }).first();
    await expect(sneakResult).toBeVisible();
    await expect(sneakResult).toContainText('Плут');
    await expect(sneakResult).toContainText('1 ур.');

    // Click to jump directly to Rogue -> Sneak Attack
    await sneakResult.click();

    // Should open Mechanics -> Classes -> Rogue and highlight Sneak Attack
    await expect(page.locator('.statblock-card h2', { hasText: 'Плут' })).toBeVisible();
    const sneakCard = page.locator('article.class-feature-card', { hasText: 'Скрытая атака' }).first();
    await expect(sneakCard).toBeVisible();
    await expect(sneakCard).toHaveClass(/class-feature-highlight/);

    // Progression table has 20 rows and clickable features
    const progRows = page.locator('table.class-progression-table tbody tr');
    await expect(progRows).toHaveCount(20);
    await page.locator('button.class-table-feat-link', { hasText: 'Увёртливость' }).first().click();
    const evasionCard = page.locator('article.class-feature-card', { hasText: 'Увёртливость' }).first();
    await expect(evasionCard).toHaveClass(/class-feature-highlight/);

    // Subclass filter pills & Thief expansion
    await page.getByRole('tab', { name: /^Официальные\s/ }).click();
    const thiefChip = page.locator('button.class-subclass-chip', { hasText: 'Вор' }).first();
    await expect(thiefChip).toBeVisible();
    await thiefChip.click();
    await expect(page.locator('.class-subclass-panel-title', { hasText: 'Вор' })).toBeVisible();

    // Switch to Magus (Laserllama)
    await page.locator('.split-list-column button.list-item-card', { hasText: 'Магус' }).first().click();
    await expect(page.locator('.statblock-card h2', { hasText: 'Магус' })).toBeVisible();
    await expect(page.locator('.class-badge-laserllama')).toBeVisible();
    await expect(page.locator('table.class-progression-table thead th')).toHaveCount(10);
    await expect(page.locator('table.class-progression-table tbody tr')).toHaveCount(20);

    // Check no horizontal page overflow across all 3 themes
    for (const theme of ['cyberpunk', 'parchment', 'pony']) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t);
        document.body.setAttribute('data-theme', t);
      }, theme);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      expect(overflow).toBe(false);
    }
  });
});
