import { expect, test, type Page } from '@playwright/test';
import { startMatch } from './start-match';
import { readFileSync } from 'node:fs';

const recordingCount=Object.keys(JSON.parse(readFileSync(new URL('../../scripts/combat-prompts.json',import.meta.url),'utf8'))).length;

declare global {
  interface Window { soundAudit: { played: {id:string; when:number}[]; loaded: string[]; active: number; output?: AudioParam } }
}

async function trackPlayback(page: Page) {
  // Follow each shipped recording through the browser decoder to the source that actually plays.
  await page.addInitScript(() => {
    const audit: Window['soundAudit'] = window.soundAudit = {played:[],loaded:[],active:0};
    AudioNode.prototype.connect = new Proxy(AudioNode.prototype.connect,{
      apply(connect,node,args) {
        if (node instanceof GainNode && args[0] === node.context.destination) audit.output = node.gain;
        return Reflect.apply(connect,node,args);
      },
    });
    const rawIds = new WeakMap<ArrayBuffer,string>(), decodedIds = new WeakMap<AudioBuffer,string>();
    const read = Response.prototype.arrayBuffer;
    Response.prototype.arrayBuffer = async function () {
      const bytes = await read.call(this);
      const id = this.url && new URL(this.url).pathname.match(/\/audio\/elevenlabs\/(\w+)\.wav$/)?.[1];
      if (id) rawIds.set(bytes,id);
      return bytes;
    };
    const decode = BaseAudioContext.prototype.decodeAudioData;
    BaseAudioContext.prototype.decodeAudioData = async function (data,...callbacks) {
      const id=rawIds.get(data), buffer=await decode.call(this,data,...callbacks);
      if (id) { decodedIds.set(buffer,id); audit.loaded.push(id); }
      return buffer;
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      audit.played.push({id:this.buffer && decodedIds.get(this.buffer) || 'other',when:args[0] ?? this.context.currentTime});
      audit.active++;
      this.addEventListener('ended',()=>audit.active--,{once:true});
      return start.apply(this,args);
    };
  });
}

async function placeDefense(page: Page, towers: [string,number,number][]) {
  await page.evaluate(towers => {
    const canvas = document.getElementById('battle-canvas')!;
    canvas.style.width='400px'; canvas.style.height='280px';
    const key = (key: string) => window.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
    for (const [kind,x,z] of towers) {
      key('Escape');
      document.getElementById('guide-button')!.click();
      const blueprint=document.querySelector<HTMLButtonElement>(`[data-blueprint="${kind}"]`)!;
      blueprint.closest('details')!.open=true; blueprint.click();
      for (let i=0; i<Math.abs(x-3); i++) key(x<3 ? 'ArrowLeft' : 'ArrowRight');
      for (let i=0; i<Math.abs(z); i++) key(z<0 ? 'ArrowDown' : 'ArrowUp');
      key('Enter');
    }
  },towers);
}

test('Audio starts at 70%, changes the output to 50%, and remembers volume and mute',async ({page}) => {
  await trackPlayback(page);
  await startMatch(page);
  const toggle = page.getByRole('button',{name:'Audio',exact:true});
  const slider = page.getByRole('slider',{name:'Game volume'});
  const gain = () => page.evaluate(() => window.soundAudit.output?.value);
  await expect.poll(gain).toBeCloseTo(.70,3);
  await page.locator('#card-base').click();
  await toggle.click();
  await expect(slider).toHaveValue('70');
  const box = (await slider.boundingBox())!;
  await slider.click({position:{x:box.width/2,y:box.height/2}});
  await expect(slider).toHaveValue('50');
  await expect(page.locator('#volume-value')).toHaveText('50%');
  await expect.poll(gain).toBeCloseTo(.50,3);
  await slider.press('ArrowRight');
  await expect(slider).toHaveValue('51');
  await slider.press('ArrowLeft');
  await slider.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded','false');
  await expect(page.locator('#detail-label')).toHaveText('Placing blueprint');

  await startMatch(page);
  await expect.poll(gain).toBeCloseTo(.50,3);
  await page.getByRole('button',{name:'Mute sound'}).click();
  await expect.poll(gain).toBeCloseTo(0,3);
  await startMatch(page);
  await expect(page.getByRole('button',{name:'Enable sound'})).toHaveAttribute('aria-pressed','false');
  expect(await gain()).toBeUndefined();
  await page.getByRole('button',{name:'Enable sound'}).click();
  await expect.poll(gain).toBeCloseTo(.50,3);

  await page.setViewportSize({width:320,height:700});
  await toggle.click();
  await expect(slider).toHaveAttribute('aria-valuetext','50%');
  await expect(slider).toBeInViewport({ratio:1});
  await slider.press('End');
  await expect.poll(gain).toBeCloseTo(1,3);
  await slider.press('Home');
  await expect.poll(gain).toBeCloseTo(0,3);
  await page.getByRole('button',{name:'Enable sound'}).click();
  await expect(slider).toHaveValue('100');
});

