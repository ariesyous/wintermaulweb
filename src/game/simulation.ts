import {
  CLASSIC, DAMAGE_MULTIPLIERS, HUMAN_BUILDER, WAVES,
  armorDamageFactor, classicWaveReward, leakLives, sellRefund,
} from './reference';
import { RACES, TOWERS, blueprintCost, buildPath, weaponFor, weaponStyle, type HumanTowerId, type RaceId, type TowerAttack, type TowerId } from './towers';
import { allies, type Companion } from './orcs';
import { gyroLightning } from './aviaries';
import { bloodlust, rainOfFire } from './outland';
import { dazzle, forge, kingsWrath, superiority } from './dwarves';
import { bash, emperorRally, jokerRally, monsoon } from './forest-trolls';
import { moonstorm, starburn, starfall, starWave } from './galaxy';
import { acidBomb, goblinAllies, mine, mirrorImage, pocketFactory, rocketBarrage, rocketVolley, sapperBlast } from './goblins';
import type { WaveId } from './waves';
import { LaneRoutes, overlaps } from './lane';
import { playBot, type Defender, type Seat } from './team';
import { buildArea, canBuildOnTerrain, distance, lanes, mapBounds, type Lane, type LaneId, type Point } from './map';

export type TowerKind = TowerId;
export type CreepKind = WaveId;
export { blueprintCost };
export type Phase = 'prepare' | 'wave' | 'complete' | 'defeat';
export const HZ = 30;
const dt = 1 / HZ;
type Work = 'queued' | 'building' | 'upgrading' | 'ready';
const summonUnits = {...allies,...goblinAllies};
export type SummonKind = keyof typeof summonUnits;

export interface Tower extends Point {
  owner: number;
  id: number; kind: TowerKind; blueprint: TowerKind; work: Work; remaining: number;
  totalPaid: number; recentPaid: number; nextAttack: number; targetId: number;
  /** Current construction stage. kind remains the completed form during an upgrade. */
  building: TowerKind;
  berserkAt?: number;
  summonReadyAt?: number;
  spellReadyAt?: number;
  starWaveHits?: number;
  bloodlustUntil?: number;
  bloodlustDisabled?: boolean;
}
export interface Summon extends Point {
  id:number; owner:number; kind:SummonKind; home:Point; expires:number; nextAttack:number; heading:number; moving:boolean;
}
export interface Creep extends Point {
  branch: number;
  id: number; kind: CreepKind; hp: number; maxHp: number; stage: number;
  path: Point[]; next: number; heading: number;
  poison: {expires:number; pulse:number}[];
  frostUntil: number; coldUntil: number;
  rainBurn?: { expires: number; pulse: number };
  acid?: { expires: number; pulse: number };
  stunUntil?: number;
}
export interface Shot {
  id: number; sourceId: number; kind: TowerKind; from: Point; to: Point; targetId: number;
  launchTick: number; landTick: number; damage: number;
  weapon: TowerAttack; bounced?: number[];
  /** A spell or summoned unit can use a different attack effect from its owning tower. */
  effect?: HumanTowerId;
}
export const shotStyle = (shot: Shot) => shot.effect ?? weaponStyle(shot.kind);
/** World-space combat cues are reported at the tick they happen, even between rendered frames. */
export type CombatEvent =
  | { type: 'launch' | 'impact'; tick: number; shot: Shot; flying: boolean; targetKind: CreepKind }
  | { type: 'immolation'; tick: number; sourceId: number; at: Point }
  | { type: 'death'; tick: number; id: number; kind: CreepKind; at: Point; heading: number; flying: boolean };
export type DeathEvent = Extract<CombatEvent, { type: 'death' }>;
type ReportCombat = (event: CombatEvent) => void;
type GroundFire = Point & { expires: number } & (
  { kind: 'flame'; pulse: number } | { kind: 'rain-of-fire'; impactTick: number }
);
type Bombardment = Point & { sourceId:number; landTick:number } & (
  {kind:'mine'} | {kind:'dazzle'|'rockets'; pulses:number; stunned:Set<number>}
);
interface Shockwave extends Point { dx:number; dz:number; start:number; hit:Set<number> }
export const stormSpells = {
  monsoon, 'star-wave':starWave,
  'galaxy-chaser':{...starfall,damage:100}, 'galaxy-mist':{...starfall,damage:300},
};
interface Storm extends Point { kind:keyof typeof stormSpells; sourceId:number; nextPulse:number; pulsesLeft:number }
export interface Result { ok: boolean; text: string; id?: number; destination?: Point }
const yes = (text: string, id?: number): Result => ({ ok: true, text, id });
const no = (text: string): Result => ({ ok: false, text });
const point = (p: Point): Point => ({ x: p.x, z: p.z });

function move(p: Point, target: Point, amount: number): number {
  const length = distance(p, target);
  const travel = Math.min(amount, length);
  if (length > 0) {
    p.x += (target.x - p.x) * travel / length;
    p.z += (target.z - p.z) * travel / length;
  }
  return amount - travel;
}

export class Match {
  readonly defenders: Defender[];
  private readonly activeLanes: Lane[];
  private readonly entranceOwners: number[];
  lives: number = CLASSIC.startingLives;
  lumber = 0;
  bossBoarded = false;
  phase: Phase = 'prepare';
  waveIndex = 0;
  tick = 0;
  prepareTicks: number = CLASSIC.firstBuildSeconds * HZ;
  spawned = 0;
  kills = 0;
  leaks = 0;
  waveKills = 0;
  lastReward = 0;
  towers: Tower[] = [];
  creeps: Creep[] = [];
  shots: Shot[] = [];
  summons: Summon[] = [];
  fires: GroundFire[] = [];
  bombardments: Bombardment[] = [];
  shockwaves: Shockwave[] = [];
  storms: Storm[] = [];
  heldFootprints: Point[] = [];
  routes: LaneRoutes;
  routeRevision = 0;
  notice = '';
  noticeSerial = 0;
  private nextSpawn = 0;
  private nextId = 1;
  private seed: number;
  constructor(seed = 51401, race: RaceId = 'human', position: LaneId = 'gray',
    team: readonly Seat[] = [{race,position,bot:false}], readonly localPlayer = 0) {
    if (!team[localPlayer] || new Set(team.map(s => s.position)).size !== team.length) throw Error('Invalid defender positions.');
    this.seed = seed >>> 0;
    this.defenders = team.map(seat => ({...seat,gold:lanes[seat.position].startingGold,
      builder:{...lanes[seat.position].center,heading:0,moving:false},nextBotOrder:0,nextSite:0}));
    this.activeLanes = team.map(seat => lanes[seat.position]);
    this.entranceOwners = this.activeLanes.flatMap((area,owner) => area.routes.map(() => owner));
    this.routes = new LaneRoutes([], this.activeLanes);
  }

