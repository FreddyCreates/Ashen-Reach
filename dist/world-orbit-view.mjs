import * as T from './three.module.js';
import {shipModel,shipDetailModel} from './fleet-models.mjs';
import {capitalModel,glowTexture} from './orbital-war-assets.mjs';
import {encounterRange} from './world-encounter.mjs';
let view=null,failed=false;
const tmp=new T.Vector3(),up=new T.Vector3(),dir=new T.Vector3(),nose=new T.Vector3(0,0,-1),boltAxis=new T.Vector3(0,0,1);
function init(){
 const canvas=document.createElement('canvas');canvas.className='navigation-display world-orbit';canvas.setAttribute('aria-label','Open-world orbital flight');document.body.prepend(canvas);
 let gl;try{gl=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});}catch{canvas.remove();failed=true;return null}
 gl.autoClear=false;gl.toneMapping=T.ACESFilmicToneMapping;gl.toneMappingExposure=1.15;
 const sky=new T.Scene(),local=new T.Scene(),camera=new T.PerspectiveCamera(62,1,.1,12000),loader=new T.TextureLoader();
 sky.background=new T.Color(0x050913);
 const load=name=>{const t=loader.load('./art/'+name+'.webp');t.colorSpace=T.SRGBColorSpace;return t};
 const light=new T.DirectionalLight(0xffe5c6,3.1);light.position.set(-3,5,4);sky.add(light,new T.HemisphereLight(0x95b9ef,0x101724,.65));
 const sun=new T.DirectionalLight(0xffe8cc,3);sun.position.set(-4,6,5);const rim=new T.DirectionalLight(0x74b7ff,2.2);rim.position.set(6,2,-5);local.add(sun,rim,new T.HemisphereLight(0xb2d0e7,0x333c4d,1.2));
 const env=load('dust-lane');env.mapping=T.EquirectangularReflectionMapping;local.environment=env;local.environmentIntensity=.65;
 const pos=[],col=[];for(let i=0;i<1600;i++){const y=1-2*(i+.5)/1600,r=Math.sqrt(1-y*y),a=i*2.399963;pos.push(r*Math.cos(a)*8000,y*8000,r*Math.sin(a)*8000);const k=.42+(i%13)/25;col.push(k*.85,k*.93,k)}
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('color',new T.Float32BufferAttribute(col,3));const stars=new T.Points(geo,new T.PointsMaterial({size:1.4,sizeAttenuation:false,vertexColors:true}));sky.add(stars);
 const sphere=new T.SphereGeometry(1,64,40);
 const planets=Array.from({length:4},(_,i)=>{
  const group=new T.Group();const ground=new T.Mesh(sphere,new T.MeshStandardMaterial({map:load('world-'+i),roughness:.96,metalness:0}));
  const clouds=new T.Mesh(sphere,new T.MeshStandardMaterial({map:load('weather-'+i),transparent:true,opacity:.7,depthWrite:false,roughness:1}));clouds.scale.setScalar(1.012);
  const atmo=new T.Mesh(sphere,new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.BackSide,blending:T.AdditiveBlending,uniforms:{tint:{value:new T.Color([0xe1a776,0x55bdff,0xc0a2e8,0x64d5cc][i])}},vertexShader:'varying vec3 n; varying vec3 e; void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);e=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',fragmentShader:'varying vec3 n; varying vec3 e;uniform vec3 tint;void main(){float a=pow(1.-abs(dot(normalize(n),normalize(e))),2.8);gl_FragColor=vec4(tint,a*.8);}'}));atmo.scale.setScalar(1.035);group.add(ground,clouds,atmo);sky.add(group);return group
 });
 const player=new T.Group();local.add(player);
 const models=new Map(),boltGeo=new T.BoxGeometry(.35,.35,8),boltMats=[new T.MeshBasicMaterial({color:0x7edcff}),new T.MeshBasicMaterial({color:0xffa34e})];
 const bolts=Array.from({length:180},()=>{const m=new T.Mesh(boltGeo,boltMats[0]);m.visible=false;local.add(m);return m});
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();failed=true;canvas.hidden=true;});
 return {canvas,gl,sky,local,camera,stars,planets,player,models,bolts,boltMats,hull:-1,ratio:0,w:0,h:0};
}
function project(v,s,out){return out.set(v.dot(s.right),v.dot(up),-v.dot(s.forward))}
let glow;
function hull(id,detail=true){
 const g=new T.Group();g.add(shipModel(id));if(detail)g.add(shipDetailModel(id));
 glow??=glowTexture();for(const x of [-.9,.9]){const halo=new T.Sprite(new T.SpriteMaterial({map:glow,color:0x77dbff,blending:T.AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false}));halo.position.set(x,0,2.65);halo.scale.set(1.35,1.35,1);g.add(halo)}return g
}
export function drawWorldOrbit(s,g,now,cockpit=false){
 if(!s||s.alt<85000||failed||new URLSearchParams(location.search).get('renderer')==='software'){if(view)view.canvas.hidden=true;return false;}
 if(!view)view=init();if(!view)return false;
 const {canvas,gl,sky,local,camera,stars,planets,player,models,bolts,boltMats}=view;canvas.hidden=false;
 const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight),ratio=Math.min(devicePixelRatio||1,1.5,Math.sqrt(1800000/(w*h)));
 if(view.w!==w||view.h!==h||view.ratio!==ratio){view.w=w;view.h=h;view.ratio=ratio;gl.setPixelRatio(ratio);gl.setSize(w,h,false);camera.aspect=w/h;camera.fov=w<h?72:60;camera.updateProjectionMatrix()}
 up.copy(s.right).cross(s.forward).normalize();
 const matrix=new T.Matrix4().makeBasis(s.right,up,s.forward.clone().negate());stars.quaternion.setFromRotationMatrix(matrix).invert();
 for(const [i,b] of s.system.entries()){
  const obj=planets[i];tmp.copy(b.center).sub(s.p);const dist=tmp.length();project(tmp,s,obj.position).multiplyScalar(2800/Math.max(1,dist));obj.scale.setScalar(2800*b.r/Math.max(1,dist));obj.children[0].rotation.y=now*.000008+i;obj.children[1].rotation.y=now*.000011+i;
 }
 if(view.hull!==g.ship){player.clear();player.add(hull(g.ship));view.hull=g.ship}
 player.visible=!cockpit;player.position.set(0,-1.5,-7.8);player.rotation.z=(g.bank||0)*-.22;player.scale.setScalar(.85);
 const e=s.encounter,active=encounterRange(e,s)<14000;
 for(const m of models.values())m.visible=false;
 if(active){
  const offset=e.origin.clone().sub(s.p);
  for(const u of e.units){let m=models.get(u.id);if(!m){m=u.capital?capitalModel(u.team):hull(u.hull,false);if(!u.capital)m.scale.setScalar(2.5);models.set(u.id,m);local.add(m)}
   m.visible=u.hp>0;if(!m.visible)continue;project(tmp.copy(offset).add(u.p),s,m.position);project(u.dir,s,dir).normalize();m.quaternion.setFromUnitVectors(nose,dir);
  }
  bolts.forEach((m,i)=>{const b=e.shots[i];m.visible=!!b;if(b){m.material=boltMats[b.team];project(tmp.copy(offset).add(b.p),s,m.position);project(b.v,s,dir).normalize();m.quaternion.setFromUnitVectors(boltAxis,dir);}});
 }else for(const m of bolts)m.visible=false;
 try{gl.clear();gl.render(sky,camera);gl.clearDepth();gl.render(local,camera);}catch(error){console.warn('Orbital renderer fallback',error);failed=true;canvas.hidden=true;return false}
 return true;
}
