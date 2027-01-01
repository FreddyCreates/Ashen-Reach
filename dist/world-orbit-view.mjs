import * as T from './three.module.js';
import {shipModel,shipDetailModel} from './fleet-models.mjs';
import {capitalModel,carrierModel,glowTexture} from './orbital-war-assets.mjs';
import {tenderFor} from './carrier-docking.mjs';
import {encounterRange} from './world-encounter.mjs';
import {nebulaTexture,starField} from './celestial-sky.mjs';
import {renderSize} from './render-budget.mjs';
let view=null,failed=false;
const mobile=()=>matchMedia('(any-pointer:coarse)').matches||navigator.maxTouchPoints>0;
const tmp=new T.Vector3(),up=new T.Vector3(),dir=new T.Vector3(),nose=new T.Vector3(0,0,-1);
const starDirection=new T.Vector3(-.72,.54,.44).normalize(),frame=new T.Matrix4(),inverseFrame=new T.Matrix4(),back=new T.Vector3();
function init(){
 const canvas=document.createElement('canvas');canvas.className='navigation-display world-orbit';canvas.setAttribute('aria-label','Open-world orbital flight');document.body.prepend(canvas);
 let gl;try{gl=new T.WebGLRenderer({canvas,antialias:!mobile(),powerPreference:'high-performance'});}catch{canvas.remove();failed=true;return null}
 gl.autoClear=false;gl.toneMapping=T.ACESFilmicToneMapping;gl.toneMappingExposure=1.15;
 const sky=new T.Scene(),local=new T.Scene(),camera=new T.PerspectiveCamera(62,1,.1,12000),loader=new T.TextureLoader();
 sky.background=new T.Color(0x050913);local.fog=new T.FogExp2(0x101c2c,.00010);
 const load=(name,linear=false)=>{const t=loader.load('./art/'+name+'.webp');if(!linear)t.colorSpace=T.SRGBColorSpace;return t};
 const light=new T.DirectionalLight(0xffe8ce,3.25);light.position.copy(starDirection);sky.add(light,new T.HemisphereLight(0x7289ac,0x101724,.28));
 const sun=new T.DirectionalLight(0xffe4c0,3.6);sun.position.copy(starDirection);const rim=new T.DirectionalLight(0x74b7ff,1.5);rim.position.set(6,2,-5);local.add(sun,rim,new T.HemisphereLight(0xb2d0e7,0x333c4d,.86));
 const env=load('dust-lane');env.mapping=T.EquirectangularReflectionMapping;sky.background=nebulaTexture();sky.backgroundIntensity=1;local.environment=env;local.environmentIntensity=1.1;
 const stars=starField(mobile()?3000:5500);sky.add(stars);
 const sphere=new T.SphereGeometry(1,mobile()?72:112,mobile()?48:72);
 const planets=Array.from({length:4},(_,i)=>{
  const group=new T.Group();const ground=new T.Mesh(sphere,new T.MeshStandardMaterial({map:load('world-'+i),bumpMap:load('relief-'+i,true),bumpScale:.035,roughness:.87,metalness:0}));
  const clouds=new T.Mesh(sphere,new T.MeshStandardMaterial({map:load('weather-'+i),transparent:true,opacity:.78,depthWrite:false,roughness:1}));clouds.scale.setScalar(1.012);
  const atmo=new T.Mesh(sphere,new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.FrontSide,blending:T.AdditiveBlending,
   uniforms:{tint:{value:new T.Color([0xf5b077,0x63bbff,0xc0a2e8,0x64d5cc][i])},sun:{value:new T.Vector3()}},
   vertexShader:'varying vec3 n; varying vec3 e; void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);e=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
   fragmentShader:`varying vec3 n; varying vec3 e;uniform vec3 tint,sun;void main(){
     vec3 N=normalize(n);float rim=pow(1.-max(0.,dot(N,normalize(e))),4.);
     float day=smoothstep(-.16,.36,dot(N,normalize(sun)));
     gl_FragColor=vec4(tint,rim*(.16+.84*day));
     #include <colorspace_fragment>
   }`}));
  atmo.scale.setScalar(1.024);group.add(ground,clouds,atmo);sky.add(group);return group
 });
 const player=new T.Group(),tender=new T.Group();local.add(player,tender);
 // A small parallax field; grains follow actual camera-relative displacement.
 // This is a visibility effect, not fictitious movement of distant stars.
 const dustGeo=new T.BufferGeometry(),dustPos=new Float32Array(180*6);
 dustGeo.setAttribute('position',new T.BufferAttribute(dustPos,3));
 const dust=new T.LineSegments(dustGeo,new T.LineBasicMaterial({color:0x91cde9,transparent:true,opacity:0,depthWrite:false,toneMapped:false}));
 dust.frustumCulled=false;local.add(dust);
 const models=new Map(),boltGeo=new T.CylinderGeometry(.52,.18,1,6);boltGeo.rotateX(Math.PI/2);
 const boltMats=[new T.MeshBasicMaterial({color:0xa2edff,toneMapped:false}),new T.MeshBasicMaterial({color:0xffbb70,toneMapped:false})];
 const bolts=Array.from({length:180},()=>{const m=new T.Mesh(boltGeo,boltMats[0]);m.visible=false;local.add(m);return m});
 const flare=glowTexture(),impacts=Array.from({length:24},()=>{const sprite=new T.Sprite(new T.SpriteMaterial({map:flare,color:0xffbb67,transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));sprite.visible=false;local.add(sprite);return{sprite,born:-Infinity,size:1};});
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();failed=true;canvas.hidden=true;});
 const rendererName=gl.getContext().getExtension('WEBGL_debug_renderer_info');
 return {canvas,gl,sky,local,camera,stars,planets,player,tender,tenderTeam:-1,dust,dustPos,models,bolts,boltMats,impacts,light,sun,impactIndex:0,encounter:null,hull:-1,ratio:0,w:0,h:0,budget:{software:/swiftshader|llvmpipe/i.test(String(rendererName&&gl.getContext().getParameter(rendererName.UNMASKED_RENDERER_WEBGL)||'')),lowPower:mobile()||(navigator.hardwareConcurrency||8)<=4}};
}
function project(v,s,out){return out.set(v.dot(s.right),v.dot(up),-v.dot(s.forward))}
let glow;
function hull(id,detail=true,team=0){
 const g=new T.Group();g.add(shipModel(id));if(detail)g.add(shipDetailModel(id));
 glow??=glowTexture();for(const x of [-[.91,1.49,1.2][id],[.91,1.49,1.2][id]]){const halo=new T.Sprite(new T.SpriteMaterial({map:glow,color:team?0xffa45d:0x77dbff,blending:T.AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false}));halo.position.set(x,0,2.65);halo.scale.set(1.35,1.35,1);g.add(halo)}return g
}
export function drawWorldOrbit(s,g,now,cockpit=false){
 if(!s||s.alt<85000||failed||new URLSearchParams(location.search).get('renderer')==='software'){if(view)view.canvas.hidden=true;return false;}
 if(!view){try{view=init()}catch(error){console.warn('Orbital initialization fallback',error);failed=true;document.querySelector('.world-orbit')?.remove();return false}}if(!view)return false;
 const {canvas,gl,sky,local,camera,stars,planets,player,tender,dust,dustPos,models,bolts,boltMats}=view;canvas.hidden=false;
 const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight),size=renderSize(w,h,devicePixelRatio||1,view.budget),ratio=size.ratio;
 if(view.w!==w||view.h!==h||view.ratio!==ratio){view.w=w;view.h=h;view.ratio=ratio;gl.setPixelRatio(1);gl.setSize(size.width,size.height,false);camera.aspect=w/h;camera.fov=w<h?72:60;camera.updateProjectionMatrix()}
 up.copy(s.right).cross(s.forward).normalize();
 frame.makeBasis(s.right,up,back.copy(s.forward).negate());inverseFrame.copy(frame).invert();
 stars.quaternion.setFromRotationMatrix(inverseFrame);sky.backgroundRotation.setFromRotationMatrix(inverseFrame);
 project(starDirection,s,view.light.position);view.sun.position.copy(view.light.position);
 for(const [i,b] of s.system.entries()){
  const obj=planets[i];tmp.copy(b.center).sub(s.p);const dist=tmp.length();project(tmp,s,obj.position).multiplyScalar(2800/Math.max(1,dist));obj.scale.setScalar(2800*b.r/Math.max(1,dist));obj.quaternion.copy(stars.quaternion);obj.children[2].material.uniforms.sun.value.copy(view.light.position);obj.children[0].rotation.y=now*.000008+i;obj.children[1].rotation.y=now*.000011+i;
 }
 if(view.hull!==g.ship||view.playerTeam!==(s.team??0)){player.clear();player.add(hull(g.ship,true,s.team??0));view.hull=g.ship;view.playerTeam=s.team??0}
 const wDeck=g.mode==='carrier',team=s.team??0,t=tenderFor(s.body,team);
 const tenderDistance=s.p.distanceTo(t.center);
 if(view.tenderTeam!==team){tender.clear();tender.add(carrierModel(team));view.tenderTeam=team}
 tender.visible=tenderDistance<10000||wDeck;
 project(tmp.copy(t.center).sub(s.p),s,tender.position);tender.quaternion.setFromRotationMatrix(inverseFrame);
 player.visible=wDeck||!cockpit;
 if(wDeck){project(tmp.copy(g.carrierWalk.park).sub(s.p),s,player.position);player.quaternion.setFromRotationMatrix(inverseFrame);player.scale.setScalar(1)}
 else{player.position.set(0,-1.62,-9.5);player.rotation.set(.16,0,(g.bank||0)*-.22);player.scale.setScalar(.85)}
 const speed=s.v.length(),grainSize=180,mod=x=>((x%grainSize)+grainSize)%grainSize;
 dust.visible=!wDeck&&speed>20;dust.material.opacity=Math.min(.58,Math.log10(1+speed/20)*.18);
 if(dust.visible){
  const length=Math.min(25,Math.log10(1+speed/30)*6),velocity=s.v.clone().normalize().multiplyScalar(length);
  for(let i=0;i<180;i++){const k=i*6;
   tmp.set(mod(i*71.91-s.p.x)-90,mod(i*37.27-s.p.y)-90,mod(i*13.41-s.p.z)-90);
   project(tmp,s,dir);dustPos.set([dir.x,dir.y,dir.z],k);tmp.sub(velocity);project(tmp,s,dir);dustPos.set([dir.x,dir.y,dir.z],k+3);
  }dust.geometry.attributes.position.needsUpdate=true;
 }
 const e=s.encounter,active=!wDeck&&encounterRange(e,s)<14000;
 if(view.encounter!==e){for(const m of models.values())delete m.userData.hp;view.encounter=e;for(const i of view.impacts)i.born=-Infinity;}
 for(const m of models.values())m.visible=false;
 if(active){
  const offset=e.origin.clone().sub(s.p);
  for(const u of e.units){let m=models.get(u.id);if(!m){m=u.capital?capitalModel(u.team):hull(u.hull,false,u.team);if(!u.capital)m.scale.setScalar(2.5);models.set(u.id,m);local.add(m)}
   project(tmp.copy(offset).add(u.p),s,m.position);
   if(Number.isFinite(m.userData.hp)&&u.hp<m.userData.hp){
    const fx=view.impacts[view.impactIndex++%view.impacts.length];fx.born=now;fx.size=u.hp===0?(u.capital?110:18):(u.capital?24:6);fx.world=u.p.clone();
   }
   m.userData.hp=u.hp;m.visible=u.hp>0;if(!m.visible)continue;
   project(u.dir,s,dir).normalize();m.quaternion.setFromUnitVectors(nose,dir);
   if(u.capital)m.rotateZ(u.team?-.73:.84);

  }
  bolts.forEach((m,i)=>{const b=e.shots[i];m.visible=!!b;if(b){m.material=boltMats[b.team];project(tmp.copy(offset).add(b.p),s,m.position);project(b.v,s,dir).normalize();m.quaternion.setFromUnitVectors(nose,dir);m.scale.set(b.capital?5.6:2.6,b.capital?5.6:2.6,b.capital?39:18);}});
   for(const fx of view.impacts){const age=(now-fx.born)/680;fx.sprite.visible=age>=0&&age<1;if(fx.sprite.visible){project(tmp.copy(offset).add(fx.world),s,fx.sprite.position);fx.sprite.scale.setScalar(fx.size*(.45+age));fx.sprite.material.opacity=(1-age)**2;}}
 }else{for(const m of bolts)m.visible=false;for(const fx of view.impacts)fx.sprite.visible=false;}
 try{gl.clear();gl.render(sky,camera);gl.clearDepth();gl.render(local,camera);}catch(error){console.warn('Orbital renderer fallback',error);failed=true;canvas.hidden=true;return false}
 return true;
}
