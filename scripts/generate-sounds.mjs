import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readLegacyTake, readWaveTake } from './read-recording.mjs';

const root = new URL('../',import.meta.url);
const prompts = JSON.parse(await readFile(new URL('combat-prompts.json',import.meta.url),'utf8'));
const destination = new URL('public/audio/elevenlabs/',root);
const dryTakes = new URL('node_modules/.cache/wintermaul-dry-takes/',root);
const sampleRate = 24000;

// Keep the body of the bow, powder and electrical recordings in the game mix.
const passbands = {
  bow: [45, 3100], cannon: [38, 2000], shellImpact: [40, 3500],
  boltCast: [75, 3600], lightning: [40, 6100], arcJump: [45, 6500], blast: [65, 9700],
};
// Varispeed selected foley takes after the stereo downmix. All shipped files
// still play at the game's native sample rate.
const takeSpeeds = {
  bow2:.63, bow3:.80, cannon:.50, cannon2:.63, shellImpact:.80, shellImpact2:.76,
  lightning:.80, lightning2:.80,
};
function varispeed(samples, rate) {
  if (!rate || rate===1) return samples;
  const length=Math.floor((samples.length-1)/rate);
  return Float32Array.from({length},(_,i)=>{
    const position=i*rate, frame=Math.floor(position);
    return samples[frame]+(samples[frame+1]-samples[frame])*(position-frame);
  });
}
export function masterTake(samples, maximumSeconds, id) {
  samples=varispeed(samples,takeSpeeds[id]);
  const count=samples.length;
  const family=id.replace(/\d+$/,'');
  const [highpass,lowpass] = passbands[family] ?? [45,9700];
  const lowRate=1-Math.exp(-2*Math.PI*highpass/sampleRate), highRate=1-Math.exp(-2*Math.PI*lowpass/sampleRate);
  const pcm=new Float32Array(count);
  let bass=0, smooth=0;
  for (let i=0;i<count;i++) {
    const sample=samples[i];
    bass+=lowRate*(sample-bass);
    smooth+=highRate*(sample-bass-smooth);
    pcm[i]=smooth;
  }
  return finishRecording(pcm,maximumSeconds,family,id);
}

// All layers come from the same original performance. Lowering a filtered copy
// adds wood, barrel resonance or current while keeping the attack intelligible.
const bodyMix = {
  bow:        { rate:.65, crossover:500, edge:.36, bodyHz:520, bodyGain:1.10 },
  bow2:       { rate:.56, crossover:500, edge:.57, bodyHz:480, bodyGain:1.35 },
  cannon:     { rate:.69, crossover:370, edge:.58, bodyHz:370, bodyGain:1.15 },
  cannon2:    { rate:.55, crossover:300, edge:.60, bodyHz:340, bodyGain:1.55 },
  shellImpact:{ rate:.69, crossover:600, edge:.72, bodyHz:530, bodyGain:.70 },
  shellImpact2:{ rate:.64, crossover:620, edge:.66, bodyHz:430, bodyGain:1.05 },
  lightning:  { rate:.78, crossover:650, edge:.50, bodyHz:750, bodyGain:.83 },
  boltCast:   { rate:.90, crossover:670, edge:.62, bodyHz:650, bodyGain:.45 },
};
const roomMix = {
  cannon:[.48,.46], cannon2:[.42,.42], shellImpact:[.62,1.00], shellImpact2:[.43,.95],
};
function voiceRecording(take, family, id) {
  const mix=bodyMix[id] ?? bodyMix[family];
  if (!mix) return;
  const dry=take.slice();
  const crossover=1-Math.exp(-2*Math.PI*mix.crossover/sampleRate);
  const bodyFilter=1-Math.exp(-2*Math.PI*mix.bodyHz/sampleRate);
  let low=0, body=0;
  for (let i=0;i<take.length;i++) {
    const position=i*mix.rate, index=Math.floor(position);
    const slowed=dry[index]+((dry[index+1] ?? 0)-dry[index])*(position-index);
    low+=crossover*(dry[i]-low);
    body+=bodyFilter*(slowed-body);
    take[i]=low+(dry[i]-low)*mix.edge+body*mix.bodyGain;
    if (family==='boltCast') take[i]*=Math.exp(-i/(sampleRate*.42));
  }
  const room=roomMix[id];
  if (room) addReflections(take,...room);
}

// Short, differently spaced reflections spread the recorded low end over the
// ground burst. The barrel stays drier so the player can locate the impact.
function addReflections(take, amount, decaySeconds) {
  const dry=take.slice(), wet=new Float32Array(take.length);
  for (const delay of [.037,.053,.071,.089]) {
    const length=Math.round(delay*sampleRate), decay=Math.exp(-3*delay/decaySeconds);
    const path=new Float32Array(length);
    let low=0, slot=0;
    for (let i=0;i<take.length;i++) {
      const reflection=path[slot];
      low+=.10*(dry[i]-low);
      path[slot]=low+reflection*decay;
      wet[i]+=reflection*.5;
      slot=(slot+1)%length;
    }
  }
  for (let i=0;i<take.length;i++) take[i]+=amount*wet[i];
}