  get race() { return this.defenders[this.localPlayer].race; }
  get lane() { return this.activeLanes[this.localPlayer]; }
  get builder() { return this.defenders[this.localPlayer].builder; }
  get gold() { return this.defenders[this.localPlayer].gold; }
  set gold(amount: number) { this.defenders[this.localPlayer].gold = amount; }

  get faction() { return RACES[this.race]; }
  get wave() { return WAVES[this.waveIndex]; }
  get waveCount() { return this.wave.count * this.routes.chains.length; }
  get ended() { return this.phase === 'complete' || this.phase === 'defeat'; }
  get secondsLeft() { return Math.ceil(this.prepareTicks / HZ); }
  get clearedWaves() { return this.phase === 'complete' ? WAVES.length : this.waveIndex; }

  private notify(message: string) { this.notice = message; this.noticeSerial++; }
  private roll(sides: number) {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0;
    return 1 + Math.floor(this.seed / 4294967296 * sides);
  }

  private updateRoutes() {
    this.routes = new LaneRoutes([...this.towers.filter(t => t.work !== 'queued'), ...this.heldFootprints], this.activeLanes, this.routes);
    this.routeRevision++;
    if (!this.wave.flying) for (const c of this.creeps) this.repath(c);
  }

  private repath(c: Creep) {
    c.path = this.wave.flying ? [this.routes.node(c.stage,c.branch).center] : this.routes.path(c,c.stage,c.branch);
    c.next = 0;
  }

  private checkFootprint(p: Point, except?: Tower): Result {
    if (!canBuildOnTerrain(p))
      return no('Build on open ground and keep the checkpoints clear.');
    if (this.towers.some(t => t !== except && overlaps(t, p))) return no('A tower already occupies this spot.');
    const replacingHeld = this.heldFootprints.some(h => h.x === p.x && h.z === p.z);
    if (this.heldFootprints.some(h => overlaps(h, p) && (h.x !== p.x || h.z !== p.z)))
      return no('A sold tower still holds this footprint until the creeps pass.');
    if (!replacingHeld && this.creeps.some(c => distance(c, p) <= CLASSIC.antiJuggleRadius / 64)) return no('A creep is too close to build here.');
    const trial = new LaneRoutes([...this.towers.filter(t => t !== except), ...this.heldFootprints, p], this.activeLanes, this.routes);
    if (!trial.open || (!this.wave.flying && this.creeps.some(c => trial.steps(c, c.stage, c.branch) < 0)))
      return no('This tower would block the route. Leave a way through the checkpoints.');
    return yes('Ready to build');
  }

  checkPlacement(p: Point, kind: TowerKind, player = this.localPlayer): Result {
    if (this.ended) return no('The match has ended.');
    const defender = this.defenders[player];
    if (this.defenders.length > 1 && buildArea(p)?.id !== defender.position) return no('Build inside your own defender lane.');
    if (!RACES[defender.race].catalog.includes(kind)) return no('This tower belongs to a different race.');
    if (defender.gold < blueprintCost(kind)) return no('You need more gold for this blueprint.');
    return this.checkFootprint(p);
  }

  build(p: Point, kind: TowerKind = this.faction.quick[0], player = this.localPlayer): Result {
    const check = this.checkPlacement(p, kind, player);
    if (!check.ok) return check;
    const price = blueprintCost(kind);
    const first = buildPath(kind)[0];
    const tower: Tower = {
      ...point(p), owner:player, id: this.nextId++, kind: first, building: first, blueprint: kind, work: 'queued',
      remaining: TOWERS[first].buildTime, totalPaid: price,
      recentPaid: this.phase === 'prepare' ? price : 0, targetId: 0, nextAttack: 0,
    };
    this.defenders[player].gold -= price;
    this.towers.push(tower);
    this.defenders[player].goal = undefined;
    return yes('Construction queued.', tower.id);
  }

  moveBuilder(p: Point, player = this.localPlayer): Result {
    if (this.ended) return no('The match has ended.');
    const defender = this.defenders[player];
    defender.goal = {x: Math.max(mapBounds.minX, Math.min(mapBounds.maxX, p.x)),
      z: Math.max(mapBounds.minZ, Math.min(mapBounds.maxZ, p.z))};
    return { ok: true, text: 'Builder moving.', destination: defender.goal };
  }

  canUpgrade(t: Tower, kind: TowerKind, player = this.localPlayer) { return t.owner === player && t.work === 'ready' && TOWERS[t.kind].upgrades.includes(kind); }

  toggleBloodlust(id: number, player = this.localPlayer): Result {
    const caster = this.towers.find(t => t.id === id && t.owner === player && t.kind === 'outland-warlock' && t.work === 'ready');
    if (!caster || this.ended) return no('Select a finished Chaos Warlock.');
    caster.bloodlustDisabled = !caster.bloodlustDisabled;
    return yes('Bloodlust autocast '+(caster.bloodlustDisabled ? 'off.' : 'on.'));
  }

