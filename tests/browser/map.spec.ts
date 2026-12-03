import { expect, test } from '@playwright/test';
import { startMatch } from './start-match';
import { projectGray } from './gray-camera';
import { lanes } from '../../src/game/map';

test('Gray shows both ground squares without floating numbers on desktop and phone',async ({page}) => {
  await startMatch(page);
  await page.keyboard.press('r');
  await expect(page.locator('#route-button')).toHaveAttribute('aria-pressed','false');
  const field = page.locator('#battle-canvas');
  for (const viewport of [{width:1200,height:780},{width:390,height:740}]) {
    await page.setViewportSize(viewport);
    await expect(page.getByRole('region',{name:'Battlefield'}).getByText(/^[12]$/)).toHaveCount(0);
    const box = (await field.boundingBox())!;
    const edges = lanes.gray.waypoints.flatMap(({bounds,center}) =>
      [bounds.minX,bounds.maxX].map(x => projectGray(box,{x,z:center.z},.072)));
    // Sample opposite edges of each checkpoint directly from a rendered frame.
    await expect.poll(() => field.evaluate(async (canvas: HTMLCanvasElement, points) => {
      await new Promise(requestAnimationFrame);
      const ctx = new OffscreenCanvas(canvas.clientWidth,canvas.clientHeight).getContext('2d')!;
      ctx.drawImage(canvas,0,0,canvas.clientWidth,canvas.clientHeight);
      return points.every(({x,y}) => {
        const pixels = ctx.getImageData(Math.round(x)-2,Math.round(y)-2,5,5).data;
        return pixels.some((red,i) => i%4 === 0 && red > 190 && pixels[i+1] > 145 && red-pixels[i+2] > 65);
      });
    },edges)).toBe(true);
  }
});

test('Red enters from the right and Teal from the left in the starting view',async ({page}) => {
  for (const lane of ['red','teal'] as const) {
    await startMatch(page,'human',lane);
    const entry = page.locator('#entry-pin');
    const field = page.locator('#battle-canvas');
    for (const size of [{width:390,height:740},{width:1200,height:780}]) {
      await page.setViewportSize(size);
      const box = (await field.boundingBox())!;
      await expect(entry).toBeVisible();
      const horizontal = () => entry.evaluate(el => parseFloat(el.style.left));
      if (lane === 'red') await expect.poll(horizontal).toBeGreaterThan(box.width*.65);
      else await expect.poll(horizontal).toBeLessThan(box.width*.35);
    }
    if (lane === 'red') {
      await page.getByRole('button',{name:'View full map'}).click();
      const height = (await field.boundingBox())!.height;
      await expect.poll(() => entry.evaluate(el => parseFloat(el.style.top))).toBeLessThan(height*.25);
      await expect.poll(() => page.locator('#ship-pin').evaluate(el => parseFloat(el.style.top))).toBeGreaterThan(height*.75);
    }
  }
});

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
  const field = (await page.locator('#battle-canvas').boundingBox())!;
  await expect.poll(() => page.locator('#entry-pin').evaluate(el => parseFloat(el.style.top))).toBeLessThan(field.height*.25);
  await page.keyboard.press('1');
  await page.keyboard.press('Enter');
  await expect(page.locator('#gold')).toHaveText('95');
  await page.getByRole('button',{name:'Inspect wave 1, Wisp'}).click();
  await expect(page.getByRole('dialog')).toContainText('Wave size20');
  await page.getByRole('button',{name:'Return to match'}).click();
  await page.locator('#start-wave').click();
  await expect(page.locator('#phase-clock')).toHaveText('20 left');
});

test('the north-up camera rotates, tilts and zooms, then restores the home view and ground picking', async ({page}) => {
  await startMatch(page);
  const field=page.locator('#battle-canvas'), entry=page.locator('#entry-pin');
  const box=(await field.boundingBox())!;
  const sx=()=>entry.evaluate(node=>parseFloat(node.style.left));
  const sy=()=>entry.evaluate(node=>parseFloat(node.style.top));
  await expect(entry).toBeVisible();
  const expected = projectGray(box,lanes.gray.routes[0][0].center,1.7);
  const homeX=expected.x, homeY=expected.y;
  expect(homeX).toBeCloseTo(box.width/2,0);
  expect(homeY).toBeLessThan(box.height/4);
  await expect.poll(sx).toBeCloseTo(homeX,0);
  await expect.poll(sy).toBeCloseTo(homeY,0);
  await field.hover();
  await page.keyboard.down('Shift');
  await page.mouse.wheel(0,120);
  await page.keyboard.up('Shift');
  await expect.poll(sx).toBeLessThan(homeX-25);
  const oneTurn=await sx();
  await page.getByRole('button',{name:'Rotate camera left'}).click();
  await expect.poll(sx).toBeCloseTo(homeX,0);
  await expect.poll(sy).toBeCloseTo(homeY,0);
  await field.dispatchEvent('wheel',{deltaY:50,deltaMode:0,shiftKey:true});
  await expect.poll(sx).toBeLessThan(homeX-5);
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
  const tile={x:4,z:0};
  await field.click({position:projectGray(box,tile,0,1,6)});
  await expect(page.locator('#gold')).toHaveText('145');
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Fit lane in view'}).click();
  await field.click({position:projectGray(box,tile,1.1)});
  await expect(page.locator('#sell-action')).toBeVisible();
  await page.getByRole('button',{name:'View full map'}).click();
  await expect(page.locator('#ship-pin')).toBeVisible();
});
