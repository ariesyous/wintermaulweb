import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';

type Point = [number, number, number];
type Footprint = { x: number; z: number; size: number };
const UP: Point = [0, 1, 0];
const TURN = Math.PI * 2;
const SEA = -0.94;
const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));

function smooth(low: number, high: number, value: number): number {
  const t = clamp((value - low) / (high - low));
  return t * t * (3 - 2 * t);
}

function mixColor(first: number, second: number, blend: number): number {
  const t = clamp(blend);
  const channel = (shift: number) => Math.round(((first >> shift) & 255) * (1 - t) + ((second >> shift) & 255) * t);
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

class PaintRandom {
  constructor(private state = 0x27f0a34b) {}

  value(): number {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return this.state / 4294967296;
  }

  between(min: number, max: number): number {
    return min + (max - min) * this.value();
  }
}

function unitNormal(a: Point, b: Point, c: Point): Point {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const cx = c[0] - a[0], cy = c[1] - a[1], cz = c[2] - a[2];
  const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx;
  const length = Math.hypot(nx, ny, nz) || 1;
  return [nx / length, ny / length, nz / length];
}

/** Bake the scenery by material. A forest of spruces costs a single draw call. */
class PaintedMesh {
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];

  triangle(a: Point, b: Point, c: Point, color: number, face: Point | null = UP, colorB = color, colorC = color, alpha: Point = [1, 1, 1]): void {
    const normal = unitNormal(a, b, c);
    const inward = face !== null && normal[0] * face[0] + normal[1] * face[1] + normal[2] * face[2] < 0;
    const sign = inward ? -1 : 1;
    const index = this.positions.length / 3;
    this.positions.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) this.normals.push(normal[0] * sign, normal[1] * sign, normal[2] * sign);
    const tones = [color, colorB, colorC];
    for (let i = 0; i < 3; i++) {
      const tone = tones[i];
      this.colors.push(((tone >> 16) & 255) / 255, ((tone >> 8) & 255) / 255, (tone & 255) / 255, alpha[i]);
    }
    this.indices.push(index, index + (inward ? 1 : 2), index + (inward ? 2 : 1));
  }

  quad(a: Point, b: Point, c: Point, d: Point, color: number, face: Point = UP): void {
    this.triangle(a, b, c, color, face);
    this.triangle(a, c, d, color, face);
  }

  finish(name: string, scene: Scene, material: StandardMaterial, translucent = false): void {
    if (this.indices.length === 0) return;
    const mesh = new Mesh(name, scene);
    const data = new VertexData();
    data.positions = this.positions;
    data.normals = this.normals;
    data.indices = this.indices;
    data.colors = this.colors;
    if (material.diffuseTexture) {
      const uvs: number[] = [];
      for (let i = 0; i < this.positions.length; i += 3) uvs.push(this.positions[i] / 10.8, this.positions[i + 2] / 10.8);
      data.uvs = uvs;
    }
    data.applyToMesh(mesh);
    mesh.material = material;
    mesh.useVertexColors = true;
    mesh.hasVertexAlpha = translucent;
    mesh.isPickable = false;
    mesh.receiveShadows = !translucent;
    mesh.freezeWorldMatrix();
  }
}

function block(mesh: PaintedMesh, x: number, y: number, z: number, width: number, height: number, depth: number, tone: number, turn = 0, top = tone): void {
  const cs = Math.cos(turn), sn = Math.sin(turn);
  const corner = (dx: number, dy: number, dz: number): Point => [x + dx * cs - dz * sn, y + dy, z + dx * sn + dz * cs];
  const bottom = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([dx, dz]) => corner(dx * width / 2, 0, dz * depth / 2));
  const lid = bottom.map(([px, py, pz]): Point => [px, py + height, pz]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const out: Point = [(bottom[i][0] + bottom[j][0]) / 2 - x, 0, (bottom[i][2] + bottom[j][2]) / 2 - z];
    mesh.quad(bottom[i], bottom[j], lid[j], lid[i], tone, out);
  }
  mesh.quad(lid[0], lid[1], lid[2], lid[3], top);
}

function cone(mesh: PaintedMesh, x: number, y: number, z: number, bottom: number, top: number, height: number, sides: number, color: number, turn = 0): void {
  for (let i = 0; i < sides; i++) {
    const a = turn + i * TURN / sides, b = turn + (i + 1) * TURN / sides;
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    const p: Point = [x + ca * bottom, y, z + sa * bottom];
    const q: Point = [x + cb * bottom, y, z + sb * bottom];
    const r: Point = [x + cb * top, y + height, z + sb * top];
    const s: Point = [x + ca * top, y + height, z + sa * top];
    mesh.quad(p, q, r, s, color, [ca + cb, 0.15, sa + sb]);
    if (top > 0) mesh.triangle([x, y + height, z], s, r, color);
  }
}

function shore(x: number): number {
  return -23.4 + 1.55 * Math.sin(x * 0.22 - 0.5) + 0.68 * Math.sin(x * 0.57 + 0.4);
}

function relief(x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x) - 13.1);
  const dz = Math.max(0, z - 23);
  const edge = Math.hypot(dx, dz);
  const ridge = 1.55 + 0.66 * Math.sin(x * 0.38 + z * 0.21) + 0.5 * Math.sin(z * 0.59 - x * 0.14);
  const upland = smooth(0, 7.5, edge) * ridge + smooth(8, 30, edge) * (2 + 2 * Math.cos(z * 0.17 + x * 0.12));
  return -2.9 + (2.9 + upland) * smooth(shore(x) - 2.1, shore(x) + 1.8, z);
}

