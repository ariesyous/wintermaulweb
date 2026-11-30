import type { HumanTowerId, TowerAttack, TowerDefinition } from './towers';
import { attack, tower } from './tower-data';

export type OrcTowerId = 'orc-grunt' | 'orc-headhunter' | 'orc-berserker' | 'orc-barrelmaster' | 'orc-tauren' | 'orc-chieftain' | 'orc-rexxar' | 'orc-rokhan' | 'orc-thrall';
export type Companion = 'misha' | 'huffer' | 'hawk';
export type AllyKind = Companion | 'ward';

const splash = (full: number, half = 0, outer = 0): TowerAttack['splash'] => [
  {radius:full, factor:1}, {radius:half, factor:.5}, {radius:outer, factor:.1},
].filter(ring => ring.radius > 0);

/** nC03's build list, in its original command-card order. */
export const ORC_CARD: readonly OrcTowerId[] = ['orc-grunt','orc-headhunter','orc-barrelmaster','orc-tauren','orc-chieftain','orc-rexxar','orc-rokhan','orc-thrall'];
export const ORC_TOWERS: Record<OrcTowerId, TowerDefinition> = {
  'orc-grunt': tower('orc-grunt','Grunt','hC02',8,'Q',attack('normal',60,128,.8,0,{air:false}),
    'An inexpensive axe fighter. Line the outside of a bend to keep ground enemies in reach.'),
  'orc-headhunter': tower('orc-headhunter','Headhunter','oC19',50,'W',attack('piercing',50,800,.8,.3,{sides:51,splash:splash(75)}),
    'Throws spears at ground and air enemies. Each spear damages targets within 75 range of impact.', ['orc-berserker']),
  'orc-berserker': tower('orc-berserker','Berserker','o00E',50,'Z',attack('chaos',100,800,.8,.3,{sides:51,splash:splash(75,100,125)}),
    'Chaos spears splash nearby enemies. Attacking triggers Berserk for five seconds, granting 75% attack speed on a ten-second cooldown.'),
  'orc-barrelmaster': tower('orc-barrelmaster','Barrelmaster','oC58',150,'E',attack('normal',200,800,.75,.1,{air:false,projectileSpeed:1800,splash:splash(175,200,250)}),
    'Samuro lobs explosive barrels. The blast deals full damage within 175 range and tapers out to 250. Hits ground enemies.'),
  // The map tooltip says ground only, but the primary weapon explicitly permits air. Pulverize targets ground.
  'orc-tauren': tower('orc-tauren','Tauren','oC64',250,'R',attack('siege',200,128,.5,.3),
    'Swings a siege totem in melee. Pulverize has a 60% chance to deal 500 extra damage to nearby ground enemies.'),
  'orc-chieftain': tower('orc-chieftain','Tauren Chieftain','o00S',375,'A',attack('magic',500,800,.75,.3,{splash:splash(100,150,200)}),
    'Hurls magic fire. Tauren Leadership increases the attack speed of friendly units within 1,000 range by 25%.'),
  'orc-rexxar': tower('orc-rexxar','Rexxar','o00P',500,'S',attack('normal',1000,128,.5,.1,{air:false}),
    'Fights with twin axes. Select Rexxar to summon Misha for melee, Huffer for ranged attacks, or a Spirit Hawk for air defense.'),
  'orc-rokhan': tower('orc-rokhan','Rokhan','h002',700,'D',attack('piercing',5000,1000,3,.3),
    'His glaive bounces to as many as five enemies. Each hit leaves a Serpent Ward that fires 500-damage volleys for five seconds.'),
  'orc-thrall': tower('orc-thrall','Warchief Thrall','oC65',1000,'F',attack('piercing',500,1000,0,0,{projectileSpeed:1800,splash:splash(100)}),
    'Fires a rapid barrage. Each damaging hit has a 5% chance to call Forked Lightning against up to three enemies.'),
};

export const orcWeaponStyles: Record<OrcTowerId,HumanTowerId> = {
  'orc-grunt':'knight', 'orc-headhunter':'arrow', 'orc-berserker':'venom', 'orc-barrelmaster':'cannon',
  'orc-tauren':'boulder', 'orc-chieftain':'fire', 'orc-rexxar':'knight', 'orc-rokhan':'arcane', 'orc-thrall':'juvenile-phoenix',
};

export const allies: Record<AllyKind,{name:string; weapon:TowerAttack; style:HumanTowerId; acquire:number; speed:number; ownerKind:OrcTowerId}> = {
  ward:{name:'Serpent Ward',weapon:attack('piercing',500,600,1,.3,{projectileSpeed:900,splash:[{radius:50,factor:1},{radius:75,factor:.4},{radius:150,factor:.2}]}),style:'corruption',acquire:600,speed:0,ownerKind:'orc-rokhan'},
  misha:{name:'Misha',weapon:attack('siege',1500,128,.8,.63,{air:false,splash:[{radius:150,factor:.5}]}),style:'knight',acquire:500,speed:400,ownerKind:'orc-rexxar'},
  huffer:{name:'Huffer',weapon:attack('piercing',750,600,.5,.1,{projectileSpeed:1500}),style:'arrow',acquire:600,speed:400,ownerKind:'orc-rexxar'},
  hawk:{name:'Spirit Hawk',weapon:attack('magic',500,400,.6,.5,{ground:false,projectileSpeed:1500,splash:splash(100,150,200)}),style:'lightning',acquire:1000,speed:400,ownerKind:'orc-rexxar'},
};
export const companionKeys: Record<Companion,string> = {misha:'Z',huffer:'X',hawk:'C'};
