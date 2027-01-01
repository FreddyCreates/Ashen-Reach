// Accelerated authoritative HTTP playthrough. No score, timer or outcome
// injection: only the host's clock is accelerated, within its catch-up bound.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fleetService} from '../server/fleet-rooms.mjs';
import {createTrafficService} from '../server/traffic-service.mjs';
import {fleetSortieUrl,sortieSelection,campaignResultText} from '../dist/campaign-sortie.mjs';
import {epoch} from '../dist/universe.mjs';

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const dir=await mkdtemp(join(tmpdir(),'ashen-sortie-http-'));
let host,traffic;
try{
 const clock=()=>epoch+(Date.now()-started)*5,started=Date.now();
 traffic=await createTrafficService({dir,clock,pollMs:0});
 const fleet=fleetService({clock,historyDir:join(dir,'history'),checkpointDir:join(dir,'rooms'),reserve:traffic.reserve,settleBattle:traffic.settleBattle});
 host=createServer(async(req,res)=>{if(fleet(req,res)||await traffic.handle(req,res))return;res.writeHead(404).end()});
 await new Promise(resolve=>host.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+host.address().port;
 const {hull,theater}=sortieSelection(fleetSortieUrl(0,1).split('?')[1]);
 const get=path=>fetch(origin+path).then(r=>r.json());
 const before=(await get('/api/campaign')).worlds[0];
 assert.equal(before.control,null);
 let seat;
 async function send(action,fields={}){
  const response=await fetch(origin+'/api/fleet?'+new URLSearchParams({action,room:seat?.code??'',...fields}),{method:'POST',headers:seat?{Authorization:'Bearer '+seat.token}:{}});
  assert.equal(response.status,200);
  return response.json();
 }
 seat=await send('create',{mode:'armada',hull,theater,name:'Sortie captain',fleetSize:'6',front:'1'});
 await send('start');
 let result,peakSpeed=0;
 const deadline=Date.now()+60000;
 for(let i=0;Date.now()<deadline;i++){
  const {game}=await send('input',{local:1,thrust:i<20?1:0,fire:i<20?1:0});
  const pilot=game.ships.find(s=>s.id===seat.id);
  assert.equal(pilot.hull,1);
  peakSpeed=Math.max(peakSpeed,Math.hypot(pilot.vx,pilot.vy,pilot.vz));
  assert.equal(game.theater,0);
  if(game.stage==='finished'&&game.history==='saved'){result=game;break;}
  await sleep(100);
 }
 assert.ok(result,'round must finish and settle through the host');
 assert.ok(peakSpeed>3,'pilot actually accelerated');
 assert.equal(campaignResultText(result),'Campaign result recorded');
 const after=(await get('/api/campaign')).worlds[0];
 const history=await get('/api/fleet/history');
 assert.equal(history.rounds.length,1);
 assert.equal(after.lastBattle.id,history.rounds[0].id);
 assert.equal(after.wins.reduce((a,b)=>a+b,0)+after.draws,1);
 await send('leave');
 const rejected=await fetch(origin+'/api/fleet?'+new URLSearchParams({action:'input',room:seat.code}),{method:'POST',headers:{Authorization:'Bearer '+seat.token}});
 assert.ok([403,404].includes(rejected.status));
 traffic.close();
 const restored=await createTrafficService({dir,clock,pollMs:0});
 assert.deepEqual(restored.view().worlds[0].lastBattle,after.lastBattle);restored.close();
 console.log(JSON.stringify({theater:'Aurelia',hull:'Bastion',combatants:result.combatants,peakSpeed,score:history.rounds[0].score,winner:after.lastBattle.winner,control:after.control,receipt:after.lastBattle.id,seatReleased:true,restored:true,clockScale:5}));
}finally{
 traffic?.close();
 if(host)await new Promise(resolve=>host.close(resolve));
 await rm(dir,{recursive:true,force:true});
}
