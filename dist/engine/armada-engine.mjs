import {basis,clamp,wrap,distance3,integrateFlight,segmentHit} from '../flight-dynamics.mjs';
import {advanceShield,shieldOverflow} from '../armada-shields.mjs';
import {ARMADA_BOLT} from '../armada-fire-control.mjs';
export function capitalPair(sector){
 return [0,1].map(team=>({id:'capital-'+sector+'-'+team,sector,team,x:team?700:260,y:sector*540+(team?485:55),z:-42,hp:1800,maxHp:1800,radius:55,cool:0}));
}
function aim(s,target){
 const x=target.x-s.x,y=target.y-s.y,z=(target.z??0)-s.z;
 return {yaw:clamp(wrap(Math.atan2(y,x)-s.angle)*2,-1,1),pitch:clamp((Math.atan2(z,Math.hypot(x,y))-s.pitch)*2,-1,1)};
}
function closest(s,items,range){
 let target=null;for(const q of items){if(q.team===s.team||q.hp<=0)continue;const d=distance3(s,q);if(d<range){range=d;target=q}}return target;
}
function shoot(m,s,vector,speed,damage,life,capital=false){
 m.shots.push({x:s.x,y:s.y,z:s.z,dx:vector[0]*speed,dy:vector[1]*speed,dz:vector[2]*speed,damage,life,team:s.team,capital,owner:capital?null:s.id});
}
function fireAt(m,s,target,speed,damage,life){
 const v=[target.x-s.x,target.y-s.y,(target.z??0)-s.z],d=Math.hypot(...v);if(d>0)shoot(m,s,v.map(x=>x/d),speed,damage,life,true);
}
export function pilotIntent(s,relay,foes,capitals,clock,profile,order='balanced'){
 const role=order==='balanced'?['intercept','escort','capture','siege'][Math.floor(s.id/2)%4]:order;
 const enemy=closest(s,foes,430),capital=closest(s,capitals,900),friendly=capitals.find(c=>c.team===s.team&&c.hp>0);
 const phase=clock*.8+s.id;
 const objective=role==='siege'&&capital?capital:role==='escort'&&friendly&&distance3(s,friendly)>160?friendly:role==='intercept'&&enemy?enemy:{x:relay.x+Math.cos(phase)*52,y:relay.y+Math.sin(phase)*52,z:Math.sin(phase)*36};
 const target=role==='siege'&&capital?capital:enemy||capital;
 const steering=aim(s,target&&distance3(s,target)<240?target:objective);
 const f=basis(s.angle,s.pitch,s.roll).forward;
 const aligned=target&&((target.x-s.x)*f[0]+(target.y-s.y)*f[1]+(target.z-s.z)*f[2])/Math.max(1,distance3(s,target))>.92;
 const d=distance3(s,objective);
 s.role=role;s.objective=objective.id??'relay';
 return {...steering,local:true,thrust:d>90?1:d>48?.45:-.15,strafe:role==='escort'?.2:0,lift:0,fire:!!aligned,burst:s.hp<profile.hp*.4};
}
export function tickArmada(m,dt,{hulls,spawn,indexBySector,sectorOf}){
 m.time=Math.max(0,m.time-dt);m.tickId=(m.tickId??0)+1;
 const lanes=indexBySector(m.ships,m.relays.length),capLanes=indexBySector(m.capitals,m.relays.length);
 const offset=[270,140,400][Math.min(2,Math.floor((120-m.time)/40))];
 m.relays.forEach((r,i)=>r.y=offset+540*i);
 for(const s of m.ships){
  if(s.respawn>0){s.respawn-=dt;if(s.respawn<=0)spawn(s,true);continue}
  if(s.hp<=0)continue;
  advanceShield(s,dt);
  const h=hulls[s.hull],sector=sectorOf(s),relay=m.relays[sector];
  const input=(s.bot||s.relief)?pilotIntent(s,relay,lanes[sector],capLanes[sector],m.time,h,m.orders[s.team]):s.input||{};
  integrateFlight(s,input,h,dt,m.relays.length*540);
  s.cool-=dt;s.spirit=Math.max(0,s.spirit-dt);
  if(input.burst&&s.spirit===0){s.spirit=16;s.hp=Math.min(h.hp,s.hp+40)}
  if(input.fire&&s.cool<=0){s.cool=ARMADA_BOLT.cooldown;s.weaponShots=(s.weaponShots??0)+1;shoot(m,s,basis(s.angle,s.pitch,s.roll).forward,ARMADA_BOLT.speed,h.damage,ARMADA_BOLT.life)}
 }
 // Reindex after integration; test every swept segment against neighboring sectors.
 const moved=indexBySector(m.ships,m.relays.length);
 m.shots=m.shots.filter(b=>{
  const step=Math.min(dt,b.life),end={x:b.x+b.dx*step,y:b.y+b.dy*step,z:b.z+b.dz*step};
  const sector=clamp(sectorOf(b),0,m.relays.length-1);
  let hit=null,best=Infinity;
  for(const q of [...moved[sector],...capLanes[sector]]){
   if(q.team===b.team||q.hp<=0)continue;
   const t=segmentHit(b,end,q,q.radius??16);
   if(t!==null&&t<best){best=t;hit=q}
  }
  if(hit){
   const damage=typeof hit.id==='number'?shieldOverflow(hit,b.damage):b.damage;
   hit.hp=Math.max(0,hit.hp-damage);
   if(b.owner!=null){const vessel=m.ships[b.owner];if(vessel)vessel.weaponHits=(vessel.weaponHits??0)+1;}
   if(hit.hp===0){
    if(typeof hit.id==='number'){hit.respawn=4;hit.deaths=(hit.deaths??0)+1;}
    else m.score[b.team]+=5/m.relays.length;
    if(b.owner!=null)m.ships[b.owner].kills++;
   }
   return false;
  }
  Object.assign(b,end);b.life-=step;
  return b.life>1e-9&&b.x>=-80&&b.x<=1040&&b.y>=0&&b.y<m.relays.length*540&&Math.abs(b.z)<400;
 });
 for(const [i,r] of m.relays.entries()){
  const present=moved[i].filter(s=>s.hp>0&&distance3(s,r)<90);
  r.occupants=[0,0];
  for(const s of present)r.occupants[s.team]++;
  const next=r.occupants[0]&&!r.occupants[1]?0:r.occupants[1]&&!r.occupants[0]?1:-1;
  if(next!==r.control)r.charge=0;r.control=next;
  if(next<0){r.charge=0;continue}
  m.score[next]+=dt/m.relays.length;r.charge+=dt;
  for(const s of present)s.relaySeconds=(s.relaySeconds??0)+dt;
  const capital=m.capitals[i*2+next];
  if(r.charge>=3&&capital.hp>0){
   const target=closest(capital,moved[i],900);
   if(target){r.charge=0;fireAt(m,capital,target,610,42,1.6)}
  }
 }
 m.control=m.relay.control;
 if(m.time===0||Math.max(...m.score)>=30)m.stage='finished';
}
