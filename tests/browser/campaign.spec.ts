import { expect, test, type Page } from '@playwright/test';
import { blueprintCost, TOWERS, type TowerId } from '../../src/game/towers';
import { dwarfDefense, forestDefense, galaxyDefense, goblinDefense, winningOrders } from '../winning-orders';

declare global {
  interface Window { advanceReplayFrame(): void }
}

async function controlClock(page: Page) {
  // Drive the browser clock while keeping the production game loop, picker,
  // command cards and WebGL renderer. Every frame advances one second at 4×.
  await page.evaluate(async () => {
    const speed = document.getElementById('speed-button')!;
    speed.click(); speed.click();
    const canvas = document.getElementById('battle-canvas')!;
    canvas.style.width = '320px'; canvas.style.height = '240px';
    let time = performance.now();
    let queue: FrameRequestCallback[] = [];
    Object.defineProperty(performance,'now',{configurable:true,value:() => time});
    window.requestAnimationFrame = fn => queue.push(fn);
    window.advanceReplayFrame = () => {
      time += 250;
      const frame = queue;
      queue = [];
      for (const fn of frame) fn(time);
    };
    await new Promise<void>((resolve,reject) => {
      let tries = 0;
      const wait = window.setInterval(() => {
        if (queue.length) { clearInterval(wait); resolve(); }
        else if (++tries > 150) { clearInterval(wait); reject(Error('The render loop did not start')); }
      },20);
    });
  });
}

function playWave(page:Page, wave:number, prepSeconds:number) {
  return page.evaluate(({wave,prepSeconds}) => {
    for (let t=0;t<prepSeconds;t++) window.advanceReplayFrame();
    document.getElementById('start-wave')!.click();
    let sawBoss=false, framesAfterBossFell=0;
    for (let t=0;t<240;t++) {
      window.advanceReplayFrame();
      if (!document.getElementById('boss-panel')!.hidden) sawBoss=true;
      if ((document.getElementById('dialog') as HTMLDialogElement).open || Number(document.getElementById('wave-number')!.textContent)!==wave) break;
      if (sawBoss && document.getElementById('boss-panel')!.hidden) framesAfterBossFell++;
    }
    return {wave:Number(document.getElementById('wave-number')!.textContent),framesAfterBossFell};
  },{wave,prepSeconds});
}

test('the production command cards and wave loop reach Archimonde, win, and restart', async ({page}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror',e => errors.push(e.message));
  await page.goto('/');
  await expect(page.locator('#loading')).toBeHidden({timeout:30_000});
  await controlClock(page);
  const placed = new Set<string>();
  let next = 0;
  for (let wave=1;wave<=35;wave++) {
    const newSites = new Set<string>();
    let gold = Number(await page.locator('#gold').textContent());
    while (next < winningOrders.length) {
      const [x,z,kind] = winningOrders[next];
      const site = x+','+z;
      const upgrade = placed.has(site);
      const cost = upgrade ? TOWERS[kind].cost : blueprintCost(kind);
      if (newSites.has(site) || cost > gold) break;
      const balance = await page.evaluate(({x,z,kind,upgrade}: {x:number;z:number;kind:TowerId;upgrade:boolean}) => {
        const key = (key:string) => window.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
        if (upgrade) {
          // The egg was the last building placed. Its selected command card has Z to hatch.
          key('z');
        } else {
          key('Escape');
          document.getElementById('guide-button')!.click();
          const blueprint = document.querySelector<HTMLButtonElement>(`[data-blueprint="${kind}"]`)!;
          blueprint.closest('details')!.open = true;
          blueprint.click();
          for (let i=0; i<Math.abs(x-3); i++) key(x>3 ? 'ArrowRight' : 'ArrowLeft');
          for (let i=0; i<Math.abs(z); i++) key(z>0 ? 'ArrowUp' : 'ArrowDown');
          key('Enter');
        }
        return Number(document.getElementById('gold')!.textContent);
      },{x,z,kind,upgrade});
      expect(balance,`wave ${wave} buys ${kind} at ${site}`).toBe(gold-cost);
      gold = balance;
      placed.add(site); newSites.add(site); next++;
    }
    const end = await playWave(page,wave,wave===1 ? 75 : 17);
    if (wave < 35) expect(end.wave).toBe(wave+1);
    else expect(end.framesAfterBossFell).toBeGreaterThan(1);
  }
  await expect(page.getByRole('dialog')).toContainText('Archimonde has fallen');
  await expect(page.getByRole('dialog')).toContainText('35 / 35');
  await page.getByRole('dialog').getByRole('button',{name:'Play again'}).dispatchEvent('click');
  await expect(page.locator('#gold')).toHaveText('150');
  await expect(page.locator('#lives')).toHaveText('100');
  await expect(page.locator('#wave-number')).toHaveText('01');
  expect(errors).toEqual([]);
});

