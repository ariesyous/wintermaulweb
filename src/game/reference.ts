/**
 * Single-player Gray lane, Humans, Classic Maul on Normal, waves 1–35.
 * Coordinates, radii and movement/projectile speeds use native Warcraft units.
 * Durations use game seconds. Rectangles use the Warcraft x/y plane.
 *
 * The data comes from war3map.lua, war3map.w3u, war3mapSkin.w3u, war3map.wts
 * and war3map.wpm in the archive below. The authors' source commit is also
 * recorded below. The release identifies itself as a build with local changes.
 */
export const MAP_REFERENCE = {
  title: 'Warcraft Maul: Reimagined v5.0.0',
  authors: 'runi95 & Promises',
  archive: 'WarcraftMaulReimagined-Beta14.1-5.0.0.w3x',
  sha256: '8c408dbcfb1970424dcd31f0a0674abe460cd23f1bd6a39778f3ce2842985d3e',
  embeddedVersion: '5.0.0+b53c7fd+',
  source: 'https://github.com/Promises/Warcraft-Maul-Reimagined/tree/b53c7fd104d239def33d7e89e35a58fd5c57b718',
} as const;

export interface MapRect {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

/** WarcraftMaulSettings.setupCheckpoint, WorldMap.setupWorldCreatures and Ship. */
export const GRAY_LANE = {
  cellSize: 64,
  bounds: { minX: -768, minY: -4864, maxX: 768, maxY: -2432 },
  spawn: { minX: -160, minY: -2464, maxX: 160, maxY: -2144 },
  checkpoints: [
    { minX: -32, minY: -3104, maxX: 32, maxY: -3040 },
    { minX: -32, minY: -4256, maxX: 32, maxY: -4192 },
  ],
  boarding: { minX: -768, minY: -4992, maxX: 768, maxY: -4800 },
  ship: { x: 63, y: -5343.5 },
} as const;

/**
 * Static pathing from the 384×384 little-endian WPM, origin (-6144,-6144).
 * Each 64-unit maze cell covers four 32-unit WPM pixels which agree throughout
 * the Gray build area. All 24×38 cells are walkable (no 0x02 flag). These four
 * half-open rectangles are the 20 cells with the additional 0x08 no-build flag.
 * Their footprints protect the two waypoints and the lane's entry/exit.
 */
const noBuildZones: readonly MapRect[] = [
  { minX: -64, minY: -4864, maxX: 64, maxY: -4800 },
  { minX: -64, minY: -4288, maxX: 64, maxY: -4160 },
  { minX: -64, minY: -3136, maxX: 64, maxY: -3008 },
  { minX: -320, minY: -2496, maxX: 320, maxY: -2432 },
];

/** Static walkability in the playable lane and its connected spawn and ship approaches. */
export function isGrayWalkCell(x: number, y: number): boolean {
  const bounds = GRAY_LANE.bounds;
  if (y >= bounds.minY && y < bounds.maxY) {
    return x >= bounds.minX && x < bounds.maxX;
  }
  if (y >= bounds.maxY && y < GRAY_LANE.spawn.maxY) {
    return x >= -384 && x < 384;
  }
  return y >= GRAY_LANE.boarding.minY && y < bounds.minY && x >= -128 && x < 128;
}

/**
 * Legal on the empty terrain for a native Human tower. The center snaps to 64
 * units and its 128×128 footprint must fit. Occupancy, route connectivity
 * and active-wave anti-juggle checks belong to the simulation.
 */
export function isGrayBuildCenter(x: number, y: number): boolean {
  const { bounds, cellSize } = GRAY_LANE;
  if (x % cellSize !== 0 || y % cellSize !== 0) return false;
  const left = x - cellSize;
  const right = x + cellSize;
  const bottom = y - cellSize;
  const top = y + cellSize;
  if (left < bounds.minX || right > bounds.maxX || bottom < bounds.minY || top > bounds.maxY) {
    return false;
  }
  return !noBuildZones.some(zone =>
    left < zone.maxX && right > zone.minX && bottom < zone.maxY && top > zone.minY,
  );
}

/**
 * Gray has one entrance. Choosing a race opens this player's spawn. Closed
 * lanes contribute no units. Normal scales both unit HP and armor by 100%
 * with round-to-nearest and assigns no random creep abilities.
 */
export const CLASSIC = {
  startingGold: 150,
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
  start: { x: 0, y: -3648 },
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
export function classicWaveReward(completedWave: number): number {
  return 2 * (15 + 2 * completedWave);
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
