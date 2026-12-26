import {mkdir, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {advanceTraffic,newTraffic,trafficTick,trafficView,validTraffic} from '../dist/civilian-traffic.mjs';
import {applyBattle,campaignView,migrateCampaign,newCampaign,strategicReserve,validCampaign} from '../dist/war-campaign.mjs';

export async function createTrafficService({dir,clock=Date.now,pollMs=2000,onError=(error)=>console.error('Civilian traffic:',error.message)}={}){
  if(!dir) throw Error('Traffic state directory is required.');
  await mkdir(dir,{recursive:true});
  const file=join(dir,'civilian-traffic.json');
  const campaignFile=join(dir,'war-campaign.json');
  let state,campaign,pending,lastError,serial=Promise.resolve(),migrationNeeded=false;
  try{
    const saved=JSON.parse(await readFile(file,'utf8'));
    if(!validTraffic(saved))throw Error('Invalid civilian traffic checkpoint.');
    state=saved;
  }catch(error){if(error.code!=='ENOENT')throw error;}
  if(state?.campaign){
    campaign=migrateCampaign(state.campaign);
    if(!validCampaign(campaign))throw Error('Invalid bundled strategic campaign checkpoint.');
    state.campaign=campaign;migrationNeeded=true;
  }else{
    try{
      const saved=migrateCampaign(JSON.parse(await readFile(campaignFile,'utf8')));
      if(!validCampaign(saved))throw Error('Invalid strategic campaign checkpoint.');
      campaign=saved;
    }catch(error){if(error.code==='ENOENT')campaign=newCampaign();else throw error;}
    if(state){state.campaign=campaign;migrationNeeded=true;}
  }
  const write=async(next)=>{
    const temp=file+'.'+randomUUID()+'.tmp';
    try{
      await writeFile(temp,JSON.stringify(next),{mode:0o600,flush:true});
      await rename(temp,file);
    }finally{await rm(temp,{force:true}).catch(()=>{});}
    state=next;campaign=next.campaign;lastError=undefined;migrationNeeded=false;
  };
  const enqueue=task=>{
    const run=serial.then(task,task);
    serial=run.catch(()=>{});
    return run;
  };
  const refresh=()=>{
    const target=trafficTick(clock());
    if(pending)return pending;
    if(!state||target>state.tick||lastError||migrationNeeded){
      pending=enqueue(async()=>{
        try{
          const next=state?advanceTraffic(structuredClone(state),target):newTraffic(target);
          next.campaign??=campaign;
          await write(next);
        }
        catch(error){lastError=error;throw error;}
        finally{pending=undefined;}
      });
      return pending;
    }
  };
  await refresh();
  const timer=pollMs>0?setInterval(()=>{refresh()?.catch(onError);},pollMs):null;
  timer?.unref();
  const handle=async(req,res)=>{
    const path=new URL(req.url,'http://localhost').pathname;
    if(path!=='/api/traffic'&&path!=='/api/campaign')return false;
    const base={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
    if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405,{...base,Allow:'GET, HEAD'}).end();return true;}
    try{
      await refresh();
      const now=clock();
      const body=path==='/api/campaign'?{mode:'shared',serverTime:now,...campaignView(campaign)}:
        {mode:'shared',serverTime:now,...trafficView(state,trafficTick(now))};
      res.writeHead(200,base).end(req.method==='HEAD'?undefined:JSON.stringify(body));
    }catch{
      res.writeHead(503,base).end(req.method==='HEAD'?undefined:JSON.stringify({error:'Open-universe state unavailable.'}));
    }
    return true;
  };
  const settleBattle=receipt=>enqueue(async()=>{
    const next=structuredClone(state);
    if(!applyBattle(next.campaign,receipt))return false;
    await write(next);
    return true;
  });
  const recoverBattles=receipts=>enqueue(async()=>{
    const next=structuredClone(state);
    let changed=false;
    for(const receipt of receipts)if(receipt.mode==='armada'&&receipt.theater!==null&&receipt.theater!==undefined)
      changed=applyBattle(next.campaign,receipt)||changed;
    if(changed)await write(next);
    return changed;
  });
  return {handle,refresh,settleBattle,recoverBattles,reserve:theater=>strategicReserve(campaign,theater),
    view:()=>campaignView(campaign),close(){if(timer)clearInterval(timer);}};
}