test('the speaker enables distinct live combat cues, and pause and mute cut off active sounds', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror',e=>errors.push(e.message));
  await trackPlayback(page);
  await startMatch(page);
  await page.getByRole('button',{name:'Mute sound'}).click();
  await expect(page.getByRole('button',{name:'Enable sound'})).toHaveAttribute('aria-pressed','false');
  await placeDefense(page,[['arrow',-4,12],['cannon',3,12],['lightning',0,14]]);
  await expect(page.locator('#gold')).toHaveText('110');
  await expect(page.locator('#detail-label')).toHaveText('Selected tower',{timeout:25_000});
  expect(await page.evaluate(()=>window.soundAudit.played.length)).toBe(0);
  await page.getByRole('button',{name:'Enable sound'}).click();
  await expect.poll(()=>page.evaluate(()=>window.soundAudit.loaded.length)).toBe(recordingCount);
  await page.getByRole('button',{name:'Start wave',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>[...new Set(window.soundAudit.played.map(cue=>cue.id))]),{timeout:20_000})
    .toEqual(expect.arrayContaining(['click','start','bow','bow2','cannon','cannon2','shellImpact','boltCast','lightning','arcJump','spiritFall']));

  await page.keyboard.press('p');
  await expect(page.getByRole('dialog')).toContainText('Match paused');
  const count = await page.evaluate(()=>window.soundAudit.played.length);
  await expect.poll(()=>page.evaluate(()=>window.soundAudit.active)).toBe(0);
  expect(await page.evaluate(()=>window.soundAudit.played.length)).toBe(count);
  await page.getByRole('dialog').getByRole('button',{name:'Resume match',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.soundAudit.played.length)).toBeGreaterThan(count);
  await page.getByRole('button',{name:'Mute sound'}).click();
  const mutedCount = await page.evaluate(()=>window.soundAudit.played.length);
  await expect.poll(()=>page.evaluate(()=>window.soundAudit.active)).toBe(0);
  await page.waitForTimeout(450);
  expect(await page.evaluate(()=>window.soundAudit.played.length)).toBe(mutedCount);
  expect(await page.evaluate(()=>window.soundAudit.played.map(cue=>cue.id))).not.toContain('other');
  expect(errors).toEqual([]);
});

test('a group of Chaos Grunts rotates axe chops with room between swings', async ({page}) => {
  await trackPlayback(page);
  await startMatch(page,'outland');
  await placeDefense(page,[['outland-grunt',1,15],['outland-grunt',-1,15],['outland-grunt',1,13],['outland-grunt',-1,13]]);
  await expect(page.locator('#gold')).toHaveText('118');
  await expect(page.locator('#detail-label')).toHaveText('Selected tower',{timeout:25_000});
  await expect.poll(()=>page.evaluate(()=>window.soundAudit.loaded.length)).toBe(recordingCount);
  await page.locator('#speed-button').click();
  await page.getByRole('button',{name:'Start wave',exact:true}).click();
  const chops=()=>page.evaluate(()=>window.soundAudit.played.filter(cue=>cue.id.startsWith('chaosAxe')));
  await expect.poll(async ()=>(await chops()).length,{timeout:15_000}).toBeGreaterThanOrEqual(4);
  const played=await chops();
  expect(played.slice(0,4).map(cue=>cue.id)).toEqual(['chaosAxe','chaosAxe2','chaosAxe3','chaosAxe']);
  for (let i=1;i<played.length;i++) expect(played[i].when-played[i-1].when).toBeGreaterThan(.22);
  expect(await page.evaluate(()=>window.soundAudit.played.map(cue=>cue.id))).not.toContain('blade');
});
