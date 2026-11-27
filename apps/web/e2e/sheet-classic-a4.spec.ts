import { expect, test } from '@playwright/test';

const API_BASE = process.env.E2E_API_URL || 'http://127.0.0.1:3001';
const DM_PASSWORD = process.env.DM_PASSWORD || 'qwerty';

function countPdfPages(pdfBuffer: Buffer): number {
  const latin1 = pdfBuffer.toString('latin1');
  const matches = latin1.match(/\/Type\s*\/Page\b(?!s)/g);
  return matches ? matches.length : 0;
}

function buildE2eLssFixture() {
  const longSpellText = Array.from(
    { length: 16 },
    (_, idx) =>
      `Абзац ${idx + 1}: Мощный магический вихрь накрывает область радиусом 20 футов. Каждое существо в области должно совершить спасбросок Ловкости, получая 8к6 урона огнём при провале или половину при успехе.`
  ).join('\n');

  const traitParagraphs = [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Боевой ресурс: ' },
        { type: 'resource', attrs: { id: 'res_e2e_sw' } },
        { type: 'text', text: ' Сл ' },
        { type: 'formula', attrs: { formula: '8+[PROF]+[WIS]' } }
      ]
    },
    ...Array.from({ length: 14 }, (_, i) => ({
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: `Умение ${i + 1}: Точный удар клинком наносит 1d8+4 урона и позволяет сделать шаг на 5 футов.`
        }
      ]
    }))
  ];

  return {
    jsonType: 'character',
    version: '2',
    edition: '2024',
    sheetEdition: '2024',
    spells: {
      mode: 'cards',
      prepared: ['custom_e2e_shield', 'custom_e2e_mega_fire'],
      book: [],
      granted: [],
      slotless: [],
      custom: [
        {
          id: 'custom_e2e_shield',
          name: 'Щит Оэрта',
          en: 'Shield of Oerth',
          level: 1,
          school: 'Ограждение',
          castingTime: '1 реакция',
          range: 'На себя',
          components: 'В, С',
          duration: '1 раунд',
          description: 'Невидимый барьер силы даёт +5 к КД до начала вашего следующего хода.'
        },
        {
          id: 'custom_e2e_mega_fire',
          name: 'Великий Огненный Шторм',
          en: 'Grand Fire Storm',
          level: 7,
          school: 'Воплощение',
          castingTime: '1 действие',
          range: '150 футов',
          components: 'В, С, М (щепотка пепла феникса)',
          duration: 'Концентрация, до 1 минуты',
          concentration: true,
          ritual: false,
          description: longSpellText,
          higherLevels: 'Урон увеличивается на 1к6 за каждую ячейку выше 7-й.'
        }
      ]
    },
    data: {
      name: { value: 'Тестовый Герой A4' },
      info: {
        charClass: { value: 'Воин' },
        charSubclass: { value: 'Мистический рыцарь' },
        level: { value: 5 },
        race: { value: 'Человек' },
        background: { value: 'Солдат' },
        experience: { value: 6500 },
        alignment: { value: 'Нейтрально-добрый' },
        size: { value: 'medium' }
      },
      stats: {
        str: { name: 'str', score: 18 },
        dex: { name: 'dex', score: 14 },
        con: { name: 'con', score: 16 },
        int: { name: 'int', score: 12 },
        wis: { name: 'wis', score: 14 },
        cha: { name: 'cha', score: 10 }
      },
      vitality: {
        'hp-current': { value: 44 },
        'hp-max': { value: 44 },
        'hp-temp': { value: 0 },
        ac: { value: '16' },
        speed: { value: '30' }
      },
      resources: {
        res_e2e_sw: {
          id: 'res_e2e_sw',
          name: 'Второе дыхание',
          current: 2,
          max: 2,
          isShortRest: true,
          isLongRest: true
        }
      },
      text: {
        traits: { size: 10, value: { data: { type: 'doc', content: traitParagraphs } } },
        attacks: {
          size: 11,
          value: {
            data: {
              type: 'doc',
              content: [
                { type: 'paragraph', content: [{ type: 'text', text: 'Длинный меч: 1d8+4 рубящего урона.' }] }
              ]
            }
          }
        },
        feats: {
          size: 11,
          value: {
            data: {
              type: 'doc',
              content: [
                { type: 'paragraph', content: [{ type: 'text', text: 'Бдительный: +5 к инициативе.' }] }
              ]
            }
          }
        }
      }
    }
  };
}

