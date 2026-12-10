import assert from 'node:assert/strict';
import test from 'node:test';
import {recordCrew,loadCrew} from '../dist/crew.mjs';
import {noteLanding} from '../dist/landing-atlas.mjs';
import {exportPassport,importPassport} from '../dist/crew-passport.mjs';
function store(){
 const data=new Map();
 return {getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
}
test('offline transfer preserves bounded memory, resumes counters and releases control',()=>{
 const a=store(),b=store(),crew=loadCrew(a),other=loadCrew(b);
 for(let i=0;i<60;i++){
  recordCrew(crew,a,'Arrival '+i,'Aurelia','Peregrine');
  noteLanding(crew,{world:0,hull:0,at:i,longitude:0,latitude:0,radius:3000,seconds:8});
 }
 crew.duty='helm';crew.flightOrder={world:2};
 const raw=exportPassport(crew);
 assert.throws(()=>importPassport(other,raw,b),/Replace navigator/);
 importPassport(other,raw,b,true);
 const restored=loadCrew(b);
 assert.equal(restored.id,crew.id);assert.equal(restored.duty,'standby');assert.equal(restored.flightOrder,null);
 assert.equal(restored.sequence,60);assert.equal(restored.log.length,48);assert.equal(restored.landings.length,32);
 assert.equal(importPassport(restored,raw,b),restored);
 recordCrew(restored,b,'Boarded vessel','Nacre','Bastion');
 assert.equal(restored.sequence,61);
 assert.throws(()=>importPassport(restored,raw,b),/Stale/);
 const advanced=importPassport(crew,exportPassport(restored),a);
 assert.equal(advanced.sequence,61);
 const fork=structuredClone(advanced);fork.log.at(-1).event='Different voyage';
 assert.throws(()=>importPassport(advanced,exportPassport(fork),a),/divergent/);
 assert.deepEqual(loadCrew(a),advanced);
});
test('legacy event count starts at retained length and unsupported files never write',()=>{
 const storage=store(),crew=loadCrew(storage);
 crew.log=[{event:'Docked',world:'Nacre',ship:'Bastion',at:new Date().toISOString()}];
 assert.equal(JSON.parse(exportPassport(crew)).crew.sequence,1);
 assert.throws(()=>importPassport(crew,'{"version":2}',storage),/Unsupported/);
 assert.equal(storage.getItem('ashen-reach.navigator.v1'),undefined);
});
