import type { TowerId } from '../src/game/towers';

type Order = readonly [number, number, TowerId];
function wall(z: number, reverse: boolean, armed = true): Order[] {
  return Array.from({length:10},(_,i) => {
    const x = (reverse ? -1 : 1)*(-11+2*i);
    const kind = armed && i === 4 ? 'frost' : armed && i%2 === 1 ? 'venom' : 'base';
    return [x,z,kind];
  });
}

// Reproduce with the field guide blueprints. Buy the next affordable order each
// intermission. Repeated coordinates are upgrades of the existing Phoenix Egg.
export const winningOrders: Order[] = [
  ...wall(6,false), [2,3,'phoenix-egg'], [2,3,'juvenile-phoenix'], [-2,-3,'phoenix-egg'], [-2,-3,'juvenile-phoenix'],
  ...wall(0,true), ...wall(-6,false), ...wall(-13,true), ...wall(13,true,false),
  [0,-3,'cold'], [-3,10,'death'], [4,3,'phoenix-egg'], [4,3,'juvenile-phoenix'],
  [-4,-3,'phoenix-egg'], [-4,-3,'juvenile-phoenix'], [-4,3,'earth-fury'],
];

const gruntWall = (z: number, reverse: boolean): Order[] =>
  wall(z,reverse).map(([x,y]) => [x,y,'orc-grunt']);

export const orcOpening: Order[] = [
  [0,4,'orc-berserker'], [0,-3,'orc-headhunter'], [2,0,'orc-berserker'],
  [0,0,'orc-barrelmaster'], [-2,0,'orc-barrelmaster'], ...gruntWall(6,false),
];

// Sell the opening defense during preparation for wave 11, then buy these orders
// as gold permits. The second Rokhan covers the far end of the ground switchbacks.
export const orcDefense: Order[] = [
  [0,4,'orc-rokhan'], ...gruntWall(13,false), ...gruntWall(6,true), [2,-3,'orc-rokhan'],
  ...gruntWall(0,false), ...gruntWall(-6,true), [-2,3,'orc-thrall'], ...gruntWall(-13,false),
  [3,3,'orc-chieftain'], [4,-3,'orc-thrall'], [-4,-3,'orc-thrall'],
];

// Eleven adjacent footprints leave one passage at the far side of the lane.
function switchback(z: number, fromRight: boolean, kind: TowerId, skipX?: number): Order[] {
  return Array.from({length: 11}, (_, i): Order => [(fromRight ? 1 : -1) * (11 - 2*i), z, kind])
    .filter(([x]) => x !== skipX);
}
const maze = (z: number, fromRight: boolean, skipX?: number) => switchback(z, fromRight, 'critter-maze', skipX);
const pack = (z: number, fromRight: boolean, skipX?: number) => switchback(z, fromRight, 'gnoll', skipX);

// Buy in order as gold permits, up to twelve placements per intermission after
// wave one. Sell the occupant before placing a different tower on its square.
export const critterOpening: Order[] = [
  [1,4,'critter-stag'], [-1,1,'critter-stag'], ...maze(4,false,1), ...maze(1,true,-1),
  [1,1,'critter-frog'], ...maze(7,true), ...maze(-2,false), [-1,4,'critter-penguin'],
  ...maze(-5,true), [1,-2,'critter-stag'], [3,4,'critter-penguin'],
];

// Before wave 14 sell the armed Critters and the wall at (11,7). The opening
// and divider at (2,9) make creeps double back to the first checkpoint.
export const critterDefense: Order[] = [
  [1,4,'critter-black-sheep'], [-1,4,'critter-maze'], [3,4,'critter-maze'], [1,1,'critter-maze'],
  [-1,1,'critter-maze'], [2,9,'critter-maze'], [1,-2,'critter-maze'], ...maze(11,false),
  [1,1,'critter-black-sheep'], ...maze(14,true), ...maze(-11,false,-11),
  [-2,-7,'critter-maze'], [-2,-9,'critter-maze'], ...maze(17,false), ...maze(-14,true), ...maze(-17,false),
  [3,7,'critter-black-sheep'], [-1,7,'critter-black-sheep'], [1,7,'critter-black-sheep'],
];

