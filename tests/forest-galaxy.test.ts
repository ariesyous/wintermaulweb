import assert from 'node:assert/strict';
import test from 'node:test';
import { armorDamageFactor, DAMAGE_MULTIPLIERS } from '../src/game/reference';
import { HZ, Match } from '../src/game/simulation';
import { RACES, TOWERS, blueprintCost, buildPath, weaponFor, type TowerId } from '../src/game/towers';
import { encounter } from './race-encounter';

function near(actual:number, expected:number) {
  assert.ok(Math.abs(actual-expected)<1e-7, actual+' differs from '+expected);
}

for (const race of ['forest-trolls','galaxy'] as const) {
  test(RACES[race].name+' exposes its Beta14.1 builder, roster, prices and command keys',()=>{
    const forest=race==='forest-trolls', f=RACES[race];
    assert.equal(f.builderRawcode,forest ? 'n046' : 'e00G');
    assert.deepEqual(f.direct.map(id=>TOWERS[id].rawcode),forest
      ? ['n03D','n03E','n03F','n03H','n03G','n03I','n03J','n03L','n03K']
      : ['e00J','e00K','e00L','e00O','e00P','e00Q','e00R','e00S','e00T']);
    assert.deepEqual(f.direct.map(blueprintCost),forest ? [8,50,120,160,200,320,400,800,1000] : [10,30,100,200,350,450,600,850,1000]);
    assert.equal(f.direct.map(id=>TOWERS[id].hotkey).join(''),'QWERASDFZ');
    assert.deepEqual(f.quick,f.direct.slice(0,4));
    assert.deepEqual(f.catalog,forest ? f.direct : [...f.direct,'galaxy-bear','galaxy-crow']);
    const foreign=new Match(1,forest ? 'galaxy' : 'forest-trolls');
    for (const id of f.catalog) {
      const game=new Match(1,race), price=blueprintCost(id);
      game.gold=foreign.gold=price;
      assert.equal(foreign.build({x:0,z:0},id).ok,false);
      assert.ok(game.build({x:0,z:0},id).ok);
      for (const stage of buildPath(id)) {
        assert.equal(game.towers[0].building,stage);
        for (let i=0;i<HZ;i++) game.step();
        assert.equal(game.towers[0].kind,stage);
      }
      assert.equal(game.gold,0);
      assert.ok(game.sell(game.towers[0].id).ok);
      assert.equal(game.gold,price);
    }
  });
}

test('a finished Druid spends no gold to take either permanent Wild Shape',()=>{
  assert.equal(weaponFor('galaxy-druid',false),null);
  assert.equal(weaponFor('galaxy-druid',true),null);
  for (const [kind,code,key] of [['galaxy-bear','e00N','Z'],['galaxy-crow','e00M','X']] as const) {
    assert.deepEqual([TOWERS[kind].rawcode,TOWERS[kind].hotkey,TOWERS[kind].cost,blueprintCost(kind)],[code,key,0,100]);
    const g=new Match(1,'galaxy');
    g.gold=100;
    const {id}=g.build({x:0,z:0},'galaxy-druid');
    assert.ok(id);
    assert.equal(g.upgrade(id,kind).ok,false);
    while (g.towers[0].work!=='ready') g.step();
    assert.ok(g.upgrade(id,kind).ok);
    while (g.towers[0].work!=='ready') g.step();
    assert.deepEqual([g.towers[0].kind,g.gold,g.towers[0].totalPaid],[kind,0,100]);
    for (const form of TOWERS['galaxy-druid'].upgrades) assert.equal(g.upgrade(id,form).ok,false);
  }
  for (const wave of [27,30]) {
    const crow=encounter('galaxy',[[0,0,'galaxy-crow']],[1,9,11],wave);
    const [hit]=crow.volley(2*HZ);
    assert.deepEqual(crow.game.creeps.map(c=>c.hp<c.maxHp),[true,wave===30,false]);
    assert.deepEqual([hit.weapon.type,hit.weapon.range,hit.weapon.splash[0].radius],['magic',700,600]);
    const bear=encounter('galaxy',[[0,0,'galaxy-bear']],[1,3],wave);
    assert.equal(bear.volley()[0].weapon.damageBase+1,3200);
    assert.deepEqual(bear.game.creeps.map(c=>c.hp<c.maxHp),[true,false]);
    assert.equal(encounter('galaxy',[[0,0,'galaxy-bear']],[2.1],wave).volley().length,0);
  }
});

