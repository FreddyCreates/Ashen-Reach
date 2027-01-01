// Authoritative fictional combat and loot rules. No client supplied damage or rewards.
import {randomUUID} from 'node:crypto';
import {FACTIONS as factions,CONTROL,WAR_RADIUS,ground} from '../dist/warfront-geography.mjs';
import {GROUND_WEAPONS,weaponState,reloadGround,consumeGroundShot,resolveGroundShot,moveGround} from '../dist/ground-combat.mjs';
export {weaponState};
const weapons={pulse:GROUND_WEAPONS.pulse,carbine:GROUND_WEAPONS.carbine};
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
function fire(s,p,now){
 const w=weapons[p.weapon];if(!w||!own(p.inventory,p.weapon))return null;
 const fired=consumeGroundShot(p,now);if(fired==='cooling')return null;if(fired==='recharging')return 'Recharging';
 const candidates=Object.values(s.players).filter(q=>q!==p&&q.hp>0&&q.body===p.body&&q.faction!==p.faction&&now-(q.seen||0)<=30000);
 const shot=resolveGroundShot(p,candidates,ground),target=shot.target;
 let event=shot.result;
 if(target){target.hp=Math.max(0,target.hp-w.damage);target.damageSerial=(target.damageSerial||0)+1;event='Hit';
  if(!target.hp){target.defeatedAt=now;const lootId=randomUUID();s.loot[lootId]={id:lootId,body:target.body,x:target.x,z:target.z,items:{...target.inventory},owner:target.id};target.inventory={};p.score=(p.score||0)+1;event='Defeated'}
 }
 p.lastShotResult=event;p.lastTrace={...shot.trace,at:now,serial:p.shotSerial};return event;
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
  if(!weapons[p.weapon]||!own(p.inventory,p.weapon)||!reloadGround(p,now))return reject('Charge full or recharging');event='Recharging';
 }else if(cmd.type==='input'){
  if(!Number.isFinite(cmd.turn)||!Number.isFinite(cmd.drive)|| (cmd.strafe!==undefined&&!Number.isFinite(cmd.strafe)))return reject('Invalid input');
  const dt=Math.min(.25,Math.max(0,(now-p.lastMove)/1000));
  moveGround(p,{turn:cmd.turn,drive:cmd.drive,strafe:cmd.strafe,sprint:cmd.sprint===true,fire:cmd.fire===true},dt,ground,{radius:WAR_RADIUS});
  p.lastMove=now;event=cmd.fire===true?(fire(s,p,now)||'Moved'):'Moved';
 }else if(cmd.type==='fire'){
  event=fire(s,p,now);if(!event)return reject('Weapon cooling');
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
