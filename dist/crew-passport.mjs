// Only memories cross saves. The receiving captain owns the helm and ledger.
const count=n=>Number.isSafeInteger(n)&&n>=0&&n<Number.MAX_SAFE_INTEGER;
const label=s=>typeof s==='string'&&s.length>0&&s.length<=256;
const place=v=>label(v)||count(v);
function checked(value){
 if(!value)throw Error('Invalid crew passport.');
 const {id,visits,sequence,log,landings}=value;
 if(!label(id)||!count(visits)||!count(sequence)||!Array.isArray(log)||log.length!==Math.min(48,sequence)||
    !Array.isArray(landings)||landings.length>32)throw Error('Invalid crew history.');
 const events=log.map(({event,world,ship,at})=>{
  if(!label(event)||!place(world)||!place(ship)||!label(at)||!Number.isFinite(Date.parse(at)))throw Error('Invalid crew event.');
  return {event,world,ship,at};
 });
 let previous=0;
 const atlas=landings.map(({world,hull,at,longitude,latitude,radius,seconds,beat,schema,ring})=>{
  if(!count(world)||!count(hull)||hull>2||!count(at)||!Number.isFinite(longitude)||Math.abs(longitude)>Math.PI||
     !Number.isFinite(latitude)||Math.abs(latitude)>Math.PI/2||!Number.isFinite(radius)||radius<=0||
     !count(seconds)||!count(beat)||beat<=previous||(previous&&beat!==previous+1)||ring!=='landing'||schema!==1)
    throw Error('Invalid landing memory.');
  previous=beat;
  return {world,hull,at,longitude,latitude,radius,seconds,beat,schema,ring};
 });
 return {id,visits,sequence,log:events,landings:atlas};
}
function snapshot(c){
 return checked({...c,sequence:c.sequence??c.log.length,landings:c.landings??[]});
}
export function exportPassport(crew){
 return JSON.stringify({format:'ashen-reach/crew',version:1,crew:snapshot(crew)});
}
export function readPassport(text){
 if(typeof text!=='string'||text.length>131072)throw Error('Passport is too large.');
 const doc=JSON.parse(text);
 if(doc?.format!=='ashen-reach/crew'||doc.version!==1)throw Error('Unsupported passport format.');
 return checked(doc.crew);
}
function extendsHistory(local,incoming,key,end){
 const old=local[key],next=incoming[key];
 if(end<0||end>next.length||(old.length&&end===next.length))return false;
 const overlap=Math.min(old.length,next.length-end);
 return !overlap||JSON.stringify(old.slice(-overlap))===JSON.stringify(next.slice(next.length-end-overlap,next.length-end));
}
export function importPassport(current,raw,storage,replace=false){
 const next=readPassport(raw);
 if(current.id!==next.id&&!replace)throw Error('Choose Replace navigator to switch crew identities.');
 if(current.id===next.id){
  const old=snapshot(current);
  if(JSON.stringify(old)===JSON.stringify(next))return current;
  if(next.visits<old.visits||!extendsHistory(old,next,'log',next.sequence-old.sequence)||
     !extendsHistory(old,next,'landings',(next.landings.at(-1)?.beat??0)-(old.landings.at(-1)?.beat??0)))
   throw Error('Stale, divergent or non-overlapping crew history. Local navigator retained.');
 }
 const crew={...next,name:'Astra',duty:'standby',flightOrder:null};
 storage.setItem('ashen-reach.navigator.v1',JSON.stringify(crew));
 return crew;
}
