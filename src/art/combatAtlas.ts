import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { Scene } from '@babylonjs/core/scene';

export const CELL = 128;
export const enum Glyph {
  Arrow, Shell, Rocket, Ice, Rock, Comet, Orb, Skull,
  Halo, Smoke, Spark, Slash, Ring, Flame, Streak, Chip,
}

/** One texture for the whole battlefield. Directional artwork faces right. */
export function createCombatAtlas(scene: Scene): DynamicTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = CELL * 4;
  const c = canvas.getContext('2d')!;
  function cell(index: Glyph, paint: () => void) {
    c.save();
    c.translate(index % 4 * CELL, Math.floor(index / 4) * CELL);
    c.scale(CELL / 100, CELL / 100);
    c.beginPath(); c.rect(0,0,100,100); c.clip();
    c.lineJoin = 'round'; c.lineCap = 'round';
    paint(); c.restore();
  }
  function shape(path: string, fill: string | CanvasGradient, stroke?: string, width = 2) {
    const silhouette = new Path2D(path);
    c.fillStyle = fill; c.fill(silhouette);
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(silhouette); }
  }
  function glow(x: number, y: number, r: number, stops: [number,string][]) {
    const g = c.createRadialGradient(x,y,0,x,y,r);
    for (const [at,color] of stops) g.addColorStop(at,color);
    c.fillStyle = g; c.fillRect(x-r,y-r,r*2,r*2);
  }
  const pearl: [number,string][] = [[0,'#fff'],[.18,'#fffffff0'],[.49,'#ffffff9c'],[1,'#ffffff00']];
  cell(Glyph.Arrow, () => {
    shape('M8 43 L21 46 L74 46 L68 36 L96 50 L68 64 L74 54 L21 54 L5 63 L11 52 L5 37 Z','#836341','#443e39',3);
    shape('M13 40 L32 46 L22 50 L8 46 Z M12 57 L23 51 L33 54 L7 61 Z','#f1d6ab');
    shape('M23 48 L82 48 L80 51 L21 51 Z','#ffe6b1');
    shape('M69 36 L96 50 L74 48 Z','#ebf5f1'); shape('M96 50 L69 63 L76 52 Z','#a1b7ba');
  });
  cell(Glyph.Shell, () => {
    const g = c.createRadialGradient(38,33,2,50,51,37);
    for (const [at,color] of [[0,'#fff4cd'],[.22,'#d6a870'],[.47,'#876b58'],[.76,'#474b54'],[1,'#252e39']] as const) g.addColorStop(at,color);
    c.beginPath(); c.arc(50,50,34,0,Math.PI*2); c.fillStyle=g; c.fill(); c.strokeStyle='#322d31'; c.lineWidth=4; c.stroke();
    shape('M26 41 Q36 20 55 25 Q40 27 30 43 Z','#ffe4ac');
  });
  cell(Glyph.Rocket, () => {
    shape('M9 31 L32 40 Q62 28 90 47 L95 50 Q71 70 32 61 L9 71 L16 53 L16 48 Z','#927057','#3b414b',3);
    shape('M25 44 Q60 33 80 44 L69 54 L24 54 Z','#e2d7bd');
    shape('M62 39 Q78 39 94 50 L70 55 Z','#c57c49'); shape('M24 56 L62 56 L43 61 L24 60 Z','#fff0be');
  });
  cell(Glyph.Ice, () => {
    shape('M4 50 L34 32 L66 38 L97 48 L67 63 L28 68 Z','#b9e4f1','#4a778a',2.5);
    shape('M4 50 L34 32 L58 43 L35 53 Z','#f3ffff'); shape('M35 53 L58 43 L97 48 L65 55 Z','#fff');
    shape('M4 50 L35 53 L28 68 Z M35 53 L65 55 L28 68 Z','#648ba5');
  });
  cell(Glyph.Rock, () => {
    shape('M13 39 L36 15 L68 18 L88 36 L84 65 L62 84 L31 80 L12 62 Z','#939590','#494b4c',3);
    shape('M13 39 L36 15 L64 20 L50 39 L30 49 Z','#d1c8b3');
    shape('M30 49 L50 39 L71 50 L61 68 L36 71 Z','#aaa79a');
    shape('M50 39 L66 20 L86 37 L71 50 Z','#b9b7a7'); shape('M13 60 L30 49 L36 71 L62 82 L30 78 Z','#656866');
    shape('M71 50 L84 39 L82 65 L62 81 L61 68 Z','#757773');
  });
  cell(Glyph.Comet, () => {
    glow(66,49,31,pearl);
    shape('M4 29 Q37 40 61 28 Q89 21 93 48 Q90 76 60 71 Q36 58 8 72 Q20 57 48 50 Q31 44 4 29 Z','#ffffff9c');
    shape('M14 53 Q42 51 56 38 Q75 27 85 47 Q86 62 67 65 Q49 64 44 58 Z','#fff');
  });
  cell(Glyph.Orb, () => {
    glow(50,50,45,pearl);
    shape('M13 50 Q24 20 60 25 Q30 26 25 48 Q24 66 39 74 Q17 69 13 50 Z M86 47 Q78 81 43 77 Q69 72 75 54 Q80 37 66 27 Q82 31 86 47 Z','#fff');
    shape('M39 48 L51 28 L63 48 L50 69 Z','#fff');
  });
  cell(Glyph.Skull, () => {
    glow(50,47,46,[[0,'#ffffffbe'],[1,'#ffffff00']]);
    shape('M20 41 Q19 19 47 17 Q77 14 80 39 L76 56 L66 63 L63 78 L56 73 L50 81 L44 74 L36 79 L33 65 L23 58 Z','#e8f2dd','#65806f',3);
    shape('M27 43 L45 48 L42 57 L32 55 Z M72 42 L68 55 L56 57 L54 48 Z M49 55 L55 64 L45 63 Z','#344e48');
  });
  cell(Glyph.Halo, () => glow(50,50,47,pearl));
  cell(Glyph.Smoke, () => {
    for (const [x,y,r] of [[40,54,33],[57,53,32],[48,37,31],[65,42,21],[31,40,20]])
      glow(x,y,r,[[0,'#dfdfdfb0'],[.60,'#cacacaa0'],[1,'#b2b2b200']]);
  });
  cell(Glyph.Spark, () => {
    glow(50,50,37,[[0,'#fff'],[.3,'#ffffffbc'],[1,'#ffffff00']]);
    shape('M5 50 L42 44 L50 9 L56 43 L95 50 L57 56 L50 91 L43 57 Z','#fff');
  });
  cell(Glyph.Slash, () => {
    shape('M7 78 Q28 12 94 18 Q46 31 16 81 Z','#ffffff80');
    shape('M8 78 Q35 23 94 18 Q44 25 19 68 Z','#fff');
    shape('M20 84 Q43 46 72 38 Q44 53 23 83 Z','#ffffffe6');
  });
  cell(Glyph.Ring, () => {
    for (let i=0;i<6;i++) {
      const a=i*Math.PI/3;
      c.beginPath(); c.arc(50,50,40,a+.045,a+.95); c.strokeStyle='#fafafaff'; c.lineWidth=4; c.stroke();
      c.beginPath(); c.arc(50,50,33,a+.20,a+.67); c.strokeStyle='#ffffff96'; c.lineWidth=2; c.stroke();
    }
  });
  cell(Glyph.Flame, () => {
    shape('M50 93 Q24 87 26 67 Q26 55 38 40 Q34 54 44 55 Q59 38 51 5 Q77 30 69 51 L76 44 Q88 81 56 93 Z','#ffffffa8');
    shape('M52 89 Q35 80 43 64 L48 70 Q61 57 59 40 Q77 66 62 84 Z','#fff');
  });
  cell(Glyph.Streak, () => {
    const g = c.createLinearGradient(0,0,0,100);
    for (const [at,color] of [[0,'#ffffff00'],[.35,'#ffffff80'],[.48,'#fff'],[.52,'#fff'],[.65,'#ffffff80'],[1,'#ffffff00']] as const) g.addColorStop(at,color);
    shape('M0 50 L9 11 L91 11 L100 50 L91 89 L9 89 Z',g);
  });
  cell(Glyph.Chip, () => {
    shape('M13 35 L38 19 L83 53 L72 77 L54 72 Z','#aaa','#656565',3);
    shape('M13 35 L38 19 L83 53 L64 52 Z','#fff');
  });
  const texture = new DynamicTexture('weapon and death effects',canvas,scene,false,Texture.BILINEAR_SAMPLINGMODE);
  texture.hasAlpha = true;
  texture.update(false);
  return texture;
}
