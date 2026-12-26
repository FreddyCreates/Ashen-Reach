// Star-free, spherical procedural nebula and a separate subpixel star catalogue.
// Rendering the stars as points avoids magnifying low-resolution baked stars.
import * as T from './three.module.js';
import {ImprovedNoise} from './ImprovedNoise.mjs';
let nebula;
export function nebulaTexture(){
 if(nebula)return nebula;
 const w=512,h=256,d=new Uint8Array(w*h*4),noise=new ImprovedNoise();
 for(let y=0;y<h;y++){
  const lat=(.5-(y+.5)/h)*Math.PI,sy=Math.sin(lat),r=Math.cos(lat);
  for(let x=0;x<w;x++){
   const lon=(x+.5)/w*Math.PI*2,sx=r*Math.cos(lon),sz=r*Math.sin(lon);
   const broad=noise.noise(sx*2.1+11,sy*2.1+7,sz*2.1);
   const streak=noise.noise(sx*7+2,sy*7+4,sz*7)+.32*noise.noise(sx*20,sy*20,sz*20+8);
   const vertical=.25*sx+.87*sy+.42*sz+.1*broad;
   const band=Math.exp(-vertical*vertical*25);
   const glow=band*Math.max(0,.38+broad*.8),dust=band*Math.max(0,.24+streak);
   const i=(y*w+x)*4;
   d.set([4+Math.round(glow*45+dust*19),8+Math.round(glow*25+dust*39),16+Math.round(glow*22+dust*58),255],i);
  }
 }
 nebula=new T.DataTexture(d,w,h,T.RGBAFormat);
 nebula.colorSpace=T.SRGBColorSpace;nebula.mapping=T.EquirectangularReflectionMapping;
 nebula.wrapS=T.RepeatWrapping;nebula.magFilter=T.LinearFilter;nebula.minFilter=T.LinearFilter;nebula.needsUpdate=true;
 return nebula;
}
export function starField(count=5500,radius=9000){
 const pos=[],color=[],size=[];
 for(let i=0;i<count;i++){
  const y=1-2*(i+.5)/count,r=Math.sqrt(1-y*y),a=i*2.3999632297;
  const n=(Math.imul(i+29,0x45d9f3b)>>>13)&65535,k=(n/65535)**3;
  pos.push(radius*r*Math.cos(a),radius*y,radius*r*Math.sin(a));
  const f=.32+k*.62,t=i%11;
  color.push(f*(t<3?1:.76),f*.87,f*(t<3?.66:1));
  size.push(.75+1.4*k);
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 geometry.setAttribute('tint',new T.Float32BufferAttribute(color,3));
 geometry.setAttribute('diameter',new T.Float32BufferAttribute(size,1));
 const material=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,
  vertexShader:'attribute vec3 tint;attribute float diameter;varying vec3 vTint;void main(){vTint=tint;gl_PointSize=diameter;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec3 vTint;void main(){float r=length(gl_PointCoord-vec2(.5))*2.;gl_FragColor=vec4(vTint,max(0.,1.-r*r));}'});
 return new T.Points(geometry,material);
}
