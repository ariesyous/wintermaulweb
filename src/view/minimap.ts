import { contains, laneColors, laneIds, lanes, mapOrigin, mapSize, pathingAt, shipPosition, terrain, terrainHeight, type Lane, type Point } from '../game/map';
import { clamp, harborLight, mixColor, ridgeScenery, ruinedArches, snowCover, waterColor, waterLevelAt } from '../art/landscape';
import type { Match } from '../game/simulation';
import type { Battlefield } from './battlefield';

const west = mapOrigin.x, north = mapOrigin.z + mapSize;
let background: HTMLCanvasElement | undefined;

function terrainImage() {
  if (background) return background;
  const image = document.createElement('canvas');
  const size = mapSize * 2;
  image.width = image.height = size;
  const ctx = image.getContext('2d')!;
  const pixels = ctx.createImageData(size,size);
  for (let row=0; row<size; row++) for (let col=0; col<size; col++) {
    const x = west+(col+.5)/2, z = north-(row+.5)/2;
    const y = terrainHeight({x,z}), level = waterLevelAt(x,z);
    const slope = terrainHeight({x:x+.8,z:z-.7}) - y;
    const snow = snowCover(x,z);
    let tone: number;
    if (level !== undefined && level > y) tone = waterColor(x,z,level-y);
    else if (Math.abs(slope) > .36) tone = mixColor(0x3d5665,0x92a8aa,snow);
    else if (y < 1.4 && terrain.tiles[Math.floor((z-mapOrigin.z)/2)][Math.floor((x-west)/2)] !== '8') {
      tone = pathingAt(x,z) === '.' ? mixColor(0x758694,0xa1adb1,snow) : mixColor(0x526b79,0x85989e,snow);
    } else tone = mixColor(0x779395,0xc6d4c8,snow);
    const light = clamp(slope * 28,-38,32);
    const i = (row*size+col)*4;
    pixels.data[i] = (tone >> 16) + light;
    pixels.data[i+1] = ((tone >> 8) & 255) + light;
    pixels.data[i+2] = (tone & 255) + light;
    pixels.data[i+3]=255;
  }
  ctx.putImageData(pixels,0,0);
  ctx.setTransform(2,0,0,-2,-west*2,north*2);
  for (const {x,z,size,kind} of ridgeScenery()) {
    const tree = kind === 'spruce', width = size * (tree ? .29 : .6);
    ctx.fillStyle = tree ? '#365e58' : kind === 'ice' ? '#629da9' : '#677e83';
    ctx.beginPath();
    ctx.moveTo(x-width,z-.4*width);
    ctx.lineTo(x+.12*width,z+(tree ? 1.7 : .85)*width);
    ctx.lineTo(x+width,z-.6*width);
    ctx.fill();
  }
  ctx.lineWidth = 1.4; ctx.strokeStyle = '#5c7079';
  for (const {x,z,turn} of ruinedArches) {
    const dx = 2.4*Math.cos(turn), dz = 2.4*Math.sin(turn);
    strokePath(ctx,[{x:x-dx,z:z-dz},{x:x+dx,z:z+dz}]);
  }
  marker(ctx,harborLight,'#e4bd77',2.2);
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
  return ctx;
}
function drawShip(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.translate(shipPosition.x,shipPosition.z);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.3; ctx.strokeStyle = '#243b48'; ctx.fillStyle = '#f6dfab';
  ctx.beginPath();
  ctx.moveTo(-4,.1); ctx.lineTo(-2.1,-2); ctx.lineTo(2,-2); ctx.lineTo(4,.1); ctx.closePath();
  ctx.moveTo(-2.5,1); ctx.lineTo(.4,4.7); ctx.lineTo(.4,1); ctx.closePath();
  ctx.stroke(); ctx.fill(); ctx.restore();
}
function drawWaypoints(ctx: CanvasRenderingContext2D, lane: Lane) {
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 8.5px sans-serif';
  lane.waypoints.forEach(({center},i) => {
    ctx.save(); ctx.translate(center.x,center.z); ctx.scale(1,-1);
    ctx.beginPath(); ctx.arc(0,0,5.1,0,2*Math.PI);
    ctx.fillStyle='#202a34'; ctx.fill(); ctx.lineWidth=1.2; ctx.strokeStyle='#ffdf8b'; ctx.stroke();
    ctx.fillStyle='#fff3cf'; ctx.fillText(String(i+1),0,.45); ctx.restore();
  });
  ctx.restore();
}
export function drawStartingPosition(canvas: HTMLCanvasElement, lane: Lane) {
  const ctx=drawMap(canvas,lane);
  for (const chain of lane.routes) {
    for (let i=0; i<chain.length-1; i++) {
      ctx.setLineDash(chain[i].teleport ? [1.3,2.4] : []);
      const leg = [chain[i].center,chain[i+1].center];
      ctx.lineWidth=2.7; ctx.strokeStyle='#394953'; strokePath(ctx,leg);
      ctx.lineWidth=1.35; ctx.strokeStyle='#ffe3a3'; strokePath(ctx,leg);
    }
    ctx.setLineDash([]);
    marker(ctx,chain[0].center,laneColors[lane.id],3);
  }
  drawShip(ctx);
  drawWaypoints(ctx,lane);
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
    drawShip(ctx);
    for (const tower of game.towers) marker(ctx,tower,selected.includes(tower.id) ? '#fff1ac' : game.defenders.length > 1 ? laneColors[game.defenders[tower.owner].position] : '#8ddba1',2.2);
    for (const creep of game.creeps) marker(ctx,creep,'#ff6d59',2);
    for (const [i,defender] of game.defenders.entries()) marker(ctx,defender.builder,i === game.localPlayer ? '#ffda72' : laneColors[defender.position],3.4);
    ctx.strokeStyle='#17272f'; ctx.lineWidth=2.8;
    strokePath(ctx,this.field.viewCorners,true);
    ctx.strokeStyle='#fcf2d5'; ctx.lineWidth=1.2;
    strokePath(ctx,this.field.viewCorners,true);
    drawWaypoints(ctx,game.lane);
  }
}