test.describe('Classic A4 LSS Sheet, TipTap NodeViews, Spell Cards 63x88mm & Mobile', () => {
  let createdSheetId: string | null = null;

  test.afterAll(async ({ request }) => {
    if (!createdSheetId) return;
    await request.post(`${API_BASE}/api/auth/dm-login`, {
      data: { password: DM_PASSWORD }
    });
    await request.delete(`${API_BASE}/api/sheets/${encodeURIComponent(createdSheetId)}`);
  });

  test('verifies 210mm A4 layout, is-auto-cols, TipTap ResourceNode, 4-page & 5+-page PDF with 63x88mm cards, and 390x844 Android view', async ({
    page
  }) => {
    // 1. Authenticate as DM in browser context and seed an E2E sheet via API
    await page.goto('/#sheet');
    const loginStatus = await page.evaluate(async (pwd) => {
      const res = await fetch('/api/auth/dm-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ password: pwd })
      });
      return res.status;
    }, DM_PASSWORD);
    expect(loginStatus).toBe(200);

    // Ensure at least one account exists or get first accountId to own the E2E sheet
    const ownerAccountId = await page.evaluate(async () => {
      const res = await fetch('/api/accounts', { credentials: 'include' });
      const data = await res.json();
      const first = Array.isArray(data.accounts) ? data.accounts[0] : null;
      if (first?.id) return first.id as string;
      const createRes = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'create',
          username: 'e2e_hero',
          displayName: 'E2E Герой',
          password: 'e2e_password_123'
        })
      });
      const created = await createRes.json();
      return (created.account?.id ?? created.accounts?.[0]?.id) as string;
    });
    expect(ownerAccountId).toBeTruthy();

    const fixture = buildE2eLssFixture();
    createdSheetId = await page.evaluate(
      async ({ accId, lss }) => {
        const res = await fetch('/api/sheets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            accountId: accId,
            isActiveForAccount: true,
            lss
          })
        });
        const data = await res.json();
        return data.sheet?.id as string;
      },
      { accId: ownerAccountId, lss: fixture }
    );
    expect(createdSheetId).toBeTruthy();

    // Point localStorage directly at our newly created sheet + classic mode
    await page.evaluate((sid) => {
      localStorage.setItem('greyhawk_last_sheet_id', sid);
      localStorage.setItem('greyhawk_sheet_view_mode', 'classic');
    }, createdSheetId);

    await page.reload();
    const page1 = page.locator('.lss-classic-page[data-page="1"]');
    await expect(page1).toBeVisible();

    // 2. Verify exact 210mm x 297mm dimensions on desktop
    const p1Box = await page1.boundingBox();
    expect(p1Box).not.toBeNull();
    expect(p1Box!.width).toBeGreaterThanOrEqual(790);
    expect(p1Box!.width).toBeLessThanOrEqual(798);
    expect(p1Box!.height).toBeGreaterThanOrEqual(1118);
    expect(p1Box!.height).toBeLessThanOrEqual(1127);

    // 3. Verify 2-column Traits has is-auto-cols active
    const traitsSurface = page.locator('.lss-p1-traits-box .lss-text-surface.is-2col');
    await expect(traitsSurface).toBeVisible();
    await expect(traitsSurface).toHaveClass(/is-auto-cols/);

    // 4. Verify TipTap ResourceNode renders single-line and -/+ updates count without losing node
    const resBadge = page.locator('.lss-inline-res[data-res-id="res_e2e_sw"]').first();
    await expect(resBadge).toBeVisible();
    await expect(resBadge).toContainText('Второе дыхание');
    await expect(resBadge).toContainText('2 / 2');

    const resWhiteSpace = await resBadge.evaluate((el) => getComputedStyle(el).whiteSpace);
    expect(resWhiteSpace).toBe('nowrap');

    await resBadge.locator('button[aria-label^="Уменьшить"]').click();
    await expect(resBadge).toContainText('1 / 2');

    // Type inline in TipTap feats block and verify font-size step up to 18px without frame break
    const featsWrap = page.locator('.lss-fbox[data-text-block="feats"]');
    const featsPlusBtn = featsWrap.locator('.lss-font-stepper button[title="Увеличить шрифт (+)"]');
    for (let i = 0; i < 7; i += 1) {
      await featsPlusBtn.click();
    }
    const featsFontSizeScreen = await featsWrap
      .locator('.lss-grid-paper .ProseMirror')
      .evaluate((el) => getComputedStyle(el).fontSize);
    expect(featsFontSizeScreen).toBe('18px');

    const featsRectScreen = await featsWrap.boundingBox();
    expect(featsRectScreen).not.toBeNull();
    expect(featsRectScreen!.x + featsRectScreen!.width).toBeLessThanOrEqual(p1Box!.x + p1Box!.width + 1);

    // 5. Verify @media print matches fontSize and produces 4-page PDF without spell cards
    await page.emulateMedia({ media: 'print' });
    const featsFontSizePrint = await featsWrap
      .locator('.lss-grid-paper .ProseMirror')
      .evaluate((el) => getComputedStyle(el).fontSize);
    expect(featsFontSizePrint).toBe('18px');

    const pdf4 = await page.pdf({ format: 'A4', printBackground: true });
    expect(countPdfPages(pdf4)).toBe(4);

    // 6. Enable Page 5+ Spell Cards (63x88mm), verify dimensions (~238x333px), 1/N split, and 5+ page PDF
    await page.emulateMedia({ media: 'screen' });
    const includeCardsCheckbox = page
      .locator('.lss-classic-page-bar input[type="checkbox"]')
      .first();
    await includeCardsCheckbox.check();

    const spellCard = page.locator('.lss-spellcard').first();
    await expect(spellCard).toBeVisible();
    const cardBox = await spellCard.boundingBox();
    expect(cardBox).not.toBeNull();
    // 63mm = 238.11px, 88mm = 332.60px at 96dpi
    expect(cardBox!.width).toBeGreaterThanOrEqual(235);
    expect(cardBox!.width).toBeLessThanOrEqual(242);
    expect(cardBox!.height).toBeGreaterThanOrEqual(329);
    expect(cardBox!.height).toBeLessThanOrEqual(336);

    // Verify long spell was split with 1/N and 2/N badges
    const partBadges = page.locator('.lss-spellcard .lss-sc-part');
    await expect(partBadges.first()).toContainText('1/');
    expect(await partBadges.count()).toBeGreaterThanOrEqual(2);

    await page.emulateMedia({ media: 'print' });
    const pdf5Plus = await page.pdf({ format: 'A4', printBackground: true });
    expect(countPdfPages(pdf5Plus)).toBeGreaterThanOrEqual(5);

    // 7. Verify Android 390x844 mobile viewport has zero horizontal overflow
    await page.emulateMedia({ media: 'screen' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const mobileOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth
    }));
    expect(mobileOverflow.scrollWidth).toBeLessThanOrEqual(mobileOverflow.innerWidth);
  });
});
