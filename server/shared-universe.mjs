// Authoritative fictional combat and loot rules. No client supplied damage or rewards.
import {randomUUID} from 'node:crypto';
import {FACTIONS as factions,CONTROL,WAR_RADIUS,ground,hasLine} from '../dist/warfront-geography.mjs';
const weapons={pulse:{damage:18,range:24,cooldown:480,charge:12,reload:1100},carbine:{damage:26,range:42,cooldown:400,charge:20,reload:1450}};
export function newUniverse(){return {schema:1,players:{},loot:{},territory:{},revision:0}}
const own=(o,k)=>Object.hasOwn(o,k);
export function enlist(s,id,faction){
 if(!/^[a-zA-Z0-9_-]{1,64}$/.test(id)||!factions.includes(faction)||['__proto__','constructor','prototype'].includes(id)||own(s.players,id))return false;
 s.players[id]={id,faction,body:0,x:0,z:0,hp:100,inventory:{pulse:1,salvage:3},weapon:'pulse',lastFire:0,lastMove:0,seq:0,defeatedAt:null,yaw:0,score:0,seen:0};s.revision++;return true;
}
const range=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const SUPPLY={carbine:5,repair:2};
export function supplyPoint(s,p,now){
 return p.body===0?CONTROL.find(c=>s.territory[c.id]===p.faction&&range(c,p)<=8&&!Object.values(s.players).some(q=>q.hp>0&&q.body===p.body&&q.faction!==p.faction&&now-(q.seen||0)<=30000&&range(q,c)<24)):undefined;
}
export function weaponState(p,now){
 const w=weapons[p.weapon]||weapons.pulse;
 const saved=p.chargeBank?.[p.weapon],same=p.chargeWeapon===p.weapon,readyAt=same?(p.reloadAt||0):(saved?.reloadAt||0);
 const charge=same?p.charge:saved?.charge;
 return {capacity:w.charge,charge:readyAt&&now>=readyAt?w.charge:Math.max(0,Math.min(w.charge,charge??w.charge)),reloadMs:Math.max(0,readyAt-now)};
}
function syncCharge(p,now){
 const state=weaponState(p,now);
 if(p.chargeWeapon&&p.chargeWeapon!==p.weapon){p.chargeBank??={};p.chargeBank[p.chargeWeapon]={charge:p.charge,reloadAt:p.reloadAt||0};p.reloadAt=p.chargeBank[p.weapon]?.reloadAt||0;}
 p.chargeWeapon=p.weapon;p.charge=state.charge;
 if(!state.reloadMs)p.reloadAt=0;
 return state;
}
function startReload(p,now){
 const w=weapons[p.weapon];if(!w||!own(p.inventory,p.weapon))return false;
 const state=syncCharge(p,now);
 if(state.reloadMs||state.charge===state.capacity)return false;
 p.reloadAt=now+w.reload;return true;
}
function fire(s,p,now){
  const w=weapons[p.weapon];if(!w||!own(p.inventory,p.weapon)||now-p.lastFire<w.cooldown)return null;
  const state=syncCharge(p,now);if(state.reloadMs)return null;
  if(state.charge===0){startReload(p,now);return 'Recharging'}
  p.charge--;p.shotSerial=(p.shotSerial||0)+1;p.lastFire=now;let target=null,best=Infinity;
  for(const q of Object.values(s.players)){
   if(q===p||q.hp<=0||q.body!==p.body||q.faction===p.faction||now-(q.seen||0)>30000)continue;
   const d=range(p,q),dot=d>0?((q.x-p.x)*Math.sin(p.yaw)-(q.z-p.z)*Math.cos(p.yaw))/d:1;
   if(d<=w.range&&d<best&&dot>=.965&&hasLine(p,q)){target=q;best=d}
  }
  let event='Miss';if(target){target.hp=Math.max(0,target.hp-w.damage);target.damageSerial=(target.damageSerial||0)+1;event='Hit';if(!target.hp){target.defeatedAt=now;const lootId=randomUUID();s.loot[lootId]={id:lootId,body:target.body,x:target.x,z:target.z,items:{...target.inventory},owner:target.id};target.inventory={};p.score=(p.score||0)+1;event='Defeated'}}
 p.lastShotResult=event;return event;
}
export function command(s,id,cmd,now=Date.now()){
 const p=typeof id==='string'&&own(s.players,id)?s.players[id]:null;
 if(!p||!Number.isSafeInteger(cmd?.seq)||cmd.seq!==p.seq+1)return {ok:false,error:'Invalid sequence or player'};
 if(!Number.isFinite(now))return {ok:false,error:'Invalid clock'};
 if(p.hp<=0&&cmd.type!=='respawn')return {ok:false,error:'Player unavailable'};
 const reject=error=>({ok:false,error});
 let event;
 if(cmd.type==='respawn'){
  if(p.hp>0||now-(p.defeatedAt??now)<5000)return reject('Recovery not ready');
  p.hp=100;p.x=p.faction==='Lantern Guild'?-45:p.faction==='Wakekeepers'?45:0;p.z=45;p.inventory={pulse:1};p.weapon='pulse';p.chargeWeapon=null;p.chargeBank={};p.reloadAt=0;p.lastMove=now;p.lastFire=now;p.yaw=0;p.defeatedAt=null;event='Recovered';
 }else if(cmd.type==='reload'){
  if(!startReload(p,now))return reject('Charge full or recharging');event='Recharging';
 }else if(cmd.type==='input'){
  if(!Number.isFinite(cmd.turn)||!Number.isFinite(cmd.drive)|| (cmd.strafe!==undefined&&!Number.isFinite(cmd.strafe)))return reject('Invalid input');
  const dt=Math.min(.25,Math.max(0,(now-p.lastMove)/1000));
  const clamp=v=>Math.max(-1,Math.min(1,v));
  p.yaw=(p.yaw-clamp(cmd.turn)*dt*2.2)%(Math.PI*2);
  const forward=clamp(cmd.drive),strafe=clamp(cmd.strafe||0),mag=Math.max(1,Math.hypot(forward,strafe));
  const sprint=cmd.sprint===true&&forward>0&&cmd.fire!==true;
  const speed=sprint?9:6,d=forward/mag*dt*speed,l=strafe/mag*dt*speed;
  const x=p.x+Math.sin(p.yaw)*d+Math.cos(p.yaw)*l,z=p.z-Math.cos(p.yaw)*d+Math.sin(p.yaw)*l;
  if(Math.hypot(x,z)<=WAR_RADIUS&&Math.abs(ground(x,z)-ground(p.x,p.z))<=Math.max(.2,Math.hypot(d,l)*1.2)){p.x=x;p.z=z}
  p.lastMove=now;event=cmd.fire===true?(fire(s,p,now)||'Moved'):'Moved';
 }else if(cmd.type==='move'){
  if(!Number.isFinite(cmd.x)||!Number.isFinite(cmd.z))return reject('Invalid coordinates');
  const dt=Math.min(1,Math.max(0,(now-p.lastMove)/1000));
  if(range(p,cmd)>6*dt+.05||Math.abs(cmd.x)>100000||Math.abs(cmd.z)>100000)return reject('Movement outside envelope');
  p.x=cmd.x;p.z=cmd.z;p.lastMove=now;event='Moved';
 }else if(cmd.type==='fire'){
  event=fire(s,p,now);if(!event)return reject('Weapon cooling');
 }else if(cmd.type==='attack'){
  const q=own(s.players,cmd.target)?s.players[cmd.target]:null,w=weapons[p.weapon];
  if(!own(p.inventory,p.weapon)||!w||!q||q===p||q.hp<=0||q.body!==p.body||q.faction===p.faction||range(p,q)>w.range||now-p.lastFire<w.cooldown)return reject('Target or cooldown invalid');
  p.lastFire=now;q.hp=Math.max(0,q.hp-w.damage);event='Hit';
  if(q.hp===0){q.defeatedAt=now;const lootId=randomUUID();s.loot[lootId]={id:lootId,body:q.body,x:q.x,z:q.z,items:{...q.inventory},owner:q.id};q.inventory={};event='Defeated';}
 }else if(cmd.type==='loot'){
  const l=own(s.loot,cmd.id)?s.loot[cmd.id]:null;
  if(!l||l.body!==p.body||range(l,p)>4)return reject('Loot unavailable');
  for(const [k,v] of Object.entries(l.items))if(!Number.isSafeInteger(v)||v<0||!Number.isSafeInteger((p.inventory[k]||0)+v))return reject('Inventory invalid');
  for(const [k,v] of Object.entries(l.items))p.inventory[k]=(p.inventory[k]||0)+v;
  delete s.loot[cmd.id];event='Loot recovered';
 }else if(cmd.type==='supply'){
  if(!supplyPoint(s,p,now))return reject('Secure friendly supply point required');
  const item=cmd.item;
  if(!own(SUPPLY,item))return reject('Unknown supply');
  if(item==='carbine'&&own(p.inventory,'carbine'))return reject('Carbine already owned');
  if(item==='repair'&&p.hp>=100)return reject('Health already full');
  const cost=SUPPLY[item],salvage=p.inventory.salvage||0;
  if(!Number.isSafeInteger(salvage)||salvage<cost)return reject('Insufficient salvage');
  p.inventory.salvage-=cost;
  if(item==='carbine'){p.inventory.carbine=1;p.weapon='carbine';event='Carbine issued'}
  else{p.hp=Math.min(100,p.hp+50);event='Health restored'}
 }else if(cmd.type==='equip'){
  if(typeof cmd.item!=='string'||!own(weapons,cmd.item)||!own(p.inventory,cmd.item))return reject('Weapon not owned');
  p.weapon=cmd.item;event='Equipped '+cmd.item;
 }else if(cmd.type==='capture'){
  // Fixed control point; uncontested occupation required.
  const point=CONTROL.find(c=>range(c,p)<=8);
  if(p.body!==0||!point)return reject('Outside control point');
  if(Object.values(s.players).some(q=>q.body===p.body&&q.hp>0&&q.faction!==p.faction&&(!q.seen||now-q.seen<=30000)&&range(q,p)<24))return reject('Territory contested');
  s.territory[point.id]=p.faction;event='Territory captured';
 }else return reject('Unknown command');
 p.seq++;p.seen=now;s.revision++;return {ok:true,event,revision:s.revision};
}