export const gnollDefense: Order[] = [
  [1,7,'gnoll-elite'], ...pack(7,true,1), [1,4,'gnoll-brute'], ...pack(4,false,1),
  [-1,4,'gnoll-elite'], ...pack(1,true), [1,4,'gnoll-assassin'], ...pack(-2,false),
  [-1,1,'gnoll-poacher'], [-1,4,'gnoll-assassin'], ...pack(11,false), ...pack(14,true), ...pack(-5,true),
  [1,1,'gnoll-warden'], [-1,-2,'gnoll-assassin'], [3,4,'gnoll-assassin'], [-3,4,'gnoll-assassin'],
  [3,1,'gnoll-assassin'], [-3,1,'gnoll-assassin'],
];

const hippogryphs = (z: number, fromRight: boolean, skipX?: number) => switchback(z, fromRight, 'aviary-hippogryph', skipX);
const secondFlightWall = hippogryphs(1,true,-1);
// Sell the opening Gyrocopter to buy the Harpy on its square. The second
// Gyrocopter covers the switchback nearer the entrance.
export const aviaryDefense: Order[] = [
  [1,4,'aviary-gyrocopter'], ...hippogryphs(4,false,1), [-1,1,'aviary-gargoyle'], ...secondFlightWall.slice(0,5),
  [1,4,'aviary-harpy'], ...secondFlightWall.slice(5), [1,7,'aviary-gyrocopter'], ...hippogryphs(7,true,1), ...hippogryphs(-2,false),
  [1,1,'aviary-chimera'], [-1,4,'aviary-phoenix'], ...hippogryphs(11,false), ...hippogryphs(14,true),
  ...hippogryphs(-5,true), [3,1,'aviary-chimera'], [-1,7,'aviary-chimera'], [3,4,'aviary-phoenix'],
  [-3,4,'aviary-chimera'], [-3,1,'aviary-chimera'], [1,-2,'aviary-chimera'], [3,7,'aviary-chimera'],
];

const chaosGrunts = (z: number, fromRight: boolean, skipX?: number) => switchback(z, fromRight, 'outland-grunt', skipX);
// Upgrade both Hatchlings in place for 325 gold apiece. The gap at (11,7)
// and the divider at (2,9) keep ground waves in reach of the Warmachine.
export const outlandDefense: Order[] = [
  [1,4,'outland-hatchling'], [-1,1,'outland-hatchling'], ...chaosGrunts(4,false,1), ...chaosGrunts(1,true,-1),
  [-1,4,'outland-warlock'], [1,7,'outland-champion'], ...chaosGrunts(7,true,1).filter(([x])=>x!==11), ...chaosGrunts(-2,false),
  [2,9,'outland-grunt'], ...chaosGrunts(11,false), [1,4,'outland-nether-drake'], ...chaosGrunts(14,true),
  [1,1,'outland-warmachine'], ...chaosGrunts(-5,true), [-1,7,'outland-rend'], [-1,1,'outland-nether-drake'],
  [3,1,'outland-magtheridon'], [-3,4,'outland-rend'], [-3,1,'outland-rend'],
];

const dwarves = (z:number, right:boolean, skipX?:number) => switchback(z,right,'dwarf-undead',skipX);
// Mortars guard the first checkpoint. Replace the central rocks with a Forge
// and a Flying Dwarf, and upgrade the original Hunter in place.
export const dwarfDefense: Order[] = [
  [1,4,'dwarf-mountain'], [-1,1,'dwarf-hunter'], [1,7,'dwarf-mountain'], ...dwarves(4,false,1), ...dwarves(1,true,-1),
  [3,4,'dwarf-mountain'], [1,1,'dwarf-flying'], ...dwarves(7,true,1).filter(([x])=>x!==11), [2,9,'dwarf-mortar'],
  ...dwarves(11,false), [-1,4,'dwarf-flying'], ...dwarves(14,true), [-1,7,'dwarf-flying'], ...dwarves(-2,false),
  [3,4,'dwarf-blacksmith'], [1,4,'dwarf-flying'], [-1,1,'dwarf-golden-hunter'], ...dwarves(-5,true),
  [1,11,'dwarf-king'], [-1,11,'dwarf-flying'], [3,1,'dwarf-warrior'], [-3,7,'dwarf-flying'], [3,7,'dwarf-flying'],
];

