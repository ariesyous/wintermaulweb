import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { laneIds, laneColors, lanes, mapOrigin, terrain, terrainHeight, worldPoint } from '../game/map';

type Point = [number, number, number];
type Footprint = { x: number; z: number; size: number };
const UP: Point = [0, 1, 0];
const TURN = Math.PI * 2;
const relief = (x: number, z: number) => terrainHeight({x,z});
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

  finish(name: string, scene: Scene, material: StandardMaterial, translucent = false) {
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
    return mesh;
  }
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

/** A seamless brush texture for wind-packed snow. Mipmaps keep its fine strokes quiet at map scale. */
function terrainGrain(scene: Scene, paving = false): RawTexture {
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
      let grain = 239 + 12*cloud(u,v) + 15*wind + 8*ice + random.between(-2,2);
      if (paving) {
        const row = Math.floor(v*8), column = u*4 + (row%2)/2;
        const along = column % 1, across = v*8 % 1;
        const joint = Math.min(along,1-along,across/2,(1-across)/2);
        grain = 224 + 9*cloud(u,v) + 6*ice + 10*Math.cos(row*19+(Math.floor(column)%4)*5)
          - 36*(1-smooth(.008,.038,joint));
      }
      grain = Math.round(clamp(grain,155,255));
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

function lamp(mesh: PaintedMesh, glow: PaintedMesh, x: number, y: number, z: number): void {
  cone(mesh, x, y, z, .34, .28, .16, 8, 0x747b75);
  cone(mesh, x, y + .13, z, .18, .14, .98, 7, 0x574b40);
  cone(mesh, x, y + .84, z, .185, .183, .11, 8, 0xaa8254);
  cone(mesh, x, y + 1.04, z, .12, .34, .27, 8, 0x7a6750);
  cone(mesh, x, y + 1.28, z, .35, .33, .09, 8, 0xb59868);
  cone(glow, x, y + 1.34, z, .23, .06, .43, 6, 0xe99444);
  cone(glow, x + .035, y + 1.34, z - .025, .14, 0, .62, 5, 0xffdc89);
}


function paintedGround(land: PaintedMesh, paving: PaintedMesh, water: PaintedMesh, random: PaintRandom) {
  // Icecrown dirt, rough dirt, dark ice, brick, runes, tile, ice, squares and snow.
  const colors = [0x81918e,0x8c9e9b,0x527582,0x7f9197,0x566f7b,0x889b9d,
    0x92bdc8,0x738e98,0xc7d6d7,0x808578,0xa3a29b];
  const vertices = terrain.tiles.map((row, j) => Array.from(row, (tile, i) => {
    const x = mapOrigin.x + i*2, z = mapOrigin.z + j*2;
    const p: Point = [x, relief(x,z), z];
    const base = colors[parseInt(tile,36)];
    return {p, tone: mixColor(base, 0xe4e7de, random.between(0,.14))};
  }));
  for (let j=0; j<vertices.length-1; j++) for (let i=0; i<vertices[j].length-1; i++) {
    const [a,b,c,d] = [vertices[j][i], vertices[j][i+1], vertices[j+1][i+1], vertices[j+1][i]];
    const surface = '3457a'.includes(terrain.tiles[j][i]) ? paving : land;
    surface.triangle(a.p,b.p,c.p,a.tone,UP,b.tone,c.tone);
    surface.triangle(a.p,c.p,d.p,a.tone,UP,c.tone,d.tone);
    const wet = [terrain.water[j][i],terrain.water[j][i+1],terrain.water[j+1][i+1],terrain.water[j+1][i]];
    if (wet.every(w => w === '.')) continue;
    const level = wet.includes('^') ? -1.4 : -3.4;
    const sea = (p: Point): Point => [p[0],level,p[2]];
    const blue = ([x,,z]: Point) => mixColor(0x1c4459,0x558994,.42+.19*Math.sin(x*.2+z*.34)+.12*Math.cos(z*.6-x*.07));
    water.triangle(sea(a.p),sea(b.p),sea(c.p),blue(a.p),UP,blue(b.p),blue(c.p));
    water.triangle(sea(a.p),sea(c.p),sea(d.p),blue(a.p),UP,blue(c.p),blue(d.p));
  }
}

function rune(mesh: PaintedMesh, x: number, z: number, scale: number, angle: number, tone: number) {
  const y = relief(x,z) + .035;
  const point = (r: number, a: number): Point => [x+r*scale*Math.cos(a), y, z+r*scale*Math.sin(a)];
  for (let i=0; i<8; i++) {
    const a = angle + i*TURN/8;
    mesh.quad(point(.47,a),point(.56,a),point(.56,a+.55),point(.47,a+.55),tone);
  }
  mesh.quad(point(.32,angle),point(.12,angle+1.57),point(.32,angle+Math.PI),point(.12,angle-1.57),tone);
}

function mapScenery(stone: PaintedMesh, glow: PaintedMesh, shadows: PaintedMesh, random: PaintRandom) {
  for (const [rawcode, nativeX, nativeY, turn, size] of terrain.props) {
    const {x,z} = worldPoint(Number(nativeX),Number(nativeY));
    const y = relief(x,z), scale = Number(size), angle = Number(turn);
    switch (rawcode) {
      case 'XOmr': rune(stone,x,z,scale,angle,0x43565d); break;
      case 'YZef':
        rune(glow,x,z,scale*2,angle,0x7edaca);
        break;
      case 'YOlp': case 'NOfl': lamp(stone,glow,x,y,z); break;
      case 'ITtw': spruce(stone,shadows,{x,z,size:3.6*scale},random); break;
      case 'IRcy': case 'IOst': case 'IOt1': iceSpire(stone,x,z,2.3*scale,.56*scale,random); break;
      case 'ITf2': case 'IOsl': case 'ITw1': case 'OTsp': crag(stone,shadows,x,z,scale,1.3*scale,random); break;
    }
  }
  for (const id of laneIds) {
    const lane = lanes[id], start = lane.routes[0];
    const tint = parseInt(laneColors[id].slice(1),16);
    for (const node of start.slice(1,3)) rune(stone,node.center.x,node.center.z,1.9,.25*Math.PI,tint);
    // A small pennant beside each entrance identifies its defender from the battlefield.
    const {x,z} = start[0].center;
    const dx = start[1].center.x-x, dz = start[1].center.z-z;
    const len = Math.hypot(dx,dz);
    const px = x+dz/len*2.9, pz = z-dx/len*2.9, py = relief(px,pz);
    cone(stone,px,py,pz,.14,.09,2.6,6,0x6a6250);
    stone.triangle([px,py+2.5,pz],[px+1.15,py+2.2,pz+.15],[px,py+1.7,pz],tint,null);
  }
}

type HarborProp = { positions: number[]; triangles: number[] };

/**
 * Quaternius, Ultimate Fantasy RTS (CC0). Positions and material IDs are baked
 * from Dock_FirstAge (https://poly.pizza/m/XViKoBh2UN) into local geometry.
 */
function placeDock(mesh: PaintedMesh, prop: HarborProp, x: number, y: number, z: number, size: number, angle: number): void {
  const positions: Point[] = [], cs = Math.cos(angle), sn = Math.sin(angle);
  for (let i = 0; i < prop.positions.length; i += 3) {
    const dx = prop.positions[i] * size / 1000, dy = prop.positions[i + 1] * size / 1000, dz = prop.positions[i + 2] * size / 1000;
    positions.push([x + dx * cs - dz * sn, y + dy, z + dx * sn + dz * cs]);
  }
  for (let i = 0; i < prop.triangles.length; i += 4) {
    const a = positions[prop.triangles[i]], b = positions[prop.triangles[i + 1]], c = positions[prop.triangles[i + 2]];
    const material = prop.triangles[i + 3];
    let tone = material === 0 ? 0x705945 : 0x9a825e;
    const normal = unitNormal(a, b, c);
    if (normal[1] > .85) {
      const edge = Math.abs((a[0] + b[0] + c[0]) / 3 - x);
      tone = mixColor(tone, 0xc8d3c9, .15 + .64 * smooth(size * .13, size * .20, edge));
    }
    mesh.triangle(a, b, c, tone, null);
  }
}

async function harbor(scene: Scene, material: StandardMaterial): Promise<void> {
  const response = await fetch(`${import.meta.env.BASE_URL}art/scenery/harbor.json`);
  if (!response.ok) throw new Error(`Harbor scenery returned HTTP ${response.status}`);
  const props: {dock: HarborProp} = await response.json();
  if (scene.isDisposed) return;
  const mesh = new PaintedMesh();
  const pier = terrain.props.find(([kind]) => kind === 'ASpr')!;
  const at = worldPoint(Number(pier[1]),Number(pier[2]));
  placeDock(mesh,props.dock,at.x,-3.35,at.z,7.2,0);
  mesh.finish('Boarding pier', scene, material);
}

export function createBattlefieldArt(scene: Scene): void {
  const paint = new StandardMaterial('Terrain paint', scene);
  paint.diffuseColor = Color3.White();
  paint.specularColor = Color3.Black();
  paint.backFaceCulling = false;
  const groundPaint = paint.clone('Wind-packed snow');
  groundPaint.diffuseTexture = terrainGrain(scene);
  const brickPaint = paint.clone('Runed paving');
  brickPaint.diffuseTexture = terrainGrain(scene,true);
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
  const land = new PaintedMesh(), paving = new PaintedMesh(), masonry = new PaintedMesh();
  const water = new PaintedMesh(), glow = new PaintedMesh(), shadows = new PaintedMesh();
  paintedGround(land,paving,water,random);
  mapScenery(masonry,glow,shadows,random);
  for (const surface of [land.finish('Icecrown terrain',scene,groundPaint), paving.finish('Icecrown paving',scene,brickPaint)]) {
    if (surface) surface.metadata = {mapTerrain:true};
  }
  water.finish('Frozen inlet', scene, luminous);
  masonry.finish('Map landmarks', scene, paint);
  glow.finish('Watch fires', scene, luminous);
  shadows.finish('Ground shadows', scene, soft, true);
  void harbor(scene, paint).catch(error => console.warn('Harbor scenery could not load.', error));
}