  summonCompanion(id: number, kind: Companion, player = this.localPlayer): Result {
    const t = this.towers.find(t => t.id === id && t.owner === player && t.kind === 'orc-rexxar' && t.work === 'ready');
    if (!t || this.ended) return no('Select a finished Rexxar to summon a companion.');
    if ((t.summonReadyAt ?? 0) > this.tick) return no('Rexxar is recovering mana.');
    // All three abilities cost his entire 50 mana. He recovers one mana per second.
    t.summonReadyAt = this.tick + 50*HZ;
    this.addSummon(t.id,kind,t,30);
    return yes(allies[kind].name+' summoned.');
  }

  private addSummon(owner: number, kind: SummonKind, at: Point, seconds: number) {
    this.summons.push({...point(at),home:point(at),id:this.nextId++,owner,kind,expires:this.tick+seconds*HZ,nextAttack:this.tick,heading:0,moving:false});
  }

  upgrade(id: number, kind: TowerKind): Result { return this.upgradeGroup([id], kind); }

  upgradeGroup(ids: readonly number[], kind: TowerKind, player = this.localPlayer): Result {
    const selected = new Set(ids);
    const towers = this.towers.filter(t => selected.has(t.id) && this.canUpgrade(t,kind,player));
    if (this.ended || !towers.length) return no('Select a finished tower with this upgrade.');
    const unitCost = TOWERS[kind].cost;
    const cost = unitCost * towers.length;
    if (this.defenders[player].gold < cost) return no('You need more gold for this upgrade.');
    this.defenders[player].gold -= cost;
    for (const t of towers) {
      t.totalPaid += unitCost;
      if (this.phase === 'prepare') t.recentPaid += unitCost;
      t.blueprint = kind;
      t.building = kind;
      t.work = 'upgrading';
      t.remaining = TOWERS[kind].buildTime;
    }
    return yes('Upgrade started.', towers[0].id);
  }

  focusFire(ids: readonly number[], creepId: number, player = this.localPlayer): Result {
    const creep = this.creeps.find(c => c.id === creepId);
    if (!creep || this.ended) return no('Select a living target.');
    const selected = new Set(ids);
    let ordered = 0;
    for (const t of this.towers) {
      const weapon = weaponFor(t.kind,this.wave.flying);
      if (t.owner === player && selected.has(t.id) && t.kind !== 'venom' && t.kind !== 'cold' && t.work === 'ready' && weapon && distance(t,creep)*64 <= weapon.range) {
        t.targetId = creep.id;
        ordered++;
      }
    }
    return ordered ? yes(`Focus fire · ${ordered} ${ordered === 1 ? 'tower' : 'towers'}`) : no('No selected weapon can reach that enemy.');
  }

  refund(t: Tower): number {
    return t.work === 'queued' || TOWERS[t.kind].fullRefund ? t.totalPaid : sellRefund(t.totalPaid, t.recentPaid);
  }

  sell(id: number, player = this.localPlayer): Result {
    const t = this.towers.find(tower => tower.id === id && tower.owner === player);
    if (this.ended || !t) return no('Select a tower to sell.');
    const refund = this.refund(t);
    this.defenders[player].gold += refund;
    this.towers = this.towers.filter(tower => tower !== t);
    if (t.work !== 'queued' && this.phase === 'wave') this.heldFootprints.push(point(t));
    this.updateRoutes();
    this.releaseFootprints();
    return yes(`Tower sold for ${refund} gold.`);
  }

  private releaseFootprints() {
    for (const held of [...this.heldFootprints]) {
      const rest = this.heldFootprints.filter(h => h !== held);
      const trial = new LaneRoutes([...this.towers.filter(t => t.work !== 'queued'), ...rest], this.activeLanes, this.routes);
      if (!this.wave.flying && this.creeps.some(c => trial.steps(c,c.stage,c.branch) < this.routes.steps(c,c.stage,c.branch))) continue;
      this.heldFootprints = rest;
      this.updateRoutes();
    }
  }

  startWave(): Result {
    if (this.phase !== 'prepare') return no('A wave can only start during preparation.');
    this.phase = 'wave';
    this.prepareTicks = 0;
    this.spawned = 0;
    this.waveKills = 0;
    this.nextSpawn = this.tick;
    for (const tower of this.towers) tower.recentPaid = 0;
    return yes(`Wave ${this.waveIndex + 1} started.`);
  }

  private advanceBuilder(defender: Defender, player: number) {
    const job = this.towers.find(t => t.owner === player && (t.work === 'queued' || t.work === 'building'));
    const destination = job ?? defender.goal;
    defender.builder.moving = false;
    if (destination) {
      const d = distance(defender.builder, destination);
      const reach = job ? 1.25 : 0.03;
      if (d > reach + 0.000001) {
        defender.builder.heading = Math.atan2(destination.x - defender.builder.x, destination.z - defender.builder.z);
        defender.builder.moving = true;
        move(defender.builder, destination, Math.min(d - reach, HUMAN_BUILDER.speed / 64 * dt));
      } else if (job?.work === 'queued') {
        const check = this.checkFootprint(job, job);
        if (!check.ok) {
          defender.gold += job.totalPaid;
          this.towers = this.towers.filter(t => t !== job);
          this.notify(check.text + ' Construction refunded.');
        } else {
          this.heldFootprints = this.heldFootprints.filter(p => p.x !== job.x || p.z !== job.z);
          job.work = 'building';
          this.updateRoutes();
        }
      } else if (!job) defender.goal = undefined;
    }
  }

  private construction() {
    this.defenders.forEach((defender,player) => this.advanceBuilder(defender,player));
    for (const t of this.towers) {
      if (t.work !== 'building' && t.work !== 'upgrading') continue;
      t.remaining -= dt;
      if (t.remaining > 0.00001) continue;
      t.kind = t.building;
      if (t.kind !== t.blueprint) {
        const path = buildPath(t.blueprint);
        t.building = path[path.indexOf(t.kind) + 1];
        t.work = 'upgrading';
        t.remaining = TOWERS[t.building].buildTime;
      } else {
        t.kind = t.blueprint;
        t.work = 'ready';
        t.remaining = 0;
        if (t.kind === 'goblin-factory') t.summonReadyAt = this.tick + pocketFactory.interval*HZ;
        if (t.kind === 'goblin-minelayer') t.spellReadyAt = this.tick + mine.recharge*HZ;
      }
    }
  }

