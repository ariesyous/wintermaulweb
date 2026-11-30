import assert from 'node:assert/strict';
import test from 'node:test';
import { HZ, Match } from '../src/game/simulation';
import { armorDamageFactor } from '../src/game/reference';
import { RACES, TOWERS, blueprintCost, buildPath, weaponFor } from '../src/game/towers';
import { encounter } from './race-encounter';

for (const race of ['dwarves','goblins'] as const) {
  test(RACES[race].name+' exposes every Beta14.1 build command at its native price',()=>{
    const dwarf=race==='dwarves', f=RACES[race];
    assert.equal(f.builderRawcode,dwarf ? 'e00H' : 'e005');
    assert.deepEqual(f.direct.map(id=>TOWERS[id].rawcode),dwarf
      ? ['n05H','n05I','n05J','n05K','n05L','n05M','n05N','n05O','n05Q']
      : ['h011','o01M','o01R','o01N','o01O','o01P','o01S']);
    assert.deepEqual(f.direct.map(blueprintCost),dwarf ? [5,30,50,90,150,225,400,650,1000] : [10,75,150,225,400,600,1050]);
    assert.equal(f.direct.map(id=>TOWERS[id].hotkey).join(''),dwarf ? 'QWERASDFZ' : 'QWERASD');
    assert.deepEqual(f.quick,f.direct.slice(0,4));
    assert.deepEqual(f.catalog,dwarf ? [...f.direct,'dwarf-golden-hunter'] : f.direct);
    for (const id of f.catalog) {
      const g=new Match(1,race), price=blueprintCost(id);
      g.gold=price;
      assert.ok(g.build({x:0,z:0},id).ok);
      for (const stage of buildPath(id)) {
        assert.equal(g.towers[0].building,stage);
        for (let i=0;i<HZ;i++) g.step();
        assert.equal(g.towers[0].kind,stage);
      }
      assert.equal(g.gold,0);
      assert.ok(g.sell(g.towers[0].id).ok);
      assert.equal(g.gold,price);
      const other=new Match(1,dwarf ? 'goblins' : 'dwarves');
      other.gold=price;
      assert.equal(other.build({x:0,z:0},id).ok,false);
    }
  });
}

test('Golden Hunters upgrade with V for 800 gold and chain through five separate targets',()=>{
  const g=new Match(1,'dwarves'), gold=TOWERS['dwarf-golden-hunter'];
  assert.deepEqual([gold.rawcode,gold.hotkey,gold.cost,blueprintCost(gold.id)],['n05P','V',800,850]);
  const id=g.build({x:0,z:0},'dwarf-hunter').id!;
  for(let i=0;i<HZ;i++) g.step();
  g.gold=799;
  assert.equal(g.upgrade(id,gold.id).ok,false);
  g.gold++;
  assert.ok(g.upgrade(id,gold.id).ok);
  assert.equal(g.upgrade(id,gold.id).ok,false);
  for(let i=0;i<HZ;i++) g.step();
  assert.deepEqual([g.gold,g.towers[0].kind,g.towers[0].totalPaid],[0,gold.id,850]);
  for(const kind of ['dwarf-hunter','dwarf-golden-hunter'] as const) {
    const {game,volley}=encounter('dwarves',[[0,0,kind]],[.5,4,8,12,16,20]);
    const hits=volley();
    assert.deepEqual(hits.map(s=>s.targetId),game.creeps.slice(0,kind==='dwarf-hunter'?3:5).map(c=>c.id));
    assert.ok(hits.every(s=>s.damage===hits[0].damage));
  }
});

test('Forge damage is local and does not stack, and the Warrior reduces armor per victim',()=>{
  const fire=(xs:number[])=>{
    const {volley}=encounter('dwarves',[[0,0,'dwarf-hunter'],...xs.map(x=>[x,0,'dwarf-blacksmith'] as [number,number,'dwarf-blacksmith'])],[1]);
    return volley()[0].damage;
  };
  const base=fire([]);
  assert.equal(fire([4]),base);
  assert.ok(Math.abs(fire([2,-2])-1.25*base)<1e-8);
  const {game,volley}=encounter('dwarves',[[0,0,'dwarf-golem'],[4,0,'dwarf-warrior']],[1,-3]);
  const [s]=volley(2*HZ), armor=game.wave.armor;
  const healthLost=game.creeps.map(c=>c.maxHp-c.hp);
  assert.ok(Math.abs(healthLost[0]-s.damage*armorDamageFactor(armor-5)/armorDamageFactor(armor))<1e-7);
  assert.ok(Math.abs(healthLost[1]-s.damage)<1e-7);
  assert.deepEqual([weaponFor('dwarf-warrior',false)?.type,weaponFor('dwarf-warrior',true)?.range],['chaos',400]);
});

