import {basis} from './flight-dynamics.mjs';
import * as T from './three.module.js';
import {nebulaTexture,starField} from './celestial-sky.mjs';
import {shipModel, shipDetailModel} from './fleet-models.mjs';
import {renderSize} from './render-budget.mjs';

import {capitalModel, carrierModel, glowTexture, mapBattlePoint, mapBattleVelocity} from './orbital-war-assets.mjs';

const cyan = 0x65efff, amber = 0xff8844;
export function carrierView(canvas) {
  const renderer = new T.WebGLRenderer({canvas,antialias:true});
  const gl = renderer.getContext();
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const software = debug && /swiftshader|llvmpipe/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
  const budget = {software, lowPower:(navigator.hardwareConcurrency || 8) <= 4};
  const initial = renderSize(canvas.clientWidth || 1280, canvas.clientHeight || 720, devicePixelRatio || 1, budget);
  renderer.setSize(initial.width,initial.height,false);
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.15;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(56,16/9,.5,22000);
  const sun = new T.DirectionalLight(0xffdfbc,3.6);
  sun.position.set(-5,6,-3);
  scene.add(sun,new T.HemisphereLight(0xc8d9ed,0x333a53,.85));
  const rim=new T.DirectionalLight(0x76aaff,2.4);rim.position.set(7,2,9);scene.add(rim);
  const loader = new T.TextureLoader();
  const sky = loader.load('art/dust-lane.webp');
  sky.colorSpace = T.SRGBColorSpace;
  sky.mapping=T.EquirectangularReflectionMapping;scene.background=nebulaTexture();scene.environment=sky;scene.environmentIntensity=.85;
  const stars=starField(5500,19000);scene.add(stars);
  const worldMap=loader.load('art/world-1.webp');worldMap.colorSpace=T.SRGBColorSpace;
  const weather = loader.load('art/weather-1.webp');weather.colorSpace=T.SRGBColorSpace;
  const terrain = loader.load('art/relief-1.webp');
  weather.wrapS = weather.wrapT = terrain.wrapS = terrain.wrapT = T.RepeatWrapping;
  const ocean = new T.ShaderMaterial({
    uniforms:{clouds:{value:weather}, relief:{value:terrain},worldMap:{value:worldMap},sunDirection:{value:new T.Vector3(-.5,.6,-.3).normalize()},time:{value:0}},
    vertexShader:`varying vec2 coord;varying vec3 worldNormal;
      void main(){coord=uv;worldNormal=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform sampler2D clouds,relief,worldMap;uniform vec3 sunDirection;uniform float time;
      varying vec2 coord;varying vec3 worldNormal;
      void main(){
        vec2 p=coord;float h=texture2D(relief,p).r;
        float cover=texture2D(clouds,p+vec2(time*.00018,0.)).a;
        vec3 ground=texture2D(worldMap,p).rgb;ground*=.84+h*.32;
        vec3 surface=mix(ground,vec3(.84,.89,.96),smoothstep(.02,.45,cover));
        float day=max(0.,dot(normalize(worldNormal),sunDirection));
        gl_FragColor=vec4(surface*(.10+1.08*day),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const globe = new T.Mesh(new T.SphereGeometry(8200,128,80),ocean);
  globe.rotation.z=.88;
  globe.position.set(0,-8260,-1500);
  scene.add(globe);
  const atmosphere = new T.Mesh(globe.geometry,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`varying float rim;
      void main(){vec4 p=modelViewMatrix*vec4(position,1.);
      rim=pow(1.-abs(dot(normalMatrix*normal,normalize(-p.xyz))),12.);
      gl_Position=projectionMatrix*p;}`,
    fragmentShader:`varying float rim; void main(){gl_FragColor=vec4(.23,.62,1.,rim);}`
  }));
  atmosphere.position.copy(globe.position);
  atmosphere.scale.setScalar(1.001);
  scene.add(atmosphere);
  const bases=[carrierModel(0),carrierModel(1)], capitals=[capitalModel(0),capitalModel(1)];
  scene.add(...bases,...capitals);
  const ring=new T.Mesh(new T.TorusGeometry(90,1,6,96),new T.MeshBasicMaterial());
  ring.rotation.x=Math.PI/2;
  scene.add(ring);
  const models=[0,1,2].map(id=>{
    const ship=shipModel(id);
    ship.add(shipDetailModel(id));
    ship.scale.setScalar(5);
    return ship;
  });
  const ships=new Map();
  const glow=glowTexture();
  const glowMats=[cyan,amber].map(color=>new T.SpriteMaterial({map:glow,color,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false}));
  const hitMaterial=new T.SpriteMaterial({map:glow,color:0xffaa45,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});
  const impacts=Array.from({length:32},()=>{const sprite=new T.Sprite(hitMaterial.clone());sprite.visible=false;scene.add(sprite);return {sprite,born:-Infinity};});
  let effectIndex=0;
  const hit=(position,now,killed,shield=false)=>{const e=impacts[effectIndex++%impacts.length];e.born=now;e.size=killed?40:shield?23:15;e.sprite.material.color.setHex(shield?0x67deff:0xffaa45);e.sprite.position.copy(position);e.sprite.visible=true;};
  const cameraTarget=new T.Vector3(), cameraGoal=new T.Vector3(),fw=new T.Vector3(),up=new T.Vector3(),right=new T.Vector3(),rotation=new T.Matrix4();
  const mapped=(a,sign,out)=>out.set(sign*a[1],a[2],-sign*a[0]);
  let cameraReady=false, lastTime=Infinity;
  const boltGeometry=new T.CylinderGeometry(.52,.18,1,6);
  boltGeometry.rotateX(Math.PI/2);
  const boltMaterial=new T.MeshBasicMaterial({toneMapped:false,vertexColors:true});
  const haloMaterial=new T.MeshBasicMaterial({toneMapped:false,vertexColors:true,transparent:true,opacity:.24,depthWrite:false,blending:T.AdditiveBlending});
  const bolts=new T.InstancedMesh(boltGeometry,boltMaterial,96);
  const boltHalos=new T.InstancedMesh(boltGeometry,haloMaterial,96);
  bolts.frustumCulled=boltHalos.frustumCulled=false;
  scene.add(bolts,boltHalos);
  const cursor=new T.Object3D();
  const direction=new T.Vector3();
  let previous=0, lastSector;
  const projected=new T.Vector3();
  return function draw(g,me,now,contact) {
    const k=1-Math.exp(-Math.min(200,now-previous)/62);
    previous=now;
    if(g.time>lastTime+1){for(const obj of [...ships.values(),...capitals]){delete obj.userData.hp;delete obj.userData.shieldHitsTaken;}for(const e of impacts)e.born=-Infinity;cameraReady=false;}
    lastTime=g.time;ocean.uniforms.time.value=120-g.time;
    const sign=me.team ? -1 : 1;
    const origin=540*g.sector;
    const horizontal=y=>sign*(y-origin-270);
    const depth=x=>sign*(480-x);
    for(const team of [0,1]){
      bases[team].position.set(horizontal(280+origin),0,depth(team?840:120));
      capitals[team].position.set(horizontal(origin+(team?485:55)),-42,depth(team?700:260));
      capitals[team].rotation.set(.24,team===me.team?0:Math.PI,team===me.team?.36:-.31);
      const c=g.capitals?.find(c=>c.team===team);const obj=capitals[team];
      if(c){if(obj.userData.sector===g.sector&&Number.isFinite(obj.userData.hp)&&c.hp<obj.userData.hp)hit(obj.position,now,c.hp===0);obj.userData.hp=c.hp;obj.userData.sector=g.sector;obj.visible=c.hp>0;}else{obj.visible=true;delete obj.userData.hp;}
    }
    ring.position.set(horizontal(g.relay.y),-4,0);
    ring.material.color.setHex(g.control<0 ? 0xffdc93 : g.control ? amber : cyan);
    const seen=new Set();
    for(const s of g.ships){
      seen.add(s.id);
      let obj=ships.get(s.id);
      if(!obj || obj.userData.hull!==s.hull){
        if(obj) scene.remove(obj);
        obj=models[s.hull].clone();
        obj.userData.hull=s.hull;
        const light=new T.Mesh(new T.SphereGeometry(.2,8,6),new T.MeshBasicMaterial({color:s.team?amber:cyan}));
        for(const side of [-1,1]){
          const nozzle=light.clone();
          nozzle.position.set(side*[.91,1.49,1.2][s.hull],.04,2.35);
          obj.add(nozzle);
          const halo=new T.Sprite(glowMats[s.team]);halo.position.copy(nozzle.position);halo.position.z+=.18;halo.scale.set(1.8,1.8,1);obj.add(halo);
        }
        scene.add(obj);
        ships.set(s.id,obj);
      }
      const snap=!obj.visible || !obj.userData.ready || lastSector!==g.sector;
      if(!snap && Number.isFinite(obj.userData.hp)&&s.hp<obj.userData.hp)hit(obj.position,now,s.hp===0);
      else if(!snap&&g.mode==='armada'&&Number.isFinite(obj.userData.shieldHitsTaken)&&s.shieldHitsTaken>obj.userData.shieldHitsTaken)hit(obj.position,now,false,true);
      obj.userData.shieldHitsTaken=s.shieldHitsTaken;
      obj.userData.hp=s.hp;
      obj.visible=s.hp>0;
      obj.userData.ready=true;
      direction.set(...mapBattlePoint(s.x,s.y,g.sector,me.team));
      if(g.mode==='armada')direction.y=s.z;
      obj.position.lerp(direction,snap?1:k);
      const yaw=(me.team?Math.PI:0)-s.angle;
      if(g.mode==='armada'){const b=basis(s.angle,s.pitch,s.roll);mapped(b.forward,sign,fw);mapped(b.up,sign,up);right.crossVectors(fw,up).normalize();rotation.makeBasis(right,up,fw.negate());const q=new T.Quaternion().setFromRotationMatrix(rotation);obj.quaternion.slerp(q,snap?1:k);}
      else obj.rotation.y+=Math.atan2(Math.sin(yaw-obj.rotation.y),Math.cos(yaw-obj.rotation.y))*(snap?1:k);
    }
    if(lastSector!==g.sector)cameraReady=false;
    lastSector=g.sector;
    for(const [id,obj] of ships) if(!seen.has(id)){
      scene.remove(obj);
      ships.delete(id);
    }
    bolts.count=boltHalos.count=Math.min(g.shots.length,96);
    g.shots.slice(0,bolts.count).forEach((shot,i)=>{
      cursor.position.set(horizontal(shot.y),shot.z??0,depth(shot.x));
      const [vx,,vz]=mapBattleVelocity(shot.dx,shot.dy,me.team);
      direction.set(vx,shot.dz??0,vz).normalize();cursor.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),direction);
      cursor.scale.setScalar(shot.capital?3:1.3);
      cursor.scale.z*=14;
      cursor.updateMatrix();
      bolts.setMatrixAt(i,cursor.matrix);
      bolts.setColorAt(i,new T.Color(shot.team?amber:cyan));
      cursor.scale.setScalar(shot.capital?5.6:2.6);
      cursor.scale.z*=14;
      cursor.updateMatrix();
      boltHalos.setMatrixAt(i,cursor.matrix);
      boltHalos.setColorAt(i,new T.Color(shot.team?amber:cyan));
    });
    bolts.instanceMatrix.needsUpdate=boltHalos.instanceMatrix.needsUpdate=true;
    if(bolts.instanceColor)bolts.instanceColor.needsUpdate=true;
    if(boltHalos.instanceColor)boltHalos.instanceColor.needsUpdate=true;
    for(const e of impacts){const age=(now-e.born)/650;e.sprite.visible=age>=0&&age<1;if(e.sprite.visible){e.sprite.scale.setScalar(e.size*(.35+age));e.sprite.material.opacity=(1-age)**2;}}
    const pos=ships.get(me.id)?.position;if(!pos)return;
    const width=canvas.clientWidth,height=canvas.clientHeight;
    if(width&&height){const size=renderSize(width,height,globalThis.devicePixelRatio||1,budget);if(canvas.width!==size.width||canvas.height!==size.height){renderer.setSize(size.width,size.height,false);camera.aspect=width/height;camera.fov=camera.aspect<1?76:56;camera.updateProjectionMatrix();}}
    if(g.mode==='armada'){const b=basis(me.angle,me.pitch,0);mapped(b.forward,sign,fw);mapped(b.up,sign,up);cameraGoal.copy(pos).addScaledVector(fw,-62).addScaledVector(up,17);cameraTarget.copy(pos).addScaledVector(fw,95);camera.up.copy(up);}else{cameraGoal.set(pos.x,17,pos.z+62);cameraTarget.set(pos.x,5,pos.z-95);camera.up.set(0,1,0);}
    camera.position.lerp(cameraGoal,cameraReady&&lastSector===g.sector?k:1);cameraReady=true;
    camera.lookAt(cameraTarget);stars.position.copy(camera.position);
    renderer.render(scene,camera);
    if(g.mode!=='armada'||g.stage!=='battle'||me.hp<=0)return null;
    // Project simulation-space markers using precisely the same camera,
    // orientation and sector origin as the rendered ships. Offscreen contacts
    // are described by the steering readout, never clamped to a false aim point.
    const project=point=>{
      projected.set(horizontal(point[1]),point[2],depth(point[0])).project(camera);
      if(![projected.x,projected.y,projected.z].every(Number.isFinite)||projected.z< -1||projected.z>1||Math.abs(projected.x)>.97||Math.abs(projected.y)>.97)return null;
      return [(projected.x+1)*50,(1-projected.y)*50];
    };
    const aimForward=basis(me.angle,me.pitch,me.roll).forward;
    const bore=contact?.bore??[me.x,me.y,me.z].map((v,i)=>v+aimForward[i]*160);
    return {bore:project(bore),contact:contact?project([contact.target.x,contact.target.y,contact.target.z??0]):null,lead:contact?.solution?project(contact.solution.point):null};
  };
}
