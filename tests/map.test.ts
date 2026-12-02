import { strict as assert } from 'node:assert';
import test from 'node:test';
import { canBuildOnTerrain, distance, laneIds, lanes, pathingAt, worldPoint } from '../src/game/map';
import { Match, HZ } from '../src/game/simulation';
import { LaneRoutes } from '../src/game/lane';

test('all 25 v4.3.2 entrances feed the boarding region through their original checkpoints', () => {
  assert.equal(laneIds.length,13);
  assert.equal(laneIds.reduce((n,id) => n+lanes[id].routes.length,0),25);
  const boarding=worldPoint(0,-4896);
  for (const id of laneIds) {
    const game=new Match(42,'human',id), lane=lanes[id];
    assert.deepEqual({x:game.builder.x,z:game.builder.z},lane.center);
    assert.equal(game.gold,id==='gray' ? 150 : 100);
    assert.equal(game.routes.open,true);
    for (const chain of lane.routes) assert.deepEqual(chain.at(-1)?.center,boarding);
    for (const path of game.routes.segments(false)) for (let i=1; i<path.length; i++) {
      const a=path[i-1], b=path[i], samples=Math.ceil(distance(a,b)*4);
      for (let j=0; j<samples; j++) {
        const t=j/samples;
        assert.notEqual(pathingAt(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t),'#',id+' walks on native passable terrain');
      }
    }
    game.startWave();
    game.step();
    assert.equal(game.creeps.length,lane.routes.length);
    for (const creep of game.creeps) assert.ok(distance(creep,lane.routes[creep.branch][0].center)<1);
    while (game.phase==='wave' && game.tick<180*HZ) game.step();
    assert.equal(game.leaks,id==='gray' ? 10 : 20,id+' routes all the way to the ship');
    assert.equal(game.lives,id==='gray' ? 50 : 0);
  }
});

test('Blue splits west and east, jumps between the native teleport rectangles, and rejoins at Gray', () => {
  const game=new Match(1,'human','blue');
  const [west,east]=game.lane.routes;
  const areas=(chain: typeof west) => chain.map(n=>n.lane).filter((id,i,a)=>id!==a[i-1]);
  assert.deepEqual(areas(west),['blue','yellow','light-blue','brown','orange','green','gray']);
  assert.deepEqual(areas(east),['blue','yellow','dark-green','maroon','purple','pink','gray']);
  for (const wave of [0,4]) {
    const match=new Match(1,'human','blue');
    match.waveIndex=wave;
    match.startWave(); match.step();
    for (const creep of match.creeps) {
      const chain=match.lane.routes[creep.branch], index=chain.findIndex(n=>n.teleport);
      creep.stage=index-1;
      Object.assign(creep,chain[index].center);
      creep.path=[chain[index].center];
      match.step();
      assert.ok(distance(creep,chain[index+1].center)<1);
      assert.equal(creep.stage,index+1);
    }
  }
});

test('shared lane grids keep trial placements and previously committed paths independent', () => {
  const active = laneIds.map(id => lanes[id]);
  const old = new LaneRoutes([lanes.red.center],active);
  const original = old.segments(false);
  const towers = [lanes.red.center,lanes.gray.center];
  const changed = new LaneRoutes(towers,active,old);
  const rebuilt = new LaneRoutes(towers,active);
  assert.notDeepEqual(changed.segments(false),original);
  assert.deepEqual(old.segments(false),original);
  assert.deepEqual(changed.segments(false),rebuilt.segments(false));
  for (const [branch,chain] of changed.chains.entries()) for (let stage=0; stage<chain.length-1; stage++) {
    assert.equal(changed.remainingAfter(stage,branch,false),rebuilt.remainingAfter(stage,branch,false));
    assert.equal(changed.remainingAfter(stage,branch,true),rebuilt.remainingAfter(stage,branch,true));
  }
  assert.deepEqual(new LaneRoutes([lanes.red.center],active,changed).segments(false),original);
});

test('a defender can build downstream, and a closing wall in a horizontal maze is rejected', () => {
  const game=new Match(1,'human','red');
  assert.equal(canBuildOnTerrain(lanes.red.routes[0][1].center),false);
  const downstream={x:3,z:0};
  const placed=game.build(downstream);
  assert.ok(placed.ok);
  assert.equal(game.gold,95);
  assert.ok(game.sell(placed.id!).ok);
  const b=lanes.red.bounds;
  for (let z=b.minZ+1; z<b.maxZ-1; z+=2) assert.ok(game.build({x:lanes.red.center.x,z}).ok);
  const before=game.gold;
  assert.match(game.build({x:lanes.red.center.x,z:b.maxZ-1}).text,/block the route/);
  assert.equal(game.gold,before);
});
