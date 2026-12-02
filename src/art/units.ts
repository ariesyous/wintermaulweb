import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Geometry } from '@babylonjs/core/Meshes/geometry.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { InstancedMesh } from '@babylonjs/core/Meshes/instancedMesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { RACES, type BuilderPortrait, type RaceId, type TowerId } from '../game/towers';
import type { OrcTowerId } from '../game/orcs';
import type { SummonKind } from '../game/simulation';
import type { CritterTowerId } from '../game/critters';
import type { GnollTowerId } from '../game/gnolls';
import type { ForestTowerId } from '../game/forest-trolls';
import type { WaveId } from '../game/waves';

export type TowerModelKind = TowerId;
export type CreepModelKind = WaveId;
type ModelKind = TowerModelKind | CreepModelKind | SummonKind | BuilderPortrait | 'ship';
type Point = readonly [number, number, number];
type Section = readonly [number, number, number];
type Paint = number;
const ORIGIN: Point = [0, 0, 0];
const TAU = Math.PI * 2;
const p = {
  mortar: 0x465565, slate: 0x657b87, stone: 0x90a4a9, pale: 0xbecbc4,
  snow: 0xe8eee4, iron: 0x354653, steel: 0x718797, brightSteel: 0xacbdc6,
  heartwood: 0x654431, wood: 0x90613b, honey: 0xb8874a, endGrain: 0xd1a669,
  gold: 0xe5b45d, brass: 0xac743d, goldLight: 0xf3d78b, tar: 0x29343c,
  blue: 0x275b83, blueLight: 0x558ba1, blueDark: 0x153e59,
  copper: 0xbd7444, copperLight: 0xe5a361,
  wine: 0x833f56, violet: 0x8657c0, lilac: 0xc49be4, amethyst: 0x674489,
  teal: 0x45bfb6, ice: 0x83e1e0, frost: 0xe7ffed, ember: 0xffab53,
  skin: 0xcf9871, skinLight: 0xe9b68b, beard: 0xb77948, leather: 0x6b4837,
};

