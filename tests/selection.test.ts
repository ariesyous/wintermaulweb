import { strict as assert } from 'node:assert';
import test from 'node:test';
import { TowerSelection } from '../src/game/selection';
import { HZ, Match } from '../src/game/simulation';

test('same-type selection is uncapped, viewport-limited, and keeps the clicked tower focused', () => {
  const match = new Match();
  match.gold = 220;
  const points = [-8,-6,-4,-2,2,4,6].flatMap(x => [-4,0,4].map(z => ({x,z})));
  for (const [i,p] of points.entries()) assert.ok(match.build(p,i === 18 ? 'cannon' : 'arrow').ok);
  for (let tick = 0; tick < 85 * HZ; tick++) match.step();
  const selection = new TowerSelection();
  const towers = match.towers;
  assert.ok(match.upgrade(towers[20].id,'venom').ok);
  for (let tick = 0; tick < HZ; tick++) match.step();
  selection.sameType(towers[8], towers, towers.slice(0,19).map(t => t.id));
  assert.equal(selection.ids.length,18);
  assert.equal(selection.focus,towers[8].id);
  assert.ok(!selection.ids.includes(towers[18].id) && !selection.ids.includes(towers[19].id));
  selection.toggle(towers[2].id);
  selection.toggle(towers[19].id);
  assert.equal(selection.focus,towers[19].id);
  match.sell(selection.focus!);
  assert.equal(selection.members(match.towers).length,17);
  assert.equal(selection.focus,towers[8].id);
});

test('bulk upgrades charge once per eligible tower and reject an unaffordable total atomically', () => {
  const match = new Match();
  const ids = [-4,0,4].map(x => match.build({x,z:3}).id!);
  for (let tick = 0; tick < 10 * HZ; tick++) match.step();
  match.gold = 10;
  assert.equal(match.upgradeGroup(ids,'arrow').ok,false);
  assert.equal(match.gold,10);
  assert.ok(match.towers.every(t => t.work === 'ready'));
  assert.ok(match.upgrade(ids[1],'arrow').ok);
  assert.equal(match.gold,5);
  assert.ok(match.upgradeGroup([ids[0],ids[0],ids[1]],'arrow').ok);
  assert.equal(match.gold,0);
  assert.equal(match.towers[2].work,'ready');
});
