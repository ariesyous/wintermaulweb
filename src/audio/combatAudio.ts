import { deathStyle } from '../art/deaths';
import type { Point } from '../game/lane';
import { HZ, shotStyle, type CombatEvent, type CreepKind, type DeathEvent } from '../game/simulation';
import type { HumanTowerId, TowerId } from '../game/towers';
import { commandGain, takes, type Chime, type CombatSound, type SoundId } from './soundBank';

type Importance = 'impact' | 'attack' | 'death' | 'ui' | 'boss';
const rank: Record<Importance,number> = {impact:0,attack:1,death:2,ui:3,boss:4};
const MIN_INTERVAL: Record<Importance,number> = {impact:.12,attack:.12,death:.19,ui:0,boss:0};
const spacing: Partial<Record<CombatSound,number>> = {
  bow:.10, cannon:.23, shellImpact:.19, blast:.19, boltCast:.15, lightning:.18, arcJump:.07, flame:.18, rune:.15, immolate:.23, chaosAxe:.23,
};
const MAX_VOICES = 16;
interface WeaponSound { shot: CombatSound; gain: number; hit?: CombatSound; pitch: number; hitGain: number }
const weapon = (shot: CombatSound, gain: number, hit?: CombatSound, pitch = 1, hitGain = gain*.50): WeaponSound =>
  ({shot,gain,hit,pitch,hitGain});
const weapons: Record<Exclude<HumanTowerId,'base'|'phoenix-egg'>,WeaponSound> = {
  arrow: weapon('bow',.60,'shaftHit'), venom: weapon('dart',.43,'ember',1.04),
  cannon: weapon('cannon',.56,'shellImpact',1,.74), 'siege-engine': weapon('rocket',.55,'blast',1.05,.55*.65),
  boulder: weapon('stone',.60,'rubble'), 'earth-fury': weapon('stone',.70,'rubble',.77),
  lightning: weapon('boltCast',.38,'lightning',1,.62), knight: weapon('blade',.51),
  arcane: weapon('rune',.49), 'dalaran-guard': weapon('rune',.46,'shatter',1.31),
  darkness: weapon('shadow',.47), death: weapon('shadow',.59,'blight',.76),
  corruption: weapon('blight',.49,'ember',.87),
  frost: weapon('ice',.44,'shatter'), cold: weapon('ice',.49,'shatter',.79),
  fire: weapon('flame',.54,'ember'), flame: weapon('flame',.62,'ember',.74),
  'juvenile-phoenix': weapon('flame',.42,'ember',1.43),
};

interface Cue {
  id: CombatSound; at: Point; gain: number; pitch: number; importance: Importance;
}
const deaths = {boss:'bossFall',spirit:'spiritFall',flying:'wingFall',construct:'metalFall',ground:'bodyFall'} as const;
const creatureDeaths: Partial<Record<CreepKind,CombatSound>> = {
  grunt:'bruteFall', 'tauren-mystic':'bruteFall', mutant:'bruteFall', 'faceless-brute':'bruteFall', 'big-bad-ogre':'bruteFall',
  bear:'beastFall', 'enraged-yeti':'beastFall', nymph:'beastFall', 'stampeding-reptile':'beastFall',
  'snap-dragon':'beastFall', 'makrura-snapper':'insectFall', zergling:'insectFall',
  'walking-corpse':'undeadFall','demonic-minion':'undeadFall','demon-queen':'undeadFall',
  'granite-golem':'stoneFall','blood-golem':'stoneFall',
};
function deathSound(e: DeathEvent): CombatSound {
  return creatureDeaths[e.kind] ?? deaths[deathStyle(e)];
}
const spear = weapon('spear',.52,'shaftHit');
const towerWeapons: Partial<Record<TowerId,WeaponSound>> = {
  'outland-grunt': weapon('chaosAxe',.42),
  'orc-headhunter': spear, 'orc-berserker': spear,
};
const metalTargets = new Set<CreepKind>(['clockwerk','mini-tank','heavy-tank','steel-golem']);
const recordings = new Set<SoundId>(['arcJump','immolate','armorHit',...Object.values(deaths),
  ...Object.values(creatureDeaths),...Object.keys(commandGain) as Chime[]]);
