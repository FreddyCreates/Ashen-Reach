import test from 'node:test';
import assert from 'node:assert/strict';
import {GROUND_WEAPONS,resolveGroundShot,consumeGroundShot,reloadGround,weaponState,groundSight,moveGround,combatIntent,groundDistance} from '../dist/ground-combat.mjs';
import {newUniverse,enlist,command} from '../server/shared-universe.mjs';
import {newJourney} from '../dist/deep-flight.mjs';
import {rallyFor} from '../dist/warfront-geography.mjs';
import {crossWormhole} from '../dist/wormhole-navigation.mjs';
import {requestApproach,advanceApproach} from '../dist/hearth-harbor.mjs';
import {relief} from '../dist/deep-flight.mjs';
import {localHeight} from '../dist/planet-geography.mjs';
import {restoreArmory} from '../dist/armory.mjs';
import {createExpedition,stepExpedition,fireGround,expeditionWeapon,reloadExpedition,interactGround,settleExpedition} from '../dist/surface-expedition.mjs';

const flat=()=>0;
test('ground shots hit the nearest actual collision circle, not an aim cone; terrain obstructs',()=>{
 const p={x:0,z:0,yaw:0,weapon:'pulse',hp:100},near={x:0,z:-8,hp:100},far={x:0,z:-16,hp:100},off={x:2,z:-12,hp:100};
 assert.equal(resolveGroundShot(p,[far,off,near],flat).target,near);
 assert.equal(resolveGroundShot(p,[off],flat).result,'Miss');
 const wall=(x,z)=>z< -3&&z> -5?4:0;
 assert.equal(groundSight(p,near,wall),false);
 const blocked=resolveGroundShot(p,[near,far],wall);
 assert.equal(blocked.target,null);assert.equal(blocked.result,'Blocked');assert.ok(blocked.trace.endZ>-8);
 assert.equal(resolveGroundShot(p,[{x:0,z:-26,hp:100}],flat).target,null);
 assert.equal(resolveGroundShot(p,[{x:0,z:8,hp:100}],flat).target,null);
});
test('offline and hosted weapons share charge, cooldown and equipment profiles',()=>{
 const a={hp:100,weapon:'pulse',lastFire:0};
 assert.equal(consumeGroundShot(a,480),'fired');assert.equal(consumeGroundShot(a,500),'cooling');
 assert.equal(weaponState(a,500).charge,11);
 assert.equal(reloadGround(a,600),true);assert.equal(reloadGround(a,601),false);
 assert.equal(consumeGroundShot(a,1699),'cooling');assert.equal(consumeGroundShot(a,1700),'fired');
 assert.equal(weaponState(a,1700).charge,11);
 const u=newUniverse();enlist(u,'a','Lantern Guild');enlist(u,'b','Wakekeepers');
 u.players.b.z=-8;u.players.b.x=2;u.players.b.seen=100000;
 assert.equal(command(u,'a',{seq:1,type:'attack',target:'b'},100000).ok,false);
 assert.equal(command(u,'a',{seq:1,type:'fire',damage:999},100000).event,'Miss');
 assert.equal(u.players.b.hp,100);
 u.players.b.x=0;
 assert.equal(command(u,'a',{seq:2,type:'fire',damage:999},100500).event,'Hit');
 assert.equal(u.players.b.hp,100-GROUND_WEAPONS.pulse.damage);
 assert.equal(u.players.a.lastTrace.serial,2);
});
test('movement respects terrain, diagonal speed and coastal boundaries',()=>{
 const p={x:0,z:0,yaw:0};
 moveGround(p,{drive:1,strafe:1,sprint:true},.25,flat);assert.ok(Math.hypot(p.x,p.z)<=2.25+1e-8);
 const before={...p};moveGround(p,{drive:1},.25,flat,{walkable:()=>false});assert.deepEqual(p,before);
});
test('land via actual orbital approach; sentinels move and only damage on confirmed aimed shots',()=>{
 const j=newJourney(0),port=rallyFor(j.body);
 assert.equal(crossWormhole(j,port,relief),true);requestApproach(j,port);
 for(let i=0;i<4000&&j.harborApproach;i++)advanceApproach(j,port,.05,relief);
 assert.equal(j.harborApproach,false);
 const l={credits:0,armory:restoreArmory()},s=createExpedition(j,l);assert.ok(s);
 const drones=s.sites.filter(t=>t.kind==='drone'),start=drones.map(d=>({x:d.x,z:d.z}));
 for(let i=0;i<100;i++)stepExpedition(s,{},.05,l);
 assert.equal(s.hp,100,'no proximity health drain from distant patrols');
 assert.ok(drones.some((d,i)=>Math.hypot(d.x-start[i].x,d.z-start[i].z)>1));
 assert.equal(expeditionWeapon(s,l).charge,12);
 fireGround(s,l);assert.equal(expeditionWeapon(s,l).charge,11);assert.equal(s.shotSerial,1);
 assert.equal(reloadExpedition(s,l),true);
 for(let i=0;i<23;i++)stepExpedition(s,{},.05,l);
 assert.equal(expeditionWeapon(s,l).charge,12);
 // Walk toward the mobile sentinel; do not set player position or force damage.
 for(let i=0;i<500&&s.hp===100;i++){
  const d=drones[0],heading=Math.atan2(d.x-s.x,-(d.z-s.z)),err=Math.atan2(Math.sin(heading-s.yaw),Math.cos(heading-s.yaw));
  stepExpedition(s,{turn:Math.max(-1,Math.min(1,-err/.11)),drive:Math.abs(err)<.25?1:0},.05,l);
 }
 assert.ok(s.damageSerial>0,'AI actually hit the player with simulated weapons');
 assert.ok(s.hp<100);
 assert.equal(100-s.hp,GROUND_WEAPONS.pulse.damage*s.damageSerial);
});

