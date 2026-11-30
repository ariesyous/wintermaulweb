import assert from 'node:assert/strict';
import test from 'node:test';
import { armorDamageFactor, DAMAGE_MULTIPLIERS } from '../src/game/reference';
import { HZ, Match, type CombatEvent, type Shot } from '../src/game/simulation';
import { RACES, TOWERS, blueprintCost, buildPath, weaponFor } from '../src/game/towers';
import { encounter } from './race-encounter';

for (const race of ['aviaries','outland'] as const) {
  test(RACES[race].name+' builds every Beta14.1 tower and charges each construction stage', () => {
    const aviary = race === 'aviaries', faction = RACES[race];
    assert.equal(faction.builderRawcode,aviary ? 'eC10' : 'u001');
    assert.deepEqual(faction.direct.map(id => TOWERS[id].rawcode), aviary
      ? ['hC11','oC18','hC36','h005','h00Q','h00M','oC60','oC68','o00U']
      : ['o003','o004','o005','o00V','o007','o016','o01B','u01C']);
    assert.deepEqual(faction.direct.map(blueprintCost), aviary ? [8,40,100,175,250,280,350,450,600] : [8,50,100,120,200,500,800,950]);
    assert.equal(faction.direct.map(id => TOWERS[id].hotkey).join(''),aviary ? 'QWERASDFZ' : 'QWERASDF');
    assert.deepEqual(faction.quick,faction.direct.slice(0,4));
    assert.deepEqual(faction.catalog, aviary ? faction.direct : [...faction.direct,'outland-nether-drake']);
    for (const id of faction.catalog) {
      const game = new Match(1,race), price = blueprintCost(id);
      game.gold = price;
      assert.ok(game.build({x:0,z:0},id).ok);
      assert.equal(game.gold,0);
      const stages = buildPath(id);
      assert.deepEqual(stages,id === 'outland-nether-drake' ? ['outland-hatchling',id] : [id]);
      for (const stage of stages) {
        assert.equal(game.towers[0].building, stage);
        for (let i=0;i<HZ;i++) game.step();
        assert.equal(game.towers[0].kind,stage);
      }
      assert.equal(game.towers[0].work,'ready');
      assert.ok(game.sell(game.towers[0].id).ok);
      assert.equal(game.gold,price);
      const other = new Match(1,aviary ? 'outland' : 'aviaries');
      other.gold = price;
      assert.equal(other.build({x:0,z:0},id).ok,false);
    }
  });
}

test('a finished Nether Drake Hatchling pays the 325-gold upgrade once', () => {
  const game = new Match(1,'outland');
  const id = game.build({x:0,z:0},'outland-hatchling').id!;
  for (let i=0;i<HZ;i++) game.step();
  const stage = TOWERS['outland-nether-drake'];
  assert.deepEqual([stage.rawcode,stage.hotkey,stage.cost,blueprintCost(stage.id)],['o011','A',325,375]);
  game.gold = 324;
  assert.equal(game.upgrade(id,stage.id).ok,false);
  assert.equal(game.gold,324);
  game.gold++;
  assert.ok(game.upgrade(id,stage.id).ok);
  assert.equal(game.upgrade(id,stage.id).ok,false);
  for (let i=0;i<HZ;i++) game.step();
  assert.deepEqual([game.gold,game.towers[0].totalPaid,game.towers[0].kind],[0,375,stage.id]);
});

test('Gargoyles switch weapons and Nether Drakes reserve their splash for fliers', () => {
  for (const [id,range] of [['outland-hatchling',400],['outland-nether-drake',500]] as const) {
    for (const wave of [27,30]) {
      const {game,volley} = encounter('outland',[[0,0,id]],[.5,.5+(range-10)/64,.5+(range+10)/64],wave);
      volley();
      assert.deepEqual(game.creeps.map(c => c.hp<c.maxHp),[true,wave===30,false]);
    }
  }
  for (const wave of [27,30]) {
    const {game,volley} = encounter('aviaries',[[0,0,'aviary-gargoyle']],[.5,.85,1.5],wave);
    const [shot] = volley();
    assert.deepEqual([shot.weapon.range,shot.weapon.cooldown],wave===27 ? [500,.4] : [700,1]);
    assert.deepEqual(game.creeps.map(c => c.hp<c.maxHp),[true,wave===30,false]);
  }
});

test('Chain Lightning hits four distinct enemies, loses 15% per jump, and recharges independently', () => {
  const {game,step} = encounter('aviaries',[[0,0,'aviary-gyrocopter']],[.4,4,9,14,19,34]);
  const hits: Shot[] = [];
  game.towers[0].nextAttack = game.tick;
  const record = (e: CombatEvent) => { if (e.type==='impact') hits.push(e.shot); };
  step(1,record);
  assert.deepEqual(hits.map(s=>s.targetId),game.creeps.slice(0,4).map(c=>c.id));
  assert.ok(hits.every(s=>s.effect==='lightning'));
  for (const [i,shot] of hits.entries()) assert.ok(Math.abs(shot.damage-150*.85**i)<1e-8);
  step(4*HZ,record);
  const casts = hits.filter(s=>s.effect==='lightning' && s.bounced?.length===0);
  assert.ok(casts.length>=4);
  for (const [i,cast] of casts.slice(1).entries()) assert.ok(cast.launchTick-casts[i].launchTick>=HZ);
  assert.ok(hits.some(s=>!s.effect && s.weapon.type==='magic'));
  const boss = encounter('aviaries',[[0,0,'aviary-gyrocopter']],[.5],35);
  assert.equal(boss.volley()[0].damage,105);
});