for (const {shot,hit} of [...Object.values(weapons),...Object.values(towerWeapons)]) { recordings.add(shot); if (hit) recordings.add(hit); }
for (const group of Object.values(takes)) for (const take of group) recordings.add(take);

// Small pitch variations are derived from the entity. Playback never consumes the match's random rolls.
function variation(seed: number) {
  const hash = Math.imul(seed ^ (seed >>> 11),0x9e3779b1) >>> 0;
  return .965 + .07*(hash/4294967296);
}
export function combatCue(e: CombatEvent): Cue | undefined {
  if (e.type==='death') {
    const boss = e.kind==='archimonde';
    const pitch = e.kind==='fire-spirit' ? .79 : e.kind==='eternal-spirit' ? .9 : 1;
    return {id:deathSound(e), at:e.at, gain:boss ? .86 : .58, pitch:boss ? 1 : pitch*variation(e.id), importance:boss ? 'boss' : 'death'};
  }
  if (e.type==='immolation')
    return {id:'immolate',at:e.at,gain:.56,pitch:variation(e.sourceId+e.tick),importance:'attack'};
  const s = e.shot;
  const style = shotStyle(s);
  if (style==='base' || style==='phoenix-egg') return;
  const profile = s.effect ? weapons[style] : towerWeapons[s.kind] ?? weapons[style];
  const pitch = profile.pitch*variation(s.id);
  const hop = s.bounced?.length ?? 0;
  if (style==='lightning' && hop) {
    if (e.type==='impact') return;
    return {id:'arcJump',at:s.from,gain:.29*.78**(hop-1),pitch:pitch*(1+.11*(hop-1)),importance:'attack'};
  }
  if (e.type==='impact') {
    if (profile.hit) {
      const id = profile.hit==='shaftHit' && metalTargets.has(e.targetKind) ? 'armorHit' : profile.hit;
      return {id,at:s.to,gain:profile.hitGain,pitch,importance:id==='lightning' ? 'attack' : 'impact'};
    }
    return;
  }
  return {id:profile.shot,at:s.from,gain:profile.gain,pitch,importance:'attack'};
}

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  priority: number;
  family: SoundId;
  end: number;
}

/** The mix uses wall-clock time. Fast-forward changes firing cadence while preserving weapon timbres. */
export class CombatAudio {
  private readonly master: GainNode;
  private readonly weaponsBus: GainNode;
  private readonly output: GainNode;
  private readonly buffers = new Map<SoundId,AudioBuffer>();
  private loading?: Promise<void>;
  private readonly voices = new Set<Voice>();
  private readonly recent = new Map<string,number>();
  private readonly chains = new Map<string,number>();
  private readonly nextTake = new Map<CombatSound,number>();
  private bossDuckUntil = 0;

  constructor(private context: BaseAudioContext, volumePercent: number) {
    this.master = context.createGain();
    this.master.gain.value = .79;
    this.weaponsBus = context.createGain();
    this.weaponsBus.connect(this.master);
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -9; limiter.knee.value = 5; limiter.ratio.value = 4;
    limiter.attack.value = .003; limiter.release.value = .12;
    this.output = context.createGain();
    this.output.gain.value = volumePercent / 100;
    this.master.connect(limiter).connect(this.output).connect(context.destination);
  }

  setVolume(volumePercent: number) {
    const gain = this.output.gain, now = this.context.currentTime;
    const current = gain.value;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(current,now);
    gain.linearRampToValueAtTime(volumePercent/100,now+.015);
  }

  loadRecordings(): Promise<void> {
    if (this.loading) return this.loading;
    const missing = [...recordings].filter(id=>!this.buffers.has(id));
    this.loading = Promise.allSettled(missing.map(async id => {
      const response = await fetch(import.meta.env.BASE_URL+'audio/elevenlabs/'+id+'.wav?v=4',{cache:'no-cache'});
      if (!response.ok) throw Error('Could not load combat recording '+id);
      this.buffers.set(id,await this.context.decodeAudioData(await response.arrayBuffer()));
    })).then(results => {
      const failure=results.find(result=>result.status==='rejected');
      if (failure) { this.loading=undefined; throw failure.reason; }
    });
    return this.loading;
  }

  private stop(voice: Voice) {
    const now = this.context.currentTime;
    voice.gain.gain.setTargetAtTime(0,now,.002);
    voice.source.stop(now+.012);
    this.voices.delete(voice);
  }

