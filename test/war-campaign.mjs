import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {applyBattle,campaignView,newCampaign,validCampaign} from '../dist/war-campaign.mjs';
import {battleReceipt} from '../server/battle-ledger.mjs';
import {match,tick} from '../server/fleet-match.mjs';
import {createTrafficService} from '../server/traffic-service.mjs';
import {fleetService} from '../server/fleet-rooms.mjs';
import {newTraffic,trafficInterval} from '../dist/civilian-traffic.mjs';
import {epoch} from '../dist/universe.mjs';

function receipt({id=randomUUID(),theater=2,winner=0,finishedAt=1000,lossTeam=1}={}){
  return {schema:1,id,room:'abc123',finishedAt,mode:'armada',combatants:12,humanPilots:0,sectors:1,
    theater,score:winner===null?[5,5]:winner?[4,9]:[9,4],winner,
    capitalLosses:lossTeam==null?[]:[{id:'capital-0-'+lossTeam,team:lossTeam,sector:0}],
    fighterLosses:[3,4],kills:7};
}

test('strategic settlement is idempotent and latest decisive battle owns the world',()=>{
  const older=receipt({winner:0,finishedAt:1000,lossTeam:1}),newer=receipt({winner:1,finishedAt:2000,lossTeam:0});
  const a=newCampaign(),b=newCampaign();
  applyBattle(a,newer);applyBattle(a,older);assert.equal(applyBattle(a,newer),false);
  applyBattle(b,older);applyBattle(b,newer);
  assert.deepEqual(campaignView(a).worlds,campaignView(b).worlds);
  const world=campaignView(a).worlds[2];
  assert.equal(world.control,1);
  assert.deepEqual(world.wins,[1,1]);
  assert.deepEqual(world.capitalLosses,[1,1]);
  assert.deepEqual(world.replacementQueue,[1,1]);
  assert.deepEqual(world.repairPartsNeeded,[2,2]);
  assert.ok(validCampaign(a));
});

test('completed Armada simulation persists a theater and changes the next hosted fleet',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'ashen-campaign-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const game=match(6,'armada');game.stage='battle';
  for(let i=0;i<3000&&game.stage==='battle';i++)tick(game,.05);
  assert.equal(game.stage,'finished','actual Armada simulation reaches a result');
  game.score=[31,12];game.capitals[0].hp=0;
  const strategic=battleReceipt('abc123',game,randomUUID(),2000,1);
  const traffic=await createTrafficService({dir,pollMs:0,clock:()=>2000});
  t.after(()=>traffic.close());
  assert.equal(await traffic.settleBattle(strategic),true);
  assert.equal(await traffic.settleBattle(strategic),false);
  assert.deepEqual(traffic.reserve(1).unavailableCapitals,[1,0]);

  const campaignServer=createServer(async(req,res)=>{if(!await traffic.handle(req,res))res.writeHead(404).end();});
  await new Promise(resolve=>campaignServer.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>campaignServer.close(resolve)));
  const campaign=await(await fetch('http://127.0.0.1:'+campaignServer.address().port+'/api/campaign')).json();
  assert.equal(campaign.worlds[1].control,0);
  assert.deepEqual(campaign.worlds[1].replacementQueue,[1,0]);
  assert.equal((await fetch('http://127.0.0.1:'+campaignServer.address().port+'/api/campaign',{method:'POST'})).status,405);

  const fleetServer=createServer(fleetService({clock:()=>3000,reserve:traffic.reserve,settleBattle:traffic.settleBattle,historyDir:join(dir,'history')}));
  await new Promise(resolve=>fleetServer.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>fleetServer.close(resolve)));
  const root='http://127.0.0.1:'+fleetServer.address().port+'/api/fleet?';
  const joined=await(await fetch(root+new URLSearchParams({action:'create',name:'Strategist',mode:'armada',fleetSize:'6',front:'1',theater:'1'}),{method:'POST'})).json();
  const headers={Authorization:'Bearer '+joined.token};
  assert.equal((await fetch(root+new URLSearchParams({action:'start',room:joined.code}),{method:'POST',headers})).status,200);
  const state=await(await fetch(root+new URLSearchParams({action:'input',room:joined.code}),{method:'POST',headers})).json();
  assert.equal(state.game.theater,1);
  assert.equal(state.game.campaign,'strategic');
  assert.equal(state.game.capitals.find(capital=>capital.team===0).deployed,false);
  assert.equal(state.game.capitals.find(capital=>capital.team===0).hp,0);

  traffic.close();
  const restored=await createTrafficService({dir,pollMs:0,clock:()=>2000});
  t.after(()=>restored.close());
  assert.deepEqual(restored.view(),traffic.view());
});

function conservedInventory(view){
  return view.worlds.reduce((sum,world)=>sum+Object.values(world.stock).reduce((a,b)=>a+b,0)-world.produced+world.consumed,0)+
    view.pilots.reduce((sum,pilot)=>sum+(pilot.position.cargo?.units??0),0);
}

