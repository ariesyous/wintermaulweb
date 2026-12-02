import assert from 'node:assert/strict';
import test from 'node:test';
import { lanes } from '../src/game/map';
import { isOrder, applyOrder } from '../src/game/orders';
import { Match, HZ } from '../src/game/simulation';
import { makeTeam, type Seat } from '../src/game/team';

const humans: Seat[] = [
  {position:'red',race:'human',bot:false}, {position:'blue',race:'orc',bot:false},
];
test('teammates own distinct lanes, builders and wallets, and cannot command each other’s towers', () => {
  const game = new Match(42,'human','red',makeTeam(humans,2));
  assert.throws(() => makeTeam([humans[0],humans[0]],0));
  assert.equal(new Set(game.defenders.map(s => s.position)).size,4);
  const at = {...lanes.blue.center,x:lanes.blue.center.x+3};
  assert.equal(game.build(at,'base',0).ok,false);
  assert.equal(game.build(at,'base',1).ok,false);
  const built = game.build(at,'orc-headhunter',1);
  assert.ok(built.ok); assert.equal(game.defenders[1].gold,50); assert.equal(game.defenders[0].gold,100);
  assert.equal(game.sell(built.id!,0).ok,false);
  const redStart = {...game.builder};
  for (let i=0;i<8*HZ;i++) game.step();
  assert.deepEqual(game.builder,redStart);
  assert.notEqual(game.defenders[1].builder.x,lanes.blue.center.x);
  assert.equal(game.upgradeGroup([built.id!],'orc-berserker',0).ok,false);
  assert.equal(game.upgradeGroup([built.id!],'orc-berserker',1).ok,true);
  assert.equal(applyOrder(game,1,{action:'wave'}).ok,false);
  assert.equal(game.sell(built.id!,1).ok,true);
  for (const i of [2,3]) assert.ok(game.towers.some(t => t.owner === i && t.work === 'ready'));
  assert.equal(isOrder({action:'move',at:{x:NaN,z:0}}),false);
  assert.equal(isOrder({action:'build',at,tower:'constructor'}),false);
});

test('peers reproduce shared combat, downstream bot kills and ship damage from both perspectives', () => {
  const team = makeTeam(humans,1);
  assert.equal(team[2].position,'gray');
  const a = new Match(911,'human','red',team,0), b = new Match(911,'orc','blue',team,1);
  const matches = [a,b];
  for (const game of matches) {
    for (let i=0;i<40*HZ;i++) game.step();
    assert.equal(game.waveCount,50);
    game.startWave(); game.step();
    assert.equal(game.creeps.length,5);
    assert.deepEqual(game.creeps.map(c => c.branch),[0,1,2,3,4]);
  }
  let alliedHits = 0;
  while (a.phase === 'wave' && a.tick < 210*HZ) {
    a.step(e => {
      if (e.type !== 'launch') return;
      const creep = a.creeps.find(c => c.id === e.shot.targetId);
      if (creep && creep.branch < 4 && a.towers.some(t => t.id === e.shot.sourceId && t.owner === 2)) alliedHits++;
    });
    b.step();
  }
  assert.ok(alliedHits > 0,'the Gray bot fired on creeps from a human entrance');
  assert.ok(a.kills > 0);
  // Even if the bot holds the first wave perfectly, an undefended match uses one life pool.
  const undefended = [0,1].map(player => new Match(42,'human','red',humans,player));
  for (const game of undefended) {
    game.startWave();
    while (!game.ended && game.tick < 180*HZ) game.step();
    assert.equal(game.lives,0); assert.equal(game.phase,'defeat');
  }
  assert.equal(undefended[0].tick,undefended[1].tick);
  assert.equal(undefended[0].leaks,undefended[1].leaks);
  for (const field of ['tick','phase','lives','kills','leaks','waveIndex','creeps','towers','defenders'] as const)
    assert.deepEqual(a[field],b[field],field);
  assert.equal(a.gold,a.defenders[0].gold);
  assert.equal(b.gold,b.defenders[1].gold);
});