function corridorWalls(kind:TowerId) {
  return {
    row:(z:number,xs:readonly number[]):Order[] => xs.map(x=>[x,z,kind]),
    westernColumn:(zs:readonly number[]):Order[] => zs.map(z=>[-9,z,kind]),
  };
}
const {row:factoryRow,westernColumn:factoryColumn}=corridorWalls('goblin-factory');
// The western corridor leads past the lower end of the maze. Ground creeps
// must then traverse the central switchbacks twice to visit both checkpoints.
export const goblinDefense: Order[] = [
  [1,4,'goblin-sappers'], [-1,1,'goblin-sappers'], ...factoryRow(4,[-5,-3,-1,3,5,7,9,11]),
  [1,7,'goblin-shredder'], ...factoryRow(1,[-7,-5,-3,1,3,5,7]), [1,1,'goblin-alchemist'],
  ...factoryColumn([11,9,7,5,3,1,-1]), ...factoryRow(11,[-7,-5,-3,-1,1,3,5,7,9,11]),
  ...factoryRow(7,[-7,-5,-3,-1,3,5,7]), [1,4,'goblin-blademaster'], ...factoryColumn([-3,-5,-7,-9,-11]),
  ...factoryRow(-2,[-5,-3,-1,1,3,5,7,9,11]), [-1,4,'goblin-blademaster'], ...factoryRow(-5,[-7,-5,-3,-1,1,3,5,7]),
  [7,1,'goblin-blademaster'], [-5,4,'goblin-blademaster'], [-5,-2,'goblin-blademaster'], [7,7,'goblin-blademaster'], [3,4,'goblin-blademaster'],
];

const {row:trollRow,westernColumn:trollColumn}=corridorWalls('forest-troll');
// Start with Bash, then put the priests on the flight path. The Joker between
// the Emperors boosts both as the long ground route crosses their firing line.
export const forestDefense: Order[] = [
  [1,4,'forest-trapper'], ...trollRow(4,[-5,-3,-1,3,5,7,9,11]), ...trollRow(1,[-7,-5,-3,-1]),
  [-1,1,'forest-shadow-priest'], ...trollRow(1,[1,3,5,7]), ...trollColumn([11,9,7,5,3,1,-1]),
  ...trollRow(11,[-7,-5,-3,-1,1,3,5,7,9,11]), ...trollRow(7,[-7,-5,-3,-1,1,3,5,7]),
  [-1,4,'forest-shadow-priest'], [1,7,'forest-high-priest'], ...trollColumn([-3,-5,-7,-9,-11]),
  ...trollRow(-2,[-5,-3,-1,1,3,5,7,9,11]), [3,4,'forest-shadow-priest'], ...trollRow(-5,[-7,-5,-3,-1,1,3,5,7]),
  [1,-5,'forest-shadow-priest'], [1,4,'forest-emperor'], [1,1,'forest-joker'], [-1,4,'forest-emperor'],
  [-1,7,'forest-emperor'], [-3,1,'forest-shadow-priest'],
];

const shooters = (z:number,right:boolean,skip?:number) => switchback(z,right,'galaxy-shooter',skip);
// A Crow opens against heavy armor and fliers. On the ground two Bears guard
// the first checkpoint while the rapid Space Runners benefit from Moonstorm.
export const galaxyDefense: Order[] = [
  [1,4,'galaxy-crow'], [-1,1,'galaxy-dancer'], ...shooters(4,false,1), ...shooters(1,true,-1),
  [1,7,'galaxy-bear'], ...shooters(7,true,1).filter(([x])=>x!==11), [2,9,'galaxy-bear'], ...shooters(11,false),
  [1,1,'galaxy-chaser'], ...shooters(-2,false), [-1,4,'galaxy-runner'], ...shooters(14,true), [-1,7,'galaxy-moonlight'],
  ...shooters(-5,true), [3,4,'galaxy-runner'], [3,1,'galaxy-creator'], [-3,4,'galaxy-runner'], [-3,1,'galaxy-mist'],
];
