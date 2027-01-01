import * as T from './three.module.js';
import {renderSize} from './render-budget.mjs';
import {BRIDGE_CONSOLE} from './carrier-interior.mjs';

let view=null,failed=false;
const mobile=()=>matchMedia('(any-pointer:coarse)').matches||navigator.maxTouchPoints>0;
const box=(root,geo,material,x,y,z,w,h,d)=>{const m=new T.Mesh(geo,material);m.position.set(x,y,z);m.scale.set(w,h,d);root.add(m);return m};

function init(){
  const canvas=document.createElement('canvas');
  canvas.className='navigation-display carrier-interior-view';
  canvas.setAttribute('aria-label','Carrier interior bridge');
  canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:0;pointer-events:none';
  document.body.prepend(canvas);
  let renderer;
  try{renderer=new T.WebGLRenderer({canvas,antialias:!mobile(),alpha:false,powerPreference:'high-performance'});}
  catch{canvas.remove();failed=true;return null}
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;
  const scene=new T.Scene();scene.background=new T.Color(0x040a11);scene.fog=new T.Fog(0x040a11,18,70);
  const camera=new T.PerspectiveCamera(68,1,.05,90),root=new T.Group();scene.add(root);
  scene.add(new T.HemisphereLight(0xa9d8e7,0x13151f,1.25));
  const amber=new T.PointLight(0xffa35c,2.4,20);amber.position.set(0,3,-22);scene.add(amber);
  const cyan=new T.PointLight(0x5edfff,1.8,18);cyan.position.set(0,2,5);scene.add(cyan);
  const steel=new T.MeshStandardMaterial({color:0x303943,metalness:.72,roughness:.42});
  const dark=new T.MeshStandardMaterial({color:0x121a22,metalness:.55,roughness:.56});
  const trim=new T.MeshStandardMaterial({color:0xa77b50,metalness:.74,roughness:.3});
  const floor=new T.MeshStandardMaterial({color:0x202a33,metalness:.78,roughness:.5});
  const glass=new T.MeshStandardMaterial({color:0x071a27,emissive:0x062b3b,emissiveIntensity:1.5,metalness:.25,roughness:.22});
  const glow=new T.MeshBasicMaterial({color:0x62e5f4});
  const geo=new T.BoxGeometry(1,1,1);
  box(root,geo,floor,0,-2.1,-10,14,0.35,40);
  box(root,geo,dark,-7.2,2,-10,.35,8,40);box(root,geo,dark,7.2,2,-10,.35,8,40);
  box(root,geo,dark,0,6,-10,14,.35,40);
  for(let z=7;z>=-27;z-=4){box(root,geo,trim,-6.8,3,z,.28,6.3,.22);box(root,geo,trim,6.8,3,z,.28,6.3,.22);box(root,geo,trim,0,-1.82,z,12.8,.08,.18)}
  // A sealed forward viewport gives the bridge a readable destination without
  // replacing the interior with a flat overlay.
  box(root,geo,glass,0,2.1,-29,9.2,4.4,.22);
  for(const x of [-4.1,4.1])box(root,geo,trim,x,2.1,-28.75,.18,4.8,.4);
  for(const y of [0,4.2])box(root,geo,trim,0,y,-28.75,9.2,.18,.4);
  box(root,geo,dark,0,0.15,-24,6.4,1.25,2.2);box(root,geo,trim,0,.85,-24,6.7,.16,2.35);
  for(const x of [-2.4,-.8,.8,2.4]){box(root,geo,glass,x,1.12,-25.15,1.05,.72,.08);box(root,geo,glow,x,1.12,-25.2,.72,.025,.04)}
  // Holographic route lines and a physical hatch ring.
  box(root,geo,trim,0,2,7.65,5.6,4.7,.22);box(root,geo,glow,0,2,7.48,4.1,2.9,.04);
  const starGeo=new T.BufferGeometry(),positions=[];for(let i=0;i<260;i++){const a=i*2.399963;positions.push(Math.cos(a)*(2+(i%9)*.65),-1+(i%13)*.43,-28.5)}starGeo.setAttribute('position',new T.Float32BufferAttribute(positions,3));root.add(new T.Points(starGeo,new T.PointsMaterial({color:0x9de8ff,size:.045,sizeAttenuation:false})));
  return {canvas,renderer,scene,camera,root,w:0,h:0,ratio:0,last:-Infinity};
}

export function drawCarrierInterior(player,now){
  if(!player||failed){if(view)view.canvas.hidden=true;return false;}
  if(!view)view=init();if(!view)return false;
  const {canvas,renderer,scene,camera}=view;canvas.hidden=false;
  const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight),size=renderSize(w,h,devicePixelRatio||1,{lowPower:mobile()});
  if(view.w!==w||view.h!==h||view.ratio!==size.ratio){view.w=w;view.h=h;view.ratio=size.ratio;renderer.setPixelRatio(1);renderer.setSize(size.width,size.height,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
  camera.position.set(player.x,1.25,player.z);
  camera.lookAt(player.x+Math.sin(player.yaw)*12,1.25,player.z-Math.cos(player.yaw)*12);
  if(now-view.last>25){view.last=now;renderer.render(scene,camera)}
  return true;
}
