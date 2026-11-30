import { ORC_CARD, ORC_TOWERS, orcWeaponStyles, type OrcTowerId } from './orcs';
import { CRITTER_CARD, CRITTER_TOWERS, critterWeaponStyles, type CritterTowerId } from './critters';
import { GNOLL_CARD, GNOLL_TOWERS, gnollWeaponStyles, type GnollTowerId } from './gnolls';
import { AVIARY_CARD, AVIARY_TOWERS, aviaryWeaponStyles, type AviaryTowerId } from './aviaries';
import { OUTLAND_CARD, OUTLAND_TOWERS, outlandWeaponStyles, type OutlandTowerId } from './outland';
import { DWARF_CARD, DWARF_TOWERS, dwarfWeaponStyles, type DwarfTowerId } from './dwarves';
import { GOBLIN_CARD, GOBLIN_TOWERS, goblinWeaponStyles, type GoblinTowerId } from './goblins';
import { FOREST_CARD, FOREST_TOWERS, forestWeaponStyles, type ForestTowerId } from './forest-trolls';
import { GALAXY_CARD, GALAXY_TOWERS, galaxyWeaponStyles, type GalaxyTowerId } from './galaxy';

/** Builder command cards and reachable upgrades in Beta14.1. Distances are Warcraft units. */
export type HumanTowerId = 'base' | 'arrow' | 'cannon' | 'arcane' | 'venom' | 'lightning' | 'fire' | 'frost' | 'darkness' | 'corruption' | 'knight' | 'siege-engine' | 'phoenix-egg' | 'juvenile-phoenix' | 'cold' | 'death' | 'boulder' | 'flame' | 'dalaran-guard' | 'earth-fury';
export type TowerId = HumanTowerId | OrcTowerId | CritterTowerId | GnollTowerId | AviaryTowerId | OutlandTowerId | DwarfTowerId | GoblinTowerId | ForestTowerId | GalaxyTowerId;
export type RaceId = 'human' | 'orc' | 'critters' | 'gnoll' | 'aviaries' | 'outland' | 'dwarves' | 'goblins' | 'forest-trolls' | 'galaxy';
export type BuilderPortrait = 'builder' | 'orc-peon' | 'animal-caller' | 'gnoll-builder' | 'aerial-worker' | 'chaos-peon' | 'dwarf-miner' | 'goblin-airship' | 'forest-troll-builder' | 'galaxy-nebula';
export type AttackType = 'normal' | 'piercing' | 'siege' | 'magic' | 'chaos' | 'hero';
export interface TowerAttack {
  type: AttackType;
  range: number;
  cooldown: number;
  damageBase: number;
  dice: number;
  sides: number;
  damagePoint: number;
  projectileSpeed: number;
  ground: boolean;
  air: boolean;
  splash: readonly { radius: number; factor: number }[];
  splashTargets?: 'ground' | 'air';
  maxTargets?: number;
  extraTargetFactor?: number;
  bounce?: { targets: number; range: number };
}
export interface TowerDefinition {
  id: TowerId;
  name: string;
  rawcode: string;
  cost: number;
  buildTime: number;
  hotkey: string;
  upgrades: readonly TowerId[];
  description: string;
  attack: TowerAttack | null;
  supportRange?: number;
  secondaryAttack?: TowerAttack;
  critical?: { chance: number; multiplier: number };
  fullRefund?: boolean;
}

