import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../dist/space.mjs',import.meta.url),'utf8');
const stop=source.match(/^function stop\(\)\{.*\}$/m)[0];
const handlers=source.slice(source.indexOf('const flightKeys='),source.indexOf('\nhangar();',source.indexOf('const flightKeys=')));
function harness(){
 const events={}, documentEvents={}, stick={firstElementChild:{style:{}},setPointerCapture(){},getBoundingClientRect(){return {left:0,top:0,width:64,height:64}}};
 const mock={
   keys:new Set(),axis:[0,0],finger:null,districtOpen:false,overlay:false,bridgeCount:0,interactCount:0,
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
 return {mock,events,documentEvents,key,stick};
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
 const {mock,key,events,stick}=harness();
 key('w');
 assert.equal(mock.keys.has('w'),true);
 stick.onpointerdown({pointerId:1,clientX:32,clientY:0});
 assert.equal(mock.axis[1],-1);
 events.blur();
 assert.equal(mock.keys.size,0);
 assert.equal(mock.axis[1],0);
 assert.equal(mock.finger,null);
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
 const {mock,key,documentEvents,stick}=harness();
 stick.onpointerdown({pointerId:1,clientX:32,clientY:0});
 stick.onlostpointercapture({pointerId:2});
 assert.equal(mock.axis[1],-1);
 stick.onpointercancel({pointerId:1});
 assert.equal(mock.axis[1],0);
 key('w');
 mock.document.hidden=true;documentEvents.visibilitychange();
 assert.equal(mock.keys.size,0);
 assert.equal(mock.bridgeCount,1);
 mock.overlay=false;
 key('Escape');
 assert.equal(mock.bridgeCount,2);
 assert.equal(mock.keys.size,0);
});
