import { strict as assert } from 'node:assert';
import test from 'node:test';
import { Match, HZ, type CombatEvent } from '../src/game/simulation';
import { checkpoints } from '../src/game/lane';
import { blueprintCost, type TowerId } from '../src/game/towers';

// Stage a tightly spaced group after all ten enemies spawn. All attack orders,
// projectile travel, weapon impacts and timed effects then use the match loop.
function encounter(kind: TowerId, wave = 32) {
  const game = new Match(42);
  game.waveIndex = wave-1;
  game.gold = blueprintCost(kind);
  assert.ok(game.build({x:3,z:6},kind).ok);
  const tower = game.towers[0];
  while (tower.work !== 'ready') game.step();
  tower.nextAttack = Infinity;
  game.startWave();
  while (game.spawned < game.wave.count) game.step();
  for (const [i,c] of game.creeps.entries()) {
    c.x = i*.12; c.z = 5; c.stage = 1; c.path = [{x:c.x,z:-9}]; c.next = 0;
    c.hp = c.maxHp;
  }
  tower.nextAttack = game.tick;
  return {game,tower};
}

function steps(game: Match, ticks: number) { for (let i=0; i<ticks; i++) game.step(); }

test('Darkness spreads five bolts, while Lightning bounces to three distinct targets', () => {
  const dark = encounter('darkness');
  dark.game.step();
  assert.equal(new Set(dark.game.shots.map(s => s.targetId)).size,5);
  const {game,tower} = encounter('lightning',27);
  game.step(); tower.nextAttack = Infinity;
  steps(game,HZ);
  assert.equal(game.creeps.filter(c => c.hp < c.maxHp).length,3);
});

test('Venom stacks timed damage, Frost slows its splash group, and Cold prioritizes the route leader', () => {
  const venom = encounter('venom',27);
  venom.game.creeps.splice(1);
  steps(venom.game,HZ);
  const poisoned = venom.game.creeps[0];
  assert.ok(poisoned.poison.length >= 2);
  venom.tower.nextAttack = Infinity;
  const before = poisoned.hp;
  steps(venom.game,HZ);
  assert.ok(before-poisoned.hp >= 50);
  steps(venom.game,3*HZ);
  assert.equal(poisoned.poison.length,0);

  const frost = encounter('frost');
  frost.game.step(); frost.tower.nextAttack = Infinity;
  steps(frost.game,HZ);
  assert.ok(frost.game.creeps.every(c => c.frostUntil > frost.game.tick+8*HZ));

  const cold = encounter('cold');
  cold.game.creeps.splice(2);
  const [closer,leader] = cold.game.creeps;
  leader.z = 0;
  assert.equal(cold.game.focusFire([cold.tower.id],closer.id).ok,false);
  cold.game.step();
  assert.equal(cold.game.shots[0].targetId,leader.id);
  steps(cold.game,HZ);
  assert.ok(leader.coldUntil > cold.game.tick+3*HZ);
});

test('focus fire uses the applicable Death weapon, and ground fire remains after impact', () => {
  for (const [wave,range] of [[27,650],[30,750]]) {
    const {game,tower} = encounter('death',wave);
    const target = game.creeps[0];
    assert.ok(game.focusFire([tower.id],target.id).ok);
    game.step();
    assert.deepEqual([game.shots[0].targetId,game.shots[0].weapon.range],[target.id,range]);
  }
  const {game,tower} = encounter('flame',27);
  game.step(); tower.nextAttack = Infinity;
  steps(game,HZ);
  assert.equal(game.fires.length,1);
  assert.ok(game.creeps.some(c => c.maxHp-c.hp >= 500));
  steps(game,2*HZ);
  assert.equal(game.fires.length,0);
});

