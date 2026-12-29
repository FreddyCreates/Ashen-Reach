// Fictional Armada weapon contract. Guidance uses the same constant-velocity
// bolt as the simulation; it cannot aim, fire, or change a server outcome.
import {basis,clamp,wrap} from './flight-dynamics.mjs';

export const ARMADA_BOLT=Object.freeze({speed:520,life:1.15,cooldown:.55});
const SENSOR_RANGE=1050;
const position=s=>[s.x,s.y,s.z??0];
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const subtract=(a,b)=>a.map((v,i)=>v-b[i]);
const norm=a=>Math.hypot(...a);

export function interceptSolution(shooter,target,weapon=ARMADA_BOLT){
  const origin=position(shooter),center=position(target),r=subtract(center,origin);
  const v=[target.vx??0,target.vy??0,target.vz??0];
  const {speed,life}=weapon;
  if(![...origin,...center,...v,speed,life].every(Number.isFinite)||speed<=0||life<=0)return null;
  const a=dot(v,v)-speed*speed,b=2*dot(r,v),c=dot(r,r);
  if(c<=1e-10)return null;
  let roots=[];
  if(Math.abs(a)<1e-8){if(Math.abs(b)>1e-8)roots=[-c/b];}
  else {
    const d=b*b-4*a*c;
    if(d<0)return null;
    const q=-.5*(b+(b<0?-1:1)*Math.sqrt(d));
    roots=q===0?[-b/(2*a)]:[q/a,c/q];
  }
  const time=Math.min(...roots.filter(t=>Number.isFinite(t)&&t>0));
  if(time>life+1e-9)return null;
  const point=center.map((x,i)=>x+v[i]*time);
  return {time,point,distance:speed*time};
}

// Contact list is strictly the bounded local snapshot: no global enemy state,
// hidden room roster or access to credentials.
export function fireContacts(game,me){
  const origin=position(me),forward=basis(me.angle,me.pitch??0,me.roll??0).forward;
  return [...(game.ships??[]),...(game.capitals??[])].filter(s=>s.id!==me.id&&s.team!==me.team&&s.hp>0&&s.deployed!==false)
    .map(target=>{
      const delta=subtract(position(target),origin),range=norm(delta);
      return {target,range,alignment:range>0?dot(delta,forward)/range:1};
    }).filter(c=>Number.isFinite(c.range)&&c.range<=SENSOR_RANGE)
    .sort((a,b)=>b.alignment-a.alignment||a.range-b.range||String(a.target.id).localeCompare(String(b.target.id)));
}
export function fireContact(game,me,lockedId,cycle=false){
  const contacts=fireContacts(game,me);
  if(!contacts.length)return null;
  const index=contacts.findIndex(c=>c.target.id===lockedId);
  const contact=contacts[cycle?(index+1)%contacts.length:Math.max(0,index)];
  const solution=interceptSolution(me,contact.target);
  const origin=position(me),forward=basis(me.angle,me.pitch??0,me.roll??0).forward;
  const aim=solution?.point??position(contact.target),delta=subtract(aim,origin),distance=norm(delta);
  const yaw=wrap(Math.atan2(delta[1],delta[0])-me.angle);
  const pitch=Math.atan2(delta[2],Math.hypot(delta[0],delta[1]))-(me.pitch??0);
  const bore=origin.map((x,i)=>x+forward[i]*Math.max(1,solution?.distance??Math.min(contact.range,ARMADA_BOLT.speed*ARMADA_BOLT.life)));
  const cos=distance>0?clamp(dot(delta,forward)/distance,-1,1):1;
  // A directional tolerance based on the actual collision sphere, not a hit
  // guarantee: acceleration, tick discretization and latency change the result.
  const radius=contact.target.radius??16;
  const aligned=!!solution&&cos>0&&Math.acos(cos)<=Math.atan2(radius,solution.distance);
  return {...contact,solution,bore,yaw,pitch,aligned};
}
