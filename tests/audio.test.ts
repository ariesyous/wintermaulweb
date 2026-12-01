import { strict as assert } from 'node:assert';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { combatCue } from '../src/audio/combatAudio';
import { takes } from '../src/audio/soundBank';
import prompts from '../scripts/combat-prompts.json';
import { TOWERS } from '../src/game/towers';
import { WAVES } from '../src/game/reference';
import type { CombatEvent, DeathEvent, Shot, TowerKind } from '../src/game/simulation';

function release(kind: TowerKind, hop: number[] = []): Extract<CombatEvent,{shot: Shot}> {
  const shot: Shot = {id:14,sourceId:2,kind,targetId:3,from:{x:1,z:3},to:{x:6,z:4},damage:1,
    weapon:TOWERS[kind].attack!,launchTick:5,landTick:9,bounced:hop};
  return {type:'launch',tick:5,shot,flying:false,targetKind:'wisp'};
}

test('every armed tower sounds at release, with a separate contact for arrows and shells', () => {
  for (const def of Object.values(TOWERS)) if (def.attack) assert.ok(combatCue(release(def.id)),def.id);
  for (const [kind,fire,hit] of [['arrow','bow','shaftHit'],['cannon','cannon','shellImpact']] as const) {
    const event = release(kind);
    const launch = combatCue(event), impact = combatCue({...event,type:'impact'});
    assert.equal(launch?.id,fire); assert.deepEqual(launch.at,event.shot.from);
    assert.equal(impact?.id,hit); assert.deepEqual(impact.at,event.shot.to);
  }
  const shell=release('cannon');
  assert.ok(combatCue({...shell,type:'impact'})!.gain>combatCue(shell)!.gain);
  assert.equal(combatCue({...release('siege-engine'),type:'impact'})?.id,'blast');
  assert.equal(combatCue(release('base')),undefined);
  assert.equal(combatCue({type:'immolation',sourceId:1,at:{x:1,z:2},tick:4})?.id,'immolate');
  assert.equal(combatCue({...release('knight'),type:'impact'}),undefined);
});

test('lightning casts at the tower, strikes the first target once, and gives each hop a smaller reply', () => {
  const first = release('lightning');
  const next = release('lightning',[3]), last = release('lightning',[3,7]);
  const a = combatCue(first)!, b = combatCue(next)!, c = combatCue(last)!;
  const strike=combatCue({...first,type:'impact'})!;
  assert.deepEqual([a.id,strike.id,b.id,c.id],['boltCast','lightning','arcJump','arcJump']);
  assert.deepEqual(a.at,first.shot.from); assert.deepEqual(strike.at,first.shot.to);
  assert.ok(strike.gain>a.gain && strike.gain>b.gain);
  assert.ok(c.pitch>b.pitch && c.gain<b.gain);
  assert.equal(combatCue({...last,type:'impact'}),undefined);
});

test('the first lightning strike still carries energy after the short jump recordings have ended', () => {
  for (const id of ['lightning','lightning2']) {
    const wav=readFileSync(new URL('../public/audio/elevenlabs/'+id+'.wav',import.meta.url));
    const rate=wav.readUInt32LE(24);
    let total=0, tail=0;
    for (let i=44;i<wav.length;i+=2) {
      const energy=wav.readInt16LE(i)**2;
      total+=energy;
      if ((i-44)/(2*rate)>.35) tail+=energy;
    }
    assert.ok(tail>total*.20,id);
  }
});

test('arrows and thrown spears have different releases, and metal changes the contact', () => {
  const arrow=release('arrow'), spear=release('orc-headhunter');
  assert.deepEqual([combatCue(arrow)?.id,combatCue(spear)?.id],['bow','spear']);
  assert.equal(combatCue({...arrow,type:'impact',targetKind:'militia'})?.id,'shaftHit');
  assert.equal(combatCue({...spear,type:'impact',targetKind:'steel-golem'})?.id,'armorHit');
});

test('the Chaos Grunt plays a single axe chop per melee strike and honors spell effects', () => {
  const grunt=release('outland-grunt'), knight=combatCue(release('knight'))!;
  const chop=combatCue(grunt)!;
  assert.equal(chop.id,'chaosAxe');
  assert.deepEqual(chop.at,grunt.shot.from);
  assert.ok(chop.gain<knight.gain);
  assert.equal(combatCue({...grunt,type:'impact'}),undefined);
  assert.equal(knight.id,'blade');
  assert.equal(combatCue(release('orc-grunt'))?.id,'blade');
  assert.equal(combatCue({...grunt,shot:{...grunt.shot,effect:'fire'}})?.id,'flame');
});

test('all wave deaths have a sound, including stone, metal, spirit, flying and boss deaths', () => {
  const ids = new Map(WAVES.map(w => {
    const death: DeathEvent = {type:'death',kind:w.id,id:2,heading:0,at:{x:1,z:1},tick:5,flying:w.flying};
    const cue = combatCue(death)!;
    assert.equal(cue.importance,w.id==='archimonde' ? 'boss' : 'death');
    return [w.id,cue.id];
  }));
  const examples = ['wisp','militia','clockwerk','granite-golem','nether-dragon','archimonde'] as const;
  assert.deepEqual(examples.map(id=>ids.get(id)),
    ['spiritFall','bodyFall','metalFall','stoneFall','wingFall','bossFall']);
  assert.deepEqual((['grunt','bear','walking-corpse','zergling'] as const).map(id=>ids.get(id)),
    ['bruteFall','beastFall','undeadFall','insectFall']);
});

