import * as T from './three.module.js';
import {shipModel, shipDetailModel} from './fleet-models.mjs';

const cyan = 0x65efff, amber = 0xff8844;
const box = new T.BoxGeometry();
function armor(parts) {
  const mesh = new T.InstancedMesh(box, new T.MeshStandardMaterial({
    metalness: .42, roughness: .46
  }), parts.length);
  parts.forEach(([x,y,z,w,h,d,color,angle=0], i) => {
    const matrix = new T.Matrix4().makeRotationY(angle);
    matrix.scale(new T.Vector3(w,h,d)).setPosition(x,y,z);
    mesh.setMatrixAt(i,matrix);
    mesh.setColorAt(i,new T.Color(color));
  });
  return mesh;
}

function carrier(team) {
  const group = new T.Group();
  const trim = team ? 0xf89955 : 0xa6eaff;
  const parts = [];
  // Three landing strips, segmented blast shields and recessed guide lights.
  for (const lane of [-125,0,125]) {
    for (let i=0;i<16;i++) {
      const z = 96-i*14;
      parts.push([lane,-11,z,123,8,13.8,i%2 ? 0x414758 : 0x464d60]);
      for (const side of [-1,1]) {
        parts.push([lane+side*24,-6.9,z,1,.3,12,0xffc877],
          [lane+side*27,-6.8,z,1,.4,5,trim],
          [lane+side*58,-6,z,7,4,13,0x222938],
          [lane+side*58,-3.9,z,4,.3,7,trim]);
      }
    }
  }
  for (const side of [-1,1]) {
    for (let i=0;i<12;i++) {
      const z = 92-17*i;
      parts.push([side*193,9,z,16,62,16,0x242538],
        [side*184,14,z,3,44,3,0xb58c60],
        [side*182,14,z,1,32,1,trim]);
    }
  }
  group.add(armor(parts));
  return group;
}

function flagship(team) {
  const group = new T.Group();
  const plate = team ? 0xc6afa0 : 0x34394b;
  const parts = [];
  const shape = new T.Shape();
  shape.moveTo(0,167);
  for (const [x,y] of [[93,5],[84,-78],[44,-113],[-44,-113],[-84,-78],[-93,5],[0,167]]) shape.lineTo(x,y);
  for (const z of [-48,30]) {
    const hole = new T.Path();
    hole.absarc(0,-z,31,0,Math.PI*2,true);
    shape.holes.push(hole);
    for (let i=0;i<40;i++) {
      const a=i*Math.PI/20;
      parts.push([35*Math.sin(a),5,z+35*Math.cos(a),5.2,5,7,i%5 ? plate : 0xcc9555,a]);
    }
  }
  const hull = new T.Mesh(new T.ExtrudeGeometry(shape,{
    depth:16,bevelThickness:4,bevelSize:3,bevelSegments:1
  }),new T.MeshStandardMaterial({color:plate,metalness:.58,roughness:.37}));
  hull.rotation.x=-Math.PI/2;
  hull.position.y=-16;
  group.add(hull);
  for (const side of [-1,1]) {
    for (let i=0;i<28;i++) {
      const z=96-i*6;
      const x=side*Math.min(77, (z+167)*.48);
      parts.push([x,5,z,14,3,5.8,i%3 ? plate : 0x575665],
        [x,7,z,3,1,4,i%4 ? 0xdeab67 : 0xfff3db]);
    }
    for (let j=0;j<5;j++) {
      const z=30-j*24;
      parts.push([side*54,9,z,18,10,18,0x222838]);
      for (const offset of [-3,3]) parts.push([side*54+offset,14,z-10,3,3,23,0xb59976]);
    }
  }
  group.add(armor(parts));
  return group;
}

