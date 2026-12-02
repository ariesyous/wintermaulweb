import { expect, test, type Page } from '@playwright/test';

async function buildFirst(page: Page) {
  await page.locator('#battle-canvas').focus();
  await page.keyboard.press('1');
  await page.keyboard.press('Enter');
}

test('two independent browsers share a ship, command their own lanes, and play with bots over WebRTC', async ({page:host,playwright,baseURL}) => {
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
    await expect(host.locator('#setup-team')).toContainText('Friend · Blue (Orc)');
    await host.getByRole('button',{name:'Start co-op match'}).click();
    await expect(host.locator('#position-name')).toHaveText('Gray Lane');
    await expect(guest.locator('#position-name')).toHaveText('Blue Lane');
    await expect(guest.locator('#builder-name')).toHaveText('Orc Peon');
    await expect(guest.locator('#start-wave')).toBeDisabled();
    await buildFirst(host); await buildFirst(guest);
    await expect(host.locator('#gold')).toHaveText('145');
    await expect(guest.locator('#gold')).toHaveText('92');
    for (const page of [host,guest]) {
      await page.locator('#team-hud summary').click();
      await expect(page.locator('#team-members button')).toHaveCount(4);
      await expect(page.locator('#team-members [data-player="0"]')).toHaveAttribute('data-towers','1');
      await expect(page.locator('#team-members [data-player="1"]')).toHaveAttribute('data-towers','1');
      await expect(page.locator('#team-members [data-player="2"]')).toHaveAttribute('data-towers',/^[1-9]/);
      await expect(page.locator('#team-members [data-player="3"]')).toHaveAttribute('data-towers',/^[1-9]/);
    }
    await host.locator('#start-wave').click();
    await expect(guest.locator('#phase-name')).toHaveText('In combat');
    await host.locator('#speed-button').click(); await host.locator('#speed-button').click();
    await expect(guest.locator('#speed-button')).toContainText('4×');
    await expect.poll(async () => Number(await guest.locator('#lives').innerText()),{timeout:55_000}).toBeLessThan(100);
    await host.locator('#pause-button').click();
    await expect(guest.locator('#phase-name')).toHaveText('Host paused');
    await expect(guest.locator('#lives')).toHaveText(await host.locator('#lives').innerText());
    await expect(guest.locator('#phase-clock')).toHaveText(await host.locator('#phase-clock').innerText());
    await host.getByRole('dialog',{name:'Match paused'}).getByRole('button',{name:'Resume match'}).click();
    await guest.close();
    await expect(host.getByRole('dialog',{name:'Teammate disconnected'})).toBeVisible({timeout:20_000});
    await host.getByRole('button',{name:'Continue with a bot'}).click();
    await expect(host.locator('#team-members [data-player="1"]')).toContainText('Bot · Blue');
    expect(errors).toEqual([]);
  } finally { await guestBrowser.close(); }
});

test('solo play can recruit optional bot defenders', async ({page,baseURL}) => {
  await page.goto(baseURL!);
  await page.getByLabel('Bot teammates').selectOption('1');
  await expect(page.locator('#setup-team')).toContainText('Bot · Gray');
  await page.getByRole('button',{name:'Start match',exact:true}).click();
  await page.locator('#team-hud summary').click();
  await expect(page.locator('#team-members [data-player="1"]')).toContainText('Bot · Gray');
  await expect(page.locator('#team-members [data-player="1"]')).toHaveAttribute('data-towers',/^[1-9]/);
});