  private spawn() {
    for (const [branch,chain] of this.routes.chains.entries()) {
      const c: Creep = {
        ...chain[0].center, branch, id: this.nextId++, kind: this.wave.id, hp: this.wave.hp, maxHp: this.wave.hp,
        stage: 0, next: 0, path: [], heading: Math.PI, poison: [], frostUntil: 0, coldUntil: 0,
      };
      this.repath(c);
      this.creeps.push(c);
      this.spawned++;
    }
    this.nextSpawn = this.tick + Math.round(CLASSIC.spawnInterval * HZ);
  }

  private advanceCreeps() {
    for (const c of this.creeps) {
      c.hp = Math.min(c.maxHp, c.hp + this.wave.hpRegenPerSecond * dt);
      if (this.tick <= (c.stunUntil ?? 0)) continue;
      const frost = (this.tick < c.frostUntil ? .75 : 1) * (this.tick < c.coldUntil ? .75 : 1);
      const slow = c.poison.length ? .7 : 1;
      let amount = Math.max(125,this.wave.speed * frost * slow) / 64 * dt;
      const stages = this.routes.chains[c.branch].length - 1;
      while (amount > 0.000001 && c.stage < stages) {
        const target = c.path[c.next];
        if (!target || this.routes.entered(c,c.stage,c.branch)) {
          const teleport = this.routes.node(c.stage,c.branch).teleport;
          c.stage++;
          if (c.stage < stages) {
            if (teleport) Object.assign(c,this.routes.node(c.stage,c.branch).center);
            this.repath(c);
          }
          continue;
        }
        const d = distance(c, target);
        if (d > 0.001) c.heading = Math.atan2(target.x - c.x, target.z - c.z);
        amount = move(c, target, amount);
        if (distance(c, target) < 0.000001) c.next++;
      }
      if (c.stage === stages) {
        if (this.wave.category === 'boss') { this.bossBoarded = true; this.lives = 0; }
        else this.lives = Math.max(0, this.lives - leakLives(c.hp, c.maxHp, this.wave.category === 'champion'));
        this.leaks++;
      }
    }
    this.creeps = this.creeps.filter(c => c.stage < this.routes.chains[c.branch].length - 1);
  }

  private remainingRoute(c: Creep): number {
    let remaining = this.routes.remainingAfter(c.stage,c.branch,this.wave.flying);
    let from: Point = c;
    for (let i = c.next; i < c.path.length; i++) {
      remaining += distance(from,c.path[i]);
      from = c.path[i];
    }
    return remaining;
  }

  private chooseTarget(t: Tower, candidates: Creep[]): Creep {
    if (t.kind === 'venom') return candidates[this.roll(candidates.length)-1];
    if (t.kind === 'cold') return candidates.reduce((best,c) => this.remainingRoute(c) < this.remainingRoute(best) ? c : best);
    return candidates.find(c => c.id === t.targetId) ??
      candidates.reduce((best,c) => distance(t,c) < distance(t,best) ? c : best);
  }

  private launch(sourceId: number, kind: TowerKind, from: Point, target: Creep, weapon: TowerAttack, damage: number, bounced?: number[], effect?: HumanTowerId) {
    const launchTick = this.tick + (bounced?.length ? 0 : Math.round(weapon.damagePoint * HZ));
    const travel = weapon.projectileSpeed ? Math.max(1,Math.round(distance(from,target)*64/weapon.projectileSpeed*HZ)) : 0;
    this.shots.push({
      id:this.nextId++, sourceId, kind, weapon, damage, from:point(from), to:point(target), targetId:target.id,
      launchTick, landTick:launchTick+travel, bounced, effect,
    });
  }

  private leadership(at: Point, chiefs: readonly Tower[]) {
    return chiefs.some(chief => distance(chief,at)*64 <= 1000) ? .25 : 0;
  }

  private fireSummons(chiefs: readonly Tower[]) {
    for (const unit of this.summons) {
      const {weapon,style,acquire,speed,ownerKind} = summonUnits[unit.kind];
      const mobile = speed > 0;
      let target:Creep | undefined;
      let nearest=acquire/64;
      if (this.wave.flying ? weapon.air : weapon.ground) for (const c of this.creeps) {
        if (c.hp <= 0 || (unit.kind === 'mecha-goblin' && distance(c,unit.home)*64 > pocketFactory.leash)) continue;
        const d=distance(c,unit);
        if (d>nearest || (target && d===nearest)) continue;
        target=c;
        nearest=d;
      }
      const destination = target || (mobile && this.towers.find(t => t.id === unit.owner));
      unit.moving = false;
      if (!destination) continue;
      const gap = distance(unit,destination);
      const reach = target ? weapon.range/64 : 1;
      if (gap > .01) unit.heading = Math.atan2(destination.x-unit.x,destination.z-unit.z);
      if (gap > reach && mobile) {
        unit.moving = true;
        move(unit,destination,Math.min(gap-reach,speed/64*dt));
      } else if (target && gap <= reach && this.tick >= unit.nextAttack) {
        unit.nextAttack = this.tick + Math.max(1,weapon.damagePoint*HZ,weapon.cooldown*HZ/(1+this.leadership(unit,chiefs)));
        const damage = (weapon.damageBase+1)*DAMAGE_MULTIPLIERS[weapon.type][this.wave.armorType]*armorDamageFactor(this.wave.armor);
        this.launch(unit.id,ownerKind,unit,target,weapon,damage,undefined,style);
      }
    }
  }

