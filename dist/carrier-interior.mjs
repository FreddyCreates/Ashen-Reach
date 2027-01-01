// Physical interior transition for a moored carrier. Coordinates are metres in
// the carrier frame; the hatch is at the far end of the walkable flight deck.
export const INTERIOR_HATCH_Z = -104;
export const BRIDGE_CONSOLE = Object.freeze({x:0,z:-24});

export function interiorSpawn(){
  return {x:0,z:8,yaw:0,room:'bridge-corridor',bridgeAccessed:false};
}

export function interiorStatus(p){
  const hatch=Math.hypot(p.x,p.z-8);
  const console=Math.hypot(p.x-BRIDGE_CONSOLE.x,p.z-BRIDGE_CONSOLE.z);
  return {hatch,console,atHatch:hatch<=2.8,atConsole:console<=3.2};
}

export function stepInterior(p,dt,{drive=0,strafe=0,turn=0}={}){
  const elapsed=Math.max(0,Math.min(.1,Number(dt)||0));
  p.yaw+=Math.max(-1,Math.min(1,turn))*elapsed*1.8;
  const dx=(strafe*Math.cos(p.yaw)+drive*Math.sin(p.yaw))*elapsed*5.5;
  const dz=(strafe*Math.sin(p.yaw)-drive*Math.cos(p.yaw))*elapsed*5.5;
  p.x=Math.max(-6.1,Math.min(6.1,p.x+dx));
  p.z=Math.max(-29,Math.min(8,p.z+dz));
  // The bridge console is a solid service island, not a menu teleport.
  const d=Math.hypot(p.x-BRIDGE_CONSOLE.x,p.z-BRIDGE_CONSOLE.z);
  if(d<1.7){
    const a=Math.atan2(p.x-BRIDGE_CONSOLE.x,p.z-BRIDGE_CONSOLE.z);
    p.x=BRIDGE_CONSOLE.x+Math.sin(a)*1.7;
    p.z=BRIDGE_CONSOLE.z+Math.cos(a)*1.7;
  }
  return p;
}

export function interiorInteract(p){
  const state=interiorStatus(p);
  if(state.atConsole)return 'bridge-console';
  if(state.atHatch)return 'flight-deck-hatch';
  return null;
}
