import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const recordingCount=Object.keys(JSON.parse(readFileSync(new URL('../../scripts/combat-prompts.json',import.meta.url),'utf8'))).length;

declare global {
  interface Window { soundAudit: { played: string[]; loaded: string[]; active: number } }
}

test('the speaker enables distinct live combat cues, and pause and mute cut off active sounds', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror',e=>errors.push(e.message));
  // Follow each shipped recording through the browser decoder to the source that actually plays.
  await page.addInitScript(() => {
    const audit = window.soundAudit = {played:[] as string[],loaded:[] as string[],active:0};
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
      audit.played.push(this.buffer && decodedIds.get(this.buffer) || 'other');
      audit.active++;
      this.addEventListener('ended',()=>audit.active--,{once:true});
      return start.apply(this,args);
    };
  });
  await page.goto('/');
  await expect(page.locator('#loading')).toBeHidden({timeout:30_000});
  await expect(page.getByRole('button',{name:'Enable sound'})).toHaveAttribute('aria-pressed','false');
  await page.evaluate(() => {
    const canvas = document.getElementById('battle-canvas')!;
    canvas.style.width='400px'; canvas.style.height='280px';
    const key = (key: string) => window.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
    for (const [kind,x,z] of [['arrow',-4,12],['cannon',3,12],['lightning',0,14]] as const) {
      key('Escape');
      document.getElementById('guide-button')!.click();
      const blueprint=document.querySelector<HTMLButtonElement>(`[data-blueprint="${kind}"]`)!;
      blueprint.closest('details')!.open=true; blueprint.click();
      for (let i=0; i<3-x; i++) key('ArrowLeft');
      for (let i=0; i<z; i++) key('ArrowUp');
      key('Enter');
    }
  });
  await expect(page.locator('#gold')).toHaveText('110');
  await expect(page.locator('#builder-state')).toHaveText('Ready',{timeout:25_000});
  expect(await page.evaluate(()=>window.soundAudit.played.length)).toBe(0);
  await page.getByRole('button',{name:'Enable sound'}).click();
  await expect.poll(()=>page.evaluate(()=>window.soundAudit.loaded.length)).toBe(recordingCount);
  await page.getByRole('button',{name:'Start wave',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>[...new Set(window.soundAudit.played)]),{timeout:20_000})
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
  expect(await page.evaluate(()=>window.soundAudit.played)).not.toContain('other');
  expect(errors).toEqual([]);
});