  private fireWeapons(moonlights: readonly Tower[], report?: ReportCombat) {
    const chiefs = this.towers.filter(t => t.kind === 'orc-chieftain' && t.work === 'ready');
    const forges = this.towers.filter(t => t.kind === 'dwarf-blacksmith' && t.work === 'ready');
    const rallies = this.towers.filter(t =>
      t.work === 'ready' && (t.kind === 'forest-joker' || t.kind === 'forest-emperor'));
    if (this.defenders.some(d => d.race === 'outland')) this.castBloodlust();
    for (const t of this.towers) {
      if (t.work !== 'ready' || this.tick < t.nextAttack) continue;
      if (t.kind === 'phoenix-egg' || t.kind === 'galaxy-night-star') {
        t.nextAttack = this.tick + HZ;
        let burned = false;
        const nightStar=t.kind === 'galaxy-night-star';
        if (nightStar || (!this.wave.flying && this.wave.organic)) for (const c of this.creeps) {
          if (c.hp <= 0 || distance(t,c)*64 > TOWERS[t.kind].supportRange!) continue;
          burned = true;
          c.hp -= this.spellDamage(nightStar ? starburn.damage+this.moonstormBonus(c,moonlights) : 200);
        }
        if (burned) report?.({type:'immolation',tick:this.tick,sourceId:t.id,at:point(t)});
        continue;
      }
      const weapon = weaponFor(t.kind,this.wave.flying);
      if (!weapon) continue;
      const candidates = this.creeps.filter(c => c.hp > 0 && distance(t,c)*64 <= weapon.range);
      if (!candidates.length) continue;
      const target = this.chooseTarget(t,candidates);
      t.targetId = target.id;
      if (this.tick >= (t.spellReadyAt ?? 0) && this.castAttackSpell(t,target,weapon,report)) continue;
      if (t.kind === 'aviary-gyrocopter' && this.tick >= (t.spellReadyAt ?? 0)) {
        // GenericAttack orders Chain Lightning before the ordinary attack reaches its damage point.
        t.spellReadyAt = this.tick + gyroLightning.cooldown*HZ;
        t.nextAttack = this.tick + 1;
        this.launch(t.id,t.kind,t,target,{...weapon,damagePoint:0},this.spellDamage(gyroLightning.damage),[],'lightning');
        continue;
      }
      // A zero-cooldown weapon has one firing opportunity per simulation tick.
      // The attack animation must reach its damage point before it can fire again.
      let haste = this.leadership(t,chiefs);
      if (rallies.some(a=>a.kind==='forest-joker' && a!==t && distance(a,t)*64<=jokerRally.range)) haste+=jokerRally.haste;
      if (this.tick < (t.bloodlustUntil ?? 0)) haste += bloodlust.haste;
      if (t.kind === 'orc-berserker') {
        if (t.berserkAt === undefined || this.tick >= t.berserkAt+10*HZ) t.berserkAt = this.tick;
        if (this.tick < t.berserkAt+5*HZ) haste += .75;
      }
      const period = Math.max(1,weapon.cooldown*HZ,weapon.damagePoint*HZ)/(1+haste);
      t.nextAttack = (t.nextAttack > this.tick-1 ? t.nextAttack : this.tick) + period;
      let raw = weapon.damageBase;
      for (let i = 0; i < weapon.dice; i++) raw += this.roll(weapon.sides);
      const critical = TOWERS[t.kind].critical;
      if (critical && this.roll(100) <= critical.chance) raw *= critical.multiplier;
      if (forges.some(f => distance(f,t)*64 <= forge.range)) raw *= 1+forge.bonus;
      if (t.kind==='forest-emperor') raw *= 1+emperorRally.spiritSwords;
      else if (rallies.some(a=>a.kind==='forest-emperor' && distance(a,t)*64<=emperorRally.range)) raw *= 1+emperorRally.damage;
      const damage = raw * DAMAGE_MULTIPLIERS[weapon.type][this.wave.armorType] * armorDamageFactor(this.wave.armor);
      this.launch(t.id,t.kind,t,target,weapon,damage,weapon.bounce || t.kind === 'lightning' || t.kind === 'orc-rokhan' ? [] : undefined);
      if (weapon.maxTargets) {
        for (const extra of candidates.filter(c => c !== target).slice(0,weapon.maxTargets - 1))
          this.launch(t.id,t.kind,t,extra,weapon,damage*(weapon.extraTargetFactor ?? 1));
      }
    }
    if (this.summons.length) this.fireSummons(chiefs);
  }

  private spellDamage(amount: number) { return amount * (this.wave.armorType === 'hero' ? .7 : 1); }

  private moonstormBonus(victim:Creep, moonlights:readonly Tower[]) {
    return moonlights.some(t=>distance(t,victim)*64<=moonstorm.radius) && this.roll(100)<=moonstorm.chance ? moonstorm.damage : 0;
  }

  private startStorm(kind:Storm['kind'], caster:Tower, at:Point) {
    const spell=stormSpells[kind];
    this.storms.push({...point(at),kind,sourceId:caster.id,nextPulse:this.tick+spell.interval*HZ,pulsesLeft:spell.pulses});
  }

  private advanceStorms(moonlights:readonly Tower[]) {
    this.storms=this.storms.filter(storm=>{
      // Starfall is channeled by the tower. Monsoon and Star Wave have independent dummy casters.
      if ((storm.kind==='galaxy-chaser' || storm.kind==='galaxy-mist') && !this.towers.some(t=>t.id===storm.sourceId)) return false;
      if (this.tick<storm.nextPulse) return true;
      const spell=stormSpells[storm.kind];
      for (const c of this.creeps) if (c.hp>0 && distance(storm,c)*64<=spell.radius)
        c.hp-=this.spellDamage(spell.damage+this.moonstormBonus(c,moonlights));
      storm.nextPulse+=spell.interval*HZ;
      return --storm.pulsesLeft>0;
    });
  }