// Edits for these individual performances. The first bow has a strong whistle;
// the second ground burst has enough sub-bass to mask its debris.
const takeEdits = {
  bow: { crossover:380, highs:.19, decayFrom:.24, decay:.24 },
  bow2: { decayFrom:.15, decay:.15 },
  bow3: { rise:.10, decayFrom:.25, decay:.27 },
  cannon2: { rise:.075, decayFrom:.37, decay:.24 },
  shellImpact2: { crossover:175, lows:.21, lowCut:85 },
  lightning2: { rise:.31, decayFrom:.83, decay:.68 },
};
function balanceTake(take, id) {
  const edit=takeEdits[id];
  if (!edit) return;
  const filter=1-Math.exp(-2*Math.PI*(edit.crossover ?? 500)/sampleRate);
  const cut=1-Math.exp(-2*Math.PI*(edit.lowCut ?? 0)/sampleRate);
  let low=0, sub=0;
  for (let i=0;i<take.length;i++) {
    low+=filter*(take[i]-low);
    const sample=low*(edit.lows ?? 1)+(take[i]-low)*(edit.highs ?? 1);
    sub+=cut*(sample-sub);
    const seconds=i/sampleRate;
    const rise=edit.rise ? .45+.55*Math.min(1,seconds/edit.rise) : 1;
    const tail=edit.decay ? Math.exp(-Math.max(0,seconds-edit.decayFrom)/edit.decay) : 1;
    take[i]=(sample-sub)*rise*tail;
  }
}

// Bring out the recorded electrical tear at contact. Its higher frequencies
// recede while the lower rumble continues.
function liftArcAttack(take, amount) {
  const cut=1-Math.exp(-2*Math.PI*1850/sampleRate);
  let low=0, upperLow=0;
  for (let i=0;i<take.length;i++) {
    low+=cut*(take[i]-low);
    const high=take[i]-low;
    upperLow+=cut*(high-upperLow);
    const envelope=.34+.66*Math.exp(-i/(sampleRate*.24));
    take[i]+=amount*(high-upperLow)*envelope;
  }
}

// Leave the pressure rise on the mortar and the sustained current on the first strike.
// Only the short sparks on subsequent targets get the fast electrical decay.
export function finishRecording(pcm, maximumSeconds, family, id = family) {
  const count=pcm.length, window=120, levels=[];
  let loudest=0;
  for (let start=0; start<count; start+=window) {
    const end=Math.min(start+window,count);
    let sum=0;
    for (let i=start;i<end;i++) sum+=pcm[i]**2;
    const rms=Math.sqrt(sum/(end-start));
    levels.push(rms); loudest=Math.max(loudest,rms);
  }
  if (loudest<.001) throw Error('The recording contained no audible signal.');
  const percussive=['bow','cannon','lightning','arcJump','shaftHit','blast','click'].includes(family);
  const shortArc=family==='arcJump';
  const gradual=['bow','cannon','shellImpact','lightning','boltCast'].includes(family);
  const onsetFraction = gradual ? .065 : shortArc ? .53 : percussive ? .15 : .055;
  let first=levels.findIndex(value=>value>loudest*onsetFraction);
  if (family==='bow') {
    const release=levels.findIndex(value=>value>loudest*.45);
    first=Math.max(first,release-Math.round(.085*sampleRate/window));
  }
  if (id==='shellImpact2') {
    // Enter this rising performance just before its burst so the shell lands on time.
    const crest=levels.findIndex(value=>value>loudest*.85);
    first=Math.max(first,crest-Math.round(.014*sampleRate/window));
  }
  if (family==='blast') {
    const peakWindow=levels.indexOf(loudest);
    const quiet=levels.slice(0,peakWindow).findLastIndex(value=>value<loudest*.13);
    first=Math.max(first,quiet+1);
  }
  const last=levels.findLastIndex(value=>value>loudest*.018);
  const start=Math.max(0,first*window-(percussive?120:240));
  const naturalEnd=Math.min(count,(last+6)*window);
  const end=Math.min(naturalEnd,start+Math.round(maximumSeconds*sampleRate));
  const length=end-start;
  const take=pcm.subarray(start,end);
  voiceRecording(take,family,id);
  balanceTake(take,id);
  if (family==='lightning') liftArcAttack(take,id==='lightning2' ? 9 : 2.5);
  const fadeOut=Math.min(Math.round(length*.32),Math.round(sampleRate*(end<naturalEnd ? .115 : .028)));
  let peak=.001, maxEnergy=0, energy=0;
  for (let i=start;i<end;i++) {
    if (shortArc) pcm[i]*=Math.exp(-(i-start)/(sampleRate*.09));
    peak=Math.max(peak,Math.abs(pcm[i]));
    energy+=pcm[i]**2;
    if ((i-start+1)%window===0 || i===end-1) { maxEnergy=Math.max(maxEnergy,energy); energy=0; }
  }
  const gain=Math.min(.88/peak,.34/Math.sqrt(maxEnergy/window));
  const wav=Buffer.alloc(44+length*2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length-8,4); wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(sampleRate,24); wav.writeUInt32LE(sampleRate*2,28); wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34);
  wav.write('data',36); wav.writeUInt32LE(length*2,40);
  for (let i=0;i<length;i++) {
    const tail=Math.min(1,(length-1-i)/fadeOut);
    const fade=Math.min(1,i/24)*tail*tail*(3-2*tail);
    wav.writeInt16LE(Math.round(pcm[start+i]*32767*gain*fade),44+i*2);
  }
  return wav;
}

