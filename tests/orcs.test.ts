import assert from 'node:assert/strict';
import test from 'node:test';
import { HZ, Match, type CombatEvent } from '../src/game/simulation';
import { ORC_CARD, ORC_TOWERS, type OrcTowerId } from '../src/game/orcs';
import { blueprintCost, buildPath, weaponFor } from '../src/game/towers';
import { orcDefense, orcOpening } from './winning-orders';

function advance(game: Match, ticks: number, report?: (e: CombatEvent)=>void) {
  for (let i=0;i<ticks;i++) game.step(report);
}

test('the Peon has the eight map commands and one reachable upgrade, with race-specific placement', () => {
  assert.equal(ORC_CARD.length,8);
  assert.deepEqual(ORC_CARD.map(id=>ORC_TOWERS[id].cost),[8,50,150,250,375,500,700,1000]);
  assert.deepEqual(buildPath('orc-berserker'),['orc-headhunter','orc-berserker']);
  assert.equal(blueprintCost('orc-berserker'),100);
  const p={x:0,z:0};
  const human=new Match(), orc=new Match(undefined,'orc');
  assert.equal(human.build(p,'orc-grunt').ok,false);
  assert.equal(orc.checkPlacement(p,'base').ok,false);
  assert.equal(orc.build(p,'base').ok,false);
  assert.equal(orc.gold,150);
  assert.equal(orc.faction.catalog.length,9);
  assert.ok(orc.build(p).ok);
  assert.equal(orc.towers[0].kind,'orc-grunt');
  for (const id of Object.keys(ORC_TOWERS) as OrcTowerId[]) {
    const game = new Match(undefined,'orc');
    game.gold = blueprintCost(id);
    assert.ok(game.build(p,id).ok);
    advance(game,buildPath(id).length*HZ);
    assert.equal(game.towers[0].kind,id);
    assert.equal(game.towers[0].work,'ready');
    assert.equal(game.gold,0);
    assert.ok(game.sell(game.towers[0].id).ok);
    assert.equal(game.gold,blueprintCost(id));
  }
  const g = new Match(undefined,'orc');
  g.build(p,'orc-headhunter');
  advance(g,HZ);
  assert.equal(g.upgrade(g.towers[0].id,'arrow').ok,false);
  assert.ok(g.upgrade(g.towers[0].id,'orc-berserker').ok);
  assert.equal(g.gold,50);
  assert.deepEqual(['orc-grunt','orc-barrelmaster','orc-rexxar'].map(id=>weaponFor(id as OrcTowerId,true)),[null,null,null]);
  assert.ok(weaponFor('orc-tauren',true));
});

function encounter(kind: OrcTowerId, wave = 32, chief = false) {
  const game = new Match(42,'orc');
  game.waveIndex = wave-1;
  game.gold = 2000;
  assert.ok(game.build({x:0,z:0},kind).ok);
  if (chief) assert.ok(game.build({x:3,z:0},'orc-chieftain').ok);
  advance(game,4*HZ);
  for (const t of game.towers) t.nextAttack = Infinity;
  game.startWave();
  while (game.spawned < game.wave.count) game.step();
  const hold = () => { for (const [i,c] of game.creeps.entries()) {
    c.x = 1+i*.04; c.z = .2; c.stage = 1; c.path = [{x:c.x,z:-12}]; c.next=0;
    c.hp = c.maxHp = 1_000_000;
  }};
  hold();
  game.towers[0].nextAttack = game.tick;
  return {game,tower:game.towers[0],hold};
}

test('Berserk and Tauren Leadership affect firing cadence and Pulverize strikes nearby ground units', () => {
  for (const chief of [false,true]) {
    const {game,tower,hold} = encounter('orc-berserker',32,chief);
    game.step();
    assert.equal(tower.berserkAt,game.tick);
    const aura = chief ? .25 : 0;
    assert.ok(Math.abs(tower.nextAttack-game.tick-.8*HZ/(1.75+aura))<1e-8);
    const start=tower.berserkAt!;
    while (game.tick < start+5*HZ) {hold();game.step();}
    hold();tower.nextAttack=game.tick;game.step();
    assert.ok(Math.abs(tower.nextAttack-game.tick-.8*HZ/(1+aura))<1e-8);
  }
  const {game,hold}=encounter('orc-tauren');
  let areaHits=0;
  for(let i=0;i<3*HZ;i++) {
    hold(); game.step();
    if (game.creeps.filter(c=>c.hp<c.maxHp).length>1) areaHits++;
  }
  assert.ok(areaHits>0);
});

