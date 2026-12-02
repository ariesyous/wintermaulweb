import { buildArea, contains, distance, laneIds, lanes, pathingAt, type Checkpoint, type Lane, type LaneId, type Point } from './map';
export { distance, shipPosition, warcraftPoint, worldPoint, type Point } from './map';

// The legacy solo campaign uses Gray's one entrance.
export const entrance = lanes.gray.routes[0][0].center;
export const checkpoints = lanes.gray.routes[0].slice(1).map(node => node.center);
export function overlaps(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) < 2 && Math.abs(a.z - b.z) < 2;
}

// The original anti-block grid covers one construction area. Its entrance and exit
// approach the nearest boundary cell, including when the next region is outside it.
class Maze {
  private readonly width: number;
  private readonly height: number;
  private readonly blocked: Uint8Array;
  private readonly fields = new Map<number, Int16Array>();
  constructor(private lane: Lane, footprints: readonly Point[]) {
    const bounds = lane.bounds;
    this.width = bounds.maxX - bounds.minX;
    this.height = bounds.maxZ - bounds.minZ;
    this.blocked = Uint8Array.from({length: this.width * this.height}, (_, i) => {
      const p = this.point(i);
      return pathingAt(p.x,p.z) === '#' ? 1 : 0;
    });
    for (const p of footprints) {
      for (const dx of [-.5,.5]) for (const dz of [-.5,.5]) {
        this.blocked[this.index(p.x+dx,p.z+dz)] = 1;
      }
    }
  }
  private index(x: number, z: number) {
    const b = this.lane.bounds;
    return Math.max(0,Math.min(this.height-1,Math.floor(z-b.minZ))) * this.width
      + Math.max(0,Math.min(this.width-1,Math.floor(x-b.minX)));
  }
  private point(i: number): Point {
    const b = this.lane.bounds;
    return {x:b.minX + i % this.width + .5, z:b.minZ + Math.floor(i/this.width) + .5};
  }
  private neighbors(i: number) {
    const result: number[] = [];
    if (i >= this.width) result.push(i-this.width);
    if (i % this.width > 0) result.push(i-1);
    if (i % this.width < this.width-1) result.push(i+1);
    if (i < this.blocked.length-this.width) result.push(i+this.width);
    return result;
  }
  private field(target: Point): Int16Array {
    const dest = this.index(target.x,target.z);
    const cached = this.fields.get(dest);
    if (cached) return cached;
    const field = new Int16Array(this.blocked.length).fill(-1);
    this.fields.set(dest,field);
    if (this.blocked[dest]) return field;
    const queue = new Int16Array(field.length);
    queue[0] = dest;
    field[dest] = 0;
    let end = 1;
    for (let n=0; n<end; n++) {
      const current = queue[n];
      for (const next of this.neighbors(current)) {
        if (this.blocked[next] || field[next] >= 0) continue;
        field[next] = field[current]+1;
        queue[end++] = next;
      }
    }
    return field;
  }
  steps(from: Point, to: Point) { return this.field(to)[this.index(from.x,from.z)]; }
  path(from: Point, to: Point): Point[] {
    const field = this.field(to);
    let i = this.index(from.x,from.z);
    if (field[i] < 0) return [];
    const path = [this.point(i)];
    let previousDirection = 0;
    while (field[i] > 0) {
      const next = this.neighbors(i).find(n => field[n] === field[i]-1)!;
      if (next-i === previousDirection) path.pop();
      previousDirection = next-i;
      path.push(this.point(next));
      i = next;
    }
    path.push(to);
    return path;
  }
}

const emptyMazes = new Map(laneIds.map(id => [id,new Maze(lanes[id],[])]));
const walkingLinks = new Map<Checkpoint,Checkpoint>();
for (const id of laneIds) for (const chain of lanes[id].routes) {
  for (let i=0; i<chain.length-1; i++) if (!chain[i].teleport) walkingLinks.set(chain[i],chain[i+1]);
}
export class LaneRoutes {
  private readonly mazes = new Map(emptyMazes);
  private readonly remaining: number[][];
  readonly chains: Checkpoint[][];
  // Reject walls even in an unoccupied downstream position.
  readonly open: boolean;

  constructor(footprints: readonly Point[], lane: Lane | readonly Lane[] = lanes.gray) {
    const occupied = new Map<LaneId,Point[]>();
    for (const p of footprints) {
      const area = buildArea(p);
      if (!area) continue;
      const tiles = occupied.get(area.id) ?? [];
      tiles.push(p);
      occupied.set(area.id, tiles);
    }
    for (const [id,tiles] of occupied) this.mazes.set(id,new Maze(lanes[id],tiles));
    this.chains = 'routes' in lane ? lane.routes : lane.flatMap(area => area.routes);
    this.open = true;
    for (const [from,to] of walkingLinks) {
      if (occupied.has(to.lane) && this.mazes.get(to.lane)!.steps(from.center,to.center) < 0) {
        this.open = false;
        break;
      }
    }
    this.remaining = this.chains.map(chain => {
      const lengths = chain.slice(1).map(() => 0);
      for (let i = lengths.length-2; i >= 0; i--) {
        const from = chain[i+1], to = chain[i+2];
        let length = lengths[i+1], previous = from.center;
        if (!from.teleport) for (const p of this.mazes.get(to.lane)!.path(previous,to.center)) {
          length += distance(previous,p);
          previous = p;
        }
        lengths[i] = length;
      }
      return lengths;
    });
  }
  node(stage: number, branch = 0) { return this.chains[branch][stage+1]; }
  entered(p: Point, stage: number, branch = 0) { return contains(this.node(stage,branch).bounds,p); }
  steps(p: Point, stage: number, branch = 0) {
    const node = this.node(stage,branch);
    return this.mazes.get(node.lane)!.steps(p,node.center);
  }
  path(p: Point, stage: number, branch = 0) {
    const node = this.node(stage,branch);
    return this.mazes.get(node.lane)!.path(p,node.center);
  }
  remainingAfter(stage: number, branch: number, flying: boolean) {
    if (!flying) return this.remaining[branch][stage];
    const chain = this.chains[branch];
    let length = 0;
    for (let i=stage+1; i<chain.length-1; i++) {
      if (!chain[i].teleport) length += distance(chain[i].center,chain[i+1].center);
    }
    return length;
  }
  // Separate polylines at each teleport so the map never shows a walk across a cliff.
  segments(flying: boolean): Point[][] {
    const lines: Point[][] = [];
    const drawn = new Set<string>();
    for (const [branch,chain] of this.chains.entries()) {
      let line: Point[] | undefined;
      for (let i=1; i<chain.length; i++) {
        const from = chain[i-1].center, to = chain[i].center;
        const key = [from.x,from.z,to.x,to.z].join(',');
        if (chain[i-1].teleport || drawn.has(key)) { line = undefined; continue; }
        drawn.add(key);
        if (!line) { line = [from]; lines.push(line); }
        line.push(...(flying ? [to] : this.path(from,i-1,branch)));
      }
    }
    return lines;
  }
}