function roadX(z: number): number {
  return .69 * Math.sin(z * .28) + .38 * Math.sin(z * .52 - .4);
}

function snowColor(x: number, z: number): number {
  const drift = .5 + .26 * Math.sin(x * .32 + z * .15) + .23 * Math.sin(z * .36 - x * .25) + .17 * Math.cos(x * .84 - z * .36);
  let snow = mixColor(0x91adbe, 0xe6e9df, smooth(.03, .92, drift));
  const margin = smooth(7, 20, Math.abs(x)) * (.30 + .52 * (1 - drift));
  snow = mixColor(snow, 0x516e73, margin);
  const frost = Math.sin(.42 * x - .27 * z) + .64 * Math.cos(z * .7 + x * .17);
  snow = mixColor(snow, 0x81acba, .43 * smooth(.5, 1.44, frost));
  const roadEdge = Math.abs(x - roadX(z)) + .32 * Math.sin(z * .98 + x * .5);
  const track = (1 - smooth(1.46, 3.05, roadEdge)) * (1 - smooth(23, 29, z));
  const gravel = mixColor(0x65777e, 0x9a9b87, .48 + .47 * Math.sin(x * .62 + z * .29));
  return mixColor(mixColor(snow, gravel, track), 0x50696c, 0.7 * (1 - smooth(shore(x) - .5, shore(x) + 1.5, z)));
}

/** A seamless brush texture for wind-packed snow. Mipmaps keep its fine strokes quiet at map scale. */
function snowGrain(scene: Scene): RawTexture {
  const size = 256;
  const random = new PaintRandom(53683);
  const field = (cols: number, rows: number) => {
    const samples = Float32Array.from({ length: rows * cols }, () => random.value() * 2 - 1);
    return (u: number, v: number) => {
      const x = u * cols, z = v * rows, ix = Math.floor(x), iz = Math.floor(z);
      const tx = smooth(0, 1, x - ix), tz = smooth(0, 1, z - iz);
      const at = (a: number, b: number) => samples[((b % rows + rows) % rows) * cols + (a % cols + cols) % cols];
      return (at(ix, iz) * (1 - tx) + at(ix + 1, iz) * tx) * (1 - tz)
        + (at(ix, iz + 1) * (1 - tx) + at(ix + 1, iz + 1) * tx) * tz;
    };
  };
  const cloud = field(8, 11), striae = field(13, 39), crystal = field(38, 68);
  const pixels = new Uint8Array(size * size * 4);
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = z / size, direction = v + u + .026 * Math.sin(u * TURN);
      const wind = striae(u, direction), ice = crystal(u, direction);
      const grain = Math.round(clamp(241 + 12 * cloud(u, v) + 15 * wind + 8 * ice - 9 * smooth(.62, .91, Math.abs(wind)) + random.between(-2, 2), 193, 255));
      const i = (z * size + x) * 4;
      pixels[i] = grain - 2;
      pixels[i + 1] = grain;
      pixels[i + 2] = Math.min(255, grain + 3);
      pixels[i + 3] = 255;
    }
  }
  const texture = RawTexture.CreateRGBATexture(pixels, size, size, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
  return texture;
}

function paintedGround(land: PaintedMesh, water: PaintedMesh, random: PaintRandom): void {
  const size = 2;
  const width = 53, depth = 51;
  const rows: Point[][] = [];
  for (let z = 0; z < depth; z++) {
    const row: Point[] = [];
    for (let x = 0; x < width; x++) {
      const px = (x - (width - 1) / 2) * size + random.between(-.32, .32);
      const pz = (z - (depth - 1) / 2) * size + random.between(-.32, .32);
      row.push([px, relief(px, pz), pz]);
    }
    rows.push(row);
  }
  const landTri = (a: Point, b: Point, c: Point) => {
    const tone = (p: Point) => snowColor(p[0], p[2]);
    land.triangle(a, b, c, tone(a), UP, tone(b), tone(c));
  };
  for (let z = 0; z < depth - 1; z++) {
    for (let x = 0; x < width - 1; x++) {
      const a = rows[z][x], b = rows[z][x + 1], c = rows[z + 1][x + 1], d = rows[z + 1][x];
      if ((x + z) % 2) {
        landTri(a, b, d);
        landTri(b, c, d);
      } else {
        landTri(a, b, c);
        landTri(a, c, d);
      }
    }
  }
  const seaColor = (x: number, z: number) => mixColor(0x174455, 0x49818a, 0.55 * smooth(-47, -22, z) + 0.16 * Math.sin(x * .3 - z * .5) + .15 * Math.cos(z * .83));
  for (let z = -55; z < -16; z += 3) {
    for (let x = -58; x < 58; x += 4) {
      const a: Point = [x, SEA, z], b: Point = [x + 4, SEA, z], c: Point = [x + 4, SEA, z + 3], d: Point = [x, SEA, z + 3];
      water.triangle(a, b, c, seaColor(x, z), UP, seaColor(x + 4, z), seaColor(x + 4, z + 3));
      water.triangle(a, c, d, seaColor(x, z), UP, seaColor(x + 4, z + 3), seaColor(x, z + 3));
    }
  }
}

function contactShadow(mesh: PaintedMesh, x: number, z: number, width: number, depth: number, opacity: number): void {
  const center: Point = [x, relief(x, z) + .06, z];
  const ring: Point[] = [];
  for (let i = 0; i < 12; i++) {
    const angle = TURN * i / 12;
    const px = x + Math.cos(angle) * width - Math.sin(angle) * depth * .3;
    const pz = z + Math.sin(angle) * depth;
    ring.push([px, relief(px, pz) + .06, pz]);
  }
  for (let i = 0; i < ring.length; i++) mesh.triangle(center, ring[i], ring[(i + 1) % ring.length], 0x143e4c, UP, 0x254451, 0x254451, [opacity, 0, 0]);
}

