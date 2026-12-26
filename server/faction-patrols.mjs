// Persistent faction NPCs use the same movement, firing, defeat and capture rules as humans.
import {enlist,command} from './shared-universe.mjs';
import {FACTIONS,CONTROL,ground} from '../dist/warfront-geography.mjs';
import {combatIntent} from '../dist/ground-combat.mjs';
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function seedPatrols(u,now){
 for(let f=0;f<FACTIONS.length;f++)for(let i=0;i<2;i++){
  const id='npc-'+f+'-'+i;if(Object.hasOwn(u.players,id))continue;
  enlist(u,id,FACTIONS[f]);const p=u.players[id];p.npc=true;p.x=(f-1)*100+(i?8:-8);p.z=-75-i*8;p.lastMove=now;p.lastFire=now;p.seen=now;p.inventory={pulse:1,salvage:2};
 }
}
export function advancePatrols(u,now){
 const actors=Object.values(u.players);
 for(const p of actors.filter(p=>p.npc)){
  p.seen=now;
  const issue=cmd=>command(u,p.id,{...cmd,seq:p.seq+1},now);
  if(p.hp<=0){issue({type:'respawn'});continue}
  const enemy=actors.filter(q=>q!==p&&q.hp>0&&q.faction!==p.faction&&q.body===p.body&&now-q.seen<=30000&&distance(p,q)<75).sort((a,b)=>distance(p,a)-distance(p,b))[0];
  const objective=CONTROL[(FACTIONS.indexOf(p.faction)+p.id.endsWith('-1'))%CONTROL.length];
  const goal=enemy||objective,d=distance(p,goal);
  const angle=Math.atan2(goal.x-p.x,-(goal.z-p.z)),error=Math.atan2(Math.sin(angle-p.yaw),Math.cos(angle-p.yaw));
  const dt=Math.min(.25,Math.max(.01,(now-p.lastMove)/1000));
  if(enemy){const intent=combatIntent(p,enemy,ground,now,dt,(Math.floor(now/2400)+Number(p.id.endsWith('-1')))%2?1:-1);if(intent.reload)issue({type:'reload'});issue({type:'input',...intent});}
  else issue({type:'input',turn:Math.max(-1,Math.min(1,-error/(2.2*dt))),drive:Math.abs(error)<.9&&d>5?1:0,fire:false});
  if(!enemy&&d<=8&&u.territory[objective.id]!==p.faction)issue({type:'capture'});
 }
}
