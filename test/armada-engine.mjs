import test from 'node:test';
import assert from 'node:assert/strict';
import {basis,integrateFlight,resetFlight,segmentHit} from '../dist/flight-dynamics.mjs';
import {match,tick,expand,hulls} from '../server/fleet-match.mjs';
test('6-axis basis is orthonormal; acceleration, brake and bounds are physical',()=>{
 const b=basis(1.1,.7,2.2),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
 for(const a of Object.values(b))assert.ok(Math.abs(dot(a,a)-1)<1e-12);
 assert.ok(Math.abs(dot(b.forward,b.up))<1e-12);
 const s={x:480,y:270,angle:0};resetFlight(s);
 for(let i=0;i<20;i++)integrateFlight(s,{local:true,thrust:1,pitch:.5,roll:.4},hulls[0],.05,540);
 assert.ok(s.x>480&&s.z>0&&s.roll>0&&s.pitch>0);
 const speed=Math.hypot(s.vx,s.vy,s.vz);for(let i=0;i<20;i++)integrateFlight(s,{brake:true},hulls[0],.05,540);
 assert.ok(Math.hypot(s.vx,s.vy,s.vz)<speed*.01);
});
test('swept 3D hit detects tunneling but rejects another altitude',()=>{
 assert.equal(segmentHit({x:0,y:0,z:0},{x:100,y:0,z:0},{x:50,y:0,z:0},5),.45);
 assert.equal(segmentHit({x:0,y:0,z:0},{x:100,y:0,z:0},{x:50,y:0,z:20},5),null);
});
test('armada capital damage is server authoritative and destroys support source',()=>{
 const m=match(24,'armada');expand(m);m.stage='battle';
 for(const s of m.ships){s.bot=false;s.input=null}
 const c=m.capitals[1];c.hp=17;
 m.shots.push({x:c.x-90,y:c.y,z:c.z,dx:2500,dy:0,dz:0,life:1,damage:23,team:0,owner:0});
 tick(m,.05);assert.equal(c.hp,0);assert.equal(m.ships[0].kills,1);
 assert.equal(m.capitals.length,4);assert.ok(m.score[0]>0);
});
test('autonomous roles operate in real 3D sectors and remain finite',()=>{
 const m=match(24,'armada');m.stage='battle';for(let i=0;i<500;i++)tick(m,.05);
 assert.ok(m.ships.some(s=>Math.abs(s.z)>1));assert.ok(m.ships.some(s=>s.role==='siege'));
 assert.ok(m.ships.every(s=>Number.isFinite(s.x+s.y+s.z+s.hp)));
 assert.ok(m.ships.some(s=>s.kills>0)||m.capitals.some(c=>c.hp<c.maxHp));
});
