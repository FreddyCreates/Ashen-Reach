// Original procedural orbital-war assets. Bow = -Z, deck plane = XZ.
// Shared geometries and material-batched instances; no painted ship billboards.
import * as T from './three.module.js';
import {armorMaps} from './orbital-finish.mjs';
const box=new T.BoxGeometry(), ring=new T.TorusGeometry(1,.055,8,64), tube=new T.CylinderGeometry(1,1,1,24);
const metal=new T.MeshStandardMaterial({metalness:.64,roughness:.66,...armorMaps(),bumpScale:.18,normalScale:new T.Vector2(.64,.64)});
const lamps=new T.MeshBasicMaterial({toneMapped:false});
const engineGlow=new T.MeshBasicMaterial({toneMapped:false});
const outline=[[-104,38],[-110,-24],[-78,-76],[0,-156],[78,-76],[110,-24],[104,38],[69,98],[-69,98]];
const wedge=[[-95,85],[0,-150],[95,85],[48,105],[-48,105]];
export const apertureCenters=[[-49,7],[49,7]];
export const apertureRadius=31;
function inside(x,z,poly){
 let yes=false;
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  const [a,b]=poly[i],[c,d]=poly[j];
  if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)yes=!yes;
 }
 return yes;
}
function clear(x,z,margin=0){
 return apertureCenters.every(([a,b])=>Math.hypot(x-a,z-b)>apertureRadius+margin);
}
function batch(root,geo,parts,mat=metal){
 if(!parts.length)return;
 const mesh=new T.InstancedMesh(geo,mat,parts.length),dummy=new T.Object3D(),color=new T.Color();
 parts.forEach(([x,y,z,w,h,d,c,ry=0,rx=0,rz=0],i)=>{
  dummy.position.set(x,y,z);dummy.rotation.set(rx,ry,rz);dummy.scale.set(w,h,d);dummy.updateMatrix();
  mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,color.setHex(c));
 });
 mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();root.add(mesh);
 return mesh;
}
function hullShape(poly,holes){
 const shape=new T.Shape();
 poly.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));shape.closePath();
 for(const [x,z] of holes){const hole=new T.Path();hole.absarc(x,-z,apertureRadius,0,Math.PI*2,true);shape.holes.push(hole)}
 return shape;
}
function slab(root,shape,y,depth,bevel,color){
 const geo=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2,curveSegments:40});
 geo.rotateX(-Math.PI/2);geo.translate(0,y,0);
 root.add(new T.Mesh(geo,new T.MeshStandardMaterial({color,metalness:.67,roughness:.68,...armorMaps(),bumpScale:.24,normalScale:new T.Vector2(.64,.64)})));
}
export function capitalModel(team){
 const root=new T.Group(),twin=team===0,poly=twin?outline:wedge,holes=twin?apertureCenters:[];
 const hull=twin?0x30343b:0x80776b, trim=twin?0x9c7951:0xcab58c, dark=0x181c24, parts=[],lights=[],rings=[],engines=[],cores=[];
 // Low tapered armor shoulders rather than a tall extruded slab.
 slab(root,hullShape(poly,holes),-7.5,8,6.4,hull);
 // The perimeter is a layered pressure hull with external ribbing and deck windows.
 for(let j=0;j<poly.length;j++){
  const [ax,az]=poly[j],[bx,bz]=poly[(j+1)%poly.length];
  const dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz),nx=dz/length,nz=-dx/length,angle=-Math.atan2(dz,dx);
  const segments=Math.ceil(length/10);
  for(let i=0;i<segments;i++){
   const f=(i+.5)/segments,x=ax+dx*f+nx*6.7,z=az+dz*f+nz*6.7,w=length/segments;
   parts.push([x,-3.6,z,w*.94,3.8,1.5,dark,angle],
              [x,-.8,z,w*.97,.85,2.4,trim,angle],
              [x,-6.5,z,w*.8,1.25,2.1,hull,angle]);
   for(let k=0;k<3;k++){
    const off=(k-1)*w*.24;
    lights.push([x+dx/length*off+nx*.85,-3.2,z+dz/length*off+nz*.85,w*.12,.62,.22,i%3?0xffd5a4:0xa8dfff,angle]);
   }
   if(i%3===0)parts.push([x+nx*.8,-3.8,z+nz*.8,1.35,5.7,2.2,trim,angle]);
  }
 }
 // Real cut-through apertures, concentric rails, ribs and inset navigation lights.
 for(const [cx,cz] of holes){
  for(const y of [-10,8])for(const r of [33,36]){
   rings.push([cx,y,cz,r,r,r,trim,0,Math.PI/2]);
  }
  for(let i=0;i<64;i++){
   const a=i*Math.PI/32,x=cx+Math.cos(a)*36,z=cz+Math.sin(a)*36;
   parts.push([x,5,z,3.2,5,4.5,i%4?dark:trim,-a]);
   if(i%3===0)lights.push([x,8.1,z,1.2,.25,.85,i%2?0x8edfff:0xffd39c,-a]);
  }
 }
 // Nested plates stay inside the hull and outside the apertures.
 for(let z=-125;z<90;z+=9)for(let x=-98;x<100;x+=9){
  if(![[-4,-4],[-4,4],[4,-4],[4,4]].every(([a,b])=>inside(x+a,z+b,poly))||(twin&&!clear(x,z,7)))continue;
  const n=(Math.abs(x*31+z*19)%13);
  parts.push([x,7.2,z,8.4,.8+n*.19,8.2,n%5===0?trim:n%3===0?dark:hull]);
  if(n%4===0)parts.push([x,9,z,4.6,1.8,2.1,dark]);
  if(n%3===0)lights.push([x+2.5,9.2,z-2,.65,.18,1.9,n%2?0xffc782:0xcdefff]);
  // The belly is visible during fly-bys; give it a separate engineering skin.
  if(n%2===0){
   parts.push([x,-14,z,7.9,1.1,7.8,n%5===0?trim:n%3?dark:hull]);
   if(n%4===0)parts.push([x,-15,z,3.5,1.4,6.8,hull]);
   if(n%3===0)lights.push([x+2.2,-14.84,z+1.8,.85,.2,2.5,0xffbd80]);
  }
 }
 for(const s of [-1,1]){
  for(let i=0;i<8;i++){
   const z=-92+i*23,x=s*(twin?Math.min(91,Math.max(19,72+z*.18)):Math.max(13,Math.min(66,(z+150)*.31)));
   if(!inside(x,z,poly)||(twin&&!clear(x,z,12)))continue;
   parts.push([x,12,z,11,7,13,dark],[x,17,z,7,2.5,7,trim]);
   for(const dx of [-2.2,2.2])parts.push([x+dx,17,z-8,1.8,1.8,18,trim]);
  }
 }
 // Aft engine bank is actual depth-bearing geometry.
 for(const x of [-51,-34,-17,0,17,34,51]){
  engines.push([x,-4,94,7,16,7,dark,0,Math.PI/2],[x,-4,104,5.3,3,5.3,trim,0,Math.PI/2]);
  rings.push([x,-4,106,5.4,5.4,5.4,trim],[x,-4,107,4.1,4.1,4.1,dark]);
  cores.push([x,-4,107.2,3.7,.35,3.7,0x7ad5ff,0,Math.PI/2],[x,-4,107.5,2.3,.15,2.3,0xcdf6ff,0,Math.PI/2]);
  for(let i=0;i<10;i++){const a=i*Math.PI/5;
   parts.push([x+Math.cos(a)*5.2,-4+Math.sin(a)*5.2,105,.72,.9,3.9,trim,0,0,a]);
  }
 }
 batch(root,box,parts);batch(root,ring,rings);batch(root,tube,engines);batch(root,box,lights,lamps);batch(root,tube,cores,engineGlow);
 return root;
}
export function carrierModel(team){
 const root=new T.Group(),parts=[],lights=[],trim=team?0xd18f53:0x75cce8;
 for(const lane of [-125,0,125]){
  for(let i=0;i<18;i++){
   const z=112-i*14;
   parts.push([lane,-11,z,123,8,13.7,i%2?0x343a42:0x424751]);
   for(const s of [-1,1]){
    parts.push([lane+s*57,-4.9,z,6,4,13.7,0x21252d],[lane+s*26,-6.8,z,1.2,.22,12,0xb99a62]);
    lights.push([lane+s*28,-6.6,z,1,.18,5,trim],[lane+s*57,-2.7,z,2,.2,5,0xffb367]);
    for(let j=0;j<3;j++)parts.push([lane+s*(39+j*4),-6.7,z+4,3,.18,.35,0x9e927d]);
   }
   if(i%2===0)parts.push([lane,-6.85,z,1.1,.2,6,0xd0c6ad]);
   for(const side of [-1,1]){
    parts.push([lane+side*44,-7.7,z,18,2.1,5.2,0x222a32]);
    for(let j=0;j<4;j++)parts.push([lane+side*(37+j*4),-6.54,z,.75,.16,4.9,0x85807b]);
   }
  }
 }
 for(const s of [-1,1])for(let i=0;i<12;i++){
  const z=98-i*19;
  parts.push([s*195,17,z,18,52,18,0x242831],[s*181,6,z,11,26,17,0x343945],
   [s*174,19,z,3,4,18,0x7c6b50],[s*185,44,z,18,5,18,0x363b42]);
  for(let level=0;level<4;level++){
   const y=level*9+1;
   lights.push([s*168,y,z,1.2,1.2,12,level%2?trim:0xffc283]);
   parts.push([s*170,y-2,z,5,1,18,0x1b2029]);
  }
  lights.push([s*184,23,z,1,25,1.5,0xffb365]);
  // Structural buttresses, service boxes and individually inset cabin lights.
  parts.push([s*178,-3,z,18,9,13,0x42454a,0,0,s*.40],
             [s*164,4,z,7,8,11,0x222931],
             [s*165,10,z,9,2,14,0x736756]);
  for(let j=0;j<4;j++)lights.push([s*160,5,z-4.5+j*3,1,.75,1.15,0xffd3a0]);
 }
 // Rear bulkhead and catwalks frame a real open flight deck.
 for(let i=0;i<14;i++){
  const x=-175+i*27;
  parts.push([x,15,127,25,45,8,0x292e37],[x,38,119,25,3,12,0x51515a]);
  lights.push([x,29,122,16,1,1,0xffbb77]);
 }
 batch(root,box,parts);batch(root,box,lights,lamps);return root;
}
export function glowTexture(){
 const size=64,data=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const r=Math.hypot((x+.5-size/2)/(size/2),(y+.5-size/2)/(size/2)),i=4*(y*size+x);
  data[i]=data[i+1]=data[i+2]=255;data[i+3]=Math.round(255*Math.max(0,1-r)**2.6);
 }
 const t=new T.DataTexture(data,size,size);t.needsUpdate=true;return t;
}
export function mapBattlePoint(x,y,sector,team){
 const sign=team?-1:1;return [sign*(y-540*sector-270),0,sign*(480-x)];
}
export function mapBattleVelocity(dx,dy,team){const sign=team?-1:1;return [sign*dy,0,-sign*dx]}
