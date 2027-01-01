import {Vector3} from './three.module.js';
import {segmentHit} from './flight-dynamics.mjs';
const V=(x=0,y=0,z=0)=>new Vector3(x,y,z);
export function createEncounter(s){
 const up=s.right.clone().cross(s.forward).normalize(),at=(x,y,z)=>s.right.clone().multiplyScalar(x).addScaledVector(up,y).addScaledVector(s.forward,z),units=[];
 for(let team=0;team<2;team++){const side=team?1:-1;
 units.push({id:'capital-'+team,team,capital:true,p:at(side*180,25,650),v:V(),dir:s.forward.clone().negate(),hp:6000,maxHp:6000,radius:90,cool:2});
 for(let i=0;i<12;i++)units.push({id:team*12+i,team,hull:i%3,p:at(side*(60+i%4*35),(Math.floor(i/4)-1)*32,220+i*32),v:V(),dir:s.forward.clone(),hp:100,maxHp:100,radius:9,cool:1+i*.08});}
 return {origin:s.p.clone(),bodyId:s.body.id,units,shots:[],cool:0,kills:0,hits:0,time:0};
}
export const encounterRange=(e,s)=>e&&e.bodyId===s.body.id?s.p.distanceTo(e.origin):Infinity;
function shoot(e,p,dir,team,owner,damage){if(e.shots.length<180)e.shots.push({p:p.clone().addScaledVector(dir,5),v:dir.clone().multiplyScalar(620),team,owner,damage,life:3});}
export function stepEncounter(e,s,dt,fire){
 e.time+=dt;e.cool=Math.max(0,e.cool-dt);let damage=0;const player=s.p.clone().sub(e.origin);
 if(fire&&e.cool<=0){e.cool=.25;shoot(e,player,s.forward,s.team??0,'player',32);}
 const live=e.units.filter(u=>u.hp>0);
 for(const u of live){u.cool-=dt;let target=null,best=Infinity;
 for(const q of live){if(q.team===u.team)continue;const d=q.p.distanceToSquared(u.p);if(d<best){best=d;target=q}}
 const pd=player.distanceToSquared(u.p);if(u.team!==(s.team??0)&&pd<best&&pd<1200**2){target={p:player};best=pd;}
 if(!target)continue;const delta=target.p.clone().sub(u.p),d=delta.length();if(d<1)continue;const dir=delta.multiplyScalar(1/d);
 u.dir.lerp(dir,1-Math.exp(-dt*(u.capital?.4:2.6))).normalize();
 if(!u.capital){const tangent=V(-dir.z,0,dir.x).normalize();const want=dir.clone().multiplyScalar(d>125?95:d<65?-55:0).addScaledVector(tangent,25*Math.sin(e.time*.7+Number(u.id)));u.v.lerp(want,1-Math.exp(-2*dt));u.p.addScaledVector(u.v,dt);}
 if(d<1400&&u.cool<=0&&u.dir.dot(dir)>.9){u.cool=u.capital?1.5:1.1;shoot(e,u.p,dir,u.team,u.id,u.capital?45:12);}
 }
 e.shots=e.shots.filter(b=>{const end=b.p.clone().addScaledVector(b.v,Math.min(dt,b.life));let closest=null,best=Infinity;
 const targets=live.filter(u=>u.team!==b.team&&u.hp>0);if(b.team!==(s.team??0))targets.push({id:'player',p:player,radius:6});
 for(const u of targets){const t=segmentHit(b.p,end,u.p,u.radius);if(t!==null&&t<best){best=t;closest=u}}
 if(closest){if(closest.id==='player')damage+=b.damage;else{closest.hp=Math.max(0,closest.hp-b.damage);if(b.owner==='player'){e.hits++;if(closest.hp===0)e.kills++;}}return false;}
 b.p.copy(end);b.life-=dt;return b.life>0;
 });return damage;
}
