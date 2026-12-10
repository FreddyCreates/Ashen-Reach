import test from 'node:test';
import assert from 'node:assert/strict';
import {newUniverse,enlist,command,weaponState} from '../server/shared-universe.mjs';
test('assault charge cannot be bypassed by reload spam or equipment swapping',()=>{
 const s=newUniverse();enlist(s,'a','Lantern Guild');const a=s.players.a;let now=100000;
 const act=(type,more={})=>command(s,'a',{seq:a.seq+1,type,...more},now);
 for(let i=0;i<12;i++){now+=500;assert.equal(act('fire').ok,true)}
 assert.equal(weaponState(a,now).charge,0);
 now+=500;assert.equal(act('fire').event,'Recharging');assert.ok(weaponState(a,now).reloadMs>0);
 assert.equal(act('reload').ok,false);
 a.inventory.carbine=1;assert.equal(act('equip',{item:'carbine'}).ok,true);now+=500;assert.equal(act('fire').ok,true);assert.equal(weaponState(a,now).charge,19);
 assert.equal(act('equip',{item:'pulse'}).ok,true);assert.equal(weaponState(a,now).charge,0);
 now+=1200;assert.equal(weaponState(a,now).charge,12);
});
test('sprint and strafing are bounded by server movement envelope',()=>{
 const s=newUniverse();enlist(s,'a','Lantern Guild');const a=s.players.a;
 assert.equal(command(s,'a',{type:'input',seq:1,turn:0,drive:1,strafe:1,sprint:true},100000).ok,true);
 assert.ok(Math.hypot(a.x,a.z)<=2.25001);assert.ok(a.x>0&&a.z<0);
 const x=a.x,z=a.z;
 assert.equal(command(s,'a',{type:'input',seq:2,turn:0,drive:1,strafe:1,sprint:true,fire:true},100250).ok,true);
 assert.ok(Math.hypot(a.x-x,a.z-z)<=1.50001);
});