function spruceShadow(mesh: PaintedMesh, x: number, z: number, height: number, width: number): void {
  // The scene's sun points (0.58, -0.94, 0.32). Project the crown along that ray.
  const point = (t: number, spread: number): Point => {
    const px = x + height * .62 * t - .48 * width * spread;
    const pz = z + height * .34 * t + .88 * width * spread;
    return [px, relief(px, pz) + .072, pz];
  };
  const tiers = [[-.19, .08], [.08, .82], [.24, 1.02], [.30, .57], [.43, .79], [.49, .41], [.63, .59], [.68, .26], [.82, .35], [1.05, 0]];
  for (let i = 1; i < tiers.length; i++) {
    const [a, wa] = tiers[i - 1], [b, wb] = tiers[i];
    const color = 0x334e67, alphaA = .39 - Math.max(0, a) * .17, alphaB = .39 - b * .17;
    for (const side of [-1, 1]) {
      const p = point(a, 0), q = point(b, 0), r = point(b, wb * side), s = point(a, wa * side);
      mesh.triangle(p, q, r, color, UP, color, color, [alphaA, alphaB, .045]);
      mesh.triangle(p, r, s, color, UP, color, color, [alphaA, .045, .045]);
    }
  }
}

function spruce(mesh: PaintedMesh, shadows: PaintedMesh, tree: Footprint, random: PaintRandom): void {
  const { x, z, size: h } = tree;
  const y = relief(x, z) - .08;
  const width = h * random.between(.245, .305);
  const lean = h * random.between(-.042, .042);
  const frost = smooth(-.96, .90, .64 * Math.sin(x * .49 + z * .18) + .45 * Math.cos(z * .41) + random.between(-.62, .68));
  cone(mesh, x, y, z, width * .2, width * .1, h * .73, 6, 0x63503e);
  contactShadow(shadows, x + width * .15, z + width * .12, width * 1.31, width * 1.38, .37);
  spruceShadow(shadows, x, z, h, width);
  const tierCount = h > 4 ? 5 : 4;
  for (let tier = 0; tier < tierCount; tier++) {
    const t = tier / tierCount;
    const cx = x + lean * t, cz = z + .43 * lean * t;
    const base = y + h * (.18 + t * .78);
    const radius = width * (1 - t * .84);
    const top: Point = [cx + lean * .15, base + h * (.31 - t * .085), cz];
    if (tier === tierCount - 1) top[1] = y + h;
    const turn = random.between(0, TURN);
    const needles: Point[] = [], snow: Point[] = [];
    const count = 12;
    for (let i = 0; i < count; i++) {
      const long = i % 2 === 0;
      const a = turn + i * TURN / count + random.between(-.045, .045);
      const r = radius * (long ? random.between(.92, 1.10) : random.between(.64, .80));
      const dx = Math.cos(a) * r, dz = Math.sin(a) * r;
      const lip = base + h * (long ? random.between(-.032, .002) : random.between(.01, .045));
      needles.push([cx + dx, lip, cz + dz]);
      const cover = (long ? random.between(.77, .97) : random.between(.70, .90)) * (.72 + .28 * frost);
      snow.push([cx + dx * cover, lip + h * (.026 + .035 * (1 - t)), cz + dz * cover]);
    }
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      const out: Point = [needles[i][0] - cx, .16, needles[i][2] - cz];
      const hue = random.between(.15, .64) + t * .20;
      const green = mixColor(0x153f3b, 0x518477, hue + .09 * Math.sin(x));
      const litSnow = mixColor(0x91bdcd, 0xe9e8d8, frost * .74 + random.between(0, .18) + t * .25);
      const white = mixColor(green, litSnow, .23 + frost * .72 + t * .18);
      mesh.triangle([cx, base + h * .04, cz], needles[j], needles[i], mixColor(green, 0x14393a, .52), out);
      mesh.quad(needles[i], needles[j], snow[j], snow[i], green, out);
      mesh.triangle(snow[i], snow[j], top, white, UP, mixColor(white, 0x77a1ac, .13), mixColor(white, 0xc6d8cf, .22));
    }
  }
}

function crag(mesh: PaintedMesh, shadows: PaintedMesh, x: number, z: number, radius: number, height: number, random: PaintRandom): void {
  const y = relief(x, z) - .22;
  const sides = 7;
  const bottom: Point[] = [], shoulder: Point[] = [], top: Point[] = [];
  const turn = random.between(0, TURN), ratio = random.between(.63, 1.12);
  const leanX = random.between(-.28, .28) * radius, leanZ = random.between(-.22, .22) * radius;
  for (let i = 0; i < sides; i++) {
    const angle = turn + TURN * i / sides;
    const length = radius * random.between(.8, 1.18);
    const dx = Math.cos(angle) * length, dz = Math.sin(angle) * length * ratio;
    bottom.push([x + dx, y - .12, z + dz]);
    shoulder.push([x + dx * .87, y + height * random.between(.37, .58), z + dz * .87]);
    const cap = random.between(.36, .69);
    top.push([x + leanX + dx * cap, y + height * random.between(.69, .91), z + leanZ + dz * cap]);
  }
  const summit: Point = [x + leanX * 1.18, y + height, z + leanZ * 1.18];
  contactShadow(shadows, x + height * .27, z + height * .17, radius * 1.40 + height * .20, radius * ratio * 1.34, .47);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const direction: Point = [bottom[i][0] - x, .1, bottom[i][2] - z];
    const slate = mixColor(0x3b5262, 0x829aa0, random.between(.12, .74));
    mesh.quad(bottom[i], bottom[j], shoulder[j], shoulder[i], slate, direction);
    const ledge = mixColor(slate, 0x9bb4b6, random.between(.15, .52));
    mesh.triangle(shoulder[i], shoulder[j], top[i], ledge, direction);
    mesh.triangle(shoulder[j], top[j], top[i], mixColor(ledge, 0xaac1c3, random.between(.02, .45)), direction);
    const snow = mixColor(0x9ab3bb, 0xe1e2d3, random.between(.35, .88));
    mesh.triangle(top[i], top[j], summit, snow);
  }
}

