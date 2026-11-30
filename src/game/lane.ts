import { GRAY_LANE, isGrayWalkCell } from './reference';

export interface Point { x: number; z: number }
interface Rect { minX: number; minY: number; maxX: number; maxY: number }

const cell = GRAY_LANE.cellSize;
const originY = (GRAY_LANE.bounds.minY + GRAY_LANE.bounds.maxY) / 2;
export const worldPoint = (x: number, y: number): Point => ({ x: x / cell, z: (y - originY) / cell });
export const warcraftPoint = (p: Point) => ({ x: p.x * cell, y: p.z * cell + originY });
const center = (r: Rect) => worldPoint((r.minX + r.maxX) / 2, (r.minY + r.maxY) / 2);
export const entrance = center(GRAY_LANE.spawn);
export const checkpoints = [...GRAY_LANE.checkpoints.map(center), center(GRAY_LANE.boarding)];
const triggerRects = [...GRAY_LANE.checkpoints, GRAY_LANE.boarding].map(r => ({
  min: worldPoint(r.minX,r.minY), max: worldPoint(r.maxX,r.maxY),
}));
export function enteredCheckpoint(p: Point, stage: number): boolean {
  const {min,max} = triggerRects[stage];
  return p.x >= min.x && p.x <= max.x && p.z >= min.z && p.z <= max.z;
}
export const shipPosition = worldPoint(GRAY_LANE.ship.x, GRAY_LANE.ship.y);
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

const low = worldPoint(GRAY_LANE.bounds.minX, GRAY_LANE.bounds.minY);
const high = worldPoint(GRAY_LANE.bounds.maxX, GRAY_LANE.bounds.maxY);
const width = high.x - low.x;
const height = high.z - low.z;
const size = width * height;
const clamp = (v: number, max: number) => Math.max(0, Math.min(v, max));
const indexAt = (p: Point) => clamp(Math.floor(p.z - low.z), height - 1) * width + clamp(Math.floor(p.x - low.x), width - 1);
const positionAt = (index: number): Point => ({
  x: low.x + (index % width) + 0.5,
  z: low.z + Math.floor(index / width) + 0.5,
});

const neighbors: number[][] = Array.from({ length: size }, (_, i) => {
  const result: number[] = [];
  if (i >= width) result.push(i - width);
  if (i % width > 0) result.push(i - 1);
  if (i % width < width - 1) result.push(i + 1);
  if (i < size - width) result.push(i + width);
  return result;
});
const terrain = Uint8Array.from({ length: size }, (_, i) => {
  const wc = warcraftPoint(positionAt(i));
  return isGrayWalkCell(wc.x, wc.y) ? 0 : 1;
});

export function overlaps(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) < 2 && Math.abs(a.z - b.z) < 2;
}

function distanceField(blocked: Uint8Array, target: Point): Int16Array {
  const field = new Int16Array(size).fill(-1);
  const destination = indexAt(target);
  if (blocked[destination]) return field;
  const queue = new Int16Array(size);
  let read = 0;
  let write = 1;
  queue[0] = destination;
  field[destination] = 0;
  while (read < write) {
    const current = queue[read++];
    for (const next of neighbors[current]) {
      if (blocked[next] || field[next] >= 0) continue;
      field[next] = field[current] + 1;
      queue[write++] = next;
    }
  }
  return field;
}

// Each checkpoint has a reverse distance field shared by every creep heading there.
export class LaneRoutes {
  private readonly fields: Int16Array[];
  readonly remainingAfter = checkpoints.map(() => 0);
  constructor(footprints: readonly Point[]) {
    const blocked = terrain.slice();
    for (const p of footprints) {
      for (const dx of [-0.5, 0.5]) {
        for (const dz of [-0.5, 0.5]) blocked[indexAt({ x: p.x + dx, z: p.z + dz })] = 1;
      }
    }
    this.fields = checkpoints.map(target => distanceField(blocked, target));
    for (let stage = checkpoints.length - 2; stage >= 0; stage--) {
      let from = checkpoints[stage];
      let length = this.remainingAfter[stage+1];
      for (const p of this.path(from,stage+1)) { length += distance(from,p); from = p; }
      this.remainingAfter[stage] = length;
    }
  }

  steps(p: Point, stage: number): number { return this.fields[stage][indexAt(p)]; }

  get open(): boolean {
    return [entrance, ...checkpoints.slice(0, -1)].every((p, i) => this.steps(p, i) >= 0);
  }

  path(p: Point, stage: number): Point[] {
    const field = this.fields[stage];
    let i = indexAt(p);
    if (field[i] < 0) return [];
    const path = [positionAt(i)];
    let previousDirection = 0;
    while (field[i] > 0) {
      const next = neighbors[i].find(n => field[n] === field[i] - 1)!;
      const direction = next - i;
      if (previousDirection === direction) path.pop();
      path.push(positionAt(next));
      previousDirection = direction;
      i = next;
    }
    path.push(checkpoints[stage]);
    return path;
  }

  fullPath(): Point[] {
    const path = [entrance];
    for (let stage = 0; stage < checkpoints.length; stage++) {
      path.push(...this.path(path[path.length - 1], stage));
    }
    return path;
  }
}