test('the Shadow Priest switches splash weapons on air waves and Bash stuns only its primary victim',()=>{
  for (const wave of [27,30]) {
    const {game,volley}=encounter('forest-trolls',[[0,0,'forest-shadow-priest']],[1,3,4],wave);
    const {weapon}=volley()[0];
    assert.deepEqual([weapon.type,weapon.damageBase+1,weapon.cooldown],['magic',wave===30?246:171,wave===30?.3:.5]);
    assert.deepEqual(game.creeps.map(c=>c.hp<c.maxHp),[true,true,false]);
  }
  for (const [wave,seed] of [[27,8],[27,12],[35,8]]) {
    const {game,volley}=encounter('forest-trolls',[[0,0,'forest-trapper']],wave===35 ? [1] : [1,2],wave,seed);
    const [s]=volley();
    assert.equal(game.creeps[0].stunUntil,seed===12 ? undefined : s.landTick+Math.round((wave===35?.25:.5)*HZ));
    assert.equal(game.creeps[1]?.stunUntil,undefined);
  }
});

test('Jokers give nearby allies haste and the Emperor grants ranged damage without stacking',()=>{
  const fire=(kind:TowerId, auras:[number,TowerId][])=>{
    const {game,step}=encounter('forest-trolls',[[0,0,kind],...auras.map(([x,id]):[number,number,TowerId]=>[x,0,id])],[1],27,8);
    const t=game.towers[0];
    t.nextAttack=game.tick;
    step();
    return {period:t.nextAttack-game.tick, damage:game.shots[0].damage,
      multiplier:DAMAGE_MULTIPLIERS.piercing[game.wave.armorType]*armorDamageFactor(game.wave.armor)};
  };
  const base=fire('forest-warlord',[]);
  const nearJokers=fire('forest-warlord',[[-2,'forest-joker'],[2,'forest-joker']]);
  near(nearJokers.period,base.period/1.2);
  near(fire('forest-warlord',[[8,'forest-joker']]).period,base.period);
  near(fire('forest-joker',[]).period,.5*HZ);
  near(fire('forest-joker',[[2,'forest-joker']]).period,.5*HZ/1.2);
  near(fire('forest-warlord',[[-2,'forest-emperor'],[4,'forest-emperor']]).damage,base.damage*1.2);
  near(fire('forest-warlord',[[5,'forest-emperor']]).damage,base.damage);
  const emperor=fire('forest-emperor',[]);
  near(emperor.damage,2*(799+13)*emperor.multiplier); // Seed 8 rolls 13 on the 51-sided weapon die.
  near(fire('forest-emperor',[[2,'forest-emperor']]).damage,emperor.damage);
});

test('Monsoon keeps pulsing at its cast point after the High Priest is sold',()=>{
  const xs=[1,4.5,6];
  const {game,step}=encounter('forest-trolls',[[0,0,'forest-high-priest']],xs);
  const t=game.towers[0];
  t.nextAttack=game.tick;
  step();
  const cast=game.tick;
  assert.equal(t.spellReadyAt,cast+10*HZ);
  assert.equal(game.storms[0].x,1);
  assert.equal(game.shots.length,1);
  t.nextAttack=Infinity;
  step(HZ);
  assert.ok(game.sell(t.id).ok);
  xs[0]=10;
  const before=game.creeps.map(c=>c.hp);
  step(cast+1.5*HZ-1-game.tick);
  assert.deepEqual(game.creeps.map(c=>c.hp),before);
  step();
  assert.deepEqual(game.creeps.map((c,i)=>before[i]-c.hp),[0,300,0]);
  step(10.5*HZ);
  assert.deepEqual(game.creeps.map((c,i)=>before[i]-c.hp),[0,2400,0]);
  assert.equal(game.storms.length,0);
});

test('Starshot selects up to two additional targets at half weapon damage',()=>{
  const {game,volley}=encounter('galaxy',[[0,0,'galaxy-shooter']],[1,2,4,5,16]);
  const shots=volley();
  const base=20*armorDamageFactor(game.wave.armor);
  assert.deepEqual(shots.map(s=>s.targetId),game.creeps.slice(0,3).map(c=>c.id));
  [base,base/2,base/2,0,0].forEach((damage,i)=>near(game.creeps[i].maxHp-game.creeps[i].hp,damage));
});