test('each ElevenLabs cue ships as a distinct, audible, trimmed PCM recording', () => {
  const fingerprints=new Set<string>();
  for (const [id,recipe] of Object.entries(prompts)) {
    const wav=readFileSync(new URL('../public/audio/elevenlabs/'+id+'.wav',import.meta.url));
    assert.equal(wav.toString('ascii',0,4),'RIFF',id);
    assert.equal(wav.toString('ascii',8,12),'WAVE',id);
    assert.equal(wav.readUInt16LE(20),1); assert.equal(wav.readUInt16LE(22),1);
    assert.equal(wav.readUInt32LE(24),24000); assert.equal(wav.readUInt16LE(34),16);
    assert.equal(wav.readUInt32LE(40),wav.length-44);
    assert.ok((wav.length-44)/48000<=Number(recipe[1])+.0001,id);
    let peak=0;
    for (let i=44;i<wav.length;i+=2) peak=Math.max(peak,Math.abs(wav.readInt16LE(i)));
    assert.ok(peak>800 && peak<32767,id);
    assert.equal(wav.readInt16LE(44),0); assert.equal(wav.readInt16LE(wav.length-2),0);
    fingerprints.add(createHash('sha256').update(wav.subarray(44)).digest('hex'));
  }
  assert.equal(fingerprints.size,Object.keys(prompts).length);
});

test('studio WAVs and older PCM takes downmix left and right in the same frame', async () => {
  const {readWaveTake,readLegacyTake}=await import(new URL('../scripts/read-recording.mjs',import.meta.url).href);
  const frames=12000, stereo=Buffer.alloc(frames*4);
  for (let i=0;i<frames;i++) {
    stereo.writeInt16LE(16384,i*4);
    stereo.writeInt16LE(i%2 ? -16384 : 0,i*4+2);
  }
  // The odd-sized JUNK chunk and its pad byte precede the audio payload.
  const hdr=Buffer.alloc(54);
  hdr.write('RIFF'); hdr.writeUInt32LE(hdr.length+stereo.length-8,4); hdr.write('WAVEfmt ',8);
  hdr.writeUInt32LE(16,16); hdr.writeUInt16LE(1,20); hdr.writeUInt16LE(2,22);
  hdr.writeUInt32LE(24000,24); hdr.writeUInt32LE(96000,28); hdr.writeUInt16LE(4,32); hdr.writeUInt16LE(16,34);
  hdr.write('JUNK',36); hdr.writeUInt32LE(1,40); hdr.write('data',46); hdr.writeUInt32LE(stereo.length,50);
  const wave=Buffer.concat([hdr,stereo]);
  for (const samples of [readWaveTake(wave),readLegacyTake(stereo,.52)]) {
    assert.equal(samples.length,frames);
    assert.deepEqual([...samples.slice(0,4)],[.25,0,.25,0]);
  }
  assert.equal(readLegacyTake(Buffer.alloc(frames*2),.50).length,frames);
  assert.throws(()=>readWaveTake(wave.subarray(0,-1)),/Truncated/);
  assert.throws(()=>readLegacyTake(stereo,.17),/channel count/);
});

// Two high-pass stages approximate playback on a small speaker. The first bank
// had almost no cannon report above its bass rumble, and bow and bolt occupied
// the same bright band despite having different filenames.
function energyAbove(id: keyof typeof prompts, hz: number) {
  const wav=readFileSync(new URL('../public/audio/elevenlabs/'+id+'.wav',import.meta.url));
  const decay=Math.exp(-2*Math.PI*hz/wav.readUInt32LE(24));
  let low=0, low2=0, total=0, passed=0;
  for (let i=44;i<wav.length;i+=2) {
    const sample=wav.readInt16LE(i)/32768;
    low=decay*low+(1-decay)*sample;
    const high=sample-low;
    low2=decay*low2+(1-decay)*high;
    total+=sample*sample;
    passed+=(high-low2)**2;
  }
  return passed/total;
}

test('both cannon reports carry on small speakers and every lightning take is brighter than the bowstrings', () => {
  for (const cannon of ['cannon','cannon2'] as const) assert.ok(energyAbove(cannon,250)>.08,cannon);
  const bows=(['bow','bow2','bow3'] as const).map(id=>energyAbove(id,1800));
  const bolts=(['lightning','lightning2'] as const).map(id=>energyAbove(id,1800));
  assert.ok(Math.min(...bolts)>1.30*Math.max(...bows));
});

test('Chaos Grunt chops retain audible mids with less high-frequency ringing than the blade', () => {
  const bladeRing=energyAbove('blade',3500);
  for (const id of takes.chaosAxe!) {
    assert.ok(energyAbove(id,300)>.15,id+' needs a midrange impact');
    assert.ok(energyAbove(id,3500)<bladeRing/3,id+' has too much high-frequency energy');
  }
});
