import { laneIds, lanes, mapBounds, mapOrigin, mapSize, pathingAt, terrain, terrainHeight, type Point } from '../game/map';

export const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));

export function smooth(low: number, high: number, value: number): number {
  const t = clamp((value - low) / (high - low));
  return t * t * (3 - 2 * t);
}

export function mixColor(first: number, second: number, blend: number): number {
  const t = clamp(blend);
  const channel = (shift: number) => Math.round(((first >> shift) & 255) * (1 - t) + ((second >> shift) & 255) * t);
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

export class PaintRandom {
  constructor(private state = 0x27f0a34b) {}

  value(): number {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return this.state / 4294967296;
  }

  between(min: number, max: number): number {
    return min + (max - min) * this.value();
  }
}

export function snowCover(x: number, z: number) {
  return clamp(.48 + .23 * Math.sin(x * .23 + z * .13) + .23 * Math.cos(z * .30 - x * .09)
    + .12 * Math.sin(x * .71 + z * .39));
}

export function waterColor(x: number, z: number, depth: number) {
  const current = .47 + .24 * Math.sin(x * .24 + z * .32) + .15 * Math.cos(z * .66 - x * .12);
  const deep = mixColor(0x163949, 0x327689, current);
  return mixColor(0x92cfcf, deep, smooth(-.14, 1.05, depth));
}

type Scenery = Point & { kind: 'spruce' | 'crag' | 'ice'; size: number };
// On the terraces overlooking the northern courts and the two inland pools.
export const ruinedArches = [
  {x:-43, z:149, turn:.40, broken:false}, {x:43, z:148, turn:-.37, broken:true},
  {x:-52, z:87, turn:1.12, broken:true}, {x:49, z:97, turn:.92, broken:false},
];
export const harborLight = {x:-17, z:-15};
const highlands: Scenery[] = [];
const allLanes = laneIds.map(id => lanes[id]);
const checkpoints = [...new Set(allLanes.flatMap(lane => lane.routes.flat()))];

function openRidge(x: number, z: number, radius: number) {
  if (x < mapBounds.minX + 1 || x > mapBounds.maxX - 1 || z < mapBounds.minZ + 1 || z > mapBounds.maxZ - 1) return false;
  if (terrainHeight({x, z}) < 1.6 || pathingAt(x, z) === '.') return false;
  if (ruinedArches.some(p => Math.hypot(x-p.x,z-p.z) < radius+4.3)
    || Math.hypot(x-harborLight.x,z-harborLight.z) < radius+2.3) return false;
  const near = ({minX, maxX, minZ, maxZ}: typeof mapBounds, margin: number) =>
    x > minX - margin && x < maxX + margin && z > minZ - margin && z < maxZ + margin;
  return !allLanes.some(lane => near(lane.bounds, radius + 2.4))
    && !checkpoints.some(node => near(node.bounds, radius + 1));
}

/** The same fixed stands of timber and exposed rock appear on the field and the commander's map. */
export function ridgeScenery(): readonly Scenery[] {
  if (highlands.length) return highlands;
  const random = new PaintRandom(0x62726f6f);
  for (let row = mapOrigin.z; row < mapBounds.maxZ; row += 9) {
    for (let col = mapOrigin.x; col < mapBounds.maxX; col += 9) {
      const x = col + random.between(.8, 8.2), z = row + random.between(.8, 8.2);
      const grove = random.value() < .70 - .27 * (x / (mapSize / 2));
      const count = grove ? 5 : 4;
      const height = random.between(3.5, 5.7);
      const turn = random.between(0, 2 * Math.PI);
      for (let i = 0; i < count; i++) {
        const angle = turn + i * 2.4, spread = Math.sqrt(i) * random.between(1.15, 2);
        const px = x + Math.cos(angle) * spread, pz = z + Math.sin(angle) * spread;
        let kind: Scenery['kind'] = 'crag';
        if (grove && i < 4) kind = 'spruce';
        else if (!grove && i > 0 && random.value() < .56) kind = 'ice';
        const size = height * (1 - i / (count + 1)) * (kind === 'spruce' ? 1 : kind === 'ice' ? .85 : .54);
        if (openRidge(px, pz, size * (kind === 'crag' ? 1 : .37))) highlands.push({kind, x: px, z: pz, size});
      }
    }
  }
  return highlands;
}

export function waterLevelAt(x: number, z: number): number | undefined {
  const tile = terrain.water[Math.round((z - mapOrigin.z) / 2)]?.[Math.round((x - mapOrigin.x) / 2)];
  if (tile === '~') return -3.4;
  if (tile === '^') return -1.4;
}
