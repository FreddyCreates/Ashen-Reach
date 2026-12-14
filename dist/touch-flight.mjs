export const combineAxis=(a,b)=>Math.max(-1,Math.min(1,a+b));
export function stickVector(dx,dy,radius,deadzone=.12){
 const d=Math.hypot(dx,dy);if(!Number.isFinite(d)||radius<=0||d<=radius*deadzone)return {x:0,y:0};
 const mag=Math.min(1,(d/radius-deadzone)/(1-deadzone));return {x:dx/d*mag,y:dy/d*mag};
}
export function bindStick(element,state){
 let id=null,origin=null;
 const knob=element.querySelector('i');
 const clear=()=>{const old=id;id=null;origin=null;state.x=state.y=0;knob.style.transform='';element.classList.remove('engaged');if(old!==null&&element.hasPointerCapture(old))element.releasePointerCapture(old)};
 const update=e=>{if(e.pointerId!==id)return;const r=element.getBoundingClientRect(),radius=Math.min(r.width,r.height)*.36;Object.assign(state,stickVector(e.clientX-origin.x,e.clientY-origin.y,radius));knob.style.transform='translate('+state.x*radius+'px,'+state.y*radius+'px)'};
 element.addEventListener('pointerdown',e=>{if(id!==null)return;e.preventDefault();id=e.pointerId;origin={x:e.clientX,y:e.clientY};element.setPointerCapture(id);element.classList.add('engaged');update(e)});
 element.addEventListener('pointermove',update);
 for(const type of ['pointerup','pointercancel','lostpointercapture'])element.addEventListener(type,e=>{if(e.pointerId===id)clear()});
 return clear;
}
