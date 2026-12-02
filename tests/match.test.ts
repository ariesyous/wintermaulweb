import { strict as assert } from 'node:assert';
import test from 'node:test';
import { entrance, LaneRoutes } from '../src/game/lane';
import { Match, HZ, type TowerKind } from '../src/game/simulation';
import { isGrayBuildCenter, leakLives, sellRefund } from '../src/game/reference';

function step(game: Match, seconds: number) {
  for (let i = 0; i < Math.round(seconds * HZ); i++) game.step();
}

function finishActiveWave(game: Match) {
  let ticksLeft = HZ * 180;
  while (game.phase === 'wave' && ticksLeft-- > 0) game.step();
  assert.notEqual(game.phase, 'wave', 'the wave can always finish');
}

test('solo Gray spawns ten Wisps, awards 34 gold and loses 50 lives in an empty lane', () => {
  const game = new Match();
  assert.deepEqual([game.gold, game.lives, game.secondsLeft], [150, 100, 90]);
  game.startWave();
  game.step();
  assert.equal(game.spawned, 1);
  for (let i=0; i<14; i++) game.step();
  assert.equal(game.spawned, 1);
  game.step();
  assert.equal(game.spawned, 2);
  finishActiveWave(game);
  assert.deepEqual([game.spawned, game.leaks, game.lives, game.gold, game.secondsLeft], [10, 10, 50, 184, 20]);
  assert.equal(leakLives(18.4, 92), 1);
  assert.equal(leakLives(92, 92), 5);
  game.startWave();
  finishActiveWave(game);
  assert.equal(game.phase, 'defeat');
  assert.equal(game.lives, 0);
});

test('a wall lengthens the route, rejects its closing piece, and selling reopens its footprint', () => {
  const game = new Match();
  const direct = game.routes.steps(entrance, 0);
  // Wall spans the lane except for the rightmost two cells.
  for (let x = -11; x <= 9; x += 2) assert.equal(game.build({ x, z: 14 }).ok, true);
  step(game, 35);
  assert.ok(game.routes.steps(entrance, 0) > direct);
  const before = game.gold;
  const rejected = game.build({ x: 11, z: 14 });
  assert.equal(rejected.ok, false);
  assert.match(rejected.text, /block the route/);
  assert.equal(game.gold, before);
  const center = game.towers.find(t => t.x === 1)!;
  game.sell(center.id);
  assert.equal(game.routes.steps(entrance, 0), direct);
  assert.equal(game.gold, before + 5);
});

test('native placement count, construction, upgrades and build-phase refunds', () => {
  let allowed = 0;
  for (let x = -768; x <= 768; x += 64) {
    for (let y = -4864; y <= -2432; y += 64) if (isGrayBuildCenter(x,y)) allowed++;
  }
  assert.equal(allowed, 803); // Measured from the four-by-four native pathing pixels per footprint in v4.3.2.
  const game = new Match();
  const t = game.build({x: 3, z: 0});
  step(game, 3);
  assert.equal(game.towers[0].work, 'ready');
  assert.equal(game.upgrade(t.id!, 'arrow').ok, true);
  step(game, 1);
  assert.equal(game.towers[0].kind, 'arrow');
  assert.equal(game.gold, 140);
  game.startWave();
  assert.equal(game.sell(t.id!).ok, true);
  assert.equal(game.gold, 140 + sellRefund(10, 0));
  assert.equal(game.routes.steps(entrance, 0), new LaneRoutes([]).steps(entrance, 0));
});

test('a combat sale preserves a creep’s current route until the shortcut is safe', () => {
  const game = new Match();
  for (let x=-11; x<=9; x+=2) assert.ok(game.build({x,z:14}).ok);
  step(game,35);
  game.startWave();
  game.step();
  const c = game.creeps[0];
  const before = game.routes.steps(c,c.stage);
  const sold = game.towers.find(t => t.x===1)!;
  game.sell(sold.id);
  assert.equal(game.routes.steps(c,c.stage),before);
  assert.deepEqual(game.heldFootprints,[{x:1,z:14}]);
  finishActiveWave(game);
  assert.deepEqual(game.heldFootprints,[]);
  assert.ok(game.checkPlacement({x:1,z:14},'base').ok);
});

test('placing a tower beside a living creep preserves gold', () => {
  const game = new Match();
  game.startWave();
  while (game.creeps.length===0 || game.creeps[0].z>5.2) game.step();
  const before = game.gold;
  const result = game.build({x:1,z:5});
  assert.equal(result.ok,false);
  assert.match(result.text,/too close/);
  assert.equal(game.gold,before);
});

function defendedMatch() {
  const game = new Match(42);
  for (const x of [-4, 0, 4]) for (const z of [-14, -6, 0, 6, 14]) {
    const kind: TowerKind = x === 0 ? 'arcane' : 'arrow';
    assert.ok(game.build({ x, z }, kind).ok);
  }
  step(game, 75);
  for (let wave = 0; wave < 5; wave++) {
    if (wave > 0) {
      for (const x of [-7, 7]) {
        const z = [-12, -4, 4, 12][wave - 1];
        assert.ok(game.build({ x, z }, 'arrow').ok);
      }
      step(game, 16);
    }
    game.startWave();
    finishActiveWave(game);
  }
  return game;
}

test('the opening defense advances past Wind Riders and replays deterministically', () => {
  const first = defendedMatch();
  const second = defendedMatch();
  assert.equal(first.phase, 'prepare');
  assert.equal(first.waveIndex, 5);
  assert.equal(first.kills + first.leaks, 50);
  assert.ok(first.kills > 0);
  assert.deepEqual([first.lives, first.gold, first.kills, first.tick], [second.lives, second.gold, second.kills, second.tick]);
  assert.deepEqual([new Match().lives, new Match().towers.length], [100, 0]);
});

test('fliers travel past a ground maze; Arrow can hit them, Cannon cannot', () => {
  function flight(kind: TowerKind) {
    const game = new Match();
    game.waveIndex = 4;
    for (const x of [-5,-3,-1,1,3,5,7,9]) assert.ok(game.build({x,z:4}, kind).ok);
    step(game, 50);
    game.startWave();
    game.step();
    assert.deepEqual(game.creeps[0].path, [{x:0,z:9}]);
    finishActiveWave(game);
    return game;
  }
  const cannon = flight('cannon');
  const arrow = flight('arrow');
  assert.equal(cannon.kills, 0);
  assert.equal(cannon.lives, 50);
  assert.ok(arrow.lives > cannon.lives);
});
