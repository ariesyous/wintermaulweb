import assert from 'node:assert/strict';
import test from 'node:test';
import { HZ, Match } from '../src/game/simulation';
import { RACES, TOWERS, blueprintCost } from '../src/game/towers';
import { aviaryDefense, critterDefense, critterOpening, dwarfDefense, forestDefense, galaxyDefense, gnollDefense, goblinDefense, outlandDefense } from './winning-orders';

const openings = {critters:critterOpening, gnoll:gnollDefense, aviaries:aviaryDefense, outland:outlandDefense,
  dwarves:dwarfDefense, goblins:goblinDefense, 'forest-trolls':forestDefense, galaxy:galaxyDefense};
function playCampaign(race: keyof typeof openings, frameTicks: number) {
  const game = new Match(undefined,race);
  let orders = openings[race];
  let next = 0;
  const rounds = [];
  for (let wave = 1; wave <= 35; wave++) {
    assert.equal(game.waveIndex+1,wave);
    if (race === 'critters' && wave === 14) {
      assert.equal(next,orders.length);
      for (const tower of [...game.towers]) {
        if (tower.kind !== 'critter-maze' || (tower.x === 11 && tower.z === 7)) assert.ok(game.sell(tower.id).ok);
      }
      orders = critterDefense;
      next = 0;
    }
    const limit = wave === 1 ? orders.length : 12;
    for (let placed = 0; next < orders.length && placed < limit; placed++, next++) {
      const [x,z,kind] = orders[next];
      const previous = game.towers.find(t => t.x === x && t.z === z);
      if (previous && game.canUpgrade(previous,kind)) {
        if (game.gold < TOWERS[kind].cost) break;
        assert.ok(game.upgrade(previous.id,kind).ok);
      } else {
        if (game.gold + (previous ? game.refund(previous) : 0) < blueprintCost(kind)) break;
        if (previous) assert.ok(game.sell(previous.id).ok);
        const result = game.build({x,z},kind);
        assert.ok(result.ok,result.text);
      }
    }
    const prepTicks = (wave === 1 ? 85 : 19)*HZ;
    for (let i=0;i<prepTicks;i++) game.step();
    assert.ok(game.routes.open);
    assert.ok(game.startWave().ok);
    const deadline = game.tick + 240*HZ;
    while (game.phase === 'wave' && game.tick < deadline) {
      for (let i=0; i<frameTicks && game.phase==='wave'; i++) game.step();
    }
    assert.equal(game.phase,wave === 35 ? 'complete' : 'prepare');
    rounds.push([game.tick,game.kills,game.leaks,game.gold,game.lives]);
  }
  assert.equal(next,orders.length);
  assert.equal(game.kills+game.leaks,305);
  assert.equal(game.waveKills,1);
  assert.equal(game.bossBoarded,false);
  return rounds;
}

for (const race of Object.keys(openings) as (keyof typeof openings)[]) {
  test(RACES[race].name + ' defeats Archimonde on normal income across frame batches', () => {
    assert.deepEqual(playCampaign(race,1),playCampaign(race,7));
  });
}
