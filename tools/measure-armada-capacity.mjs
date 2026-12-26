// Separately measure deterministic simulation cost and hosted HTTP command capacity.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {performance} from 'node:perf_hooks';
import {fleetService} from '../server/fleet-rooms.mjs';
import {capacity,expand,match,tick} from '../server/fleet-match.mjs';

const percentile=(values,p)=>values.toSorted((a,b)=>a-b)[Math.min(values.length-1,Math.floor(values.length*p))];
const integer=(name,fallback,min,max)=>{const value=Number(process.env[name]??fallback);if(!Number.isInteger(value)||value<min||value>max)throw Error(name+' must be an integer from '+min+' to '+max);return value};
const simulationCombatants=integer('SIM_COMBATANTS',capacity,6,capacity);
const simulationSteps=integer('SIM_STEPS',120,1,2400);
const httpClients=integer('HTTP_CLIENTS',64,2,256);
const httpRounds=integer('HTTP_ROUNDS',10,1,100);
const httpFront=process.env.HTTP_FRONT||'1';
if(!['1','4','12','max'].includes(httpFront))throw Error('HTTP_FRONT must be 1, 4, 12 or max');

const game=match(24,'armada');
while(game.ships.length<simulationCombatants)expand(game);
if(game.ships.length>simulationCombatants)game.ships.length=simulationCombatants;
game.stage='battle';
const simulation=[];
for(let i=0;i<simulationSteps;i++){const start=performance.now();tick(game,.05);simulation.push(performance.now()-start)}
assert.equal(game.ships.length,simulationCombatants);
assert.ok(game.ships.every(ship=>Number.isFinite(ship.x+ship.y+ship.z+ship.hp)));

const server=createServer(fleetService());
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const endpoint='http://127.0.0.1:'+server.address().port+'/api/fleet?';
async function post(action,seat={},values={}){
 const started=performance.now();
 const response=await fetch(endpoint+new URLSearchParams({action,room:seat.code||'',...values}),{method:'POST',headers:{Authorization:'Bearer '+(seat.token||'')}});
 const data=await response.json();
 assert.equal(response.status,200,data.error);
 return {seat:data,latency:performance.now()-started};
}
try{
 const seats=[(await post('create',{}, {fleetSize:24,mode:'armada',front:httpFront})).seat];
 while(seats.length<httpClients)seats.push((await post('join',{code:seats[0].code},{name:'Load '+seats.length})).seat);
 const launch=(await post('start',seats[0])).seat.game;
 const latency=[],started=performance.now();let ticksObserved=0;
 for(let round=0;round<httpRounds;round++){
  const results=await Promise.all(seats.map((seat,index)=>post('input',seat,{local:1,thrust:(round+index)%3?1:.25,yaw:index%2?-.2:.2,fire:+(round%3===0)})));
  latency.push(...results.map(result=>result.latency));
  ticksObserved=Math.max(ticksObserved,...results.map(result=>result.seat.game.tickId));
  assert.ok(results.every(result=>result.seat.game.pilots===httpClients));
 }
 const elapsed=performance.now()-started,total=httpClients*httpRounds;
 console.log(JSON.stringify({
  environment:{node:process.version,platform:process.platform,arch:process.arch},
  simulation:{combatants:simulationCombatants,steps:simulationSteps,stepMs:{p50:+percentile(simulation,.5).toFixed(3),p95:+percentile(simulation,.95).toFixed(3),max:+Math.max(...simulation).toFixed(3)}},
  http:{clients:httpClients,combatants:launch.combatants,sectors:launch.sectors,ticksObserved,requests:total,elapsedMs:+elapsed.toFixed(1),requestsPerSecond:+(total/elapsed*1000).toFixed(1),latencyMs:{p50:+percentile(latency,.5).toFixed(2),p95:+percentile(latency,.95).toFixed(2),max:+Math.max(...latency).toFixed(2)}}
 },null,2));
}finally{await new Promise(resolve=>server.close(resolve))}
