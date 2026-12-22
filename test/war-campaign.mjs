import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {applyBattle,campaignView,newCampaign,validCampaign} from '../dist/war-campaign.mjs';
import {battleReceipt} from '../server/battle-ledger.mjs';
import {match,tick} from '../server/fleet-match.mjs';
import {createTrafficService} from '../server/traffic-service.mjs';
import {fleetService} from '../server/fleet-rooms.mjs';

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

  const fleetServer=createServer(fleetService({clock:()=>3000,reserve:traffic.reserve}));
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