test('Mortar snowballs chill their blast on the ground and Dazzle fires five timed pulses',()=>{
  const mortar=encounter('dwarves',[[0,0,'dwarf-mortar']],[1,2,3]);
  mortar.volley(2*HZ);
  assert.deepEqual(mortar.game.creeps.map(c=>c.frostUntil>mortar.game.tick),[true,true,false]);
  assert.equal(weaponFor('dwarf-mortar',true),null);
  for (const wave of [27,30,35]) {
    const {game,step}=encounter('dwarves',[[0,0,'dwarf-flying']],wave===35?[1]:[1,4,5],wave);
    const t=game.towers[0]; t.nextAttack=game.tick;
    step(); t.nextAttack=Infinity;
    const b=game.bombardments[0];
    assert.equal(b.kind,'dazzle');
    assert.equal(t.spellReadyAt,game.tick+5*HZ);
    step(b.landTick-game.tick);
    const c=game.creeps[0], stunEnd=c.stunUntil!;
    assert.equal(stunEnd-game.tick,(wave===35?.5:1)*HZ);
    step(HZ);
    assert.equal(game.bombardments.length,0);
    assert.equal(c.stunUntil,stunEnd);
    assert.deepEqual(game.creeps.map(c=>c.maxHp-c.hp),wave===35 ? [350] : [500,500,0]);
  }
});

test('the King sends a single moving Shockwave forward on a successful damage roll',()=>{
  const {game,step}=encounter('dwarves',[[0,0,'dwarf-king']],[1,5,-3,9],27,8);
  game.towers[0].nextAttack=game.tick; step(); game.towers[0].nextAttack=Infinity;
  step(); // Melee damage point and the first seeded proc.
  assert.equal(game.shockwaves.length,1);
  assert.equal(game.creeps[1].hp,game.creeps[1].maxHp);
  step(HZ);
  assert.deepEqual(game.creeps.slice(1).map(c=>c.maxHp-c.hp),[1000,0,0]);
  assert.equal(game.shockwaves.length,0);
  const miss=encounter('dwarves',[[0,0,'dwarf-king']],[1,5],27,328);
  miss.volley(); // The native trigger returns when the 1–100 roll is exactly 3.
  assert.equal(miss.game.creeps[1].hp,miss.game.creeps[1].maxHp);
});

test('Pocket Factory clocks run during preparation and its robots obey lifetime, leash and target mask',()=>{
  const game=new Match(1,'goblins');
  game.build({x:0,z:0},'goblin-factory');
  const advance=(n:number)=>{for(let i=0;i<n;i++)game.step();};
  advance(10*HZ-1); assert.equal(game.summons.length,0);
  advance(1);
  const first=game.summons[0];
  assert.deepEqual([first.kind,first.owner,first.expires-game.tick],['mecha-goblin',game.towers[0].id,12*HZ]);
  advance(9*HZ); assert.equal(game.summons.length,2);
  advance(3*HZ); assert.equal(game.summons.length,1);
  assert.notEqual(game.summons[0].id,first.id);
  for (const [wave,x,pursues] of [[27,10,true],[27,14,false],[30,10,false]] as const) {
    const f=encounter('goblins',[[0,0,'goblin-factory']],[x],wave);
    f.game.towers[0].summonReadyAt=f.game.tick+1;
    f.step();
    const robot=f.game.summons.at(-1)!;
    assert.equal(robot.moving,pursues);
    f.step(5*HZ);
    assert.equal(f.game.creeps[0].hp<f.game.creeps[0].maxHp,pursues);
  }
});

test('Sappers blast all enemies within 650 range and their weapon only splashes air',()=>{
  for (const wave of [27,30]) {
    const {game,step,volley}=encounter('goblins',[[0,0,'goblin-sappers']],[1,1.5,10,11],wave);
    const t=game.towers[0]; t.nextAttack=game.tick;
    step(); t.nextAttack=Infinity;
    assert.deepEqual(game.creeps.map(c=>c.maxHp-c.hp),[375,375,375,0]);
    assert.equal(t.spellReadyAt,game.tick+8*HZ);
    volley();
    assert.equal(game.creeps[1].maxHp-game.creeps[1].hp>375,wave===30);
  }
});

