import { Camera } from '@babylonjs/core/Cameras/camera';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import '@babylonjs/core/Culling/ray';
import { Engine } from '@babylonjs/core/Engines/engine';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Plane } from '@babylonjs/core/Maths/math.plane';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreateLines, CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { createBattlefieldArt } from '../art/battlefield';
import { animateTowerAttack, animateUnitModel, createBuilderModel, createCreepModel, createShipModel, createSummonModel, createTowerModel, foldFlightWings } from '../art/units';
import { bloodlust } from '../game/outland';
import { laneColors, laneIds, lanes, mapBounds, mapSize, shipPosition, terrainHeight, type Lane, type Point } from '../game/map';
import { TOWERS, isHumanTower, type RaceId } from '../game/towers';
import { HZ, type CombatEvent, type DeathEvent, type Match, type TowerKind } from '../game/simulation';
import { deathStyle } from '../art/deaths';
import { CombatEffects, deathDuration } from './combatEffects';

interface Input {
  hover(p: Point | null): void;
  placing(): boolean;
  click(p: Point, tower: number | undefined, shift: boolean, sameType: boolean, builder: boolean): void;
  box(ids: number[], add: boolean): void;
  move(p: Point, creep: number | undefined): void;
}
interface Actor {
  root: TransformNode; type: string; health?: AbstractMesh; status?: AbstractMesh; statusTint?: string;
  attack?: { heading: number; tick: number };
  hp?: number; hitAt?: number;
}
interface Corpse { root: TransformNode; meshes: ReturnType<TransformNode['getChildMeshes']> }
const turnsToFire = (kind: TowerKind) => kind==='cannon' || kind==='siege-engine' || kind==='knight' || (!isHumanTower(kind) && !!TOWERS[kind].attack);
const color = (hex: string) => Color3.FromHexString(hex);
const vec = (p: Point, y = 0) => new Vector3(p.x, terrainHeight(p)+y, p.z);

function paint(scene: Scene, name: string, hex: string, alpha = 1): StandardMaterial {
  const m = new StandardMaterial(name, scene);
  m.disableLighting = true;
  m.emissiveColor = color(hex);
  m.alpha = alpha;
  m.backFaceCulling = false;
  return m;
}

function ring(scene: Scene, name: string, radius: number, hex: string) {
  const points = Array.from({ length: 97 }, (_, i) => new Vector3(
    radius * Math.cos(i * Math.PI / 48), 0.095, radius * Math.sin(i * Math.PI / 48),
  ));
  const mesh = CreateLines(name, { points }, scene);
  mesh.color = color(hex);
  mesh.isPickable = false;
  return mesh;
}

function routeArrows(scene: Scene, path: Point[], material: StandardMaterial) {
  const positions: number[] = [];
  const indices: number[] = [];
  const colors: number[] = [];
  const chevron = [[-.32,-.31],[.08,-.31],[.39,0],[.08,.31],[-.32,.31],[.00,0]];
  const rim = color('#235755'), face = color('#9bdecc');
  let until = 0.4;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 0.001) continue;
    const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
    for (; until < len; until += 1.8) {
      const x = a.x + dx * until, z = a.z + dz * until;
      const base = positions.length / 3;
      for (const scale of [1, .72]) {
        const tint = scale === 1 ? rim : face;
        for (const [forward, side] of chevron) {
          const px = x + (dx * forward - dz * side) * scale, pz = z + (dz * forward + dx * side) * scale;
          positions.push(px, terrainHeight({x:px,z:pz})+.085, pz);
          colors.push(tint.r,tint.g,tint.b,1);
        }
      }
      for (let j = 0; j < 6; j++) {
        const a = base + j, b = base + (j+1)%6;
        indices.push(a,b,b+6,a,b+6,a+6);
      }
      for (const j of [0,1,5,1,2,5,2,3,5,3,4,5]) indices.push(base + 6 + j);
    }
    until -= len;
  }
  const mesh = new Mesh('creep route', scene);
  const geometry = new VertexData();
  geometry.positions = positions;
  geometry.indices = indices;
  geometry.colors = colors;
  geometry.applyToMesh(mesh);
  mesh.material = material;
  mesh.isPickable = false;
  return mesh;
}

function groundOrderMarker(scene: Scene) {
  const positions: number[] = [], indices: number[] = [], colors: number[] = [];
  const face = color('#75e953'), edge = color('#125b35');
  for (const [dx,dz] of [[1,0],[0,1],[-1,0],[0,-1]]) {
    const base = positions.length / 3;
    // Each chevron points back toward the order position in the ground plane.
    for (const [radius,side,shade] of [
      [.43,0,face], [.97,-.43,face], [1.32,-.43,edge],
      [.80,0,edge], [1.32,.43,edge], [.97,.43,face],
    ] as const) {
      positions.push(dx*radius - dz*side, 0, dz*radius + dx*side);
      colors.push(shade.r,shade.g,shade.b,1);
    }
    for (const n of [0,1,2,0,2,3,0,3,4,0,4,5]) indices.push(base+n);
  }
  const mesh = new Mesh('builder order arrows',scene);
  const geometry = new VertexData();
  geometry.positions = positions; geometry.indices = indices; geometry.colors = colors;
  geometry.applyToMesh(mesh);
  mesh.material = paint(scene,'order highlight','#ffffff');
  mesh.isPickable = false;
  mesh.setEnabled(false);
  return mesh;
}

