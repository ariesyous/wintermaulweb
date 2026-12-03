import type { Bounds, Lane } from '../game/map';
import { harborLight, mixColor, ruinedArches } from './landscape';
import { cone, contactShadow, PaintedMesh, relief, TURN, type Point } from './paintedMesh';

/** The bright stroke straddles the exact checkpoint rectangle. Its dark edges read on snow and slate. */
export function waypointFrame(ink: PaintedMesh, b: Bounds) {
  const corners = (offset: number): Point[] => [
    [b.minX-offset,b.minZ-offset], [b.maxX+offset,b.minZ-offset],
    [b.maxX+offset,b.maxZ+offset], [b.minX-offset,b.maxZ+offset],
  ].map(([x,z]) => [x,relief(x,z)+.072,z]);
  const rings = [-.12,-.055,.055,.15].map(corners);
  for (let band=0; band<3; band++) for (let i=0; i<4; i++) {
    const j = (i+1)%4;
    ink.quad(rings[band][i],rings[band][j],rings[band+1][j],rings[band+1][i],band === 1 ? 0xffdc82 : 0x293039);
  }
}

export function courtInlay(mesh: PaintedMesh, lane: Lane, tint: number) {
  const {center, bounds} = lane;
  const halfX = (bounds.maxX - bounds.minX) / 2, halfZ = (bounds.maxZ - bounds.minZ) / 2;
  const floor = (u: number, v: number): Point => {
    const x = center.x + u, z = center.z + v;
    return [x, relief(x,z) + .023, z];
  };
  const ash = 0x4d616c, brass = 0xb4a485, silver = 0xa6b9bb;
  const panel = (x1: number, z1: number, x2: number, z2: number, tone: number) =>
    mesh.quad(floor(x1,z1), floor(x2,z1), floor(x2,z2), floor(x1,z2), tone);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (halfX - .8), z = sz * (halfZ - .8);
    panel(x, z, sx * 3.2, z - sz * .25, ash);
    panel(x, z - sz * .25, x - sx * .25, sz * 3.2, ash);
    panel(x - sx * .48, z - sz * .48, sx * (halfX - 6.6), z - sz * .59, brass);
    panel(x - sx * .48, z - sz * .59, x - sx * .59, sz * (halfZ - 6.6), brass);
    const u = x - sx * 1.2, v = z - sz * 1.2;
    mesh.quad(floor(u-.42,v), floor(u,v+.42), floor(u+.42,v), floor(u,v-.42), silver);
  }
  const radial = (r: number, a: number) => floor(r * Math.cos(a), r * Math.sin(a));
  const ring = (inner: number, outer: number, a: number, b: number, tone: number) =>
    mesh.quad(radial(inner,a), radial(outer,a), radial(outer,b), radial(inner,b), tone);
  const enamel = mixColor(0x596c78, tint, .26);
  for (let i = 0; i < 32; i++) {
    const a = TURN * i / 32, b = TURN * (i+1) / 32;
    ring(3.51, 3.68, a, b, ash);
    ring(3.68, 3.75, a, b, brass);
    ring(i % 4 === 0 ? 3.14 : 3.35, 3.51, a-.018, a+.018, silver);
    if (i % 4 < 3) ring(2.38, 2.45, a, b, ash);
  }
  for (let i = 0; i < 8; i++) {
    const a = i * TURN / 8, length = i % 2 === 0 ? 3.23 : 2.12;
    const tip = radial(length,a), root = radial(.47,a);
    mesh.triangle(root, tip, radial(.88,a+.38), i % 2 === 0 ? brass : silver);
    mesh.triangle(root, radial(.88,a-.38), tip, i % 2 === 0 ? enamel : ash);
  }
  mesh.quad(radial(.52,0), radial(.52,TURN/4), radial(.52,TURN/2), radial(.52,3*TURN/4), enamel);
}

