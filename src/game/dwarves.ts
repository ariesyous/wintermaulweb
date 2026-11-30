import { attack, tower } from './tower-data';
import type { HumanTowerId, TowerDefinition } from './towers';

/** The Miner's command card (e00H) and n05J's upgrade in Beta14.1. */
export const DWARF_CARD = ['dwarf-undead','dwarf-mortar','dwarf-hunter','dwarf-mountain',
  'dwarf-blacksmith','dwarf-warrior','dwarf-flying','dwarf-golem','dwarf-king'] as const;
export type DwarfTowerId = typeof DWARF_CARD[number] | 'dwarf-golden-hunter';

export const forge = {range:200, bonus:.25}; // A08B
export const superiority = {range:400, armor:5}; // A08C
export const dazzle = {radius:200, damage:100, cooldown:5, stun:1, heroStun:.5, speed:2000, castPoint:.5};
// DwarfKing.AttackAction returns on a roll >= 3. A0AT inherits its initial radius from ACsh.
export const kingsWrath = {chance:2, damage:1000, length:500, startRadius:150, endRadius:200, speed:800};

export const DWARF_TOWERS: Record<DwarfTowerId,TowerDefinition> = {
  'dwarf-undead':tower('dwarf-undead','Undead Dwarf','n05H',5,'Q',
    attack('normal',21,128,.2,.3,{sides:2}),
    'An inexpensive melee fighter. Line a bend with Undead Dwarves to give each one a swing.'),
  'dwarf-mortar':tower('dwarf-mortar','Mortar Dwarves','n05I',30,'W',
    attack('normal',50,500,2,1,{air:false,projectileSpeed:1500,splash:[{radius:90,factor:1}]}),
    'Fires snowballs into groups on the ground. Enemies caught in the 90-range blast move 25% slower.'),
  'dwarf-hunter':tower('dwarf-hunter','Dwarven Hunter','n05J',50,'E',
    attack('piercing',40,800,.65,.17,{projectileSpeed:3000,bounce:{targets:3,range:300}}),
    'Rifle shots ricochet through up to three enemies. Each jump can reach another target within 300 range.', ['dwarf-golden-hunter']),
  'dwarf-golden-hunter':tower('dwarf-golden-hunter','Golden Hunter','n05P',800,'V',
    attack('piercing',1600,800,.5,.17,{projectileSpeed:3000,bounce:{targets:5,range:300}}),
    'Each shot deals 1,600 piercing damage and can reach five different enemies. A Blacksmith strengthens every ricochet.'),
  'dwarf-mountain':tower('dwarf-mountain','Mountain Dwarf','n05K',90,'R',
    attack('siege',290,300,2,.5,{projectileSpeed:900,splash:[{radius:200,factor:1}]}),
    'Hurls a rock at short range. Its impact deals 290 siege damage to a group of ground or flying enemies.'),
  'dwarf-blacksmith':{...tower('dwarf-blacksmith','Blacksmith','n05L',150,'A',null,
    'Forge grants nearby towers 25% more weapon damage. Place the forge within 200 range of the weapons it supports.'), supportRange:forge.range},
  'dwarf-warrior':{
    // Attack one inherits nntg's single-target missile and 0.6 damage point. Only attack two uses msplash.
    ...tower('dwarf-warrior','Dwarven Warrior','n05M',225,'S',
      attack('chaos',225,128,.05,.6,{air:false,projectileSpeed:1200}),
      'Reduces enemy armor by 5 within 400 range. Its chaos weapon strikes nearby ground enemies, while magic hammers splash fliers.'),
    secondaryAttack:attack('magic',240,400,.05,.1,{ground:false,projectileSpeed:1600,splash:[{radius:100,factor:1}]}),
  },
  'dwarf-flying':tower('dwarf-flying','Flying Dwarf','n05N',400,'D',
    attack('hero',400,750,.1,.1,{projectileSpeed:0}),
    'Fires a rapid hero weapon. Every five seconds Dazzle bombards the target area with stunning rockets.'),
  'dwarf-golem':tower('dwarf-golem','Battle Golem','n05O',650,'F',
    attack('siege',650,500,2,1,{projectileSpeed:900,splash:[{radius:350,factor:1}]}),
    'A heavy bombardment deals 650 siege damage throughout a 350-range blast. Place it where two lines of creeps pass close together.'),
  'dwarf-king':tower('dwarf-king','Dwarf King (Statue)','n05Q',1000,'Z',
    attack('chaos',2500,128,.01,.02),
    'Strikes a nearby enemy for 2,500 chaos damage. Hits can send a 1,000-damage Shockwave down the lane.'),
};
export const dwarfWeaponStyles: Record<DwarfTowerId,HumanTowerId> = {
  'dwarf-undead':'knight','dwarf-mortar':'frost','dwarf-hunter':'arrow','dwarf-golden-hunter':'arrow',
  'dwarf-mountain':'boulder','dwarf-blacksmith':'base','dwarf-warrior':'earth-fury','dwarf-flying':'siege-engine',
  'dwarf-golem':'cannon','dwarf-king':'earth-fury',
};