test('AI parts freight rebuilds a destroyed capital without minting inventory',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'ashen-shipyard-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  let step=0;
  const traffic=await createTrafficService({dir,pollMs:0,clock:()=>epoch+step*trafficInterval});
  t.after(()=>traffic.close());
  const server=createServer(async(req,res)=>{if(!await traffic.handle(req,res))res.writeHead(404).end();});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  const readTraffic=()=>fetch(origin+'/api/traffic').then(response=>response.json());
  const initial=await readTraffic(),total=conservedInventory(initial),seen=[];
  assert.equal(await traffic.settleBattle(receipt({theater:1,winner:1,lossTeam:0,finishedAt:epoch})),true);
  assert.deepEqual(traffic.reserve(1).unavailableCapitals,[1,0]);
  for(step=1;step<=80&&traffic.reserve(1).unavailableCapitals[0];step++){
    await traffic.refresh();
    const view=await readTraffic();
    assert.equal(conservedInventory(view),total,'production, consumption, cargo and stock remain conserved');
    seen.push(...view.events.filter(event=>event.pilot==='tavi-chen'&&event.kind==='delivered'&&event.to===1&&event.cargo?.good==='parts'));
  }
  assert.deepEqual(traffic.reserve(1).unavailableCapitals,[0,0]);
  const campaign=traffic.view().worlds[1];
  assert.deepEqual(campaign.rebuilt,[1,0]);
  assert.deepEqual(campaign.replacementQueue,[0,0]);
  assert.ok(seen.length>0,'Tavi Chen delivers actual parts to the damaged Nacre yard');

  const fleetServer=createServer(fleetService({clock:()=>epoch+step*trafficInterval,reserve:traffic.reserve,settleBattle:traffic.settleBattle,historyDir:join(dir,'history')}));
  await new Promise(resolve=>fleetServer.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>fleetServer.close(resolve)));
  const root='http://127.0.0.1:'+fleetServer.address().port+'/api/fleet?';
  const joined=await(await fetch(root+new URLSearchParams({action:'create',name:'Yard Inspector',mode:'armada',fleetSize:'6',front:'1',theater:'1'}),{method:'POST'})).json();
  const headers={Authorization:'Bearer '+joined.token};
  await fetch(root+new URLSearchParams({action:'start',room:joined.code}),{method:'POST',headers});
  const next=await(await fetch(root+new URLSearchParams({action:'input',room:joined.code}),{method:'POST',headers})).json();
  assert.equal(next.game.capitals.find(capital=>capital.team===0).deployed,true);
  assert.equal(next.game.capitals.find(capital=>capital.team===0).hp,1800);
});

test('legacy separate campaign checkpoint migrates into the atomic universe state',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'ashen-campaign-migrate-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const legacy=newCampaign();
  for(const world of legacy.worlds){delete world.rebuilt;delete world.yardParts;}
  await writeFile(join(dir,'civilian-traffic.json'),JSON.stringify(newTraffic(0)));
  await writeFile(join(dir,'war-campaign.json'),JSON.stringify(legacy));
  const traffic=await createTrafficService({dir,pollMs:0,clock:()=>epoch});t.after(()=>traffic.close());
  assert.ok(traffic.view().worlds.every(world=>Array.isArray(world.rebuilt)&&world.yardParts===0));
  const bundled=JSON.parse(await readFile(join(dir,'civilian-traffic.json'),'utf8'));
  assert.ok(validCampaign(bundled.campaign));
});


test('only hosted Armada with strategic persistence may select a theater; legacy Classic receipts are ignored',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'ashen-sortie-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const traffic=await createTrafficService({dir,pollMs:0,clock:()=>epoch});
  t.after(()=>traffic.close());
  const old={...receipt(),mode:'classic'};
  assert.equal(await traffic.recoverBattles([old]),false);
  assert.equal(traffic.view().worlds[2].lastBattle,null);
  const classic=match(6,'classic');classic.stage='finished';
  assert.equal(battleReceipt('abcdef',classic,randomUUID(),epoch,2).theater,null);
  for(const config of [{},{historyDir:join(dir,'history'),reserve:traffic.reserve,settleBattle:traffic.settleBattle}]){
    const srv=createServer(fleetService(config));
    await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve));
    t.after(()=>new Promise(resolve=>srv.close(resolve)));
    const root='http://127.0.0.1:'+srv.address().port+'/api/fleet?';
    const create=(mode,theater)=>fetch(root+new URLSearchParams({action:'create',mode,theater,fleetSize:'6',front:'1'}),{method:'POST'});
    assert.equal((await create('classic','0')).status,400);
    const strategic=await create('armada','0');
    assert.equal(strategic.status,config.reserve?200:503);
    const practice=await create('classic','');
    assert.equal(practice.status,200);
    const seat=await practice.json();
    const command=action=>fetch(root+new URLSearchParams({action,room:seat.code}),{method:'POST',headers:{Authorization:'Bearer '+seat.token}});
    const game=(await(await command('input')).json()).game;
    assert.equal(game.theater,null);
    assert.equal(game.campaign,'practice');
    assert.equal((await command('leave')).status,200);
    // The room reaper may remove the now-empty room between the two HTTP
    // requests; either response must deny the old seat, never reauthorize it.
    const revoked=await command('input');
    assert.ok([403,404].includes(revoked.status));
    assert.equal((await revoked.json()).error,revoked.status===403?'Seat expired':'Room closed');
  }
});
