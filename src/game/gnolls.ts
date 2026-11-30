import { attack, tower } from './tower-data';
import type { HumanTowerId, TowerDefinition } from './towers';

/** n02A's seven direct builds, sorted by the unit skin's command-card positions. */
export const GNOLL_CARD = [
  'gnoll', 'gnoll-brute', 'gnoll-elite', 'gnoll-poacher', 'gnoll-assassin', 'gnoll-warden', 'gnoll-leader',
] as const;
export type GnollTowerId = typeof GNOLL_CARD[number];

export const GNOLL_TOWERS: Record<GnollTowerId, TowerDefinition> = {
  gnoll: tower('gnoll', 'Gnoll', 'n029', 5, 'Q', attack('normal', 7, 128, .05, 0),
    'A cheap melee fighter for the maze wall. Its rapid strikes reach ground and air enemies passing within 128 range.'),
  'gnoll-brute': tower('gnoll-brute', 'Gnoll Brute', 'n02B', 60, 'W',
    attack('siege', 79, 128, .05, .1, { projectileSpeed: 1200, splash: [{ radius: 75, factor: 1 }], splashTargets: 'air' }),
    'Hits a single ground enemy with a siege weapon. Against fliers the same blow splashes nearby enemies within 75 range.'),
  'gnoll-elite': tower('gnoll-elite', 'Gnoll Elite', 'n02C', 120, 'E', attack('piercing', 230, 128, .05, 0, { sides: 21 }),
    'Swings a morningstar for 230–250 piercing damage. Place it beside a checkpoint to intercept fliers.'),
  'gnoll-poacher': tower('gnoll-poacher', 'Gnoll Poacher', 'n02D', 300, 'R',
    attack('magic', 250, 400, .1, 0, { projectileSpeed: 1300, splash: [{ radius: 90, factor: 1 }] }),
    'Fires magic crossbow bolts ten times per second. Each bolt splashes enemies within 90 range.'),
  'gnoll-assassin': tower('gnoll-assassin', 'Gnoll Assassin', 'n02E', 500, 'A',
    attack('chaos', 2800, 400, .25, 0, { projectileSpeed: 1300 }),
    'Fires a 2,800-damage chaos bolt at one target every quarter second. Well suited to champions and bosses.'),
  // Electric (A0CU, based on Barrage) specifies four targets and a 400-range area.
  'gnoll-warden': tower('gnoll-warden', 'Gnoll Warden', 'n02F', 800, 'S',
    attack('chaos', 1400, 400, .25, 0, { projectileSpeed: 1500, maxTargets: 4 }),
    'Electric sends a chaos bolt at up to four different enemies in range with each attack.'),
  // n02G specifies 200/300/400 radii. The two outer damage factors inherit zero from nntg.
  'gnoll-leader': tower('gnoll-leader', 'Gnoll Leader', 'n02G', 1000, 'D',
    attack('chaos', 6666, 128, .9, .3, { projectileSpeed: 1200, splash: [
      { radius: 200, factor: 1 }, { radius: 300, factor: 0 }, { radius: 400, factor: 0 },
    ] }),
    'A short-range strike for 6,666 chaos damage. Enemies within 200 range of impact take the full hit.'),
};

export const gnollWeaponStyles: Record<GnollTowerId, HumanTowerId> = {
  gnoll: 'knight', 'gnoll-brute': 'boulder', 'gnoll-elite': 'knight', 'gnoll-poacher': 'arrow',
  'gnoll-assassin': 'venom', 'gnoll-warden': 'lightning', 'gnoll-leader': 'earth-fury',
};
