import assert from 'node:assert/strict';
import { HZ, Match, type CombatEvent, type Shot } from '../src/game/simulation';
import { blueprintCost, type RaceId, type TowerId } from '../src/game/towers';

type Placement = [number, number, TowerId];

// Keep a formation in place to measure one weapon or spell while the ordinary
// attack orders, armor modifiers, missiles, cooldowns and status timers run.
export function encounter(race: RaceId, placements: Placement[], xs: number[], wave = 27, seed = 42) {
  const game = new Match(seed,race);
  game.gold = placements.reduce((sum,[,,id]) => sum+blueprintCost(id),0);
  game.waveIndex = wave-1;
  for (const [x,z,id] of placements) assert.ok(game.build({x,z},id).ok);
  while (game.towers.some(t => t.work !== 'ready')) game.step();
  for (const t of game.towers) t.nextAttack = t.spellReadyAt = Infinity;
  game.startWave();
  while (game.spawned < game.wave.count) game.step();
  game.creeps.splice(xs.length);
  for (const t of game.towers) delete t.spellReadyAt;
  const position = () => game.creeps.forEach((c,i) => {
    Object.assign(c,{x:xs[i],z:0,stage:1,next:0,path:[{x:xs[i],z:-30}]});
  });
  position();
  const step = (count = 1, report?: (event: CombatEvent) => void) => {
    for (let i=0;i<count;i++) { position(); game.step(report); }
  };
  const volley = (flightTicks = HZ) => {
    const t = game.towers[0], shots: Shot[] = [];
    const record = (e: CombatEvent) => { if (e.type === 'impact') shots.push(e.shot); };
    t.nextAttack = game.tick;
    step(1,record);
    t.nextAttack = Infinity;
    step(flightTicks,record);
    return shots;
  };
  return {game,step,volley};
}