test('Rokhan creates a five-second attacking ward on each of five different hits', () => {
  const {game,tower,hold} = encounter('orc-rokhan');
  const hits:number[] = [], wardShots:number[] = [];
  const record = (e: CombatEvent) => {
    if (e.type === 'impact' && e.shot.sourceId===tower.id) hits.push(e.shot.targetId);
    if (e.type === 'launch' && e.shot.effect==='corruption') wardShots.push(e.shot.sourceId);
  };
  game.step(record); tower.nextAttack=Infinity;
  for(let i=0;i<2*HZ;i++) {hold();game.step(record);}
  assert.equal(new Set(hits).size,5);
  assert.equal(game.summons.length,5);
  assert.equal(new Set(wardShots).size,5);
  const lastExpiry=Math.max(...game.summons.map(unit=>unit.expires));
  while(game.tick<lastExpiry-1){hold();game.step();}
  assert.ok(game.summons.length>0);
  game.step();
  assert.equal(game.summons.length,0);
});

test('Thrall forks real damage to up to three enemies and Rexxar can command each timed companion', () => {
  const thrall=encounter('orc-thrall');
  const forks=new Map<number,Set<number>>();
  for(let i=0;i<2*HZ;i++){
    thrall.hold();thrall.game.step(event=>{
      if(event.type==='impact' && event.shot.effect==='lightning'){
        const set=forks.get(event.tick)??new Set<number>();set.add(event.shot.targetId);forks.set(event.tick,set);
        assert.equal(event.shot.damage,500);
      }
    });
  }
  assert.ok([...forks.values()].some(set=>set.size>=3));
  for(const [kind,wave] of [['misha',32],['huffer',32],['hawk',30]] as const) {
    const {game,tower,hold}=encounter('orc-rexxar',wave);
    tower.nextAttack=Infinity;
    assert.ok(game.summonCompanion(tower.id,kind).ok);
    assert.equal(game.summonCompanion(tower.id,kind).ok,false);
    const ally=game.summons[0], start=game.tick;
    let hits=0;
    for(let i=0;i<2*HZ;i++){hold();game.step(e=>{if(e.type==='impact'&&e.shot.sourceId===ally.id)hits++;});}
    assert.ok(hits>0);
    assert.equal(ally.expires,start+30*HZ);
    while(game.tick<start+30*HZ){hold();game.step();}
    assert.equal(game.summons.length,0);
    assert.equal(game.summonCompanion(tower.id,kind).ok,false);
    while(game.tick<start+50*HZ){hold();game.step();}
    assert.ok(game.summonCompanion(tower.id,kind).ok);
  }
});

test('Orc Stronghold defeats Archimonde with normal income and legal tower orders', () => {
  const game=new Match(undefined,'orc');
  let orders=orcOpening, next=0;
  for(let wave=1;wave<=35;wave++){
    assert.equal(game.waveIndex+1,wave);
    if (wave===11) {
      assert.equal(next,orcOpening.length);
      for(const tower of [...game.towers]) assert.ok(game.sell(tower.id).ok);
      orders=orcDefense; next=0;
    }
    while(next<orders.length){
      const [x,z,kind]=orders[next];
      if(game.gold<blueprintCost(kind))break;
      const result=game.build({x,z},kind);
      assert.ok(result.ok,result.text);
      next++;
    }
    advance(game,(wave===1?65:17)*HZ);
    assert.ok(game.routes.open);
    assert.ok(game.startWave().ok);
    const deadline=game.tick+240*HZ;
    while(game.phase==='wave' && game.tick<deadline)game.step();
    assert.equal(game.phase,wave===35?'complete':'prepare');
  }
  assert.equal(next,orcDefense.length);
  assert.equal(game.kills+game.leaks,305);
  assert.equal(game.waveKills,1);
  assert.ok(game.lives>0);
});
