import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {bindStick} from '../dist/touch-flight.mjs';

const source=readFileSync(new URL('../dist/space.mjs',import.meta.url),'utf8');
const stop=source.match(/^function stop\(\)\{.*\}$/m)[0];
const handlers=source.slice(source.indexOf('const flightKeys='),source.indexOf('\nhangar();',source.indexOf('const flightKeys=')));
function harness(){
 const events={}, documentEvents={}, contactEvents={}, stickEvents={}, knob={style:{}}, stick={querySelector:()=>knob,classList:{add(){},remove(){}},addEventListener(n,f){stickEvents[n]=f},setPointerCapture(){},getBoundingClientRect(){return {left:0,top:0,width:64,height:64}}};
 const driveStick={x:0,y:0,active:false};
 const clearDrive=bindStick(stick,driveStick,{centered:true},{addEventListener(n,f){contactEvents[n]=f}});
 const mock={
   driveStick,clearDrive,clearSteer(){},clearThrottle(){},clearBrake(){},keys:new Set(),groundFireLatch:false,war:null,buttonFlightHolds:new Map(),districtOpen:false,overlay:false,bridgeCount:0,interactCount:0,
   window:{addEventListener(n,f){events[n]=f;}},
   document:{hidden:false,addEventListener(n,f){documentEvents[n]=f;}},
   audio:{resume(){},uiClick(){}},
   bridge(){mock.bridgeCount++;mock.overlay=true;mock.doStop();},
   interact(){mock.interactCount++;},g:{mode:'journey'},
   $:id=>id==='stick'?stick:null,
 };
 mock.doStop=runInNewContext(stop+'\n'+handlers+'\nstop;',mock);
 const key=(k,{selector='',...fields}={})=>{
   const e={key:k,target:{closest:group=>group.includes(selector)&&selector?{}:null},preventDefault(){this.defaultPrevented=true},...fields};
   events.keydown(e);return !!e.defaultPrevented;
 };
 return {mock,events,documentEvents,key,stickEvents,contactEvents};
}

test('menus and native controls keep ordinary Space, Enter and arrow behavior',()=>{
 const {mock,key}=harness();
 mock.overlay=true;
 for(const k of [' ','Enter','ArrowUp','w'])assert.equal(key(k,{selector:'button'}),false);
 assert.equal(mock.keys.size,0);
 mock.overlay=false;
 assert.equal(key(' ',{selector:'button'}),false);
 assert.equal(key('ArrowDown',{selector:'select'}),false);
 assert.equal(key('w',{target:{isContentEditable:true}}),false);
 assert.equal(key(' ',{ctrlKey:true}),false);
 assert.equal(mock.keys.size,0);
 assert.equal(key(' '),true);
 assert.equal(mock.keys.has(' '),true);
});

test('blur neutralizes flight without pausing or rearming on repeat',()=>{
 const {mock,key,events,stickEvents}=harness();
 key('w');
 assert.equal(mock.keys.has('w'),true);
 stickEvents.pointerdown({button:0,pointerId:1,clientX:32,clientY:0});
 assert.equal(mock.driveStick.y,-1);
 events.blur();
 assert.equal(mock.keys.size,0);
 assert.equal(mock.driveStick.y,0);
 assert.equal(mock.driveStick.active,false);
 assert.equal(mock.bridgeCount,0);
 key('w',{repeat:true});
 assert.equal(mock.keys.size,0);
 key('w');
 assert.equal(mock.keys.has('w'),true);
 events.keyup({key:'W'});
 assert.equal(mock.keys.size,0);
 key('f');key('f',{repeat:true});
 assert.equal(mock.interactCount,1);
});

test('hiding still opens the Bridge, Escape still works, touch cancel ignores old pointer',()=>{
 const {mock,key,documentEvents,stickEvents,contactEvents}=harness();
 stickEvents.pointerdown({button:0,pointerId:1,clientX:32,clientY:0});
 contactEvents.pointercancel({pointerId:2});
 assert.equal(mock.driveStick.y,-1);
 contactEvents.pointercancel({pointerId:1});
 assert.equal(mock.driveStick.y,0);
 key('w');
 mock.document.hidden=true;documentEvents.visibilitychange();
 assert.equal(mock.keys.size,0);
 assert.equal(mock.bridgeCount,1);
 mock.overlay=false;
 key('Escape');
 assert.equal(mock.bridgeCount,2);
 assert.equal(mock.keys.size,0);
});