export function entranceBeacons(stone: PaintedMesh, glow: PaintedMesh, shadows: PaintedMesh, lane: Lane, tint: number) {
  const gates = lane.routes.map(chain => chain[0].center);
  const cx = gates.reduce((sum, p) => sum + p.x, 0) / gates.length;
  const cz = gates.reduce((sum, p) => sum + p.z, 0) / gates.length;
  const length = Math.hypot(lane.center.x-cx, lane.center.z-cz);
  const dx = (lane.center.x-cx) / length, dz = (lane.center.z-cz) / length;
  const span = Math.max(...gates.map(p => Math.abs((p.x-cx)*dz - (p.z-cz)*dx))) + 2.35;
  for (const side of [-1,1]) {
    const sx = side * dz, sz = -side * dx;
    const x = cx + sx * span, z = cz + sz * span, y = relief(x,z) - .12;
    const turn = Math.atan2(sz,sx) + TURN/8;
    contactShadow(shadows, x+.37, z+.22, 1.6, 1.1, .55);
    cone(stone,x,y,z,1.06,.96,.34,4,0x455967,turn);
    cone(stone,x,y+.34,z,.93,.75,.22,4,0xa9b7af,turn);
    cone(stone,x,y+.56,z,.70,.56,1.47,4,0x647a82,turn);
    cone(stone,x,y+.68,z,.73,.71,.12,4,0xb09568,turn);
    cone(stone,x,y+2.03,z,.63,.88,.32,4,0x435766,turn);
    cone(stone,x,y+2.35,z,.91,.85,.13,4,0xc0a57c,turn);
    cone(stone,x,y+2.48,z,.48,.67,.3,8,0x765b41);
    cone(glow,x,y+2.76,z,.45,.22,.55,7,0xfc9b45);
    cone(glow,x+.07,y+2.84,z,.25,0,.76,5,0xffdf85);
    for (let i = 0; i < 4; i++) {
      const a = turn + i * TURN/4;
      cone(stone,x+.54*Math.cos(a),y+2.72,z+.54*Math.sin(a),.095,.025,.43,4,0x554d48,a);
    }
    // The forked standard hangs outside the entrance, clear of both spawn streams.
    const cloth = (u: number, h: number): Point => {
      const out = .26 + u * 1.48, fold = .2 + Math.sin(u * 5) * .17;
      return [x + sx * out + dx * fold, y + h - .12 * u, z + sz * out + dz * fold];
    };
    const ends = [1.02,.76,1.14,.80], face: Point = [dx,0,dz];
    for (let i = 0; i < 3; i++) {
      const u = i/3, v = (i+1)/3;
      const color = mixColor(tint, i === 1 ? 0x324555 : 0xffdfb1, i === 1 ? .32 : .13);
      stone.quad(cloth(u,2.28),cloth(v,2.28),cloth(v,ends[i+1]),cloth(u,ends[i]),color,face);
      stone.quad(cloth(u,2.38),cloth(v,2.38),cloth(v,2.28),cloth(u,2.28),0xd3bc83,face);
    }
  }
}

