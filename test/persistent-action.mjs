import test from 'node:test';
import assert from 'node:assert/strict';
import {newUniverse,enlist,command} from '../server/shared-universe.mjs';
import {seedPatrols,advancePatrols} from '../server/faction-patrols.mjs';
test('patrols are stable actors, use authoritative rules and survive serialization',()=>{
 const s=newUniverse();seedPatrols(s,100000);seedPatrols(s,100000);
 assert.equal(Object.keys(s.players).length,6);
 const p=s.players['npc-0-0'],x=p.x,z=p.z;
 for(let i=1;i<=40;i++)advancePatrols(s,100000+i*250);
 assert.ok(p.seq>0);assert.ok(Math.hypot(p.x-x,p.z-z)>0);
 const saved=JSON.parse(JSON.stringify(s));seedPatrols(saved,120000);
 assert.equal(Object.keys(saved.players).length,6);assert.equal(saved.players[p.id].seq,p.seq);
});
test('move and fire in one sequenced action; cooldown does not cancel movement',()=>{
 const s=newUniverse();enlist(s,'a','Lantern Guild');enlist(s,'b','Wakekeepers');
 const a=s.players.a,b=s.players.b;b.z=-5;b.seen=100000;
 const r=command(s,'a',{seq:1,type:'input',drive:1,turn:0,fire:true},100000);
 assert.equal(r.ok,true);assert.ok(a.z<0);assert.equal(b.hp,82);
 const r2=command(s,'a',{seq:2,type:'input',drive:1,turn:0,fire:true},100125);
 assert.equal(r2.ok,true);assert.equal(b.hp,82);assert.ok(a.z< -1.5);
});

test('hosted faction AI moves, aims and damages through the same weapon path',()=>{
 const s=newUniverse();seedPatrols(s,100000);enlist(s,'pilot','Wakekeepers');
 const npc=s.players['npc-0-0'],p=s.players.pilot;p.x=npc.x;p.z=npc.z-18;p.seen=100000;npc.yaw=0;
 const initial={x:npc.x,z:npc.z};
 for(let i=1;i<=120&&p.hp===100;i++){p.seen=100000+i*250;advancePatrols(s,p.seen);}
 assert.ok(p.hp<100);assert.ok(p.damageSerial>0);assert.ok(npc.shotSerial>0);
 assert.ok(npc.lastTrace);assert.ok(Math.hypot(npc.x-initial.x,npc.z-initial.z)>0);
});