function iceSpire(mesh: PaintedMesh, x: number, z: number, height: number, radius: number, random: PaintRandom): void {
  const y = relief(x, z);
  const axis = random.between(-.3, .3) * height;
  const turn = random.between(0, TURN);
  const apex: Point = [x + axis, y + height, z - axis * .26];
  const ring: Point[] = [], feet: Point[] = [];
  for (let i = 0; i < 5; i++) {
    const a = turn + i * TURN / 5;
    const dx = Math.cos(a) * radius, dz = Math.sin(a) * radius;
    feet.push([x + dx, y - .12, z + dz]);
    ring.push([x + axis * .72 + dx * .90, y + height * .73, z - axis * .18 + dz * .9]);
  }
  for (let i = 0; i < 5; i++) {
    const j = (i + 1) % 5, hue = random.between(.05, .88);
    mesh.quad(feet[i], feet[j], ring[j], ring[i], mixColor(0x428899, 0x95d6d6, hue), [feet[i][0] - x, .2, feet[i][2] - z]);
    mesh.triangle(ring[i], ring[j], apex, mixColor(0x80c7cc, 0xd3f1e7, hue));
  }
}

function perimeter(mesh: PaintedMesh, shade: PaintedMesh, random: PaintRandom): void {
  const rockGroups = [
    [-18, 19, 3.8, 5], [-22, 8, 4.6, 6.2], [-15.3, -.8, 2.4, 2.9],
    [-19, -11, 3.1, 4.3], [-23, -20, 3.8, 2.8], [-9, 28, 3.3, 4.8],
    [7, 28, 3.5, 4], [16, 21, 3.1, 2.9], [19, 8, 2.8, 2.4],
    [18.5, -5, 3.2, 2.4], [16, -18, 2.1, 1.9], [-30, 14, 6.4, 8.5],
    [-26, 30, 5.7, 7.7], [16, 36, 5, 5.8], [28, 22, 5, 4.9],
  ];
  for (const [x, z, radius, height] of rockGroups) {
    crag(mesh, shade, x, z, radius, height, random);
    for (let j = 0; j < 3; j++) {
      const t = random.between(0, TURN), size = radius * random.between(.25, .6);
      const px = x + Math.cos(t) * radius * .93, pz = z + Math.sin(t) * radius * .83;
      if (Math.abs(px) - size > 12.1 || pz - size > 19.2) crag(mesh, shade, px, pz, size, size * random.between(.74, 1.4), random);
    }
  }
  const stands = [
    [-16, 14, 4.0, 12], [-20, 4, 5.3, 17], [-16.5, -7, 4, 12],
    [-21, -16.5, 4.8, 11], [-9, 24.5, 4.3, 12], [7.9, 25.5, 4.7, 14],
    [17.2, 16, 4.3, 12], [19, 4, 4.2, 9], [17.3, -9.7, 4.2, 9],
    [23, -17, 4.7, 7], [-31, 1, 8, 18], [-22, 29, 6.6, 15],
    [0, 35, 7.5, 17], [24, 29, 7.5, 19], [-34, -14, 7.5, 12],
  ];
  const trees: Footprint[] = [];
  for (const [cx, cz, radius, count] of stands) {
    for (let i = 0; i < count * 3; i++) {
      const t = random.between(0, TURN), r = Math.sqrt(random.value()) * radius;
      const x = cx + Math.cos(t) * r, z = cz + Math.sin(t) * r;
      const size = random.between(2.9, 5.9) * (cx > 12 && cz < 14 ? .81 : 1);
      if ((Math.abs(x) < 12.7 + size * .30 && z < 20.5 + size * .3) || (Math.abs(x) < 3.9 && z < 29)) continue;
      if (z < shore(x) + 1 || Math.hypot(x + 15.7, z + 15.4) < 3.5) continue;
      if (trees.some(other => Math.hypot(x - other.x, z - other.z) < (size + other.size) * .193)) continue;
      if (rockGroups.some(([rx, rz, rr]) => Math.hypot(x - rx, z - rz) < rr * .66)) continue;
      trees.push({ x, z, size });
    }
  }
  for (const tree of trees) spruce(mesh, shade, tree, random);
  for (const [cx, cz] of [[-13.7, 5], [14.9, -13], [-7.8, 23.8], [14.8, 18.6], [-16.2, -20.9]]) {
    for (let i = 0; i < 5; i++) {
      const h = random.between(.65, 2.32);
      iceSpire(mesh, cx + random.between(-.65, .65), cz + random.between(-.75, .75), h, h * random.between(.13, .22), random);
    }
  }
}

