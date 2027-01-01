import test from 'node:test';import assert from 'node:assert/strict';import {stickVector,combineAxis} from '../dist/touch-flight.mjs';test('analog touch axes have deadzone, radial clamp and independent direction',()=>{assert.deepEqual(stickVector(2,2,40),{x:0,y:0});const a=stickVector(60,-80,40);assert.ok(Math.abs(Math.hypot(a.x,a.y)-1)<1e-12);assert.equal(a.x,.6);assert.equal(a.y,-.8);assert.equal(combineAxis(.7,.8),1);});import {bindContact,bindStick} from '../dist/touch-flight.mjs';
function eventTarget(){const listeners=new Map(),classes=new Set(),knob={style:{}};return {listeners,knob,classList:{add:x=>classes.add(x),remove:x=>classes.delete(x)},querySelector:()=>knob,getBoundingClientRect:()=>({left:10,top:20,width:100,height:100}),addEventListener(n,f){const list=listeners.get(n)||[];list.push(f);listeners.set(n,list)},emit(n,e={}){for(const f of listeners.get(n)||[])f({cancelable:true,preventDefault(){},...e})},setPointerCapture(){throw Error('WKWebView refused pointer capture')}}}
const point=(identifier,clientX,clientY)=>({identifier,clientX,clientY});
test('touch-only WebKit style events move both sticks independently and release outside controls',()=>{
 const root=eventTarget(),left=eventTarget(),right=eventTarget(),drive={},steer={};bindStick(left,drive,{centered:true},root);bindStick(right,steer,{},root);
 left.emit('touchstart',{changedTouches:[point(4,60,70)]});right.emit('touchstart',{changedTouches:[point(9,60,70)]});
 root.emit('touchmove',{changedTouches:[point(4,60,20),point(9,110,70)]});assert.equal(drive.y,-1);assert.equal(steer.x,1);
 root.emit('touchend',{changedTouches:[point(9,110,70)]});assert.equal(steer.x,0);assert.equal(drive.y,-1);root.emit('touchcancel',{changedTouches:[point(4,60,20)]});assert.equal(drive.y,0);assert.equal(drive.active,false);
});
test('pointer capture failure still moves; native touch takes over without duplicate start or early release',()=>{
 const root=eventTarget(),left=eventTarget(),drive={};let starts=0;const clear=bindStick(left,drive,{centered:true,onStart:()=>starts++},root);
 left.emit('pointerdown',{pointerId:7,button:0,pointerType:'touch',clientX:60,clientY:70});root.emit('pointermove',{pointerId:7,clientX:60,clientY:20});assert.equal(drive.y,-1);
 left.emit('touchstart',{changedTouches:[point(2,60,25)]});root.emit('pointercancel',{pointerId:7});assert.equal(drive.y,-1);assert.equal(starts,1);
 root.emit('touchend',{changedTouches:[point(99,60,20)]});assert.equal(drive.y,-1);clear();assert.equal(drive.y,0);
 root.emit('touchmove',{changedTouches:[point(2,60,20)]});assert.equal(drive.y,0);
});
test('direct hold works without pointer capture, and cancellation, blur and external release neutralize it',()=>{
 const root=eventTarget(),button=eventTarget();let held=false;bindContact(button,{start:()=>held=true,end:()=>held=false},root);
 button.emit('touchstart',{changedTouches:[point(2,40,50)]});assert.equal(held,true);root.emit('touchend',{changedTouches:[point(2,180,180)]});assert.equal(held,false);
 button.emit('pointerdown',{button:0,pointerId:4,pointerType:'mouse'});assert.equal(held,true);root.emit('pointerup',{pointerId:4});assert.equal(held,false);
 button.emit('touchstart',{changedTouches:[point(9,40,50)]});root.emit('blur');assert.equal(held,false);
});