test('complete an actual landed expedition against moving sentinels using only control inputs',()=>{
 const j=newJourney(0),port=rallyFor(j.body);
 assert.equal(crossWormhole(j,port,relief),true);requestApproach(j,port);
 for(let i=0;i<4000&&j.harborApproach;i++)advanceApproach(j,port,.05,relief);
 assert.equal(j.harborApproach,false);
 const l={credits:0,armory:restoreArmory()},s=createExpedition(j,l),height=(x,z)=>localHeight(s.frame,x,z);
 for(let i=0;i<6000&&s.hp>0&&!s.done;i++){
  const enemies=s.sites.filter(t=>t.kind==='drone'&&t.hp>0).sort((a,b)=>groundDistance(s,a)-groundDistance(s,b));
  const sample=s.sites.find(t=>t.kind==='sample'&&!t.taken);
  if(enemies.length){
   const intent=combatIntent(s,enemies[0],height,s.clock*1000,.05,i%200<100?1:-1);
   if(intent.reload)reloadExpedition(s,l);stepExpedition(s,intent,.05,l);
  }else{
   const target=sample||s.ship;
   if(groundDistance(s,target)<5){if(sample)interactGround(s,l);else settleExpedition(s,l);}
   else{
    const aim=Math.atan2(target.x-s.x,-(target.z-s.z)),error=Math.atan2(Math.sin(aim-s.yaw),Math.cos(aim-s.yaw));
    stepExpedition(s,{turn:Math.max(-1,Math.min(1,-error/.11)),drive:Math.abs(error)<.3?1:0,sprint:true},.05,l);
   }
  }
 }
 assert.equal(s.done,true);assert.ok(s.hp>0&&s.hp<100);
 assert.ok(s.sites.filter(t=>t.kind==='drone').every(t=>t.hp===0));
 assert.ok(s.sites.filter(t=>t.kind==='sample').every(t=>t.taken));
 assert.equal(l.credits,90);settleExpedition(s,l);assert.equal(l.credits,90);
 console.log('Expedition replay:',JSON.stringify({hp:s.hp,shots:s.shotSerial,incomingHits:s.damageSerial,credits:l.credits,seconds:s.clock}));
});
