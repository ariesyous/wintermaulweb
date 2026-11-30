import { attack, tower } from './tower-data';
import type { HumanTowerId, TowerAttack, TowerDefinition } from './towers';

/** Animal Caller (n01V), war3map.w3u and war3mapSkin.w3u, Beta14.1. */
export const CRITTER_CARD = [
  'critter-maze', 'critter-stag', 'critter-frog', 'critter-penguin',
  'critter-pig', 'critter-lizard', 'critter-snow-owl', 'critter-black-sheep',
] as const;
export type CritterTowerId = typeof CRITTER_CARD[number];

function splashAttack(type: 'chaos' | 'magic', damage: number, range: number, radius: number, overrides: Partial<TowerAttack> = {}) {
  return attack(type, damage, range, .5, 0, { splash: [{ radius, factor: 1 }], ...overrides });
}

export const CRITTER_TOWERS: Record<CritterTowerId, TowerDefinition> = {
  'critter-maze': {
    ...tower('critter-maze', 'Mazing Tower', 'n01Y', 3, 'Q', null,
      'An unarmed wall for shaping the route. Selling it returns all 3 gold, even during a wave.'),
    fullRefund: true, // SellTower.FULL_REFUND_TOWERS in war3map.lua
  },
  'critter-stag': tower('critter-stag', 'Stag', 'n01T', 50, 'W', splashAttack('chaos', 25, 500, 250),
    'Deals 25 chaos damage to every enemy within 250 range of impact. Covers air and ground.'),
  'critter-frog': tower('critter-frog', 'Frog', 'n01U', 100, 'E', splashAttack('magic', 50, 550, 300),
    'Deals 50 magic damage in a 300-range splash. Strong against heavy armor.'),
  'critter-penguin': tower('critter-penguin', 'Penguin', 'n01W', 200, 'R', splashAttack('chaos', 100, 600, 350),
    'Deals 100 chaos damage in a 350-range splash. Hits flying and ground enemies.'),
  'critter-pig': tower('critter-pig', 'Pig', 'n01Z', 400, 'A', splashAttack('magic', 200, 650, 400),
    'Deals 200 magic damage in a 400-range splash. A bend keeps more enemies inside the blast.'),
  'critter-lizard': tower('critter-lizard', 'Lizard', 'n01X', 600, 'S', splashAttack('chaos', 400, 700, 450),
    'Deals 400 chaos damage in a 450-range splash. Keeps its damage against fortified armor.'),
  'critter-snow-owl': {
    ...tower('critter-snow-owl', 'Snow Owl', 'n020', 800, 'D',
      splashAttack('magic', 800, 750, 500, { air: false, projectileSpeed: 1600 }),
      'Deals 800 magic damage in a 500-range ground splash. Its air attack fires twice as often for 500 damage in a 600-range splash.'),
    secondaryAttack: splashAttack('magic', 500, 700, 600, { ground: false, cooldown: .25, projectileSpeed: 0 }),
  },
  'critter-black-sheep': tower('critter-black-sheep', 'Black Sheep', 'n021', 1000, 'F', splashAttack('chaos', 1600, 800, 600),
    'Deals 1,600 chaos damage every half second to enemies within 600 range of impact.'),
};

export const critterWeaponStyles: Record<CritterTowerId, HumanTowerId> = {
  'critter-maze': 'base', 'critter-stag': 'lightning', 'critter-frog': 'arcane', 'critter-penguin': 'frost',
  'critter-pig': 'arcane', 'critter-lizard': 'fire', 'critter-snow-owl': 'cold', 'critter-black-sheep': 'corruption',
};