export class Battlefield {
  readonly scene: Scene;
  readonly engine: Engine;
  readonly camera: FreeCamera;
  private builder: TransformNode;
  private readonly ship: TransformNode;
  private readonly actors = new Map<number, Actor>();
  private readonly markerSources = new Map<string,Mesh>();
  private readonly effects: CombatEffects;
  private readonly dying = new Map<DeathEvent,Corpse>();
  private readonly grid: Mesh;
  private readonly builderRing: Mesh;
  private readonly orderMarker: Mesh;
  private orderTime = 0;
  private readonly selectionRings = new Map<number, Mesh>();
  private readonly focus = new Vector3(0, 0, -2.5);
  private useClassicAngle = true;
  private bearing = 0;
  private inclination = 0;
  private homeLane = lanes.red;
  private readonly direction = new Vector3(0,80,0);
  private readonly routePaint: StandardMaterial;
  private readonly ghostPaint: StandardMaterial;
  private readonly shadowPaint: StandardMaterial;
  private readonly hpPaint: StandardMaterial;
  private readonly heldPaint: StandardMaterial;
  private readonly heldTiles = new Map<string, Mesh>();
  private readonly gateTimber: StandardMaterial;
  private readonly gateIron: StandardMaterial;
  private readonly tile: Mesh;
  private range: Mesh;
  private airRange: Mesh;
  private ghost?: TransformNode;
  private ghostKind?: TowerKind;
  private routeMeshes: Mesh[] = [];
  private previousGame?: Match;
  private revision = -1;
  private airRoute = false;
  private gate?: { root: TransformNode; doors: TransformNode[]; herald: TransformNode; start: number };
  private scale = 1;
  private readonly plane = new Plane(0, 1, 0, 0);
  private viewAxes: ArrayLike<number> = [];
  gridVisible = false;
  routeVisible = true;
  viewCorners: Point[] = [];
  routePaths: Point[][] = [];

