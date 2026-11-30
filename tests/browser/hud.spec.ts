import { expect, test, type Page } from '@playwright/test';

async function expectBattlefieldLayout(page: Page) {
  const viewport = page.viewportSize()!;
  const field = (await page.locator('#battle-canvas').boundingBox())!;
  const dock = (await page.locator('.command').boundingBox())!;
  expect(field.x).toBe(0);
  expect(field.width).toBe(viewport.width);
  expect(field.height / viewport.height).toBeGreaterThan(.60);
  expect(field.y + field.height).toBeCloseTo(dock.y, 0);
  expect(dock.y + dock.height).toBeCloseTo(viewport.height, 0);
  expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]))
    .toEqual([viewport.width, viewport.height]);
}

test('the minimap pans the playing field and fits the lane without issuing a build order', async ({page}) => {
  await page.goto('/');
  await expect(page.locator('#loading')).toBeHidden({timeout: 30_000});
  await expectBattlefieldLayout(page);
  const entry = page.locator('#entry-pin');
  await expect(entry).toBeVisible();
  const entryX = () => entry.evaluate(node => parseFloat(node.style.left));
  const homeX = await entryX();
  const map = page.locator('#minimap');
  const rect = (await map.boundingBox())!;
  await page.locator('#card-base').click();
  await map.click({position: {x: rect.width * .6, y: rect.height * .25}});
  await expect.poll(entryX).toBeLessThan(homeX - 50);
  const movedX = await entryX();
  await map.press('ArrowDown');
  await expect.poll(entryX).toBeGreaterThan(movedX + 10);
  await map.press('Home');
  await expect.poll(entryX).toBeCloseTo(homeX, 0);
  await expect(page.locator('#detail-label')).toHaveText('Placing blueprint');
  await expect(page.locator('#gold')).toHaveText('150');
});

test.describe('compact HUD', () => {
  test.use({hasTouch: true, isMobile: true});

  test('map tools, wave details and the full catalog stay reachable on a phone', async ({page}) => {
    await page.goto('/');
    await expect(page.locator('#loading')).toBeHidden({timeout: 30_000});
    for (const width of [390, 320]) {
      await page.setViewportSize({width, height: 700});
      await expectBattlefieldLayout(page);
      await page.getByRole('button', {name: 'Map controls', exact: true}).tap();
      await page.getByRole('button', {name: 'Zoom in', exact: true}).tap();
      await page.getByRole('button', {name: 'Fit lane in view'}).tap();
      await page.getByRole('button', {name: 'Wave forecast'}).tap();
      await page.getByRole('button', {name: 'Inspect wave 5, Wind Rider'}).tap();
      await expect(page.getByRole('dialog')).toContainText('Wind Rider');
      await page.getByRole('button', {name: 'Return to match'}).tap();
      await page.getByRole('button', {name: /All 20 towers/}).tap();
      await expectBattlefieldLayout(page);
      await page.locator('#card-earth-fury').tap();
      await expect(page.locator('#detail-label')).toHaveText('Placing blueprint');
      await page.getByRole('button', {name: 'Cancel placement'}).tap();
    }
    await page.setViewportSize({width: 568, height: 320});
    await expectBattlefieldLayout(page);
    await page.locator('#card-base').tap();
    await expect(page.locator('#detail-label')).toHaveText('Placing blueprint');
  });
});
