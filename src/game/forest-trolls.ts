import { attack, tower } from './tower-data';
import type { HumanTowerId, TowerDefinition } from './towers';

/** Forest Troll Slave (n046), in Beta14.1 command-card order. */
export const FOREST_CARD = ['forest-troll','forest-berserker','forest-trapper','forest-shadow-priest',
  'forest-warlord','forest-high-priest','forest-joker','forest-king','forest-emperor'] as const;
export type ForestTowerId = typeof FOREST_CARD[number];
export const bash = { chance:10, stun:.5, bossStun:.25 }; // A088
export const jokerRally = { range:500, haste:.20 }; // A03Q excludes the caster.
export const emperorRally = { range:300, damage:.20, spiritSwords:1 }; // A03Y / A03X
// The High Priest orders a separate dummy to channel A03P (ANmo) at the attacked unit's position.
export const monsoon = { radius:300, damage:300, interval:1.5, pulses:8, cooldown:10 };
const splash = (radius:number) => [{radius,factor:1}];

export const FOREST_TOWERS: Record<ForestTowerId,TowerDefinition> = {
  'forest-troll':tower('forest-troll','Forest Troll','n03D',8,'Q',
    attack('piercing',10,700,1,.3,{sides:2,splash:splash(120)}),
    'Throws axes over the maze. Each axe deals 10–11 piercing damage in a 120-range blast.'),
  'forest-berserker':tower('forest-berserker','Forest Troll Beserker','n03E',50,'W',
    attack('piercing',60,800,.95,.3,{sides:5,splash:splash(130)}),
    'Axes reach 800 range and deal 60–64 piercing damage to enemies clustered near the impact.'),
  'forest-trapper':tower('forest-trapper','Forest Troll Trapper','n03F',120,'E',
    attack('siege',116,900,.9,.3,{splash:splash(140)}),
    'Throws rocks that splash for 116 siege damage. Bash has a 10% chance to stun the main target.'),
  // n03H enables both weapon slots (uaen = 3). Slot 1 targets ground and slot 2 targets air.
  'forest-shadow-priest':{
    ...tower('forest-shadow-priest','Forest Troll Shadow Priest','n03H',160,'R',
      attack('magic',171,1000,.5,.3,{air:false,splash:splash(150)}),
      'Casts 171-damage bolts at ground targets. Against fliers a separate weapon fires faster and splashes for 246 magic damage.'),
    secondaryAttack:attack('magic',246,1000,.3,.1,{ground:false,splash:splash(150)}),
  },
  'forest-warlord':tower('forest-warlord','Forest Troll Warlord','n03G',200,'A',
    attack('piercing',192,1000,.75,.3,{damageBase:189,dice:3,sides:5,splash:splash(160)}),
    'Heavy axes deal 192–204 piercing damage to enemies within 160 range of impact.'),
  'forest-high-priest':tower('forest-high-priest','Forest Troll High Priest','n03I',320,'S',
    attack('magic',2,1000,.7,.3,{damageBase:0,dice:2,sides:52,splash:splash(170)}),
    'Calls a Monsoon at its target every ten seconds. The storm deals 300 spell damage every 1.5 seconds for twelve seconds while the priest keeps firing.'),
  'forest-joker':tower('forest-joker','Forest Troll Joker','n03J',400,'D',
    attack('piercing',225,1000,.5,.3,{splash:splash(180)}),
    'Joker’s Rally makes other towers within 500 range attack 20% faster. Its own shots splash for 225 piercing damage.'),
  'forest-king':tower('forest-king','Forest Troll King','n03L',800,'F',
    attack('siege',500,1000,.3,.3,{splash:splash(190)}),
    'Attacks every 0.30 seconds for 500 siege damage. Its 190-range blast reaches ground and air enemies.'),
  'forest-emperor':tower('forest-emperor','Forest Troll Emperor','n03K',1000,'Z',
    attack('piercing',800,1000,.25,.25,{sides:51,splash:splash(200)}),
    'Spirit Swords doubles its own weapon damage. Emperor’s Rally gives other ranged towers within 300 range 20% more damage.'),
};
export const forestWeaponStyles: Record<ForestTowerId,HumanTowerId> = {
  'forest-troll':'arrow','forest-berserker':'arrow','forest-trapper':'boulder','forest-shadow-priest':'fire',
  'forest-warlord':'arrow','forest-high-priest':'lightning','forest-joker':'fire','forest-king':'cannon','forest-emperor':'arrow',
};
