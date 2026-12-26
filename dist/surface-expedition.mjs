import {localHeight,directionAt,tangentFrame} from './planet-geography.mjs';
import {groundWeapon,armorAbsorb} from './armory.mjs';
import {GROUND_WEAPONS,weaponState,reloadGround,consumeGroundShot,resolveGroundShot,moveGround,combatIntent} from './ground-combat.mjs';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const selectedWeapon=ledger=>groundWeapon(ledger).id==='sidearm'?'pulse':groundWeapon(ledger).id;
const familyNames=['Ferric expedition','Nacre coastal expedition','Cloud deck','Orison basalt expedition'];
export function expeditionKey(frame){
 const n=frame.up;return frame.body.id+'/'+[n.x,n.y,n.z].map(v=>Math.round(v*frame.body.r/250)).join('/');
}
export function canDisembark(s){
 if(!s||s.body.id%4===2||s.v.length()>2.5||s.alt>8||s.alt<0)return false;
 const f=tangentFrame(s.body,s.p);
 return s.body.id%4===0||localHeight(f,0,0)>1;
}
export function createExpedition(j,ledger){
 if(!canDisembark(j))return null;
 const frame=tangentFrame(j.body,j.p),key=expeditionKey(frame),done=ledger.expeditions?.[key]===true;
 const valid=(x,z)=>j.body.id%4===0||localHeight(frame,x,z)>2;
 const sites=[];
 for(let i=0;i<64&&sites.length<5;i++){const a=i*2.39996323,r=40+i*3,x=Math.sin(a)*r,z=Math.cos(a)*r;if(valid(x,z))sites.push({x,z,id:sites.length,kind:sites.length<3?'sample':'drone',taken:done,hp:done?0:54,anchor:{x,z},yaw:0,weapon:'pulse',radius:1.15,lastFire:0})}
 return {frame,key,name:familyNames[j.body.id%4],x:0,z:0,yaw:0,hp:100,clock:0,weapon:selectedWeapon(ledger),lastFire:-100000,shotSerial:0,damageSerial:0,traces:[],sites,done,notice:'Explore the landing region.',ship:{x:0,z:0}};
}
export function expeditionWeapon(s,ledger){s.weapon=selectedWeapon(ledger);return {...weaponState(s,s.clock*1000),name:groundWeapon(ledger).name}}
export function reloadExpedition(s,ledger){
 if(s.hp<=0)return false;expeditionWeapon(s,ledger);
 if(!reloadGround(s,s.clock*1000))return false;s.notice='Recharging.';return true;
}
function trace(s,shot,enemy){s.traces??=[];s.traces.push({...shot.trace,enemy,expires:s.clock+.15});if(s.traces.length>18)s.traces.shift();}
export function stepExpedition(s,input,dt,ledger){
 dt=clamp(dt,0,.05);s.clock+=dt;
 for(const key of ['recoil','hitFlash','damageFlash'])s[key]=Math.max(0,(s[key]||0)-dt);
 s.traces=s.traces.filter(b=>b.expires>s.clock);
 if(s.hp<=0)return;
 expeditionWeapon(s,ledger);
 const height=(x,z)=>localHeight(s.frame,x,z),bounds={radius:12000,walkable:(x,z)=>s.frame.body.id%4===0||height(x,z)>1};
 moveGround(s,input,dt,height,bounds);
 if(input.fire)fireGround(s,ledger);
 const now=s.clock*1000;
 for(const drone of s.sites){
  if(drone.kind!=='drone'||drone.hp<=0||s.hp<=0)continue;
  const d=dist(s,drone);
  if(d>45){
   const a=drone.id+s.clock*.22,goal={x:drone.anchor.x+Math.sin(a)*5,z:drone.anchor.z+Math.cos(a)*5};
   const aim=Math.atan2(goal.x-drone.x,-(goal.z-drone.z)),error=Math.atan2(Math.sin(aim-drone.yaw),Math.cos(aim-drone.yaw));
   moveGround(drone,{turn:clamp(-error/(2.2*Math.max(dt,.01)),-1,1),drive:dist(drone,goal)>1&&Math.abs(error)<.9?.7:0},dt,height,{...bounds,speed:3});continue;
  }
  const intent=combatIntent(drone,s,height,now,dt,drone.id%2?1:-1);
  if(intent.reload)reloadGround(drone,now);
  // Survey sentinels pause to reacquire after each discharge; faction infantry
  // uses the full tactical cadence. Both still obey the same weapon cooldown.
  if(now<(drone.nextFireAttempt||0))intent.fire=false;
  moveGround(drone,intent,dt,height,{...bounds,speed:3.5});
  if(intent.fire&&consumeGroundShot(drone,now)==='fired'){
   drone.nextFireAttempt=now+950;
   const shot=resolveGroundShot(drone,[s],height);trace(s,shot,true);
   if(shot.target){s.hp=Math.max(0,s.hp-Math.max(1,GROUND_WEAPONS[drone.weapon].damage-armorAbsorb(ledger)));s.damageSerial++;s.damageFlash=.3;s.notice='Sentinel hit your suit.';}
  }
 }
}
export function fireGround(s,ledger){
 if(s.hp<=0)return false;expeditionWeapon(s,ledger);
 const fired=consumeGroundShot(s,s.clock*1000);
 if(fired==='recharging'){s.notice='Recharging.';return false}if(fired!=='fired')return false;
 const shot=resolveGroundShot(s,s.sites.filter(t=>t.kind==='drone'),(x,z)=>localHeight(s.frame,x,z));
 trace(s,shot,false);s.recoil=.14;s.lastShotResult=shot.result;
 if(!shot.target){s.notice=shot.result==='Blocked'?'Terrain blocks the shot.':'Pulse discharged.';return false}
 const hit=shot.target;hit.hp=Math.max(0,hit.hp-GROUND_WEAPONS[s.weapon].damage);s.hitFlash=.18;s.lastShotResult=hit.hp?'Hit':'Defeated';
 s.notice=hit.hp?'Sentinel hit.':'Sentinel disabled.';return true;
}
export function interactGround(s,ledger){
 if(s.hp<=0)return 'Return to ship for recovery.';
 const t=s.sites.find(t=>t.kind==='sample'&&!t.taken&&dist(s,t)<6);
 if(t){t.taken=true;s.notice='Geological sample secured.';return s.notice}
 return 'Approach a sample within 6 metres.';
}
export function settleExpedition(s,ledger){
 if(dist(s,s.ship)>8)return 'Return within 8 m of your vessel.';
 if(s.done||ledger.expeditions?.[s.key])return 'Expedition already recorded.';
 if(s.hp<=0||!s.sites.some(t=>t.kind==='sample')||s.sites.some(t=>t.kind==='sample'?!t.taken:t.hp>0))return 'Survey and sentinel objectives incomplete.';
 if(!Number.isSafeInteger(ledger.credits)||ledger.credits<0||!Number.isSafeInteger(ledger.credits+90))return 'Invalid balance.';
 ledger.expeditions??={};ledger.expeditions[s.key]=true;ledger.credits+=90;s.done=true;return 'Expedition completed. 90 trade credits received.';
}