function timber(mesh: PaintedMesh, from: Point, to: Point, radius: number, tone: number): void {
  const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
  const length = Math.hypot(dx, dy, dz);
  const flat = Math.hypot(dx, dz);
  const side: Point = flat > .001 ? [dz / flat, 0, -dx / flat] : [1, 0, 0];
  const across: Point = [-dy * side[2] / length, (dx * side[2] - dz * side[0]) / length, dy * side[0] / length];
  const points = (a: number): Point => [
    radius * (side[0] * Math.cos(a) + across[0] * Math.sin(a)),
    radius * (side[1] * Math.cos(a) + across[1] * Math.sin(a)),
    radius * (side[2] * Math.cos(a) + across[2] * Math.sin(a)),
  ];
  const offset = (p: Point, d: Point): Point => [p[0] + d[0], p[1] + d[1], p[2] + d[2]];
  for (let i = 0; i < 6; i++) {
    const a = points(TURN * i / 6), b = points(TURN * (i + 1) / 6);
    const p = offset(from, a), q = offset(from, b), r = offset(to, b), s = offset(to, a);
    mesh.quad(p, q, r, s, tone, a);
    mesh.triangle(to, r, s, mixColor(tone, 0xa68d65, .28), [dx, dy, dz]);
    mesh.triangle(from, p, q, mixColor(tone, 0xa68d65, .28), [-dx, -dy, -dz]);
  }
}

function lamp(mesh: PaintedMesh, glow: PaintedMesh, x: number, y: number, z: number): void {
  cone(mesh, x, y, z, .34, .28, .16, 8, 0x747b75);
  cone(mesh, x, y + .13, z, .18, .14, .98, 7, 0x574b40);
  cone(mesh, x, y + .84, z, .185, .183, .11, 8, 0xaa8254);
  cone(mesh, x, y + 1.04, z, .12, .34, .27, 8, 0x7a6750);
  cone(mesh, x, y + 1.28, z, .35, .33, .09, 8, 0xb59868);
  cone(glow, x, y + 1.34, z, .23, .06, .43, 6, 0xe99444);
  cone(glow, x + .035, y + 1.34, z - .025, .14, 0, .62, 5, 0xffdc89);
}

function entrance(mesh: PaintedMesh, glow: PaintedMesh, shade: PaintedMesh): void {
  const z = 21.55, spring = 1.83, inner = 2.02, outer = 2.86, depth = .92;
  for (const side of [-1, 1]) {
    const x = side * (inner + outer) / 2;
    const stones = [0x626e70, 0x9ba59e, 0x73868a, 0x91a19e];
    for (let row = 0; row < stones.length; row++) {
      const footing = row === 0 ? .24 : 0;
      block(mesh, x, row * spring / 4, z, outer - inner + footing, spring / 4 - .032, depth + footing, stones[row], 0, 0x9caaa7);
    }
    contactShadow(shade, x, z, .98, 1.42, .49);
    lamp(mesh, glow, side * 3.42, 0, z - .83);
    const pole = side * 4.45;
    timber(mesh, [pole, 0, z + .3], [pole, 2.63, z + .3], .09, 0x665542);
    cone(mesh, pole, 2.55, z + .3, .13, 0, .28, 5, 0xc8ad74);
    timber(mesh, [pole - .49, 2.4, z + .3], [pole + .49, 2.4, z + .3], .065, 0x78664b);
    const a: Point = [pole - .43, 2.36, z + .26], b: Point = [pole + .43, 2.36, z + .26];
    const c: Point = [pole + .37, 1.32, z + .12], d: Point = [pole - .42, 1.47, z + .16];
    mesh.quad(a, b, c, d, 0x426c82, [0, 0, -1]);
    mesh.triangle(d, c, [pole + .035, 1.07, z + .09], 0x365a71, [0, 0, -1]);
    mesh.triangle([pole - .2, 2.16, z + .19], [pole + .2, 2.16, z + .19], [pole, 1.74, z + .14], 0xc2be92, [0, 0, -1]);
  }
  const segments = 11;
  const p = (radius: number, angle: number, zz: number): Point => [Math.cos(angle) * radius, spring + Math.sin(angle) * radius, zz];
  for (let i = 0; i < segments; i++) {
    const start = i * Math.PI / segments + .009, end = (i + 1) * Math.PI / segments - .009;
    const key = i === Math.floor(segments / 2), height = key ? outer + .16 : outer;
    const front = z - depth / 2 - (key ? .055 : 0), back = z + depth / 2;
    const a = p(inner, start, front), b = p(inner, end, front), c = p(height, end, front), d = p(height, start, front);
    const ar = p(inner, start, back), br = p(inner, end, back), cr = p(height, end, back), dr = p(height, start, back);
    const face = key ? 0xb1af96 : mixColor(0x718389, 0xa3afaa, ((i * 7) % 11) / 13);
    mesh.quad(a, b, c, d, face, [0, 0, -1]);
    mesh.quad(ar, br, cr, dr, face, [0, 0, 1]);
    mesh.quad(d, c, cr, dr, 0xcbd5cb);
    mesh.quad(a, b, br, ar, 0x586b71, [-(a[0] + b[0]), -1, 0]);
    mesh.quad(a, ar, dr, d, 0x66777b, [Math.sin(start), -Math.cos(start), 0]);
    mesh.quad(b, br, cr, c, 0x849394, [-Math.sin(end), Math.cos(end), 0]);
  }
}

