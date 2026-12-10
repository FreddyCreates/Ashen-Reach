import test from 'node:test';
import assert from 'node:assert/strict';
import {newLedger} from '../dist/mining.mjs';
import {dispatchState,loadDispatch} from '../dist/first-dispatch.mjs';
import {settleMarketManifest,cancelMarketManifest,marketInventory} from '../dist/market-manifest.mjs';

test('First Dispatch loads four, pays 76 once and restores the completed route',()=>{
 let l=newLedger();assert.equal(dispatchState(l),'new');
 assert.equal(loadDispatch(l).ok,true);assert.equal(dispatchState(l),'loaded');
 assert.equal(loadDispatch(l).ok,false);assert.equal(l.ore[1],4);
 const id=l.firstDispatch.id;
 assert.equal(settleMarketManifest(l,id,0).ok,false);
 assert.equal(settleMarketManifest(l,id,1).ok,true);
 assert.equal(l.credits,76);assert.equal(l.ore[1],0);assert.equal(marketInventory(l,1)[1],4);
 l=JSON.parse(JSON.stringify(l));assert.equal(dispatchState(l),'complete');
 assert.equal(settleMarketManifest(l,id,1).already,true);assert.equal(loadDispatch(l).ok,false);assert.equal(l.credits,76);
});

test('First Dispatch preserves existing cargo and never grants a second provisioning load',()=>{
 const l=newLedger();l.ore[1]=6;
 assert.equal(loadDispatch(l).ok,true);assert.equal(l.market.active.units,4);assert.equal(l.ore[1],6);
 cancelMarketManifest(l,l.firstDispatch.id);assert.equal(dispatchState(l),'interrupted');
 l.ore[1]=3;assert.equal(loadDispatch(l).ok,false);assert.equal(l.ore[1],3);
 l.ore[1]=4;assert.equal(loadDispatch(l).ok,true);assert.equal(l.ore[1],4);
 const full=newLedger();full.ore[0]=12;assert.equal(loadDispatch(full).ok,false);assert.equal(dispatchState(full),'new');
});
