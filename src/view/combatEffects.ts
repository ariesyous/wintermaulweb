import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Sprite } from '@babylonjs/core/Sprites/sprite';
import { SpriteManager } from '@babylonjs/core/Sprites/spriteManager';
import type { Scene } from '@babylonjs/core/scene';
import { CELL, createCombatAtlas, Glyph } from '../art/combatAtlas';
import { deathStyle } from '../art/deaths';
import { terrainHeight, type Point } from '../game/map';
import { rainOfFire } from '../game/outland';
import { dazzle, kingsWrath } from '../game/dwarves';
import { mine, rocketBarrage, rocketVolley } from '../game/goblins';
import { HZ, shotStyle, stormSpells, type CombatEvent, type CreepKind, type DeathEvent, type Match, type Shot } from '../game/simulation';

import type { HumanTowerId, TowerId } from '../game/towers';

type Position = { x: number; y: number; z: number };
type WeaponEvent = Extract<CombatEvent, { shot: Shot }>;
interface WeaponArt { head: Glyph; color: number; size: number; height: number; arc: number; offset: number }
const weapon = (head: Glyph, color: number, size: number, height: number, arc = 0, offset = 0): WeaponArt =>
  ({head,color,size,height,arc,offset});
const weapons: Record<Exclude<HumanTowerId,'base'|'phoenix-egg'>,WeaponArt> = {
  arrow: weapon(Glyph.Arrow,0xffe2a0,1.24,2.04,.16,.35),
  venom: weapon(Glyph.Arrow,0x92d83c,1.3,2.12,.14,.55),
  cannon: weapon(Glyph.Shell,0xffad53,.83,2.10,1.65,.9),
  'siege-engine': weapon(Glyph.Rocket,0xff9d47,1.16,1.45,.45,1.04),
  boulder: weapon(Glyph.Rock,0xd9b88b,1.13,2.28,2.15),
  'earth-fury': weapon(Glyph.Rock,0xff9652,1.38,2.65,2.45),
  lightning: weapon(Glyph.Streak,0x5dcfff,.72,2.62),
  arcane: weapon(Glyph.Orb,0xc67bff,.90,2.91,.22),
  darkness: weapon(Glyph.Orb,0x875cf5,.83,2.57,.19),
  corruption: weapon(Glyph.Comet,0xa0cc43,1,2.69,.28),
  death: weapon(Glyph.Skull,0x83e49d,1.02,2.66,.34),
  'dalaran-guard': weapon(Glyph.Orb,0xe8a0ff,1.13,2.99,.32),
  frost: weapon(Glyph.Ice,0x89ddff,1.15,2.56,.39),
  cold: weapon(Glyph.Ice,0x5ecaff,1.36,2.74,.13),
  fire: weapon(Glyph.Comet,0xff872e,1.09,2.40,.79,.42),
  flame: weapon(Glyph.Comet,0xff6329,1.34,2.92,.46),
  'juvenile-phoenix': weapon(Glyph.Comet,0xffbd4d,.95,2.45,.33),
  knight: weapon(Glyph.Slash,0xc5e7fa,1.65,1.73),
};
// These units fire from their heads or weapons, below the Human tower muzzles.
const muzzleHeight: Partial<Record<TowerId,number>> = {
  'critter-stag':1.65, 'critter-frog':.67, 'critter-penguin':1.36, 'critter-pig':.76,
  'critter-lizard':.67, 'critter-snow-owl':1.42, 'critter-black-sheep':1.08,
  gnoll:1.48, 'gnoll-brute':1.67, 'gnoll-elite':1.67, 'gnoll-poacher':.94,
  'gnoll-assassin':.94, 'gnoll-warden':2.10, 'gnoll-leader':1.97,
  'aviary-hippogryph':1.49, 'aviary-gargoyle':1.44, 'aviary-gyrocopter':1.03, 'aviary-gryphon-rider':1.90,
  'aviary-batrider':1.15, 'aviary-harpy':1.31, 'aviary-wyvern':1.45, 'aviary-chimera':1.45, 'aviary-phoenix':1.52,
  'outland-grunt':1.5, 'outland-hatchling':1.21, 'outland-nether-drake':1.45, 'outland-warlock':1.82,
  'outland-raider':1.56, 'outland-champion':1.98, 'outland-warmachine':1.60, 'outland-rend':2.14, 'outland-magtheridon':1.90,
  'dwarf-undead':.85, 'dwarf-mortar':.78, 'dwarf-hunter':.82, 'dwarf-golden-hunter':.82,
  'dwarf-mountain':1.43, 'dwarf-warrior':1.13, 'dwarf-flying':1.03, 'dwarf-golem':1.15, 'dwarf-king':1.35,
  'goblin-sappers':.60, 'goblin-minelayer':.67, 'goblin-shredder':.85,
  'goblin-alchemist':1.11, 'goblin-blademaster':1.41, 'goblin-tinker':1.54,
  'forest-troll':1.32, 'forest-berserker':1.32, 'forest-trapper':1.02, 'forest-shadow-priest':1.70,
  'forest-warlord':1.38, 'forest-high-priest':1.76, 'forest-joker':1.70, 'forest-king':1.31, 'forest-emperor':1.46,
  'galaxy-shooter':1.00, 'galaxy-dancer':1.24, 'galaxy-bear':1.02, 'galaxy-crow':1.35,
  'galaxy-chaser':1.57, 'galaxy-runner':1.14, 'galaxy-mist':1.24, 'galaxy-moonlight':1.38, 'galaxy-creator':1.80,
};
const TAU = Math.PI * 2;
const WHITE = 0xfff6d8;
const SMOKE = 0x71676b;
const LIMIT = 1500;
function clamp(n: number) { return Math.max(0,Math.min(1,n)); }
function noise(seed: number, index: number) {
  let n = Math.imul(seed ^ Math.imul(index+1,0x9e3779b9),0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13),0xc2b2ae35);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function weaponArt(kind: HumanTowerId) {
  return kind === 'base' || kind === 'phoenix-egg' ? undefined : weapons[kind];
}
export function deathDuration(event: DeathEvent) {
  switch (deathStyle(event)) {
    case 'boss': return 1.65;
    case 'flying': return 1.05;
    case 'spirit': return .77;
    default: return .83;
  }
}
function pointOnShot(shot: Shot, art: WeaponArt, flying: boolean, kind: CreepKind, t: number): Position {
  const dx=shot.to.x-shot.from.x, dz=shot.to.z-shot.from.z;
  const targetHeight = kind === 'archimonde' ? 2.35 : flying ? 1.96 : kind === 'wisp' ? .83 : 1.05;
  const bounce = !!shot.bounced?.length;
  const offset = bounce ? 0 : Math.min(.5,art.offset / (Math.hypot(dx,dz) || 1));
  const u = t + (1-t)*offset;
  return {x:shot.from.x+dx*u, z:shot.from.z+dz*u,
    y:(bounce ? targetHeight : muzzleHeight[shot.kind] ?? art.height)*(1-t)+targetHeight*t+4*t*(1-t)*art.arc};
}

