import { expect, test, type Page } from '@playwright/test';
import { startMatch } from './start-match';
import { projectGray } from './gray-camera';

async function openLane(page: Page) {
  await startMatch(page);
  await expect(page.locator('#gold')).toHaveText('150');
  await expect(page.locator('#lives')).toHaveText('100');
}

async function fastPlay(page: Page) {
  const speed = page.getByRole('button',{name:'Change game speed'});
  await speed.click();
  await speed.click();
  await expect(speed).toContainText('4×');
}

async function placeAt(page: Page, key: string, x: number, z: number) {
  await page.keyboard.press('Escape');
  await page.keyboard.press(key);
  for (let i=0;i<Math.abs(x-3);i++) await page.keyboard.press(x>3?'ArrowRight':'ArrowLeft');
  for (let i=0;i<Math.abs(z);i++) await page.keyboard.press(z>0?'ArrowUp':'ArrowDown');
  await page.keyboard.press('Enter');
}

test('inspect, build, upgrade, sell, lose two undefended waves, and restart', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  await openLane(page);
  await page.getByRole('button',{name:'Field guide'}).click();
  await expect(page.getByRole('dialog')).toContainText('Wind Riders');
  await page.getByText('All 35 waves',{exact:true}).click();
  await page.getByRole('button',{name:/35 · Archimonde/}).click();
  await expect(page.getByRole('dialog')).toContainText('392700');
  await expect(page.getByRole('dialog')).toContainText('9 · hero');
  await page.getByRole('button',{name:'Return to match'}).click();
  await page.locator('#wave-4').click();
  await expect(page.getByRole('dialog')).toContainText('345');
  await page.getByRole('button',{name:'Return to match'}).click();
  const field = page.locator('#battle-canvas');
  await page.locator('#card-base').click();
  await field.click();
  await expect(page.locator('#gold')).toHaveText('145');
  await expect(page.locator('#detail-label')).toHaveText('Selected tower',{timeout:8000});
  await page.locator('#card-arrow').click();
  await expect(page.locator('#gold')).toHaveText('140');
  await page.getByRole('button',{name:'Lightning Tower, 10 gold upgrade',exact:true}).click();
  await expect(page.locator('#gold')).toHaveText('130');
  await expect(page.locator('#detail-title')).toHaveText('Lightning Tower');
  await expect(page.locator('#detail-label')).toHaveText('Selected tower');
  await expect(page.locator('#gold')).toHaveText('130');
  await page.getByRole('button',{name:'Sell · 20'}).click();
  await expect(page.locator('#gold')).toHaveText('150');
  await field.click({button:'right'});
  await expect(page.getByRole('status')).not.toHaveText('Builder moving.');
  await fastPlay(page);
  await page.locator('#start-wave').click();
  await expect(page.locator('#wave-number')).toHaveText('02',{timeout:35_000});
  await expect(page.locator('#lives')).toHaveText('50');
  await expect(page.locator('#gold')).toHaveText('184');
  await page.locator('#start-wave').click();
  await expect(page.getByRole('dialog')).toContainText('Ship overrun',{timeout:35_000});
  await page.getByRole('button',{name:'View battlefield'}).click();
  await expect(page.locator('#catalog-title')).toHaveText('Ship overrun');
  await expect(page.locator('#catalog .blueprint')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Play again'})).toBeVisible();
  await field.click({button:'right'});
  await expect(page.getByRole('dialog')).toContainText('Ship overrun');
  await page.getByRole('dialog').getByRole('button',{name:'Play again'}).click();
  const intro = page.getByRole('dialog',{name:'Defend the ship'});
  await expect(intro.getByRole('radio',{name:'Human Town Hall'})).toBeChecked();
  await intro.getByRole('radio',{name:'Orc Stronghold'}).check();
  await intro.getByRole('button',{name:'Start match',exact:true}).click();
  await expect(page.locator('#builder-name')).toHaveText('Orc Peon');
  await expect(page.locator('#gold')).toHaveText('150');
  await expect(page.locator('#lives')).toHaveText('100');
  await expect(page.locator('#wave-number')).toHaveText('01');
  expect(errors).toEqual([]);
});