async function writeTake(file, bytes) {
  const temp=new URL(file.href+'.'+randomUUID()+'.tmp');
  try { await writeFile(temp,bytes,{flag:'wx'}); await rename(temp,file); }
  finally { await rm(temp,{force:true}); }
}

async function main() {
  const args=process.argv.slice(2), replace=args.includes('--replace'), remaster=args.includes('--remaster');
  const ids=[...new Set(args.filter(arg=>arg!=='--replace' && arg!=='--remaster'))];
  if (remaster && (replace || !ids.length)) throw Error('Use --remaster with the names of the cached takes to edit.');
  if (!ids.length) ids.push(...Object.keys(prompts));
  for (const id of ids) if (!Object.hasOwn(prompts,id)) throw Error('Unknown combat sound: '+id);
  const file=id=>new URL(id+'.wav',destination);
  const dry=id=>new URL(id+'.wav',dryTakes);
  if (remaster) {
    const masters=[];
    for (const id of ids) {
      const legacy=new URL(id+'.pcm',dryTakes);
      let samples;
      if (existsSync(dry(id))) samples=readWaveTake(await readFile(dry(id)));
      else if (existsSync(legacy)) samples=readLegacyTake(await readFile(legacy),prompts[id][0]);
      else throw Error('No dry studio take cached for '+id+'.');
      masters.push([file(id),masterTake(samples,prompts[id][1],id)]);
    }
    for (const [path,wav] of masters) await writeTake(path,wav);
    console.log('Remastered '+ids.join(', ')+' from local recordings.');
    return;
  }
  const missing=ids.filter(id=>replace || !existsSync(file(id)));
  if (!missing.length) { console.log('All requested recordings already exist.'); return; }
  const envFile=new URL('.env.local',root);
  if (!process.env.ELEVENLABS_API_KEY && existsSync(envFile)) process.loadEnvFile(fileURLToPath(envFile));
  const key=process.env.ELEVENLABS_API_KEY?.trim();
  if (!key) throw Error('Set ELEVENLABS_API_KEY in .env.local or the process environment.');
  await mkdir(destination,{recursive:true});
  await mkdir(dryTakes,{recursive:true});
  let credits=0;
  for (const id of missing) {
    const [duration,limit,text]=prompts[id];
    const response=await fetch('https://api.elevenlabs.io/v1/sound-generation?output_format=wav_24000',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(120000),
      headers:{'xi-api-key':key,'Content-Type':'application/json'},
      body:JSON.stringify({model_id:'eleven_text_to_sound_v3',text,duration_seconds:duration,prompt_influence:.55,loop:false}),
    });
    if (!response.ok) {
      const error=await response.json().catch(()=>null);
      const status=error?.detail?.status ?? error?.detail?.type ?? '';
      throw Error(`ElevenLabs returned HTTP ${response.status} ${String(status).replace(/[^a-z0-9_-]/gi,'')} for ${id}.`);
    }
    const raw=Buffer.from(await response.arrayBuffer());
    const wav=masterTake(readWaveTake(raw),limit,id);
    await writeTake(dry(id),raw);
    await writeTake(file(id),wav);
    const cost=response.headers.get('character-cost');
    credits+=Number(cost)||0;
    console.log(`${id}: ${((wav.length-44)/(2*sampleRate)).toFixed(2)} s${cost===null?'':', '+cost+' credits'}`);
  }
  console.log(`Saved ${missing.length} recordings.`+(credits?' Reported cost: '+credits+' credits.':''));
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  main().catch(error=>{ console.error(error.message); process.exitCode=1; });
