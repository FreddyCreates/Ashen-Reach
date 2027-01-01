import {warFrame} from './warfront-geography.mjs';
const KEY='ashen.war.session.v1';
export class WarClient{
 constructor(){this.token=null;this.snapshot=null;this.busy=false;this.active=false;this.next=0;this.pending=null;this.notice='';this.failure=false;this.traceSeen=new Map();this.fireQueued=false}
 async request(path,method='GET',data){
  const headers={};if(this.token)headers.Authorization='Bearer '+this.token;if(data)headers['Content-Type']='application/json';
  const response=await fetch('/api/war/'+path,{method,headers,body:data?JSON.stringify(data):undefined,cache:'no-store',signal:AbortSignal.timeout(5000)});
  const result=await response.json();if(result.self)this.snapshot=result;
  if(!response.ok){const error=Error(result.error||'Network request rejected');error.status=response.status;throw error}return result;
 }
 async connect(faction){
  if(location.protocol!=='http:'&&location.protocol!=='https:')throw Error('Launch the network server, not the offline HTML file.');
  // HttpOnly cookies keep the durable identity available across tabs without exposing a credential to script.
  try{await this.request('state');this.active=true;return}catch(error){if(error.status!==401)throw error}
  try{this.token=sessionStorage.getItem(KEY)}catch{}
  if(this.token){
   try{await this.request('resume','POST');this.token=null;try{sessionStorage.removeItem(KEY)}catch{};this.active=true;return}
   catch(error){if(error.status!==401)throw error;this.token=null}
  }
  if(!faction)throw Error('No saved character in this browser. Choose a faction to enlist.');
  await this.request('join','POST',{faction});
  this.active=true;
 }
 makeSurface(){const p=this.snapshot.self;return {frame:warFrame,x:p.x,z:p.z,yaw:p.yaw,hp:p.hp,clock:0,traces:[],sites:[],ship:{x:0,z:0},online:true,remote:this.snapshot,name:'Aurelia / Relay Crown'}}
 enqueue(type,extra={}){if(!this.pending)this.pending={type,...extra}}
 step(s,input,now,dt){
  if(!this.active)return;s.clock+=dt;if(input.cancelFire)this.fireQueued=false;else if(input.fire)this.fireQueued=true;
  if(this.snapshot){const p=this.snapshot.self;s.remote=this.snapshot;s.hp=p.hp;
   if(s.shotSerial!==undefined&&(p.shotSerial||0)!==s.shotSerial){s.recoil=.14;s.hitFlash=(p.lastShotResult==='Hit'||p.lastShotResult==='Defeated') ? .18 : 0;}
   if(s.damageSerial!==undefined&&(p.damageSerial||0)!==s.damageSerial)s.damageFlash=.3;
   s.shotSerial=p.shotSerial||0;s.damageSerial=p.damageSerial||0;
   s.traces=(s.traces||[]).filter(t=>t.expires>s.clock);
   for(const actor of [p,...this.snapshot.players]){
    const t=actor.lastTrace;if(!t||this.snapshot.serverTime-t.at>500||this.traceSeen.get(actor.id)===t.serial)continue;
    this.traceSeen.set(actor.id,t.serial);s.traces.push({...t,enemy:actor.faction!==p.faction,expires:s.clock+.15});
   }
   if(s.traces.length>24)s.traces.splice(0,s.traces.length-24);

   s.recoil=Math.max(0,(s.recoil||0)-dt);s.hitFlash=Math.max(0,(s.hitFlash||0)-dt);s.damageFlash=Math.max(0,(s.damageFlash||0)-dt);
   const k=1-Math.exp(-dt*18);s.x+=(p.x-s.x)*k;s.z+=(p.z-s.z)*k;s.yaw+=Math.atan2(Math.sin(p.yaw-s.yaw),Math.cos(p.yaw-s.yaw))*k;
  }
  if(this.busy||now<this.next)return;this.next=now+125;this.busy=true;
  const p=this.snapshot.self;if(p.hp<=0)this.fireQueued=false;
  let cmd=this.pending;this.pending=null;
  if(!cmd&&p.hp>0&&(input.drive||input.turn||input.strafe||this.fireQueued)){cmd={type:'input',drive:input.drive||0,turn:input.turn||0,strafe:input.strafe||0,sprint:!!input.sprint,fire:this.fireQueued};this.fireQueued=false;}
  if(cmd?.type==='fire')this.fireAt=now+500;
  (cmd?this.request('command','POST',{...cmd,seq:p.seq+1}):this.request('state')).then(r=>{this.failure=false;if(cmd&&r.event!=='Moved')this.notice=r.event||'Confirmed';}).catch(e=>{this.notice=e.message;this.failure=!this.snapshot||!['Weapon cooling','Recovery not ready','Territory contested','Outside control point','Loot unavailable','Player unavailable','Command rate limited','Secure friendly supply point required','Carbine already owned','Health already full','Insufficient salvage','Weapon not owned','Charge full or recharging'].includes(e.message)}).finally(()=>{this.busy=false});
 }
 close(){this.active=false;this.pending=null;this.fireQueued=false}
}