test('a Human defense advances past Wind Riders to the midgame forecast', async ({page}) => {
  await openLane(page);
  for (const x of [-4,0,4]) for (const z of [-14,-6,0,6,14]) {
    await placeAt(page,x===0?'4':'2',x,z);
  }
  await expect(page.locator('#gold')).toHaveText('0');
  await fastPlay(page);
  await expect(page.locator('#detail-label')).toHaveText('Selected tower',{timeout:30_000});
  const start = page.getByRole('button',{name:'Start wave',exact:true});
  if (await start.isVisible()) await start.click();
  await expect(page.locator('#wave-number')).toHaveText('06',{timeout:130_000});
  await expect(page.locator('#wave-list button')).toHaveCount(5);
  await expect(page.locator('#wave-list')).toContainText('Tauren Mystic');
  await expect(page.locator('#wave-list')).toContainText('champion');
  await expect(page.getByRole('dialog')).toBeHidden();
});

// Project a known build position through the initial orthographic camera so a
// real pointer hits the model. Playwright sends the browser's actual click pair.
async function towerPosition(page: Page,x: number,z: number,zoom=1) {
  const rect = (await page.locator('#battle-canvas').boundingBox())!;
  const p = projectGray(rect,{x,z},1.1,zoom);
  return {x:rect.x+p.x,y:rect.y+p.y};
}

test('double-click selects every visible matching tower and keeps group spending explicit', async ({page}) => {
  await openLane(page);
  for (const z of [-4,0,4]) for (const x of [-6,-3,0,3,6,9]) await placeAt(page,'1',x,z);
  await placeAt(page,'3',3,-10);
  await placeAt(page,'1',-9,16); // Outside the zoomed north-up view.
  await fastPlay(page);
  await expect(page.locator('#detail-label')).toHaveText('Selected tower',{timeout:40_000});
  await page.getByRole('button',{name:'Change game speed'}).click();
  await page.keyboard.press('Escape');
  for (let i=0;i<5;i++) await page.getByRole('button',{name:'Zoom in'}).click();
  const p = await towerPosition(page,-3,0,2.15);
  await page.mouse.dblclick(p.x,p.y);
  await expect(page.locator('#selected-group strong')).toHaveText('18 towers selected');
  await expect(page.locator('#upgrade-all')).toHaveText('Upgrade all 18 to Arrow Tower · 90 gold');
  await expect(page.locator('#upgrade-all')).toBeDisabled();
  await page.locator('#card-arrow').click({modifiers:['Shift']});
  await expect(page.locator('#toast')).toHaveText('You need more gold for this upgrade.');
  // Read the price in the same click so a wave bounty cannot change the balance between assertions.
  const spent = await page.locator('#card-arrow').evaluate(button => {
    const gold = document.getElementById('gold')!;
    const before = Number(gold.textContent);
    (button as HTMLButtonElement).click();
    return before-Number(gold.textContent);
  });
  expect(spent).toBe(5);
  await page.getByRole('button',{name:'Fit lane in view'}).click();
  await expect(page.locator('#selected-group strong')).toHaveText('18 towers selected');
  await page.locator('#sell-action').click();
  await expect(page.locator('#selected-group strong')).toHaveText('17 towers selected');
  const visible = await towerPosition(page,0,0);
  await page.keyboard.down('Control');
  await page.mouse.click(visible.x,visible.y);
  await page.keyboard.up('Control');
  await expect(page.locator('#selected-group strong')).toHaveText('18 towers selected');
  await page.keyboard.down('Shift');
  await page.mouse.click(visible.x,visible.y);
  await page.keyboard.up('Shift');
  await expect(page.locator('#selected-group strong')).toHaveText('17 towers selected');
  const a = await towerPosition(page,-6,-4), b = await towerPosition(page,-3,-4);
  await page.mouse.move(Math.min(a.x,b.x)-4,Math.min(a.y,b.y)-4);
  await page.mouse.down();
  await page.mouse.move(Math.max(a.x,b.x)+4,Math.max(a.y,b.y)+4,{steps:5});
  await page.mouse.up();
  const count = await page.locator('#selected-group strong').textContent();
  expect(parseInt(count!)).toBeGreaterThanOrEqual(2);
  expect(parseInt(count!)).toBeLessThan(17);
  await page.mouse.down({button:'middle'});
  await page.mouse.move(b.x+45,b.y+30,{steps:4});
  await page.mouse.up({button:'middle'});
  await expect(page.locator('#selected-group strong')).toHaveText(count!);
  await page.keyboard.press('b'); await page.keyboard.press('r');
  await expect(page.locator('#detail-title')).toHaveText('Phoenix Egg');
  await expect(page.locator('#detail-label')).toHaveText('Placing blueprint');
});
