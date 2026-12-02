import { lanes, terrainHeight, type Point } from '../../src/game/map';

// Project Gray's recorded build sites through the original lane camera for real pointer input.
export function projectGray(rect: {width:number; height:number}, at: Point, height = 0, zoom = 1, turns = 0) {
  const aspect = rect.width/rect.height, portrait = aspect < 1;
  const x = portrait ? 8 : 51, z = portrait ? 56 : 25, horizontal = Math.hypot(x,z);
  const home = Math.atan2(-x,z), angle = home+turns*Math.PI/12;
  const tilt = Math.atan2(horizontal,57);
  const {bounds,center} = lanes.gray, width = bounds.maxX-bounds.minX, depth = bounds.maxZ-bounds.minZ;
  const across = width*Math.cos(home)-depth*Math.sin(home);
  const up = (depth*Math.cos(home)-width*Math.sin(home))*Math.cos(tilt);
  const span = Math.max(portrait ? 44 : 29,up+2,Math.max(portrait ? 28 : 57,across+2)/aspect);
  const scale = rect.height*zoom/span;
  const focus = {x:center.x,z:center.z-2.5};
  const dx = at.x-focus.x, dz = at.z-focus.z, dy = terrainHeight(at)+height-terrainHeight(focus);
  return {
    x:rect.width/2+(dx*Math.cos(angle)-dz*Math.sin(angle))*scale,
    y:rect.height/2-((dx*Math.sin(angle)+dz*Math.cos(angle))*Math.cos(tilt)+dy*Math.sin(tilt))*scale,
  };
}
