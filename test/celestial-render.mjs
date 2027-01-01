import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {armorMaps} from '../dist/orbital-finish.mjs';
import {nebulaTexture,starField} from '../dist/celestial-sky.mjs';
test('shared armor maps are finite, mipmapped, deterministic and bounded',()=>{
 const a=armorMaps();assert.equal(armorMaps(),a);
 for(const texture of Object.values(a)){assert.equal(texture.image.width,256);assert.equal(texture.image.height,256);assert.equal(texture.image.data.length,256*256*4);assert.equal(texture.generateMipmaps,true);}
 assert.equal(a.map.colorSpace,T.SRGBColorSpace);
 assert.notEqual(a.bumpMap.colorSpace,T.SRGBColorSpace);
 assert.notEqual(a.normalMap.colorSpace,T.SRGBColorSpace);
 assert.ok(new Set(a.map.image.data).size>10);
 assert.ok(new Set(a.normalMap.image.data).size>10);
});
test('nebula and resolved star catalogue are deterministic and separate',()=>{
 const t=nebulaTexture();assert.equal(nebulaTexture(),t);
 assert.equal(t.mapping,T.EquirectangularReflectionMapping);
 assert.equal(t.image.data.length,512*256*4);
 const a=starField(128,9000),b=starField(128,9000);
 for(const attr of ['position','diameter','tint']){
  assert.equal(a.geometry.attributes[attr].count,128);
  assert.deepEqual(a.geometry.attributes[attr].array,b.geometry.attributes[attr].array);
 }
 for(let i=0;i<128;i++){
  const p=new T.Vector3().fromBufferAttribute(a.geometry.attributes.position,i);
  assert.ok(Math.abs(p.length()-9000)<.001);
  assert.ok(a.geometry.attributes.diameter.getX(i)>=.75 && a.geometry.attributes.diameter.getX(i)<=2.15);
 }
});
