import test from 'node:test';
import assert from 'node:assert/strict';
import {BRIDGE_CONSOLE,INTERIOR_HATCH_Z,interiorInteract,interiorSpawn,interiorStatus,stepInterior} from '../dist/carrier-interior.mjs';

test('carrier interior starts at the aft hatch and exposes a reachable bridge console',()=>{
 const p=interiorSpawn();
 assert.equal(p.room,'bridge-corridor');
 assert.equal(interiorStatus(p).atHatch,true);
 assert.equal(interiorInteract(p),'flight-deck-hatch');
 for(let i=0;i<80;i++)stepInterior(p,.1,{drive:1});
 assert.ok(p.z<BRIDGE_CONSOLE.z+4,'forward walk reaches the bridge corridor');
 assert.ok(p.z>=-29&&p.z<=INTERIOR_HATCH_Z+105,'interior movement remains bounded');
 assert.equal(interiorInteract({x:0,z:BRIDGE_CONSOLE.z}), 'bridge-console');
});

test('carrier interior movement clamps to walls and console collision',()=>{
 const p=interiorSpawn();
 stepInterior(p,30,{drive:1,strafe:2,turn:1});
 assert.ok(p.x<=6.1&&p.x>=-6.1);
 assert.ok(p.z<=8&&p.z>=-29);
 const q={x:0,z:BRIDGE_CONSOLE.z+0.1,yaw:0};
 stepInterior(q,.1,{drive:1});
 assert.ok(Math.hypot(q.x-BRIDGE_CONSOLE.x,q.z-BRIDGE_CONSOLE.z)>=1.69,'console has a collision radius');
});
