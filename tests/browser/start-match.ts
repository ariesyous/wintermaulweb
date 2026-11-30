import { expect, type Page } from '@playwright/test';
import { RACES, type RaceId } from '../../src/game/towers';

export async function startMatch(page: Page, race: RaceId = 'human') {
  await page.goto('/');
  const intro = page.getByRole('dialog', {name:'Defend the Gray Lane'});
  await intro.getByRole('radio', {name:RACES[race].name, exact:true}).check();
  await intro.getByRole('button', {name:'Start match', exact:true}).click({timeout:30_000});
  await expect(intro).toBeHidden();
}