  silence() {
    for (const voice of this.voices) this.stop(voice);
    const now=this.context.currentTime;
    this.weaponsBus.gain.cancelScheduledValues(now);
    this.weaponsBus.gain.setValueAtTime(1,now);
    this.bossDuckUntil = 0;
    this.recent.clear();
    this.chains.clear();
  }

  private makeRoomForDeath(when: number, boss: boolean) {
    if (when<this.bossDuckUntil && !boss) return;
    const level=this.weaponsBus.gain;
    level.cancelScheduledValues(when);
    level.setTargetAtTime(boss ? .35 : .74,when,.012);
    const release=when+(boss ? .60 : .075);
    level.setTargetAtTime(1,release,boss ? .22 : .09);
    if (boss) this.bossDuckUntil=release;
  }

  private play(id: SoundId, gain: number, pitch: number, pan: number, importance: Importance, when: number, family: SoundId = id) {
    const ctx = this.context;
    const priority = rank[importance];
    const buffer = this.buffers.get(id);
    if (!buffer) return false;
    const start = Math.max(when,ctx.currentTime);
    const limit = importance==='impact' || family==='cannon' || importance==='death' ? 2 : 3;
    let overlapping = 0;
    for (const v of this.voices) if (v.family===family && v.end>start && ++overlapping>=limit) return false;
    if (this.voices.size >= MAX_VOICES) {
      let weakest: Voice | undefined;
      for (const v of this.voices) {
        if (!weakest || v.priority < weakest.priority || (v.priority===weakest.priority && v.end<weakest.end)) weakest=v;
      }
      if (!weakest || weakest.priority>priority) return false;
      this.stop(weakest);
    }
    const source = ctx.createBufferSource(), level = ctx.createGain(), stereo = ctx.createStereoPanner();
    source.buffer = buffer;
    source.playbackRate.value = pitch;
    level.gain.value = gain;
    stereo.pan.value = pan*.70;
    const bus = importance==='attack' || importance==='impact' ? this.weaponsBus : this.master;
    source.connect(level).connect(stereo).connect(bus);
    const voice = {source,gain:level,priority,family,end:start+buffer.duration/pitch};
    this.voices.add(voice);
    source.onended = () => {
      source.disconnect(); level.disconnect(); stereo.disconnect();
      this.voices.delete(voice);
    };
    source.start(start);
    return true;
  }

  chime(id: Chime) { this.play(id,commandGain[id],1,0,'ui',this.context.currentTime); }

  combat(events: readonly CombatEvent[], tick: number, speed: number, pan: (at: Point)=>number) {
    if (!events.length) return;
    const now = this.context.currentTime;
    for (const [key,time] of this.chains) if (now-time>1.2) this.chains.delete(key);
    for (const event of events) {
      const cue = combatCue(event);
      if (!cue) continue;
      let time = now+Math.max(0,.018-(tick-event.tick)/(HZ*speed));
      let group: string = cue.id;
      let chain: string | undefined;
      if ('shot' in event && event.shot.bounced && shotStyle(event.shot)==='lightning') {
        const {sourceId,bounced,targetId} = event.shot;
        chain = sourceId+'/'+(bounced?.[0] ?? targetId);
        if (bounced?.length) {
          // Even adjacent-tick jumps have an audible gap. Each link comes from a real ricochet.
          time = Math.max(time,(this.chains.get(chain) ?? -Infinity)+.075);
          group += bounced.length;
        }
      }
      // A five-bolt volley shares a release. Dense impacts and rapid-fire towers share mix space.
      if (time-(this.recent.get(group) ?? -Infinity)<(spacing[cue.id] ?? MIN_INTERVAL[cue.importance])) continue;
      const options = takes[cue.id], index = this.nextTake.get(cue.id) ?? 0;
      const recording = options?.[index] ?? cue.id;
      if (this.play(recording,cue.gain,cue.pitch,pan(cue.at),cue.importance,time,cue.id)) {
        if (options) this.nextTake.set(cue.id,(index+1)%options.length);
        if (cue.importance==='death' || cue.importance==='boss') this.makeRoomForDeath(time,cue.importance==='boss');
        this.recent.set(group,time);
        if (chain) this.chains.set(chain,time);
      }
    }
  }
}
