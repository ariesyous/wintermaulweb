import { contains, laneColors, laneIds, lanes, mapOrigin, mapSize, pathingAt, shipPosition, terrain, terrainHeight, type Lane, type Point } from '../game/map';
import type { Match } from '../game/simulation';
import type { Battlefield } from './battlefield';

const west = mapOrigin.x, north = mapOrigin.z + mapSize;
let background: HTMLCanvasElement | undefined;

function terrainImage() {
  if (background) return background;
  const image = document.createElement('canvas');
  image.width = image.height = mapSize;
  const ctx = image.getContext('2d')!;
  const pixels = ctx.createImageData(mapSize,mapSize);
  for (let row=0; row<mapSize; row++) for (let col=0; col<mapSize; col++) {
    const x=west+col+.5, z=north-row-.5;
    const wet = terrain.water[Math.floor((z-mapOrigin.z)/2)][Math.floor(col/2)] !== '.';
    const cell = pathingAt(x,z);
    const rgb = wet ? [33,79,98] : cell === '.' ? [116,137,138] : cell === '-' ? [76,100,106] : [44,63,69];
    const light = terrainHeight({x,z}) * 3;
    const i = (row*mapSize+col)*4;
    for (let k=0; k<3; k++) pixels.data[i+k]=rgb[k]+light;
    pixels.data[i+3]=255;
  }
  ctx.putImageData(pixels,0,0);
  background=image;
  return image;
}

export function minimapPoint(canvas: HTMLCanvasElement, event: MouseEvent): Point {
  const rect=canvas.getBoundingClientRect();
  return {x: west+(event.clientX-rect.left-canvas.clientLeft)/canvas.clientWidth*mapSize,
    z: north-(event.clientY-rect.top-canvas.clientTop)/canvas.clientHeight*mapSize};
}

function strokePath(ctx: CanvasRenderingContext2D, points: readonly Point[], close=false) {
  if (!points.length) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x,points[0].z);
  for (const p of points.slice(1)) ctx.lineTo(p.x,p.z);
  if (close) ctx.closePath();
  ctx.stroke();
}
function marker(ctx: CanvasRenderingContext2D, p: Point, color: string, size: number) {
  ctx.fillStyle = '#13222a';
  ctx.fillRect(p.x-size/2-.4,p.z-size/2-.4,size+.8,size+.8);
  ctx.fillStyle = color;
  ctx.fillRect(p.x-size/2,p.z-size/2,size,size);
}
function drawMap(canvas: HTMLCanvasElement, lane: Lane) {
  const ctx=canvas.getContext('2d')!;
  const scale=canvas.width/mapSize;
  ctx.setTransform(1,0,0,1,0,0);
  ctx.drawImage(terrainImage(),0,0,canvas.width,canvas.height);
  ctx.setTransform(scale,0,0,-scale,-west*scale,north*scale);
  for (const id of laneIds) {
    const b=lanes[id].bounds, active = id === lane.id;
    ctx.strokeStyle=laneColors[id]; ctx.lineWidth=active ? 2 : .8;
    ctx.globalAlpha=active ? 1 : .65;
    ctx.strokeRect(b.minX,b.minZ,b.maxX-b.minX,b.maxZ-b.minZ);
    ctx.globalAlpha=active ? .26 : .08;
    ctx.fillStyle=laneColors[id];
    ctx.fillRect(b.minX,b.minZ,b.maxX-b.minX,b.maxZ-b.minZ);
  }
  ctx.globalAlpha=1;
  marker(ctx,shipPosition,'#d9eeff',3.6);
  return ctx;
}
export function drawStartingPosition(canvas: HTMLCanvasElement, lane: Lane) {
  const ctx=drawMap(canvas,lane);
  ctx.lineWidth=1.45; ctx.strokeStyle='#f7e2a9';
  for (const chain of lane.routes) {
    for (let i=0; i<chain.length-1; i++) {
      ctx.setLineDash(chain[i].teleport ? [1.3,2.4] : []);
      strokePath(ctx,[chain[i].center,chain[i+1].center]);
    }
    ctx.setLineDash([]);
    marker(ctx,chain[0].center,laneColors[lane.id],3);
  }
}
export function laneAt(p: Point) { return laneIds.find(id => contains(lanes[id].bounds,p)); }

export class Minimap {
  constructor(private canvas: HTMLCanvasElement, private field: Battlefield) {
    const navigate = (event: PointerEvent) => field.panTo(minimapPoint(canvas,event));
    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.isPrimary) return;
      canvas.focus({preventScroll:true});
      canvas.setPointerCapture(event.pointerId);
      navigate(event);
    });
    canvas.addEventListener('pointermove', event => {
      if (canvas.hasPointerCapture(event.pointerId)) navigate(event);
    });
    canvas.addEventListener('keydown', event => {
      const {x,z}=field.cameraCenter;
      switch (event.key) {
        case 'ArrowLeft': field.panTo({x:x-3,z}); break;
        case 'ArrowRight': field.panTo({x:x+3,z}); break;
        case 'ArrowUp': field.panTo({x,z:z+3}); break;
        case 'ArrowDown': field.panTo({x,z:z-3}); break;
        case 'Home': field.home(); break;
        default: return;
      }
      event.preventDefault(); event.stopPropagation();
    });
  }
  draw(game: Match, selected: readonly number[]) {
    const ctx=drawMap(this.canvas,game.lane);
    ctx.lineJoin='round';
    if (this.field.routeVisible) {
      ctx.lineWidth=1; ctx.strokeStyle='#c4e0bb';
      for (const path of this.field.routePaths) strokePath(ctx,path);
      ctx.setLineDash([1,2]);
      for (const chain of game.routes.chains) for (let i=0; i<chain.length-1; i++) {
        if (chain[i].teleport) strokePath(ctx,[chain[i].center,chain[i+1].center]);
      }
      ctx.setLineDash([]);
    }
    for (const chain of game.routes.chains) marker(ctx,chain[0].center,'#edac80',3);
    for (const tower of game.towers) marker(ctx,tower,selected.includes(tower.id) ? '#fff1ac' : game.defenders.length > 1 ? laneColors[game.defenders[tower.owner].position] : '#8ddba1',2.2);
    for (const creep of game.creeps) marker(ctx,creep,'#ff6d59',2);
    for (const [i,defender] of game.defenders.entries()) marker(ctx,defender.builder,i === game.localPlayer ? '#ffda72' : laneColors[defender.position],3.4);
    ctx.strokeStyle='#17272f'; ctx.lineWidth=2.8;
    strokePath(ctx,this.field.viewCorners,true);
    ctx.strokeStyle='#fcf2d5'; ctx.lineWidth=1.2;
    strokePath(ctx,this.field.viewCorners,true);
  }
}
