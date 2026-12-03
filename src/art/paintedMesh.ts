import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { terrainHeight } from '../game/map';

export type Point = [number, number, number];
export const UP: Point = [0, 1, 0];
export const TURN = Math.PI * 2;
export const relief = (x: number, z: number) => terrainHeight({x,z});

export function unitNormal(a: Point, b: Point, c: Point): Point {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const cx = c[0] - a[0], cy = c[1] - a[1], cz = c[2] - a[2];
  const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx;
  const length = Math.hypot(nx, ny, nz) || 1;
  return [nx / length, ny / length, nz / length];
}

/** Bake static, vertex-painted triangles that share one material into one draw call. */
export class PaintedMesh {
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

  finish(name: string, scene: Scene, material: StandardMaterial, {translucent = false, cliffFace = false} = {}) {
    if (this.indices.length === 0) return;
    const mesh = new Mesh(name, scene);
    const data = new VertexData();
    data.positions = this.positions;
    data.normals = this.normals;
    data.indices = this.indices;
    data.colors = this.colors;
    if (material.diffuseTexture) {
      const uvs: number[] = [];
      for (let i = 0; i < this.positions.length; i += 3) {
        const x = this.positions[i], y = this.positions[i+1], z = this.positions[i+2];
        if (cliffFace) uvs.push((x + z) / 9.2, y / 4.7);
        else uvs.push(x / 10.8, z / 10.8);
      }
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

export function cone(mesh: PaintedMesh, x: number, y: number, z: number, bottom: number, top: number, height: number, sides: number, color: number, turn = 0): void {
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

export function contactShadow(mesh: PaintedMesh, x: number, z: number, width: number, depth: number, opacity: number): void {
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
