// One friendly fleet tender per world. Coordinates share the planetary reference frame.
// The tender is moored at its orbital staging point; no fictitious teleport on docking.
import {Vector3} from './three.module.js';
const V=(x=0,y=0,z=0)=>new Vector3(x,y,z);
export function tenderFor(body,team=0){
 const center=body.center.clone().add(V(team? -580:580,50,body.r*2.9-950));
 return {id:'tender-'+body.id+'-'+team,bodyId:body.id,team,name:team?'Ember · Cinder Gate':'Lantern · Dawn Harbor',center,
  pad:center.clone().add(V(0,-3,0)),forward:V(0,0,-1),right:V(1,0,0)};
}
export function tenderStatus(s,t){
 const d=s.p.clone().sub(t.pad),range=Math.hypot(d.x,d.z),height=d.y,speed=s.v.length();
 return {distance:d.length(),range,height,speed,ready:s.body.id===t.bodyId&&range<=6&&height>=-1&&height<=2&&speed<=2&&s.forward.dot(t.forward)>.96};
}
export function requestTender(s,t){
 if(s.body.id!==t.bodyId||tenderStatus(s,t).distance>15000)return false;
 s.tender=t;s.tenderApproach=true;s.harborApproach=false;s.aim=false;s.tactical=true;s.cruise=false;
 return true;
}
export function advanceTender(s,dt){
 const t=s.tender;if(!s.tenderApproach||!t||s.body.id!==t.bodyId)return false;
 dt=Math.min(.05,Math.max(0,dt));
 const d=s.p.clone().sub(t.pad),range=Math.hypot(d.x,d.z);
 // Approach on the open side, above the deck; settle vertically on its marked central lane.
 const stage=s.tenderStage??'climb';
 let target=t.pad.clone().add(V(0,65,-180));
 if(stage==='climb'){
  target=s.p.clone();target.y=t.pad.y+65;
  if(d.y>=60){s.tenderStage='gate';return false}
 }else if(stage==='gate'){
  if(s.p.distanceTo(target)<8&&s.v.length()<14){s.tenderStage='overhead';return false}
 }else if(stage==='overhead'){
  target=t.pad.clone().add(V(0,35,0));
  if(s.p.distanceTo(target)<6&&s.v.length()<9){s.tenderStage='final';return false}
 }else target=t.pad.clone();
 const to=target.clone().sub(s.p),dist=to.length(),limit=stage==='final'?15:stage==='overhead'?36:180;
 const wanted=to.normalize().multiplyScalar(Math.min(limit,dist*1.4));
 s.v.lerp(wanted,1-Math.exp(-4*dt));s.p.addScaledVector(s.v,dt);
 s.forward.lerp(t.forward,1-Math.exp(-4*dt)).normalize();s.right.crossVectors(s.forward,V(0,1,0)).normalize();
 const n=s.p.clone().sub(s.body.center);s.alt=n.length()-s.body.r; // orbital altitude, far above terrain
 if(stage!=='final'||!tenderStatus(s,t).ready)return false;
 s.tenderApproach=false;s.tenderStage=null;s.v.set(0,0,0);return true;
}
export function boardTender(s,t){
 if(!tenderStatus(s,t).ready)return null;
 s.tenderApproach=false;s.tenderStage=null;s.v.set(0,0,0);
 return {tender:t,park:s.p.clone(),x:0,z:6,yaw:0};
}
export function walkTender(w,dt,{drive=0,strafe=0,turn=0}={}){
 w.yaw+=turn*dt*1.8;
 const dx=(strafe*Math.cos(w.yaw)+drive*Math.sin(w.yaw))*dt*6;
 const dz=(strafe*Math.sin(w.yaw)-drive*Math.cos(w.yaw))*dt*6;
 // Marked central lane; stay inside walking boundaries and clear of the parked hull.
 const x=Math.max(-23,Math.min(23,w.x+dx)),z=Math.max(-112,Math.min(111,w.z+dz));
 if(Math.hypot(x,z)>=4){w.x=x;w.z=z}
}
export function returnTender(w){return Math.hypot(w.x,w.z)<=9;}
export function tenderEye(s,w){
 const f=V(Math.sin(w.yaw),0,-Math.cos(w.yaw));
 return {...s,p:w.park.clone().add(V(w.x,-2,w.z)),forward:f,right:f.clone().cross(V(0,1,0))};
}
