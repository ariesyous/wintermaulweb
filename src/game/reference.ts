/**
 * Combat reference for the browser's Classic Normal campaign, waves 1–35.
 * Coordinates, radii and movement/projectile speeds use native Warcraft units.
 * Durations use game seconds. Rectangles use the Warcraft x/y plane.
 *
 * The data comes from war3map.lua, war3map.w3u, war3mapSkin.w3u, war3map.wts
 * and war3map.wpm in the archive below. The authors' source commit is also
 * recorded below. The release identifies itself as a build with local changes.
 */
export const CAMPAIGN_REFERENCE = {
  title: 'Warcraft Maul: Reimagined v5.0.0',
  authors: 'runi95 & Promises',
  archive: 'WarcraftMaulReimagined-Beta14.1-5.0.0.w3x',
  sha256: '8c408dbcfb1970424dcd31f0a0674abe460cd23f1bd6a39778f3ce2842985d3e',
  embeddedVersion: '5.0.0+b53c7fd+',
  source: 'https://github.com/Promises/Warcraft-Maul-Reimagined/tree/b53c7fd104d239def33d7e89e35a58fd5c57b718',
} as const;

import { buildArea, canBuildOnTerrain, worldPoint, type LaneId } from './map';

/** Native-coordinate entry point used by the recorded Gray campaign. */
export function isGrayBuildCenter(x: number, y: number): boolean {
  const p = worldPoint(x,y);
  return buildArea(p)?.id === 'gray' && canBuildOnTerrain(p);
}

export const CLASSIC = {
  startingLives: 100,
  firstBuildSeconds: 90,
  betweenWaveSeconds: 20,
  spawnInterval: 0.5,
  antiJuggleRadius: 128,
  antiJuggleInterval: 1,
} as const;

export const HUMAN_BUILDER = {
  rawcode: 'hC07',
  name: 'J.I. Steinsland',
  speed: 400,
  flying: true,
} as const;

export { HUMAN_TOWERS } from './towers';
export type { TowerAttack, TowerDefinition, TowerId, AttackType } from './towers';
export { WAVES } from './waves';
export type { WaveDefinition, ArmorType, WaveId } from './waves';
import type { AttackType } from './towers';
import type { ArmorType } from './waves';

/** Frozen Throne attack vs. armor modifiers, before numeric armor reduction. */
export const DAMAGE_MULTIPLIERS: Readonly<Record<AttackType, Readonly<Record<ArmorType, number>>>> = {
  normal:   { unarmored: 1,   light: 1,    medium: 1.5,  heavy: 1, fortified: 0.70, hero: 1 },
  piercing: { unarmored: 1.5, light: 2,    medium: 0.75, heavy: 1, fortified: 0.35, hero: 0.5 },
  siege:    { unarmored: 1.5, light: 1,    medium: 0.5,  heavy: 1, fortified: 1.50, hero: 0.5 },
  magic:    { unarmored: 1,   light: 1.25, medium: 0.75, heavy: 2, fortified: 0.35, hero: 0.5 },
  chaos:    { unarmored: 1,   light: 1,    medium: 1,    heavy: 1, fortified: 1,    hero: 1 },
  hero:     { unarmored: 1,   light: 1,    medium: 1,    heavy: 1, fortified: 0.5,  hero: 1 },
};

/** Numeric Warcraft armor is applied after the attack/armor-type matchup. */
export function armorDamageFactor(armor: number): number {
  return armor >= 0 ? 1 / (1 + 0.06 * armor) : 2 - 0.94 ** -armor;
}

/** Gray doubles the Classic round award. Completed waves 1–5 pay 34, 38, 42, 46, 50. */
export function classicWaveReward(completedWave: number, position: LaneId = 'gray'): number {
  return (position === 'gray' ? 2 : 1) * (15 + 2 * completedWave);
}

/** Boarding charges a fraction of five lives, or ten for a champion. */
export function leakLives(currentHp: number, maxHp: number, champion = false): number {
  if (currentHp <= 0 || maxHp <= 0) return 0;
  return Math.ceil(Math.min(1, currentHp / maxHp) * (champion ? 10 : 5));
}

/**
 * Tower.GetSellRefund returns current build-phase spending in full.
 * Older spending and active-wave spending receive 75%, rounded once at the end.
 * A wave sale leaves a temporary occupier. On each one-second check it can
 * clear if opening it changes no living creep's distance to its current
 * checkpoint. All such footprints clear at round end.
 */
export function sellRefund(totalPaid: number, paidThisBuildPhase: number): number {
  return Math.round(paidThisBuildPhase + (totalPaid - paidThisBuildPhase) * 0.75);
}