  private castAttackSpell(t: Tower, target: Creep, weapon: TowerAttack, report?: ReportCombat): boolean {
    if (t.kind === 'forest-high-priest') {
      this.startStorm('monsoon',t,target);
      t.spellReadyAt=this.tick+monsoon.cooldown*HZ;
      return false;
    } else if (t.kind === 'galaxy-chaser' || t.kind === 'galaxy-mist') {
      this.startStorm(t.kind,t,t);
      t.spellReadyAt=this.tick+starfall.cooldown*HZ;
      t.nextAttack=this.tick+starfall.interval*starfall.pulses*HZ;
    } else if (t.kind === 'dwarf-flying') {
      this.startRocketVolley('dazzle',t.id,t,target);
      t.spellReadyAt = this.tick + dazzle.cooldown*HZ;
      t.nextAttack = this.tick + (dazzle.castPoint+rocketVolley.duration)*HZ;
    } else if (t.kind === 'goblin-sappers') {
      for (const c of this.creeps) if (distance(t,c)*64 <= sapperBlast.radius) c.hp -= this.spellDamage(sapperBlast.damage);
      report?.({type:'immolation',tick:this.tick,sourceId:t.id,at:point(t)});
      t.spellReadyAt = this.tick + sapperBlast.cooldown*HZ;
      t.nextAttack = this.tick + 1;
    } else if (t.kind === 'goblin-alchemist' && this.wave.organic) {
      this.launch(t.id,t.kind,t,target,{...weapon,damagePoint:0,projectileSpeed:acidBomb.speed},0,undefined,'corruption');
      t.spellReadyAt = this.tick + acidBomb.cooldown*HZ;
      t.nextAttack = this.tick + 1;
    } else return false;
    return true;
  }

  private startRocketVolley(kind:'dazzle'|'rockets', sourceId:number, from:Point, target:Point) {
    const flight = distance(from,target)*64/(kind === 'dazzle' ? dazzle.speed : rocketBarrage.speed);
    const delay = (kind === 'dazzle' ? dazzle.castPoint : 0) + flight + rocketVolley.interval;
    this.bombardments.push({...point(target),kind,sourceId,landTick:this.tick+Math.round(delay*HZ),pulses:0,stunned:new Set()});
  }

  private advanceBombardments(report?: ReportCombat) {
    this.bombardments = this.bombardments.filter(b => {
      if (this.tick < b.landTick) return true;
      if (b.kind === 'mine') {
        if (!this.wave.flying) for (const c of this.creeps) {
          const d = distance(c,b)*64;
          if (d <= mine.outerRadius) c.hp -= this.spellDamage(d <= mine.fullRadius ? mine.fullDamage : mine.outerDamage);
        }
        report?.({type:'immolation',tick:this.tick,sourceId:b.sourceId,at:point(b)});
        return false;
      }
      if (this.tick < b.landTick+b.pulses*rocketVolley.interval*HZ) return true;
      const spell = b.kind === 'dazzle' ? dazzle : rocketBarrage;
      if (b.kind === 'dazzle' || !this.wave.flying) for (const c of this.creeps) {
        if (c.hp <= 0 || distance(c,b)*64 > spell.radius) continue;
        c.hp -= this.spellDamage(spell.damage);
        if (b.stunned.has(c.id)) continue;
        b.stunned.add(c.id);
        const duration = this.wave.category === 'boss' ? spell.heroStun : spell.stun;
        c.stunUntil = Math.max(c.stunUntil ?? 0,this.tick+Math.max(1,Math.round(duration*HZ)));
      }
      return ++b.pulses < rocketVolley.pulses;
    });
  }

  private advanceShockwaves() {
    this.shockwaves = this.shockwaves.filter(w => {
      const age = (this.tick-w.start)*dt;
      const front = Math.min(kingsWrath.length,age*kingsWrath.speed);
      const back = Math.max(0,(age-dt)*kingsWrath.speed);
      for (const c of this.creeps) {
        if (c.hp <= 0 || w.hit.has(c.id)) continue;
        const x=(c.x-w.x)*64, z=(c.z-w.z)*64, along=x*w.dx+z*w.dz;
        const radius=kingsWrath.startRadius+(kingsWrath.endRadius-kingsWrath.startRadius)*front/kingsWrath.length;
        if (along < back || along > front || Math.abs(x*w.dz-z*w.dx)>radius) continue;
        c.hp -= this.spellDamage(kingsWrath.damage);
        w.hit.add(c.id);
      }
      return front < kingsWrath.length;
    });
  }

  private castBloodlust() {
    for (const caster of this.towers) {
      if (caster.kind !== 'outland-warlock' || caster.work !== 'ready' || caster.bloodlustDisabled || this.tick < (caster.spellReadyAt ?? 0)) continue;
      // Autocast is enabled by Beta14.1 on construction. Prefer the nearest
      // unbuffed tower that can engage, breaking distance ties in build order.
      let target: Tower | undefined;
      let nearest = bloodlust.range / 64;
      for (const ally of this.towers) {
        if (ally.work !== 'ready' || this.tick < (ally.bloodlustUntil ?? 0)) continue;
        const d = distance(caster,ally);
        if (d > nearest || (target && d === nearest)) continue;
        const weapon = weaponFor(ally.kind,this.wave.flying);
        if (!weapon || !this.creeps.some(c => c.hp > 0 && distance(ally,c)*64 <= weapon.range)) continue;
        target = ally;
        nearest = d;
      }
      if (target) {
        target.bloodlustUntil = this.tick + bloodlust.duration*HZ;
        caster.spellReadyAt = this.tick + bloodlust.cooldown*HZ;
      }
    }
  }

  private forkLightning(s: Shot, target: Creep) {
    const dx = target.x-s.from.x, dz = target.z-s.from.z, length = Math.hypot(dx,dz);
    const others = this.creeps.filter(c => {
      if (c === target || c.hp <= 0 || distance(target,c)*64 > 500) return false;
      const x = c.x-s.from.x, z = c.z-s.from.z;
      return x*dx+z*dz >= Math.hypot(x,z)*length*.707;
    }).sort((a,b) => distance(target,a)-distance(target,b));
    const bolt = {...s.weapon, damagePoint:0, projectileSpeed:0, splash:[]};
    for (const victim of [target,...others.slice(0,2)])
      this.launch(s.sourceId,s.kind,s.from,victim,bolt,this.spellDamage(500),undefined,'lightning');
  }

