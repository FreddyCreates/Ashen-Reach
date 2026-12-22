export const campaignSchema=1;
export const theaters=Object.freeze(['Aurelia','Nacre','Veyra','Orison']);
const powers=Object.freeze(['Lantern','Ember']);
const isCount=value=>Number.isSafeInteger(value)&&value>=0;
const validTeam=value=>value===0||value===1;
const validPair=value=>Array.isArray(value)&&value.length===2&&value.every(isCount);

function worldState(id){
  return {id,name:theaters[id],control:null,lastBattle:null,wins:[0,0],draws:0,
    capitalLosses:[0,0],fighterLosses:[0,0],replacementQueue:[0,0]};
}

export function newCampaign(){
  return {schema:campaignSchema,revision:0,applied:[],worlds:theaters.map((_,id)=>worldState(id))};
}

function validLastBattle(value){
  return value===null||value&&typeof value.id==='string'&&Number.isFinite(value.finishedAt)&&
    (value.winner===null||validTeam(value.winner));
}

export function validCampaign(state){
  if(!state||state.schema!==campaignSchema||!isCount(state.revision)||!Array.isArray(state.applied)||
    state.applied.length>10000||new Set(state.applied).size!==state.applied.length||
    !state.applied.every(id=>/^[a-f0-9-]{36}$/.test(id))||!Array.isArray(state.worlds)||
    state.worlds.length!==theaters.length)return false;
  return state.worlds.every((world,id)=>world&&world.id===id&&world.name===theaters[id]&&
    (world.control===null||validTeam(world.control))&&validLastBattle(world.lastBattle)&&
    validPair(world.wins)&&isCount(world.draws)&&validPair(world.capitalLosses)&&
    validPair(world.fighterLosses)&&validPair(world.replacementQueue));
}

function later(receipt,previous){
  return !previous||receipt.finishedAt>previous.finishedAt||
    (receipt.finishedAt===previous.finishedAt&&receipt.id>previous.id);
}

export function applyBattle(state,receipt){
  if(!validCampaign(state))throw Error('Invalid strategic campaign');
  if(!receipt||receipt.mode!=='armada'||!Number.isInteger(receipt.theater)||
    !theaters[receipt.theater]||!/^[a-f0-9-]{36}$/.test(receipt.id)||
    !Number.isFinite(receipt.finishedAt)||(receipt.winner!==null&&!validTeam(receipt.winner)))
    throw Error('Invalid strategic battle receipt');
  if(state.applied.includes(receipt.id))return false;
  const world=state.worlds[receipt.theater];
  const fighter=Array.isArray(receipt.fighterLosses)?receipt.fighterLosses:[0,0];
  if(!validPair(fighter))throw Error('Invalid fighter losses');
  const capital=[0,0];
  for(const loss of receipt.capitalLosses??[]){
    if(!loss||!validTeam(loss.team))throw Error('Invalid capital loss');
    capital[loss.team]++;
  }
  for(const team of [0,1]){
    world.fighterLosses[team]+=fighter[team];
    world.capitalLosses[team]+=capital[team];
    world.replacementQueue[team]+=capital[team];
  }
  if(receipt.winner===null)world.draws++;
  else world.wins[receipt.winner]++;
  if(later(receipt,world.lastBattle)){
    world.lastBattle={id:receipt.id,finishedAt:receipt.finishedAt,winner:receipt.winner};
    if(receipt.winner!==null)world.control=receipt.winner;
  }
  state.applied.push(receipt.id);
  state.revision++;
  return true;
}

export function strategicReserve(state,theater){
  if(!validCampaign(state)||!Number.isInteger(theater)||!state.worlds[theater])
    return {theater:null,unavailableCapitals:[0,0]};
  return {theater,unavailableCapitals:[...state.worlds[theater].replacementQueue]};
}

export function deployStrategicReserve(game,reserve){
  const missing=reserve?.unavailableCapitals;
  if(!validPair(missing))return game;
  const remaining=[...missing];
  for(const capital of game.capitals){
    if(remaining[capital.team]>0){
      capital.hp=0;
      capital.deployed=false;
      remaining[capital.team]--;
    }else capital.deployed=true;
  }
  game.unavailableCapitals=[...missing];
  return game;
}

export function campaignView(state){
  if(!validCampaign(state))throw Error('Invalid strategic campaign');
  return {schema:state.schema,revision:state.revision,powers:[...powers],
    worlds:state.worlds.map(world=>({...world,repairPartsNeeded:world.replacementQueue.map(n=>n*2)}))};
}