async function selectOccupant(page:Page, x:number, z:number, kind:TowerId) {
  const rect=(await page.locator('#battle-canvas').boundingBox())!;
  const horizontal=Math.hypot(51,25), length=Math.hypot(horizontal,57);
  const scale=rect.height/Math.max(29,57*rect.height/rect.width);
  const right=(25*x+51*(z+2.5))/horizontal;
  const up=(-51*x+25*(z+2.5))*57/(horizontal*length);
  for (const height of [.85,1.12,.55,0,1.44]) {
    await page.mouse.click(rect.x+rect.width/2+right*scale,rect.y+rect.height/2-(up+height*horizontal/length)*scale);
    const selected=await page.locator('#focus-portrait').getAttribute('src');
    if (selected?.endsWith('/'+kind+'.png') && await page.locator('#sell-action').isVisible()) return;
  }
  throw Error('Could not select '+kind+' at '+x+','+z);
}

const raceOrders={dwarves:dwarfDefense, goblins:goblinDefense, 'forest-trolls':forestDefense, galaxy:galaxyDefense};
for (const race of Object.keys(raceOrders) as (keyof typeof raceOrders)[]) {
  test(race+' wins wave 35 using its own production command cards',async ({page},info) => {
    test.setTimeout(480_000);
    const errors:string[]=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto('/');
    await expect(page.locator('#loading')).toBeHidden({timeout:30_000});
    await page.getByRole('combobox',{name:'Race'}).selectOption(race);
    await controlClock(page);
    await page.locator('#reset-view').dispatchEvent('click');
    const orders=raceOrders[race];
    const sites=new Map<string,{kind:TowerId; wave:number}>();
    let next=0;
    for (let wave=1;wave<=35;wave++) {
      let gold=Number(await page.locator('#gold').innerText());
      for (let i=0;next<orders.length && i<(wave===1 ? orders.length : 12);i++,next++) {
        const [x,z,kind]=orders[next], site=x+','+z, old=sites.get(site);
        const upgrade=old && TOWERS[old.kind].upgrades.includes(kind);
        const refund=old && !upgrade ? Math.round(blueprintCost(old.kind)*(old.wave===wave ? 1 : .75)) : 0;
        const cost=upgrade ? TOWERS[kind].cost : blueprintCost(kind);
        if (gold+refund<cost) break;
        if (old) {
          await selectOccupant(page,x,z,old.kind);
          if (upgrade) await page.keyboard.press(TOWERS[kind].hotkey.toLowerCase());
          else await page.locator('#sell-action').dispatchEvent('click');
        }
        if (!upgrade) await page.evaluate(({x,z,kind})=>{
          const key=(key:string)=>window.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
          key('Escape'); key('b');
          document.getElementById('card-'+kind)!.click();
          for (let i=0;i<Math.abs(x-3);i++) key(x>3 ? 'ArrowRight' : 'ArrowLeft');
          for (let i=0;i<Math.abs(z);i++) key(z>0 ? 'ArrowUp' : 'ArrowDown');
          key('Enter');
        },{x,z,kind});
        gold+=refund-cost;
        expect(Number(await page.locator('#gold').innerText()),'wave '+wave+' buys '+kind+' at '+site).toBe(gold);
        sites.set(site,{kind,wave});
      }
      const end=await playWave(page,wave,wave===1 ? 85 : 19);
      if (wave<35) expect(end.wave).toBe(wave+1);
      else expect(end.framesAfterBossFell).toBeGreaterThan(1);
    }
    expect(next).toBe(orders.length);
    await expect(page.getByRole('dialog')).toContainText('Archimonde has fallen');
    await expect(page.getByRole('dialog')).toContainText('35 / 35');
    const lives=Number(await page.locator('#lives').innerText());
    expect(lives).toBeGreaterThan(0);
    info.annotations.push({type:'Ship lives',description:String(lives)});
    expect(errors).toEqual([]);
  });
}
