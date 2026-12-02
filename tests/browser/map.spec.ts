import { expect, test } from '@playwright/test';
import { startMatch } from './start-match';

test('choose a position on the original map and play both entrances', async ({page}) => {
  await page.goto('/');
  const intro=page.getByRole('dialog',{name:'Defend the ship'});
  const position=intro.getByLabel('Starting position');
  await expect(position).toHaveValue('red');
  await expect(position.locator('option')).toHaveCount(13);
  const map=intro.locator('#setup-map');
  const box=(await map.boundingBox())!;
  // Blue's build pad is north of center in the native 12,288-unit map.
  await map.click({position:{x:box.width*.5,y:box.height*.21}});
  await expect(position).toHaveValue('blue');
  await intro.getByRole('button',{name:'Start match'}).click();
  await expect(page.locator('#position-name')).toHaveText('Blue Lane');
  await expect(page.locator('#gold')).toHaveText('100');
  await page.keyboard.press('1');
  await page.keyboard.press('Enter');
  await expect(page.locator('#gold')).toHaveText('95');
  await page.getByRole('button',{name:'Inspect wave 1, Wisp'}).click();
  await expect(page.getByRole('dialog')).toContainText('Wave size20');
  await page.getByRole('button',{name:'Return to match'}).click();
  await page.locator('#start-wave').click();
  await expect(page.locator('#phase-clock')).toHaveText('20 left');
});

test('the overhead camera rotates and tilts independently of zoom and still picks the same ground tile', async ({page}) => {
  await startMatch(page);
  const field=page.locator('#battle-canvas'), entry=page.locator('#entry-pin');
  const box=(await field.boundingBox())!;
  const sx=()=>entry.evaluate(node=>parseFloat(node.style.left));
  const sy=()=>entry.evaluate(node=>parseFloat(node.style.top));
  await expect(entry).toBeVisible();
  await expect.poll(sx).toBeCloseTo(box.width/2,0);
  const homeY=await sy();
  await field.hover();
  await page.keyboard.down('Shift');
  await page.mouse.wheel(0,120);
  await page.keyboard.up('Shift');
  await expect.poll(sx).toBeLessThan(box.width/2-25);
  const oneTurn=await sx();
  await page.getByRole('button',{name:'Rotate camera left'}).click();
  await expect.poll(sx).toBeCloseTo(box.width/2,0);
  await expect.poll(sy).toBeCloseTo(homeY,0);
  await field.dispatchEvent('wheel',{deltaY:50,deltaMode:0,shiftKey:true});
  await expect.poll(sx).toBeLessThan(box.width/2-5);
  expect(await sx()).toBeGreaterThan(oneTurn+5);
  await field.dispatchEvent('wheel',{deltaY:50,deltaMode:0,shiftKey:true});
  await expect.poll(sx).toBeCloseTo(oneTurn,0);
  await page.getByRole('button',{name:'Rotate camera left'}).click();

  await field.hover();
  await page.keyboard.down('Alt');
  await page.mouse.wheel(0,120);
  await page.keyboard.up('Alt');
  await page.getByRole('button',{name:'Tilt toward the horizon'}).click();
  await expect.poll(sy).toBeGreaterThan(homeY+8);
  const tiltedY=await sy();
  await page.getByRole('button',{name:'Zoom in',exact:true}).click();
  await expect.poll(sy).toBeLessThan(tiltedY-8);
  await page.getByRole('button',{name:'Fit lane in view'}).click();
  await expect.poll(sy).toBeCloseTo(homeY,0);

  for (let i=0;i<6;i++) await page.getByRole('button',{name:'Rotate camera right'}).click();
  await page.locator('#card-base').click();
  const scale=box.height/54;
  await field.click({position:{x:box.width/2-2.5*scale,y:box.height/2-4*scale}});
  await expect(page.locator('#gold')).toHaveText('145');
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Fit lane in view'}).click();
  await field.click({position:{x:box.width/2+4*scale,y:box.height/2-2.5*scale}});
  await expect(page.locator('#sell-action')).toBeVisible();
  await page.getByRole('button',{name:'View full map'}).click();
  await expect(page.locator('#ship-pin')).toBeVisible();
});
