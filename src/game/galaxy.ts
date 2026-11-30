import { attack, tower } from './tower-data';
import type { HumanTowerId, TowerDefinition } from './towers';

/** Nebula (e00G) and the Druid's two alternate forms in Beta14.1. */
export const GALAXY_CARD = ['galaxy-shooter','galaxy-dancer','galaxy-druid','galaxy-night-star','galaxy-chaser',
  'galaxy-runner','galaxy-mist','galaxy-moonlight','galaxy-creator'] as const;
export type GalaxyTowerId = typeof GALAXY_CARD[number] | 'galaxy-bear' | 'galaxy-crow';
export const starWave = { hits:5, radius:200, damage:100, interval:1, pulses:1 }; // MoonDancer / A022
export const starburn = { radius:300, damage:160 }; // A02O
export const starfall = { radius:1000, interval:1, pulses:10, cooldown:20 }; // A025 / A03L
export const moonstorm = { radius:1000, chance:10, damage:800 }; // B01E, applied before armor.

export const GALAXY_TOWERS: Record<GalaxyTowerId,TowerDefinition> = {
  'galaxy-shooter':tower('galaxy-shooter','Star Shooter','e00J',10,'Q',
    attack('chaos',20,1000,1,0,{projectileSpeed:1800,maxTargets:3,extraTargetFactor:.5}),
    'Starshot hits the main target for 20 chaos damage and up to two other enemies in range for 10 each.'),
  'galaxy-dancer':tower('galaxy-dancer','Moon Dancer','e00K',30,'W',
    attack('chaos',20,500,.5,0,{projectileSpeed:1000}),
    'Every fifth hit calls a 100-damage Star Wave at the enemy’s position. Build near a bend to catch the enemies following it.'),
  'galaxy-druid':tower('galaxy-druid','Druid','e00L',100,'E',null,
    'Choose a permanent Wild Shape after construction. Z gives the Druid a Bear’s melee strike. X gives it a Crow’s ranged magic attack.',
    ['galaxy-bear','galaxy-crow']),
  'galaxy-bear':tower('galaxy-bear','Bear','e00N',0,'Z',
    attack('siege',3200,128,.9,.5),
    'A Druid in Bear form deals 3,200 siege damage to one ground or flying enemy within melee reach.'),
  'galaxy-crow':tower('galaxy-crow','Crow','e00M',0,'X',
    attack('magic',240,700,.6,.6,{projectileSpeed:900,splash:[{radius:600,factor:1}],splashTargets:'air'}),
    'A Druid in Crow form fires 240-damage magic bolts. Hits against fliers splash across 600 range.'),
  'galaxy-night-star':{
    ...tower('galaxy-night-star','Night Star','e00O',200,'R',null,
      'Starburn deals 160 spell damage every second to all enemies within 300 range, including fliers.'),supportRange:starburn.radius,
  },
  'galaxy-chaser':tower('galaxy-chaser','Star Chaser','e00P',350,'A',
    attack('magic',283,1000,.8,.3,{projectileSpeed:1000}),
    'Frost shots slow enemies by 25%. On engaging, Starfall channels ten waves of 100 damage within 1,000 range.'),
  'galaxy-runner':tower('galaxy-runner','Space Runner','e00Q',450,'S',
    attack('normal',333,1000,.11,.1,{projectileSpeed:2000}),
    'Fires 333-damage bolts every 0.11 seconds. Moonlight can add Moonstorm damage to each of these hits.'),
  'galaxy-mist':tower('galaxy-mist','Celestial Mist','e00R',600,'D',
    attack('normal',1500,1000,.5,.3,{projectileSpeed:1600}),
    'Channels Starfall for 300 damage each second to enemies within 1,000 range. Between channels it fires 1,500-damage bolts.'),
  'galaxy-moonlight':tower('galaxy-moonlight','Moonlight','e00S',850,'F',
    attack('chaos',400,1000,.35,.3,{projectileSpeed:1600}),
    'Moonstorm gives each damage event against an enemy within 1,000 range a 10% chance to deal 800 extra damage before armor.'),
  'galaxy-creator':tower('galaxy-creator','The Creator','e00T',1000,'Z',
    attack('hero',1050,1000,.35,.3,{projectileSpeed:1600,splash:[{radius:240,factor:1}]}),
    'Its bolts deal 1,050 hero damage in a 240-range blast. Place it where several lines of creeps pass together.'),
};
export const galaxyWeaponStyles: Record<GalaxyTowerId,HumanTowerId> = {
  'galaxy-shooter':'arrow','galaxy-dancer':'arcane','galaxy-druid':'base','galaxy-bear':'knight','galaxy-crow':'lightning',
  'galaxy-night-star':'phoenix-egg','galaxy-chaser':'frost','galaxy-runner':'arrow','galaxy-mist':'arcane',
  'galaxy-moonlight':'arcane','galaxy-creator':'earth-fury',
};
