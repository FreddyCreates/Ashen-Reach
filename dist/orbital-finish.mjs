// Shared, deterministic metal micro-surface. No network assets or GPU-specific APIs.
// The texture is sampled with mipmaps so distant ships retain a clean silhouette.
import * as T from './three.module.js';
let cached;
export function armorMaps(){
 if(cached)return cached;
 const size=128, color=new Uint8Array(size*size*4), detail=new Uint8Array(color.length);
 const hash=(x,y)=>{let n=Math.imul(x+1,0x45d9f3b)^Math.imul(y+7,0x119de1f3);n=Math.imul(n^(n>>>16),0x45d9f3b);return (n^(n>>>16))>>>0};
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=4*(y*size+x),grain=(hash(x,y)&31)/31;
  const sx=x%32,sy=y%32, seam=sx===0||sy===0, edge=sx===1||sy===1;
  const fastener=(sx===4||sx===27)&&(sy===4||sy===27);
  const plate=(hash(x>>5,y>>5)&15);
  const c=seam?116:edge?222:fastener?174:201+plate+Math.round(grain*19);
  const h=seam?64:edge?194:fastener?225:139+Math.round(grain*14);
  color.set([c,c,c,255],i);detail.set([h,170+Math.round(grain*57),h,255],i);
 }
 const texture=(data,srgb=false)=>{
  const t=new T.DataTexture(data,size,size,T.RGBAFormat);
  t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
  t.generateMipmaps=true;if(srgb)t.colorSpace=T.SRGBColorSpace;t.needsUpdate=true;return t;
 };
 cached={map:texture(color,true),bumpMap:texture(detail),roughnessMap:texture(detail)};
 return cached;
}