  constructor(private canvas: HTMLCanvasElement, private input: Input) {
    this.engine = new Engine(canvas, true, { stencil: true, powerPreference: 'high-performance' }, false);
    this.engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 1.5));
    this.scene = new Scene(this.engine);
    const scene = this.scene;
    scene.clearColor = new Color4(.13,.23,.28,1);
    scene.skipPointerMovePicking = true;
    this.camera = new FreeCamera('Commander', this.focus.add(this.direction), scene);
    this.camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
    this.camera.minZ = .1;
    this.camera.maxZ = 1600;
    scene.activeCamera = this.camera;
    this.camera.updateUpVectorFromRotation = true;
    const sky = new HemisphericLight('Icecrown sky', new Vector3(0,1,0), scene);
    sky.diffuse = color('#dbeaf1');
    sky.groundColor = color('#7b909a');
    sky.intensity = .79;
    const sun = new DirectionalLight('Winter sun', new Vector3(.58,-.94,.32), scene);
    sun.diffuse = color('#fff1d9');
    sun.intensity = .73;
    scene.fogMode = Scene.FOGMODE_LINEAR;
    scene.fogColor = color('#7298a6');
    scene.fogStart = 99;
    scene.fogEnd = 175;
    createBattlefieldArt(scene);

    this.ship = createShipModel(scene);
    this.ship.position.set(shipPosition.x,-3.52,shipPosition.z);
    this.ship.rotation.y = -1.13;
    this.builderRing = ring(scene,'builder selection',.82,'#f5d794');
    this.orderMarker = groundOrderMarker(scene);
    this.range = ring(scene,'weapon range',1,'#4a998e');
    this.range.setEnabled(false);
    this.airRange = ring(scene,'air weapon range',1,'#b99de4');
    this.airRange.setEnabled(false);
    const lines: Vector3[][] = [];
    for (const id of laneIds) {
      const lane = lanes[id], b = lane.bounds;
      for (let x=b.minX; x<=b.maxX; x++) lines.push([vec({x,z:b.minZ},.03),vec({x,z:b.maxZ},.03)]);
      for (let z=b.minZ; z<=b.maxZ; z++) lines.push([vec({x:b.minX,z},.03),vec({x:b.maxX,z},.03)]);
    }
    const grid = CreateLineSystem('building grid',{lines,useVertexAlpha:true},scene);
    grid.color = color('#4b727c');
    grid.alpha = .32;
    grid.isPickable = false;
    this.grid = grid;
    this.routePaint = paint(scene,'route paint','#ffffff',.91);
    this.ghostPaint = paint(scene,'blueprint foundation','#40c5a3',.46);
    this.shadowPaint = paint(scene,'contact shadow','#21363b',.27);
    this.hpPaint = paint(scene,'creep health','#62e4b3');
    this.heldPaint = paint(scene,'reserved footprint','#b99258',.48);
    this.gateTimber = paint(scene,'frostgate timbers','#78898b');
    this.gateIron = paint(scene,'frostgate braces','#523c37');
    this.effects = new CombatEffects(scene,(at,radius) => this.inView(at,radius));
    this.tile = CreateGround('placement footprint',{width:1.97,height:1.97},scene);
    this.tile.material = this.ghostPaint;
    this.tile.isPickable = false;
    this.tile.setEnabled(false);
    this.builder = this.makeBuilder('human');
    this.connect();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  private makeBuilder(race: RaceId, local = true) {
    const model = createBuilderModel(this.scene,race,true);
    for (const mesh of model.getChildMeshes()) { mesh.metadata = {builder:local}; mesh.isPickable = local; }
    model.scaling.setAll(1.34);
    this.contact(model,.85);
    return model;
  }

  private marker(key: string, make: () => Mesh): AbstractMesh {
    if (!this.engine.getCaps().instancedArrays) {
      const mesh = make();
      mesh.isPickable = false;
      return mesh;
    }
    let source = this.markerSources.get(key);
    if (!source) {
      source = make();
      source.isVisible = source.isPickable = false;
      source.freezeWorldMatrix();
      this.markerSources.set(key,source);
    }
    const instance = source.createInstance(key);
    instance.isPickable = false;
    return instance;
  }

  private markerRing(name: string, radius: number, tint: string) {
    return this.marker(name+tint,() => ring(this.scene,name,radius,tint));
  }

  private contact(root: TransformNode, r: number) {
    const shadow = this.marker('contact',() => {
      const mesh = CreateDisc('contact',{radius:1,tessellation:20},this.scene);
      mesh.material = this.shadowPaint;
      return mesh;
    });
    shadow.rotation.x = Math.PI / 2;
    shadow.position.y = .04;
    shadow.scaling.set(r,.77*r,1);
    shadow.parent = root;
  }

  resize() {
    this.engine.resize();
    const aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
    if (!aspect) return;
    const portrait = aspect < 1;
    // The original lane camera looked back at its center from (51,57,-25),
    // swinging toward the long axis of the map on a portrait screen.
    const x = portrait ? 8 : 51, z = portrait ? 56 : 25;
    const bearing = Math.atan2(-x,z), inclination = Math.atan2(Math.hypot(x,z),57);
    if (this.useClassicAngle) { this.bearing = bearing; this.inclination = inclination; }
    const b = this.homeLane.bounds, width = b.maxX-b.minX, depth = b.maxZ-b.minZ;
    const across = Math.cos(bearing)*width - Math.sin(bearing)*depth;
    const up = (Math.cos(bearing)*depth - Math.sin(bearing)*width)*Math.cos(inclination);
    const vertical = Math.max(portrait ? 44 : 29, up+2, Math.max(portrait ? 28 : 57,across+2)/aspect) / this.scale;
    this.camera.orthoTop = vertical / 2;
    this.camera.orthoBottom = -vertical / 2;
    this.camera.orthoRight = vertical * aspect / 2;
    this.camera.orthoLeft = -vertical * aspect / 2;
    this.camera.getProjectionMatrix(true);
    this.updateCamera();
  }

  private updateCamera() {
    const pullback = Math.max(1,1/this.scale);
    this.focus.y = terrainHeight(this.focus);
    this.plane.d = -this.focus.y;
    // Set the orientation directly. A look-at camera with world-up as its reference
    // loses its bearing at the pole, exactly where an overhead view starts.
    const horizontal = 80*Math.sin(this.inclination);
    this.direction.set(-horizontal*Math.sin(this.bearing),80*Math.cos(this.inclination),-horizontal*Math.cos(this.bearing));
    this.camera.position.copyFrom(this.focus.add(this.direction.scale(pullback)));
    this.camera.rotation.set(Math.PI/2-this.inclination,this.bearing,0);
    this.scene.fogStart = 99*pullback;
    this.scene.fogEnd = 175*pullback;
    this.viewAxes = this.camera.getViewMatrix(true).m;
    const { clientWidth: w, clientHeight: h } = this.canvas;
    this.viewCorners = [[0,0], [w,0], [w,h], [0,h]]
      .map(([x,y]) => this.groundAt(x, y))
      .filter((point): point is Point => point !== null);
  }

  // Project onto the camera axes before allocating a model. The vertical margin
  // includes the terrain relief, flying units and the tops of towers.
  private inView(at: Point, radius = 4) {
    const x = at.x-this.focus.x, z = at.z-this.focus.z, m = this.viewAxes;
    return Math.abs(x*m[0]+z*m[8]) <= this.camera.orthoRight!+radius &&
      Math.abs(x*m[1]+z*m[9]) <= this.camera.orthoTop!+radius+8;
  }

  get cameraCenter(): Readonly<Point> { return this.focus; }

  panTo(point: Point) {
    this.focus.x = Math.max(mapBounds.minX, Math.min(mapBounds.maxX, point.x));
    this.focus.z = Math.max(mapBounds.minZ, Math.min(mapBounds.maxZ, point.z));
    this.updateCamera();
  }

  zoom(factor: number) { this.scale = Math.max(.1, Math.min(2.15,this.scale * factor)); this.resize(); }
  rotate(steps: number) {
    this.useClassicAngle = false;
    this.bearing = (this.bearing + steps*Math.PI/12) % (2*Math.PI);
    this.updateCamera();
  }
  tilt(steps: number) {
    this.useClassicAngle = false;
    this.inclination = Math.max(0,Math.min(Math.PI/3,this.inclination + steps*Math.PI/12));
    this.updateCamera();
  }
  fitMap() {
    this.useClassicAngle = false;
    this.bearing = this.inclination = 0;
    this.scale *= 2*Math.min(this.camera.orthoRight!,this.camera.orthoTop!)/(mapSize+6);
    this.focus.set(mapBounds.minX+mapSize/2,0,mapBounds.minZ+mapSize/2);
    this.resize();
  }
  soundPan(at: Point): number {
    const view = this.camera.getViewMatrix().m;
    const horizontal = (at.x-this.focus.x)*view[0] + (at.z-this.focus.z)*view[8];
    return Math.max(-1,Math.min(1,horizontal/(this.camera.orthoRight || 1)));
  }
  home(lane: Lane = this.previousGame?.lane ?? lanes.red) {
    this.homeLane = lane;
    this.useClassicAngle = true;
    this.focus.set(lane.center.x,0,lane.center.z - (lane.id === 'gray' ? 2.5 : 0));
    this.scale = 1;
    this.resize();
  }
  focusBuilder(game: Match) { this.focus.set(game.builder.x,0,game.builder.z); this.scale = 1.48; this.resize(); }
  markGround(at: Point) {
    this.orderTime = performance.now();
    this.orderMarker.position.copyFrom(vec(at,.14));
    this.orderMarker.setEnabled(true);
  }
  private ground(clientX: number, clientY: number): Point | null {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX-rect.left, y = clientY-rect.top;
    const ground = this.scene.pick(x,y,mesh => mesh.metadata?.mapTerrain === true)?.pickedPoint;
    // Send map coordinates over the wire. Babylon's Vector3 serializes its private fields.
    return ground ? {x:ground.x,z:ground.z} : this.groundAt(x,y);
  }
  private groundAt(x: number, y: number): Point | null {
    const ray = this.scene.createPickingRay(x, y, null, this.camera);
    const length = ray.intersectsPlane(this.plane);
    if (length === null || length < 0) return null;
    const p = ray.origin.add(ray.direction.scale(length));
    return { x:p.x, z:p.z };
  }

  towersInRect(left = 0, top = 0, right = this.canvas.clientWidth, bottom = this.canvas.clientHeight) {
    const matrix = this.camera.getViewMatrix().multiply(this.camera.getProjectionMatrix());
    const viewport = this.camera.viewport.toGlobal(this.canvas.clientWidth, this.canvas.clientHeight);
    const ids: number[] = [];
    for (const [id, actor] of this.actors) {
      if (!actor.type.startsWith('tower-') || actor.type.endsWith('-queued')) continue;
      const {min, max} = actor.root.getHierarchyBoundingVectors();
      let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity;
      for (const x of [min.x,max.x]) for (const y of [min.y,max.y]) for (const z of [min.z,max.z]) {
        const p = Vector3.Project(new Vector3(x,y,z), Matrix.IdentityReadOnly, matrix, viewport);
        x1 = Math.min(x1,p.x); x2 = Math.max(x2,p.x);
        y1 = Math.min(y1,p.y); y2 = Math.max(y2,p.y);
      }
      if (x2 >= left && x1 <= right && y2 >= top && y1 <= bottom) ids.push(id);
    }
    return ids;
  }

  private connect() {
    const canvas = this.canvas;
    const box = document.getElementById('selection-box')!;
    let down: {x:number; y:number; button:number; moved:boolean; pan:boolean; started:number; at:Point | null} | undefined;
    let lastClick: {id:number; x:number; y:number; time:number} | undefined;
    canvas.addEventListener('contextmenu',e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => {
      canvas.focus({preventScroll:true});
      canvas.setPointerCapture(e.pointerId);
      down = {x:e.clientX, y:e.clientY, button:e.button, moved:false, pan:e.button === 1 || e.pointerType === 'touch',
        started:e.timeStamp, at:this.ground(e.clientX,e.clientY)};
    });
    canvas.addEventListener('pointermove', e => {
      const p = this.ground(e.clientX,e.clientY);
      if (down && (down.moved || Math.hypot(e.clientX-down.x,e.clientY-down.y)>6)) {
        down.moved = true;
        lastClick = undefined;
        if (down.pan && down.at && p) {
          this.panTo({x: this.focus.x + down.at.x - p.x, z: this.focus.z + down.at.z - p.z});
        } else if (down.button === 0 && !this.input.placing()) {
          const rect = canvas.getBoundingClientRect();
          box.hidden = false;
          Object.assign(box.style, {left:Math.min(e.clientX,down.x)-rect.left+'px', top:Math.min(e.clientY,down.y)-rect.top+'px',
            width:Math.abs(e.clientX-down.x)+'px', height:Math.abs(e.clientY-down.y)+'px'});
        }
        this.input.hover(null);
      } else this.input.hover(p);
    });
    canvas.addEventListener('pointerup', e => {
      const drag = down;
      down = undefined;
      if (!drag) return;
      const rect = canvas.getBoundingClientRect();
      if (drag.moved) {
        if (!box.hidden) {
          this.input.box(this.towersInRect(Math.min(drag.x,e.clientX)-rect.left,Math.min(drag.y,e.clientY)-rect.top,
            Math.max(drag.x,e.clientX)-rect.left,Math.max(drag.y,e.clientY)-rect.top), e.shiftKey);
          box.hidden = true;
        }
        return;
      }
      const p = this.ground(e.clientX,e.clientY);
      if (!p) return;
      const picked = this.scene.pick(e.clientX-rect.left,e.clientY-rect.top,m =>
        m.isPickable && (m.metadata?.towerId !== undefined || m.metadata?.creepId !== undefined || m.metadata?.builder));
      const hit = picked?.pickedMesh?.metadata;
      const touchOrder = e.pointerType === 'touch' && e.timeStamp - drag.started >= 500 && !this.input.placing();
      if (drag.button === 2 || touchOrder) { lastClick = undefined; this.input.move(p,hit?.creepId); return; }
      if (drag.button !== 0) return;
      const towerId = hit?.towerId ?? (!hit && this.previousGame?.towers.find(t => t.work !== 'queued' && Math.abs(t.x-p.x)<1 && Math.abs(t.z-p.z)<1)?.id);
      const plainClick = !e.shiftKey && !e.ctrlKey && !this.input.placing();
      const double = plainClick && lastClick && lastClick.id === towerId && e.timeStamp-lastClick.time <= 450 && Math.hypot(e.clientX-lastClick.x,e.clientY-lastClick.y) <= 6;
      lastClick = plainClick && !double && typeof towerId === 'number' ? {id:towerId,x:e.clientX,y:e.clientY,time:e.timeStamp} : undefined;
      this.input.click(p,typeof towerId === 'number' ? towerId : undefined,e.shiftKey,e.ctrlKey || !!double,!!hit?.builder);
    });
    canvas.addEventListener('pointercancel', () => { down = undefined; box.hidden = true; lastClick = undefined; });
    canvas.addEventListener('pointerleave',() => { if (!down) this.input.hover(null); });
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const delta = e.deltaY || e.deltaX;
      if (!delta) return;
      // Trackpads send many small pixel deltas. A mouse wheel usually sends a whole notch.
      const notch = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 3 : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? 1 : 100;
      const steps = Math.max(-1,Math.min(1,delta/notch));
      if (e.shiftKey) this.rotate(steps);
      else if (e.altKey) this.tilt(steps);
      else this.zoom(1.12 ** -steps);
      if (this.input.placing()) this.input.hover(this.ground(e.clientX,e.clientY));
    }, {passive:false});
  }

  setPreview(p: Point | null, kind: TowerKind | null, ok: boolean) {
    const visible = !!p && !!kind;
    this.tile.setEnabled(visible);
    if (this.ghostKind !== (kind ?? undefined)) {
      this.ghost?.dispose();
      this.ghost = undefined;
      this.ghostKind = kind ?? undefined;
      if (kind) {
        this.ghost = createTowerModel(this.scene, kind);
        for (const mesh of this.ghost.getChildMeshes()) { mesh.visibility = .52; mesh.isPickable = false; }
      }
    }
    this.ghost?.setEnabled(visible);
    if (p && kind) {
      this.ghostPaint.emissiveColor = color(ok ? '#46bf9a' : '#e45b58');
      this.tile.position.copyFrom(vec(p,.1));
      this.ghost?.position.copyFrom(vec(p,.12));
    }
  }

  private actor(id: number, type: string, make: () => TransformNode) {
    let actor = this.actors.get(id);
    if (actor?.type !== type) {
      actor?.root.dispose();
      actor = {root:make(),type};
      this.actors.set(id,actor);
    }
    return actor;
  }

  private pin(id: string, p: Vector3) {
    const el = document.getElementById(id);
    if (!el) return;
    const pos = Vector3.Project(p,Matrix.Identity(),this.scene.getTransformMatrix(),this.camera.viewport.toGlobal(this.canvas.clientWidth,this.canvas.clientHeight));
    el.style.left = `${pos.x}px`;
    el.style.top = `${pos.y}px`;
    el.hidden = pos.x < 20 || pos.x > this.canvas.clientWidth-20 || pos.y < 32 || pos.y > this.canvas.clientHeight-30;
  }

  private renderGate(game: Match) {
    if (game.wave.category !== 'boss') {
      if (this.gate) { this.gate.root.dispose(); this.gate = undefined; }
      return;
    }
    if (!this.gate) {
      const root = new TransformNode('Archimonde at the frostgate',this.scene);
      const entrance = game.lane.routes[0][0].center;
      root.position.copyFrom(vec(entrance));
      const doors = [-1,1].map(side => {
        const hinge = new TransformNode('gate hinge',this.scene);
        hinge.parent = root; hinge.position.x = side*1.8;
        for (let i=0;i<4;i++) {
          const timber = CreateBox('gate timber',{width:.36,height:2.55,depth:.18},this.scene);
          timber.parent = hinge; timber.position.set(-side*(.19+i*.43),1.3,0);
          timber.material = this.gateTimber; timber.isPickable = false;
        }
        for (const y of [.65,1.8]) {
          const band = CreateBox('gate brace',{width:1.75,height:.12,depth:.26},this.scene);
          band.parent = hinge; band.position.set(-side*.84,y,0); band.material = this.gateIron; band.isPickable = false;
        }
        return hinge;
      });
      const herald = createCreepModel(this.scene,'archimonde');
      herald.parent = root; herald.position.z = 1.55; herald.rotation.y = Math.PI; herald.scaling.setAll(1.36);
      for (const mesh of herald.getChildMeshes()) mesh.isPickable = false;
      this.gate = {root,doors,herald,start:game.tick};
    }
    const {doors,herald,start} = this.gate;
    const progress = game.phase === 'prepare' ? Math.min(1,Math.max(0,(game.tick-start)/HZ-1)/1.4) : 1;
    doors.forEach((d,i) => { d.rotation.y = (i ? 1 : -1)*progress*1.65; d.rotation.x = progress*.42; });
    herald.setEnabled(game.phase === 'prepare');
    if (game.phase === 'prepare') animateUnitModel(herald,game.tick/HZ,progress < 1);
  }

  private beginDeath(event: DeathEvent) {
    if (event.kind !== 'archimonde' && !this.inView(event.at)) return;
    this.actors.get(event.id)?.root.dispose();
    this.actors.delete(event.id);
    // Fading corpses need independent material visibility, unlike the instanced living wave.
    const root = createCreepModel(this.scene,event.kind);
    const meshes=root.getChildMeshes();
    for (const mesh of meshes) { mesh.isPickable=false; mesh.metadata=null; }
    this.dying.set(event,{root,meshes});
  }

  private animateDeaths(tick: number) {
    for (const [e,{root,meshes}] of this.dying) {
      const age=(tick-e.tick)/HZ, t=Math.min(1,age/deathDuration(e));
      if (t>=1) { root.dispose(); this.dying.delete(e); continue; }
      const style=deathStyle(e), side=e.id%2 ? -1 : 1;
      const fade=Math.min(1,(1-t)/.35);
      root.rotation.set(0,e.heading,0);
      root.position.copyFrom(vec(e.at,.04));
      root.scaling.setAll(1.36);
      if (style==='spirit') {
        animateUnitModel(root,tick/HZ+e.id*.17);
        root.position.y+=t*.98;
        root.rotation.y+=side*t*2.4;
        root.scaling.setAll(1.36*(1-t*t));
      } else if (style==='flying') {
        const fall=Math.min(1,t/.51), drift=1-(1-fall)**2;
        root.position.x+=Math.sin(e.heading)*drift*.83;
        root.position.z+=Math.cos(e.heading)*drift*.83;
        root.position.y+=.94*(1-fall*fall)+.18*drift;
        root.rotation.z=side*(.18+.98*drift);
        root.rotation.x=.43*drift;
        foldFlightWings(root,Math.min(1,t*3));
      } else {
        const boss=style==='boss', heavy=style==='construct';
        const fall=Math.max(0,Math.min(1,(t-(boss ? .17 : .04))/(boss ? .39 : .48)));
        const ease=fall*fall*(3-2*fall);
        root.rotation.x=(boss ? -.99 : .93)*ease;
        root.rotation.z=side*((heavy ? .86 : .58)*ease+.13*Math.sin(t*Math.PI*3)*(1-ease));
        root.position.y+=(boss ? .57 : .20)*ease;
      }
      for (const mesh of meshes) mesh.visibility=fade;
    }
  }

  get showingBossDeath() {
    for (const e of this.dying.keys()) if (e.kind==='archimonde') return true;
    return false;
  }

  render(game: Match, selected: readonly number[], visualTick = game.tick, events: readonly CombatEvent[] = []) {
    if (this.previousGame !== game) {
      if ((this.previousGame?.race ?? 'human') !== game.race) {
        this.builder.dispose();
        this.builder = this.makeBuilder(game.race);
      }
      for (const actor of this.actors.values()) actor.root.dispose();
      this.actors.clear();
      for (const corpse of this.dying.values()) corpse.root.dispose();
      this.dying.clear();
      this.effects.reset();
      this.gate?.root.dispose();
      this.gate = undefined;
      this.orderMarker.setEnabled(false);
      this.revision = -1;
      this.previousGame = game;
    }
    if (this.revision !== game.routeRevision || this.airRoute !== game.wave.flying) {
      for (const mesh of this.routeMeshes) mesh.dispose();
      this.airRoute = game.wave.flying;
      this.routePaths = game.routes.segments(this.airRoute);
      this.routeMeshes = this.routePaths.map(path => routeArrows(this.scene,path,this.routePaint));
      const held = new Set<string>();
      for (const p of game.heldFootprints) {
        const key = `${p.x},${p.z}`;
        held.add(key);
        if (this.heldTiles.has(key)) continue;
        const marker = CreateGround('sold tower footprint',{width:1.94,height:1.94},this.scene);
        marker.position.copyFrom(vec(p,.08));
        marker.material = this.heldPaint;
        marker.isPickable = false;
        this.heldTiles.set(key,marker);
      }
      for (const [key,marker] of this.heldTiles) if (!held.has(key)) { marker.dispose(); this.heldTiles.delete(key); }
      this.revision = game.routeRevision;
    }
    for (const mesh of this.routeMeshes) mesh.setEnabled(this.routeVisible);
    this.renderGate(game);
    this.grid.setEnabled(this.gridVisible || !!this.ghostKind);
    const seconds = visualTick / HZ;
    this.builder.position.copyFrom(vec(game.builder));
    this.builder.rotation.y = game.builder.heading;
    this.builderRing.position.copyFrom(this.builder.position);
    this.builderRing.setEnabled(selected.length === 0);
    if (this.orderMarker.isEnabled()) {
      const progress = Math.min(1,(performance.now()-this.orderTime)/600);
      this.orderMarker.scaling.setAll(.24 + 1.14*(1-progress)**2);
      this.orderMarker.visibility = Math.min(1,(1-progress)*4);
      this.orderMarker.setEnabled(progress < 1 && !game.ended);
    }
    animateUnitModel(this.builder,seconds,game.builder.moving);
    this.ship.rotation.z = Math.sin(seconds * .72) * .012;
    const live = new Set<number>();
    for (const [player,defender] of game.defenders.entries()) {
      if (player === game.localPlayer || !this.inView(defender.builder)) continue;
      const id = -1-player;
      const actor = this.actor(id,'allied-builder-'+defender.race,() => {
        const model = this.makeBuilder(defender.race,false);
        this.markerRing('allied builder color',.88,laneColors[defender.position]).parent = model;
        return model;
      });
      actor.root.position.copyFrom(vec(defender.builder));
      actor.root.rotation.y = defender.builder.heading;
      animateUnitModel(actor.root,seconds,defender.builder.moving);
      live.add(id);
    }
    for (const t of game.towers) {
      if (!this.inView(t)) continue;
      const draft = t.work === 'queued';
      const kind = draft ? t.blueprint : t.kind;
      const actor = this.actor(t.id, 'tower-' + kind + (draft ? '-queued' : ''), () => {
        const model = createTowerModel(this.scene,kind,!draft);
        for (const mesh of model.getChildMeshes()) { mesh.metadata = {towerId:t.id}; if (draft) mesh.visibility = .46; }
        if (!draft) {
          this.contact(model,1.23);
          if (game.defenders.length > 1) this.markerRing('defender color',.97,laneColors[game.defenders[t.owner].position]).parent = model;
        }
        return model;
      });
      actor.root.position.copyFrom(vec(t));
      const bloodlustScale = game.tick < (t.bloodlustUntil ?? 0) ? bloodlust.size : 1;
      const constructionHeight = t.work === 'building' ? .3 + .7 * (1 - t.remaining) : 1;
      actor.root.scaling.set(bloodlustScale,bloodlustScale*constructionHeight,bloodlustScale);
      if (!draft && (kind === 'juvenile-phoenix' || kind.startsWith('aviary-') || kind === 'dwarf-flying' ||
        kind === 'galaxy-crow' || kind === 'galaxy-moonlight' || kind === 'galaxy-mist' ||
        kind === 'outland-hatchling' || kind === 'outland-nether-drake' || kind === 'outland-magtheridon'))
        animateUnitModel(actor.root,seconds+t.id*.17);
      if (t.work==='ready' && turnsToFire(kind)) {
        const target=game.creeps.find(c=>c.id===t.targetId);
        if (target) {
          actor.attack ??= {heading:0,tick:-Infinity};
          actor.attack.heading=Math.atan2(target.x-t.x,target.z-t.z);
        }
      }
      live.add(t.id);
    }
    for (const unit of game.summons) {
      if (!this.inView(unit)) continue;
      const actor = this.actor(unit.id,unit.kind,() => {
        const model = createSummonModel(this.scene,unit.kind);
        for (const mesh of model.getChildMeshes()) mesh.isPickable = false;
        return model;
      });
      actor.root.position.copyFrom(vec(unit,unit.kind === 'hawk' ? 1.1 : .02));
      actor.root.rotation.y = unit.heading;
      animateUnitModel(actor.root,seconds+unit.id*.17,unit.moving);
      live.add(unit.id);
    }
    for (const c of game.creeps) {
      if (!this.inView(c)) continue;
      const actor = this.actor(c.id,c.kind,() => {
        const model = createCreepModel(this.scene,c.kind,true);
        for (const mesh of model.getChildMeshes()) { mesh.metadata = {creepId:c.id}; mesh.isPickable = true; }
        model.scaling.setAll(1.36);
        return model;
      });
      actor.root.position.copyFrom(vec(c,game.wave.flying ? .95+.095*Math.sin(seconds*5.3+c.id) : .04));
      actor.root.rotation.y = c.heading;
      if (actor.hp!==undefined && c.hp<actor.hp) actor.hitAt=game.tick;
      actor.hp=c.hp;
      if (actor.hitAt!==undefined) {
        const recoil=Math.min(1,(visualTick-actor.hitAt)/(.20*HZ));
        actor.root.rotation.x=-Math.sin(recoil*Math.PI)*(1-recoil)*(c.kind==='archimonde' ? .10 : .26);
        if (recoil>=1) actor.hitAt=undefined;
      }
      animateUnitModel(actor.root,seconds+c.id*.17,true);
      const chilled = c.coldUntil > game.tick || c.frostUntil > game.tick;
      const stunned = (c.stunUntil ?? 0) > game.tick;
      const tint = stunned ? (chilled ? '#ffbfff' : '#ffbf59') : chilled ? '#99deff' : c.acid || c.poison.length ? '#99e859' : undefined;
      if (actor.statusTint !== tint) {
        actor.status?.dispose();
        actor.statusTint = tint;
        actor.status = tint ? this.markerRing('creep status',.51,tint) : undefined;
        if (actor.status) actor.status.parent = actor.root;
      }
      if (c.hp < c.maxHp) {
        if (!actor.health) {
          actor.health = this.marker('health',() => {
            const mesh = CreatePlane('health',{width:.93,height:.10},this.scene);
            mesh.material = this.hpPaint;
            return mesh;
          });
          actor.health.parent = actor.root;
          actor.health.billboardMode = Mesh.BILLBOARDMODE_ALL;
          actor.health.position.y = c.kind === 'archimonde' ? 3.55 : c.kind === 'wisp' ? 1.25 : 1.72;
        }
        actor.health.scaling.x = Math.max(.03,c.hp/c.maxHp);
      }
      live.add(c.id);
    }
    for (const e of events) {
      if (e.type==='death') this.beginDeath(e);
      else if (e.type==='launch' && !e.shot.bounced?.length) {
        const {kind,sourceId,from,to}=e.shot;
        const actor=this.actors.get(sourceId);
        if (actor && turnsToFire(kind) && actor.type==='tower-'+kind)
          actor.attack={heading:Math.atan2(to.x-from.x,to.z-from.z),tick:e.tick};
      }
    }
    for (const [id,a] of this.actors) {
      if (!live.has(id)) { a.root.dispose(); this.actors.delete(id); }
      else if (a.attack) animateTowerAttack(a.root,a.attack.heading,(visualTick-a.attack.tick)/HZ);
    }
    this.animateDeaths(visualTick);
    this.effects.render(game,visualTick,events,this.dying.keys());
    const members = new Set(selected);
    for (const [id, marker] of this.selectionRings) if (!members.has(id)) {
      marker.dispose(); this.selectionRings.delete(id);
    }
    for (const t of game.towers) if (members.has(t.id)) {
      let marker = this.selectionRings.get(t.id);
      if (!marker) {
        marker = ring(this.scene,'tower selection',1.38,'#85fff2');
        this.selectionRings.set(t.id,marker);
      }
      marker.position.copyFrom(vec(t));
    }
    const selectedTower = game.towers.find(t => t.id === selected[0]);
    const shown = this.tile.isEnabled() && this.ghostKind ? {p:this.tile.position,kind:this.ghostKind} :
      selectedTower ? {p:selectedTower,kind:selectedTower.kind} : undefined;
    const radius = shown ? (TOWERS[shown.kind].attack?.range ?? TOWERS[shown.kind].supportRange ?? 0) / 64 : 0;
    this.range.setEnabled(radius > 0);
    if (shown && radius) {
      this.range.position.copyFrom(vec(shown.p));
      this.range.scaling.set(radius,1,radius);
    }
    const airRadius = shown ? (TOWERS[shown.kind].secondaryAttack?.range ?? 0)/64 : 0;
    this.airRange.setEnabled(airRadius > 0);
    if (shown && airRadius) { this.airRange.position.copyFrom(vec(shown.p,.015)); this.airRange.scaling.set(airRadius,1,airRadius); }
    this.scene.render();
    this.pin('entry-pin',vec(game.lane.routes[0][0].center,1.7));
    game.lane.waypoints.forEach((node,i) => this.pin('waypoint-'+(i+1),vec(node.center,.08)));
    this.pin('ship-pin',this.ship.position.add(new Vector3(0,4,0)));
  }
}