const heldSource=source.slice(source.indexOf('const buttonFlightHolds'),source.indexOf('function stop()'));
const holdButtonSource=source.slice(source.indexOf('function holdFlightButton'),source.indexOf('function renderActions'));
function holdHarness(){
 let b;
 const mock={keys:new Set(),button(){return (b={dataset:{},setAttribute(){},setPointerCapture(){}})}};
 const {holdFlightButton,isHeld,buttonFlightHolds}=runInNewContext(
   heldSource+'\n'+holdButtonSource+'\n({holdFlightButton,isHeld,buttonFlightHolds});',mock);
 holdFlightButton('Climb','u',{});
 return {mock,button:b,isHeld,buttonFlightHolds};
}
const event=(key,extras={})=>({key,preventDefault(){this.defaultPrevented=true},...extras});
test('hold-only buttons act deliberately on Space or Enter and release on keyup or blur',()=>{
 const {button:b,isHeld}=holdHarness();
 const repeat=event(' ',{repeat:true}); b.onkeydown(repeat);
 assert.equal(repeat.defaultPrevented,true);assert.equal(isHeld('u'),false);
 const press=event(' ');b.onkeydown(press);
 assert.equal(press.defaultPrevented,true);assert.equal(isHeld('u'),true);
 b.onkeyup(event(' '));assert.equal(isHeld('u'),false);
 b.onkeydown(event('Enter'));assert.equal(isHeld('u'),true);
 b.onblur();assert.equal(isHeld('u'),false);
});
test('releasing one input does not cancel another source holding the same direction',()=>{
 const {mock,button:b,isHeld,buttonFlightHolds}=holdHarness();
 b.onpointerdown({pointerId:3,button:0});b.onkeydown(event(' '));
 b.onlostpointercapture({pointerId:8});assert.equal(isHeld('u'),true);
 b.onkeyup(event(' '));assert.equal(isHeld('u'),true);
 mock.keys.add('u');b.onpointercancel({pointerId:3});
 assert.equal(buttonFlightHolds.size,0);assert.equal(isHeld('u'),true);
 mock.keys.clear();assert.equal(isHeld('u'),false);
});

test('short ground trigger survives keyup and blur clears queued fire',()=>{
 const {mock,key,events}=harness();mock.g.mode='surface';mock.war={fireQueued:true};
 key(' ');events.keyup({key:' '});assert.equal(mock.groundFireLatch,true);
 events.blur();assert.equal(mock.groundFireLatch,false);assert.equal(mock.war.fireQueued,false);
});

test('mobile trigger dispatches immediately, deduplicates touch/pointer and queues hosted fire even after release',()=>{
 const events={},button={addEventListener(n,f){events[n]=f},setPointerCapture(){throw Error('capture unavailable')}};
 let shots=0;const ctx={keys:new Set(),g:{mode:'surface',expedition:{}},ledger:{},war:null,overlay:false,districtOpen:false,$:()=>button,audio:{resume(){}},fireGround(){shots++}};
 runInNewContext(source.slice(source.indexOf("const worldFire="),source.indexOf("const flightKeys=")),ctx);
 const e={button:0,pointerId:1,preventDefault(){}};
 button.onpointerdown(e);events.touchstart(e);button.onpointerup(e);events.touchend(e);
 assert.equal(shots,1);assert.equal(ctx.keys.has('fire'),false);
 events.touchstart(e);events.touchend(e);assert.equal(shots,2);
 ctx.war={fireQueued:false};button.onpointerdown(e);button.onpointerup(e);
 assert.equal(ctx.war.fireQueued,true);assert.equal(shots,2);
 ctx.war.fireQueued=false;ctx.overlay=true;events.touchstart(e);events.touchcancel(e);
 assert.equal(ctx.war.fireQueued,false);
});
