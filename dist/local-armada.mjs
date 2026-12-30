// Local single-player uses exactly the same rules as the server; no network peers.
import {match,tick,spawn,sectorOf,indexBySector,frontSummary} from './engine/fleet-match.mjs';
export function localArmada({name='Captain',hull=0,fleetSize=24,mode='armada',front='1'}={}){
 if(front==='max')throw RangeError('The 2,000-ship front requires an online host');
 const localFront=front;
 const g=match(Number(fleetSize),mode,localFront),p=g.ships[0];p.bot=false;p.name=String(name).trim().slice(0,20)||'Captain';p.nextHull=Math.max(0,Math.min(2,Number(hull)|0));spawn(p,g.mode==='armada');
 let game=g,last=0;
 function snapshot(){
  const pilot=game.ships[0],sector=sectorOf(pilot),relay=game.relays[sector];
  const byDistance=items=>items.slice().sort((a,b)=>Math.hypot(a.x-pilot.x,a.y-pilot.y,(a.z??0)-(pilot.z??0))-Math.hypot(b.x-pilot.x,b.y-pilot.y,(b.z??0)-(pilot.z??0)));
  const ships=byDistance(indexBySector(game.ships,game.relays.length)[sector].filter(s=>s!==pilot)).slice(0,47);
  return {host:0,game:{stage:game.stage,time:game.time,score:game.score,relay,control:relay.control,mode:game.mode,tickId:game.tickId,orders:game.orders,history:'local only',capitals:game.capitals.slice(sector*2,sector*2+2),sector,sectors:game.relays.length,pilots:1,fleetSize:game.sectorSize,combatants:game.ships.length,front:frontSummary(game),ships:[pilot,...ships],shots:byDistance(indexBySector(game.shots,game.relays.length)[sector]).slice(0,96)}};
 }
 return {command(action,values={},now=performance.now()){
  if(action==='start'&&game.stage!=='battle'){const prev=game.ships[0];game=match(game.sectorSize,game.mode,localFront);Object.assign(game.ships[0],{bot:false,name:prev.name,nextHull:prev.hull});spawn(game.ships[0],game.mode==='armada');game.stage='battle';last=now;}
  if(action==='input'){game.ships[0].input={...values,local:!!values.local,fire:!!values.fire,burst:!!values.burst,brake:!!values.brake};if(game.stage==='battle'){last=Math.max(last,now-250);while(last+50<=now){tick(game,.05);last+=50}}}
  if(action==='order'&&game.stage==='battle'&&['balanced','capture','escort','intercept','siege'].includes(values.order))game.orders[0]=values.order;
  if(action==='leave')return {};
  return snapshot();
 }};
}