export const HUMAN_TOWERS: Readonly<Record<HumanTowerId, TowerDefinition>> = {
  'base': {
    id: 'base', name: 'Base Tower', rawcode: 'hC66', cost: 5, buildTime: 1, hotkey: 'Q',
    upgrades: ['arrow', 'cannon', 'arcane'], description: 'Shapes the maze. Upgrade it to arm this position.',
    attack: null,
  },
  'arrow': {
    id: 'arrow', name: 'Arrow Tower', rawcode: 'h042', cost: 5, buildTime: 1, hotkey: 'Z',
    upgrades: ['venom', 'lightning'], description: 'Piercing arrows strike ground and air targets. Strong against light armor.',
    attack: {
      type: 'piercing', range: 900, cooldown: 1,
      damageBase: 19, dice: 1, sides: 2, damagePoint: 0.3, projectileSpeed: 1800,
      ground: true, air: true, splash: [],
    },
  },
  'cannon': {
    id: 'cannon', name: 'Cannon Tower', rawcode: 'h043', cost: 5, buildTime: 1, hotkey: 'X',
    upgrades: ['fire', 'frost'], description: 'Explosive shells hit groups of ground enemies.',
    attack: {
      type: 'siege', range: 700, cooldown: 1,
      damageBase: 21, dice: 1, sides: 2, damagePoint: 0.3, projectileSpeed: 900,
      ground: true, air: false, splash: [{ radius: 50, factor: 1 }],
    },
  },
  'arcane': {
    id: 'arcane', name: 'Arcane Tower', rawcode: 'h044', cost: 5, buildTime: 1, hotkey: 'C',
    upgrades: ['darkness', 'corruption'], description: 'Magic bolts splash nearby enemies. Strong against heavy armor.',
    attack: {
      type: 'magic', range: 900, cooldown: 1,
      damageBase: 14, dice: 1, sides: 2, damagePoint: 0.3, projectileSpeed: 1800,
      ground: true, air: true, splash: [{ radius: 50, factor: 1 }],
    },
  },
  'venom': {
    id: 'venom', name: 'Venom Tower', rawcode: 'h045', cost: 10, buildTime: 1, hotkey: 'Z',
    upgrades: [], description: 'Switches targets to spread poison. Each dose deals 25 damage per second for three seconds and slows movement by 30%.',
    attack: {
      type: 'piercing', range: 900, cooldown: 0.25,
      damageBase: 0, dice: 1, sides: 1, damagePoint: 0.3, projectileSpeed: 1800,
      ground: true, air: true, splash: [],
    },
  },
  'lightning': {
    id: 'lightning', name: 'Lightning Tower', rawcode: 'h046', cost: 10, buildTime: 1, hotkey: 'X',
    upgrades: [], description: 'Lightning ricochets between up to three different enemies.',
    attack: {
      type: 'piercing', range: 900, cooldown: 0.5,
      damageBase: 8, dice: 1, sides: 3, damagePoint: 0.3, projectileSpeed: 1800,
      ground: true, air: true, splash: [],
    },
  },
  'fire': {
    id: 'fire', name: 'Fire Tower', rawcode: 'h047', cost: 10, buildTime: 1, hotkey: 'Z',
    upgrades: [], description: 'Chaos shells deal full damage against every armor class and splash nearby ground targets.',
    attack: {
      type: 'chaos', range: 700, cooldown: 0.9,
      damageBase: 29, dice: 1, sides: 1, damagePoint: 0.3, projectileSpeed: 900,
      ground: true, air: false, splash: [{ radius: 120, factor: 1 }],
    },
  },
  'frost': {
    id: 'frost', name: 'Frost Tower', rawcode: 'h048', cost: 10, buildTime: 1, hotkey: 'X',
    upgrades: [], description: 'Frost shells slow ground enemies in the blast by 25% for ten seconds.',
    attack: {
      type: 'magic', range: 700, cooldown: 1,
      damageBase: 15, dice: 1, sides: 2, damagePoint: 0.3, projectileSpeed: 900,
      ground: true, air: false, splash: [{ radius: 120, factor: 1 }],
    },
  },
  'darkness': {
    id: 'darkness', name: 'Darkness Tower', rawcode: 'h049', cost: 10, buildTime: 1, hotkey: 'Z',
    upgrades: [], description: 'Fires at up to five targets in range with each volley.',
    attack: {
      type: 'magic', range: 900, cooldown: 1,
      damageBase: 9, dice: 1, sides: 1, damagePoint: 0.3, projectileSpeed: 1800,
      ground: true, air: true, splash: [], maxTargets: 5,
    },
  },
  'corruption': {
    id: 'corruption', name: 'Corruption Tower', rawcode: 'h04A', cost: 15, buildTime: 1, hotkey: 'X',
    upgrades: [], description: 'Rapid magic bolts splash ground and air enemies within 150 range of impact.',
    attack: {
      type: 'magic', range: 900, cooldown: 0.4,
      damageBase: 11, dice: 1, sides: 1, damagePoint: 0.3, projectileSpeed: 1800,
      ground: true, air: true, splash: [{ radius: 150, factor: 1 }],
    },
  },
  'knight': {
    id: 'knight', name: 'Knight', rawcode: 'hC08', cost: 120, buildTime: 1, hotkey: 'W',
    upgrades: [], description: 'A mounted defender with a fast, short-range attack. Place beside a bend in the maze.',
    attack: {
      type: 'normal', range: 128, cooldown: 0.16,
      damageBase: 199, dice: 1, sides: 41, damagePoint: 0.1, projectileSpeed: 0,
      ground: true, air: true, splash: [],
    },
  },
  'siege-engine': {
    id: 'siege-engine', name: 'Siege Engine', rawcode: 'hC54', cost: 160, buildTime: 1, hotkey: 'E',
    upgrades: [], description: 'Fires rapid explosive rockets at groups of air or ground enemies.',
    attack: {
      type: 'siege', range: 850, cooldown: 0.2,
      damageBase: 24, dice: 1, sides: 3, damagePoint: 0.5, projectileSpeed: 1000,
      ground: true, air: true, splash: [{ radius: 180, factor: 1 }],
    },
  },
  'phoenix-egg': {
    id: 'phoenix-egg', name: 'Phoenix Egg', rawcode: 'h006', cost: 250, buildTime: 1, hotkey: 'R',
    upgrades: ['juvenile-phoenix'], description: 'Burns nearby ground enemies for 200 damage each second. Can hatch into a Juvenile Phoenix.',
    attack: null, supportRange: 300,
  },
  'juvenile-phoenix': {
    id: 'juvenile-phoenix', name: 'Juvenile Phoenix', rawcode: 'o000', cost: 350, buildTime: 15, hotkey: 'Z',
    upgrades: [], description: 'Hatches in 15 seconds. Fires rapid volleys at air and ground targets with ground splash.',
    attack: {
      type: 'normal', range: 600, cooldown: 0,
      damageBase: 199, dice: 1, sides: 1, damagePoint: 0, projectileSpeed: 1100,
      ground: true, air: true, splash: [{ radius: 50, factor: 1 }, { radius: 100, factor: 0 }, { radius: 150, factor: 0 }], splashTargets: 'ground',
    },
  },
  'cold': {
    id: 'cold', name: 'Cold Tower', rawcode: 'h04B', cost: 300, buildTime: 1, hotkey: 'A',
    upgrades: [], description: 'Shoots the enemy closest to the ship along its route. Its frost attack slows the target by 25% for five seconds.',
    attack: {
      type: 'magic', range: 675, cooldown: 0.75,
      damageBase: 439, dice: 1, sides: 1, damagePoint: 0.3, projectileSpeed: 1300,
      ground: true, air: true, splash: [{ radius: 100, factor: 1 }, { radius: 150, factor: 0 }, { radius: 200, factor: 0 }],
    },
  },
  'death': {
    id: 'death', name: 'Death Tower', rawcode: 'h00K', cost: 400, buildTime: 1, hotkey: 'S',
    critical: { chance: 20, multiplier: 5 },
    upgrades: [], description: 'Separate chaos weapons cover ground and air. Death Strike has a 20% chance to deal five times normal damage.',
    attack: {
      type: 'chaos', range: 650, cooldown: 0.5,
      damageBase: 199, dice: 1, sides: 1, damagePoint: 0.3, projectileSpeed: 1300,
      ground: true, air: false, splash: [{ radius: 140, factor: 1 }],
    },
    secondaryAttack: {
      type: 'chaos', range: 750, cooldown: 0.1,
      damageBase: 399, dice: 1, sides: 1, damagePoint: 0.1, projectileSpeed: 1300,
      ground: false, air: true, splash: [{ radius: 200, factor: 1 }, { radius: 400, factor: 0 }, { radius: 600, factor: 0 }],
    },
  },
  'boulder': {
    id: 'boulder', name: 'Boulder Tower', rawcode: 'h04C', cost: 600, buildTime: 1, hotkey: 'D',
    upgrades: [], description: 'Hurls heavy siege boulders into groups of enemies. Strong against fortified armor.',
    attack: {
      type: 'siege', range: 800, cooldown: 1.5,
      damageBase: 899, dice: 1, sides: 1, damagePoint: 0.3, projectileSpeed: 1300,
      ground: true, air: true, splash: [{ radius: 140, factor: 1 }],
    },
  },
  'flame': {
    id: 'flame', name: 'Flame Tower', rawcode: 'h04D', cost: 750, buildTime: 1, hotkey: 'F',
    upgrades: [], description: 'Sets the ground alight for two seconds. Enemies standing in the fire take 500 damage per second.',
    attack: {
      type: 'magic', range: 900, cooldown: 1.5,
      damageBase: 49, dice: 1, sides: 1, damagePoint: 0.3, projectileSpeed: 2000,
      ground: true, air: false, splash: [],
    },
  },
  'dalaran-guard': {
    id: 'dalaran-guard', name: 'Dalaran Guard Tower', rawcode: 'h00L', cost: 850, buildTime: 1, hotkey: 'Z',
    upgrades: [], description: 'A dedicated anti-air tower with rapid magic fire and a wide blast radius.',
    attack: {
      type: 'magic', range: 1000, cooldown: 0.01,
      damageBase: 2000, dice: 2, sides: 51, damagePoint: 0.15, projectileSpeed: 1200,
      ground: false, air: true, splash: [{ radius: 900, factor: 1 }],
    },
  },
  'earth-fury': {
    id: 'earth-fury', name: 'Earth-Fury', rawcode: 'h02V', cost: 1000, buildTime: 1, hotkey: 'X',
    upgrades: [], description: 'Heavy chaos strikes hit ground enemies in a 600-range blast.',
    attack: {
      type: 'chaos', range: 700, cooldown: 0.5,
      damageBase: 1999, dice: 1, sides: 1, damagePoint: 0, projectileSpeed: 1500,
      ground: true, air: false, splash: [{ radius: 600, factor: 1 }],
    },
  },
};

