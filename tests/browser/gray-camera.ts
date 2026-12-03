import { lanes, terrainHeight, type Point } from '../../src/game/map';

// Project Gray's recorded build sites through the north-up lane camera for real pointer input.
export function projectGray(rect: {width:number; height:number}, at: Point, height = 0, zoom = 1, turns = 0) {
  const aspect = rect.width/rect.height, portrait = aspect < 1;
  const angle = turns*Math.PI/12, tilt = Math.PI/4;
  const {bounds,center} = lanes.gray, width = bounds.maxX-bounds.minX, depth = bounds.maxZ-bounds.minZ;
  const span = Math.max(portrait ? 44 : 29,depth*Math.cos(tilt)+16,Math.max(portrait ? 28 : 57,width+16)/aspect);
  const scale = rect.height*zoom/span;
  const focus = {x:center.x,z:center.z-2.5};
  const dx = at.x-focus.x, dz = at.z-focus.z, dy = terrainHeight(at)+height-terrainHeight(focus);
  return {
    x:rect.width/2+(dx*Math.cos(angle)-dz*Math.sin(angle))*scale,
    y:rect.height/2-((dx*Math.sin(angle)+dz*Math.cos(angle))*Math.cos(tilt)+dy*Math.sin(tilt))*scale,
  };
}
