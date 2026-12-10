import test from 'node:test';
import assert from 'node:assert/strict';
import {newUniverse,enlist,command} from '../server/shared-universe.mjs';
test('salvage is exchanged only at uncontested friendly control points',()=>{
 const s=newUniverse();enlist(s,'a','Lantern Guild');enlist(s,'b','Wakekeepers');
 const a=s.players.a,b=s.players.b;a.inventory.salvage=8;b.x=30;b.seen=100000;
 const act=(type,item)=>command(s,'a',{seq:a.seq+1,type,item},100000);
 assert.equal(act('supply','carbine').ok,false);
 assert.equal(act('capture').ok,true);
 b.x=10;assert.equal(act('supply','carbine').ok,false);assert.equal(a.inventory.salvage,8);
 b.x=30;assert.equal(act('supply','carbine').ok,true);assert.equal(a.weapon,'carbine');assert.equal(a.inventory.salvage,3);
 assert.equal(act('supply','carbine').ok,false);assert.equal(a.inventory.salvage,3);
 a.hp=30;assert.equal(act('supply','repair').ok,true);assert.equal(a.hp,80);assert.equal(a.inventory.salvage,1);
 assert.equal(act('supply','repair').ok,false);assert.equal(a.hp,80);
 assert.equal(act('equip','pulse').ok,true);assert.equal(a.weapon,'pulse');
 assert.equal(act('equip','__proto__').ok,false);
 const restored=JSON.parse(JSON.stringify(s));assert.equal(restored.players.a.inventory.carbine,1);assert.equal(restored.players.a.inventory.salvage,1);
});
