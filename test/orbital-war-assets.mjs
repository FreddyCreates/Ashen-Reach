import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {capitalModel,carrierModel,apertureCenters,mapBattlePoint,mapBattleVelocity,glowTexture} from '../dist/orbital-war-assets.mjs';
test('capital apertures are actual openings through the hull',()=>{
 const model=capitalModel(0);model.updateMatrixWorld(true);
 for(const [x,z] of apertureCenters){
  const ray=new T.Raycaster(new T.Vector3(x,100,z),new T.Vector3(0,-1,0));
  assert.equal(ray.intersectObject(model,true).length,0);
 }
 const solid=new T.Raycaster(new T.Vector3(0,100,-60),new T.Vector3(0,-1,0));
 assert.ok(solid.intersectObject(model,true).length);
});
test('fleet assets batch dense geometry and remain finite',()=>{
 for(const model of [capitalModel(0),capitalModel(1),carrierModel(0),carrierModel(1)]){
  const bounds=new T.Box3().setFromObject(model);
  assert.ok(bounds.min.toArray().concat(bounds.max.toArray()).every(Number.isFinite));
  assert.ok(model.children.length<=6);
  assert.ok(model.children.filter(m=>m.isInstancedMesh).reduce((sum,m)=>sum+m.count,0)>200);
 }
 const glow=glowTexture();assert.equal(glow.image.data.length,64*64*4);
 assert.equal(glow.image.data[3],0);
});
test('battle frame keeps movement, projectiles and both teams aligned',()=>{
 for(const team of [0,1]){
  const a=mapBattlePoint(280,860,1,team),b=mapBattlePoint(310,840,1,team);
  const v=mapBattleVelocity(30,-20,team);
  assert.deepEqual(b.map((x,i)=>x-a[i]),v);
  assert.ok(mapBattleVelocity(team?-1:1,0,team)[2]<0);
 }
});
test('tapered capital skin includes visible side and belly details without excessive draw calls',()=>{
 for(const team of [0,1]){
  const model=capitalModel(team),batches=model.children.filter(m=>m.isInstancedMesh);
  assert.ok(batches.length>=5&&model.children.length<=6);
  assert.ok(batches.some(m=>m.material.map?.isDataTexture&&m.material.bumpMap?.isDataTexture));
  const bounds=new T.Box3().setFromObject(model);
  assert.ok(bounds.min.y < -14 && bounds.max.y > 15);
 }
});
