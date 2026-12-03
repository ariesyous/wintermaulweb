import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';
import { projectGray } from './gray-camera';

// Relay PeerJS signalling locally. Both browsers still negotiate and use real WebRTC data channels.
function signalRoom() {
  const peers = new Map<string,WebSocketRoute>();
  return (page: Page) => page.routeWebSocket(/peerjs\.com/,socket => {
    const id = new URL(socket.url()).searchParams.get('id')!;
    if (peers.has(id)) { socket.send(JSON.stringify({type:'ID-TAKEN'})); return; }
    peers.set(id,socket);
    socket.onClose(() => { if (peers.get(id) === socket) peers.delete(id); });
    socket.onMessage(data => {
      const message = JSON.parse(String(data));
      if (!message.dst) return;
      const target = peers.get(message.dst);
      if (target) target.send(JSON.stringify({...message,src:id}));
      else socket.send(JSON.stringify({type:'EXPIRE',src:message.dst}));
    });
    socket.send(JSON.stringify({type:'OPEN'}));
  });
}

async function localBuilderX(page: Page) {
  return page.locator('#minimap').evaluate((node: HTMLCanvasElement) => {
    const pixels=node.getContext('2d')!.getImageData(0,0,node.width,node.height).data;
    let sum=0, count=0;
    for (let i=0; i<pixels.length; i+=4) if (pixels[i]===255 && pixels[i+1]===218 && pixels[i+2]===114) {
      sum += i/4 % node.width; count++;
    }
    return count ? sum/count : null;
  });
}

async function reloadMatch(page: Page, leave: boolean) {
  const prompt = page.waitForEvent('dialog');
  await page.evaluate(() => { setTimeout(()=>location.reload(),0); });
  const dialog = await prompt;
  expect(dialog.type()).toBe('beforeunload');
  if (leave) await Promise.all([page.waitForEvent('domcontentloaded'),dialog.accept()]);
  else await dialog.dismiss();
}