  private impact(s: Shot, primary: Creep | undefined, moonlights:readonly Tower[]) {
    if (s.kind === 'goblin-alchemist' && s.effect === 'corruption') {
      const duration = this.wave.category === 'boss' ? acidBomb.heroDuration : acidBomb.duration;
      for (const c of this.creeps) if (c.hp > 0 && distance(c,s.to)*64 <= acidBomb.radius)
        c.acid = {expires:this.tick+duration*HZ,pulse:c.acid?.pulse ?? this.tick+HZ};
      return;
    }
    const canSplash = !s.weapon.splashTargets || s.weapon.splashTargets === (this.wave.flying ? 'air' : 'ground');
    for (const c of this.creeps) {
      if (c.hp <= 0) continue;
      const factor = c === primary ? 1 : !canSplash ? 0 :
        s.weapon.splash.find(ring => distance(c,s.to)*64 <= ring.radius)?.factor ?? 0;
      if (factor <= 0) continue;
      if (s.kind === 'aviary-wyvern' && this.wave.category !== 'boss') {
        // The damage trigger runs before weapon damage, centered on the attacker.
        for (const nearby of this.creeps) if (nearby.hp > 0 && distance(s.from,nearby)*64 <= 128)
          nearby.hp = Math.max(1,nearby.hp*.85);
      }
      if (s.kind === 'outland-magtheridon' && this.roll(100) <= rainOfFire.chance) {
        const impactTick = this.tick + rainOfFire.delay*HZ;
        this.fires.push({...point(c),kind:'rain-of-fire',impactTick,expires:impactTick+HZ/2});
      }
      const armorLost = (c.acid ? acidBomb.armor : 0) + (this.towers.some(t =>
        t.kind === 'dwarf-warrior' && t.work === 'ready' && distance(t,c)*64 <= superiority.range) ? superiority.armor : 0);
      // Shots carry damage against the wave's base armor. Resolve local debuffs per victim at impact.
      const armorRatio = armorLost ? armorDamageFactor(this.wave.armor-armorLost)/armorDamageFactor(this.wave.armor) : 1;
      c.hp -= s.damage * factor * armorRatio;
      if (moonlights.length) {
        const extra=this.moonstormBonus(c,moonlights);
        c.hp-=extra*DAMAGE_MULTIPLIERS[s.weapon.type][this.wave.armorType]*armorDamageFactor(this.wave.armor);
      }
      if (s.kind==='forest-trapper' && c===primary && this.roll(100)<=bash.chance) {
        const duration=this.wave.category==='boss' ? bash.bossStun : bash.stun;
        c.stunUntil=Math.max(c.stunUntil ?? 0,this.tick+Math.round(duration*HZ));
      }
      if (s.kind==='galaxy-dancer') {
        const caster=this.towers.find(t=>t.id===s.sourceId);
        if (caster) {
          caster.starWaveHits=(caster.starWaveHits ?? 0)+1;
          if (caster.starWaveHits===starWave.hits) {
            caster.starWaveHits=0;
            this.startStorm('star-wave',caster,c);
          }
        }
      }
      if (s.kind === 'dwarf-king' && this.roll(100) <= kingsWrath.chance) {
        const dx=c.x-s.from.x, dz=c.z-s.from.z, length=Math.hypot(dx,dz);
        if (length) this.shockwaves.push({...s.from,dx:dx/length,dz:dz/length,start:this.tick,hit:new Set()});
      }
      if (s.kind === 'goblin-minelayer') {
        const caster = this.towers.find(t => t.id === s.sourceId);
        if (caster && this.tick >= (caster.spellReadyAt ?? 0)) {
          this.bombardments.push({...point(c),kind:'mine',sourceId:caster.id,landTick:this.tick+mine.fuse*HZ});
          caster.spellReadyAt = this.tick + mine.recharge*HZ;
        }
      }
      if (s.kind === 'goblin-tinker' && this.roll(100) <= rocketBarrage.chance)
        this.startRocketVolley('rockets',s.sourceId,s.from,c);
      if (s.kind === 'goblin-blademaster' && !s.effect && this.roll(100) <= mirrorImage.chance)
        this.addSummon(s.sourceId,'goblin-mirror',s.from,mirrorImage.duration);
      if (s.kind === 'venom' && this.wave.organic) c.poison.push({expires:this.tick+3*HZ,pulse:this.tick+HZ});
      if ((s.kind === 'frost' || s.kind === 'dwarf-mortar' || s.kind === 'galaxy-chaser') && this.tick >= c.frostUntil)
        c.frostUntil = this.tick + (this.wave.category === 'boss' ? 5 : 10)*HZ;
      if (s.kind === 'cold' && c === primary) c.coldUntil = this.tick + 5*HZ;
      if (s.kind === 'orc-thrall' && !s.effect && this.roll(100) <= 5) this.forkLightning(s,c);
    }
    if (primary && s.kind === 'orc-rokhan' && !s.effect) this.addSummon(s.sourceId,'ward',s.to,5);
    if (primary && s.kind === 'orc-tauren' && !this.wave.flying && this.roll(100) <= 60) {
      for (const c of this.creeps) {
        const range = distance(c,s.to)*64;
        if (range <= 250) c.hp -= this.spellDamage(range <= 125 ? 500 : 250);
      }
    }
    if (s.kind === 'flame') this.fires.push({...s.to,kind:'flame',expires:this.tick+2*HZ,pulse:this.tick});
    const chainSpell = s.kind === 'aviary-gyrocopter' && s.effect === 'lightning';
    const jumps = s.weapon.bounce ? s.weapon.bounce.targets-1 : chainSpell ? gyroLightning.jumps : s.kind === 'orc-rokhan' ? 4 : 2;
    if (s.bounced && s.bounced.length < jumps) {
      const hit = [...s.bounced,s.targetId];
      const radius = s.weapon.bounce?.range ?? (chainSpell ? gyroLightning.jumpRange : s.kind === 'orc-rokhan' ? 500 : 512);
      const next = this.creeps.filter(c => c.hp > 0 && !hit.includes(c.id) && distance(s.to,c)*64 <= radius)
        .sort((a,b) => distance(s.to,a)-distance(s.to,b) || a.id-b.id)[0];
      if (next) this.launch(s.sourceId,s.kind,s.to,next,s.weapon,chainSpell ? s.damage*gyroLightning.damageRetention : s.damage,hit,s.effect);
    }
  }