export function carrierView(canvas) {
  const renderer = new T.WebGLRenderer({canvas,antialias:false});
  const gl = renderer.getContext();
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const software = debug && /swiftshader|llvmpipe/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
  if (software) renderer.setSize(640,360,false);
  else if (navigator.hardwareConcurrency <= 4) renderer.setSize(800,450,false);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(56,16/9,.5,22000);
  const sun = new T.DirectionalLight(0xffdfbc,3.6);
  sun.position.set(-5,6,-3);
  scene.add(sun,new T.HemisphereLight(0xd5e7ff,0x718aff,1.65));
  const loader = new T.TextureLoader();
  const sky = loader.load('art/dust-lane.webp');
  sky.colorSpace = T.SRGBColorSpace;
  scene.background = sky;
  const weather = loader.load('art/weather-1.webp');
  const terrain = loader.load('art/relief-1.webp');
  weather.wrapS = weather.wrapT = terrain.wrapS = terrain.wrapT = T.RepeatWrapping;
  const ocean = new T.ShaderMaterial({
    uniforms:{clouds:{value:weather}, relief:{value:terrain}},
    vertexShader:`varying vec2 coord;
      void main(){coord=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform sampler2D clouds, relief;
      varying vec2 coord;
      void main(){
        vec2 p=coord*vec2(10.,5.);
        float h=texture2D(relief,p).r;
        float cover=texture2D(clouds,p).a+texture2D(clouds,p*3.).a*.55;
        vec3 ground=mix(vec3(.035,.12,.26),vec3(.29,.32,.34),smoothstep(.42,.55,h));
        gl_FragColor=vec4(mix(ground,vec3(.87,.91,.98),smoothstep(.05,.63,cover)),1.);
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
  const bases=[carrier(0),carrier(1)], capitals=[flagship(0),flagship(1)];
  scene.add(...bases,...capitals);
  // Distant escort formations share hull geometry and follow the match clock.
  const escorts = Array.from({length:software ? 6 : 18}, (_,i)=>{
    const ship=capitals[i%2].clone();
    ship.scale.setScalar(.15+.05*(i%6));
    ship.rotation.set(.24,i%2 ? 2.4 : -.65,.33);
    scene.add(ship);
    return ship;
  });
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
  const bolts=new T.InstancedMesh(box,new T.MeshBasicMaterial(),96);
  bolts.frustumCulled=false;
  scene.add(bolts);
  const cursor=new T.Object3D();
  const direction=new T.Vector3();
  let previous=0, lastSector;
  return function draw(g,me,now) {
    const k=1-Math.exp(-Math.min(200,now-previous)/62);
    previous=now;
    const sign=me.team ? -1 : 1;
    const origin=540*g.sector;
    const horizontal=y=>sign*(y-origin-270);
    const depth=x=>sign*(480-x);
    for(const team of [0,1]){
      bases[team].position.set(horizontal(280+origin),0,depth(team?840:120));
      capitals[team].position.set(horizontal(origin+(team?485:55)),-42,depth(team?700:260));
      capitals[team].rotation.set(.12,team===me.team?0:Math.PI,.21);
    }
    escorts.forEach((ship,i)=>{
      const drift=(120-g.time)*(i%2 ? -5 : 5);
      ship.position.set(sign*((i*389)%1500-750)+drift, (i*71)%260-67, -630-(i*137)%800);
    });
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
        }
        scene.add(obj);
        ships.set(s.id,obj);
      }
      const snap=!obj.visible || !obj.userData.ready || lastSector!==g.sector;
      obj.visible=s.hp>0;
      obj.userData.ready=true;
      direction.set(horizontal(s.y),0,depth(s.x));
      obj.position.lerp(direction,snap?1:k);
      const yaw=(me.team?Math.PI:0)-s.angle;
      obj.rotation.y+=Math.atan2(Math.sin(yaw-obj.rotation.y),Math.cos(yaw-obj.rotation.y))*(snap?1:k);
    }
    lastSector=g.sector;
    for(const [id,obj] of ships) if(!seen.has(id)){
      scene.remove(obj);
      ships.delete(id);
    }
    bolts.count=g.shots.length;
    g.shots.forEach((shot,i)=>{
      cursor.position.set(horizontal(shot.y),0,depth(shot.x));
      cursor.rotation.y=-Math.atan2(shot.dy,shot.dx);
      cursor.scale.setScalar(shot.capital?3:1.3);
      cursor.scale.z*=14;
      cursor.updateMatrix();
      bolts.setMatrixAt(i,cursor.matrix);
      bolts.setColorAt(i,new T.Color(shot.team?amber:cyan));
    });
    bolts.instanceMatrix.needsUpdate=true;
    if(bolts.instanceColor)bolts.instanceColor.needsUpdate=true;
    const pos=ships.get(me.id).position;
    camera.position.set(pos.x,23,pos.z+55);
    camera.lookAt(pos.x,4,pos.z-75);
    renderer.render(scene,camera);
  };
}