for (const direct of [false,true]) test((direct ? 'direct invite' : 'room invite')+' restores the Critters guest and their move orders after refresh',async ({page:host,playwright,baseURL}) => {
  const browser = await playwright.chromium.launch({args:['--enable-unsafe-swiftshader']});
  let guest = await browser.newPage({viewport:{width:1200,height:780}});
  const errors: string[] = [];
  for (const p of [host,guest]) p.on('pageerror',e=>errors.push(e.message));
  try {
    const signal = process.env.WINTERMAUL_ROOM_SERVICE === '1' ? async (_: Page) => {} : signalRoom();
    await signal(host); await signal(guest);
    await host.goto(baseURL!);
    await expect(host.locator('#setup-start')).toBeEnabled({timeout:30000});
    await host.getByLabel('Play mode').selectOption('host');
    if (direct) await host.locator('#room-direct').click();
    const share = host.locator('#room-share');
    await expect(share).toHaveValue(direct ? /#offer=/ : /#room=/,{timeout:30000});
    const invite = await share.inputValue();
    await guest.goto(invite);
    async function sendReply() {
      await expect(guest.locator('#room-share')).toHaveValue(/^WM1\./,{timeout:30000});
      await host.locator('#room-reply').fill(await guest.locator('#room-share').inputValue());
      await host.locator('#room-accept').click();
    }
    if (direct) await sendReply();
    await expect(guest.locator('#setup-position option[value="red"]')).toHaveJSProperty('disabled',true,{timeout:25000});
    await guest.getByLabel('Starting position').selectOption('gray');
    await guest.getByRole('radio',{name:'Critters UNITE',exact:true}).check();
    await guest.getByRole('button',{name:'Ready to play'}).click();
    await host.getByRole('button',{name:'Start co-op match'}).click();
    await expect(guest.locator('#builder-name')).toHaveText('Animal Caller');
    await guest.keyboard.press('1'); await guest.keyboard.press('Enter');
    await expect(guest.locator('#gold')).toHaveText('147');
    await expect(guest.locator('#detail-label')).toHaveText('Selected tower',{timeout:15000});
    await guest.locator('#select-builder').click();
    const field = guest.locator('#battle-canvas'), box = (await field.boundingBox())!;
    await field.click({button:'right',position:projectGray(box,{x:-8,z:1})});
    await expect.poll(()=>localBuilderX(guest),{timeout:10000}).toBeLessThan(119);
    await host.locator('#start-wave').click(); await host.locator('#pause-button').click();
    await expect(guest.locator('#phase-name')).toHaveText('Host paused');
    const clock = await guest.locator('#phase-clock').innerText(), lives = await guest.locator('#lives').innerText();
    const builder = await localBuilderX(guest);
    await reloadMatch(guest,false);
    await expect(guest.locator('#builder-name')).toHaveText('Animal Caller');
    await expect(host.locator('#reconnect-dialog')).toBeHidden();
    await reloadMatch(guest,true);
    if (direct) {
      await expect(host.getByRole('dialog',{name:'Teammate disconnected'})).toBeVisible({timeout:20000});
      await host.keyboard.press('Escape');
      await expect(host.locator('#reconnect-dialog')).toBeVisible();
      await expect(share).toHaveValue(/#offer=/,{timeout:30000});
      const fresh = await share.inputValue(); expect(fresh).not.toBe(invite);
      await guest.locator('#room-join').fill(fresh); await guest.locator('#room-connect').click();
      expect(guest.url()).toBe(fresh);
      await sendReply();
    }
    async function restored() {
      for (const p of [host,guest]) {
        await expect(p.locator('#match-setup')).toBeHidden({timeout:45000});
        await expect(p.locator('#reconnect-dialog')).toBeHidden({timeout:45000});
      }
      await expect(guest.locator('#phase-name')).toHaveText('Host paused');
      await expect(guest.locator('#phase-clock')).toHaveText(clock);
      await expect(guest.locator('#lives')).toHaveText(lives); await expect(guest.locator('#gold')).toHaveText('147');
      await expect(guest.locator('#position-name')).toHaveText('Gray Lane');
      await expect(guest.locator('#builder-name')).toHaveText('Animal Caller');
      await expect.poll(()=>localBuilderX(guest)).toBe(builder);
    }
    await restored();
    if (!direct) { await reloadMatch(host,true); await restored(); }
    await host.locator('#dialog').getByRole('button',{name:'Resume match'}).click();
    await expect(guest.locator('#phase-name')).not.toHaveText('Host paused');
    await field.click({button:'right',position:projectGray(box,{x:8,z:1})});
    await expect.poll(()=>localBuilderX(guest),{timeout:12000}).toBeGreaterThan(135);
    if (!direct) {
      // Reopening the original invitation in a new tab must also work with no saved session.
      await guest.close();
      await expect(host.getByRole('dialog',{name:'Teammate disconnected'})).toBeVisible({timeout:20000});
      await expect(share).toHaveValue(invite,{timeout:30000});
      guest = await browser.newPage({viewport:{width:1200,height:780}});
      guest.on('pageerror',e=>errors.push(e.message));
      await signal(guest);
      await guest.goto(invite);
      await expect(guest.locator('#match-setup')).toBeHidden({timeout:45000});
      await expect(host.locator('#reconnect-dialog')).toBeHidden({timeout:45000});
      await expect(guest.locator('#position-name')).toHaveText('Gray Lane');
      await expect(guest.locator('#builder-name')).toHaveText('Animal Caller');
      await guest.locator('#team-hud summary').click();
      await expect(guest.locator('#team-members [data-player="1"]')).toHaveAttribute('data-towers','1');
      await expect.poll(()=>localBuilderX(guest)).toBeGreaterThan(135);
    }
    expect(errors).toEqual([]);
  } finally { await browser.close(); }
});
