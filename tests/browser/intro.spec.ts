import { expect, test } from '@playwright/test';
import { RACES } from '../../src/game/towers';

test('race selection waits for the player and a canceled restart returns to pause', async ({page}) => {
  await page.goto('/');
  const intro = page.getByRole('dialog', {name:'Defend the Gray Lane'});
  const start = intro.getByRole('button', {name:'Start match', exact:true});
  await expect(start).toBeEnabled({timeout:30_000});
  await expect(intro.getByRole('radio')).toHaveCount(Object.keys(RACES).length);
  const human = intro.getByRole('radio', {name:RACES.human.name});
  await expect(human).toBeChecked();
  await human.focus();
  await page.keyboard.press('ArrowRight');
  await expect(intro.getByRole('radio', {name:RACES.orc.name})).toBeChecked();
  await expect(intro.locator('#setup-towers')).toContainText('Grunt');
  await expect(intro.locator('#setup-towers')).toContainText('8 gold');
  for (const key of ['Escape','p','1','b']) await page.keyboard.press(key);
  // Let a full countdown second pass while the ready battlefield is behind the chooser.
  await page.waitForTimeout(1250);
  await expect(intro).toBeVisible();
  await expect(page.locator('#phase-clock')).toHaveText('1:30');
  await expect(page.locator('#field-hint')).toBeHidden();
  await start.click();
  await expect(page.locator('#builder-name')).toHaveText('Orc Peon');
  await expect(page.locator('#phase-clock')).not.toHaveText('1:30');

  await page.keyboard.press('p');
  const pause = page.getByRole('dialog', {name:'Match paused'});
  await pause.getByRole('button', {name:'Restart match'}).click();
  await expect(intro.getByRole('radio', {name:RACES.orc.name})).toBeChecked();
  await intro.getByRole('radio', {name:RACES.galaxy.name}).check();
  await page.keyboard.press('Escape');
  await expect(pause).toBeVisible();
  await pause.getByRole('button', {name:'Resume match'}).click();
  await expect(page.locator('#builder-name')).toHaveText('Orc Peon');
});

test.describe('phone intro', () => {
  test.use({hasTouch:true, isMobile:true, viewport:{width:320,height:568}});

  test('the last race and the start button are reachable on a small screen', async ({page}) => {
    await page.goto('/');
    const intro = page.getByRole('dialog', {name:'Defend the Gray Lane'});
    await intro.getByRole('radio', {name:RACES.galaxy.name}).tap();
    await expect(intro.locator('#setup-race-name')).toHaveText('Galaxy');
    const start = intro.getByRole('button', {name:'Start match', exact:true});
    const bounds = (await start.boundingBox())!;
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(568);
    expect(await intro.evaluate(node => node.scrollWidth)).toBeLessThanOrEqual(320);
    await start.tap({timeout:30_000});
    await expect(page.locator('#builder-name')).toHaveText('Nebula');
    await expect(page.locator('#catalog .blueprint')).toHaveCount(RACES.galaxy.catalog.length);
  });
});
