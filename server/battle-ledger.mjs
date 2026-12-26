// Single-host immutable completed-round receipts. No bearer tokens or client-supplied scores.
import {mkdir,writeFile,readFile,readdir,link,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
export function battleReceipt(room,game,roundId,finishedAt,theater=null){
 if(game.stage!=='finished')throw Error('Battle not finished');
 const kills=[0,0];
 for(const ship of game.ships)kills[ship.team]+=ship.kills;
 return {schema:1,id:roundId,room,finishedAt,mode:game.mode,combatants:game.ships.length,
 humanPilots:game.ships.filter(s=>!s.bot).length,sectors:game.relays.length,theater:game.mode==='armada'?theater:null,
 score:game.score.map(n=>Math.round(n*1000)/1000),winner:game.score[0]===game.score[1]?null:Number(game.score[1]>game.score[0]),
 capitalLosses:game.capitals.filter(c=>c.deployed!==false&&c.hp===0).map(c=>({id:c.id,team:c.team,sector:c.sector})),
 fighterLosses:[kills[1],kills[0]],kills:kills[0]+kills[1]};
}
export function battleLedger(dir){
 if(!dir)return null;
 const ready=mkdir(dir,{recursive:true,mode:0o700});
 return {
  async append(receipt){
   if(!/^[a-f0-9-]{36}$/.test(receipt.id))throw Error('Invalid round ID');
   await ready;
   const target=join(dir,receipt.id+'.json'),tmp=join(dir,'.'+randomUUID()+'.tmp');
   const data=JSON.stringify(receipt);
   await writeFile(tmp,data,{mode:0o600,flag:'wx'});
   try{await link(tmp,target)}catch(e){if(e.code!=='EEXIST'||await readFile(target,'utf8')!==data)throw e}
   finally{await unlink(tmp).catch(()=>{})}
  },
  async all(){
   await ready;
   const names=(await readdir(dir)).filter(n=>/^[a-f0-9-]{36}\.json$/.test(n));
   const entries=await Promise.all(names.map(async n=>JSON.parse(await readFile(join(dir,n),'utf8'))));
   return entries.sort((a,b)=>a.finishedAt-b.finishedAt||a.id.localeCompare(b.id));
  },
  async recent(limit=20){
   return (await this.all()).reverse().slice(0,Math.min(50,Math.max(1,limit)));
  }
 };
}