function flagstone(mesh: PaintedMesh, x: number, z: number, width: number, depth: number, angle: number, tone: number, random: PaintRandom): void {
  const cs = Math.cos(angle), sn = Math.sin(angle);
  const shape = [[-.35, -.50], [.32, -.50], [.50, -.32], [.49, .30], [.33, .5], [-.36, .48], [-.50, .26], [-.49, -.30]];
  const outer: Point[] = [], inset: Point[] = [];
  for (const [a, b] of shape) {
    const px = (a + random.between(-.048, .048)) * width, pz = (b + random.between(-.042, .042)) * depth;
    const dx = px * cs - pz * sn, dz = px * sn + pz * cs;
    outer.push([x + dx, .013, z + dz]);
    inset.push([x + dx * .87, .024, z + dz * .82]);
  }
  for (let i = 0; i < shape.length; i++) {
    const j = (i + 1) % shape.length;
    const catchesLight = outer[i][0] - x + (outer[i][2] - z) * .62 < 0;
    const lip = catchesLight ? mixColor(tone, 0xe2e0c9, .24) : mixColor(tone, 0x526570, .34);
    mesh.quad(outer[i], outer[j], inset[j], inset[i], lip);
    mesh.triangle([x, .024, z], inset[i], inset[j], tone);
  }
}

function waystone(mesh: PaintedMesh, z: number): void {
  const center: Point = [0, .025, z];
  const p = (r: number, angle: number, y: number): Point => [r * Math.sin(angle), y, z + r * Math.cos(angle)];
  for (let i = 0; i < 12; i++) {
    const a = i * TURN / 12 + Math.PI / 12, b = a + TURN / 12;
    mesh.triangle(center, p(1.45, a, .016), p(1.45, b, .016), 0x4e626b);
    const k = i % 3 === 0;
    const ring = k ? 0xb6aa83 : mixColor(0x798c93, 0xb9c6bf, (i * 7 % 11) / 12);
    mesh.quad(p(.97, a + .026, .023), p(1.39, a + .024, .023), p(1.39, b - .024, .023), p(.97, b - .026, .023), ring);
    mesh.quad(p(1.32, a + .026, .024), p(1.39, a + .024, .024), p(1.39, b - .024, .024), p(1.32, b - .026, .024), mixColor(ring, 0xdedbc3, .45));
    mesh.triangle(center, p(.94, a, .024), p(.94, b, .024), 0x617c86);
  }
  for (let i = 0; i < 8; i++) {
    const angle = i * TURN / 8;
    const tip = p(i % 2 === 0 ? .86 : .54, angle, .028);
    const left = p(.22, angle - Math.PI / 8, .028), right = p(.22, angle + Math.PI / 8, .028);
    mesh.triangle([0, .028, z], left, tip, i % 2 ? 0xb2c9cc : 0xe3d6ad);
    mesh.triangle([0, .028, z], tip, right, i % 2 ? 0x88a4b1 : 0xa9a17e);
  }
}

function snowDrift(mesh: PaintedMesh, x: number, z: number, width: number, depth: number, bend: number): void {
  const segment = (t: number): { points: Point[]; colors: number[] } => {
    const taper = 1 - t * t, cx = x + t * width, cz = z + .24 * t * width + bend * taper;
    const points: Point[] = [-1, -.28, .06, 1].map(spread => [cx + spread * depth * -.15, .009, cz + spread * depth * taper]);
    const colors = points.map(p => snowColor(p[0], p[2]));
    colors[1] = mixColor(colors[1], 0x8aa4b8, .40 * taper);
    colors[2] = mixColor(colors[2], 0xf8f6df, .55 * taper);
    return { points, colors };
  };
  let left = segment(-1);
  for (let i = 1; i <= 6; i++) {
    const right = segment(-1 + i / 3);
    for (let k = 0; k < 3; k++) {
      mesh.triangle(left.points[k], right.points[k], right.points[k + 1], left.colors[k], UP, right.colors[k], right.colors[k + 1]);
      mesh.triangle(left.points[k], right.points[k + 1], left.points[k + 1], left.colors[k], UP, right.colors[k + 1], left.colors[k + 1]);
    }
    left = right;
  }
}

function laneSurface(mesh: PaintedMesh): void {
  const random = new PaintRandom(928462);
  let row = 0;
  for (let z = -20.4; z < 24; z += random.between(.54, .70)) {
    const center = roadX(z);
    for (let course = -2; course <= 2; course++) {
      const x = center + course * .73 + (row % 2 ? .18 : -.18) + random.between(-.12, .12);
      const pz = z + random.between(-.10, .10);
      if (Math.hypot(x, Math.abs(pz) - 9) < 1.42) continue;
      // Around the bends the course breaks up into isolated stones beneath windblown snow.
      const broken = .75 * Math.sin(.61 * pz + 1.25 * course) + .43 * Math.cos(pz * .29 - course * .8);
      if (broken + random.between(-.48, .48) > (Math.abs(course) === 2 ? .33 : .83)) continue;
      const frost = smooth(.12, .80, Math.sin(.54 * pz - .95 * x));
      const slate = mixColor(0x72818b, 0xa1a79c, random.between(.1, .92));
      const tone = mixColor(slate, 0xc2cfc9, frost * random.between(.12, .56));
      flagstone(mesh, x, pz, random.between(.58, .94), random.between(.40, .63), random.between(-.20, .21), tone, random);
    }
    row++;
  }
  waystone(mesh, -9);
  waystone(mesh, 9);
  for (let i = 0; i < 47; i++) {
    const x = (i % 2 ? -1 : 1) * random.between(4.7, 10.8), z = random.between(-18.5, 18.5);
    const width = random.between(.68, 1.94), depth = random.between(.16, .43), bend = random.between(-.22, .28);
    snowDrift(mesh, x, z, width, depth, bend);
    if (i % 3 === 0) snowDrift(mesh, x + .36, z + depth * 1.9, width * .73, depth * .56, bend);
  }
}

