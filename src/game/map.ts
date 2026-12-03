import data from './map-4.3.2.json' with {type:'json'};

export interface Point { x: number; z: number }
export interface Bounds { minX: number; minZ: number; maxX: number; maxZ: number }
export type LaneId = keyof typeof data.lanes;
export const laneIds = Object.keys(data.lanes) as LaneId[];
export const laneColors: Record<LaneId, string> = {
  red: '#f35f54', blue: '#547aff', teal: '#28c9ae', purple: '#a876da', yellow: '#ffdc46',
  orange: '#ff9c3b', green: '#59bf55', pink: '#f58ab4', gray: '#a5adb3',
  'light-blue': '#86c8ff', 'dark-green': '#368d61', brown: '#ac7954', maroon: '#b44e59',
};

// Keep the coordinate system used by the recorded Gray campaign build orders.
const cell = 64;
const centerY = (data.lanes.gray.bounds[1] + data.lanes.gray.bounds[3]) / 2;
export const worldPoint = (x: number, y: number): Point => ({x: x / cell, z: (y - centerY) / cell});
export const warcraftPoint = (p: Point) => ({x: p.x * cell, y: p.z * cell + centerY});
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
function bounds([x1, y1, x2, y2]: number[]): Bounds {
  const low = worldPoint(x1, y1), high = worldPoint(x2, y2);
  return {minX: low.x, minZ: low.z, maxX: high.x, maxZ: high.z};
}
function center(b: Bounds): Point {
  return {x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2};
}
export function contains(b: Bounds, p: Point) {
  return p.x >= b.minX && p.x <= b.maxX && p.z >= b.minZ && p.z <= b.maxZ;
}
export const mapOrigin = worldPoint(data.origin[0], data.origin[1]);
export const mapSize = data.pathing.length;
export const mapBounds: Bounds = {
  minX: mapOrigin.x, minZ: mapOrigin.z, maxX: mapOrigin.x + mapSize, maxZ: mapOrigin.z + mapSize,
};
export const shipPosition = worldPoint(data.ship[0], data.ship[1]);

export interface Checkpoint {
  lane: LaneId;
  bounds: Bounds;
  center: Point;
  teleport: boolean;
}
const nodes: Checkpoint[] = data.checkpoints.map(n => {
  const area = bounds(n.rect);
  return {lane: n.lane as LaneId, bounds: area, center: center(area), teleport: !!n.teleport};
});
function chain(start: number): Checkpoint[] {
  const result: Checkpoint[] = [];
  let index: number | undefined = start;
  while (index !== undefined) {
    result.push(nodes[index]);
    index = data.checkpoints[index].next;
  }
  return result;
}
export interface Lane {
  id: LaneId;
  name: string;
  bounds: Bounds;
  center: Point;
  routes: Checkpoint[][];
  waypoints: Checkpoint[];
  startingGold: number;
}
function makeLane(id: LaneId): Lane {
  const entry = data.lanes[id], area = bounds(entry.bounds);
  const routes = entry.spawns.map(chain);
  return {id, name: id.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' '),
    bounds: area, center: center(area), routes, waypoints:routes[0].slice(1,3), startingGold: id === 'gray' ? 150 : 100};
}
export const lanes = Object.fromEntries(laneIds.map(id => [id, makeLane(id)])) as Record<LaneId, Lane>;
const areas = Object.values(lanes);

export function pathingAt(x: number, z: number) {
  return data.pathing[Math.floor(z - mapOrigin.z)]?.[Math.floor(x - mapOrigin.x)] ?? '#';
}
export function buildArea(p: Point): Lane | undefined {
  if (!Number.isInteger(p.x) || !Number.isInteger(p.z)) return;
  return areas.find(({bounds: b}) =>
    p.x - 1 >= b.minX && p.x + 1 <= b.maxX && p.z - 1 >= b.minZ && p.z + 1 <= b.maxZ);
}
export function canBuildOnTerrain(p: Point): boolean {
  return !!buildArea(p) && [-.5, .5].every(dx => [-.5, .5].every(dz => pathingAt(p.x + dx, p.z + dz) === '.'));
}

// W3E vertices are two maze cells apart. Heights are relative to the Gray build pad.
const alphabet = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_';
const heights = data.cliffLevels.map((row, z) => Array.from(row, (v, x) =>
  (Number(v) - 3) * 2 + alphabet.indexOf(data.groundOffsets[z][x]) / 256));
export function terrainHeight(p: Point): number {
  const x = Math.max(0, Math.min(mapSize / 2 - .00001, (p.x - mapOrigin.x) / 2));
  const z = Math.max(0, Math.min(mapSize / 2 - .00001, (p.z - mapOrigin.z) / 2));
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j;
  const south = heights[j][i] * (1-u) + heights[j][i+1] * u;
  const north = heights[j+1][i] * (1-u) + heights[j+1][i+1] * u;
  return south * (1-v) + north * v;
}
export const terrain = {tiles: data.groundTiles, water: data.water, props: data.props};
