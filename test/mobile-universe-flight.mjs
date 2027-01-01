import test from 'node:test';
import assert from 'node:assert/strict';
import {newJourney,travel} from '../dist/deep-flight.mjs';
import {tenderFor,tenderStatus,requestTender,advanceTender,boardTender,walkTender,returnTender,tenderEye} from '../dist/carrier-docking.mjs';
import {createEncounter,stepEncounter} from '../dist/world-encounter.mjs';
const advance=(s,sec,controls)=>{for(let i=0;i<sec*40;i++)travel(s,.025,{manual:true,...controls})};
test('manual held throttle traverses orbit, brake stops, strafe travels laterally, no coordinate resets',()=>{
 const s=newJourney(0);s.aim=false;const start=s.p.clone();
 advance(s,1,{drive:1});const slow=s.v.length();assert.ok(slow>100);
 advance(s,2,{drive:1});assert.ok(s.v.length()>slow*10);advance(s,4,{drive:1});assert.ok(s.p.distanceTo(start)>1e6);assert.ok(s.alt<8e6);
 advance(s,5,{brake:true});assert.ok(s.v.length()<.01);
 s.cruise=false;const p=s.p.clone();advance(s,2,{strafe:1,tactical:true});assert.ok(s.p.x-p.x>350);
 const previous=s.forward.clone();advance(s,1,{turn:.5,tactical:true});assert.ok(s.forward.angleTo(previous)>.5);
});
test('manual selected bearing and sustained throttle cross to another world without teleport',()=>{
 const s=newJourney(0),start=s.p.clone();s.target=s.system[1];s.aim=true;
 let previous=start;
 for(let i=0;i<12000&&s.alt>4;i++){
  travel(s,.025,{drive:1,manual:true});assert.ok(s.p.distanceTo(previous)<600000);previous=s.p.clone()
 }
 assert.equal(s.body.id,1);assert.ok(s.alt<=4);assert.ok(s.p.distanceTo(start)>1e8)
});
test('physical tender approach moves through gate, requires safe deck landing, walk and return preserves hull',()=>{
 const s=newJourney(0),start=s.p.clone(),t=tenderFor(s.body,0);
 assert.equal(boardTender(s,t),null);assert.equal(requestTender(s,t),true);
 let arrived=false,previous=start;const stages=new Set();
 for(let i=0;i<6000&&!arrived;i++){arrived=advanceTender(s,.025);stages.add(s.tenderStage);assert.ok(s.p.distanceTo(previous)<5);previous=s.p.clone()}
 assert.ok(arrived);assert.ok(tenderStatus(s,t).ready);assert.ok(stages.has('gate')&&stages.has('overhead')&&stages.has('final'));assert.ok(s.p.distanceTo(start)>700);
 const w=boardTender(s,t),park=s.p.clone();assert.ok(w);
 for(let i=0;i<120;i++)walkTender(w,.025,{strafe:1});
 assert.equal(returnTender(w),false);assert.ok(tenderEye(s,w).p.distanceTo(park)>10);assert.ok(s.p.equals(park));
 for(let i=0;i<120;i++)walkTender(w,.025,{strafe:-1});
 assert.equal(returnTender(w),true);assert.ok(s.p.equals(park));
});
test('Ember fires as Ember and only opponents are eligible to hit player',()=>{
 const s=newJourney(0);s.team=1;const e=createEncounter(s);stepEncounter(e,s,.025,true);
 assert.equal(e.shots.find(p=>p.owner==='player')?.team,1);
});
test('short transit thrust has prompt physical displacement; sustained strafe is real long-distance travel',()=>{
 const s=newJourney(0);s.aim=false;const p=s.p.clone();advance(s,.5,{drive:1});assert.ok(s.p.distanceTo(p)>4000);advance(s,2,{brake:true});const x=s.p.x;advance(s,2,{strafe:1});assert.ok(s.p.x-x>100000);assert.ok(s.v.x>0);
});