function groundDetail(stone: PaintedMesh, shine: PaintedMesh, random: PaintRandom): void {
  // Wind scour on the snow breaks up the empty cells without looking like a second grid.
  for (let i = 0; i < 740; i++) {
    const x = random.between(-30, 30), z = random.between(-21.5, 32);
    if (z < shore(x) + 1) continue;
    const long = random.between(.12, .71), wide = random.between(.018, .07);
    const y = relief(x, z) + .025;
    const tone = mixColor(snowColor(x, z), i % 3 ? 0xe4e5d7 : 0x5e808b, random.between(.20, .48));
    stone.triangle([x - long / 2, y, z - wide], [x + long / 2, y, z + wide * .55], [x + long * .12, y + .008, z + wide * 1.5], tone);
  }
  // Loose chips and cobbles where the edge of the packed track gives way to snow.
  for (let i = 0; i < 145; i++) {
    const z = random.between(-20.4, 23.4), offset = random.between(-2.4, 2.4);
    const x = roadX(z) + (offset < 0 ? -1 : 1) * (1.6 + Math.abs(offset) * .55);
    const radius = random.between(.10, .34);
    const color = mixColor(snowColor(x, z), 0x5b7277, random.between(.18, .52));
    const sides = 5, turn = random.between(0, TURN);
    const center: Point = [x, .024, z];
    for (let j = 0; j < sides; j++) {
      const a = turn + j * TURN / sides, b = turn + (j + 1) * TURN / sides;
      stone.triangle(center, [x + Math.cos(a) * radius, .019, z + Math.sin(a) * radius * .64], [x + Math.cos(b) * radius, .019, z + Math.sin(b) * radius * .64], color);
    }
  }
  for (let i = 0; i < 220; i++) {
    const x = random.between(-43, 43), z = random.between(-44, -19);
    if (z > shore(x) - 1.13) continue;
    const length = random.between(.28, 1.8);
    const y = SEA + .015;
    const color = mixColor(0x376e7a, 0x80acac, random.between(.10, .65));
    shine.triangle([x, y, z], [x + length, y, z + .055], [x + length * .72, y, z + .13], color);
    if (i % 4 === 0) shine.triangle([x - .24, y, z - .2], [x + length * .55, y, z - .17], [x + length * .13, y, z - .10], color);
  }
  for (let i = 0; i < 63; i++) {
    const x = random.between(-35, 35), z = random.between(-39, -20.5);
    if (z > shore(x) - .35 || (Math.abs(x - .3) < 4.1 && z > -30 && z < -20)) continue;
    const size = random.between(.25, 1.4), sides = 6, ring: Point[] = [];
    for (let j = 0; j < sides; j++) {
      const a = j * TURN / sides, radius = size * random.between(.72, 1.1);
      ring.push([x + Math.cos(a) * radius, SEA + .10, z + Math.sin(a) * radius * .59]);
    }
    for (let j = 0; j < sides; j++) {
      const p = ring[j], q = ring[(j + 1) % sides];
      stone.triangle([x, SEA + .15, z], p, q, mixColor(0xb0cbd0, 0xe0e4d8, random.between(0, .75)));
      stone.quad([p[0], SEA, p[2]], [q[0], SEA, q[2]], q, p, 0x6c9aa8, [p[0] - x, 0, p[2] - z]);
    }
  }
}

function camp(mesh: PaintedMesh, glow: PaintedMesh, shade: PaintedMesh, random: PaintRandom): void {
  const fence = (x: number, z: number, count: number, dx: number, dz: number) => {
    const points: Point[] = [];
    for (let i = 0; i < count; i++) {
      const px = x + dx * i, pz = z + dz * i, y = relief(px, pz);
      const height = random.between(.72, 1);
      cone(mesh, px, y - .08, pz, .12, .092, height, 6, 0x655d4e);
      cone(mesh, px, y + height - .08, pz, .10, .044, .075, 6, 0xc6d0c3);
      points.push([px, y + .45, pz]);
      if (i > 0) timber(mesh, points[i - 1], points[i], .074, 0x786b55);
    }
  };
  fence(-13, 17.5, 4, -.08, -1.47);
  fence(-13.15, -9.3, 4, -.08, -1.48);
  fence(13.05, 4.3, 4, .04, 1.7);
  fence(13.22, -16.7, 3, -.11, 1.55);
  fence(-3.50, -20.1, 3, .02, -.91);
  lamp(mesh, glow, -3.1, relief(-3.1, -19.8), -19.8);
  lamp(mesh, glow, 3.25, relief(3.25, -20.25), -20.25);
  lamp(mesh, glow, -13.24, relief(-13.24, -15.25), -15.25);
  // Stacked firewood and a sled beside the harbor lodge.
  const woodX = -14, woodZ = -17.85, base = relief(woodX, woodZ) + .05;
  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i < 3 - layer; i++) {
      const z = woodZ + (i + layer * .5) * .35;
      timber(mesh, [woodX - .94, base + .16 + layer * .27, z], [woodX + 1 + random.between(-.12, .12), base + .19 + layer * .27, z - .12], .18, 0x705d49);
    }
  }
  for (const [x, z, scale] of [[-3.9, -19.2, .78], [-4.55, -20.15, .60], [-4.43, -18.7, .52]]) {
    const y = relief(x, z), angle = random.between(-.27, .27);
    block(mesh, x, y, z, scale, scale * .8, scale * .86, 0x7a6a53, angle, 0x9b9277);
    for (const side of [-1, 1]) {
      block(mesh, x + side * scale * .3, y + scale * .79, z, .072, .039, scale * .9, 0x575e5b, angle);
    }
    contactShadow(shade, x, z, scale * .86, scale * .8, .37);
  }
  for (let i = 0; i < 215; i++) {
    const z = random.between(-22.5, 29);
    const x = (i % 2 ? -1 : 1) * random.between(12.3, 25);
    if (z < shore(x) + .5) continue;
    const y = relief(x, z) + .014;
    for (let j = 0; j < 4; j++) {
      const size = random.between(.12, .42);
      const xx = x + random.between(-.12, .12), zz = z + random.between(-.10, .10);
      const tone = mixColor(0x647a76, 0xb4b59b, random.between(.1, .8));
      mesh.triangle([xx - .033, y, zz], [xx + .07, y, zz - .017], [xx + size * random.between(-.5, .5), y + size, zz + size * .19], tone, [0, 1, -.8]);
    }
  }
}