test('the Minelayer charges for fifteen seconds and plants a two-second mine with two damage radii',()=>{
  const fresh=new Match(1,'goblins');
  fresh.build({x:0,z:0},'goblin-minelayer');
  while(fresh.towers[0].work!=='ready')fresh.step();
  assert.equal(fresh.towers[0].spellReadyAt,fresh.tick+15*HZ);
  const {game,step}=encounter('goblins',[[0,0,'goblin-minelayer']],[1,4.8,6.9,7.4]);
  const t=game.towers[0];
  t.nextAttack=game.tick; step(); t.nextAttack=Infinity;
  for (let i=0;i<HZ && !game.bombardments.length;i++) step();
  const b=game.bombardments[0];
  assert.equal(b.kind,'mine');
  assert.equal(b.landTick,game.tick+2*HZ);
  assert.equal(t.spellReadyAt,game.tick+15*HZ);
  step(2*HZ-1);
  const before=game.creeps.map(c=>c.hp);
  step();
  assert.deepEqual(game.creeps.map((c,i)=>before[i]-c.hp),[1500,1500,850,0]);
  assert.equal(weaponFor('goblin-minelayer',true),null);
});

test('Acid Bomb affects organic units in its radius and expires sooner on the boss',()=>{
  for (const wave of [18,27,35]) {
    const {game,volley,step}=encounter('goblins',[[0,0,'goblin-alchemist']],wave===35?[1]:[1,8,9],wave);
    const [s]=volley();
    if (wave===18) {
      assert.equal(s.effect,undefined);
      assert.ok(game.creeps.every(c=>!c.acid));
      continue;
    }
    assert.equal(s.effect,'corruption');
    const victim=game.creeps[0], acid=victim.acid!;
    assert.equal(acid.expires-s.landTick,(wave===35?10:20)*HZ);
    if(wave!==35) assert.deepEqual(game.creeps.map(c=>!!c.acid),[true,true,false]);
    // While the autocast cools down, ordinary shells benefit from the reduced armor.
    const before=victim.hp, [ordinary]=volley();
    const armor=game.wave.armor, perSecond=wave===35?70:100;
    assert.ok(Math.abs(before-victim.hp-perSecond-ordinary.damage*armorDamageFactor(armor-5)/armorDamageFactor(armor))<1e-7);
    step(acid.expires-game.tick);
    assert.equal(victim.acid,undefined);
  }
});

test('a Blademaster mirror attacks independently for ten seconds without creating new images',()=>{
  const {game,step}=encounter('goblins',[[0,0,'goblin-blademaster']],[1],27,12);
  const t=game.towers[0]; t.nextAttack=game.tick; step(); t.nextAttack=Infinity;
  step(3);
  const mirror=game.summons[0];
  assert.deepEqual([mirror.kind,mirror.owner,mirror.expires-game.tick],['goblin-mirror',t.id,10*HZ]);
  const hitOwners=new Set<number>();
  step(10*HZ,e=>{if(e.type==='impact')hitOwners.add(e.shot.sourceId);});
  assert.deepEqual([...hitOwners],[mirror.id]);
  assert.equal(game.summons.length,0);
});

test('Tinker splash victims can call their own rocket barrage and only ground units take its pulses',()=>{
  for(const wave of [27,30]) {
    const {game,step}=encounter('goblins',[[0,0,'goblin-tinker']],[1,2,5],wave,12);
    const t=game.towers[0]; t.nextAttack=game.tick; step(); t.nextAttack=Infinity;
    for(let i=0;i<HZ && !game.bombardments.length;i++)step();
    const b=game.bombardments[0];
    assert.equal(b?.kind,'rockets');
    assert.equal(b.x,2); // Only the secondary weapon victim rolls a 4 on this seed.
    const c=game.creeps[2], before=c.hp;
    step(b.landTick-game.tick+HZ);
    assert.equal(before-c.hp,wave===30?0:2500);
    assert.equal(c.stunUntil,wave===30?undefined:b.landTick+Math.round(1.25*HZ));
  }
  const boss=encounter('goblins',[[0,0,'goblin-tinker']],[1],35,8);
  const t=boss.game.towers[0]; t.nextAttack=boss.game.tick; boss.step(); t.nextAttack=Infinity;
  for(let i=0;i<HZ && !boss.game.bombardments.length;i++)boss.step();
  const firstPulse=boss.game.bombardments[0].landTick;
  boss.step(firstPulse-boss.game.tick);
  const c=boss.game.creeps[0], z=c.z;
  assert.equal(c.stunUntil,firstPulse+1);
  boss.game.step();
  assert.equal(c.z,z);
  boss.game.step();
  assert.ok(c.z<z);
});
