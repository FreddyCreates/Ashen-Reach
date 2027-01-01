export const combineAxis=(a,b)=>Math.max(-1,Math.min(1,a+b));
export function stickVector(dx,dy,radius,deadzone=.12){
 const d=Math.hypot(dx,dy);if(!Number.isFinite(d)||radius<=0||d<=radius*deadzone)return {x:0,y:0};
 const mag=Math.min(1,(d/radius-deadzone)/(1-deadzone));return {x:dx/d*mag,y:dy/d*mag};
}
// Native touch identifiers are authoritative for fingers (including WKWebView).
// Pointer events still support mouse/pen and touch-only PointerEvent browsers.
// Movement/release is observed outside the element even if capture is refused.
export function bindContact(element,{start=()=>{},move=()=>{},end=()=>{}}={},root=globalThis.window){
 let owner=null;
 const same=(kind,id)=>owner?.kind===kind&&owner.id===id;
 const clear=()=>{
  const old=owner;owner=null;
  if(!old)return;
  end();
  if(old.kind==='pointer')try{if(element.hasPointerCapture?.(old.id))element.releasePointerCapture(old.id)}catch{}
 };
 const begin=(kind,id,point,pointerType)=>{owner={kind,id,pointerType};start(point);move(point)};
 const prevent=e=>{if(e.cancelable!==false)e.preventDefault?.()};
 element.addEventListener('pointerdown',e=>{
  if(owner||e.button!==0)return;prevent(e);
  begin('pointer',e.pointerId,e,e.pointerType);
  try{element.setPointerCapture(e.pointerId)}catch{}
 });
 root.addEventListener('pointermove',e=>{if(same('pointer',e.pointerId)){prevent(e);move(e)}},{passive:false});
 for(const type of ['pointerup','pointercancel'])root.addEventListener(type,e=>{if(same('pointer',e.pointerId)){prevent(e);clear()}},{passive:false});
 // Lost capture is not a release: global pointerup/cancel still reaches us.
 element.addEventListener('touchstart',e=>{
  if(owner?.kind==='touch'||(owner&&owner.pointerType!=='touch'))return;
  const t=e.changedTouches[0];if(!t)return;prevent(e);
  if(owner){const old=owner;owner={kind:'touch',id:t.identifier};try{if(element.hasPointerCapture?.(old.id))element.releasePointerCapture(old.id)}catch{}move(t)}
  else begin('touch',t.identifier,t,'touch');
 },{passive:false});
 const touch=(e,release)=>{
  if(owner?.kind!=='touch')return;
  const t=Array.from(e.changedTouches).find(t=>same('touch',t.identifier));if(!t)return;
  prevent(e);if(release)clear();else move(t);
 };
 root.addEventListener('touchmove',e=>touch(e,false),{passive:false});
 for(const type of ['touchend','touchcancel'])root.addEventListener(type,e=>touch(e,true),{passive:false});
 root.addEventListener('blur',clear);
 return clear;
}
export function bindStick(element,state,{centered=false,onStart=()=>{}}={},root=globalThis.window){
 let origin=null;const knob=element.querySelector('i');
 return bindContact(element,{
  start:p=>{const r=element.getBoundingClientRect();origin=centered?{x:r.left+r.width/2,y:r.top+r.height/2}:{x:p.clientX,y:p.clientY};state.active=true;element.classList.add('engaged');onStart()},
  move:p=>{const r=element.getBoundingClientRect(),radius=Math.min(r.width,r.height)*.36;Object.assign(state,stickVector(p.clientX-origin.x,p.clientY-origin.y,radius));knob.style.transform='translate('+state.x*radius+'px,'+state.y*radius+'px)'},
  end:()=>{origin=null;state.active=false;state.x=state.y=0;knob.style.transform='';element.classList.remove('engaged')}
 },root);
}