export const BUILDER_CARD: readonly TowerId[] = [
  'base', 'knight', 'siege-engine', 'phoenix-egg', 'cold', 'death', 'boulder', 'flame', 'dalaran-guard', 'earth-fury',
];

function traceBuildPath(kind: TowerId, parents: TowerId[]): [TowerId, TowerId[]][] {
  const path = [...parents, kind];
  return [[kind, path], ...TOWERS[kind].upgrades.flatMap(next => traceBuildPath(next, path))];
}
export const TOWERS: Readonly<Record<TowerId, TowerDefinition>> = {
  ...HUMAN_TOWERS, ...ORC_TOWERS, ...CRITTER_TOWERS, ...GNOLL_TOWERS, ...AVIARY_TOWERS, ...OUTLAND_TOWERS,
  ...DWARF_TOWERS, ...GOBLIN_TOWERS, ...FOREST_TOWERS, ...GALAXY_TOWERS,
};
const weaponStyles = { ...orcWeaponStyles, ...critterWeaponStyles, ...gnollWeaponStyles, ...aviaryWeaponStyles, ...outlandWeaponStyles,
  ...dwarfWeaponStyles, ...goblinWeaponStyles, ...forestWeaponStyles, ...galaxyWeaponStyles };
export function isOrcTower(kind: TowerId): kind is OrcTowerId { return Object.hasOwn(ORC_TOWERS,kind); }
export function isHumanTower(kind: TowerId): kind is HumanTowerId { return Object.hasOwn(HUMAN_TOWERS,kind); }
export function weaponStyle(kind: TowerId): HumanTowerId { return isHumanTower(kind) ? kind : weaponStyles[kind]; }

