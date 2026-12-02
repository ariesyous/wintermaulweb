import { expect, test, type Page } from '@playwright/test';
import { startMatch } from './start-match';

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
  await startMatch(page);
  await expectBattlefieldLayout(page);
  const entry = page.locator('#entry-pin');
  await expect(entry).toBeVisible();
  const entryX = () => entry.evaluate(node => parseFloat(node.style.left));
  const entryY = () => entry.evaluate(node => parseFloat(node.style.top));
  const homeX = await entryX();
  const map = page.locator('#minimap');
  const rect = (await map.boundingBox())!;
  // During preparation only the builder changes the minimap after a ground order.
  const mapImage = () => map.evaluate(canvas => (canvas as HTMLCanvasElement).toDataURL());
  const beforeOrder = await mapImage();
  const field = page.locator('#battle-canvas');
  const size = (await field.boundingBox())!;
  await field.click({button:'right',position:{x:size.width*.62,y:size.height*.55}});
  await expect.poll(async () => (await mapImage()) !== beforeOrder).toBe(true);
  await expect(page.locator('#toast')).toBeHidden();
  await page.locator('#card-base').click();
  await map.click({position: {x: rect.width * .6, y: rect.height * .25}});
  await expect.poll(entryX).toBeLessThan(homeX - 50);
  const movedX = await entryX(), movedY = await entryY();
  await map.press('ArrowDown');
  await expect.poll(entryY).toBeLessThan(movedY - 10);
  await expect.poll(entryX).toBeGreaterThan(movedX + 10);
  await map.press('Home');
  await expect.poll(entryX).toBeCloseTo(homeX, 0);
  await expect(page.locator('#detail-label')).toHaveText('Placing blueprint');
  await expect(page.locator('#gold')).toHaveText('150');
});

test.describe('compact HUD', () => {
  test.use({hasTouch: true, isMobile: true});

  test('map tools, wave details and the full catalog stay reachable on a phone', async ({page}) => {
    await startMatch(page);
    for (const width of [390, 320]) {
      await page.setViewportSize({width, height: 700});
      await expectBattlefieldLayout(page);
      await page.getByRole('button', {name: 'Map controls', exact: true}).tap();
      await page.getByRole('button', {name: 'Zoom in', exact: true}).tap();
      await page.getByRole('button', {name: 'Rotate camera right'}).tap();
      await page.getByRole('button', {name: 'Tilt toward the horizon'}).tap();
      await page.getByRole('button', {name: 'Fit lane in view'}).tap();
      await page.getByRole('button', {name: 'Wave forecast'}).tap();
      await page.getByRole('button', {name: 'Inspect wave 5, Wind Rider'}).tap();
      await expect(page.getByRole('dialog')).toContainText('Wind Rider');
      await page.getByRole('button', {name: 'Return to match'}).tap();
      await expect(page.locator('#catalog .blueprint')).toHaveCount(20);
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
