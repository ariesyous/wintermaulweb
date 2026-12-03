import { expect, test, type Page } from '@playwright/test';

async function buildTower(page: Page, slot: string) {
  await page.locator('#battle-canvas').focus();
  await page.keyboard.press(slot);
  await page.keyboard.press('Enter');
}

for (const fill of [false,true]) test(fill ? 'two friends fill all 13 lanes over WebRTC' :
  'two independent browsers share a ship, command their own lanes, and play with bots over WebRTC', async ({page:host,playwright,baseURL}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  host.on('pageerror',e => errors.push(e.message));
  const guestBrowser = await playwright.chromium.launch({args:['--enable-unsafe-swiftshader']});
  const guestContext = await guestBrowser.newContext({viewport:{width:1200,height:780}});
  const guest = await guestContext.newPage();
  guest.on('pageerror',e => errors.push(e.message));
  try {
    await host.goto(baseURL!);
    await expect(host.locator('#setup-start')).toBeEnabled({timeout:30_000});
    await host.getByLabel('Starting position').selectOption('gray');
    await host.getByLabel('Play mode').selectOption('host');
    await host.getByLabel('Bot teammates').selectOption('2');
    const roomService = process.env.WINTERMAUL_ROOM_SERVICE === '1';
    if (!roomService) await host.getByRole('button',{name:'Use direct invite'}).click();
    await expect(host.locator('#room-share')).toHaveValue(roomService ? /#room=wm432-/ : /#offer=/,{timeout:30_000});
    await guest.goto(await host.locator('#room-share').inputValue());
    if (!roomService) {
      await expect(guest.locator('#room-share')).toHaveValue(/^WM1\./,{timeout:30_000});
      await host.getByLabel('Friend’s reply').fill(await guest.locator('#room-share').inputValue());
      await host.getByRole('button',{name:'Connect friend'}).click();
    }
    const guestPosition = guest.getByLabel('Starting position');
    await expect(guestPosition.locator('option[value="gray"]')).toHaveJSProperty('disabled',true,{timeout:20_000});
    await guestPosition.selectOption('blue');
    await guest.getByRole('radio',{name:'Orc Stronghold'}).check();
    await guest.getByRole('button',{name:'Ready to play'}).click();
    if (fill) {
      await expect(host.locator('#setup-start')).toBeEnabled();
      await host.getByLabel('Bot teammates').selectOption('fill');
      await expect(guest.getByLabel('Bot teammates')).toHaveValue('fill');
      await expect(guest.locator('#setup-team')).toContainText('11 bots · all 13 lanes defended');
      await expect(host.locator('#setup-start')).toBeDisabled();
      await guest.getByRole('button',{name:'Ready to play'}).click();
    }
    await expect(host.locator('#setup-team')).toContainText('Friend · Blue (Orc)');
    await host.getByRole('button',{name:'Start co-op match'}).click();
    await expect(host.locator('#position-name')).toHaveText('Gray Lane');
    await expect(guest.locator('#position-name')).toHaveText('Blue Lane');
    await expect(guest.locator('#builder-name')).toHaveText('Orc Peon');
    await expect(guest.locator('#start-wave')).toBeDisabled();
    await buildTower(host,'1'); await buildTower(guest,fill ? '2' : '1');
    await expect(host.locator('#gold')).toHaveText('145');
    await expect(guest.locator('#gold')).toHaveText(fill ? '50' : '92');
    for (const page of [host,guest]) {
      await page.locator('#team-hud summary').click();
      await expect(page.locator('#team-members button')).toHaveCount(fill ? 13 : 4);
      if (fill) {
        await expect(page.locator('#team-members button').filter({hasText:'Bot ·'})).toHaveCount(11);
        await expect(page.locator('#team-members [data-player="12"]')).toHaveAttribute('data-towers',/^[1-9]/);
      }
      await expect(page.locator('#team-members [data-player="0"]')).toHaveAttribute('data-towers','1');
      await expect(page.locator('#team-members [data-player="1"]')).toHaveAttribute('data-towers','1');
      await expect(page.locator('#team-members [data-player="2"]')).toHaveAttribute('data-towers',/^[1-9]/);
      await expect(page.locator('#team-members [data-player="3"]')).toHaveAttribute('data-towers',/^[1-9]/);
    }
    if (fill) {
      await guest.getByRole('button',{name:'Berserker, 50 gold upgrade',exact:true}).click();
      await expect(guest.locator('#gold')).toHaveText('0');
      await expect(host.locator('#team-members [data-player="1"]')).toContainText('Blue · 0 gold · 1 tower');
      await host.getByRole('button',{name:'Inspect wave 1, Wisp'}).click();
      await expect(host.getByRole('dialog')).toContainText('Wave size250');
      await host.getByRole('button',{name:'Return to match'}).click();
    }
    await host.locator('#start-wave').click();
    await expect(guest.locator('#phase-name')).toHaveText('In combat');
    await host.locator('#speed-button').click(); await host.locator('#speed-button').click();
    await expect(guest.locator('#speed-button')).toContainText('4×');
    if (fill) {
      await expect.poll(async () => parseInt(await guest.locator('#phase-clock').innerText()),{timeout:40_000}).toBeLessThan(250);
    } else {
      await expect.poll(async () => Number(await guest.locator('#lives').innerText()),{timeout:55_000}).toBeLessThan(100);
    }
    await host.locator('#pause-button').click();
    await expect(guest.locator('#phase-name')).toHaveText('Host paused');
    await expect(guest.locator('#lives')).toHaveText(await host.locator('#lives').innerText());
    await expect(guest.locator('#phase-clock')).toHaveText(await host.locator('#phase-clock').innerText());
    await host.getByRole('dialog',{name:'Match paused'}).getByRole('button',{name:'Resume match'}).click();
    await guest.close();
    await expect(host.getByRole('dialog',{name:'Teammate disconnected'})).toBeVisible({timeout:20_000});
    await host.getByRole('button',{name:'Continue with a bot'}).click();
    await expect(host.locator('#team-members [data-player="1"]')).toContainText('Bot · Blue');
    if (fill) await expect(host.locator('#team-members button').filter({hasText:'Bot ·'})).toHaveCount(12);
    expect(errors).toEqual([]);
  } finally { await guestBrowser.close(); }
});

test('solo can switch from one bot to filling all 13 lanes', async ({page,baseURL}) => {
  await page.goto(baseURL!);
  await page.getByLabel('Bot teammates').selectOption('1');
  await expect(page.locator('#setup-team')).toContainText('Bot · Gray');
  await page.getByLabel('Bot teammates').selectOption('fill');
  await expect(page.locator('#setup-team')).toContainText('12 bots · all 13 lanes defended');
  await page.getByRole('button',{name:'Start match',exact:true}).click();
  await page.locator('#team-hud summary').click();
  await expect(page.locator('#team-members button')).toHaveCount(13);
  await expect(page.locator('#team-members button').filter({hasText:'Bot ·'})).toHaveCount(12);
  await expect(page.locator('#team-members [data-player="1"]')).toContainText('Bot · Gray');
  await expect(page.locator('#team-members [data-player="1"]')).toHaveAttribute('data-towers',/^[1-9]/);
});