interface RaceDefinition {
  name: string; shortName: string; builderName: string; portrait: BuilderPortrait; builderRawcode: string;
  specialty: string;
  quick: readonly TowerId[]; direct: readonly TowerId[]; catalog: readonly TowerId[];
}
export const RACES: Record<RaceId,RaceDefinition> = {
  human: {name:'Human Town Hall', shortName:'Human', builderName:'Human Builder', portrait:'builder', builderRawcode:'hC07',
    specialty:'Branching tower upgrades',
    quick:['base','arrow','cannon','arcane'], direct:BUILDER_CARD, catalog:Object.keys(HUMAN_TOWERS) as HumanTowerId[]},
  orc: {name:'Orc Stronghold', shortName:'Orc', builderName:'Orc Peon', portrait:'orc-peon', builderRawcode:'nC03',
    specialty:'Melee fighters and summons',
    quick:ORC_CARD.slice(0,4), direct:ORC_CARD, catalog:Object.keys(ORC_TOWERS) as OrcTowerId[]},
  critters: {name:'Critters UNITE', shortName:'Critters', builderName:'Animal Caller', portrait:'animal-caller', builderRawcode:'n01V',
    specialty:'Cheap walls and splash damage',
    quick:CRITTER_CARD.slice(0,4), direct:CRITTER_CARD, catalog:CRITTER_CARD},
  gnoll: {name:'Gnoll Republic', shortName:'Gnoll', builderName:'Gnoll Builder', portrait:'gnoll-builder', builderRawcode:'n02A',
    specialty:'Close-range ambushes',
    quick:GNOLL_CARD.slice(0,4), direct:GNOLL_CARD, catalog:GNOLL_CARD},
  aviaries: {name:'Aviaries', shortName:'Aviaries', builderName:'Aerial Worker', portrait:'aerial-worker', builderRawcode:'eC10',
    specialty:'Air units and chain lightning',
    quick:AVIARY_CARD.slice(0,4), direct:AVIARY_CARD, catalog:AVIARY_CARD},
  outland: {name:'Outland', shortName:'Outland', builderName:'Chaos Peon', portrait:'chaos-peon', builderRawcode:'u001',
    specialty:'Nether drakes and Bloodlust',
    quick:OUTLAND_CARD.slice(0,4), direct:OUTLAND_CARD, catalog:[...OUTLAND_CARD,'outland-nether-drake']},
  dwarves: {name:'Dwarven Mine', shortName:'Dwarves', builderName:'Miner', portrait:'dwarf-miner', builderRawcode:'e00H',
    specialty:'Artillery and blacksmiths',
    quick:DWARF_CARD.slice(0,4), direct:DWARF_CARD, catalog:[...DWARF_CARD,'dwarf-golden-hunter']},
  goblins: {name:'Goblins', shortName:'Goblins', builderName:'Goblin Airship', portrait:'goblin-airship', builderRawcode:'e005',
    specialty:'Mines and machines',
    quick:GOBLIN_CARD.slice(0,4), direct:GOBLIN_CARD, catalog:GOBLIN_CARD},
  'forest-trolls': {name:'Forest Troll Hut', shortName:'Forest Trolls', builderName:'Forest Troll Slave', portrait:'forest-troll-builder', builderRawcode:'n046',
    specialty:'Throwing axes and stuns',
    quick:FOREST_CARD.slice(0,4), direct:FOREST_CARD, catalog:FOREST_CARD},
  galaxy: {name:'Galaxy', shortName:'Galaxy', builderName:'Nebula', portrait:'galaxy-nebula', builderRawcode:'e00G',
    specialty:'Star volleys and shapeshifting',
    quick:GALAXY_CARD.slice(0,4), direct:GALAXY_CARD, catalog:[...GALAXY_CARD,'galaxy-bear','galaxy-crow']},
};
const paths = new Map(Object.values(RACES).flatMap(race => race.direct.flatMap(kind => traceBuildPath(kind, []))));
export function buildPath(kind: TowerId): readonly TowerId[] { return paths.get(kind)!; }
export function blueprintCost(kind: TowerId): number {
  return buildPath(kind).reduce((total, stage) => total + TOWERS[stage].cost, 0);
}
export function weaponFor(kind: TowerId, flying: boolean) {
  const tower = TOWERS[kind];
  for (const weapon of [tower.attack, tower.secondaryAttack]) {
    if (weapon && (flying ? weapon.air : weapon.ground)) return weapon;
  }
  return null;
}