  private attack(report?: ReportCombat) {
    const moonlights=this.towers.filter(t=>t.kind==='galaxy-moonlight' && t.work==='ready');
    this.fireWeapons(moonlights,report);
    for (const shot of this.shots) {
      const primary = this.creeps.find(c => c.id === shot.targetId && c.hp > 0);
      if (primary) shot.to = point(primary);
      if (shot.launchTick === this.tick) report?.({type:'launch',tick:this.tick,shot,flying:this.wave.flying,targetKind:this.wave.id});
      if (shot.landTick <= this.tick) {
        this.impact(shot,primary,moonlights);
        report?.({type:'impact',tick:this.tick,shot,flying:this.wave.flying,targetKind:this.wave.id});
      }
    }
    this.shots = this.shots.filter(s => s.landTick > this.tick);
    if (this.bombardments.length) this.advanceBombardments(report);
    if (this.shockwaves.length) this.advanceShockwaves();
    if (this.storms.length) this.advanceStorms(moonlights);
    this.fires = this.fires.filter(fire => fire.expires > this.tick);
    for (const fire of this.fires) {
      if (fire.kind === 'rain-of-fire') {
        if (fire.impactTick !== this.tick) continue;
        for (const c of this.creeps) if (distance(c,fire)*64 <= rainOfFire.radius) {
          c.hp -= this.spellDamage(rainOfFire.damage);
          // The Rain of Fire buff follows its victim. Later waves refresh its duration.
          c.rainBurn = {expires:this.tick+rainOfFire.duration*HZ,pulse:c.rainBurn?.pulse ?? this.tick+HZ};
        }
      } else if (fire.pulse <= this.tick) {
        fire.pulse += HZ;
        for (const c of this.creeps) if (distance(c,fire)*64 <= 90) c.hp -= this.spellDamage(500);
      }
    }
    for (const c of this.creeps) {
      if (c.acid && this.tick >= c.acid.pulse) {
        c.hp -= this.spellDamage(acidBomb.damage);
        c.acid.pulse += HZ;
      }
      if (c.acid && this.tick >= c.acid.expires) c.acid = undefined;
      if (c.rainBurn && this.tick >= c.rainBurn.pulse) {
        c.hp -= this.spellDamage(rainOfFire.burn);
        c.rainBurn.pulse += HZ;
      }
      if (c.rainBurn && this.tick >= c.rainBurn.expires) c.rainBurn = undefined;
      for (const dose of c.poison) if (this.tick >= dose.pulse) {
        c.hp -= this.spellDamage(25);
        dose.pulse += HZ;
      }
      if (c.poison.length) c.poison = c.poison.filter(dose => dose.expires > this.tick);
    }
    this.creeps = this.creeps.filter(c => {
      if (c.hp > 0) return true;
      report?.({type:'death',tick:this.tick,id:c.id,kind:c.kind,at:point(c),heading:c.heading,flying:this.wave.flying});
      this.defenders[this.entranceOwners[c.branch]].gold += this.wave.bounty;
      this.kills++;
      this.waveKills++;
      return false;
    });
  }

  private finishWave() {
    this.lastReward = classicWaveReward(this.waveIndex + 1, this.lane.id);
    for (const defender of this.defenders) defender.gold += classicWaveReward(this.waveIndex + 1,defender.position);
    if (this.waveIndex === 13) this.lumber++;
    this.shots = [];
    this.fires = [];
    this.bombardments = [];
    this.shockwaves = [];
    this.storms = [];
    for (const unit of this.summons) unit.moving = false;
    this.heldFootprints = [];
    this.updateRoutes();
    if (this.waveIndex + 1 === WAVES.length) {
      this.phase = 'complete';
    } else {
      this.waveIndex++;
      this.phase = 'prepare';
      this.prepareTicks = CLASSIC.betweenWaveSeconds * HZ;
      this.notify(this.wave.category === 'boss' ? 'The gate has fallen. Archimonde approaches.' :
        `Wave cleared · +${this.lastReward} gold${this.waveIndex === 14 ? ' · +1 lumber' : ''}`);
    }
  }

  step(report?: ReportCombat) {
    if (this.ended) return;
    this.tick++;
    if (this.summons.length) this.summons = this.summons.filter(unit => unit.expires > this.tick);
    this.defenders.forEach((d,player) => { if (d.bot) playBot(this,player); });
    this.construction();
    for (const t of this.towers) {
      if (t.kind === 'goblin-factory' && t.work === 'ready' && this.tick >= (t.summonReadyAt ?? Infinity)) {
        this.addSummon(t.id,'mecha-goblin',t,pocketFactory.duration);
        t.summonReadyAt = this.tick + pocketFactory.interval*HZ;
      }
    }
    if (this.phase === 'prepare' && --this.prepareTicks <= 0) this.startWave();
    if (this.phase !== 'wave') return;
    if (this.spawned < this.waveCount && this.tick >= this.nextSpawn) this.spawn();
    this.advanceCreeps();
    if (this.lives === 0) { this.phase = 'defeat'; return; }
    this.attack(report);
    if (this.heldFootprints.length && this.tick % (HZ * CLASSIC.antiJuggleInterval) === 0) this.releaseFootprints();
    if (this.spawned === this.waveCount && this.creeps.length === 0) this.finishWave();
  }
}