/** Reuse one batch of billboards. The visual clock and particle seeds never advance the match. */
export class CombatEffects {
  private readonly manager: SpriteManager;
  private readonly pool: Sprite[] = [];
  private readonly lastFlash = new Map<number,number>();
  private cues: Exclude<CombatEvent,DeathEvent>[] = [];
  private used = 0;
  private previousUsed = 0;
  private view: ArrayLike<number> = [];
  constructor(private scene: Scene, private inView: (p: Point, radius: number) => boolean) {
    this.manager = new SpriteManager('Battlefield combat','',LIMIT,CELL,scene,.005,Texture.BILINEAR_SAMPLINGMODE);
    this.manager.texture = createCombatAtlas(scene);
    this.manager.disableDepthWrite = true;
    this.manager.isPickable = false;
    this.manager.fogEnabled = false;
  }
  reset() {
    this.cues = [];
    this.lastFlash.clear();
    for (const sprite of this.pool) sprite.isVisible = false;
    this.previousUsed = 0;
  }
  private put(glyph: Glyph, p: Position, width: number, height: number, tint: number, alpha = 1, angle = 0) {
    if (this.used >= LIMIT || alpha < .025 || width <= .015 || height <= .015 || !this.inView(p,Math.max(width,height)/2)) return;
    let sprite = this.pool[this.used];
    if (!sprite) {
      sprite = new Sprite('combat',this.manager);
      this.pool.push(sprite);
    }
    this.used++;
    sprite.cellIndex = glyph; sprite.isVisible = true;
    sprite.position.set(p.x,p.y+terrainHeight(p),p.z); sprite.width = width; sprite.height = height; sprite.angle = angle;
    sprite.color.set((tint>>16&255)/255,(tint>>8&255)/255,(tint&255)/255,clamp(alpha));
  }
  private line(a: Position, b: Position, thickness: number, tint: number, alpha: number) {
    // A trail is a camera-facing rectangle. Project the two ends onto the camera's right and up axes.
    const dx=b.x-a.x, dy=b.y-a.y, dz=b.z-a.z, m=this.view;
    const x=dx*m[0]+dy*m[4]+dz*m[8], y=dx*m[1]+dy*m[5]+dz*m[9];
    this.put(Glyph.Streak,{x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2},
      Math.hypot(x,y)+thickness*.35,thickness,tint,alpha,Math.atan2(y,x));
  }
  private ring(p: Position, diameter: number, color: number, alpha: number) {
    this.put(Glyph.Ring,p,diameter,diameter*Math.sqrt(Math.max(0,1-this.view[5]**2)),color,alpha);
  }
  private burst(p: Position, age: number, duration: number, seed: number, count: number,
    glyph: Glyph, color: number, reach: number, size: number) {
    const f=age/duration;
    if (f<0 || f>=1) return;
    for (let i=0;i<count;i++) {
      const a=TAU*(i+noise(seed,i)*.65)/count, variation=.58+.60*noise(seed,i+23);
      const d=reach*variation*(1-(1-f)**2);
      const at={x:p.x+Math.cos(a)*d,z:p.z+Math.sin(a)*d,
        y:p.y+Math.sin(f*Math.PI)*reach*(.23+.60*noise(seed,i+47))};
      const s=size*variation*(glyph===Glyph.Smoke ? .6+f*1.7 : 1-f*.55);
      this.put(glyph,at,s,s,color,(1-f)**.8, a+f*variation*2);
    }
  }
  private lightning(from: Position, to: Position, id: number, alpha: number) {
    const dx=to.x-from.x, dz=to.z-from.z, dist=Math.hypot(dx,dz);
    const steps=Math.max(2,Math.min(9,Math.ceil(dist/1.15)));
    let last=from;
    for (let i=1;i<=steps;i++) {
      const f=i/steps, zig=i===steps ? 0 : (noise(id,i)-.5)*.66;
      const next={x:from.x+dx*f+dz/(dist||1)*zig,z:from.z+dz*f-dx/(dist||1)*zig,
        y:from.y+(to.y-from.y)*f+(i===steps ? 0 : (noise(id,i+11)-.5)*.57)};
      this.line(last,next,.30,0x258cea,alpha*.84);
      this.line(last,next,.10,0xdcffff,alpha);
      if (steps>3 && i===Math.floor(steps/2)) this.line(next,{x:next.x+dz/(dist||1)*.64,
        z:next.z-dx/(dist||1)*.64,y:next.y-.35},.095,0xa1f2ff,alpha*.78);
      last=next;
    }
  }
  private projectile(s: Shot, art: WeaponArt, flying: boolean, kind: CreepKind, tick: number) {
    if (tick<s.launchTick || tick>=s.landTick) return;
    const travel=s.landTick-s.launchTick, t=clamp((tick-s.launchTick)/travel);
    const at=(f:number)=>pointOnShot(s,art,flying,kind,clamp(f));
    const p=at(t), before=at(t-.006), after=at(t+.006), m=this.view;
    const dx=after.x-before.x, dy=after.y-before.y, dz=after.z-before.z;
    const angle=Math.atan2(dx*m[1]+dy*m[5]+dz*m[9],dx*m[0]+dy*m[4]+dz*m[8]);
    const {head,color,size}=art;
    if (head===Glyph.Streak) {
      this.lightning(at(0),p,s.id,.94);
      this.put(Glyph.Spark,p,.68,.68,0xd5ffff); return;
    }
    const solid = head===Glyph.Shell || head===Glyph.Rock || head===Glyph.Rocket;
    const tail=at(t-2.7/travel);
    if (solid) {
      for (let i=3;i>=1;i--) {
        const h=at(t-i*1.05/travel), scale=(.42+i*.12)*size;
        if (h.x===p.x && h.z===p.z) continue;
        this.put(Glyph.Smoke,h,scale,scale,head===Glyph.Rock ? 0x998b76 : SMOKE,.45-i*.075,i);
      }
      if (head===Glyph.Rocket) this.line(tail,p,.32,0xffab42,.95);
    } else {
      this.line(tail,p,head===Glyph.Arrow ? .12 : size*.42,color,.78);
      if (head!==Glyph.Arrow) {
        this.put(Glyph.Halo,p,size*1.5,size*1.5,color,.58);
        this.put(Glyph.Spark,tail,size*.40,size*.40,color,.65,angle);
      }
    }
    const spin = head===Glyph.Rock ? s.id+t*4 : head===Glyph.Orb ? s.id+t*3 : head===Glyph.Skull ? 0 : angle;
    this.put(head,p,size,size,solid || color===weapons.arrow.color ? 0xffffff : color,1,spin);
    if (head===Glyph.Comet || head===Glyph.Orb) this.put(Glyph.Halo,p,size*.40,size*.40,WHITE,.98);
  }
  private shotCue(e: WeaponEvent, age: number, art: WeaponArt) {
    const s=e.shot, launch=e.type==='launch', {head,color,size}=art;
    const p=pointOnShot(s,art,e.flying,e.targetKind,launch ? 0 : 1);
    if (launch) {
      const alpha=1-age/.17;
      this.put(head===Glyph.Arrow ? Glyph.Spark : Glyph.Halo,p,size*1.42,size*1.42,color,alpha*.88,s.id);
      if (head!==Glyph.Arrow) this.put(Glyph.Spark,p,size*.82,size*.82,WHITE,alpha,s.id);
      return;
    }
    const f=clamp(age/.38);
    if (head===Glyph.Streak) this.lightning(pointOnShot(s,art,e.flying,e.targetKind,0),p,s.id,(1-clamp(age/.19))*.94);
    if (head===Glyph.Slash) {
      this.put(Glyph.Slash,p,2.4,2.4,color,1-f,s.id%2 ? -.3 : .7);
      this.burst(p,age,.30,s.id,4,Glyph.Spark,WHITE,.75,.31); return;
    }
    if (head===Glyph.Shell || head===Glyph.Rocket || head===Glyph.Rock) {
      this.burst(p,age,.52,s.id,5,Glyph.Smoke,SMOKE,1.05,1.01);
      this.burst(p,age,.42,s.id+2,6,Glyph.Chip,head===Glyph.Rock ? 0xc4ad8b : 0xffc578,1.32,.42);
      this.ring({x:p.x,y:.19,z:p.z},(.6+f*2.45)*size,color,(1-f)*.76);
    } else if (head===Glyph.Ice) {
      this.burst(p,age,.43,s.id,6,Glyph.Ice,color,1.02,.62);
    } else if (head===Glyph.Arrow) {
      this.burst(p,age,.25,s.id,3,color===weapons.venom.color ? Glyph.Halo : Glyph.Chip,color,.54,.33);
    } else {
      this.burst(p,age,.39,s.id,5,head===Glyph.Comet ? Glyph.Flame : Glyph.Spark,color,.95,.53);
      if (head===Glyph.Orb || head===Glyph.Skull) this.put(Glyph.Ring,p,.6+1.25*f,.6+1.25*f,color,(1-f)*.83,f*1.5);
    }
    this.put(Glyph.Halo,p,size*(1.8+f),size*(1.8+f),color,(1-f)*.84);
    this.put(Glyph.Spark,p,size*1.13,size*1.13,WHITE,1-age/.19,s.id);
  }
  private death(e: DeathEvent, age: number) {
    const style=deathStyle(e), base={...e.at,y:.19};
    const f=clamp(age/deathDuration(e));
    if (style==='spirit') {
      const fire=e.kind==='fire-spirit', color=fire ? 0xff8b35 : 0x65e7ff;
      const core={...e.at,y:.83+f*.95};
      this.ring(base,.54+2.65*f,color,(1-f)*.77);
      this.put(Glyph.Halo,core,2.1*(1-f),2.1*(1-f),color,.83*(1-f));
      // The motes separate from the body, spiral upward, and wink out at different heights.
      for (let i=0;i<8;i++) {
        const a=e.id+i*TAU/8+f*2.6, radius=.14+Math.sin(f*Math.PI*.69)*(.50+noise(e.id,i)*.63);
        const p={x:core.x+Math.cos(a)*radius,y:core.y+f*(.5+noise(e.id,i+17)*1.22),z:core.z+Math.sin(a)*radius};
        const size=(.40+.16*noise(e.id,i))*(1-f*.6);
        this.put(Glyph.Halo,p,size*1.7,size*1.7,color,1-f);
        this.put(fire ? Glyph.Flame : Glyph.Spark,p,size,size,fire ? 0xffdc83 : 0xe0ffff,1-f*.9,a);
      }
    } else if (style==='boss') {
      const core={...e.at,y:1.72+f*.67};
      this.burst(core,age,1.47,e.id,12,Glyph.Spark,0x85f59a,2.28,.74);
      this.put(Glyph.Halo,core,3.1*(1-f),3.1*(1-f),0x57ed85,.83*(1-f));
      const crash=age-.55, wave=clamp(crash/.95);
      if (crash>=0) {
        this.ring(base,1+7.9*wave,0x4fae77,(1-wave)*.92);
        this.ring(base,.65+6.8*wave,0xccffaf,(1-wave)*.84);
        this.burst(base,crash,.85,e.id,7,Glyph.Smoke,0x736979,2.0,1.35);
        this.burst(base,crash,1.07,e.id+6,9,Glyph.Flame,0x9dff83,2.4,1.02);
      }
    } else {
      const air=style==='flying', heavy=style==='construct', impact=age-(air ? .47 : .16);
      this.burst(base,impact,.52,e.id,heavy ? 7 : 5,Glyph.Smoke,heavy ? 0x888186 : 0xb2afb0,air ? 1.19 : .85,.75);
      if (heavy) this.burst({...base,y:.72},age,.58,e.id,7,Glyph.Chip,0xd2af86,1.29,.43);
    }
  }
  render(game: Match, tick: number, events: readonly CombatEvent[], deaths: Iterable<DeathEvent>) {
    this.view=this.scene.activeCamera!.getViewMatrix().m;
    this.used=0;
    for (const e of events) {
      if (e.type==='death') continue;
      if (e.type==='launch') {
        if (e.shot.bounced?.length || shotStyle(e.shot)==='knight') continue;
        // A multishot volley shares a muzzle, and a rapid-fire muzzle stays lit between shots.
        const last=this.lastFlash.get(e.shot.sourceId);
        if (last!==undefined && e.tick-last<3) continue;
        this.lastFlash.set(e.shot.sourceId,e.tick);
      }
      this.cues.push(e);
    }
    this.cues=this.cues.filter(e=>tick-e.tick<(e.type==='launch' ? .17 : e.type==='immolation' ? .64 : .52)*HZ);
    if (this.cues.length>160) this.cues.splice(0,this.cues.length-160);
    for (const s of game.shots) {
      const art=weaponArt(shotStyle(s));
      if (art && game.tick>=s.launchTick) this.projectile(s,art,game.wave.flying,game.wave.id,tick);
    }
    for (const e of deaths) this.death(e,(tick-e.tick)/HZ);
    for (const storm of game.storms) {
      const {radius,interval}=stormSpells[storm.kind];
      const base={x:storm.x,y:.17,z:storm.z}, rain=storm.kind==='monsoon';
      const color=rain ? 0x9de5f6 : 0xddb5ff;
      const remaining=clamp((storm.nextPulse-tick)/(interval*HZ));
      if (rain || storm.kind==='star-wave') this.ring(base,2*radius/64,color,.26);
      for(let i=0;i<5;i++) {
        const seed=storm.sourceId+storm.nextPulse, a=TAU*noise(seed,i), r=Math.sqrt(noise(seed,i+5))*radius/64;
        const at={x:base.x+r*Math.cos(a),y:.25+remaining*3.4,z:base.z+r*Math.sin(a)};
        if (rain && remaining<.32) this.lightning({...at,x:at.x-.4,y:3.7},{...at,y:.26},seed+i,.67);
        else this.put(rain?Glyph.Streak:Glyph.Spark,at,rain?.43:.51,rain?.15:.77,color,.72);
      }
    }
    for (const b of game.bombardments) {
      const base={x:b.x,y:.16,z:b.z};
      if (b.kind === 'mine') {
        const fuse=clamp((b.landTick-tick)/(mine.fuse*HZ));
        this.put(Glyph.Shell,base,.47,.47,0x836349,1);
        this.put(Glyph.Spark,{...base,y:.27},.24,.24,0xffab53,.65+.3*Math.cos(fuse*28));
      } else {
        const radius=(b.kind==='dazzle' ? dazzle.radius : rocketBarrage.radius)/64;
        const color=b.kind==='dazzle' ? 0xa7eaff : 0xffba61;
        const progress=clamp(1+(tick-b.landTick)/(HZ*.5));
        this.ring(base,2*radius,color,.24);
        for (let i=0;i<3;i++) {
          const a=(b.pulses*3+i)*2.4+b.sourceId;
          const fall=clamp((b.landTick+b.pulses*rocketVolley.interval*HZ-tick)/(HZ*rocketVolley.interval));
          this.put(Glyph.Comet,{x:b.x+Math.cos(a)*radius*.65,y:.19+fall*3.5,z:b.z+Math.sin(a)*radius*.65},
            .39,.75,color,progress);
        }
      }
    }
    for (const w of game.shockwaves) {
      const distance=Math.min(kingsWrath.length,Math.max(0,tick-w.start)/HZ*kingsWrath.speed);
      const radius=(kingsWrath.startRadius+(kingsWrath.endRadius-kingsWrath.startRadius)*distance/kingsWrath.length)/64;
      for (let i=-2;i<=2;i++) {
        const offset=i*radius/2;
        this.put(Glyph.Rock,{x:w.x+w.dx*distance/64+w.dz*offset,y:.35,z:w.z+w.dz*distance/64-w.dx*offset},
          .58,.70,0xd5af74,.86);
      }
    }
    for (const fire of game.fires) {
      const fade=clamp((fire.expires-tick)/10), base={x:fire.x,y:.15,z:fire.z};
      if (fire.kind === 'rain-of-fire') {
        // A0DT calls one wave of nine falling shards over the ground-targeted area.
        const fall = clamp((fire.impactTick-tick)/(rainOfFire.delay*HZ));
        this.ring(base,2*rainOfFire.radius/64,0xcc6234,fade*.5);
        for (let i=0;i<rainOfFire.shards;i++) {
          const angle=i*2.4+fire.expires, radius=Math.sqrt(i/rainOfFire.shards)*rainOfFire.radius/64;
          this.put(Glyph.Comet,{x:base.x+Math.cos(angle)*radius,y:.22+fall*4.6,z:base.z+Math.sin(angle)*radius},
            .62,1.05,0xffa338,fade);
        }
        continue;
      }
      this.put(Glyph.Halo,base,2.55,1.7,0xf26326,.69*fade);
      for (let i=0;i<5;i++) {
        const a=i*2.4+fire.expires, h=.8+.22*Math.sin(tick*.32+i);
        this.put(Glyph.Flame,{x:base.x+Math.cos(a)*.65,y:.22+h*.27,z:base.z+Math.sin(a)*.65},
          .75,h, i%2 ? 0xffb242 : 0xff7226,fade,.12*Math.sin(tick*.21+i));
      }
    }
    for (const e of this.cues) {
      const age=(tick-e.tick)/HZ;
      if (e.type==='immolation') {
        const f=clamp(age/.64);
        const star=game.towers.some(t => t.id === e.sourceId && t.kind === 'galaxy-night-star');
        this.ring({...e.at,y:.23},.9+8.4*f,star?0xb393ed:0xff9b32,(1-f)*.85);
        this.burst({...e.at,y:.6},age,.62,e.sourceId+e.tick,9,star?Glyph.Spark:Glyph.Flame,star?0xe4c7ff:0xffaa38,3.85,1.1);
      } else {
        const art=weaponArt(shotStyle(e.shot));
        if (art) this.shotCue(e,age,art);
      }
    }
    for (let i=this.used;i<this.previousUsed;i++) this.pool[i].isVisible=false;
    this.previousUsed=this.used;
  }
}