test('the Egg burns ground enemies and the two rapid weapons have bounded firing rates', () => {
  const egg = encounter('phoenix-egg',27);
  egg.game.step();
  assert.ok(egg.game.creeps.every(c => c.maxHp-c.hp === 200));
  const air = encounter('phoenix-egg',30);
  air.game.step(); assert.ok(air.game.creeps.every(c => c.maxHp === c.hp));
  for (const [kind,wave,count] of [['juvenile-phoenix',27,30],['dalaran-guard',30,7]] as const) {
    const {game,tower} = encounter(kind,wave);
    let attacks = 0;
    for (let i=0; i<HZ; i++) {
      const previous = tower.nextAttack;
      game.step();
      if (tower.nextAttack !== previous) attacks++;
    }
    assert.equal(attacks,count);
  }
});

test('the renderer receives every aerial lightning link, including launches and impacts between frames', () => {
  const {game,tower} = encounter('lightning',30);
  const silent = encounter('lightning',30);
  const cues: CombatEvent[] = [];
  for (let i=0;i<HZ;i++) {
    game.step(e=>cues.push(e)); silent.game.step();
    tower.nextAttack = silent.tower.nextAttack = Infinity;
  }
  const launches = cues.filter(e=>e.type==='launch');
  const impacts = cues.filter(e=>e.type==='impact');
  assert.equal(launches.length,3);
  assert.equal(impacts.length,3);
  for (const e of cues) {
    assert.ok(e.type==='launch' || e.type==='impact');
    assert.equal(e.shot.sourceId,tower.id);
    assert.equal(e.tick,e.type==='launch' ? e.shot.launchTick : e.shot.landTick);
    assert.equal(e.targetKind,'nether-dragon');
    assert.equal(e.flying,true);
  }
  assert.deepEqual(game.creeps,silent.game.creeps);
  assert.deepEqual([game.gold,game.kills],[silent.game.gold,silent.game.kills]);
});

test('an instant melee hit and a poison pulse each report a death exactly once', () => {
  const {game,tower} = encounter('knight',4);
  const victim = game.creeps[0];
  game.creeps.splice(1);
  victim.x=tower.x; victim.z=tower.z-.2; victim.hp=1;
  const cues: CombatEvent[] = [];
  for (let i=0;i<8;i++) game.step(e=>cues.push(e));
  assert.deepEqual(cues.map(e=>e.type),['launch','impact','death']);
  assert.equal(cues[0].tick,cues[1].tick);
  assert.equal(game.wave.id,'wind-rider');
  const death=cues[2];
  assert.ok(death.type==='death');
  assert.deepEqual([death.kind,death.id,death.flying],['militia',victim.id,false]);
  assert.deepEqual(death.at,{x:victim.x,z:victim.z});

  const poison=encounter('venom',27);
  poison.tower.nextAttack=Infinity;
  const poisoned=poison.game.creeps[0];
  poisoned.hp=1;
  poisoned.poison.push({pulse:poison.game.tick+1,expires:poison.game.tick+HZ});
  const timed: CombatEvent[]=[];
  poison.game.step(e=>timed.push(e));
  assert.deepEqual(timed.map(e=>e.type),['death']);
});

test('Archimonde boarding and Archimonde dying produce different visual cues', () => {
  const fallen=encounter('phoenix-egg',35);
  fallen.game.creeps[0].hp=1;
  const burst: CombatEvent[]=[];
  fallen.game.step(e=>burst.push(e));
  assert.equal(fallen.game.phase,'complete');
  assert.deepEqual(burst.map(e=>e.type),['immolation','death']);
  assert.ok(burst[1].type==='death' && burst[1].kind==='archimonde');
  const boarding=encounter('phoenix-egg',35);
  const boss=boarding.game.creeps[0];
  boss.stage=checkpoints.length-1;
  Object.assign(boss,checkpoints[boss.stage]);
  const cues: CombatEvent[]=[];
  boarding.game.step(e=>cues.push(e));
  assert.equal(boarding.game.phase,'defeat');
  assert.deepEqual(cues,[]);
});
