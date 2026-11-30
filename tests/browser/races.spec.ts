import { expect, test } from '@playwright/test';
import { RACES, TOWERS } from '../../src/game/towers';
import { startMatch } from './start-match';

test('all Human blueprints are offered in the bottom panel with their full placement prices', async ({page}) => {
  await startMatch(page);
  const cards = page.locator('#catalog .blueprint');
  await expect(cards).toHaveCount(20);
  const ids = await cards.evaluateAll(items=>items.map(item=>item.id));
  expect(new Set(ids).size).toBe(20);
  const tray = await page.locator('.command-body').boundingBox();
  const last = await cards.last().boundingBox();
  expect(last!.y + last!.height).toBeLessThanOrEqual(tray!.y + tray!.height + 1);
  await expect(page.locator('#card-base')).toHaveAccessibleName(/Direct build/);
  await expect(page.locator('#card-knight')).toHaveAccessibleName(/Direct build/);
  await expect(page.locator('#card-arrow')).toHaveAccessibleName(/Via Base Tower/);
  await expect(page.locator('#card-lightning')).toHaveAccessibleName(/20 gold.*Via Base Tower → Arrow Tower/);
  await page.locator('#card-lightning').click();
  await expect(page.locator('#detail-path')).toHaveText('Base Tower → Arrow Tower → Lightning Tower · 20 gold total');
  await page.keyboard.press('Enter');
  await expect(page.locator('#gold')).toHaveText('130');
  await expect(page.locator('#focus-portrait')).toHaveAttribute('src',/lightning\.png/,{timeout:12_000});
});

test('the Orc Peon builds, upgrades and fights, and switching races protects a live match', async ({page}) => {
  const errors:string[] = [];
  page.on('pageerror',e=>errors.push(e.message));
  await startMatch(page,'orc');
  const picker = page.getByRole('button',{name:'Change race',exact:true});
  await expect(page.locator('#builder-name')).toHaveText('Orc Peon');
  await expect(page.locator('#detail-title')).toHaveText('Orc Peon');
  await expect(page.locator('#gold')).toHaveText('150');
  await expect(page.locator('#catalog .blueprint')).toHaveCount(9);
  await expect(page.locator('#card-base')).toHaveCount(0);
  await expect(page.locator('#card-orc-berserker')).toHaveAccessibleName(/100 gold.*Via Headhunter/);
  const portraits = page.locator('#catalog img, #builder-portrait');
  await expect.poll(()=>portraits.evaluateAll(items=>items.every(item=>(item as HTMLImageElement).naturalWidth>0))).toBe(true);
  await page.keyboard.press('b');
  await page.keyboard.press('w');
  await expect(page.locator('#detail-title')).toHaveText('Headhunter');
  await page.keyboard.press('Enter');
  await expect(page.locator('#gold')).toHaveText('100');
  await expect(page.locator('#card-orc-berserker')).toHaveAccessibleName(/50 gold upgrade/);
  await page.keyboard.press('z');
  await expect(page.locator('#gold')).toHaveText('50');
  await expect(page.locator('#focus-portrait')).toHaveAttribute('src',/orc-berserker\.png/);
  await page.getByRole('button',{name:'Start wave',exact:true}).click();
  await picker.click();
  const dialog = page.getByRole('dialog',{name:'Defend the Gray Lane'});
  await dialog.getByRole('radio',{name:'Human Town Hall'}).check();
  await expect(dialog).toContainText('Starting a new match replaces your current defense.');
  await dialog.getByRole('button',{name:'Keep playing'}).click();
  await expect(page.locator('#builder-name')).toHaveText('Orc Peon');
  await expect(page.locator('#gold')).toHaveText('50');
  await expect.poll(async()=>Number(await page.locator('#gold').innerText()),{timeout:25_000}).toBeGreaterThan(50);
  await picker.click();
  await expect(dialog.getByRole('radio',{name:'Orc Stronghold'})).toBeChecked();
  await dialog.getByRole('radio',{name:'Human Town Hall'}).check();
  await dialog.getByRole('button',{name:'Start new match'}).click();
  await expect(page.locator('#builder-name')).toHaveText('Human Builder');
  await expect(page.locator('#gold')).toHaveText('150');
  await expect(page.locator('#wave-number')).toHaveText('01');
  await expect(page.locator('#card-base')).toBeVisible();
  await expect(page.locator('#card-orc-grunt')).toHaveCount(0);
  for (const width of [390,320]) {
    await page.setViewportSize({width,height:844});
    await picker.scrollIntoViewIfNeeded();
    expect((await picker.boundingBox())!.y).toBeLessThan(250);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    await page.locator('#card-earth-fury').click();
    await expect(page.locator('#detail-title')).toHaveText('Earth-Fury');
    await page.keyboard.press('Escape');
  }
  expect(errors).toEqual([]);
});

