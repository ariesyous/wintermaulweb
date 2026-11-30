import { attack, splashRings, tower } from './tower-data';
import type { HumanTowerId, TowerDefinition } from './towers';

/** Aerial Worker (eC10), Beta14.1 object data and AviariesTowers in war3map.lua. */
export const AVIARY_CARD = [
  'aviary-hippogryph', 'aviary-gargoyle', 'aviary-gyrocopter', 'aviary-gryphon-rider',
  'aviary-batrider', 'aviary-harpy', 'aviary-wyvern', 'aviary-chimera', 'aviary-phoenix',
] as const;
export type AviaryTowerId = typeof AVIARY_CARD[number];

// A026 inherits four total targets and a 500-range jump from Chain Lightning (ACcl).
export const gyroLightning = { damage:150, jumps:3, jumpRange:500, damageRetention:.85, cooldown:1 };

export const AVIARY_TOWERS: Record<AviaryTowerId, TowerDefinition> = {
  'aviary-hippogryph': tower('aviary-hippogryph', 'Hippogryph', 'hC11', 8, 'Q',
    attack('normal', 8, 600, .4, .3, { sides: 2, projectileSpeed: 10000 }),
    'Cheap ranged defense. A line of Hippogryphs can shape the ground route and reach passing fliers.'),
  'aviary-gargoyle': {
    ...tower('aviary-gargoyle', 'Gargoyle', 'oC18', 40, 'W',
      attack('normal', 30, 500, .4, .3, { air: false, projectileSpeed: 10000 }),
      'Strikes ground enemies for 30. Its longer-range air weapon deals 70–90 and splashes nearby fliers.'),
    secondaryAttack: attack('normal', 70, 700, 1, .3, { ground: false, sides: 21, projectileSpeed: 1800, splash: splashRings(40,80,120) }),
  },
  'aviary-gyrocopter': tower('aviary-gyrocopter', 'Gyrocopter', 'hC36', 100, 'E',
    attack('magic', 1, 400, .1, .3, { projectileSpeed: 0 }),
    'Attacking releases Chain Lightning once per second. The first target takes 150 spell damage. Each of three jumps deals 15% less.'),
  'aviary-gryphon-rider': tower('aviary-gryphon-rider', 'Gryphon Rider', 'h005', 175, 'R',
    attack('normal', 200, 700, .5, .3, { sides: 51, projectileSpeed: 2000, splash: splashRings(75,100,125) }),
    'Storm hammers deal 200–250 normal damage. Enemies within 75 range of impact take the full hit.'),
  'aviary-batrider': tower('aviary-batrider', 'Batrider', 'h00Q', 250, 'A',
    attack('siege', 400, 500, .5, .3, { damageBase: 396, dice: 4, sides: 51, projectileSpeed: 1800 }),
    'Hurls a single bomb for 400–600 siege damage. Strong against fortified armor.'),
  'aviary-harpy': tower('aviary-harpy', 'Harpy', 'h00M', 280, 'S',
    attack('normal', 170, 700, .05, 0, { projectileSpeed: 1800 }),
    'Throws barbs for 170 damage every 0.05 seconds. A bend gives it time to focus on a single target.'),
  // oC60 leaves its native weapon splash target mask empty. Wyvern.AttackGroup
  // applies Deadly Venom around the tower itself, including to nearby fliers.
  'aviary-wyvern': tower('aviary-wyvern', 'Wyvern', 'oC60', 350, 'D',
    attack('magic', 400, 128, 2.5, .3, { projectileSpeed: 10000 }),
    'Deadly Venom removes 15% of the current health of each enemy within 128 range of the Wyvern. Bosses are immune to the venom.'),
  'aviary-chimera': tower('aviary-chimera', 'Chimera', 'oC68', 450, 'F',
    attack('normal', 350, 700, 0, 0),
    'Both heads focus on one target for 350 normal damage per shot, with no weapon cooldown.'),
  'aviary-phoenix': tower('aviary-phoenix', 'Phoenix', 'o00U', 600, 'Z',
    attack('normal', 200, 700, 0, 0, { sides: 51, projectileSpeed: 1100, splash: splashRings(50,100,150) }),
    'Rapid firebolts deal 200–250 damage. Ground and flying enemies within 50 range of impact share the blast.'),
};

export const aviaryWeaponStyles: Record<AviaryTowerId, HumanTowerId> = {
  'aviary-hippogryph':'lightning', 'aviary-gargoyle':'darkness', 'aviary-gyrocopter':'knight',
  'aviary-gryphon-rider':'lightning', 'aviary-batrider':'fire', 'aviary-harpy':'arrow',
  'aviary-wyvern':'venom', 'aviary-chimera':'arcane', 'aviary-phoenix':'juvenile-phoenix',
};