test('Deadly Venom uses current health around the Wyvern, spares the last hit point, and excludes bosses', () => {
  for (const wave of [29,30]) {
    const {game,volley} = encounter('aviaries',[[0,0,'aviary-wyvern']],[1.6,-1.55,2.45,1.2],wave);
    const [main,across,outside,weak] = game.creeps;
    main.hp=12000; across.hp=100; weak.hp=1.1;
    assert.ok(game.focusFire([game.towers[0].id],main.id).ok);
    const [hit] = volley();
    assert.equal(main.hp,12000*.85-hit.damage);
    assert.deepEqual([across.hp,outside.hp,weak.hp],[85,outside.maxHp,1]);
  }
  const {game,volley} = encounter('aviaries',[[0,0,'aviary-wyvern']],[1],35);
  const [hit] = volley();
  assert.equal(game.creeps[0].hp,game.wave.hp-hit.damage);
});

test('Bloodlust autocasts one engaged ally per second, accelerates its weapon, and expires', () => {
  const {game,step} = encounter('outland',[[0,0,'outland-warlock'],[2,0,'outland-rend'],[-11,-12,'outland-champion']],[.5,-10]);
  const [caster,ally,far] = game.towers;
  step();
  assert.equal(caster.bloodlustUntil,game.tick+15*HZ);
  step(HZ-1);
  assert.equal(ally.bloodlustUntil,undefined);
  step();
  assert.equal(ally.bloodlustUntil,game.tick+15*HZ);
  assert.equal(game.toggleBloodlust(ally.id).ok,false);
  assert.ok(game.toggleBloodlust(caster.id).ok);
  const period = weaponFor(ally.kind,false)!.cooldown*HZ;
  ally.nextAttack = game.tick+1;
  step();
  assert.ok(Math.abs(ally.nextAttack-game.tick-period/1.4)<1e-8);
  ally.nextAttack = Infinity;
  step(15*HZ);
  ally.nextAttack = game.tick+1;
  step();
  assert.equal(ally.nextAttack-game.tick,period);
  assert.equal(far.bloodlustUntil,undefined);
  assert.ok(game.toggleBloodlust(caster.id).ok);
  step(HZ+1);
  assert.ok(ally.bloodlustUntil!>game.tick);
});

test('Chaos Grunt and Raider crits and Rend’s hundred dice consume the seeded weapon rolls', () => {
  for (const id of ['outland-grunt','outland-raider','outland-rend'] as const) {
    const {game,volley} = encounter('outland',[[0,0,id]],[.6]);
    const w = TOWERS[id].attack!;
    assert.equal(w.dice,id==='outland-rend' ? 100 : 1);
    let seed=42;
    const roll = (sides: number) => {
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      return 1+Math.floor(seed/4294967296*sides);
    };
    const crits = new Set<boolean>();
    for (let i=0;i<8;i++) {
      let raw=w.damageBase;
      for (let j=0;j<w.dice;j++) raw+=roll(w.sides);
      const critical=id!=='outland-rend' && roll(100)<=50;
      crits.add(critical);
      if (critical) raw*=2;
      const [shot]=volley();
      assert.equal(shot.damage,raw*DAMAGE_MULTIPLIERS.chaos[game.wave.armorType]*armorDamageFactor(game.wave.armor));
    }
    if (id!=='outland-rend') assert.equal(crits.size,2);
  }
});

test('Rain of Fire lands once at the impact location and burns the struck enemies for ten seconds', () => {
  const xs=[.5,4.1,8], {game,step} = encounter('outland',[[0,0,'outland-magtheridon']],xs);
  const [target,near,far] = game.creeps;
  game.towers[0].nextAttack=game.tick;
  step();
  game.towers[0].nextAttack=Infinity;
  for (let i=0;i<HZ && !game.fires.length;i++) step();
  assert.equal(game.fires.length,1); // The seeded first hit procs Firefall.
  const fire=game.fires[0], afterAttack=target.hp;
  assert.equal(fire.kind,'rain-of-fire');
  xs[0]=11; // The original target escapes the telegraphed area.
  step(fire.impactTick-game.tick);
  assert.deepEqual([target.hp,near.hp,far.hp],[afterAttack,near.maxHp-2500,far.maxHp]);
  xs[1]=10;
  step(10*HZ);
  assert.equal(near.hp,near.maxHp-2500-10*50);
  assert.equal(near.rainBurn,undefined);
  assert.equal(game.fires.length,0);
  step(HZ);
  assert.equal(near.hp,near.maxHp-3000);

  const group = encounter('outland',[[0,0,'outland-magtheridon']],[.5,1,1.5,2,2.5]);
  group.volley();
  // The same weapon hit five enemies. With this seed the first and fifth
  // damage events call down separate waves at their victims' coordinates.
  assert.deepEqual(group.game.fires.map(f => f.x),[.5,2.5]);
});