for (const race of ['critters','gnoll','aviaries','outland','dwarves','goblins','forest-trolls','galaxy'] as const) {
  test(RACES[race].name + ' opens every map command and fights from a quick-build slot', async ({page}) => {
    const faction = RACES[race];
    const errors: string[] = [];
    page.on('pageerror',err => errors.push(err.message));
    await startMatch(page,race);
    await expect(page.locator('#builder-name')).toHaveText(faction.builderName);
    const cards = page.locator('#catalog .blueprint');
    await expect(cards).toHaveCount(faction.catalog.length);
    expect(await cards.evaluateAll(items => items.map(el => el.getAttribute('data-kind')))).toEqual(faction.catalog);
    const images = page.locator('#builder-portrait, #catalog img');
    await expect.poll(() => images.evaluateAll(items => items.every(el => (el as HTMLImageElement).naturalWidth > 0))).toBe(true);

    await page.keyboard.press('b');
    for (const id of faction.direct) {
      const tower = TOWERS[id];
      await expect(page.locator('#card-'+id)).toHaveAccessibleName(tower.name+', '+tower.cost+' gold blueprint, Direct build');
      await page.keyboard.press(tower.hotkey.toLowerCase());
      await expect(page.locator('#detail-title')).toHaveText(tower.name);
      await expect(page.locator('#detail-label')).toHaveText('Placing blueprint');
      await page.keyboard.press('b');
    }
    if (race === 'outland' || race === 'dwarves') {
      const dwarven=race==='dwarves', upgraded=TOWERS[dwarven ? 'dwarf-golden-hunter' : 'outland-nether-drake'];
      const base=TOWERS[dwarven ? 'dwarf-hunter' : 'outland-hatchling'];
      const total=base.cost+upgraded.cost, card=page.locator('#card-'+upgraded.id);
      await expect(card).toHaveAccessibleName(new RegExp(total+' gold blueprint, Via '+base.name));
      await card.click();
      await expect(page.locator('#detail-path')).toHaveText(base.name+' → '+upgraded.name+' · '+total+' gold total');
      await page.keyboard.press('b');
      await page.keyboard.press(base.hotkey.toLowerCase());
      await page.keyboard.press('Enter');
      await expect(card).toHaveAccessibleName(upgraded.name+', '+upgraded.cost+' gold upgrade',{timeout:12_000});
      await page.keyboard.press(upgraded.hotkey.toLowerCase());
      await expect(page.locator('#detail-title')).toHaveText(upgraded.name);
      await expect(page.locator('#toast')).toHaveText('You need more gold for this upgrade.');
      await expect(page.locator('#gold')).toHaveText('100');
      await page.locator('#sell-action').click();
      await expect(page.locator('#gold')).toHaveText('150');
    }
    if (race === 'galaxy') {
      for (const id of ['galaxy-bear','galaxy-crow'] as const) {
        const form = TOWERS[id], card = page.locator('#card-'+id);
        await expect(card).toHaveAccessibleName(form.name+', 100 gold blueprint, Via Druid');
        await card.click();
        await expect(page.locator('#detail-path')).toHaveText('Druid → '+form.name+' · 100 gold total');
        await page.keyboard.press('b');
        await page.keyboard.press('e');
        await page.keyboard.press('Enter');
        await expect(card).toHaveAccessibleName(form.name+', 0 gold upgrade',{timeout:12_000});
        await page.keyboard.press(form.hotkey.toLowerCase());
        await expect(page.locator('#focus-portrait')).toHaveAttribute('src',new RegExp(id+'\\.png$'));
        await expect(page.locator('#detail-label')).toHaveText('Selected tower',{timeout:12_000});
        await expect(page.locator('#gold')).toHaveText('50');
        await page.locator('#sell-action').click();
        await expect(page.locator('#gold')).toHaveText('150');
        await page.keyboard.press('b');
      }
    }
    await page.keyboard.press('Escape');
    await page.locator('#wave-4').click();
    const airDefense = {critters:'Frog',gnoll:'Gnoll Brute',aviaries:'Gargoyle',outland:'Hatchlings',dwarves:'Flying Dwarf',goblins:'Sappers',
      'forest-trolls':'Shadow Priest',galaxy:'Crow'};
    await expect(page.getByRole('dialog')).toContainText(airDefense[race]);
    await page.getByRole('button',{name:'Return to match'}).click();
    const slot = race === 'goblins' || race === 'galaxy' ? 2 : 3;
    await page.keyboard.press(String(slot));
    for (const key of ['ArrowLeft','ArrowLeft','ArrowUp','ArrowUp','ArrowUp','ArrowUp']) await page.keyboard.press(key);
    await page.keyboard.press('Enter');
    const id = faction.quick[slot-1];
    const gold = 150 - TOWERS[id].cost;
    await expect(page.locator('#gold')).toHaveText(String(gold));
    await expect(page.locator('#focus-portrait')).toHaveAttribute('src',new RegExp(id+'\\.png$'));
    await expect(page.locator('#detail-label')).toHaveText('Selected tower',{timeout:12_000});
    if (race === 'outland') {
      const autocast = page.getByRole('button',{name:/Bloodlust autocast/});
      await expect(autocast).toHaveAttribute('aria-pressed','true');
      await autocast.click();
      await expect(autocast).toHaveAttribute('aria-pressed','false');
      await autocast.click();
      await expect(autocast).toHaveAttribute('aria-pressed','true');
    }
    await page.getByRole('button',{name:'Change game speed'}).click({clickCount:2});
    await page.getByRole('button',{name:'Start wave',exact:true}).click();
    await expect.poll(() => page.locator('#gold').innerText().then(Number),{timeout:25_000}).toBeGreaterThan(gold);
    await page.getByRole('button',{name:'Change race',exact:true}).click();
    await page.getByRole('radio',{name:race === 'critters' ? RACES.gnoll.name : RACES.critters.name}).check();
    await page.getByRole('button',{name:'Keep playing'}).click();
    await expect(page.locator('#builder-name')).toHaveText(faction.builderName);
    expect(errors).toEqual([]);
  });
}
