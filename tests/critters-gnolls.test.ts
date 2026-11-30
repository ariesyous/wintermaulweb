import assert from 'node:assert/strict';
import test from 'node:test';
import { HZ, Match, type CombatEvent, type Shot } from '../src/game/simulation';
import { RACES, TOWERS, blueprintCost, buildPath, weaponFor, type TowerId } from '../src/game/towers';

type NewRace = 'critters' | 'gnoll';
function step(game: Match, ticks: number) {
  for (let i = 0; i < ticks; i++) game.step();
}

for (const race of ['critters', 'gnoll'] as const) {
  test(RACES[race].name + ' builds its complete Beta14.1 command card', () => {
    const faction = RACES[race];
    const ids = race === 'critters' ? ['n01Y','n01T','n01U','n01W','n01Z','n01X','n020','n021']
      : ['n029','n02B','n02C','n02D','n02E','n02F','n02G'];
    const costs = race === 'critters' ? [3,50,100,200,400,600,800,1000] : [5,60,120,300,500,800,1000];
    assert.equal(faction.builderRawcode, race === 'critters' ? 'n01V' : 'n02A');
    assert.deepEqual(faction.direct.map(id => TOWERS[id].rawcode), ids);
    assert.deepEqual(faction.direct.map(blueprintCost), costs);
    assert.equal(faction.direct.map(id => TOWERS[id].hotkey).join(''), 'QWERASDF'.slice(0, ids.length));
    assert.deepEqual(faction.quick, faction.direct.slice(0,4));
    assert.deepEqual(faction.catalog, faction.direct);
    for (const kind of faction.catalog) {
      const game = new Match(1, race);
      const p = {x:0,z:0};
      assert.deepEqual(buildPath(kind), [kind]);
      assert.deepEqual(TOWERS[kind].upgrades, []);
      game.gold = blueprintCost(kind);
      assert.ok(game.build(p,kind).ok);
      step(game,HZ);
      assert.equal(game.towers[0].work,'ready');
      assert.equal(game.gold,0);
      assert.ok(game.sell(game.towers[0].id).ok);
      assert.equal(game.gold,blueprintCost(kind));
      const other = new Match(1, race === 'critters' ? 'gnoll' : 'critters');
      other.gold = 1000;
      assert.equal(other.build(p,kind).ok,false);
      assert.equal(other.gold,1000);
    }
  });
}

test('the unarmed Mazing Tower keeps its full refund during combat and later intermissions', () => {
  assert.equal(weaponFor('critter-maze',false),null);
  assert.equal(weaponFor('critter-maze',true),null);
  const game = new Match(7,'critters');
  const first = game.build({x:0,z:0}).id!;
  const second = game.build({x:2,z:0}).id!;
  const stag = game.build({x:0,z:4},'critter-stag').id!;
  step(game,6*HZ);
  assert.ok(game.startWave().ok);
  const gold = game.gold;
  assert.ok(game.sell(first).ok);
  assert.equal(game.gold,gold+3);
  assert.equal(game.refund(game.towers.find(t => t.id===stag)!),38);
  while (game.phase === 'wave') game.step();
  assert.equal(game.phase,'prepare');
  const nextGold = game.gold;
  assert.ok(game.sell(second).ok);
  assert.equal(game.gold,nextGold+3);
});

// Exercise a single volley against a known formation, using the normal attack,
// projectile and damage paths. Offsets are in 64-unit cells relative to the tower.
function volley(race: NewRace, kind: TowerId, flying: boolean, offsets: number[]) {
  const game = new Match(42,race);
  game.waveIndex = flying ? 29 : 26;
  game.gold = blueprintCost(kind);
  assert.ok(game.build({x:0,z:0},kind).ok);
  step(game,HZ);
  const tower = game.towers[0];
  tower.nextAttack = Infinity;
  game.startWave();
  while (game.spawned < game.wave.count) game.step();
  game.creeps.splice(offsets.length);
  for (const [i,c] of game.creeps.entries()) {
    c.x = offsets[i]; c.z = 0; c.stage = 1; c.next = 0;
    c.path = [{x:c.x,z:-12}];
  }
  const shots: Shot[] = [];
  const record = (e: CombatEvent) => { if (e.type === 'impact') shots.push(e.shot); };
  tower.nextAttack = game.tick;
  game.step(record);
  const interval = tower.nextAttack - game.tick;
  tower.nextAttack = Infinity;
  for (let i=0; i<HZ; i++) game.step(record);
  return {shots, interval, hits:game.creeps.map(c => c.hp < c.maxHp)};
}

test('Critter splash grows with the roster and the Snow Owl switches weapons on air waves', () => {
  const armed = RACES.critters.direct.slice(1);
  const weaponStats = armed.map(id => {
    const w = weaponFor(id,false)!;
    return [w.type, w.damageBase+1, w.range, w.cooldown, w.splash[0].radius];
  });
  assert.deepEqual(weaponStats, [
    ['chaos',25,500,.5,250], ['magic',50,550,.5,300], ['chaos',100,600,.5,350], ['magic',200,650,.5,400],
    ['chaos',400,700,.5,450], ['magic',800,750,.5,500], ['chaos',1600,800,.5,600],
  ]);
  assert.deepEqual(volley('critters','critter-stag',false,[.5,4,5]).hits,[true,true,false]);
  const ground = volley('critters','critter-snow-owl',false,[.5,8,9]);
  const air = volley('critters','critter-snow-owl',true,[.5,8,9,10.5]);
  assert.deepEqual(ground.hits,[true,true,false]);
  assert.deepEqual(air.hits,[true,true,true,false]);
  assert.deepEqual([ground.interval,air.interval],[HZ*.5,HZ*.25]);
  const airWeapon = air.shots[0].weapon;
  assert.deepEqual([airWeapon.damageBase+1,airWeapon.range,airWeapon.ground,airWeapon.air],[500,700,false,true]);
});

test('Gnoll weapons honor their splash masks, melee ranges, and the four-target Electric volley', () => {
  const group = [.35,.55,1.40,1.80];
  const ground = volley('gnoll','gnoll-brute',false,group);
  const air = volley('gnoll','gnoll-brute',true,group);
  assert.deepEqual(ground.hits,[true,false,false,false]);
  assert.deepEqual(air.hits,[true,true,true,false]);
  assert.equal(ground.interval,HZ*.1); // 0.05 cooldown, 0.10 damage point
  const elite = weaponFor('gnoll-elite',true)!;
  assert.deepEqual([elite.type,elite.range,elite.damageBase+1,elite.damageBase+elite.sides],['piercing',128,230,250]);
  assert.deepEqual(volley('gnoll','gnoll-elite',false,[2.5]).hits,[false]);
  assert.deepEqual(volley('gnoll','gnoll-leader',false,[.35,3.30,4.00,5.50]).hits,[true,true,false,false]);
  assert.deepEqual(volley('gnoll','gnoll-assassin',false,group).hits,[true,false,false,false]);
  for (const flying of [false,true]) {
    const electric = volley('gnoll','gnoll-warden',flying,[.35,1,2,3,4,7]);
    assert.equal(new Set(electric.shots.map(shot => shot.targetId)).size,4);
    assert.deepEqual(electric.hits,[true,true,true,true,false,false]);
    assert.equal(electric.interval,HZ*.25);
  }
});
