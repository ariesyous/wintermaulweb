import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Scene } from '@babylonjs/core/scene';
import { laneIds, laneColors, lanes, mapBounds, mapOrigin, mapSize, shipPosition, terrain, worldPoint } from '../game/map';
import { courtInlay, entranceBeacons, lighthouse, ridgeRuins } from './landmarks';
import { cone, contactShadow, PaintedMesh, relief, TURN, unitNormal, UP, type Point } from './paintedMesh';
import { clamp, mixColor, PaintRandom, ridgeScenery, smooth, snowCover, waterColor, waterLevelAt } from './landscape';

type Footprint = { x: number; z: number; size: number };

/** Small, tileable brush marks for snow, exposed rock and wind on the water. */
function terrainGrain(scene: Scene, surface: 'snow' | 'cliff' | 'water'): RawTexture {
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
      const cloudiness = cloud(u,v);
      let grain = 233 + 18 * cloudiness + 12 * wind + 6 * ice + random.between(-2,2);
      if (surface === 'cliff') {
        const bedding = v*6 + .40*Math.sin(TURN*u) + .48*cloudiness + .12*wind;
        const layer = bedding - Math.floor(bedding);
        const fissure = Math.abs(Math.sin(TURN*(u*3 + .11*Math.sin(TURN*v) + .08*wind)));
        grain = 204 + 24*cloudiness + 11*ice + 27*(1-smooth(.08,.25,layer))
          - 48*(1-smooth(.015,.09,1-layer)) - 37*(1-smooth(.03,.13,fissure));
      } else if (surface === 'water') {
        const crest = Math.sin(TURN * (v*12 + .51*Math.sin(TURN*u) + .48*cloudiness + .1*wind));
        grain = 220 + 16*cloudiness + 27*smooth(.76,.99,crest)*smooth(-.32,.54,wind);
      }
      grain = Math.round(clamp(grain,105,255));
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
  const tierCount = h > 4 ? 4 : 3;
  for (let tier = 0; tier < tierCount; tier++) {
    const t = tier / tierCount;
    const cx = x + lean * t, cz = z + .43 * lean * t;
    const base = y + h * (.18 + t * .78);
    const radius = width * (1 - t * .84);
    const top: Point = [cx + lean * .15, base + h * (.38 - t * .085), cz];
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
      const green = mixColor(0x17493d, 0x51806b, hue + .09 * Math.sin(x));
      const litSnow = mixColor(0x91bdcd, 0xe9e8d8, frost * .74 + random.between(0, .18) + t * .25);
      const exposure = .54 - .26 * out[0] / radius + .17 * out[2] / radius;
      const white = mixColor(green, litSnow, frost * exposure + t * .27 + random.between(.04,.20));
      mesh.triangle([cx, base + h * .04, cz], needles[j], needles[i], mixColor(green, 0x14393a, .52), out);
      mesh.triangle(needles[i], needles[j], snow[j], green, out, green, mixColor(green,white,.55));
      mesh.triangle(needles[i], snow[j], snow[i], green, out, mixColor(green,white,.55), mixColor(green,white,.65));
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


function paintedGround(land: PaintedMesh, cliffs: PaintedMesh, paving: PaintedMesh, drift: PaintedMesh, water: PaintedMesh) {
  const courts = laneIds.map(id => lanes[id].bounds);
  const vertices = terrain.tiles.map((row, j) => Array.from(row, (tile, i) => {
    const x = mapOrigin.x + i * 2, z = mapOrigin.z + j * 2, y = relief(x, z);
    const p: Point = [x, y, z], snow = snowCover(x, z);
    const court = courts.find(b => x >= b.minX - 2 && x <= b.maxX + 2 && z >= b.minZ - 2 && z <= b.maxZ + 2);
    const edge = court ? Math.min(x - court.minX, court.maxX - x, z - court.minZ, court.maxZ - z) : 0;
    const drift = Math.max(.48 * smooth(.24,.86,snow),
      (1 - smooth(-2, 5, edge + 3 * Math.sin(x * .37 + z * .31))) * (.23 + snow * .71));
    const slate = mixColor(tile === '4' ? 0x869faa : 0xc3cbd2, 0xfff3db, snow * .75);
    const snowfield = mixColor(tile === '2' ? 0x426a79 : 0x719298, 0xe0e9df, .16 + .80 * snow);
    const cliff = mixColor(0x365169, 0xa8c8c8, .08 + .32 * snow + .51 * smooth(-2, 2.4, y));
    return {p, slate, snowfield, cliff, drift};
  }));
  for (let j = 0; j < vertices.length - 1; j++) for (let i = 0; i < vertices[j].length - 1; i++) {
    const corners = [vertices[j][i], vertices[j][i+1], vertices[j+1][i+1], vertices[j+1][i]];
    const heights = corners.map(v => v.p[1]);
    const high = Math.max(...heights), steep = high - Math.min(...heights) > .85;
    const paved = !steep && high < 1.4 && '013457a'.includes(terrain.tiles[j][i]);
    const wet = [terrain.water[j][i], terrain.water[j][i+1], terrain.water[j+1][i+1], terrain.water[j+1][i]];
    const level = wet.includes('^') ? -1.4 : wet.includes('~') ? -3.4 : undefined;
    const tone = paved ? 'slate' : steep ? 'cliff' : 'snowfield';
    const surface = paved ? paving : steep ? cliffs : land;
    for (const k of [1, 2]) {
      const [a, b, c] = [corners[0], corners[k], corners[k+1]];
      surface.triangle(a.p, b.p, c.p, a[tone], UP, b[tone], c[tone]);
      if (paved && Math.max(a.drift, b.drift, c.drift) > .01) {
        const dust = ([x,y,z]: Point): Point => [x, y+.014, z];
        drift.triangle(dust(a.p), dust(b.p), dust(c.p), 0xc2d3d5, UP, 0xc2d3d5, 0xc2d3d5, [a.drift, b.drift, c.drift]);
      }
      if (level !== undefined) {
        const sea = ([x,,z]: Point): Point => [x, level, z];
        const blue = ([x,y,z]: Point) => waterColor(x, z, level - y);
        water.triangle(sea(a.p), sea(b.p), sea(c.p), blue(a.p), UP, blue(b.p), blue(c.p));
      }
    }
  }
}

/** Carry the terrain beyond the playable boundary into a broken ice shelf. */
function outerCoast(land: PaintedMesh, water: PaintedMesh) {
  const {minX, minZ, maxX, maxZ} = mapBounds;
  const rings: Point[][] = [[], [], [], [], []];
  for (let side = 0; side < 4; side++) for (let t = 0; t < mapSize; t += 2) {
    const x = [minX + t, maxX, maxX - t, minX][side];
    const z = [minZ, minZ + t, maxZ, maxZ - t][side];
    const nx = (x - minX) / mapSize * 2 - 1, nz = (z - minZ) / mapSize * 2 - 1;
    const y = relief(x, z), shore = smooth(-5, 1, y);
    const ridge = snowCover(x * .63, z * .63), chip = Math.sin(x * 1.7 + z * 2.1);
    const at = (offset: number, height: number): Point => [x + nx * offset, height, z + nz * offset];
    rings[0].push(at(0, y));
    rings[1].push(at(3 + ridge * 2, y + shore * (1.1 + 2.8 * ridge)));
    rings[2].push(at(7 + ridge * 4, -5.7 + shore * (6 + 6 * ridge + chip)));
    rings[3].push(at(13 + ridge * 6, -6 + shore * (3 + 2.8 * ridge)));
    rings[4].push(at(17 + ridge * 9, -6.4));
  }
  for (let i = 0; i < rings[0].length; i++) {
    const next = (i + 1) % rings[0].length;
    for (let band = 0; band < rings.length - 1; band++) {
      const a = rings[band][i], b = rings[band][next], c = rings[band+1][next], d = rings[band+1][i];
      const shade = (p: Point) => mixColor(band < 2 ? 0x789393 : 0x354f60, 0xe4ece0,
        smooth(-2, 7, p[1]) * (.56 + .44 * snowCover(p[0], p[2])));
      land.triangle(a, b, c, shade(a), UP, shade(b), shade(c));
      land.triangle(a, c, d, shade(a), UP, shade(c), shade(d));
    }
  }
  const corners = [[minX,minZ], [maxX,minZ], [maxX,maxZ], [minX,maxZ]];
  for (let i = 0; i < 4; i++) {
    const reach = ([x,z]: number[], margin: number): Point => [
      x + (x === minX ? -margin : margin), -3.41, z + (z === minZ ? -margin : margin)];
    const a = corners[i], b = corners[(i+1)%4];
    water.triangle(reach(a,0), reach(b,0), reach(b,190), 0x27586a, UP, 0x27586a, 0x162f40);
    water.triangle(reach(a,0), reach(b,190), reach(a,190), 0x27586a, UP, 0x162f40, 0x162f40);
  }
}

function packIce(mesh: PaintedMesh, water: PaintedMesh, random: PaintRandom) {
  for (let row = mapBounds.minZ + 2; row < mapBounds.maxZ; row += 4.5) {
    for (let col = mapBounds.minX + 2; col < mapBounds.maxX; col += 4.5) {
      const x = col + random.between(-1.6, 1.6), z = row + random.between(-1.6, 1.6);
      const level = waterLevelAt(x, z);
      if (level === undefined || random.value() > .22 + .52 * snowCover(x*.61,z*.61)
        || Math.hypot(x - shipPosition.x, z - shipPosition.z) < 7) continue;
      const radius = random.between(.45, 1.85), turn = random.between(0, TURN);
      const rim: Point[] = [];
      for (let i = 0; i < 6; i++) {
        const angle = turn + i * TURN / 6, r = radius * random.between(.68, 1.13);
        rim.push([x + r * Math.cos(angle), level + .13, z + r * .68 * Math.sin(angle)]);
      }
      if (rim.some(([px,,pz]) => relief(px, pz) > level - .18)) continue;
      const top: Point = [x + radius * .12, level + .19, z];
      const snow = mixColor(0x81acb9, 0xd2ded6, random.value());
      const reflection = mixColor(waterColor(x,z,level-relief(x,z)),0x9fcbd0,.32);
      for (let i = 0; i < rim.length; i++) {
        const a = rim[i], b = rim[(i+1) % rim.length];
        mesh.triangle(a, b, top, snow, UP, snow, 0xc9d9d9);
        mesh.quad(a, b, [b[0], level-.06, b[2]], [a[0], level-.06, a[2]], 0x538e9e, [a[0]-x, 0, a[2]-z]);
        if (i < 3) {
          const wake = (p: Point, scale: number): Point => [x + (p[0]-x)*scale, level+.018, z + (p[2]-z)*scale];
          water.quad(wake(a,1.32),wake(b,1.32),wake(b,i === 2 ? 1.32 : 1.42),wake(a,i === 0 ? 1.32 : 1.42),reflection);
        }
      }
    }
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
    const lane = lanes[id];
    const tint = parseInt(laneColors[id].slice(1),16);
    courtInlay(stone,lane,tint);
    entranceBeacons(stone,glow,shadows,lane,tint);
    for (const node of lane.routes[0].slice(1,3)) rune(stone,node.center.x,node.center.z,1.65,TURN/8,mixColor(0x67777d,tint,.55));
  }
}

function woodedRidges(scene: Scene, paint: StandardMaterial, soft: StandardMaterial) {
  const stands = ridgeScenery();
  const chunks = new Map<string, typeof stands[number][]>();
  for (const stand of stands) {
    const key = `${Math.floor((stand.x-mapOrigin.x)/32)},${Math.floor((stand.z-mapOrigin.z)/32)}`;
    const group = chunks.get(key);
    if (group) group.push(stand);
    else chunks.set(key,[stand]);
  }
  const random = new PaintRandom(0x73707275);
  for (const [key, group] of chunks) {
    const trees = new PaintedMesh(), shadows = new PaintedMesh();
    for (const stand of group) {
      const {x,z,size,kind} = stand;
      if (kind === 'spruce') spruce(trees,shadows,stand,random);
      else if (kind === 'crag') crag(trees,shadows,x,z,size,size*random.between(.7,1.15),random);
      else iceSpire(trees,x,z,size,size*.23,random);
    }
    trees.finish('Ridgeline '+key,scene,paint);
    shadows.finish('Ridgeline shadows '+key,scene,soft,{translucent:true});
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
  groundPaint.diffuseTexture = terrainGrain(scene,'snow');
  const cliffPaint = paint.clone('Stratified ice and slate');
  cliffPaint.diffuseTexture = terrainGrain(scene,'cliff');
  const slatePaint = paint.clone('Frosted flagstones');
  const slate = new Texture(`${import.meta.env.BASE_URL}art/scenery/frosted-slate.webp`, scene);
  slate.wrapU = slate.wrapV = Texture.WRAP_ADDRESSMODE;
  slate.uScale = slate.vScale = 1.23;
  slatePaint.diffuseTexture = slate;
  const luminous = new StandardMaterial('Flame and sea paint', scene);
  luminous.disableLighting = true;
  luminous.emissiveColor = Color3.White();
  luminous.specularColor = Color3.Black();
  luminous.backFaceCulling = false;
  const seaPaint = luminous.clone('Glacial water');
  const ripples = terrainGrain(scene,'water');
  seaPaint.diffuseTexture = ripples;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  scene.onBeforeRenderObservable.add(() => {
    if (!motion.matches) ripples.vOffset = (ripples.vOffset + Math.min(scene.getEngine().getDeltaTime(),100) * .000016) % 1;
  });
  const soft = new StandardMaterial('Painted contact shadows', scene);
  soft.disableLighting = true;
  soft.emissiveColor = Color3.White();
  soft.specularColor = Color3.Black();
  soft.backFaceCulling = false;
  soft.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND;
  soft.disableDepthWrite = true;

  const random = new PaintRandom();
  const land = new PaintedMesh(), paving = new PaintedMesh(), cliffs = new PaintedMesh();
  const masonry = new PaintedMesh(), coast = new PaintedMesh();
  const water = new PaintedMesh(), glow = new PaintedMesh(), shadows = new PaintedMesh(), drift = new PaintedMesh();
  paintedGround(land,cliffs,paving,drift,water);
  outerCoast(coast,water);
  packIce(masonry,water,random);
  mapScenery(masonry,glow,shadows,random);
  ridgeRuins(masonry,glow,shadows);
  lighthouse(masonry,glow,shadows);
  for (const surface of [land.finish('Icecrown terrain',scene,groundPaint),
    cliffs.finish('Icecrown escarpments',scene,cliffPaint,{cliffFace:true}), paving.finish('Icecrown paving',scene,slatePaint)]) {
    if (surface) surface.metadata = {mapTerrain:true};
  }
  coast.finish('Outer ice shelf',scene,groundPaint);
  const snow = drift.finish('Blown snow',scene,soft,{translucent:true});
  if (snow) snow.alphaIndex = -2;
  water.finish('Frozen inlet', scene, seaPaint);
  masonry.finish('Map landmarks', scene, paint);
  glow.finish('Watch fires', scene, luminous);
  shadows.finish('Ground shadows', scene, soft, {translucent:true});
  woodedRidges(scene,paint,soft);
  void harbor(scene, paint).catch(error => console.warn('Harbor scenery could not load.', error));
}