export function ridgeRuins(stone: PaintedMesh, glow: PaintedMesh, shadows: PaintedMesh) {
  for (const {x,z,turn,broken} of ruinedArches) {
    const y = relief(x,z) - .1, cs = Math.cos(turn), sn = Math.sin(turn);
    const at = (u: number, h: number, v: number): Point => [x + u*cs - v*sn, y+h, z + u*sn + v*cs];
    // Extrude each cut stone, leaving narrow joints and snow on its upward faces.
    const block = (profile: [number,number][], depth: number, tone: number) => {
      const front = profile.map(([u,h]) => at(u,h,-depth/2));
      const back = profile.map(([u,h]) => at(u,h,depth/2));
      stone.quad(front[0],front[1],front[2],front[3],tone,[sn,0,-cs]);
      stone.quad(back[0],back[1],back[2],back[3],tone,[-sn,0,cs]);
      for (let i = 0; i < 4; i++) {
        const j = (i+1)%4, du = profile[j][0]-profile[i][0], dh = profile[j][1]-profile[i][1];
        const cap = -du > .55*Math.hypot(du,dh) ? mixColor(tone,0xe4ebdc,.78) : tone;
        stone.quad(front[i],front[j],back[j],back[i],cap,[dh*cs,-du,dh*sn]);
      }
    };
    const course = (center: number, half: number, low: number, high: number, depth: number, tone: number) =>
      block([[center-half,low],[center+half,low],[center+half,high],[center-half,high]],depth,tone);
    const spring = 2.22;
    for (const side of [-1,1]) {
      const u = side*2.14;
      course(u,.69,0,.31,1.6,0x536877);
      course(u,.58,.31,.54,1.42,0x819399);
      course(u,.46,.55,1.25,1.18,0x566d7b);
      course(u,.45,1.27,1.94,1.18,0x6f8287);
      course(u,.56,1.95,spring,1.40,0x9c9986);
      const foot = at(u,0,0);
      contactShadow(shadows,foot[0]+.64,foot[2]+.34,1.94,1.22,.56);
    }
    for (let i = 0; i < 11; i++) {
      if (broken && i >= 4 && i <= 6) continue;
      const a = Math.PI*i/11+.005, b = Math.PI*(i+1)/11-.005, key = i === 5;
      const outer = key ? 2.76 : 2.6, inner = key ? 1.51 : 1.68;
      const arc = (r: number, angle: number): [number,number] => [r*Math.cos(angle),spring+r*Math.sin(angle)];
      block([arc(inner,a),arc(outer,a),arc(outer,b),arc(inner,b)],key ? 1.48 : 1.24,
        key ? 0xac9672 : mixColor(0x536a78,0x8b9c9d,((i*7)%11)/12));
    }
    if (broken) {
      course(-.68,.52,.01,.46,.96,0x647b87);
      course(.26,.43,.00,.34,.72,0x8c9691);
    } else {
      cone(stone,x,y+2.85,z,.035,.035,.97,5,0x45515a);
      cone(glow,x,y+2.46,z,.20,.18,.42,6,0xffcb72);
      cone(stone,x,y+2.39,z,.15,.25,.10,6,0x645447);
      cone(stone,x,y+2.87,z,.27,.09,.15,6,0x837454);
    }
  }
}

export function lighthouse(stone: PaintedMesh, glow: PaintedMesh, shadows: PaintedMesh) {
  const {x,z} = harborLight, y = relief(x,z) - .15, turn = TURN/16;
  const tier = (base: number, bottom: number, top: number, h: number, tone: number) =>
    cone(stone,x,y+base,z,bottom,top,h,8,tone,turn);
  contactShadow(shadows,x+1.2,z+.6,3.1,1.95,.56);
  tier(-1.25,1.68,1.55,1.64,0x465f70);
  tier(.39,1.59,1.36,.31,0xb0b9b0);
  tier(.70,1.30,.98,2.85,0xb3c5c0);
  tier(1.47,1.24,1.17,.62,0x965e49);
  tier(3.55,1.00,1.46,.40,0x526975);
  tier(3.95,1.48,1.45,.16,0xceb991);
  tier(4.11,.98,.85,.14,0x725b47);
  cone(glow,x,y+4.25,z,.71,.71,.96,8,0xffcb79,turn);
  for (let i = 0; i < 8; i++) {
    const angle = turn + i*TURN/8;
    cone(stone,x+.80*Math.cos(angle),y+4.19,z+.80*Math.sin(angle),.08,.06,1.1,4,0x4c514e,angle);
  }
  tier(5.24,1.25,1.30,.12,0x4c6065);
  tier(5.36,1.30,.17,.83,0x68887c);
  tier(6.19,.18,.03,.49,0xc6a376);
}
