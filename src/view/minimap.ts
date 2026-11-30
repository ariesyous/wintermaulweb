import { entrance, shipPosition, type Point } from '../game/lane';
import type { Match } from '../game/simulation';
import type { Battlefield } from './battlefield';

// The north-up terrain image covers 72 world units, centered at (0, -2).
const extent = 72;
const west = -36;
const north = 34;

export class Minimap {
  private readonly context: CanvasRenderingContext2D;

  constructor(private canvas: HTMLCanvasElement, private field: Battlefield) {
    this.context = canvas.getContext('2d')!;
    const navigate = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      field.panTo({
        x: west + (event.clientX - rect.left - canvas.clientLeft) / canvas.clientWidth * extent,
        z: north - (event.clientY - rect.top - canvas.clientTop) / canvas.clientHeight * extent,
      });
    };
    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.isPrimary) return;
      canvas.focus({preventScroll: true});
      canvas.setPointerCapture(event.pointerId);
      navigate(event);
    });
    canvas.addEventListener('pointermove', event => {
      if (canvas.hasPointerCapture(event.pointerId)) navigate(event);
    });
    canvas.addEventListener('keydown', event => {
      const { x, z } = field.cameraCenter;
      switch (event.key) {
        case 'ArrowLeft': field.panTo({x: x - 3, z}); break;
        case 'ArrowRight': field.panTo({x: x + 3, z}); break;
        case 'ArrowUp': field.panTo({x, z: z + 3}); break;
        case 'ArrowDown': field.panTo({x, z: z - 3}); break;
        case 'Home': field.home(); break;
        default: return;
      }
      event.preventDefault();
      event.stopPropagation();
    });
  }

  draw(game: Match, selected: readonly number[]) {
    const ctx = this.context;
    const scale = this.canvas.width / extent;
    ctx.setTransform(scale, 0, 0, -scale, -west * scale, north * scale);
    ctx.clearRect(west, north - extent, extent, extent);
    ctx.lineJoin = 'round';
    if (this.field.routeVisible) {
      this.path(this.field.routePath);
      ctx.lineWidth = .7;
      ctx.strokeStyle = '#305f68';
      ctx.stroke();
    }
    this.marker(entrance, '#c58369', 2);
    this.marker(shipPosition, '#9ad9ff', 2.6);
    for (const tower of game.towers) {
      this.marker(tower, selected.includes(tower.id) ? '#fff1ac' : '#87d69d', 2);
    }
    for (const creep of game.creeps) this.marker(creep, '#ff6d59', 1.7);
    this.marker(game.builder, '#ffda72', 2.4);
    this.path(this.field.viewCorners);
    ctx.closePath();
    ctx.lineWidth = 1.15;
    ctx.strokeStyle = '#1a262cc9';
    ctx.stroke();
    ctx.lineWidth = .52;
    ctx.strokeStyle = '#fff3ce';
    ctx.stroke();
  }

  private path(points: readonly Point[]) {
    const ctx = this.context;
    ctx.beginPath();
    if (!points.length) return;
    ctx.moveTo(points[0].x, points[0].z);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].z);
  }

  private marker(point: Point, color: string, size: number) {
    const ctx = this.context;
    const x = point.x - size / 2, z = point.z - size / 2;
    ctx.fillStyle = '#14212b';
    ctx.fillRect(x - .3, z - .3, size + .6, size + .6);
    ctx.fillStyle = color;
    ctx.fillRect(x, z, size, size);
  }
}