test('each Moon Dancer counts landed hits and its fifth hit calls a delayed Star Wave',()=>{
  const xs=[1,3.5,5];
  const {game,step,volley}=encounter('galaxy',[[0,0,'galaxy-dancer'],[2,0,'galaxy-dancer']],xs);
  const [first,second]=game.towers;
  for (let i=0;i<4;i++) volley();
  assert.equal(first.starWaveHits,4);
  assert.equal(game.storms.length,0);
  second.nextAttack=game.tick;
  step();
  second.nextAttack=Infinity;
  step(HZ);
  assert.equal(second.starWaveHits,1);
  first.nextAttack=game.tick;
  step();
  first.nextAttack=Infinity;
  step(game.shots[0].landTick-game.tick);
  assert.equal(first.starWaveHits,0);
  assert.equal(game.storms[0].kind,'star-wave');
  xs[0]=8;
  assert.ok(game.sell(first.id).ok);
  const before=game.creeps.map(c=>c.hp);
  step(HZ-1);
  assert.deepEqual(game.creeps.map(c=>c.hp),before);
  step();
  assert.deepEqual(game.creeps.map((c,i)=>before[i]-c.hp),[0,100,0]);
  assert.equal(game.storms.length,0);
  // A projectile whose primary dies in flight earns no hit.
  second.nextAttack=game.tick;
  step();
  second.nextAttack=Infinity;
  const projectile=game.shots[0];
  game.creeps.find(c=>c.id===projectile.targetId)!.hp=0;
  step(HZ);
  assert.equal(second.starWaveHits,1);
});

test('Night Star burns mechanical, flying and boss enemies once a second in its 300 range',()=>{
  for (const wave of [18,30,35]) {
    const {game,step}=encounter('galaxy',[[0,0,'galaxy-night-star']],wave===35?[1]:[1,4.5,5],wave);
    game.towers[0].nextAttack=game.tick;
    step();
    const first=game.creeps.map(c=>c.maxHp-c.hp);
    assert.deepEqual(first,wave===35 ? [112] : [160,160,0]);
    step(HZ-1);
    assert.deepEqual(game.creeps.map(c=>c.maxHp-c.hp),first);
    step();
    assert.deepEqual(game.creeps.map(c=>c.maxHp-c.hp),first.map(d=>d*2));
  }
});

test('Starfall channels ten local pulses, pauses the weapon and ends when the caster is sold',()=>{
  for (const kind of ['galaxy-chaser','galaxy-mist'] as const) {
    const {game,step}=encounter('galaxy',[[0,0,kind]],[1,15,16]);
    const t=game.towers[0], damage=kind==='galaxy-chaser' ? 100 : 300;
    t.nextAttack=game.tick;
    step();
    const start=game.tick;
    assert.deepEqual([t.spellReadyAt,t.nextAttack],[start+20*HZ,start+10*HZ]);
    step(10*HZ-1);
    assert.equal(game.shots.length,0);
    assert.deepEqual(game.creeps.map(c=>c.maxHp-c.hp),[9*damage,9*damage,0]);
    step();
    assert.deepEqual(game.creeps.map(c=>c.maxHp-c.hp),[10*damage,10*damage,0]);
    assert.equal(game.storms.length,0);
    assert.equal(game.shots.length,1);
    const shot=game.shots[0];
    step(shot.landTick-game.tick);
    assert.equal(game.creeps[0].frostUntil,kind==='galaxy-chaser' ? shot.landTick+10*HZ : 0);
    while (game.tick<start+21*HZ && !game.storms.length) step();
    assert.equal(game.storms.length,1);
    assert.ok(game.sell(t.id).ok);
    step();
    assert.equal(game.storms.length,0);
  }
});

test('Moonstorm rolls once per victim before weapon armor and spell resistance',()=>{
  const shoot=(auras:number[],x:number,seed:number)=>{
    const {game,volley}=encounter('galaxy',[[0,0,'galaxy-crow'],...auras.map((a):[number,number,'galaxy-moonlight']=>[a,0,'galaxy-moonlight'])],[x],27,seed);
    const [s]=volley(2*HZ);
    return (game.creeps[0].maxHp-game.creeps[0].hp-s.damage)/(DAMAGE_MULTIPLIERS.magic[game.wave.armorType]*armorDamageFactor(game.wave.armor));
  };
  near(shoot([2],1,8),800);
  near(shoot([2,4],1,8),800);
  near(shoot([2],1,12),0);
  near(shoot([8],-8,8),0);
  const {game,step}=encounter('galaxy',[[0,0,'galaxy-night-star'],[2,0,'galaxy-moonlight']],[1],35,1972);
  game.towers[0].nextAttack=game.tick;
  step();
  near(game.creeps[0].maxHp-game.creeps[0].hp,(160+800)*.7);
});
