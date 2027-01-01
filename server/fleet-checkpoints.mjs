// Private, single-writer room checkpoints. Restore authoritative simulation state,
// never replay a client's last input or persist a reusable bearer credential.
import {ensureShield} from '../dist/armada-shields.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {closeSync,fsyncSync,mkdirSync,openSync,readFileSync,readdirSync,renameSync,statSync,unlinkSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

export const tokenDigest=token=>createHash('sha256').update(token).digest('hex');
const roomName=/^[0-9a-f]{6}$/;
const digest=/^[a-f0-9]{64}$/;
const roundName=/^[0-9a-f-]{36}$/;
const maxBytes=64*1024*1024;
const requireState=(condition,message)=>{if(!condition)throw Error(message)};

export function roomCheckpoints(dir){
 if(!dir)return null;
 mkdirSync(dir,{recursive:true,mode:0o700});
 const filename=code=>{
  requireState(roomName.test(code),'Invalid room code');
  return join(dir,code+'.json');
 };
 return {
  save(code,room){
   const payload=JSON.stringify({
    schema:1,code,roundId:room.roundId,theater:room.theater??null,queue:room.queue??'custom',game:room.game,names:room.names,
    members:[...room.members],receipt:room.receipt??null
   });
   const bytes=JSON.stringify({checksum:tokenDigest(payload),payload});
   requireState(Buffer.byteLength(bytes)<=maxBytes,'Checkpoint exceeds size limit');
   const path=filename(code),tmp=join(dir,'.'+randomUUID()+'.tmp');
   let fd;
   try{
    fd=openSync(tmp,'wx',0o600);
    writeFileSync(fd,bytes);
    fsyncSync(fd);
    closeSync(fd);fd=undefined;
    renameSync(tmp,path);
   }finally{
    if(fd!==undefined)closeSync(fd);
    try{unlinkSync(tmp)}catch(error){if(error.code!=='ENOENT')throw error}
   }
  },
  remove(code){
   try{unlinkSync(filename(code))}catch(error){if(error.code!=='ENOENT')throw error}
  },
  restore(){
   const files=readdirSync(dir).filter(name=>/^[0-9a-f]{6}\.json$/.test(name));
   requireState(files.length<=64,'Too many checkpoint rooms');
   return files.map(file=>{
    const code=file.slice(0,6),path=filename(code);
    requireState(statSync(path).size<=maxBytes,'Oversized room checkpoint');
    const {checksum,payload}=JSON.parse(readFileSync(path,'utf8'));
    requireState(typeof payload==='string'&&tokenDigest(payload)===checksum,'Room checkpoint checksum mismatch: '+code);
    const data=JSON.parse(payload),g=data.game;
    requireState(data.schema===1&&data.code===code&&roundName.test(data.roundId),'Invalid room checkpoint identity');
    requireState(data.theater==null||(Number.isInteger(data.theater)&&data.theater>=0&&data.theater<4),'Invalid room theater');
    requireState(data.queue==null||['quick','custom'].includes(data.queue),'Invalid room queue');
    requireState(g&&['lobby','battle','finished'].includes(g.stage)&&['classic','armada'].includes(g.mode)&&[6,12,24].includes(g.sectorSize),'Invalid checkpoint game');
    requireState(Array.isArray(g.ships)&&g.ships.length>=6&&g.ships.length<=2000&&Array.isArray(g.relays)&&g.relays.length===Math.ceil(g.ships.length/g.sectorSize)&&Array.isArray(g.capitals)&&Array.isArray(g.shots)&&Array.isArray(g.score)&&g.score.length===2&&Array.isArray(g.orders)&&g.orders.length===2&&Number.isFinite(g.time),'Invalid checkpoint fleet');
    requireState(data.queue!=='quick'||(g.mode==='armada'&&data.theater==null&&g.sectorSize===24&&g.ships.length===24),'Invalid quick room');
    requireState(Array.isArray(data.names)&&data.names.length===g.ships.length&&Array.isArray(data.members)&&data.members.length<=g.ships.length,'Invalid checkpoint roster');
    const members=new Map(),tokens=new Map();
    for(const [id,p] of data.members){
     requireState(Number.isInteger(id)&&g.ships[id]?.id===id&&!g.ships[id].bot&&!members.has(id)&&p&&digest.test(p.token)&&!tokens.has(p.token)&&Number.isFinite(p.seen)&&Number.isFinite(p.lastInput),'Invalid checkpoint seat');
     members.set(id,p);tokens.set(p.token,id);
    }
    for(const [id,s] of g.ships.entries()){
     requireState(s.id===id&&s.bot===!members.has(id)&&Number.isFinite(s.x)&&Number.isFinite(s.y)&&Number.isFinite(s.hp),'Invalid checkpoint vessel');
     if(g.mode==='armada'){requireState([0,1,2].includes(s.hull),'Invalid Armada hull');ensureShield(s);}
     s.input=null;
     if(g.stage==='battle'&&members.has(id))s.relief=true;
    }
    // JSON loses the shared classic-mode relay object identity.
    g.relay=g.relays[0];
    requireState(!data.receipt||(g.stage==='finished'&&data.receipt.id===data.roundId&&data.receipt.room===code),'Invalid checkpoint receipt');
    return [code,{game:g,roundId:data.roundId,theater:data.theater??null,queue:data.queue??'custom',names:data.names,members,tokens,receipt:data.receipt}];
   });
  }
 };
}

