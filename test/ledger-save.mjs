import test from 'node:test';
import assert from 'node:assert/strict';
import {commitLedger,SAVE_DENIED} from '../dist/ledger-save.mjs';
import {newLedger} from '../dist/mining.mjs';
import {restoreCampaign,acceptSignal} from '../dist/campaign.mjs';
import {restoreAir,acceptAir,deliverAir} from '../dist/borrowed-air.mjs';
import {commissionDelivery,commissionedBuilding} from '../dist/hearth-commission.mjs';
import {createMarketManifest,settleMarketManifest,activeMarketManifest,marketInventory} from '../dist/market-manifest.mjs';

function rejectRetry(ledger,op){
 const initial=JSON.stringify(ledger);let saved=initial,writes=0;
 const write=next=>{writes++;saved=next};
 const rejected=commitLedger(ledger,op,()=>{throw new Error('simulated storage denial')});
 assert.deepEqual(rejected,{status:'rejected',message:SAVE_DENIED,ledger});
 assert.equal(JSON.stringify(ledger),initial);assert.equal(saved,initial);
 const retry=commitLedger(JSON.parse(saved),op,write);
 assert.equal(retry.status,'committed');assert.equal(saved,JSON.stringify(retry.ledger));assert.equal(writes,1);
 const reloaded=JSON.parse(saved);
 const duplicate=commitLedger(reloaded,op,write);
 assert.equal(duplicate.status,'unchanged');assert.equal(duplicate.ledger,reloaded);assert.equal(writes,1);
 return reloaded;
}

for(const [ally,resource,units,project,credits] of [['Lantern Guild',1,8,'depot',72],['Wakekeepers',3,4,'mast',64]]){
 test(ally+' commission is not built until the complete settlement is saved',()=>{
  const ledger=newLedger();ledger.campaign=restoreCampaign({stage:'complete',ally});ledger.ore[resource]=units;
  const saved=rejectRetry(ledger,draft=>commissionDelivery(draft,true));
  assert.equal(saved.ore[resource],0);assert.equal(saved.credits,credits);assert.equal(commissionedBuilding(saved),project);
  assert.equal(commissionedBuilding(ledger),null);
 });
}

test('loaded freight retains cargo and receipt on storage denial, then settles exactly once',()=>{
 const ledger=newLedger();ledger.ore[1]=4;const {manifest}=createMarketManifest(ledger,1,1,19);
 const saved=rejectRetry(ledger,draft=>settleMarketManifest(draft,manifest.id,1).message);
 assert.equal(activeMarketManifest(ledger)?.id,manifest.id);assert.equal(activeMarketManifest(saved),null);
 assert.equal(ledger.market.receipts[manifest.id],undefined);assert.equal(saved.market.receipts[manifest.id].status,'settled');
 assert.equal(marketInventory(saved,1)[1],4);assert.equal(saved.ore[1],0);assert.equal(saved.credits,76);
});

for(const [choice,credits] of [['clinic',80],['condenser',100]]){
 test('Borrowed Air '+choice+' retains the active request across a denied write',()=>{
  const ledger=newLedger();ledger.campaign=restoreCampaign({stage:'complete',ally:'Lantern Guild'});ledger.air=restoreAir({stage:'supply'});ledger.ore[2]=4;
  const saved=rejectRetry(ledger,draft=>deliverAir(draft,2,choice));
  assert.equal(ledger.air.stage,'supply');assert.equal(saved.air.choice,choice);assert.equal(saved.air.stage,'complete');
  assert.equal(saved.ore[2],0);assert.equal(saved.credits,credits);
 });
}
test('start actions retain their original step and report a blocked save',()=>{
 const ledger=newLedger();ledger.campaign=restoreCampaign();
 const saved=rejectRetry(ledger,draft=>String(acceptSignal(draft)));
 assert.equal(saved.campaign.stage,'repeater');assert.equal(ledger.campaign.stage,'signal');
 ledger.campaign=restoreCampaign({stage:'complete',ally:'Lantern Guild'});ledger.air=restoreAir();
 assert.equal(rejectRetry(ledger,draft=>String(acceptAir(draft))).air.stage,'supply');
});
test('unchanged actions keep their domain notice even with unavailable storage',()=>{
 const ledger=newLedger();const result=commitLedger(ledger,()=> 'No cargo aboard.',()=>assert.fail('unnecessary write'));
 assert.deepEqual(result,{status:'unchanged',ledger,message:'No cargo aboard.'});
});
test('market reads and unmet orders do not mutate the durable ledger',()=>{
 const ledger=newLedger();ledger.campaign=restoreCampaign({stage:'complete',ally:'Lantern Guild'});
 assert.equal(activeMarketManifest(ledger),null);
 assert.deepEqual(marketInventory(ledger,1),[0,0,0,0]);
 assert.equal(ledger.market,undefined);
 const result=commitLedger(ledger,draft=>commissionDelivery(draft,true),()=>assert.fail('unchanged commission attempted storage'));
 assert.match(result.message,/unmanifested brine ice/);assert.equal(result.status,'unchanged');
});