function add(a: Point, b: Point): Point { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function subtract(a: Point, b: Point): Point { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function scale(a: Point, k: number): Point { return [a[0] * k, a[1] * k, a[2] * k]; }
function cross(a: Point, b: Point): Point {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function dot(a: Point, b: Point): number { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function unit(a: Point): Point { return scale(a, 1 / Math.max(1e-9, Math.hypot(...a))); }
function average(points: readonly Point[]): Point { return scale(points.reduce(add, ORIGIN), 1 / points.length); }
function mix(a: Point, b: Point, t: number): Point { return add(a, scale(subtract(b, a), t)); }
function tint(color: Paint, factor: number): Paint {
  const channel = (shift: number) => Math.min(255, Math.round(((color >> shift) & 255) * factor));
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

interface Surface {
  positions: number[];
  normals: number[];
  colors: number[];
  indices: number[];
}
function surface(): Surface { return { positions: [], normals: [], colors: [], indices: [] }; }

// All facets of a rigid part share a vertex-colored material. A whole watchtower is
// one mesh, even though it contains individual stones, rafters, shingles and trim.
class Carving {
  readonly name: string;
  readonly pivot: Point;
  readonly solid = surface();
  readonly light = surface();

  constructor(name = 'body', pivot: Point = ORIGIN) {
    this.name = name;
    this.pivot = pivot;
  }

  // Convert a carving drawn in model space to coordinates around its animated joint.
  localize(origin: Point = this.pivot): this {
    for (const {positions} of [this.solid,this.light]) {
      for (let i=0;i<positions.length;i++) positions[i] -= origin[i%3];
    }
    return this;
  }

  face(points: readonly Point[], color: Paint, outward: Point, light = false): void {
    let normal: Point = ORIGIN;
    for (let i = 2; i < points.length && dot(normal, normal) < 1e-13; i++) {
      normal = cross(subtract(points[i - 1], points[0]), subtract(points[i], points[0]));
    }
    if (dot(normal, normal) < 1e-13) return;
    const reverse = dot(normal, outward) < 0;
    normal = unit(reverse ? scale(normal, -1) : normal);
    const target = light ? this.light : this.solid;
    const start = target.positions.length / 3;
    // Luminous paint keeps its faceting even without a light in the scene.
    const pigment = light ? tint(color, .79 + .21 * (dot(normal, [-.40, .62, .67]) + 1) / 2) : color;
    const r = ((pigment >> 16) & 255) / 255;
    const g = ((pigment >> 8) & 255) / 255;
    const b = (pigment & 255) / 255;
    for (const point of points) {
      target.positions.push(...point);
      target.normals.push(...normal);
      target.colors.push(r, g, b, 1);
    }
    // Babylon's default left-handed winding is clockwise when viewed from outside.
    for (let i = 1; i < points.length - 1; i++) {
      if (reverse) target.indices.push(start, start + i, start + i + 1);
      else target.indices.push(start, start + i + 1, start + i);
    }
  }

  loft(rings: Point[][], color: Paint, cap = color, light = false): void {
    const centers = rings.map(average);
    for (let row = 1; row < rings.length; row++) {
      const lower = rings[row - 1];
      const upper = rings[row];
      const center = mix(centers[row - 1], centers[row], 0.5);
      for (let i = 0; i < lower.length; i++) {
        const j = (i + 1) % lower.length;
        const quad = [lower[i], lower[j], upper[j], upper[i]];
        this.face(quad, color, subtract(average(quad), center), light);
      }
    }
    const last = rings.length - 1;
    this.face(rings[0], color, subtract(centers[0], centers[1]), light);
    this.face(rings[last], cap, subtract(centers[last], centers[last - 1]), light);
  }

  // A horizontal beveled block. Cut corners carry the silhouette at an RTS camera distance.
  block(center: Point, size: Point, color: Paint, bevel = 0.035, yaw = 0): void {
    const [w, h, d] = size;
    const inset = Math.min(bevel, h * 0.25, w * 0.18, d * 0.18);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const ring = (height: number, shrink: number): Point[] => {
      const a = w * 0.5 - shrink, b = d * 0.5 - shrink;
      const cut = Math.min(bevel * 1.3, a * 0.35, b * 0.35);
      const corners = cut === 0 ? [[-a, -b], [a, -b], [a, b], [-a, b]] : [
        [-a + cut, -b], [a - cut, -b], [a, -b + cut], [a, b - cut],
        [a - cut, b], [-a + cut, b], [-a, b - cut], [-a, -b + cut],
      ];
      return corners.map(([x, z]) => [center[0] + x * c + z * s, center[1] + height, center[2] + z * c - x * s]);
    };
    this.loft(inset > 0 ? [ring(-h / 2, inset), ring(-h / 2 + inset, 0), ring(h / 2 - inset, 0), ring(h / 2, inset)] : [ring(-h / 2, 0), ring(h / 2, 0)], color);
  }

  column(x: number, z: number, layers: readonly Section[], sides: number, color: Paint, yaw = 0, light = false): void {
    const rings = layers.map(([y, rx, rz]) => Array.from({ length: sides }, (_, i): Point => {
      const a = TAU * i / sides + yaw;
      return [x + rx * Math.cos(a), y, z + rz * Math.sin(a)];
    }));
    this.loft(rings, color, color, light);
  }

  ellipsoid(center: Point, radius: Point, color: Paint, sides = 7, light = false): void {
    const [x, y, z] = center, [a, b, c] = radius;
    const sections: Section[] = [[y - b, a * .19, c * .19], [y - b * .56, a * .84, c * .84], [y + b * .12, a, c], [y + b * .72, a * .66, c * .66], [y + b, a * .14, c * .14]];
    this.column(x, z, sections, sides, color, Math.PI / sides, light);
  }

  rod(a: Point, b: Point, r1: number, r2: number, color: Paint, sides = 7, light = false): void {
    const axis = unit(subtract(b, a));
    const right = unit(cross(axis, Math.abs(axis[1]) > .93 ? [0, 0, 1] : [0, 1, 0]));
    const up = cross(axis, right);
    const ring = (center: Point, radius: number) => Array.from({ length: sides }, (_, i) => {
      const angle = (i + .5) * TAU / sides;
      return add(center, add(scale(right, radius * Math.cos(angle)), scale(up, radius * Math.sin(angle))));
    });
    this.loft([ring(a, r1), ring(b, r2)], color, color, light);
  }

  plank(a: Point, b: Point, width: number, color: Paint, depth = width): void {
    const along = unit(subtract(b, a));
    const right = unit(cross(along, Math.abs(along[1]) > .92 ? [0, 0, 1] : [0, 1, 0]));
    const up = cross(along, right);
    const ring = (center: Point) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) =>
      add(center, add(scale(right, i * width / 2), scale(up, j * depth / 2))));
    this.loft([ring(a), ring(b)], color);
  }

  cloth(points: readonly Point[], color: Paint, outward: Point): void {
    this.face(points, color, outward);
    this.face(points, color, scale(outward, -1));
  }
}

function pennant(model: Carving, foot: Point, height: number, length: number, color: Paint): void {
  const [x, y, z] = foot;
  model.rod(foot, [x, y + height, z], .035, .024, p.honey, 6);
  model.ellipsoid([x, y + height + .025, z], [.051, .065, .051], p.gold, 5);
  const top = y + height - .065;
  const a: Point = [x, top, z], b: Point = [x, top - length * .55, z];
  const c: Point = [x + length * .49, top - .05, z - .035], d: Point = [x + length * .49, top - length * .34, z - .035];
  model.cloth([a, b, d, c], color, [0, 0, 1]);
  model.cloth([c, d, [x + length, top - length * .13, z + .025]], tint(color, 1.16), [0, 0, 1]);
}

function squareWall(s: Carving): void {
  s.block([0, .10, 0], [1.78, .20, 1.78], p.mortar, .09);
  s.block([0, .23, 0], [1.62, .15, 1.62], p.stone, .06);
  s.block([0, .56, 0], [1.33, .64, 1.33], p.mortar, .065);
  const stoneColors = [0x889da4, 0x96a8ac, 0x758b94, 0x91a5a7, 0x80959e];
  for (let row = 0; row < 3; row++) {
    // Running bond on each outer wall, with corner quoins below the cornice.
    const cuts = row % 2 === 0 ? [-.66, -.23, .25, .66] : [-.66, -.45, .04, .48, .66];
    for (let i = 1; i < cuts.length; i++) {
      const mid = (cuts[i - 1] + cuts[i]) / 2;
      const width = cuts[i] - cuts[i - 1] - .018;
      for (let side = 0; side < 4; side++) {
        const angle = side * Math.PI / 2, x = mid * Math.cos(angle) + .657 * Math.sin(angle);
        const z = .657 * Math.cos(angle) - mid * Math.sin(angle);
        s.block([x, .337 + row * .208, z], [width, .193, .079], stoneColors[(row + 2 * i + side) % 5], .017, angle);
      }
    }
  }
  s.block([0, .904, 0], [1.51, .125, 1.51], p.stone, .043);
  s.block([0, .986, 0], [1.46, .07, 1.46], p.pale, .024);
  // Recessed wooden access door on the front.
  s.block([0, .508, .711], [.39, .46, .051], p.tar, .028);
  for (let i = -1; i <= 1; i++) s.block([i * .081, .503, .747], [.073, .351, .023], i === 0 ? p.wood : p.heartwood, .009);
  s.block([0, .603, .77], [.25, .031, .022], p.iron, .004);
  s.block([0, .407, .77], [.25, .033, .022], p.iron, .004);
  s.block([0, .761, .72], [.44, .08, .112], p.pale, .02);
}

function towerBase(): Carving[] {
  const s = new Carving();
  squareWall(s);
  for (const x of [-.54, .54]) for (const z of [-.54, .54]) {
    s.block([x, 1.287, z], [.16, .57, .16], p.wood, .016);
    s.block([x, 1.12, z], [.175, .064, .177], p.iron, .01);
  }
  for (const z of [-.56, .56]) {
    s.plank([-.51, 1.04, z], [.53, 1.53, z], .087, p.honey);
    s.plank([.51, 1.04, z], [-.53, 1.53, z], .079, p.wood);
  }
  for (const x of [-.56, .56]) {
    s.plank([x, 1.03, -.50], [x, 1.51, .50], .078, p.honey);
    s.plank([x, 1.03, .50], [x, 1.51, -.50], .075, p.wood);
  }
  s.block([0, 1.563, 0], [1.62, .17, 1.62], p.heartwood, .049);
  for (let i = 0; i < 6; i++) s.block([-.626 + i * .25, 1.664, 0], [.239, .07, 1.52], i % 2 ? p.honey : p.wood, .012);
  for (const x of [-.68, .68]) for (const z of [-.68, .68]) {
    s.block([x, 1.818, z], [.16, .40, .16], p.wood, .018);
    s.column(x, z, [[1.99, .111, .111], [2.077, .024, .024]], 4, p.endGrain, Math.PI / 4);
  }
  for (const i of [-1, 1]) {
    s.block([0, 1.83, i * .70], [1.35, .133, .071], p.honey, .014);
    s.block([i * .70, 1.83, 0], [.071, .133, 1.35], p.honey, .014);
  }
  // A rope-bound ladder and a cream signal flag distinguish the unupgraded frame.
  for (const x of [-.36, -.095]) s.plank([x, .18, .90], [x, 1.70, .763], .049, p.honey);
  for (let i = 0; i < 7; i++) s.plank([-.365, .30 + i * .194, .892 - i * .017], [-.09, .30 + i * .194, .892 - i * .017], .041, p.endGrain);
  pennant(s, [-.52, 1.76, -.51], .76, .47, p.goldLight);
  return [s];
}

function blueRoof(s: Carving): void {
  const colors = [p.blueDark, p.blue, p.blueLight, p.blue, p.blueLight];
  const corners = (radius: number, y: number): Point[] => [[-radius, y, -radius], [radius, y, -radius], [radius, y, radius], [-radius, y, radius]];
  for (let i = 0; i < 5; i++) {
    const wide = .90 - i * .151, narrow = wide - .150, y = 1.817 + i * .122;
    s.loft([corners(wide, y), corners(wide, y + .041)], i === 0 ? p.heartwood : p.blueDark);
    s.loft([corners(wide, y + .04), corners(narrow, y + .157)], colors[i]);
    // Handful of separated shingle seams across each steep face.
    const count = 5 - i;
    for (let seam = 1; seam < count; seam++) {
      const k = -1 + 2 * seam / count;
      s.plank([wide * k, y + .052, wide + .003], [narrow * k, y + .157, narrow + .003], .012, p.blueDark);
      s.plank([wide + .003, y + .052, wide * k], [narrow + .003, y + .157, narrow * k], .012, p.blueDark);
    }
  }
  s.block([0, 2.461, 0], [.315, .07, .315], p.gold, .024);
}

function towerArrow(): Carving[] {
  const s = new Carving();
  squareWall(s);
  s.block([0, 1.09, 0], [1.55, .14, 1.55], p.heartwood, .035);
  s.block([0, 1.183, 0], [1.48, .065, 1.48], p.honey, .013);
  s.block([0, 1.48, 0], [1.07, .55, 1.07], p.mortar, .045);
  for (let side = 0; side < 4; side++) {
    const a = side * Math.PI / 2;
    const out = (u: number, y: number, v: number): Point => [u * Math.cos(a) + v * Math.sin(a), y, v * Math.cos(a) - u * Math.sin(a)];
    for (const x of [-.485, .485]) s.block(out(x, 1.49, .52), [.13, .62, .14], p.wood, .016, a);
    s.block(out(0, 1.47, .541), [.25, .355, .039], p.tar, .015, a);
    s.block(out(0, 1.495, .553), [.38, .065, .043], p.tar, .006, a);
    s.block(out(0, 1.29, .574), [.37, .078, .095], p.stone, .015, a);
  }
  s.block([0, 1.765, 0], [1.61, .136, 1.61], p.honey, .033);
  blueRoof(s);
  pennant(s, [0, 2.48, 0], .375, .37, p.blueLight);
  const z = .745;
  s.cloth([[.19, .906, z], [.45, .906, z], [.45, .59, z + .01], [.322, .505, z + .018], [.19, .59, z + .01]], p.blue, [0, 0, 1]);
  s.face([[.32, .80, z + .014], [.379, .703, z + .022], [.32, .624, z + .025], [.264, .703, z + .022]], p.goldLight, [0, 0, 1]);
  return [s];
}

function towerCannon(): Carving[] {
  const base = new Carving();
  squareWall(base);
  base.column(0, 0, [[1.02, .80, .80], [1.12, .83, .83], [1.19, .72, .72]], 8, p.iron, Math.PI / 8);
  base.column(0, 0, [[1.16, .72, .72], [1.245, .71, .71]], 8, p.brass, Math.PI / 8);
  const s = new Carving('turret',[0,1.44,0]);
  for (const x of [-.43, .43]) {
    s.block([x, 1.43, .03], [.217, .44, .92], p.heartwood, .046);
    s.plank([x, 1.34, -.38], [x, 1.71, .10], .132, p.honey);
    s.rod([x - .125, 1.49, 0], [x + .125, 1.49, 0], .230, .230, p.copper, 9);
    const sign = Math.sign(x);
    s.rod([x + sign * .12, 1.49, 0], [x + sign * .15, 1.49, 0], .112, .080, p.gold, 8);
  }
  const breech: Point = [0, 1.41, -.64], muzzle: Point = [0, 2.105, .88];
  const at = (t: number) => mix(breech, muzzle, t);
  s.rod(at(0), at(.18), .225, .371, p.iron, 11);
  s.rod(at(.13), at(.87), .34, .285, p.copper, 11);
  s.rod(at(.16), at(.23), .363, .369, p.gold, 11);
  s.rod(at(.46), at(.52), .336, .331, p.brass, 11);
  s.rod(at(.73), at(.78), .313, .316, p.gold, 11);
  s.rod(at(.84), at(.96), .296, .361, p.copperLight, 11);
  s.rod(at(.955), at(1.0), .362, .356, p.copper, 11);
  s.rod(at(1), at(1.004), .253, .251, p.tar, 11);
  s.rod(at(1.004), at(1.007), .148, .147, 0x1c2731, 10);
  for (const [x, y, z] of [[-.53, 1.25, -.50], [-.31, 1.25, -.52], [-.43, 1.41, -.51]])
    s.ellipsoid([x, y, z], [.112, .112, .112], p.iron, 6);
  return [base,s.localize()];
}

function crystal(s: Carving, x: number, y: number, z: number, width: number, height: number, color: number): void {
  const rings: Point[][] = [];
  for (const [e, r] of [[0, .12], [.31, 1], [.69, .80], [1, .022]]) {
    rings.push(Array.from({ length: 5 }, (_, i): Point => {
      const a = (i + .20) * TAU / 5;
      return [x + width * r * Math.cos(a) + e * width * .24, y + e * height, z + width * r * Math.sin(a)];
    }));
  }
  for (let j = 1; j < rings.length; j++) for (let i = 0; i < 5; i++) {
    const k = (i + 1) % 5;
    const face = [rings[j - 1][i], rings[j - 1][k], rings[j][k], rings[j][i]];
    const mid = average(face);
    s.face(face, tint(color, [1, .85, 1.18, .92, 1.31][i]), [mid[0] - x, .03, mid[2] - z], true);
  }
}

function towerArcane(): Carving[] {
  const s = new Carving();
  squareWall(s);
  s.column(0, 0, [[1, .76, .76], [1.095, .76, .76], [1.16, .61, .61]], 8, p.amethyst, Math.PI / 8);
  s.column(0, 0, [[1.14, .62, .62], [1.22, .65, .65], [1.26, .58, .58]], 8, p.gold, Math.PI / 8);
  s.column(0, 0, [[1.22, .55, .55], [1.41, .41, .41], [1.53, .33, .33]], 6, p.slate, Math.PI / 6);
  s.column(0, 0, [[1.48, .44, .44], [1.56, .44, .44], [1.62, .34, .34]], 6, p.brass, Math.PI / 6);
  for (let i = 0; i < 4; i++) {
    const angle = i * Math.PI / 2 + Math.PI / 4, x = Math.cos(angle), z = Math.sin(angle);
    s.rod([x * .53, 1.11, z * .53], [x * .61, 1.55, z * .61], .132, .110, p.slate, 5);
    s.rod([x * .61, 1.54, z * .61], [x * .46, 1.82, z * .46], .118, .027, p.gold, 5);
    crystal(s, x * .61, 1.37, z * .61, .105, .47, p.violet);
  }
  crystal(s, 0, 1.56, 0, .35, 1.17, p.lilac);
  s.cloth([[-.177, .906, .746], [.177, .906, .746], [.155, .54, .749], [0, .425, .751], [-.155, .54, .749]], p.amethyst, [0, 0, 1]);
  s.face([[0, .827, .753], [.075, .701, .753], [0, .576, .758], [-.075, .701, .753]], p.gold, [0, 0, 1]);
  return [s];
}

function boot(name: string, x: number, trousers: Paint, bootColor: Paint, size = 1): Carving {
  const leg = new Carving(name, [x*size, .38*size, 0]);
  leg.rod([0, -.004, 0], [0, -.214, 0], .098, .088, trousers, 5);
  leg.rod([0, -.16, 0], [0, -.309, 0], .092, .084, bootColor, 6);
  leg.block([0, -.317, .037], [.173, .119, .239], bootColor, .032);
  leg.rod([0, -.148, 0], [0, -.176, 0], .098, .098, p.honey, 6);
  return leg;
}

function builder(): Carving[] {
  const s = new Carving();
  s.column(0, 0, [[.34, .19, .147], [.41, .235, .159], [.65, .221, .159], [.692, .167, .13]], 7, p.blue);
  s.column(0, 0, [[.405, .242, .166], [.45, .247, .168]], 7, p.leather);
  s.block([0, .433, .159], [.086, .068, .027], p.gold, .009);
  s.ellipsoid([0, .811, .014], [.176, .186, .160], p.skinLight, 7);
  s.column(0, .067, [[.575, .053, .032], [.686, .145, .105], [.79, .155, .128]], 7, p.beard);
  s.ellipsoid([0, .802, .153], [.063, .059, .071], p.skin, 6);
  s.column(0, -.005, [[.88, .192, .174], [.921, .194, .174], [1.006, .154, .151], [1.058, .069, .085]], 7, p.blue, Math.PI / 7);
  s.column(0, -.005, [[.878, .197, .18], [.913, .199, .18]], 7, p.honey, Math.PI / 7);
  for (const sign of [-1, 1]) {
    s.ellipsoid([sign * .065, .846, .147], [.028, .018, .023], p.tar, 5);
    s.plank([sign * .035, .865, .167], [sign * .118, .877, .133], .022, p.beard, .026);
    s.ellipsoid([sign * .060, .758, .179], [.071, .031, .032], p.honey, 6);
    s.ellipsoid([sign * .156, .803, 0], [.039, .055, .041], p.skin, 5);
    s.ellipsoid([sign * .207, .618, 0], [.111, .101, .117], p.blueLight, 6);
    s.rod([sign * .208, .626, 0], [sign * .277, .482, .052], .089, .066, p.blue, 6);
  }
  s.rod([-.279, .489, .047], [-.267, .442, .131], .069, .059, p.skin, 6);
  s.ellipsoid([-.267, .448, .144], [.075, .071, .071], p.skinLight, 6);
  s.rod([.272, .505, .066], [.29, .578, .183], .07, .065, p.leather, 6);
  s.ellipsoid([.293, .581, .198], [.076, .075, .066], p.skinLight, 6);
  s.rod([.286, .449, .119], [.319, .803, .308], .027, .025, p.honey, 6);
  s.block([.319, .788, .296], [.241, .109, .133], p.steel, .025, .16);
  s.block([-.175, .414, .069], [.113, .126, .095], p.wood, .02);
  s.block([0, .538, -.166], [.252, .251, .132], p.leather, .031);
  s.plank([-.124, .671, -.165], [.121, .441, -.199], .038, p.endGrain);
  return [s, boot('left-leg', -.104, p.slate, p.leather), boot('right-leg', .104, p.slate, p.leather)];
}

function wisp(): Carving[] {
  const s = new Carving('spirit');
  s.ellipsoid([0, .62, 0], [.235, .275, .220], p.ice, 7, true);
  s.ellipsoid([-.044, .661, .109], [.147, .180, .139], p.frost, 6, true);
  const tail: Point[] = [[.018, .46, 0], [-.113, .318, -.064], [-.070, .208, -.135], [.079, .146, -.103], [.153, .185, -.064]];
  for (let i = 1; i < tail.length; i++) s.rod(tail[i - 1], tail[i], .091 * (1 - (i - 1) / 5), .077 * (1 - i / 5), i % 2 ? p.teal : p.ice, 5, true);
  for (const k of [-1, 1]) {
    s.rod([k * .111, .70, -.021], [k * .209, .822, -.037], .053, .035, p.ice, 5, true);
    s.rod([k * .209, .822, -.037], [k * .249, .942, .018], .034, .005, p.frost, 5, true);
  }
  const motes = new Carving('motes', [0, .62, 0]);
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5, x = Math.cos(a), z = Math.sin(a), r = i % 2 ? .37 : .32;
    motes.ellipsoid([r * x, .12 * Math.sin(a * 2), r * z], [.035, .055, .031], i % 2 ? p.frost : p.ice, 5, true);
    motes.rod([r * x, .12 * Math.sin(a * 2), r * z], [r * x + z * .097, .12 * Math.sin(a * 2) - .02, r * z - x * .097], .025, .003, p.teal, 4, true);
  }
  return [s, motes];
}

function clockwerk(): Carving[] {
  const s = new Carving();
  s.ellipsoid([0, .516, 0], [.253, .251, .207], p.copper, 8);
  s.column(0, 0, [[.415, .225, .181], [.46, .248, .193]], 8, p.iron);
  s.ellipsoid([0, .79, 0], [.221, .174, .176], p.honey, 8);
  s.block([0, .787, .146], [.339, .090, .08], p.iron, .025);
  for (const sign of [-1, 1]) {
    s.ellipsoid([sign * .089, .796, .192], [.045, .045, .023], p.ember, 6, true);
    s.rod([sign * .21, .58, 0], [sign * .306, .535, 0], .097, .085, p.iron, 6);
    s.rod([sign * .304, .537, 0], [sign * .319, .399, .08], .083, .068, p.copperLight, 6);
    s.block([sign * .322, .381, .092], [.132, .128, .131], p.iron, .026);
  }
  s.rod([-.127, .774, -.128], [-.151, 1.035, -.151], .06, .054, p.iron, 6);
  s.rod([-.151, 1.01, -.151], [-.16, 1.064, -.155], .079, .079, p.copperLight, 6);
  s.rod([0, .563, .163], [0, .563, .209], .100, .100, p.brass, 8);
  s.rod([0, .563, .208], [0, .563, .216], .077, .077, p.pale, 8);
  s.plank([0, .565, .222], [.047, .596, .222], .016, p.iron);
  return [s, boot('left-leg', -.139, p.slate, p.iron), boot('right-leg', .139, p.slate, p.iron)];
}

function acolyte(): Carving[] {
  const s = new Carving();
  s.column(0, 0, [[.04, .259, .213], [.086, .272, .209], [.403, .181, .143], [.673, .177, .148], [.711, .133, .118]], 7, p.amethyst, Math.PI / 7);
  s.column(0, 0, [[.088, .267, .210], [.127, .257, .205]], 7, p.brass, Math.PI / 7);
  s.column(0, 0, [[.497, .177, .147], [.551, .179, .149]], 7, p.gold, Math.PI / 7);
  s.ellipsoid([0, .806, 0], [.164, .194, .149], p.violet, 7);
  s.ellipsoid([0, .794, .063], [.124, .124, .114], p.tar, 6);
  s.column(0, -.017, [[.87, .170, .153], [.972, .122, .114], [1.037, .012, .016]], 6, p.amethyst);
  for (const k of [-1, 1]) {
    s.rod([k * .15, .643, .02], [k * .231, .478, .081], .101, .078, p.violet, 6);
    s.ellipsoid([k * .237, .477, .103], [.052, .056, .061], p.skin, 5);
    s.ellipsoid([k * .041, .815, .161], [.020, .013, .013], p.ice, 5, true);
  }
  s.cloth([[-.044, .669, .159], [.044, .669, .159], [.069, .108, .213], [0, .063, .219], [-.069, .108, .213]], p.wine, [0, 0, 1]);
  s.rod([.26, .043, .096], [.302, .968, .128], .029, .023, p.wood, 6);
  crystal(s, .30, .866, .13, .062, .221, p.lilac);
  s.rod([.30, .88, .125], [.306, .902, .131], .078, .068, p.gold, 6);
  return [s];
}

function militia(): Carving[] {
  const s = new Carving();
  s.column(0, 0, [[.35, .178, .145], [.413, .19, .15], [.63, .218, .157], [.707, .146, .124]], 6, p.wine, Math.PI / 6);
  s.column(0, 0, [[.409, .201, .153], [.462, .199, .154]], 6, p.leather, Math.PI / 6);
  s.plank([-.15, .648, .115], [.103, .442, .148], .049, p.honey);
  s.ellipsoid([0, .811, .014], [.151, .151, .133], p.skin, 7);
  s.column(0, 0, [[.851, .163, .156], [.881, .186, .168], [.964, .141, .139], [1.016, .033, .044]], 7, p.steel, Math.PI / 7);
  s.column(0, 0, [[.845, .174, .155], [.875, .186, .164]], 7, p.iron, Math.PI / 7);
  s.block([0, .818, .175], [.033, .119, .028], p.brightSteel, .008);
  for (const k of [-1, 1]) {
    s.ellipsoid([k * .060, .826, .142], [.023, .014, .016], p.tar, 5);
    s.ellipsoid([k * .045, .754, .137], [.056, .020, .022], p.heartwood, 5);
    s.ellipsoid([k * .189, .631, .008], [.087, .096, .106], p.slate, 6);
    s.rod([k * .192, .621, 0], [k * .271, .48, .071], .073, .055, p.leather, 6);
    s.ellipsoid([k * .269, .493, .081], [.058, .063, .062], p.skinLight, 6);
  }
  s.rod([.27, .057, .081], [.321, .969, .128], .023, .022, p.wood, 6);
  s.rod([.322, .947, .129], [.333, 1.113, .140], .052, .002, p.brightSteel, 4);
  const front: Point[] = [[-.413, .676, .117], [-.194, .690, .145], [-.161, .517, .151], [-.249, .323, .141], [-.392, .444, .118]];
  s.cloth(front, p.gold, [0, 0, 1]);
  s.cloth(front.map(v => add(mix([-.28, .523, .141], v, .84), [0, 0, .01])), p.wine, [0, 0, 1]);
  s.rod([-.278, .527, .139], [-.28, .537, .180], .052, .034, p.brightSteel, 6);
  return [s, boot('left-leg', -.093, p.slate, p.leather), boot('right-leg', .093, p.slate, p.leather)];
}

function windRider(): Carving[] {
  const s = new Carving();
  s.ellipsoid([0, .514, -.015], [.174, .176, .343], 0x7e9b91, 7);
  s.rod([0, .508, .161], [0, .676, .370], .141, .115, 0x93aa92, 7);
  s.ellipsoid([0, .719, .392], [.122, .122, .159], 0xa1b39a, 6);
  s.rod([0, .698, .487], [0, .661, .620], .089, .015, p.honey, 5);
  s.rod([0, .504, -.269], [.046, .438, -.514], .108, .061, 0x738f82, 6);
  s.rod([.046, .438, -.514], [.133, .492, -.697], .060, .019, p.blueDark, 6);
  for (const k of [-1, 1]) {
    s.rod([k * .091, .761, .344], [k * .158, .857, .249], .049, .004, p.goldLight, 5);
    s.rod([k * .105, .435, .052], [k * .114, .280, -.029], .063, .041, p.brass, 6);
    s.rod([k * .114, .285, -.025], [k * .121, .268, .076], .040, .008, p.goldLight, 5);
    s.ellipsoid([k * .105, .738, .457], [.023, .017, .027], p.ember, 5, true);
  }
  s.ellipsoid([0, .676, -.048], [.136, .071, .148], p.leather, 6);
  s.ellipsoid([0, .755, -.05], [.095, .101, .091], p.wine, 5);
  s.ellipsoid([0, .879, -.040], [.073, .082, .067], p.skin, 6);
  s.column(0, -.04, [[.894, .083, .075], [.956, .071, .063], [.983, .025, .025]], 6, p.steel);
  const wings: Carving[] = [];
  for (const sign of [-1, 1]) {
    const wing = new Carving(sign < 0 ? 'left-wing' : 'right-wing', [sign * .117, .57, .07]);
    const point = (x: number, y: number, z: number): Point => [sign * x, y, z];
    const shoulder = point(0, 0, 0), wrist = point(.49, .226, .10), tip = point(.951, .08, -.186);
    const primary = point(.79, .021, -.359), secondary = point(.52, -.015, -.371), inner = point(.27, -.033, -.293), root = point(.02, -.023, -.159);
    wing.cloth([shoulder, wrist, inner, root], 0x618c90, [0, 1, 0]);
    wing.cloth([wrist, secondary, inner], 0x4f7881, [0, 1, 0]);
    wing.cloth([wrist, primary, secondary], 0x80a69c, [0, 1, 0]);
    wing.cloth([wrist, tip, primary], 0xa9bb9d, [0, 1, 0]);
    wing.rod(shoulder, wrist, .061, .044, p.blueDark, 5);
    wing.rod(wrist, tip, .042, .004, p.slate, 5);
    for (const t of [primary, secondary, inner]) wing.rod(wrist, t, .023, .003, p.blueDark, 4);
    wing.rod(wrist, point(.55, .258, .167), .026, .002, p.goldLight, 4);
    wings.push(wing);
  }
  return [s, ...wings];
}

function ship(): Carving[] {
  const s = new Carving();
  // Hull sections rise toward the carved stems. Each broad strake is a separate
  // surface, so the plank edges and the curling silhouette hold up from above.
  const hull = [
    [-2.68, .028, .70], [-2.40, .50, .39], [-1.89, .85, .16], [-1.09, 1.07, .035],
    [0, 1.12, 0], [.94, 1.07, .03], [1.80, .88, .16], [2.37, .50, .39], [2.72, .027, .76],
  ];
  const levels = [[.025, .19], [.205, .57], [.425, .82], [.639, .955], [.798, 1]];
  const hullPoint = (i: number, j: number, side: number): Point => {
    const [z, w, lift] = hull[i], [y, f] = levels[j];
    return [side * w * f, y + lift * (.66 + .34 * f), z];
  };
  const timbers = [p.heartwood, 0x7f5339, 0xa97648, 0xb88a52];
  for (let i = 1; i < hull.length; i++) {
    for (const side of [-1, 1]) {
      for (let j = 1; j < levels.length; j++) {
        s.face([hullPoint(i - 1, j - 1, side), hullPoint(i, j - 1, side), hullPoint(i, j, side), hullPoint(i - 1, j, side)], timbers[j - 1], [side, .02, 0]);
      }
      s.rod(hullPoint(i - 1, 4, side), hullPoint(i, 4, side), .048, .049, p.goldLight, 5);
      s.rod(hullPoint(i - 1, 2, side), hullPoint(i, 2, side), .022, .022, p.heartwood, 4);
    }
    const deckAt = (station: number, direction: number): Point => [direction * hull[station][1] * .975, .721 + hull[station][2], hull[station][0]];
    s.face([deckAt(i - 1, -1), deckAt(i - 1, 1), deckAt(i, 1), deckAt(i, -1)], i % 2 ? p.wood : p.honey, [0, 1, 0]);
    s.plank(deckAt(i, -1), deckAt(i, 1), .045, p.heartwood);
    s.face([hullPoint(i - 1, 0, -1), hullPoint(i - 1, 0, 1), hullPoint(i, 0, 1), hullPoint(i, 0, -1)], p.tar, [0, -1, 0]);
  }
  for (const side of [-1, 1]) {
    for (const [i, z] of [-1.56, -.90, -.24, .44, 1.10].entries()) {
      const x = side * (1.115 - Math.abs(z) * .12);
      const y = .624 + Math.abs(z) * .055;
      s.rod([x - side * .03, y, z], [x + side * .082, y, z], .229, .227, p.gold, 10);
      s.rod([x + side * .082, y, z], [x + side * .089, y, z], .193, .192, i % 2 ? p.blue : p.blueDark, 10);
      s.plank([x + side * .101, y - .157, z - .073], [x + side * .101, y + .157, z + .073], .047, p.goldLight, .017);
      s.rod([x + side * .095, y, z], [x + side * .142, y, z], .074, .046, p.brightSteel, 8);
    }
    s.plank([side * 1.075, .748, -.648], [side * 1.305, .275, -1.542], .054, p.endGrain, .056);
    s.plank([side * 1.277, .333, -1.429], [side * 1.361, .169, -1.719], .139, p.honey, .045);
  }
  // Raised prow and stern. The split dragon head gives the bow a recognizable profile.
  s.rod([0, 1.40, 2.60], [0, 1.76, 2.75], .145, .105, p.wood, 6);
  s.rod([0, 1.73, 2.72], [0, 1.85, 2.57], .114, .074, p.honey, 6);
  s.rod([0, 1.83, 2.59], [0, 1.806, 2.45], .072, .029, p.goldLight, 5);
  for (const side of [-1, 1]) s.rod([side * .045, 1.79, 2.66], [side * .123, 1.928, 2.72], .045, .007, p.gold, 5);
  s.rod([0, 1.34, -2.58], [0, 1.59, -2.68], .124, .070, p.honey, 6);
  s.rod([0, 1.56, -2.66], [0, 1.641, -2.53], .076, .044, p.gold, 5);
  for (const z of [-1.62, -1.10, .55, 1.06]) {
    const width = 1.46 - .13 * Math.abs(z);
    s.block([0, .818 + .033 * Math.abs(z), z], [width, .135, .206], p.heartwood, .032);
    s.block([0, .894 + .033 * Math.abs(z), z], [width + .042, .061, .235], p.endGrain, .017);
  }
  s.block([.49, .977, -1.58], [.40, .348, .405], p.wood, .026);
  for (const x of [.36, .62]) s.block([x, .981, -1.58], [.047, .368, .411], p.iron, .012);
  s.rod([0, .748, -.22], [0, 3.41, -.24], .114, .069, p.wood, 9);
  s.rod([0, .774, -.22], [0, .972, -.221], .164, .145, p.iron, 8);
  s.rod([-1.12, 3.05, -.407], [1.12, 3.06, -.064], .062, .061, p.honey, 7);
  const sailPoint = (u: number, v: number): Point => [
    u * (.83 + .19 * v), 1.65 + 1.408 * v - .104 * (1 - u * u) * (1 - v),
    -.207 + u * .151 + .399 * (1 - u * u) * Math.sin(Math.PI * (.12 + .78 * v)),
  ];
  const stripes = [p.blue, p.snow, p.blueLight, p.blueDark, p.blueLight, p.snow, p.blue];
  for (let col = 0; col < 7; col++)for (let row = 0; row < 3; row++) {
    const u0 = 2 * col / 7 - 1, u1 = 2 * (col + 1) / 7 - 1, v0 = row / 3, v1 = (row + 1) / 3;
    s.cloth([sailPoint(u0, v0), sailPoint(u1, v0), sailPoint(u1, v1), sailPoint(u0, v1)], stripes[col], [0, 0, 1]);
  }
  for (const side of [-1, 1]) {
    s.rod(sailPoint(side, 0), [side * .98, .84, .76], .015, .022, p.endGrain, 4);
    s.rod([0, 3.28, -.235], [side * .85, .84, -1.57], .017, .022, p.heartwood, 4);
  }
  s.rod([0, 3.36, -.23], [0, 1.35, 2.48], .020, .024, p.heartwood, 4);
  s.rod([0, 3.34, -.23], [0, 1.32, -2.47], .019, .025, p.heartwood, 4);
  pennant(s, [0, 3.24, -.234], .333, .53, p.gold);
  return [s];
}

function horns(s: Carving, y: number, width: number, height: number, pigment: Paint) {
  for (const sign of [-1,1]) {
    const elbow: Point = [sign*width*1.48,y+height*.42,-.11];
    s.rod([sign*width*.66,y,0],elbow,width*.38,width*.23,pigment);
    s.rod(elbow,[sign*width*1.1,y+height,-.19],width*.24,.005,pigment);
  }
}

function wings(y: number, span: number, pigment: Paint, membrane: Paint, size = 1, feathers: boolean | readonly [Paint, Paint] = false): Carving[] {
  return [-1,1].map(side => {
    const shoulder: Point = [side*.16,y,0], wrist: Point = [side*span*.53,y+.39,.20];
    const s = new Carving(side<0 ? 'left-wing' : 'right-wing',scale(shoulder,size));
    const tips: Point[] = [[side*span,y+.22,-.03],[side*span*.76,y+.03,-.43],[side*span*.47,y-.05,-.53],[side*.12,y-.04,-.34]];
    s.rod(shoulder,wrist,.078,.047,pigment);
    for (let i=0; i<tips.length-1; i++) {
      s.cloth([wrist,tips[i],tips[i+1]],tint(membrane,1-i*.09),[0,1,0]);
      s.rod(wrist,tips[i],.034,.004,pigment,5);
    }
    s.cloth([shoulder,wrist,tips[3]],membrane,[0,1,0]);
    if (feathers) for (let i=0;i<4;i++) {
      const colors = feathers === true ? [0xd35436,p.ember] : feathers;
      s.rod([side*(.23+i*.15),y+.04+i*.07,.01],[side*(.48+i*.24),y-.15+i*.06,-.46],.118,.007,colors[i%2],5);
    }
    return s.localize(shoulder);
  });
}

function engineBody(s: Carving, pigment: Paint, heavy: boolean) {
  for (const sign of [-1,1]) {
    s.block([sign*.54,.36,0],[.32,.46,1.58],p.iron,.12);
    for (const z of [-.51,-.17,.17,.51]) s.rod([sign*.69,.36,z],[sign*.74,.36,z],.18,.17,p.brass,8);
  }
  s.block([0,.65,0],[1.19,.53,1.53],pigment,.13);
  s.column(0,.09,[[.88,.55,.49],[1.14,.46,.40],[1.28,.29,.25]],8,p.steel);
  for (const x of heavy ? [-.21,.21] : [0]) {
    s.rod([x,1.08,.12],[x,1.42,1],.15,.12,p.iron);
    s.rod([x,1.39,.92],[x,1.46,1.09],.17,.17,p.copper);
  }
  pennant(s,[-.31,.95,-.51],.69,.36,pigment);
}

function elementalTower(kind: TowerId): Carving[] {
  const s = new Carving();
  const parts = [s];
  if (kind === 'siege-engine') { engineBody(s,p.blue,true); return [s]; }
  if (kind === 'knight') {
    s.ellipsoid([0,.82,0],[.40,.38,.72],p.heartwood);
    for (const x of [-.22,.22]) for (const z of [-.40,.40]) s.rod([x,.75,z],[x,.05,z+.09],.11,.075,p.leather);
    s.rod([0,.91,.37],[0,1.41,.52],.24,.15,p.wood);
    s.ellipsoid([0,1.43,.64],[.17,.17,.30],p.steel);
    s.ellipsoid([0,1.39,-.13],[.26,.37,.22],p.blue);
    s.ellipsoid([0,1.85,-.15],[.19,.22,.18],p.brightSteel);
    s.rod([.33,.83,-.57],[.33,2.04,.92],.048,.022,p.honey);
    s.rod([.33,2.04,.92],[.33,2.26,1.19],.075,.001,p.brightSteel);
    s.ellipsoid([-.28,1.38,.02],[.072,.32,.24],p.gold);
    return [s];
  }
  squareWall(s);
  s.column(0,0,[[1,.71,.71],[1.14,.75,.75],[1.25,.56,.56]],8,p.brass,Math.PI/8);
  switch (kind) {
    case 'phoenix-egg':
      for (let i=0;i<7;i++) {
        const x=Math.cos(i*TAU/7), z=Math.sin(i*TAU/7);
        s.rod([x*.64,1.13,z*.64],[x*.46,1.59,z*.46],.13,.04,p.copper,5);
      }
      s.column(0,0,[[1.29,.26,.26],[1.47,.47,.47],[1.86,.46,.46],[2.24,.25,.25],[2.39,.06,.06]],9,p.ember,0,true);
      break;
    case 'juvenile-phoenix':
      s.ellipsoid([0,1.97,0],[.26,.34,.38],0xf38c38,8,true);
      s.ellipsoid([0,2.31,.31],[.19,.20,.22],p.goldLight,6,true);
      s.rod([0,2.33,.42],[0,2.26,.65],.10,.004,p.brass);
      parts.push(...wings(2.08,1.19,p.goldLight,0xf36b37,1,true));
      for (const side of [-1,1]) {
        s.ellipsoid([side*.15,2.34,.43],[.037,.034,.035],p.tar,5);
      }
      for (const i of [-1,0,1]) s.rod([i*.10,1.97,-.18],[i*.31,1.43,-.91],.12,.007,p.ember,5,true);
      break;
    case 'venom': case 'lightning':
      s.block([0,1.54,0],[.83,.62,.81],p.heartwood,.08);
      for (const sign of [-1,1]) {
        s.rod([sign*.18,1.66,-.40],[sign*.63,2.15,.16],.12,.034,p.brass);
        s.rod([sign*.63,2.15,.16],[sign*.12,2.02,.37],.041,.024,p.brightSteel);
      }
      if (kind === 'venom') {
        s.rod([0,1.85,-.5],[0,2.15,.88],.12,.014,p.steel);
        for (const x of [-.49,.49]) s.ellipsoid([x,1.60,-.23],[.19,.36,.19],0x80b443,7,true);
      } else for (const x of [-.37,0,.37]) crystal(s,x,1.72,0,.19,x? .57:.98,0x7adffc);
      break;
    case 'fire': case 'frost': case 'flame': {
      const pigment = kind === 'frost' ? p.ice : kind === 'fire' ? p.ember : 0xff6335;
      const height = kind === 'flame' ? 2.18 : 1.62;
      s.column(0,0,[[1.2,.40,.40],[height,.32,.32],[height+.13,.52,.52]],8,p.iron);
      for (const sign of [-1,1]) s.rod([sign*.35,1.17,0],[sign*.57,height+.36,0],.14,.04,p.copper);
      if (kind === 'fire') s.rod([0,height,-.42],[0,height+.30,.66],.31,.23,p.copperLight);
      crystal(s,0,height+.06,kind === 'fire' ? .5 : 0,.30,.67,pigment);
      if (kind === 'flame') for (const x of [-.26,.24]) crystal(s,x,height+.13,.11,.14,.71,p.goldLight);
      break;
    }
    case 'darkness': case 'corruption': case 'cold': case 'dalaran-guard': {
      const pigment = {darkness:0x8551b5,corruption:0xa0d444,cold:0x99eaf5,'dalaran-guard':0xb58cfa}[kind];
      const height = kind === 'dalaran-guard' ? 2.54 : 1.80;
      s.column(0,0,[[1.20,.50,.50],[1.38,.37,.37],[height,.25,.25],[height+.12,.42,.42]],kind === 'cold' ? 5 : 8,p.slate);
      const n = kind === 'darkness' ? 5 : kind === 'cold' ? 3 : 4;
      for (let i=0;i<n;i++) {
        const x=Math.cos(i*TAU/n), z=Math.sin(i*TAU/n);
        s.rod([x*.40,1.26,z*.40],[x*.58,height+.25,z*.58],.10,.055,p.brass,5);
        crystal(s,x*.58,height+.17,z*.58,.15,.41,pigment);
      }
      if (kind === 'corruption' || kind === 'darkness') s.ellipsoid([0,height+.45,0],[.34,.39,.34],pigment,8,true);
      else crystal(s,0,height,0,.32,.95,pigment);
      break;
    }
    case 'death':
      s.column(0,0,[[1.22,.58,.51],[1.76,.43,.42],[1.96,.56,.49]],8,p.iron);
      s.ellipsoid([0,2.10,0],[.46,.45,.39],p.pale);
      horns(s,2.23,.38,.47,p.gold);
      for (const x of [-.19,.19]) s.ellipsoid([x,2.18,.31],[.125,.091,.077],0x6ded89,6,true);
      for (const x of [-.22,0,.22]) s.rod([x,1.96,.27],[x,1.73,.28],.09,.055,p.pale,4);
      break;
    case 'boulder': case 'earth-fury':
      for (const x of [-.43,.43]) s.plank([x,1.18,-.35],[x,1.94,.17],.22,p.heartwood);
      if (kind === 'boulder') {
        s.plank([0,1.25,.54],[0,2.10,-.33],.30,p.honey);
        s.ellipsoid([0,2.15,-.21],[.47,.41,.43],p.slate,6);
      } else {
        for (const x of [-.44,0,.44]) {
          s.column(x,0,[[1.25,.26,.31],[1.84,.34,.32],[x?2.22:2.63,.14,.19]],5,p.slate);
          crystal(s,x,1.55,.26,.14,x?.5:.84,p.ember);
        }
      }
      break;
  }
  return parts;
}

type Body = 'brute' | 'caster' | 'beast' | 'lizard' | 'golem' | 'tank' | 'dragon' | 'demon' | 'crab' | 'nymph' | 'hunter' | 'spirit';
function creature(body: Body, skin: Paint, trim: Paint, size = 1): Carving[] {
  const s = new Carving();
  const parts = [s];
  if (body === 'tank') engineBody(s,skin,size > 1);
  else if (body === 'dragon' || body === 'lizard' || body === 'beast' || body === 'crab' || body === 'nymph') {
    s.ellipsoid([0,.50,0],[.35,.30,.57],skin);
    for (const side of [-1,1]) for (const z of [-.32,.31]) {
      const hip: Point = [side*.26,.47,z];
      const leg = new Carving((z>0 ? 'fore-' : 'hind-')+(side<0 ? 'left' : 'right'),scale(hip,size));
      leg.rod(hip,[side*.41,.17,z-.05],.11,.07,skin);
      leg.rod([side*.41,.17,z-.05],[side*.41,.06,z+.12],.071,.036,trim);
      parts.push(leg.localize(hip));
    }
    s.rod([0,.51,.34],[0,.88,.49],.19,.13,skin);
    s.ellipsoid([0,.93,.58],[.19,.19,.24],skin);
    if (body === 'dragon') { parts.push(...wings(.68,1.16,trim,skin,size)); horns(s,.97,.16,.22,trim); }
    if (body === 'nymph') { s.ellipsoid([0,1.12,.42],[.2,.31,.17],trim); s.ellipsoid([0,1.50,.45],[.15,.16,.15],skin); }
    if (body === 'lizard' || body === 'dragon') {
      s.rod([0,.49,-.40],[.09,.35,-.93],.17,.07,skin);
      s.rod([.09,.35,-.93],[.18,.48,-1.19],.071,.003,trim);
      for (let i=0;i<4;i++) s.rod([0,.69,.2-i*.2],[0,.91-i*.03,.11-i*.2],.09,.003,trim,4);
    }
    if (body === 'crab') for (const sign of [-1,1]) {
      s.rod([sign*.29,.53,.23],[sign*.66,.59,.57],.11,.105,skin);
      s.ellipsoid([sign*.68,.61,.62],[.23,.12,.24],trim);
      s.rod([sign*.77,.62,.71],[sign*.70,.66,.95],.095,.007,skin);
    }
    if (body === 'beast') for (const x of [-.14,.14]) s.ellipsoid([x,1.12,.53],[.08,.095,.06],trim);
  } else {
    const bulk = body === 'golem' || body === 'brute' || body === 'demon' ? .40 : .25;
    s.ellipsoid([0,.89,0],[bulk,.43,.22],skin,body === 'golem' ? 5 : 8);
    s.ellipsoid([0,1.40,.025],[bulk*.56,.23,.19],skin,7);
    if (['brute','golem','demon','hunter'].includes(body)) {
      s.ellipsoid([0,.58,0],[bulk*.75,.18,.19],trim,7);
      for (const side of [-1,1]) s.rod([side*.14,.57,0],[side*.14,.33,0],.125,.09,skin,6);
    }
    for (const side of [-1,1]) {
      s.ellipsoid([side*bulk,.99,0],[bulk*.54,.23,.21],trim,6);
      s.rod([side*bulk,1.02,0],[side*(bulk+.11),.58,.12],.14,.095,skin);
      s.ellipsoid([side*.083,1.43,.20],[.043,.032,.022],p.goldLight,5,true);
    }
    if (body === 'caster' || body === 'spirit') {
      s.column(0,0,[[.07,.34,.29],[.49,.29,.21],[.80,.18,.17]],7,trim);
      s.rod([.49,.08,.14],[.49,1.66,.14],.045,.035,p.heartwood);
      crystal(s,.49,1.60,.14,.11,.28,skin);
    }
    if (body === 'hunter') s.rod([.48,.20,.27],[.48,1.55,.38],.050,.01,trim);
    if (body === 'demon' || body === 'brute') horns(s,1.48,bulk*.54,body==='demon'?.35:.17,trim);
    if (body === 'demon') {
      s.rod([0,.69,-.14],[.19,.41,-.66],.11,.047,skin);
      for (const side of [-1,1]) s.rod([side*.37,1.16,0],[side*.58,1.47,-.08],.09,.006,trim,5);
    }
  }
  if (['brute','golem','demon','hunter'].includes(body)) parts.push(boot('left-leg',-.14,skin,trim,size),boot('right-leg',.14,skin,trim,size));
  for (const part of parts) for (const surface of [part.solid,part.light]) {
    for (let i=0;i<surface.positions.length;i++) surface.positions[i] *= size;
  }
  return parts;
}

function orcWarrior(kind: OrcTowerId | 'orc-peon' | 'outland-rend', fel = false): Carving[] {
  const troll = kind === 'orc-headhunter' || kind === 'orc-berserker' || kind === 'orc-rokhan';
  const tauren = kind === 'orc-tauren' || kind === 'orc-chieftain';
  const skin = fel ? 0xb74937 : troll ? 0x568d86 : tauren ? 0x936345 : kind === 'orc-rexxar' ? 0xb99a76 : 0x72944d;
  const red = fel ? p.tar : 0xa44437, bone = 0xf0d8a0;
  const y = tauren ? 1.83 : troll ? 1.68 : 1.46;
  const w = tauren ? .56 : troll ? .32 : .43;
  const s = new Carving(), base = new Carving('footing');
  const parts = [s,boot('left-leg',-.16,p.leather,p.iron),boot('right-leg',.16,p.leather,p.iron)];
  if (kind !== 'orc-peon') {
    base.column(0,0,[[.01,.83,.75],[.12,.89,.81],[.19,.78,.71]],8,p.slate);
    base.column(0,0,[[.14,.77,.70],[.22,.74,.67]],8,p.heartwood);
    parts.push(base);
  }
  for (const side of [-1,1]) s.rod([side*.18,.34,0],[side*.19,.74,.01],.13,.15,p.leather);
  s.ellipsoid([0,y*.63,0],[w,.49,.27],skin,8);
  s.column(0,0,[[.67,w*.68,.22],[.75,w*.81,.25],[.82,w*.80,.24]],8,p.heartwood);
  s.cloth([[-.16,.79,.25],[.16,.79,.25],[.12,.45,.27],[-.05,.37,.28],[-.15,.50,.27]],red,[0,0,1]);
  s.rod([-.28,y*.8,.19],[.24,.79,.21],.073,.069,p.leather,5);
  s.ellipsoid([0,y,.07],[tauren?.34:.24,.26,tauren?.30:.23],skin);
  s.ellipsoid([0,y-.09,tauren?.30:.23],[tauren?.28:.20,.12,.15],tauren?p.heartwood:skin,7);
  for (const side of [-1,1]) {
    s.rod([side*.17,y+.04,.04],[side*.35,y+.16,-.05],.085,.008,skin,5);
    s.ellipsoid([side*.10,y+.035,.263],[.046,.024,.028],p.goldLight,5,true);
    s.rod([side*.13,y-.14,.32],[side*(troll?.24:.17),y+(troll?.16:.045),.35],.049,.004,bone,5);
    s.ellipsoid([side*w,y*.79,0],[.19,.18,.20],kind==='orc-peon'?skin:p.iron);
    s.rod([side*w,y*.78,0],[side*(w+.11),y*.54,.16],.14,.095,skin);
  }
  const hand: Point = [w+.10,y*.54,.16];
  const gear = new Carving('weapon-hand',hand);
  gear.ellipsoid(hand,[.12,.11,.13],skin);
  if (troll) {
    for (let i=0;i<4;i++) s.rod([0,y+.20,.12-i*.09],[0,y+.48-i*.035,.15-i*.11],.09,.008,red,5);
    const spear = (x:number,z:number) => {
      gear.rod([x,.24,z-.19],[x,1.94,z+.26],.045,.039,p.honey);
      gear.rod([x,1.89,z+.25],[x,2.33,z+.36],.105,.003,p.brightSteel,4);
      gear.rod([x,1.80,z+.22],[x,1.89,z+.25],.062,.062,red);
    };
    if (kind==='orc-rokhan') {
      s.ellipsoid([0,y+.01,.30],[.25,.31,.07],bone,6);
      for (const side of [-1,1]) s.ellipsoid([side*.10,y+.065,.367],[.067,.047,.018],p.teal,5,true);
      gear.rod([hand[0],.20,.10],[hand[0],2.16,.21],.06,.055,p.wood);
      gear.rod([hand[0],1.97,.21],[.82,2.25,.16],.075,.014,bone,5);
      crystal(gear,hand[0],2.12,.21,.14,.27,p.teal);
    } else {
      spear(hand[0],.17);
      if (kind==='orc-berserker') { spear(-w-.12,.09); s.block([0,y+.098,.246],[.44,.075,.065],red); }
    }
  } else if (tauren) {
    horns(s,y+.11,.41,.52,bone);
    s.ellipsoid([0,y+.18,-.12],[.31,.24,.29],p.heartwood);
    gear.column(hand[0],.16,[[.34,.12,.13],[.80,.15,.15],[1.22,.17,.18],[1.32,.32,.32],[2.16,.32,.32],[2.28,.25,.25]],6,p.honey);
    for (const h of [1.43,1.96]) gear.column(hand[0],.16,[[h,.33,.33],[h+.09,.33,.33]],6,kind==='orc-chieftain'?p.gold:red);
    if (kind==='orc-chieftain') {
      for (const x of [-.55,.55]) { s.rod([x,1.35,-.14],[x*1.25,2.18,-.25],.055,.045,p.wood); pennant(s,[x*1.25,2.16,-.25],.48,.29,red); }
      crystal(gear,hand[0],2.24,.16,.18,.38,p.ember);
    }
  } else if (kind==='outland-rend') {
    gear.rod(hand,[.64,1.10,.27],.057,.053,p.leather);
    gear.block([.64,1.10,.27],[.35,.08,.13],p.gold);
    gear.cloth([[.56,1.13,.28],[.76,1.13,.28],[1.00,2.15,.32],[.86,2.49,.32],[.80,2.06,.31]],p.brightSteel,[0,0,1]);
    s.column(0,-.11,[[1.59,.19,.18],[1.78,.14,.13],[1.97,.075,.065]],7,p.iron);
    pennant(s,[-.37,.73,-.28],1.55,.58,0x9b342b);
    for (const sign of [-1,1]) s.rod([sign*.43,1.30,0],[sign*.58,1.53,-.04],.09,.005,p.goldLight,5);
  } else if (kind==='orc-barrelmaster') {
    gear.column(hand[0],.24,[[.64,.25,.25],[.79,.32,.32],[1.15,.32,.32],[1.30,.24,.25]],8,p.honey);
    for (const h of [.78,1.12]) gear.column(hand[0],.24,[[h,.33,.33],[h+.07,.33,.33]],8,p.iron);
    s.rod([-.41,.90,.10],[-.64,2.0,-.13],.095,.018,p.brightSteel,4);
    s.column(0,0,[[y+.18,.13,.12],[y+.40,.08,.08]],6,p.tar);
  } else if (kind==='orc-thrall' || kind==='orc-peon') {
    gear.rod([hand[0],.42,.10],[hand[0],1.68,.28],.07,.064,p.honey);
    if (kind==='orc-thrall') {
      gear.block([hand[0],1.69,.28],[.60,.33,.34],p.slate,.065);
      gear.block([hand[0],1.69,.28],[.15,.36,.36],p.gold,.04);
      s.cloth([[-.42,1.22,-.16],[.42,1.22,-.16],[.47,.42,-.37],[-.45,.38,-.32]],red,[0,0,-1]);
      horns(s,y+.17,.24,.27,p.iron);
    } else {
      gear.rod([hand[0]-.29,1.59,.27],[hand[0]+.07,1.66,.27],.016,.10,p.steel,5);
      gear.rod([hand[0]+.07,1.66,.27],[hand[0]+.36,1.52,.26],.10,.012,p.steel,5);
      s.ellipsoid([0,.96,-.22],[.31,.34,.23],p.honey);
    }
  } else {
    for (const side of kind==='orc-rexxar' ? [-1,1] : [1]) {
      const x=side*hand[0];
      gear.rod([x,.49,.02],[x,1.57,.31],.058,.046,p.wood);
      gear.cloth([[x,1.37,.28],[x+side*.38,1.26,.30],[x+side*.48,1.57,.32],[x+side*.32,1.73,.33],[x,1.53,.31]],p.brightSteel,[0,0,1]);
    }
    if (kind==='orc-grunt') s.ellipsoid([-w-.07,1,.20],[.25,.34,.10],red,6);
    else s.ellipsoid([0,y+.16,-.02],[.30,.18,.28],0x594747);
  }
  parts.push(gear.localize());
  return parts;
}

function woodlandFooting(): Carving {
  const s = new Carving('footing');
  s.column(0,0,[[.015,.83,.77],[.11,.88,.82],[.19,.78,.72]],8,p.slate);
  s.column(0,0,[[.18,.79,.73],[.23,.74,.68]],8,0x6d8058);
  return s;
}

function mazingTower(): Carving[] {
  const s = new Carving();
  s.column(0,0,[[.08,.62,.62],[.31,.54,.54],[.42,.39,.39],[1.20,.31,.31]],8,p.pale);
  s.column(0,0,[[1.16,.32,.32],[1.24,.52,.52],[1.32,.49,.49]],8,p.brass);
  for (const x of [-.28,.28]) for (const z of [-.28,.28])
    s.rod([x,1.29,z],[x*.87,1.63,z*.87],.052,.042,p.heartwood,5);
  s.column(0,0,[[1.61,.64,.64],[1.72,.48,.48],[1.96,.28,.28],[2.19,.06,.06]],6,0x57816d);
  s.rod([0,2.13,0],[0,2.36,0],.09,.006,p.gold,6);
  return [s,woodlandFooting()];
}

function critterLegs(height: number, width: number, length: number, coat: Paint, hoof: Paint): Carving[] {
  const legs: Carving[] = [];
  for (const side of [-1,1]) for (const end of [-1,1]) {
    const hip: Point = [side*width,height,end*length];
    const leg = new Carving((end>0?'fore-':'hind-')+(side<0?'left':'right'),hip);
    leg.rod([0,0,0],[side*.035,-height*.49,-.05],.115,.077,coat);
    leg.rod([side*.035,-height*.49,-.05],[side*.04,-height+.14,.035],.078,.058,coat);
    leg.ellipsoid([side*.04,-height+.11,.06],[.086,.072,.105],hoof,6);
    legs.push(leg);
  }
  return legs;
}

function sheep(caller: boolean): Carving[] {
  const s = new Carving('animal');
  const wool = caller ? p.snow : 0x494459;
  const face = caller ? 0x8a7566 : 0x302c39;
  s.ellipsoid([0,.77,0],[.46,.42,.62],wool,9);
  for (const side of [-1,1]) for (const z of [-.34,0,.34])
    s.ellipsoid([side*.24,.87,z],[.25,.28,.27],wool);
  s.ellipsoid([0,1.04,.47],[.29,.31,.28],face);
  s.ellipsoid([0,1.24,.47],[.32,.19,.27],wool);
  s.ellipsoid([0,.98,.69],[.21,.15,.17],face);
  for (const side of [-1,1]) {
    s.rod([side*.20,1.16,.45],[side*.45,1.06,.49],.11,.037,face,6);
    s.ellipsoid([side*.16,1.105,.69],[.04,.041,.028],caller?p.tar:p.goldLight,6);
  }
  if (caller) {
    s.column(0,.47,[[.88,.255,.235],[.95,.28,.25]],8,0xa95543);
    s.column(0,.72,[[.72,.105,.08],[.85,.062,.055]],6,p.gold);
    s.ellipsoid([0,.72,.72],[.054,.05,.048],p.brass);
  }
  const parts = [s,...critterLegs(.57,.26,.37,face,p.tar)];
  if (!caller) parts.push(woodlandFooting());
  return parts;
}

function critter(kind: Exclude<CritterTowerId,'critter-maze'|'critter-black-sheep'>): Carving[] {
  const s = new Carving('animal');
  const parts = [s,woodlandFooting()];
  if (kind === 'critter-stag') {
    const coat = 0x81533d;
    s.ellipsoid([0,.91,-.08],[.34,.37,.64],coat);
    s.rod([0,.94,.27],[0,1.50,.44],.24,.16,coat);
    s.ellipsoid([0,1.56,.48],[.215,.23,.25],coat);
    s.ellipsoid([0,1.51,.70],[.15,.135,.17],p.endGrain);
    s.ellipsoid([0,1.51,.83],[.095,.067,.055],p.tar);
    parts.push(...critterLegs(.78,.21,.40,coat,p.tar));
    for (const side of [-1,1]) {
      s.rod([side*.15,1.64,.43],[side*.37,1.78,.31],.095,.018,coat,5);
      s.ellipsoid([side*.15,1.615,.65],[.04,.04,.025],p.tar);
      const fork: Point = [side*.41,1.98,.31];
      s.rod([side*.11,1.72,.43],fork,.069,.044,p.endGrain);
      s.rod(fork,[side*.58,2.22,.14],.047,.008,p.goldLight);
      s.rod(fork,[side*.50,2.19,.47],.044,.006,p.goldLight);
      s.rod([side*.31,1.88,.35],[side*.26,2.09,.49],.047,.006,p.goldLight);
    }
  } else if (kind === 'critter-pig') {
    const pink = 0xd39387;
    s.ellipsoid([0,.69,-.09],[.43,.38,.61],pink,9);
    s.ellipsoid([0,.78,.41],[.33,.31,.30],pink);
    s.ellipsoid([0,.72,.69],[.22,.145,.12],0xbc736c);
    for (const side of [-1,1]) {
      s.ellipsoid([side*.09,.74,.795],[.036,.055,.017],p.heartwood,6);
      s.ellipsoid([side*.225,.85,.63],[.039,.04,.033],p.tar);
      s.rod([side*.17,.99,.36],[side*.32,1.24,.33],.13,.009,pink,4);
    }
    s.rod([0,.77,-.61],[.15,.87,-.77],.042,.036,pink);
    s.rod([.15,.87,-.77],[.07,.99,-.78],.036,.022,pink);
    parts.push(...critterLegs(.52,.27,.35,pink,p.leather));
  } else if (kind === 'critter-frog' || kind === 'critter-lizard') {
    const frog = kind === 'critter-frog', skin = frog ? 0x8bb256 : 0x37948b;
    s.ellipsoid([0,.54,-.13],[frog?.43:.28,frog?.27:.20,.54],skin,8);
    s.ellipsoid([0,.62,.36],[frog?.40:.25,.23,.30],skin);
    s.ellipsoid([0,.54,.48],[frog?.34:.21,.12,.24],frog?0xd5c995:0x9dc796);
    for (const side of [-1,1]) {
      s.ellipsoid([side*(frog?.24:.17),.78,.42],[.11,.13,.10],skin);
      s.ellipsoid([side*(frog?.26:.19),.81,.49],[.068,.075,.045],p.goldLight);
      s.ellipsoid([side*(frog?.26:.19),.82,.52],[.032,.045,.021],p.tar);
      s.ellipsoid([side*.33,.46,-.32],[frog?.24:.13,.18,.29],skin);
      for (const end of [-1,1]) {
        const z = end*.29;
        s.rod([side*.22,.49,z],[side*.47,.31,z-.12],.093,.065,skin);
        s.rod([side*.47,.31,z-.12],[side*.50,.27,z+.13],.069,.049,skin);
        for (const toe of [-1,1])
          s.rod([side*.50,.27,z+.13],[side*.53+toe*.065,.25,z+.25],.035,.014,skin,5);
      }
    }
    if (!frog) {
      s.rod([0,.50,-.49],[.18,.39,-.84],.19,.096,skin);
      s.rod([.18,.39,-.84],[.49,.48,-1.07],.097,.018,skin);
      for (const z of [-.42,-.19,.04]) s.rod([0,.70,z],[0,.87,z-.10],.083,.006,p.gold,4);
    }
  } else {
    const owl = kind === 'critter-snow-owl', plumage = owl ? p.snow : 0x354455;
    s.ellipsoid([0,.89,0],[.35,.57,.32],plumage,8);
    s.ellipsoid([0,.82,.16],[.29,.42,.25],owl?p.pale:p.snow);
    s.ellipsoid([0,1.37,.06],[owl?.37:.27,.29,.26],plumage,8);
    const beak = owl ? p.iron : p.copperLight;
    s.rod([0,1.35,.27],[0,1.29,owl?.41:.52],.11,.012,beak,5);
    for (const side of [-1,1]) {
      s.ellipsoid([side*.15,.29,.10],[.11,.068,.19],p.honey);
      s.rod([side*.27,1.08,-.03],[side*.45,.60,-.18],.145,.035,plumage,6);
      if (owl) {
        s.ellipsoid([side*.15,1.43,.24],[.158,.165,.085],p.frost);
        for (const y of [.78,.93,1.08]) s.rod([side*.28,y,.10],[side*.37,y-.10,.02],.038,.012,p.slate,5);
      }
      s.ellipsoid([side*.15,1.44,.31],[.076,.079,.035],owl?p.gold:p.pale);
      s.ellipsoid([side*.15,1.44,.338],[.042,.048,.019],p.tar,6);
    }
  }
  return parts;
}

function gnollModel(kind: GnollTowerId | 'gnoll-builder'): Carving[] {
  const worker = kind === 'gnoll-builder', brute = kind === 'gnoll-brute', elite = kind === 'gnoll-elite';
  const assassin = kind === 'gnoll-assassin', archer = assassin || kind === 'gnoll-poacher';
  const warden = kind === 'gnoll-warden', leader = kind === 'gnoll-leader';
  const fur = assassin ? 0x665864 : warden ? 0x8b8785 : brute ? 0xaa7648 : 0xc0965e;
  const mane = warden ? p.slate : 0x5e493e;
  const trim = leader ? p.gold : elite ? p.brightSteel : archer ? 0x53694f : p.leather;
  const y = leader ? 1.78 : brute ? 1.62 : 1.47, width = leader || brute ? .42 : .32;
  const s = new Carving();
  const parts = [s,boot('left-leg',-.17,fur,mane),boot('right-leg',.17,fur,mane)];
  if (!worker) parts.push(woodlandFooting());
  s.ellipsoid([0,y*.62,-.06],[width,.46,.28],fur,8);
  s.rod([0,.64,-.23],[.19,.42,-.62],.14,.055,fur);
  s.ellipsoid([.20,.40,-.65],[.068,.08,.11],mane);
  for (const side of [-1,1]) {
    s.rod([side*.17,.38,0],[side*.18,.73,-.03],.11,.14,fur);
    s.rod([side*width,y*.77,.03],[side*(width+.12),y*.52,.19],.13,.095,fur);
    s.ellipsoid([side*width,y*.77,.01],[.17,.14,.18],trim);
    for (const z of [-.15,.02,.17]) s.ellipsoid([side*(width*.89),y*.64,z],[.042,.057,.046],mane,5);
  }
  for (const z of [-.27,-.11,.05])
    s.rod([0,y*.85,z],[0,y+.05+z,z-.12],.15,.01,mane,5);
  s.ellipsoid([0,y,.10],[.25,.25,.24],fur,8);
  s.rod([0,y-.06,.22],[0,y-.13,.53],.175,.105,fur,7);
  s.ellipsoid([0,y-.11,.53],[.11,.075,.067],p.tar);
  for (const side of [-1,1]) {
    s.rod([side*.13,y+.13,.05],[side*.25,y+.38,-.03],.115,.022,mane,5);
    s.ellipsoid([side*.14,y+.018,.29],[.048,.037,.032],p.goldLight,5);
    s.rod([side*.09,y-.14,.45],[side*.095,y-.23,.46],.036,.005,p.pale,4);
  }
  s.column(0,-.04,[[.67,width*.85,.245],[.76,width*.91,.255]],7,trim);
  if (leader || assassin || warden) {
    const cloth = leader ? p.wine : warden ? p.blue : p.tar;
    s.cloth([[-width,1.14,-.18],[width,1.14,-.18],[width+.07,.48,-.42],[0,.35,-.44],[-width-.07,.48,-.42]],cloth,[0,0,-1]);
  }
  const hand: Point = [width+.12,y*.52,.19];
  const gear = new Carving('weapon-hand',hand);
  if (archer) {
    const x = hand[0], wood = assassin ? p.iron : p.heartwood;
    gear.plank([x,hand[1]-.05,-.15],[x,hand[1]+.16,.83],.115,wood);
    for (const side of [-1,1]) {
      gear.rod([x,hand[1]+.13,.64],[x+side*.36,hand[1]+.11,.44],.055,.025,trim,6);
      gear.rod([x+side*.36,hand[1]+.11,.44],[x,hand[1]+.09,.27],.013,.013,p.pale,4);
    }
    gear.rod([x,hand[1]+.14,.61],[x,hand[1]+.21,.97],.038,.007,assassin?p.teal:p.brightSteel,4);
    if (assassin) s.ellipsoid([0,y+.14,.02],[.28,.19,.24],p.tar);
  } else if (warden || leader) {
    gear.rod([hand[0],.23,.09],[hand[0],1.97,.22],.068,.056,p.heartwood);
    if (warden) {
      for (const side of [-1,1]) gear.rod([hand[0],1.78,.21],[hand[0]+side*.20,2.11,.19],.064,.016,p.brass,5);
      crystal(gear,hand[0],1.88,.21,.115,.32,p.ice);
    } else {
      gear.ellipsoid([hand[0],1.98,.22],[.29,.23,.23],p.gold,6);
      for (const side of [-1,1]) gear.rod([hand[0]+side*.18,1.99,.22],[hand[0]+side*.38,2.08,.22],.065,.009,p.brightSteel,4);
      s.column(0,.10,[[y+.14,.23,.23],[y+.21,.24,.23]],6,p.gold);
    }
  } else if (worker) {
    gear.rod([hand[0],.49,.08],[hand[0],1.34,.27],.053,.047,p.wood);
    gear.block([hand[0],1.35,.27],[.37,.19,.19],p.honey);
    s.block([0,.89,-.32],[.43,.42,.27],p.leather,.08);
  } else {
    const x = hand[0], metal = elite ? p.brightSteel : brute ? p.brass : p.iron;
    gear.rod([x,.57,.11],[x,1.50,.28],.061,.054,p.heartwood);
    gear.rod([x,1.48,.28],[x+.17,1.65,.29],.035,.030,p.steel,5);
    const r = brute ? .245 : elite ? .20 : .14;
    gear.ellipsoid([x+.19,1.68,.30],[r,r,r],metal,6);
    if (elite || brute) for (const side of [-1,1])
      gear.rod([x+.19+side*r*.76,1.68,.30],[x+.19+side*r*1.58,1.76,.30],.051,.005,p.brightSteel,4);
    if (elite) s.ellipsoid([-.44,1.03,.19],[.12,.32,.24],p.wine);
  }
  parts.push(gear.localize());
  return parts;
}

function serpentWard(): Carving[] {
  const s = new Carving();
  s.column(0,0,[[.02,.24,.23],[.20,.34,.31],[.38,.13,.13],[.85,.12,.10]],6,p.wood);
  s.ellipsoid([0,.96,.05],[.23,.20,.22],0x7ca651);
  for (const x of [-.14,.14]) s.ellipsoid([x,1.01,.20],[.05,.04,.035],p.goldLight,5,true);
  s.rod([0,.90,.19],[0,.88,.39],.066,.009,p.wine,5);
  return [s];
}

function spiritHawk(): Carving[] {
  const s = new Carving();
  s.ellipsoid([0,.62,0],[.16,.20,.35],p.steel);
  s.ellipsoid([0,.77,.22],[.13,.14,.16],p.snow);
  s.rod([0,.75,.31],[0,.71,.46],.069,.004,p.gold);
  return [s,...wings(.70,.88,p.steel,p.ice,1,true)];
}

function quillbeast(): Carving[] {
  const parts = creature('beast',0x8e6957,p.leather);
  for (const z of [-.35,-.15,.05,.25]) for (const side of [-1,1]) {
    parts[0].rod([side*.15,.68,z],[side*.33,1,z-.24],.07,.003,p.pale,5);
  }
  return parts;
}

function rider(s: Carving, seat: number, skin: Paint, coat: Paint, helm: Paint) {
  s.block([0,seat,-.08],[.46,.13,.36],p.leather,.055);
  s.ellipsoid([0,seat+.23,-.08],[.19,.26,.16],coat);
  s.ellipsoid([0,seat+.49,-.06],[.14,.15,.13],skin);
  s.ellipsoid([0,seat+.58,-.085],[.16,.10,.16],helm);
  for (const side of [-1,1]) {
    s.rod([side*.12,seat+.08,-.07],[side*.26,seat-.22,.07],.087,.061,p.leather);
    s.rod([side*.15,seat+.31,-.05],[side*.19,seat+.18,.17],.07,.052,skin);
    s.rod([side*.19,seat+.18,.17],[side*.10,seat+.1,.43],.018,.014,p.heartwood);
  }
}

function raptor(kind: 'hippogryph' | 'gryphon' | 'phoenix'): Carving[] {
  const s = new Carving();
  const fiery = kind === 'phoenix';
  const coat = fiery ? 0xf27e2b : kind === 'gryphon' ? p.honey : 0x537a7a;
  const feathers = fiery ? p.goldLight : kind === 'gryphon' ? p.snow : 0x86b5aa;
  s.ellipsoid([0,1.05,0],[.31,.32,.56],coat,8,fiery);
  s.ellipsoid([0,1.29,.28],[.25,.34,.27],feathers,8,fiery);
  s.ellipsoid([0,1.52,.41],[.19,.21,.21],feathers,7,fiery);
  s.rod([0,1.49,.53],[0,1.43,.76],.12,.045,p.gold);
  s.rod([0,1.44,.73],[0,1.36,.72],.05,.009,p.brass);
  for (const side of [-1,1]) {
    s.ellipsoid([side*.135,1.55,.53],[.050,.037,.035],p.tar);
    s.rod([side*.17,.94,.12],[side*.22,.67,.20],.085,.037,p.brass);
    for (const toe of [-1,1]) s.rod([side*.22,.67,.20],[side*.22+toe*.07,.64,.34],.036,.008,p.goldLight,4);
    if (kind === 'hippogryph') {
      s.rod([side*.12,1.63,.34],[side*.27,1.90,.15],.055,.029,p.endGrain);
      s.rod([side*.26,1.87,.17],[side*.31,2.01,.24],.032,.004,p.goldLight);
      s.rod([side*.22,1.80,.23],[side*.39,1.89,.32],.032,.004,p.goldLight);
    }
  }
  for (let i=-1;i<=1;i++)
    s.rod([i*.075,1.05,-.30],[i*.22,fiery ? .45 : .90,-(fiery ? 1.25 : .84)+Math.abs(i)*.08],.13,.009,fiery && i ? 0xe25230 : feathers,5,fiery);
  if (kind === 'gryphon') {
    rider(s,1.28,p.skin,p.blue,p.steel);
    s.rod([.20,1.43,.13],[.41,1.91,.23],.04,.034,p.wood);
    s.block([.41,1.91,.23],[.32,.19,.21],p.steel);
  }
  if (fiery) for (const side of [-1,0,1])
    s.rod([side*.055,1.63,.38],[side*.16,1.92-Math.abs(side)*.07,.18],.071,.003,p.ember,5,true);
  return [s,...wings(1.23,1.18,coat,feathers,1,[coat,feathers])];
}

function wingedSerpent(kind: 'wyvern' | 'chimera' | 'hatchling' | 'drake'): Carving[] {
  const s = new Carving();
  const small = kind === 'hatchling', twin = kind === 'chimera';
  const skin = kind === 'wyvern' ? 0xb88641 : twin ? 0x548a59 : small ? 0x977fbb : 0x654886;
  const trim = kind === 'wyvern' ? p.leather : twin ? 0xb6c57b : 0x7ed6bd;
  const belly = small ? .92 : 1.16;
  s.ellipsoid([0,belly,0],small ? [.22,.19,.38] : [.35,.29,.56],skin);
  for (const side of twin ? [-1,1] : [0]) {
    const x = side*.33;
    s.rod([side*.10,belly,.23],[x,belly+.28,.37],.145,.10,skin);
    s.ellipsoid([x,belly+.34,.48],[.15,.15,.20],skin);
    s.ellipsoid([x,belly+.29,.64],[.14,.085,.18],trim);
    for (const sign of [-1,1]) {
      s.rod([x+sign*.10,belly+.44,.44],[x+sign*.18,belly+.64,.29],.057,.007,p.goldLight);
      s.ellipsoid([x+sign*.114,belly+.38,.58],[.044,.032,.036],p.ember,5,true);
      s.rod([x+sign*.09,belly+.25,.71],[x+sign*.09,belly+.16,.70],.027,.003,p.pale);
    }
  }
  s.rod([0,belly,-.28],[.17,belly-.21,-.70],.15,.079,skin);
  s.rod([.17,belly-.21,-.70],[.27,belly+.12,small ? -.94 : -1.16],.083,.011,trim);
  for (const side of [-1,1]) {
    s.rod([side*.18,belly-.04,-.20],[side*.29,belly-.36,-.36],.10,.055,skin);
    s.rod([side*.29,belly-.36,-.36],[side*.29,belly-.40,-.13],.064,.012,p.goldLight);
  }
  if (!small) for (const z of [-.45,-.21,.04])
    s.rod([0,belly+.16,z],[0,belly+.47,z-.14],.097,.008,trim,5);
  return [s,...wings(belly+.15,small ? .85 : twin ? 1.31 : 1.18,skin,trim)];
}

function wingedHumanoid(harpy: boolean): Carving[] {
  const s = new Carving(), skin = harpy ? p.skin : 0x77808d;
  s.ellipsoid([0,1.09,0],[.26,.37,.19],harpy ? 0x835e8e : skin);
  s.ellipsoid([0,1.53,.09],[.18,.20,.17],skin);
  for (const side of [-1,1]) {
    s.rod([side*.16,.88,0],[side*.26,.61,.16],.11,.064,skin);
    s.rod([side*.26,.61,.16],[side*.29,.50,-.03],.071,.04,skin);
    for (const toe of [-1,1]) s.rod([side*.29,.5,-.03],[side*.29+toe*.08,.45,.14],.041,.004,p.brass,5);
    s.ellipsoid([side*.08,1.57,.225],[.044,.026,.023],harpy ? p.tar : p.ice,5,!harpy);
    if (harpy) s.rod([side*.09,1.63,.04],[side*.17,1.86,-.12],.09,.014,0x784b75);
    else {
      s.rod([side*.11,1.66,.035],[side*.22,1.96,-.08],.073,.006,p.tar);
      s.rod([side*.25,1.25,0],[side*.41,.95,.27],.10,.063,skin);
    }
  }
  return [s,...wings(1.31,harpy ? 1.05 : .97,harpy ? p.wine : p.mortar,harpy ? p.lilac : p.slate,1,harpy && [p.wine,p.lilac])];
}

function batRider(): Carving[] {
  const s = new Carving();
  s.ellipsoid([0,1.03,0],[.30,.25,.44],0x685065);
  s.ellipsoid([0,1.15,.34],[.22,.22,.20],p.wine);
  for (const sign of [-1,1]) {
    s.rod([sign*.12,1.27,.28],[sign*.26,1.57,.22],.10,.012,p.wine,5);
    s.ellipsoid([sign*.12,1.19,.49],[.037,.032,.02],p.ember,5,true);
  }
  rider(s,1.22,0x69918b,p.wine,p.honey);
  s.ellipsoid([.34,1.15,.07],[.16,.20,.16],p.iron);
  s.rod([.34,1.30,.06],[.41,1.45,.09],.035,.012,p.ember,5,true);
  return [s,...wings(1.10,1.17,0x5b4555,0xae776e)];
}

function gyrocopter(dwarven = false): Carving[] {
  const s = new Carving(), rotor = new Carving('rotor',[0,1.75,-.05]);
  s.ellipsoid([0,1.05,.08],[.34,.32,.49],p.copper);
  s.ellipsoid([0,1.20,.22],[.25,.24,.28],p.blueLight);
  if (dwarven) {
    rider(s,.90,p.skin,p.leather,p.gold);
    for (const side of [-1,1]) s.rod([side*.40,1.03,-.17],[side*.40,1.03,.65],.13,.11,p.brass,8);
  }
  s.rod([0,1.02,-.23],[0,1.15,-.89],.17,.065,p.brass);
  s.cloth([[0,1.10,-.62],[0,1.13,-1.0],[0,1.53,-.91]],p.blue,[1,0,0]);
  for (const side of [-1,1]) {
    s.rod([side*.21,.92,0],[side*.34,.64,0],.046,.04,p.steel);
    s.rod([side*.34,.63,-.40],[side*.34,.66,.44],.065,.046,p.iron);
    s.rod([side*.23,1.03,.20],[side*.23,1.03,.66],.079,.062,p.iron);
    rotor.plank([0,0,0],[side*.98,.032,side*.16],.14,p.endGrain,.042);
  }
  s.rod([0,1.36,-.05],[0,1.75,-.05],.065,.045,p.iron);
  rotor.ellipsoid([0,.04,0],[.10,.075,.10],p.gold);
  return [s,rotor];
}

function aerialWorker(): Carving[] {
  const s = new Carving(), obsidian = 0x313a50;
  s.column(0,0,[[.12,.51,.56],[.26,.62,.64],[.36,.52,.53]],4,p.brass,Math.PI/4);
  s.ellipsoid([0,.65,0],[.30,.31,.42],obsidian,6);
  s.ellipsoid([0,1.04,.24],[.25,.29,.21],p.gold,6);
  for (const side of [-1,1]) {
    s.block([side*.22,.44,.26],[.15,.20,.48],obsidian);
    s.rod([side*.14,1.23,.13],[side*.22,1.53,.06],.095,.012,obsidian,5);
    s.ellipsoid([side*.105,1.08,.42],[.055,.035,.02],p.teal,5,true);
  }
  return [s,...wings(.89,.84,p.gold,obsidian)];
}

function felWarlock(): Carving[] {
  const parts = creature('caster',0xad473a,p.tar), s = parts[0];
  s.ellipsoid([0,1.51,-.04],[.24,.23,.20],p.wine,6);
  s.rod([-.12,1.41,.12],[0,1.20,.19],.078,.014,p.tar);
  for (const side of [-1,1]) s.rod([.49,1.60,.14],[.49+side*.16,1.91,.14],.06,.009,p.gold);
  s.ellipsoid([.49,1.83,.14],[.09,.17,.09],0x85e87e,6,true);
  return parts;
}

function wolfRaider(): Carving[] {
  const parts = creature('beast',0x70675f,p.tar), s = parts[0];
  s.ellipsoid([0,.88,.77],[.14,.10,.21],p.tar);
  for (const side of [-1,1]) s.rod([side*.11,1.04,.51],[side*.19,1.32,.43],.088,.005,p.iron);
  s.rod([0,.50,-.38],[0,.71,-.91],.16,.015,0x817971);
  rider(s,.79,0xb34737,p.tar,p.iron);
  s.rod([.19,1.01,.14],[.44,1.68,.24],.065,.014,p.brightSteel,4);
  return parts;
}

function felChampion(): Carving[] {
  const parts = creature('demon',0x497c9b,p.iron,1.14), s = parts[0];
  s.block([0,1.08,.21],[.54,.36,.12],p.brass,.075);
  s.rod([.59,.18,.21],[.59,1.98,.21],.051,.043,p.wood);
  s.cloth([[.59,1.75,.21],[.90,1.90,.21],[.83,2.24,.21],[.58,2.40,.21]],p.brightSteel,[0,0,1]);
  return parts;
}

function infernalCannon(): Carving[] {
  const s = new Carving();
  engineBody(s,0x743e38,false);
  s.rod([0,1.20,.36],[0,1.58,1.14],.24,.20,p.iron,8);
  s.rod([0,1.55,1.09],[0,1.60,1.18],.24,.23,p.copper,8);
  s.rod([0,1.60,1.18],[0,1.607,1.20],.14,.14,p.ember,8,true);
  for (const side of [-1,1]) {
    s.rod([side*.44,.86,.35],[side*.58,1.46,.50],.15,.065,p.brass);
    s.rod([side*.58,1.46,.50],[side*.51,1.67,.70],.067,.009,p.goldLight);
  }
  return [s];
}

function pitLord(): Carving[] {
  const s = new Carving(), skin = 0x9e5e51;
  s.ellipsoid([0,.65,-.07],[.47,.39,.72],skin,8);
  s.ellipsoid([0,1.19,.27],[.43,.52,.29],skin);
  s.ellipsoid([0,1.75,.33],[.25,.25,.23],skin);
  s.rod([0,.62,-.54],[.25,.42,-1.14],.17,.03,skin);
  for (const side of [-1,1]) {
    for (const z of [-.46,.33]) {
      s.rod([side*.29,.60,z],[side*.40,.18,z+.09],.145,.088,skin);
      s.block([side*.40,.13,z+.13],[.21,.18,.26],p.tar);
    }
    s.rod([side*.16,1.88,.29],[side*.36,2.08,.11],.09,.052,p.gold);
    s.rod([side*.36,2.08,.11],[side*.29,2.24,.20],.053,.004,p.goldLight);
    s.ellipsoid([side*.39,1.37,.24],[.23,.18,.21],p.iron);
    s.rod([side*.43,1.32,.27],[side*.55,.96,.55],.15,.09,skin);
    s.ellipsoid([side*.11,1.79,.53],[.047,.031,.017],0xa3ec7f,5,true);
  }
  s.rod([.57,.53,.46],[.57,1.89,.66],.065,.05,p.heartwood);
  s.cloth([[.57,1.59,.62],[.83,1.52,.63],[1.04,1.92,.67],[.88,2.18,.69],[.57,1.89,.66]],p.steel,[0,0,1]);
  return [s,...wings(1.34,.80,p.iron,0x995442)];
}

function archimonde(): Carving[] {
  const parts = creature('demon',0x698fbb,0x56416d,1.85), s = parts[0];
  horns(s,2.78,.39,.70,p.goldLight);
  s.rod([0,2.71,.31],[0,2.51,.43],.11,.07,0x7299bd,5);
  s.rod([0,2.45,.29],[0,2.17,.35],.14,.024,0x425269,5);
  for (const side of [-1,1]) {
    s.rod([side*.23,2.67,.21],[side*.47,2.83,.03],.10,.007,0x779bbd,5);
    s.rod([side*.06,2.72,.37],[side*.26,2.78,.26],.066,.047,0x53749c,5);
    s.ellipsoid([side*.75,1.87,0],[.43,.22,.34],p.gold,7);
    s.ellipsoid([side*.93,1.00,.19],[.22,.20,.20],0x75e886,6,true);
    crystal(s,side*.94,1.03,.21,.15,.44,0x9dfa88);
  }
  s.cloth([[-.33,1.44,.42],[.33,1.44,.42],[.22,.70,.43],[0,.53,.44],[-.23,.71,.43]],p.wine,[0,0,1]);
  return parts;
}

function dwarfFigure(s: Carving, x: number, base: number, size: number, coat: Paint, beard: Paint) {
  const at = (a: number,b: number,c: number): Point => [x+a*size,base+b*size,c*size];
  const ell = (a:number,b:number,c:number, radii:Point, color:Paint) =>
    s.ellipsoid(at(a,b,c),scale(radii,size),color);
  for (const side of [-1,1]) {
    s.block(at(side*.18,.18,.03),scale([.28,.34,.36],size),p.leather);
    ell(side*.3,.68,0,[.19,.18,.21],coat);
    s.rod(at(side*.31,.68,0),at(side*.39,.51,.13),.14*size,.105*size,coat);
    ell(side*.39,.51,.15,[.12,.11,.12],p.skin);
  }
  ell(0,.55,0,[.35,.34,.24],coat);
  s.block(at(0,.38,.10),scale([.52,.105,.31],size),p.leather);
  ell(0,.93,.035,[.25,.22,.21],p.skinLight);
  s.rod(at(0,.90,.11),at(0,.51,.18),.225*size,.072*size,beard,8);
  ell(0,.94,.23,[.082,.069,.075],p.skin);
  for (const side of [-1,1]) ell(side*.097,1.0,.21,[.034,.025,.025],p.tar);
  ell(0,1.075,-.01,[.28,.16,.25],coat);
  s.rod(at(0,1.045,-.01),at(0,1.09,-.01),.273*size,.27*size,p.brass,8);
}

function dwarfHunter(golden: boolean): Carving[] {
  const s = new Carving();
  dwarfFigure(s,0,0,1.13,golden ? p.gold : 0x496c55,golden ? p.goldLight : p.beard);
  s.plank([.18,.52,-.27],[.34,.74,.53],.16,p.heartwood);
  s.rod([.29,.71,.12],[.41,.82,.92],.083,.071,golden ? p.brass : p.steel,8);
  s.rod([.397,.806,.84],[.412,.824,.94],.090,.09,golden ? p.goldLight : p.brightSteel);
  return [s];
}

function dwarfMortars(): Carving[] {
  const s = new Carving();
  dwarfFigure(s,-.43,0,.79,p.slate,p.beard);
  dwarfFigure(s,.42,0,.78,p.blue,p.pale);
  s.block([0,.16,.21],[.46,.23,.67],p.wood);
  s.rod([0,.24,.1],[0,.75,.58],.16,.20,p.iron,9);
  s.rod([0,.69,.52],[0,.79,.61],.23,.23,p.brass,9);
  s.rod([0,.79,.61],[0,.796,.617],.16,.16,p.tar,9);
  for (const z of [-.33,-.08]) s.ellipsoid([.21,.18,z],[.14,.14,.14],p.frost,6);
  return [s];
}

function dwarfUndead(): Carving[] {
  const s = new Carving(), bone=p.pale;
  s.rod([0,.29,0],[0,.92,0],.067,.08,bone);
  for (const side of [-1,1]) {
    s.rod([side*.14,.07,.07],[side*.13,.41,0],.045,.068,bone);
    s.rod([side*.12,.42,0],[0,.51,0],.075,.065,bone);
    s.block([side*.14,.055,.10],[.15,.10,.24],p.iron);
    s.rod([side*.22,.82,0],[side*.34,.58,.10],.058,.04,bone);
    for (let i=0;i<3;i++) s.rod([0,.61+i*.075,.04],[side*(.14+.023*i),.65+i*.075,0],.033,.051,bone,5);
    s.ellipsoid([side*.209,.82,0],[.10,.085,.11],p.iron,6);
  }
  s.ellipsoid([0,1.02,.045],[.17,.19,.15],bone);
  for (const side of [-1,1]) s.ellipsoid([side*.069,1.04,.177],[.047,.042,.022],p.tar,5);
  s.rod([.32,.50,.10],[.42,1.16,.17],.046,.012,p.brightSteel,4);
  s.block([-.30,.60,.12],[.13,.40,.35],p.wood,.055);
  return [s];
}

function dwarfWarrior(): Carving[] {
  const s = new Carving();
  dwarfFigure(s,0,0,1.31,p.blueDark,p.copper);
  for (const side of [-1,1]) {
    s.rod([side*.18,1.43,0],[side*.35,1.72,.02],.082,.016,p.gold,6);
    s.rod([side*.51,.49,.11],[side*.59,1.15,.21],.05,.053,p.wood);
  }
  s.block([.59,1.13,.21],[.40,.26,.26],p.brightSteel,.06);
  s.cloth([[-.61,1.28,.22],[-.93,1.34,.22],[-.91,.95,.22],[-.60,1.02,.22]],p.steel,[0,0,1]);
  return [s];
}

function mineGolem(battle: boolean): Carving[] {
  const color = battle ? 0x72958f : 0x888579, trim = battle ? p.brass : 0x59634e;
  const parts=creature('golem',color,trim,battle ? 1.12 : 1.32), s=parts[0];
  if (battle) {
    s.block([0,1.06,.16],[.47,.43,.28],p.iron,.07);
    crystal(s,0,.93,.33,.11,.31,p.teal);
    for (const side of [-1,1]) s.block([side*.50,1.19,0],[.42,.32,.48],p.brass,.08);
  } else {
    for (const side of [-1,1]) {
      s.ellipsoid([side*.49,1.46,-.03],[.27,.23,.29],color,5);
      s.ellipsoid([side*.4,1.58,-.09],[.22,.095,.22],0x637e49,6);
    }
    s.rod([.62,.63,.21],[.89,1.80,.30],.12,.16,p.wood,7);
    s.rod([.82,1.53,.28],[1.05,1.71,.23],.08,.05,p.wood);
  }
  return parts;
}

function blacksmith(): Carving[] {
  const s = new Carving();
  s.block([0,.13,0],[1.42,.25,1.23],p.mortar,.08);
  s.block([-.15,.50,-.14],[.97,.67,.71],p.stone,.08);
  s.block([-.17,.51,.255],[.58,.44,.08],p.tar,.05);
  for (let i=0;i<5;i++) s.ellipsoid([-.38+i*.103,.35,.30],[.095,.10+(i%2)*.08,.06],i%2 ? p.ember : 0xdd633a,6,true);
  s.column(-.35,-.23,[[.79,.27,.23],[1.04,.20,.19],[1.48,.18,.17],[1.54,.24,.23]],4,p.slate,Math.PI/4);
  s.block([.44,.38,.28],[.33,.37,.39],p.wood);
  s.block([.43,.65,.28],[.36,.22,.62],p.iron);
  s.rod([.43,.68,.54],[.43,.72,.78],.12,.012,p.steel);
  return [s];
}

function kingStatue(): Carving[] {
  const s=new Carving(), bronze=0x8e936e;
  s.block([0,.12,0],[1.16,.24,1.08],p.mortar,.085);
  s.block([0,.31,0],[.96,.17,.90],p.stone,.06);
  // The map uses the crowned Azshara dungeon statue for the Dwarf King.
  s.ellipsoid([0,.57,-.04],[.43,.25,.38],bronze,8);
  s.rod([.18,.55,0],[0,.98,.04],.24,.15,bronze);
  s.ellipsoid([0,1.14,.035],[.27,.30,.17],bronze);
  s.ellipsoid([0,1.52,.07],[.16,.20,.14],bronze);
  for (const side of [-1,1]) {
    s.rod([side*.22,1.31,0],[side*.39,1.10,.11],.095,.069,bronze);
    s.rod([side*.39,1.10,.11],[side*.48,1.34,.15],.071,.06,bronze);
    s.rod([side*.11,1.62,.04],[side*.27,1.88,-.03],.068,.014,p.brass,5);
  }
  s.rod([0,1.62,.06],[0,1.94,.04],.071,.01,p.gold);
  s.rod([.48,.50,.13],[.48,1.72,.13],.045,.033,p.brass);
  crystal(s,.48,1.66,.13,.11,.26,p.teal);
  return [s];
}

function goblinHead(s: Carving, x:number, y:number, z:number, size:number, cap:Paint) {
  const at=(a:number,b:number,c:number):Point=>[x+a*size,y+b*size,z+c*size];
  const green=0x8ba857;
  s.ellipsoid(at(0,0,0),scale([.24,.22,.18],size),green);
  for (const side of [-1,1]) {
    s.rod(at(side*.18,.04,0),at(side*.49,.15,-.04),.10*size,.009*size,green,5);
    s.ellipsoid(at(side*.093,.043,.157),scale([.05,.041,.032],size),p.goldLight,6);
  }
  s.rod(at(0,.025,.13),at(0,-.055,.32),.073*size,.021*size,green,5);
  s.ellipsoid(at(0,.15,-.025),scale([.25,.12,.19],size),cap);
}

function goblinAirship(): Carving[] {
  const s=new Carving();
  s.ellipsoid([0,1.52,0],[.69,.53,1.13],p.endGrain,10);
  for (const z of [-.51,.48]) s.rod([0,1.52,z-.045],[0,1.52,z+.045],.59,.59,p.leather,9);
  s.block([0,.64,0],[.64,.31,.92],p.heartwood,.08);
  for (const side of [-1,1]) {
    for (const z of [-.32,.32]) s.rod([side*.27,.76,z],[side*.51,1.33,z],.034,.032,p.honey);
    s.cloth([[side*.18,1.49,-.84],[side*.59,1.62,-1.27],[side*.22,1.50,-1.10]],p.wine,[0,1,0]);
  }
  s.cloth([[0,1.65,-.82],[0,2.02,-1.14],[0,1.47,-1.12]],p.wine,[1,0,0]);
  goblinHead(s,0,.94,.35,.70,p.brass);
  return [s];
}

function pocketWorkshop(): Carving[] {
  const s=new Carving();
  s.block([0,.11,0],[1.22,.20,1.10],p.iron,.07);
  s.block([0,.43,-.04],[1.00,.60,.82],p.honey,.075);
  s.block([0,.67,-.03],[1.09,.11,.92],p.brass);
  s.block([0,.35,.39],[.48,.33,.06],p.tar);
  s.plank([0,.16,.42],[0,.055,.74],.52,p.steel,.065);
  for (const side of [-1,1]) {
    const x=side*.32, top=side<0?1.01:1.27;
    s.column(x,-.19,[[.71,.13,.13],[top-.07,.09,.09],[top-.06,.14,.14],[top,.14,.14]],7,p.iron);
    s.column(x,-.19,[[top,.09,.09],[top+.006,.09,.09]],7,p.tar);
    s.ellipsoid([side*.36,.47,.37],[.064,.064,.032],p.goldLight,6);
  }
  return [s];
}

function goblinSappers(): Carving[] {
  const s=new Carving();
  for (const side of [-1,1]) {
    const x=side*.31, h=side>0?.93:.78;
    s.block([x,.20,.03],[.27,.38,.26],p.leather);
    s.ellipsoid([x,h-.32,0],[.22,.27,.17],side<0?p.wine:p.honey);
    goblinHead(s,x,h,0,.81,side<0?p.wine:p.iron);
    s.ellipsoid([x,h-.44,.21],[.21,.20,.19],p.tar,8);
    s.rod([x,h-.26,.23],[x+.08,h-.11,.25],.02,.013,p.honey);
    s.ellipsoid([x+.08,h-.10,.25],[.033,.043,.031],p.ember,5,true);
  }
  return [s];
}

function goblinMinelayer(): Carving[] {
  const s=new Carving();
  s.column(0,0,[[.12,.20,.66],[.35,.43,.98],[.47,.44,.98]],6,p.heartwood,Math.PI/2);
  s.column(0,0,[[.46,.46,.98],[.53,.44,.96]],6,p.brass,Math.PI/2);
  s.block([0,.69,-.22],[.53,.33,.52],p.wine);
  s.column(0,-.31,[[.82,.13,.13],[1.20,.10,.10],[1.24,.15,.15]],7,p.iron);
  for (const side of [-1,1]) {
    s.rod([side*.17,.61,.11],[side*.20,.67,.76],.092,.08,p.steel);
    s.ellipsoid([side*.30,.62,-.54],[.12,.14,.13],p.tar,6);
  }
  return [s];
}

function ironShredder(): Carving[] {
  const parts=creature('golem',p.steel,p.iron,1.20),s=parts[0];
  s.block([0,1.12,.21],[.58,.42,.26],p.brass,.065);
  for (let i=0;i<3;i++) s.block([0,1.04+.095*i,.352],[.35,.035,.035],p.tar,.008);
  s.rod([.61,.66,.16],[.68,.66,.16],.265,.265,p.brightSteel,10);
  for (let i=0;i<8;i++) {
    const a=i*Math.PI/4;
    s.rod([.665,.66+Math.cos(a)*.23,.16+Math.sin(a)*.23],[.665,.66+Math.cos(a+.2)*.34,.16+Math.sin(a+.2)*.34],.067,.008,p.steel,4);
  }
  return parts;
}

function goblinAlchemist(): Carving[] {
  const parts=creature('brute',0xcc9e7b,0x706896,1.12),s=parts[0];
  s.block([0,1.37,-.26],[.61,.47,.40],p.leather,.07);
  s.ellipsoid([0,1.72,-.24],[.21,.27,.20],p.blue);
  goblinHead(s,0,2.02,-.20,.88,p.brass);
  for (const side of [-1,1]) {
    s.rod([side*.36,.73,.17],[side*.45,1.0,.20],.09,.057,p.steel);
    s.ellipsoid([side*.46,1.01,.22],[.15,.18,.14],side<0?p.teal:0xa8c556,7,true);
    s.rod([side*.46,1.15,.22],[side*.46,1.23,.22],.054,.052,p.brass);
  }
  return parts;
}

function goblinBlade(mirror: boolean): Carving[] {
  const parts=orcWarrior('orc-grunt').filter(part=>part.name!=='footing'),s=parts[0];
  s.column(0,-.085,[[1.60,.20,.17],[1.78,.13,.13],[1.94,.065,.06]],7,p.tar);
  pennant(s,[-.27,.85,-.23],1.14,.52,mirror?p.teal:p.wine);
  if (mirror) for (const part of parts) for (const layer of [part.solid,part.light]) {
    for (let i=0;i<layer.colors.length;i+=4) {
      layer.colors[i]*=.44;
      layer.colors[i+1]=.30+.60*layer.colors[i+1];
      layer.colors[i+2]=.44+.52*layer.colors[i+2];
    }
  }
  return parts;
}

function goblinTinker(): Carving[] {
  const s=new Carving();
  s.block([0,.62,-.09],[.62,.64,.46],p.brass,.08);
  goblinHead(s,0,1.11,.10,.96,p.iron);
  for (const side of [-1,1]) {
    s.block([side*.21,.17,.02],[.32,.32,.43],p.iron,.055);
    s.rod([side*.24,.84,0],[side*.52,.70,.05],.11,.10,p.steel);
    s.rod([side*.52,.70,.05],[side*.55,.74,.42],.13,.10,p.copper);
    s.rod([side*.25,.80,-.23],[side*.46,1.56,-.16],.12,.12,p.iron);
    s.rod([side*.46,1.56,-.16],[side*.51,1.74,-.14],.12,.012,p.wine);
  }
  return [s];
}

function mechaGoblin(): Carving[] {
  // A factory can field several robots. Keep each little wind-up chassis in one mesh.
  const s=new Carving();
  s.ellipsoid([0,.37,0],[.20,.23,.15],p.copper,6);
  s.block([0,.60,.01],[.28,.19,.23],p.brass);
  s.block([0,.62,.127],[.20,.044,.032],p.teal,.005);
  for (const side of [-1,1]) {
    s.block([side*.12,.13,.03],[.13,.19,.23],p.iron);
    s.rod([side*.18,.41,0],[side*.27,.28,.10],.058,.042,p.steel,5);
    s.rod([side*.11,.65,-.02],[side*.22,.75,-.06],.061,.008,p.brass,5);
  }
  return [s];
}

function miner(): Carving[] {
  const s=new Carving(), hide=0x967e5e;
  s.ellipsoid([0,.53,-.08],[.28,.34,.23],p.leather);
  s.ellipsoid([0,.85,.07],[.21,.21,.19],hide);
  s.rod([0,.82,.12],[0,.77,.40],.14,.047,hide);
  for (const side of [-1,1]) {
    s.rod([side*.13,.92,.05],[side*.35,1.04,-.05],.089,.009,hide,5);
    s.ellipsoid([side*.103,.88,.21],[.036,.033,.027],p.goldLight);
    s.rod([side*.20,.62,0],[side*.31,.41,.16],.091,.06,hide);
  }
  s.column(0,.02,[[1.01,.06,.06],[1.21,.052,.052]],6,p.pale);
  s.ellipsoid([0,1.27,.02],[.043,.080,.042],p.ember,6,true);
  s.rod([.27,.25,.16],[.41,.87,.21],.037,.035,p.wood);
  s.rod([.41,.87,.21],[.66,.75,.23],.067,.014,p.steel);
  s.rod([.41,.87,.21],[.19,.85,.20],.066,.021,p.steel);
  return [s,boot('left-leg',-.14,hide,p.leather),boot('right-leg',.14,hide,p.leather)];
}

function forestAxe(s:Carving, side:number, bright:boolean) {
  const x=side*.49, metal=bright ? p.ice : p.brightSteel;
  s.rod([x,.64,.14],[x+side*.04,1.48,.24],.047,.049,p.heartwood);
  s.cloth([[x,1.28,.22],[x+side*.22,1.18,.22],[x+side*.36,1.38,.22],
    [x+side*.31,1.59,.23],[x+side*.04,1.49,.24]],metal,[0,0,1]);
}

function forestTroll(kind:ForestTowerId|'forest-troll-builder'):Carving[] {
  const s=new Carving(), hand=new Carving('weapon-hand',[.46,.77,.14]);
  const priest=kind==='forest-shadow-priest' || kind==='forest-high-priest' || kind==='forest-joker';
  const royal=kind==='forest-king' || kind==='forest-emperor', worker=kind==='forest-troll-builder';
  const skin=royal ? 0x668a51 : priest ? 0x709663 : 0x729b50;
  const cloth=royal ? p.wine : priest ? p.blueDark : p.leather;
  const crest=royal ? p.gold : priest ? p.teal : 0xc5553c;
  s.ellipsoid([0,.92,-.06],[.32,.42,.21],skin,8);
  s.column(0,0,[[.50,.26,.20],[.59,.29,.21],[.76,.24,.17]],7,cloth);
  s.plank([-.23,1.21,.09],[.18,.76,.15],.09,p.leather,.045);
  s.ellipsoid([0,1.42,.08],[.23,.24,.20],skin);
  s.rod([0,1.40,.16],[0,1.32,.42],.102,.042,skin,6);
  for (const side of [-1,1]) {
    s.rod([side*.16,1.44,.04],[side*.44,1.57,-.11],.094,.009,skin,5);
    s.rod([side*.13,1.29,.23],[side*.19,1.38,.35],.053,.036,p.goldLight,6);
    s.rod([side*.19,1.38,.35],[side*.18,1.51,.38],.037,.004,p.pale,6);
    s.ellipsoid([side*.09,1.46,.24],[.044,.026,.029],p.ember,5,true);
    s.rod([side*.14,.59,0],[side*.16,.34,.01],.12,.092,skin);
    s.ellipsoid([side*.28,1.12,-.035],[.16,.17,.17],royal?p.brass:skin);
    s.rod([side*.29,1.12,-.03],[side*.40,.80,.05],.12,.088,skin);
    s.rod([side*.40,.80,.05],[side*.49,.77,.18],.089,.068,skin);
  }
  for(let i=0;i<(royal?7:4);i++) {
    const a=(i-1.5)*.55;
    s.rod([Math.sin(a)*.12,1.61,Math.cos(a)*.095],
      [Math.sin(a)*(royal?.40:.18),royal?1.98:1.84,Math.cos(a)*.20-.10],.074,.007,crest,5);
  }
  if (worker) {
    s.ellipsoid([0,.89,-.24],[.25,.29,.17],p.honey);
    hand.rod([.46,.45,.15],[.50,1.28,.22],.045,.055,p.wood);
    hand.block([.50,1.29,.22],[.30,.15,.17],p.slate);
  } else if (priest) {
    const jewel=kind==='forest-high-priest' ? p.ice : kind==='forest-joker' ? p.ember : p.amethyst;
    s.cloth([[-.28,.95,.15],[.24,.95,.15],[.20,.39,.22],[-.12,.27,.21],[-.25,.46,.20]],cloth,[0,0,1]);
    hand.rod([.49,.12,.15],[.50,1.68,.24],.049,.047,p.heartwood);
    for (const side of [-1,1]) hand.rod([.50,1.49,.23],[.50+side*.17,1.82,.23],.052,.013,p.honey);
    crystal(hand,.50,1.62,.24,.115,.29,jewel);
    if (kind==='forest-joker') {
      s.ellipsoid([0,1.43,.17],[.21,.27,.13],p.endGrain,5);
      for(const side of [-1,1]) s.ellipsoid([side*.091,1.47,.29],[.048,.034,.02],p.tar,5);
    } else if (kind==='forest-high-priest') pennant(s,[-.27,.80,-.18],1.04,.41,p.blueLight);
  } else if (kind==='forest-trapper') {
    s.ellipsoid([-.39,.78,.17],[.27,.27,.23],p.slate,6);
    for (const dx of [-.13,0,.13]) s.plank([-.39+dx,.58,.31],[-.39+dx,.97,.29],.025,p.honey);
    hand.rod([.47,.71,.15],[.55,1.37,.18],.06,.025,p.wood);
    hand.rod([.55,1.37,.18],[.73,1.52,.17],.035,.017,p.leather);
  } else if (kind==='forest-king') {
    hand.rod([.46,.52,.13],[.49,1.28,.22],.065,.059,p.honey);
    hand.block([.50,1.31,.22],[.49,.33,.33],p.iron,.075);
    hand.block([.50,1.31,.22],[.12,.36,.36],p.brass);
    s.ellipsoid([-.44,.94,.13],[.20,.28,.12],p.brass);
  } else {
    forestAxe(hand,1,kind==='forest-emperor');
    if (kind==='forest-berserker' || kind==='forest-emperor') forestAxe(s,-1,kind==='forest-emperor');
    if (kind==='forest-warlord' || kind==='forest-emperor') {
      pennant(s,[-.32,.69,-.18],1.23,.45,royal?p.gold:p.wine);
      s.block([-.28,1.15,.01],[.34,.23,.35],p.brass,.055);
    }
  }
  return [s,hand.localize(),boot('left-leg',-.16,skin,p.leather),boot('right-leg',.16,skin,p.leather)];
}

function crescent(s:Carving, at:Point, size:number, color:Paint) {
  const [x,y,z]=at;
  const rim=(i:number,inner:boolean):Point=>{
    const a=-1.90+i*3.80/8;
    return [x+size*((inner?.67:1)*Math.cos(a)+(inner?-.18:0)),y+size*Math.sin(a),z];
  };
  for(let i=0;i<8;i++) s.cloth([rim(i,false),rim(i+1,false),rim(i+1,true),rim(i,true)],color,[0,0,1]);
}

function starElf(kind:'shooter'|'runner'|'druid'|'mist'|'nebula'):Carving[] {
  const s=new Carving(), spectral=kind==='nebula' || kind==='mist', mage=kind==='druid' || spectral;
  const skin=spectral ? 0x9abcd9 : 0xb5a1cb, tunic=kind==='runner'?0x546583:kind==='druid'?0x497966:0x544875;
  s.column(0,0,[[mage?.16:.48,mage?.32:.21,.18],[.71,.22,.16],[1.08,.27,.18]],7,tunic);
  s.rod([0,1.04,0],[0,1.26,.02],.102,.075,skin);
  s.ellipsoid([0,1.37,.02],[.19,.23,.16],skin);
  s.ellipsoid([0,1.50,-.035],[.20,.16,.17],spectral?p.slate:p.amethyst);
  for(const side of [-1,1]) {
    s.rod([side*.15,1.39,.02],[side*.36,1.54,-.06],.065,.006,skin,5);
    s.ellipsoid([side*.071,1.39,.16],[.035,.024,.021],p.ice,5,true);
    s.rod([side*.22,1.05,0],[side*.38,.80,.10],.091,.068,tunic);
    s.rod([side*.38,.80,.10],[side*.43,.90,.19],.069,.055,skin);
    if (!mage) s.rod([side*.12,.55,0],[side*.13,.35,0],.102,.091,tunic);
  }
  s.column(0,0,[[.65,.23,.17],[.72,.235,.177]],8,p.brass);
  s.cloth([[-.23,1.07,-.11],[.23,1.07,-.11],[.29,.40,-.31],[.06,.23,-.36],[-.28,.37,-.30]],spectral?p.blueLight:p.wine,[0,0,-1]);
  if(kind==='shooter') {
    for(const side of [-1,1]) {
      s.rod([.43,.87,.19],[.48,.87+side*.42,.27],.049,.034,p.honey);
      s.rod([.48,.87+side*.42,.27],[.42,.87+side*.65,.04],.037,.012,p.goldLight);
    }
    s.rod([.42,.22,.04],[.42,1.52,.04],.012,.012,p.pale,4);
    s.rod([-.31,.72,-.16],[-.19,1.37,-.26],.11,.105,p.leather);
  } else if(kind==='runner') {
    for(const side of [-1,1]) {
      s.rod([side*.41,.84,.16],[side*.49,1.07,.29],.05,.047,p.wood);
      s.rod([side*.49,1.05,.27],[side*.67,1.43,.41],.084,.007,p.brightSteel,4);
    }
    s.rod([0,1.52,-.05],[0,1.20,-.38],.11,.04,p.wine);
  } else if(kind==='druid') {
    s.rod([.45,.06,.15],[.45,1.78,.17],.045,.039,p.wood);
    for(const side of [-1,1]) s.rod([.45,1.56,.17],[.45+side*.16,1.88,.09],.05,.007,p.honey);
    crystal(s,.45,1.69,.17,.087,.28,p.teal);
    s.rod([0,1.25,.13],[0,.94,.19],.115,.035,p.pale);
  } else {
    const glow=kind==='mist'?p.ice:p.lilac;
    for(let i=0;i<5;i++) {
      const a=i*TAU/5;
      s.rod([Math.cos(a)*.18,.53,Math.sin(a)*.14],[Math.cos(a+.6)*.37,.10,Math.sin(a+.6)*.29],.11,.007,tunic,5);
      s.ellipsoid([Math.cos(a)*.42,1.26+i*.074,Math.sin(a)*.30],[.046,.066,.046],glow,5,true);
    }
    if(kind==='nebula') crescent(s,[0,1.52,-.09],.43,p.lilac);
    else crystal(s,.45,.91,.20,.13,.33,p.ice);
  }
  return mage ? [s] : [s,boot('left-leg',-.13,tunic,p.leather),boot('right-leg',.13,tunic,p.leather)];
}

function moonDancer():Carving[] {
  const parts=creature('beast',0x4b536e,p.slate), s=parts[0];
  s.ellipsoid([0,.61,0],[.36,.31,.51],0x4b536e);
  for(const side of [-1,1]) s.rod([side*.13,.92,.69],[side*.14,.69,.76],.053,.005,p.pale);
  rider(s,.78,0xb69dc7,p.amethyst,p.slate);
  crescent(s,[.31,1.13,.27],.30,p.brightSteel);
  return parts;
}

function galaxyBeast(crow:boolean):Carving[] {
  if (crow) {
    const s=new Carving();
    s.ellipsoid([0,1.10,0],[.25,.24,.43],0x35374b);
    s.ellipsoid([0,1.38,.29],[.17,.18,.17],0x42435c);
    s.rod([0,1.37,.38],[0,1.31,.65],.089,.009,p.iron);
    s.rod([0,1.12,-.25],[0,.93,-.82],.15,.029,0x454c68,5);
    for(const side of [-1,1]) s.ellipsoid([side*.111,1.41,.395],[.034,.030,.027],p.lilac,5,true);
    return [s,...wings(1.13,1.18,0x3b4158,p.slate,1,[0x4c5671,0x39394e])];
  }
  const parts=creature('beast',0x615871,0x4e485c,1.28),s=parts[0];
  s.ellipsoid([0,.88,.09],[.48,.44,.59],0x615871);
  s.ellipsoid([0,1.11,.75],[.23,.14,.18],0x9b8794);
  for(const side of [-1,1]) {
    s.ellipsoid([side*.24,1.40,.61],[.105,.11,.063],0x615871);
    s.rod([side*.30,.98,.13],[side*.46,1.16,.14],.077,.015,p.lilac,5);
  }
  return parts;
}

function nightStar():Carving[] {
  const s=new Carving();
  s.column(0,0,[[.03,.78,.78],[.14,.84,.84],[.26,.72,.72]],10,0x414864);
  for(let i=0;i<8;i++) {
    const a=i*TAU/8, x=Math.cos(a), z=Math.sin(a);
    s.rod([x*.37,.27,z*.37],[x*.68,.27,z*.68],.034,.018,p.goldLight,5);
    if(i%2===0) crystal(s,x*.54,.27,z*.54,.086,.29,p.lilac);
  }
  s.ellipsoid([0,.63,0],[.19,.19,.19],p.ice,8,true);
  crescent(s,[-.12,.71,-.07],.36,p.gold);
  return [s];
}

function stellarCentaur(creator:boolean):Carving[] {
  const s=new Carving(), coat=creator?0x648da5:0x697e88, skin=creator?0xacd8d9:0xb5a3c7;
  s.ellipsoid([0,.58,0],[.32,.26,.52],coat,8);
  s.ellipsoid([0,.99,.29],[.23,.36,.18],creator?p.slate:p.amethyst);
  s.ellipsoid([0,1.46,.30],[.18,.23,.16],skin);
  for(const side of [-1,1]) {
    s.rod([side*.14,1.48,.27],[side*.34,1.58,.21],.06,.006,skin,5);
    s.rod([side*.19,1.15,.29],[side*.36,.96,.43],.09,.068,skin);
    s.ellipsoid([side*.072,1.48,.45],[.038,.026,.021],p.ice,5,true);
    if (creator) {
      s.rod([side*.10,1.63,.27],[side*.37,1.92,.14],.071,.041,p.goldLight);
      s.rod([side*.37,1.92,.14],[side*.42,2.16,.22],.041,.006,p.goldLight);
      s.rod([side*.33,1.87,.17],[side*.51,2.00,.10],.04,.006,p.goldLight);
    }
  }
  s.rod([0,.63,-.39],[0,.41,-.78],.082,.023,coat);
  s.rod([.35,.45,.39],[.42,1.79,.48],.045,.039,p.wood);
  if(creator) crystal(s,.42,1.70,.48,.14,.35,p.ice);
  else s.rod([.42,1.72,.48],[.44,2.14,.52],.092,.006,p.brightSteel,4);
  return [s,...critterLegs(.52,.22,.32,coat,p.iron)];
}

function moonlightDragon():Carving[] {
  const s=new Carving();
  s.ellipsoid([0,1.11,0],[.23,.25,.41],p.amethyst);
  s.ellipsoid([0,1.39,.32],[.20,.19,.21],p.lilac);
  s.rod([0,1.12,-.28],[.12,1.01,-.81],.15,.043,p.amethyst);
  s.rod([.12,1.01,-.81],[.29,1.21,-1.01],.044,.008,p.lilac);
  for(const side of [-1,1]) {
    s.rod([side*.12,1.50,.23],[side*.26,1.72,.12],.069,.008,p.ice,5);
    s.ellipsoid([side*.128,1.43,.46],[.039,.035,.031],p.goldLight,5,true);
  }
  const flight=wings(1.18,1.19,p.teal,p.lilac);
  for (const [i,wing] of flight.entries()) {
    const side=i===0?-1:1;
    wing.ellipsoid([side*.55,.23,.013],[.15,.047,.10],p.ice,6,true);
    wing.ellipsoid([side*.40,.12,-.23],[.11,.045,.077],p.amethyst,6);
  }
  return [s,...flight];
}

const recipes: Partial<Record<ModelKind, () => Carving[]>> = {
  base: towerBase, arrow: towerArrow, cannon: towerCannon, arcane: towerArcane,
  builder, wisp, clockwerk, acolyte, militia, 'wind-rider': windRider, ship,
  'animal-caller': () => sheep(true), 'critter-maze': mazingTower, 'critter-black-sheep': () => sheep(false),
  'critter-stag': () => critter('critter-stag'), 'critter-frog': () => critter('critter-frog'),
  'critter-penguin': () => critter('critter-penguin'), 'critter-pig': () => critter('critter-pig'),
  'critter-lizard': () => critter('critter-lizard'), 'critter-snow-owl': () => critter('critter-snow-owl'),
  'gnoll-builder': () => gnollModel('gnoll-builder'), gnoll: () => gnollModel('gnoll'),
  'gnoll-brute': () => gnollModel('gnoll-brute'), 'gnoll-elite': () => gnollModel('gnoll-elite'),
  'gnoll-poacher': () => gnollModel('gnoll-poacher'), 'gnoll-assassin': () => gnollModel('gnoll-assassin'),
  'gnoll-warden': () => gnollModel('gnoll-warden'), 'gnoll-leader': () => gnollModel('gnoll-leader'),
  'aerial-worker':aerialWorker, 'aviary-hippogryph':()=>raptor('hippogryph'), 'aviary-gargoyle':()=>wingedHumanoid(false),
  'aviary-gyrocopter':gyrocopter, 'aviary-gryphon-rider':()=>raptor('gryphon'), 'aviary-batrider':batRider,
  'aviary-harpy':()=>wingedHumanoid(true), 'aviary-wyvern':()=>wingedSerpent('wyvern'),
  'aviary-chimera':()=>wingedSerpent('chimera'), 'aviary-phoenix':()=>raptor('phoenix'),
  'chaos-peon':()=>orcWarrior('orc-peon',true), 'outland-grunt':()=>orcWarrior('orc-grunt',true),
  'outland-hatchling':()=>wingedSerpent('hatchling'), 'outland-nether-drake':()=>wingedSerpent('drake'),
  'outland-warlock':felWarlock, 'outland-raider':wolfRaider, 'outland-champion':felChampion,
  'outland-warmachine':infernalCannon, 'outland-rend':()=>orcWarrior('outland-rend',true), 'outland-magtheridon':pitLord,
  'dwarf-miner':miner, 'dwarf-undead':dwarfUndead, 'dwarf-mortar':dwarfMortars,
  'dwarf-hunter':()=>dwarfHunter(false), 'dwarf-golden-hunter':()=>dwarfHunter(true),
  'dwarf-mountain':()=>mineGolem(false), 'dwarf-blacksmith':blacksmith, 'dwarf-warrior':dwarfWarrior,
  'dwarf-flying':()=>gyrocopter(true), 'dwarf-golem':()=>mineGolem(true), 'dwarf-king':kingStatue,
  'goblin-airship':goblinAirship, 'goblin-factory':pocketWorkshop, 'goblin-sappers':goblinSappers,
  'goblin-minelayer':goblinMinelayer, 'goblin-shredder':ironShredder, 'goblin-alchemist':goblinAlchemist,
  'goblin-blademaster':()=>goblinBlade(false), 'goblin-tinker':goblinTinker,
  'mecha-goblin':mechaGoblin, 'goblin-mirror':()=>goblinBlade(true),
  'forest-troll-builder':()=>forestTroll('forest-troll-builder'), 'forest-troll':()=>forestTroll('forest-troll'),
  'forest-berserker':()=>forestTroll('forest-berserker'), 'forest-trapper':()=>forestTroll('forest-trapper'),
  'forest-shadow-priest':()=>forestTroll('forest-shadow-priest'), 'forest-warlord':()=>forestTroll('forest-warlord'),
  'forest-high-priest':()=>forestTroll('forest-high-priest'), 'forest-joker':()=>forestTroll('forest-joker'),
  'forest-king':()=>forestTroll('forest-king'), 'forest-emperor':()=>forestTroll('forest-emperor'),
  'galaxy-nebula':()=>starElf('nebula'), 'galaxy-shooter':()=>starElf('shooter'), 'galaxy-dancer':moonDancer,
  'galaxy-druid':()=>starElf('druid'), 'galaxy-bear':()=>galaxyBeast(false), 'galaxy-crow':()=>galaxyBeast(true),
  'galaxy-night-star':nightStar, 'galaxy-chaser':()=>stellarCentaur(false), 'galaxy-runner':()=>starElf('runner'),
  'galaxy-mist':()=>starElf('mist'), 'galaxy-moonlight':moonlightDragon, 'galaxy-creator':()=>stellarCentaur(true),
  'orc-peon':()=>orcWarrior('orc-peon'), 'orc-grunt':()=>orcWarrior('orc-grunt'), 'orc-headhunter':()=>orcWarrior('orc-headhunter'),
  'orc-berserker':()=>orcWarrior('orc-berserker'), 'orc-barrelmaster':()=>orcWarrior('orc-barrelmaster'), 'orc-tauren':()=>orcWarrior('orc-tauren'),
  'orc-chieftain':()=>orcWarrior('orc-chieftain'), 'orc-rexxar':()=>orcWarrior('orc-rexxar'), 'orc-rokhan':()=>orcWarrior('orc-rokhan'),
  'orc-thrall':()=>orcWarrior('orc-thrall'), ward:serpentWard, hawk:spiritHawk, misha:()=>creature('beast',p.heartwood,p.honey,1.27),
  huffer:quillbeast,
  'tauren-mystic':() => creature('caster',0xb4aca1,0x537679,1.15), grunt:() => creature('brute',0x6a9755,p.iron),
  'makrura-snapper':() => creature('crab',0xbb6650,p.copper), mutant:() => creature('brute',0x81976a,p.wine,1.28),
  'mini-tank':() => creature('tank',p.copper,p.iron,.81), 'enraged-yeti':() => creature('brute',p.snow,p.ice,1.22),
  'faceless-brute':() => creature('brute',0x719a99,p.violet,1.14), 'stampeding-reptile':() => creature('lizard',0xb46d48,p.brass,1.25),
  nymph:() => creature('nymph',0xc9aa89,0x647e52,1.12), 'matured-dragon':() => creature('dragon',0x7899b2,p.ice),
  'merfolk-champion':() => creature('hunter',0x549985,p.gold,1.24), 'eternal-spirit':() => creature('spirit',0x99d6d9,0x6b8ea3),
  'granite-golem':() => creature('golem',0x8b9691,p.slate,1.32), 'walking-corpse':() => creature('brute',0x929777,p.leather),
  'adult-dragon':() => creature('dragon',0x557fa8,p.goldLight,1.16), bear:() => creature('beast',p.heartwood,p.honey,1.27),
  'heavy-tank':() => creature('tank',p.blue,p.brass,1.13), 'big-game-hunter':() => creature('hunter',0x779972,p.wine),
  assassin:() => creature('hunter',0x9583ac,p.iron), 'ancient-dragon':() => creature('dragon',0xa8cedb,p.pale,1.29),
  'steel-golem':() => creature('golem',p.steel,p.brightSteel,1.36), 'demonic-minion':() => creature('demon',0x9182b3,p.iron),
  'fire-spirit':() => creature('spirit',p.ember,0xa94930,1.24), 'demon-queen':() => creature('demon',0x717fae,p.gold,1.22),
  'nether-dragon':() => creature('dragon',0x77629c,0xb6e5ba,1.21), 'blood-golem':() => creature('golem',0xac686b,p.wine,1.43),
  'big-bad-ogre':() => creature('brute',0xcf9d78,p.brass,1.43), 'snap-dragon':() => creature('lizard',0x528b6a,p.goldLight,1.22),
  zergling:() => creature('crab',0x806b6d,0xd7b495,.88), archimonde,
};
const carvings = new Map<ModelKind, Carving[]>();
interface SceneArt { solid: StandardMaterial; light: StandardMaterial; geometries: Map<string, Geometry>; instanceSources: Map<string,Mesh>; }
const sceneArt = new WeakMap<Scene, SceneArt>();
const animationRigs = new WeakMap<TransformNode, { kind: ModelKind; parts: Map<string, TransformNode>; }>();

function paletteFor(scene: Scene): SceneArt {
  const cached = sceneArt.get(scene);
  if (cached) return cached;
  const solid = new StandardMaterial('miniatures-paint', scene);
  solid.diffuseColor = Color3.White();
  solid.specularColor = new Color3(.065, .071, .073);
  solid.specularPower = 48;
  const light = new StandardMaterial('miniatures-luminous-paint', scene);
  light.diffuseColor = Color3.White();
  light.specularColor = Color3.Black();
  light.disableLighting = true;
  light.emissiveColor = Color3.White();
  const art = { solid, light, geometries: new Map<string, Geometry>(), instanceSources: new Map<string,Mesh>() };
  sceneArt.set(scene, art);
  return art;
}

function geometryFor(scene: Scene, art: SceneArt, key: string, source: Surface): Geometry {
  const existing = art.geometries.get(key);
  if (existing && !existing.isDisposed()) return existing;
  const data = new VertexData();
  data.positions = source.positions;
  data.colors = source.colors;
  data.normals = source.normals;
  data.indices = source.indices;
  const geometry = new Geometry(key, scene, data, false);
  art.geometries.set(key, geometry);
  return geometry;
}

function createModel(scene: Scene, kind: ModelKind, batch = false): TransformNode {
  const instanced = batch && scene.getEngine().getCaps().instancedArrays;
  const root = new TransformNode(kind, scene);
  let design = carvings.get(kind);
  if (!design) {
    const recipe = recipes[kind];
    design = recipe ? recipe() : elementalTower(kind as TowerId);
    carvings.set(kind, design);
  }
  const art = paletteFor(scene);
  const parts = new Map<string, TransformNode>();
  for (const part of design) {
    const pivot = new TransformNode(part.name, scene);
    pivot.parent = root;
    pivot.position.set(...part.pivot);
    parts.set(part.name, pivot);
    for (const layer of ['solid', 'light'] as const) {
      const source = part[layer];
      if (!source.indices.length) continue;
      const name = `${kind}-${part.name}-${layer}`;
      let mesh = instanced ? art.instanceSources.get(name) : undefined;
      if (!mesh) {
        mesh = new Mesh(name,scene);
        geometryFor(scene,art,name,source).applyToMesh(mesh);
        mesh.material = art[layer];
        mesh.useVertexColors = true;
        mesh.hasVertexAlpha = false;
        mesh.receiveShadows = layer === 'solid';
        if (instanced) {
          mesh.isVisible = mesh.isPickable = false;
          mesh.freezeWorldMatrix();
          art.instanceSources.set(name,mesh);
        }
      }
      // Joints still animate and pick independently. Matching joints share a GPU draw.
      const joint = instanced ? new InstancedMesh(name,mesh) : mesh;
      joint.parent = pivot;
    }
  }
  animationRigs.set(root, { kind, parts });
  return root;
}

export function createTowerModel(scene: Scene, kind: TowerModelKind, batch = false): TransformNode { return createModel(scene,kind,batch); }
export function createCreepModel(scene: Scene, kind: CreepModelKind, batch = false): TransformNode {
  return createModel(scene,kind,batch);
}
export function createBuilderModel(scene: Scene, race: RaceId = 'human', batch = false): TransformNode { return createModel(scene,RACES[race].portrait,batch); }
export function createSummonModel(scene: Scene, kind: SummonKind): TransformNode { return createModel(scene,kind); }
export function createShipModel(scene: Scene): TransformNode { return createModel(scene, 'ship'); }

/** Pose the visual joints without moving the gameplay root. Time is in seconds. */
export function animateUnitModel(root: TransformNode, seconds: number, moving = true): void {
  const rig = animationRigs.get(root);
  if (!rig) return;
  const { kind, parts } = rig;
  if (kind === 'wisp') {
    parts.get('spirit')!.position.y = .052 * Math.sin(seconds * 3.8);
    const motes = parts.get('motes')!;
    motes.position.y = .62 + .065 * Math.sin(seconds * 3.8 + .6);
    motes.rotation.y = seconds * 2.2;
  } else if (parts.has('rotor')) {
    parts.get('rotor')!.rotation.y = seconds*21;
  } else if (parts.has('left-wing')) {
    const flap = .14 + .40 * Math.sin(seconds * (kind === 'juvenile-phoenix' ? 7 : 5.3));
    parts.get('left-wing')!.rotation.z = -flap;
    parts.get('right-wing')!.rotation.z = flap;
  } else if (parts.has('fore-left')) {
    const stride = moving ? .48*Math.sin(seconds*7.6) : 0;
    parts.get('fore-left')!.rotation.x = parts.get('hind-right')!.rotation.x = stride;
    parts.get('fore-right')!.rotation.x = parts.get('hind-left')!.rotation.x = -stride;
  } else if (parts.has('left-leg')) {
    const pace = seconds * (kind === 'clockwerk' ? 9.1 : 7.2);
    const stride = moving ? .48 * Math.sin(pace) : 0;
    parts.get('left-leg')!.rotation.x = stride;
    parts.get('right-leg')!.rotation.x = -stride;
    parts.get('body')!.position.y = moving ? .024 * Math.abs(Math.cos(pace)) : 0;
  } else if (kind === 'eternal-spirit' || kind === 'fire-spirit' || kind === 'galaxy-nebula' || kind === 'galaxy-mist') {
    parts.get('body')!.position.y = .10+.1*Math.sin(seconds*3.2);
  } else if (kind === 'acolyte' || kind === 'tauren-mystic') {
    parts.get('body')!.position.y = .016 * Math.sin(seconds * (moving ? 5.9 : 2.1));
  }
}

export function foldFlightWings(root: TransformNode, amount: number) {
  const parts = animationRigs.get(root)?.parts;
  if (!parts?.has('left-wing')) return;
  parts.get('left-wing')!.rotation.z = -.87*amount;
  parts.get('right-wing')!.rotation.z = .87*amount;
}

export function animateTowerAttack(root: TransformNode, heading: number, secondsSinceLaunch: number) {
  const rig = animationRigs.get(root);
  if (!rig) return;
  const {kind,parts} = rig;
  const animal = parts.get('animal');
  if (animal) {
    root.rotation.y = heading;
    const spring = Math.sin(Math.min(1,Math.max(0,secondsSinceLaunch/.26))*Math.PI);
    animal.position.y = .09*spring;
    animal.rotation.x = -.10*spring;
    return;
  }
  if (parts.has('weapon-hand')) {
    root.rotation.y = heading;
    const swing = Math.sin(Math.min(1,Math.max(0,secondsSinceLaunch/.30))*Math.PI);
    parts.get('weapon-hand')!.rotation.x = -.67*swing;
    parts.get('body')!.rotation.x = .12*swing;
    return;
  }
  if (kind.startsWith('aviary-') || kind.startsWith('outland-') || kind.startsWith('dwarf-') || kind.startsWith('goblin-') || kind.startsWith('galaxy-')) {
    root.rotation.y = heading;
    return;
  }
  if (kind !== 'cannon' && kind !== 'siege-engine' && kind !== 'knight') return;
  const part = parts.get(kind === 'cannon' ? 'turret' : 'body')!;
  const phase = Math.min(1,Math.max(0,secondsSinceLaunch/(kind==='knight' ? .30 : .23)));
  const kick = Math.min(1,phase/.16)*(1-phase)**2;
  const travel = kick*(kind==='knight' ? .64 : -.33);
  part.rotation.y = heading;
  part.rotation.x = kick*(kind==='knight' ? .18 : -.14);
  part.position.x = Math.sin(heading)*travel;
  part.position.z = Math.cos(heading)*travel;
}
