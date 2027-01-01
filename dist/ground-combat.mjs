// Fictional weapons and ground-combat geometry, shared by local actors and the authoritative host.
export const GROUND_WEAPONS=Object.freeze(Object.fromEntries(Object.entries({
 pulse:{damage:18,range:24,cooldown:480,charge:12,reload:1100},
 carbine:{damage:26,range:42,cooldown:400,charge:20,reload:1450},
 disruptor:{damage:48,range:32,cooldown:1100,charge:6,reload:1800}
}).map(([id,w])=>[id,Object.freeze(w)])));
export const groundDistance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function weaponState(p,now){
 const w=GROUND_WEAPONS[p.weapon]||GROUND_WEAPONS.pulse;
 const saved=p.chargeBank?.[p.weapon],same=p.chargeWeapon===p.weapon,readyAt=same?(p.reloadAt||0):(saved?.reloadAt||0);
 const charge=same?p.charge:saved?.charge;
 return {capacity:w.charge,charge:readyAt&&now>=readyAt?w.charge:clamp(charge??w.charge,0,w.charge),reloadMs:Math.max(0,readyAt-now)};
}
function syncCharge(p,now){
 const state=weaponState(p,now);
 if(p.chargeWeapon&&p.chargeWeapon!==p.weapon){
  p.chargeBank??={};p.chargeBank[p.chargeWeapon]={charge:p.charge,reloadAt:p.reloadAt||0};
  p.reloadAt=p.chargeBank[p.weapon]?.reloadAt||0;
 }
 p.chargeWeapon=p.weapon;p.charge=state.charge;if(!state.reloadMs)p.reloadAt=0;
 return state;
}
export function reloadGround(p,now){
 const w=GROUND_WEAPONS[p.weapon];if(!w)return false;
 const state=syncCharge(p,now);if(state.reloadMs||state.charge===state.capacity)return false;
 p.reloadAt=now+w.reload;return true;
}
export function consumeGroundShot(p,now){
 const w=GROUND_WEAPONS[p.weapon];if(!w||p.hp<=0||now-(p.lastFire??-Infinity)<w.cooldown)return 'cooling';
 const state=syncCharge(p,now);if(state.reloadMs)return 'cooling';
 if(!state.charge){reloadGround(p,now);return 'recharging'}
 p.charge--;p.lastFire=now;p.shotSerial=(p.shotSerial||0)+1;return 'fired';
}
export function groundSight(a,b,height){
 const d=groundDistance(a,b),start=height(a.x,a.z)+1.6,end=height(b.x,b.z)+1.2;
 for(let k=.75;k<d;k+=.75){const t=k/d;if(height(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t)>start+(end-start)*t-.15)return false}
 return true;
}
// Horizontal aim uses explicit collision circles; no broad aim cone or requested target ID.
export function resolveGroundShot(a,targets,height){
 const w=GROUND_WEAPONS[a.weapon]||GROUND_WEAPONS.pulse,dx=Math.sin(a.yaw),dz=-Math.cos(a.yaw);
 let hit=null,nearest=w.range;
 for(const b of targets){
  if(b===a||b.hp<=0)continue;
  const x=b.x-a.x,z=b.z-a.z,r=b.radius??.72,along=x*dx+z*dz,side=x*dz-z*dx;
  if(along<0||Math.abs(side)>r)continue;
  const entry=Math.max(0,along-Math.sqrt(r*r-side*side));
  if(entry<=nearest){nearest=entry;hit=b}
 }
 const clear=hit&&groundSight(a,hit,height),startY=height(a.x,a.z)+1.6;
 let endX=clear?hit.x:a.x+dx*nearest,endZ=clear?hit.z:a.z+dz*nearest,endY=clear?height(hit.x,hit.z)+1.2:startY;
 if(!clear){for(let d=.75;d<nearest;d+=.75){const x=a.x+dx*d,z=a.z+dz*d;if(height(x,z)>startY-.15){endX=x;endZ=z;endY=height(x,z);break}}}
 return {target:clear?hit:null,result:clear?'Hit':hit?'Blocked':'Miss',trace:{x:a.x,z:a.z,y:startY,endX,endZ,endY}};
}
export function moveGround(p,input,dt,height,{radius=600,walkable=()=>true,speed=6}={}){
 const turn=clamp(input.turn||0,-1,1),forward=clamp(input.drive||0,-1,1),strafe=clamp(input.strafe||0,-1,1);
 p.yaw=(p.yaw-turn*dt*2.2)%(Math.PI*2);
 const mag=Math.max(1,Math.hypot(forward,strafe)),v=speed*(input.sprint&&forward>0&&!input.fire?1.5:1);
 const d=forward/mag*dt*v,l=strafe/mag*dt*v;
 const x=p.x+Math.sin(p.yaw)*d+Math.cos(p.yaw)*l,z=p.z-Math.cos(p.yaw)*d+Math.sin(p.yaw)*l;
 if(Math.hypot(x,z)<=radius&&walkable(x,z)&&Math.abs(height(x,z)-height(p.x,p.z))<=Math.max(.2,Math.hypot(d,l)*1.2)){p.x=x;p.z=z}
}
// A predictable, bounded opponent: seek firing range, strafe, back away and
// reload. Decisions never apply damage; they return the same inputs as a pilot.
export function combatIntent(p,target,height,now,dt,side=1){
 const w=GROUND_WEAPONS[p.weapon]||GROUND_WEAPONS.pulse,d=groundDistance(p,target);
 const aim=Math.atan2(target.x-p.x,-(target.z-p.z)),error=Math.atan2(Math.sin(aim-p.yaw),Math.cos(aim-p.yaw));
 const clear=groundSight(p,target,height),state=weaponState(p,now);
 const ready=!state.reloadMs&&state.charge>0,aligned=Math.abs(error)<.65;
 const turn=clamp(-error/(2.2*Math.max(.01,dt)),-1,1);
 const drive=aligned?(d>w.range*.72||!clear?1:d<w.range*.32||!ready?-.65:0):0;
 const fire=clear&&ready&&now-(p.lastFire??-Infinity)>=w.cooldown&&d<=w.range&&Math.abs(error)<.12;
 // Steady the shot for this tick; strafe between shots. A full lateral
 // step at the server's 250 ms cadence would otherwise miss every time.
 return {turn,drive,strafe:aligned&&d<w.range*.9&&!fire?side*.65:0,fire,reload:!state.reloadMs&&state.charge===0};
}