type HarborProp = { positions: number[]; triangles: number[] };
type HarborSet = { dock: HarborProp; hut: HarborProp };

/**
 * Quaternius, Ultimate Fantasy RTS (CC0). Positions and material IDs are baked
 * from Dock_FirstAge and Houses_FirstAge_1_Level1 into compact local geometry.
 * The original models are available at https://poly.pizza/m/XViKoBh2UN and
 * https://poly.pizza/m/I0IzdnH2iN. The winter palette and snow treatment are local.
 */
function placeHarborProp(mesh: PaintedMesh, prop: HarborProp, name: keyof HarborSet, x: number, y: number, z: number, size: number, angle: number): void {
  const positions: Point[] = [], cs = Math.cos(angle), sn = Math.sin(angle);
  for (let i = 0; i < prop.positions.length; i += 3) {
    const dx = prop.positions[i] * size / 1000, dy = prop.positions[i + 1] * size / 1000, dz = prop.positions[i + 2] * size / 1000;
    positions.push([x + dx * cs - dz * sn, y + dy, z + dx * sn + dz * cs]);
  }
  for (let i = 0; i < prop.triangles.length; i += 4) {
    const a = positions[prop.triangles[i]], b = positions[prop.triangles[i + 1]], c = positions[prop.triangles[i + 2]];
    const material = prop.triangles[i + 3];
    const isHut = name === 'hut';
    let tone = material === 0 ? 0x705945 : isHut ? 0x858d87 : 0x9a825e;
    const normal = unitNormal(a, b, c);
    const top = (a[1] + b[1] + c[1]) / 3 - y;
    if (isHut && top > size * .34 && normal[1] > .45) {
      tone = mixColor(0xb2c8c9, 0xd8dfd2, normal[1] * .7);
    } else if (!isHut && normal[1] > .85) {
      const edge = Math.abs((a[0] + b[0] + c[0]) / 3 - x);
      tone = mixColor(tone, 0xc8d3c9, .15 + .64 * smooth(size * .13, size * .20, edge));
    }
    mesh.triangle(a, b, c, tone, null);
  }
}

async function harbor(scene: Scene, material: StandardMaterial): Promise<void> {
  const response = await fetch(`${import.meta.env.BASE_URL}art/scenery/harbor.json`);
  if (!response.ok) throw new Error(`Harbor scenery returned HTTP ${response.status}`);
  const props: HarborSet = await response.json();
  if (scene.isDisposed) return;
  const mesh = new PaintedMesh();
  placeHarborProp(mesh, props.dock, 'dock', -1.55, -2.17, -22.95, 6.6, -.04);
  placeHarborProp(mesh, props.hut, 'hut', -15.7, relief(-15.7, -15.4) - .09, -15.4, 3.9, -.55);
  mesh.finish('Harbor lodge and pier', scene, material);
}

export function createBattlefieldArt(scene: Scene): void {
  const paint = new StandardMaterial('Terrain paint', scene);
  paint.diffuseColor = Color3.White();
  paint.specularColor = Color3.Black();
  paint.backFaceCulling = false;
  const groundPaint = paint.clone('Wind-packed snow');
  groundPaint.diffuseTexture = snowGrain(scene);
  const luminous = new StandardMaterial('Flame and sea paint', scene);
  luminous.disableLighting = true;
  luminous.emissiveColor = Color3.White();
  luminous.specularColor = Color3.Black();
  luminous.backFaceCulling = false;
  const soft = new StandardMaterial('Painted contact shadows', scene);
  soft.disableLighting = true;
  soft.emissiveColor = Color3.White();
  soft.specularColor = Color3.Black();
  soft.backFaceCulling = false;
  soft.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND;
  soft.disableDepthWrite = true;

  const random = new PaintRandom();
  const land = new PaintedMesh(), forest = new PaintedMesh(), masonry = new PaintedMesh();
  const water = new PaintedMesh(), glow = new PaintedMesh(), shadows = new PaintedMesh();
  paintedGround(land, water, random);
  groundDetail(masonry, water, random);
  laneSurface(masonry);
  perimeter(forest, shadows, random);
  entrance(masonry, glow, shadows);
  camp(masonry, glow, shadows, random);
  land.finish('Icecrown snow basin', scene, groundPaint);
  water.finish('Frozen inlet', scene, luminous);
  forest.finish('Spruce stands and exposed granite', scene, paint);
  masonry.finish('Frostgate and shore camp', scene, paint);
  glow.finish('Watch fires', scene, luminous);
  shadows.finish('Ground shadows', scene, soft, true);
  void harbor(scene, paint).catch(error => console.warn('Harbor scenery could not load.', error));
}
