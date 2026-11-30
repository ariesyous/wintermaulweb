import { attack, splashRings, tower } from './tower-data';
import type { HumanTowerId, TowerDefinition } from './towers';

/** Chaos Peon (u001) and Nether Drake upgrade (o011), Beta14.1. */
export const OUTLAND_CARD = [
  'outland-grunt', 'outland-hatchling', 'outland-warlock', 'outland-raider',
  'outland-champion', 'outland-warmachine', 'outland-rend', 'outland-magtheridon',
] as const;
export type OutlandTowerId = typeof OUTLAND_CARD[number] | 'outland-nether-drake';

// A004 overrides Bloodlust's duration and range. A0DT inherits its radius, wave
// delay and shard count from Rain of Fire (ACrg). Magtheridon rolls per damage event.
export const bloodlust = { range:900, haste:.4, size:1.25, duration:15, cooldown:1 };
export const rainOfFire = { chance:15, radius:300, delay:1, shards:9, damage:2500, burn:50, duration:10 };

const criticalStrike = { chance: 50, multiplier: 2 }; // A000, based on ACct
export const OUTLAND_TOWERS: Record<OutlandTowerId, TowerDefinition> = {
  'outland-grunt': {
    ...tower('outland-grunt', 'Chaos Grunt', 'o003', 8, 'Q',
      attack('chaos', 45, 150, .8, .3, { sides: 6, projectileSpeed: 0 }),
      'Strikes for 45–50 chaos damage at close range. Critical Strike gives each swing a 50% chance to deal double damage.'),
    critical: criticalStrike,
  },
  'outland-hatchling': tower('outland-hatchling', 'Nether Drake Hatchling', 'o004', 50, 'W',
    attack('magic', 120, 600, .6, .51, { projectileSpeed: 1800, splash: [{ radius: 400, factor: 1 }], splashTargets: 'air' }),
    'Fires magic bolts at a single ground enemy or a whole group of fliers. Upgrade it to a Nether Drake for 325 gold.', ['outland-nether-drake']),
  'outland-nether-drake': tower('outland-nether-drake', 'Nether Drake', 'o011', 325, 'A',
    attack('magic', 450, 1000, .55, .3, { sides: 51, projectileSpeed: 1800, splash: [{ radius: 500, factor: 1 }], splashTargets: 'air' }),
    'Deals 450–500 magic damage at 1,000 range. Flying enemies within 500 range of impact take the full hit.'),
  'outland-warlock': tower('outland-warlock', 'Chaos Warlock', 'o005', 100, 'E',
    attack('magic', 100, 800, 1, .3, { sides: 21, projectileSpeed: 1800 }),
    'Autocasts Bloodlust on a fighting tower within 900 range. Each cast raises its attack speed by 40% for 15 seconds.'),
  'outland-raider': {
    ...tower('outland-raider', 'Chaos Raider', 'o00V', 120, 'R',
      attack('chaos', 200, 128, .7, 0, { projectileSpeed: 1200, splash: splashRings(64,128,192) }),
      'Strikes enemies passing within 128 range. Deals 200 chaos damage with melee splash and a 50% chance of a double strike.'),
    critical: criticalStrike,
  },
  'outland-champion': tower('outland-champion', 'Fel Champion', 'o007', 200, 'A',
    attack('chaos', 225, 900, .8, .3, { projectileSpeed: 1800, splash: splashRings(128,192,256) }),
    'Deals 225 chaos damage to enemies within 128 range of impact. Its long reach can cover several bends.'),
  'outland-warmachine': tower('outland-warmachine', 'Black Citadel Warmachine', 'o016', 500, 'S',
    attack('chaos', 2000, 1000, 2.5, .3, { projectileSpeed: 1800, splash: splashRings(200,225,250) }),
    'Bombards ground and flying enemies for 2,000 chaos damage in a 200-range blast. Bloodlust shortens its long reload.'),
  'outland-rend': tower('outland-rend', 'Rend Blackhand', 'o01B', 800, 'D',
    attack('chaos', 100, 1000, .75, .3, { damageBase: 0, dice: 100, sides: 100, projectileSpeed: 1800 }),
    'Each strike rolls one hundred 100-sided dice. Its long reach and single-target chaos damage suit boss waves.'),
  'outland-magtheridon': tower('outland-magtheridon', 'Magtheridon', 'u01C', 950, 'F',
    attack('chaos', 2000, 1000, 1.5, .3, { projectileSpeed: 1800, splash: splashRings(200,220,240) }),
    'Each enemy hit gives a 15% chance to call Rain of Fire at its position. The blast deals 2,500 spell damage and burns survivors for ten seconds.'),
};

export const outlandWeaponStyles: Record<OutlandTowerId, HumanTowerId> = {
  'outland-grunt':'knight', 'outland-hatchling':'corruption', 'outland-nether-drake':'corruption',
  'outland-warlock':'flame', 'outland-raider':'knight', 'outland-champion':'darkness',
  'outland-warmachine':'fire', 'outland-rend':'knight', 'outland-magtheridon':'death',
};
