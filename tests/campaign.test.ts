import { strict as assert } from 'node:assert';
import test from 'node:test';
import { checkpoints } from '../src/game/lane';
import { WAVES, leakLives } from '../src/game/reference';
import { HZ, Match } from '../src/game/simulation';
import { BUILDER_CARD, HUMAN_TOWERS, TOWERS, blueprintCost, buildPath, weaponFor, type TowerId } from '../src/game/towers';
import { winningOrders } from './winning-orders';

function advance(game: Match, seconds: number) {
  for (let i = 0; i < Math.round(seconds*HZ); i++) game.step();
}

test('all 20 Human forms can be built through their exact prerequisites and refunded', () => {
  assert.equal(BUILDER_CARD.length,10);
  const all = Object.keys(HUMAN_TOWERS) as TowerId[];
  assert.equal(all.length,20);
  assert.equal(new Set(all.map(kind => TOWERS[kind].rawcode)).size,20);
  for (const kind of all) {
    const game = new Match();
    const path = buildPath(kind);
    game.gold = blueprintCost(kind);
    assert.ok(BUILDER_CARD.includes(path[0]));
    const result = game.build({x:0,z:0},kind);
    assert.ok(result.ok);
    assert.equal(game.gold,0);
    for (let i = 0; i < path.length; i++) {
      if (i) assert.ok(TOWERS[path[i-1]].upgrades.includes(path[i]));
      advance(game,TOWERS[path[i]].buildTime);
      assert.equal(game.towers[0].kind,path[i]);
    }
    assert.equal(game.towers[0].work,'ready');
    assert.equal(game.upgrade(result.id!,'earth-fury').ok,false);
    assert.ok(game.sell(result.id!).ok);
    assert.equal(game.gold,blueprintCost(kind));
  }
  assert.deepEqual(buildPath('darkness'),['base','arcane','darkness']);
  assert.equal(blueprintCost('juvenile-phoenix'),600);
  assert.equal(HUMAN_TOWERS['juvenile-phoenix'].buildTime,15);
});

test('Classic Normal has the map roster, target masks, and proportional champion leaks', () => {
  assert.equal(WAVES.length,35);
  assert.equal(WAVES.reduce((n,w) => n+w.count,0),305);
  assert.deepEqual(WAVES.flatMap((w,i) => w.flying ? [i+1] : []),[5,15,20,25,30]);
  assert.deepEqual(WAVES.flatMap((w,i) => w.category === 'champion' ? [i+1] : []),[9,14,19,24,29,31]);
  assert.equal(WAVES[9].armorType,'fortified');
  assert.deepEqual([WAVES[34].rawcode,WAVES[34].hp,WAVES[34].armor,WAVES[34].armorType],['uC72',392700,9,'hero']);
  assert.equal(weaponFor('death',true)?.range,750);
  assert.equal(weaponFor('death',false)?.range,650);
  assert.equal(weaponFor('dalaran-guard',false),null);
  assert.equal(weaponFor('earth-fury',true),null);
  assert.equal(leakLives(201,1000,true),3);
  const game = new Match();
  game.waveIndex = 8;
  game.startWave();
  while (game.phase === 'wave') game.step();
  assert.equal(game.lives,60);
});

test('one hit point is enough for Archimonde to end a full-life run', () => {
  const game = new Match();
  game.waveIndex = 34;
  game.startWave(); game.step();
  const boss = game.creeps[0];
  assert.equal(game.spawned,1);
  boss.hp = 1;
  boss.stage = checkpoints.length-1;
  Object.assign(boss,checkpoints[boss.stage]);
  game.step();
  assert.deepEqual([game.phase,game.lives,game.bossBoarded,game.kills],['defeat',0,true,0]);
  assert.equal(game.startWave().ok,false);
  const fresh = new Match();
  assert.deepEqual([fresh.phase,fresh.gold,fresh.lives,fresh.lumber,fresh.towers.length,fresh.bossBoarded],['prepare',150,100,0,0,false]);
});


function playCampaign(frameTicks: number) {
  const game = new Match();
  let next = 0;
  for (let wave = 1; wave <= 35; wave++) {
    assert.equal(game.waveIndex+1,wave);
    while (next < winningOrders.length) {
      const [x,z,kind] = winningOrders[next];
      const existing = game.towers.find(t => t.x === x && t.z === z);
      if (existing && existing.work !== 'ready') break;
      const cost = existing ? TOWERS[kind].cost : blueprintCost(kind);
      if (cost > game.gold) break;
      const command = existing ? game.upgrade(existing.id,kind) : game.build({x,z},kind);
      assert.ok(command.ok,command.text);
      assert.ok(game.gold >= 0 && game.routes.open);
      next++;
    }
    advance(game,wave === 1 ? 75 : 17);
    assert.ok(game.startWave().ok);
    const deadline = game.tick + HZ*240;
    while (game.phase === 'wave' && game.tick < deadline) {
      for (let i=0; i<frameTicks && game.phase === 'wave'; i++) game.step();
    }
    assert.equal(game.phase,wave === 35 ? 'complete' : 'prepare');
    assert.equal(game.lumber,wave >= 14 ? 1 : 0);
    if (wave === 34) assert.match(game.notice,/gate/i);
  }
  assert.equal(next,winningOrders.length);
  assert.equal(game.waveKills,1);
  assert.equal(game.kills+game.leaks,305);
  return [game.tick,game.kills,game.leaks,game.gold,game.lives];
}

test('solo Gray wins through Archimonde with earned gold and replays across frame batches', () => {
  const singleStep = playCampaign(1);
  assert.deepEqual(playCampaign(7),singleStep);
  assert.ok(singleStep[4] > 0);
});
