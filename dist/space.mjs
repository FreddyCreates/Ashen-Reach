import {tenderFor,tenderStatus,requestTender,advanceTender,boardTender,walkTender,returnTender,tenderEye} from './carrier-docking.mjs';
import {fleetSortieUrl} from './campaign-sortie.mjs';
import {createEncounter,encounterRange,stepEncounter} from './world-encounter.mjs';
import {drawWorldOrbit} from './world-orbit-view.mjs';
import {drawCarrierInterior} from './carrier-interior-view.mjs';
import {INTERIOR_HATCH_Z,interiorSpawn,interiorStatus,stepInterior,interiorInteract} from './carrier-interior.mjs';
import {bindContact,bindStick,combineAxis} from './touch-flight.mjs';
import {freightPlaytest,downloadFreightReport} from './freight-playtest.mjs';
import {launchConvoy,convoyRaiders,maneuverRaiders,convoyTarget,hitConvoy,convoyOutcome,relaySpirit,relayGuidance} from './convoy-defense.mjs';
import {dispatchState,loadDispatch} from './first-dispatch.mjs';
import {commitLedger,LEDGER_KEY} from './ledger-save.mjs';
import {crossWormhole,wormholeAvailable} from './wormhole-navigation.mjs';
import {WarClient} from './war-client.mjs';
import {FACTIONS,rallyFor} from './warfront-geography.mjs';
import {catalog,restoreArmory,purchase,equip,shipWeapon,groundWeapon,armorAbsorb} from './armory.mjs';
import {createExpedition,stepExpedition,fireGround,reloadExpedition,expeditionWeapon,interactGround,settleExpedition} from './surface-expedition.mjs';
import {drawSurface} from './surface-expedition-view.mjs';
import {renderCockpit} from './cockpit-interior.mjs';
import {harborFor,harborStatus,requestApproach,advanceApproach,dockHarbor,restoreHarbor} from './hearth-harbor.mjs';
import {restoreAir,airEpisode,acceptAir,deliverAir} from './borrowed-air.mjs';
import {landingEntries} from './landing-atlas.mjs';
import {stationFor,stationDistance,stationBearing,buildStation,serviceAvailable,serviceHull,serviceRack} from './field-station.mjs';
import {restoreCampaign,episode,acceptSignal,fitRepeater,blockadeActive,clearBlockade,broadcast,factions,salePremium,spiritCooldown} from './campaign.mjs';
import {boardNavigator,assignLanding,checkpoint,resumeLanding,relieveNavigator,advanceLanding} from './crew-operations.mjs';
import {toJourney} from './planet-geography.mjs';
import {newJourney,travel,drawJourney,relief} from './deep-flight.mjs';
import {newLedger,extract,capacity,quote,resources,sell,upgrade} from './mining.mjs';
import {unmanifestedUnits,activeMarketManifest,marketInventory,createMarketManifest,settleMarketManifest,cancelMarketManifest} from './market-manifest.mjs';
import {commission, commissionedBuilding, commissionDelivery} from './hearth-commission.mjs';
import {loadCrew,recordCrew,pilot} from './crew.mjs';
import {exportPassport,readPassport,importPassport} from './crew-passport.mjs';
import {createSurvey,advanceSurvey,surveyStatus} from './survey.mjs';
import {createTrajectory,stepTrajectory,orbitReadout,showTrajectory} from './orbital-flight.mjs';
import {openFreeport} from './freeroam.mjs';
import {ships,world,cycle,frontier,resolveChartWorld} from './universe.mjs';
import {render,cameraMode,setCameraMode,addCameraShake} from './space-view.mjs';
import {audio} from './audio-engine.mjs';
import {comms,AgentHarness} from './ai-engine.mjs';

const $=id=>document.getElementById(id),key='ashen-reach.captain.v1';
let save={ship:0,sector:0,claims:[]};
try{const v=JSON.parse(localStorage.getItem(key));if(v&&ships[v.ship]&&Number.isSafeInteger(v.sector)&&v.sector>=0&&Array.isArray(v.claims))save={team:v.team===1?1:0,convoySecured:v.convoySecured===true,ship:v.ship,sector:v.sector,claims:v.claims.filter(Number.isSafeInteger)}}catch{}
function persist(){try{localStorage.setItem(key,JSON.stringify(save))}catch{tell('Storage unavailable. This voyage lasts for this session.')}}
save.team??=0;
let tick=cycle(),sector=Math.min(save.sector,frontier(tick)-1),g={impacts:[],ship:save.ship,mode:'hangar',world:world(sector,tick),x:0,z:2,bank:0,spirit:0,enemies:[],shots:[],hp:ships[save.ship].hull};
let groundFireLatch=false;
let keys=new Set(),overlay=true,fire=0,recharge=0,enemyFire=1,spiritFire=0,clock=0,notice=0,page=0;

// Initialize AI Harness and make accessible globally for AI agents
const aiHarness = new AgentHarness(g);
if(typeof window!=='undefined'){
  window.AshenReachAI=aiHarness;
  window.AshenAudio=audio;
  window.AshenComms=comms;
}

function tell(msg){$('feedback').textContent=msg;notice=3.2}
function button(label,fn,parent){
  const b=document.createElement('button');b.textContent=label;
  b.onclick=e=>{
    try{audio.resume();audio.uiClick('click')}catch{}fn(e);
  };
  parent.append(b);return b;
}
const buttonFlightHolds=new Map();
const isHeld=key=>{
 if(keys.has(key))return true;
 for(const b of buttonFlightHolds.keys())if(b.dataset.flightKey===key)return true;
 return false;
};
function stop(){groundFireLatch=false;clearDrive();clearSteer();clearThrottle();clearBrake();if(document.pointerLockElement)document.exitPointerLock?.();keys.clear();buttonFlightHolds.clear()}
let focusPending=false;
function focusAfterTransition(){
 const active=document.activeElement;
 if(focusPending||!($('panel').contains(active)||$('controls').contains(active)||active===$('menu')))return;
 focusPending=true;
 queueMicrotask(()=>{
  focusPending=false;
  if(districtOpen||!document.hasFocus())return;
  const current=document.activeElement;
  // Respect a different control that explicitly took focus during the transition.
  if(current!==active&&current!==document.body)return;
  if(overlay){$('panel').scrollTop=0;$('heading').focus({preventScroll:true})}
  else $('controls').focus({preventScroll:true});
 });
}
function panel(title,body,options){
 document.body.classList.remove('world-flight','journey-tools-open','ground-combat','carrier-walk');
 focusAfterTransition();document.querySelector('.chart-search')?.remove();stop();
 $('panel').classList.remove('fleet-selector','campaign-brief','dispatch-board');
 $('panel').querySelector('small').textContent='SPIRIT FLEET';$('feedback').textContent='';
 overlay=true;label('help','');$('panel').hidden=false;$('controls').hidden=true;
 $('heading').textContent=title;$('body').textContent=body;$('choices').replaceChildren();
 for(const [label,fn] of options)button(label,fn,$('choices'));
}
const hullNotes=[
 'Swept wings and twin drives keep this interceptor light on its feet.',
 'Broad engine nacelles and layered armor give the frigate its heavy profile.',
 'Forward-swept vanes frame the cutter’s resonator. Its spirit recharges in thirteen seconds.'
];
function openFleetSortie(){save.ship=g.ship;save.sector=sector;persist();location.assign(fleetSortieUrl(sector,g.ship));}
function hangar(){
 g.mode='hangar';g.enemies=[];g.shots=[];g.spirit=0;
 const ship=ships[g.ship];
 panel(ship.name,hullNotes[g.ship],[]);
 $('panel').classList.add('fleet-selector');
 $('panel').querySelector('small').textContent=ship.role.toUpperCase();
 const pick=document.createElement('div');pick.className='hull-list';pick.setAttribute('aria-label','Choose a ship');
 for(const [i,hull] of ships.entries()){
  const item=button(hull.name,()=>{g.ship=i;hangar()},pick);
  item.setAttribute('aria-pressed',String(i===g.ship));item.style.setProperty('--livery',hull.color)
 }
 $('choices').append(pick);
 const dispatch=dispatchState(ledger);
 button('Launch into open space',()=>{save.ship=g.ship;persist();launch()},$('choices')).classList.add('primary-dispatch');
 button('Fleet: '+(save.team?'Ember':'Lantern'),()=>{save.team=1-save.team;g.journey=null;persist();hangar()},$('choices'));
 button('WARFRONT · Faction assault',()=>{save.ship=g.ship;persist();launch();warfront()},$('choices'));
 if(location.protocol.startsWith('http'))button('Armada · Fleet warfare',openFleetSortie,$('choices'));
 const intro=document.createElement('p');intro.className='first-dispatch-intro';
 intro.textContent=dispatch==='complete'?'Dispatch delivered. Your ship, your route.':'Enter the faction war, fight hostile patrols, or take an optional freight job.';
 $('choices').append(intro);
 if(dispatch!=='complete')button(dispatch==='new'?'First Dispatch · 76 cr':'Resume First Dispatch',()=>openDispatchFromHangar(ship),$('choices')).classList.add('primary-dispatch');
 const row=document.createElement('div');row.className='launch-row';const stats=document.createElement('span');
 stats.textContent=ship.hull+' hull  /  '+ship.speed+' flight speed';row.append(stats);
 button('Board '+ship.name,()=>{
   audio.resume();audio.warpJump();
   save.ship=g.ship;persist();g.hp=ship.hull;deck();
   if (ledger.campaign.stage === 'signal') campaignLog();
   else if (commission(ledger) && !commissionedBuilding(ledger)) projectBrief();
 },row);$('choices').append(row)
}
function openDispatchFromHangar(ship){
 save.ship=g.ship;persist();g.hp=ship.hull;deck();firstDispatch();
}
function dispatchFlight(){
 if(sector!==1){sector=save.sector=1;g.world=world(1,tick);persist();}
 launch();
}
function firstDispatch(message=''){
 const stage=dispatchState(ledger);
 const options=[];
 let body='Nacre needs four crates of brine ice. Take the waybill, bring the shipment through the Hearth approach, and land at N-04 to collect 76 trade credits.';
 if(stage==='new'||stage==='interrupted'){
  const label=stage==='new'?'Load waybill':'Reload waybill';
  options.push([label,()=>firstDispatch(transact(draft=>loadDispatch(draft).message))]);
  if(stage==='interrupted')body='Your waybill was cancelled. Recover any missing brine ice on Nacre, then reload; replacement cargo is not issued.';
 }
 if(stage==='loaded'){
  body='Cargo loaded. Fly to Nacre, land at Hearth N-04, and deliver the waybill at the exchange. Manual controls always override approach assist.';
  if(sector!==1||g.mode!=='journey')options.push(['Plot Nacre and launch',()=>{dispatchFlight();firstDispatch()}]);
  else if(hearthDocked())options.push(['Open exchange · deliver cargo',()=>exchange()]);
  else{
   const ship=g.journey,port=harborFor(ship.body,relief);
   if(harborStatus(port,ship)?.ready)options.push(['Secure berth at Hearth N-04',()=>hearth()]);
   else if(ship.harborApproach)options.push(['Resume approach',unpause]);
   else if(wormholeAvailable(ship,port,relief))options.push(['Cross Hearth wormhole',()=>gateApproach(ship,port,false)]);
   else if(port)options.push(['Start landing approach',()=>{takeHelm();aiHarness.setAutopilot(null);requestApproach(ship,port);unpause();tell('Approach active. Watch the Hearth range on your flight instruments.')}]);
  }
 }
 if(stage==='complete'){
  const order=ledger.market.receipts[ledger.firstDispatch.id];
  body='Delivery confirmed · '+order.units+' brine ice · '+order.value+' trade credits. Next: upgrade your cargo hold or take the Choir Line distress call.';
  options.push(['Follow the distress call',campaignLog],['Browse upgrades at Hearth',()=>hearth()]);
 }
 const goBack=stage==='new'?'Choose a ship':'Bridge';
 options.push([goBack,stage==='new'?hangar:bridge]);
 panel('First Dispatch',message?message+' '+body:body,options);
 $('panel').classList.add('campaign-brief','dispatch-board');
 $('panel').querySelector('small').textContent='HEARTH FREIGHT / FIRST FLIGHT';
 const list=document.createElement('ol');list.className='convoy-route';list.setAttribute('aria-label','Dispatch stages');
 const current=stage==='complete'?3:stage==='loaded'?(hearthDocked()?2:1):0;
 for(const [index,name] of ['Load cargo','Reach Hearth','Deliver','Paid'].entries()){
  const row=document.createElement('li');row.textContent=name;
  if(index<current)row.className='completed';
  if(index===current)row.setAttribute('aria-current','step');
  list.append(row);
 }
 $('choices').prepend(list);
}
function flightHelp(){return overlay?'':g.mode==='surface'&&war?'W/S · Move  A/D · Aim  Space · Fire  R · Reload  F · Loot':g.mode==='surface'?'W/S · Walk  A/D · Turn  Space · Fire  R · Reload  F · Collect':g.mode==='carrier'?'W/S · Walk  A/D · Turn  F · Systems':g.mode==='interior'?'W/S · Walk  A/D · Turn  F · Bridge / hatch':g.mode==='journey'?'W/S · Drive　 A/D · Turn　 I/K · Pitch　 U/J · Lift　 F · Bearing　 V · Cam':g.mode==='survey'?'W/S · Thrust　 A/D · Turn　 U/J · Climb / descend　 F · Orbit　 V · Cam':g.mode==='navigation'?'W/S · Prograde / retrograde　 A/D · Radial burn　 F · Patrol':g.mode==='deck'?'WASD / arrows · Walk　 Drag · Look　 F · Helm':'WASD / arrows · Fly　 Space · Fire　 E · Spirit　 F · Claim　 V · Cam'}
function unpause(){focusAfterTransition();document.querySelector('.chart-search')?.remove();stop();overlay=false;$('panel').hidden=true;$('controls').hidden=false;label('help',flightHelp());actions()}
function deck(){g.yaw=0;g.pitch=-.02;g.mode='deck';boardNavigator(g.crew,g.ship);receipt('Boarded vessel');g.x=0;g.z=4;g.shots=[];g.enemies=[];g.spirit=0;unpause();tell('Walk forward to the illuminated helm.')}
function launch(){
 if(!g.journey||g.journey.body.id!==sector){
  const restored=resumeLanding(g.crew,g.ship,sector);
  if(!restored&&g.crew.duty==='helm'){relieveNavigator(g.crew);receipt('Flight order released after system change')}
  g.journey=restored||newJourney(sector);
  if(!restored){g.journey.tactical=false;g.journey.cruise=true;g.journey.aim=false;}
  if(!restored&&restoreHarbor(g.journey,planetaryBerth(g.journey.body),ledger.harbor,g.ship))g.journey.alt=g.journey.p.distanceTo(g.journey.body.center)-g.journey.body.r-relief(g.journey.body,g.journey.p.clone().sub(g.journey.body.center).normalize());
 }
 try{audio.warpJump()}catch{}
 g.journey.team=save.team;
 if(g.journey.alt>85000&&!g.journey.encounter){
  const staging=newJourney(sector);staging.p.x-=3800;g.journey.encounter=createEncounter(staging);
 }
 g.mode='journey';unpause();tell('Drag left stick up or hold THRUST to travel. Right stick steers; BRAKE stops.');
 comms.say('Astra [Navigator]', `Free flight initiated in ${g.world.name} orbit. Standing by on sensors.`, 'normal', 'flight');
}
function selectDestination(){
 const s=g.journey;
 panel('Flight computer','Select a destination, then hold the left stick forward. The ship travels the actual distance.',[
 ...s.system.map(b=>[b.name,()=>{takeHelm();s.harborApproach=false;s.tenderApproach=false;s.tenderStage=null;s.target=b;s.navTender=null;s.aim=true;s.cruise=true;s.tactical=false;s.burn=0;audio.uiClick('confirm');unpause()}]),['Track fleet battle',()=>{if(!s.encounter){tell('No fleet contact in this orbit.');return}takeHelm();s.harborApproach=false;s.tenderApproach=false;s.tenderStage=null;s.navTender={name:'Fleet engagement',pad:s.encounter.origin,bodyId:s.body.id};s.aim=true;s.cruise=false;s.tactical=true;unpause()}],['Track fleet carrier',()=>{takeHelm();s.harborApproach=false;s.tenderApproach=false;s.tenderStage=null;s.navTender=tenderFor(s.body,s.team);s.aim=true;unpause()}],['Manual steering',()=>{takeHelm();s.harborApproach=false;s.tenderApproach=false;s.tenderStage=null;s.navTender=null;s.aim=false;unpause()}]])
}
function landMenu(){
 const s=g.journey,options=[];
 const port=planetaryBerth(s.body);
 if(port)options.push(['Request planetary berth',()=>{takeHelm();s.navTender=null;s.tenderApproach=false;s.warRally=s.body.id===0;requestApproach(s,port);unpause();tell('Approach active. Keep controls neutral for assisted landing.')}]);
 options.push(['Astra · land on '+s.body.name,()=>{takeHelm();s.navTender=null;s.tenderApproach=false;assignLanding(g.crew,s,g.ship,s.body.id);unpause();tell('Astra is flying the full descent. Manual thrust overrides.')}]);
 if(s.alt<8)options.unshift(['Disembark on surface',disembark]);
 options.push(['Manual flight',()=>{takeHelm();s.navTender=null;s.aim=false;unpause()}]);
 panel('Landing control','Land at a named berth or direct Astra to fly down to the surface. The vessel remains at its actual coordinates.',options);
}
function carrierMenu(){
 const s=g.journey,t=tenderFor(s.body,s.team),status=tenderStatus(s,t),opts=[];
 if(status.ready&&!s.tenderApproach&&document.querySelector('.world-orbit:not([hidden])'))opts.push(['Board '+t.name,()=>{const w=boardTender(s,t);if(!w){tell('Landing envelope lost.');return}takeHelm();g.carrierWalk=w;g.carrierInterior=null;g.mode='carrier';unpause();tell('On the carrier deck. Walk to the aft hatch for the enclosed bridge.')}]);
 if(status.ready&&!document.querySelector('.world-orbit:not([hidden])'))opts.push(['Deck walk requires WebGL',()=>tell('The compatibility renderer cannot show the flight deck.')]);
 if(status.distance<=15000&&!status.ready)opts.push(['Request carrier landing',()=>{takeHelm();s.navTender=t;s.tenderStage=null;s.burn=0;requestTender(s,t);unpause();tell('Carrier landing approach active. Manual movement cancels.')}]);
 opts.push(['Track carrier',()=>{takeHelm();s.navTender=t;s.aim=true;s.cruise=false;s.tactical=true;unpause();tell('Follow the carrier marker. Use transit if travelling long range.')}],['Return to flight',unpause]);
 panel(t.name,Math.round(status.distance).toLocaleString()+' m to deck · '+Math.round(status.speed)+' m/s. Request landing inside 15 km. Boarding requires alignment and a stopped vessel on the central deck.',opts);
}
function leaveCarrier(){
 if(!returnTender(g.carrierWalk)){tell('Return within 9 metres of your parked vessel.');return}
 g.carrierWalk=null;g.mode='journey';g.journey.tactical=true;g.journey.cruise=false;g.journey.aim=false;g.journey.navTender=null;g.journey.burn=0;unpause();tell('Back aboard. Climb to clear the carrier deck.');
}
function enterCarrierInterior(){
 if(g.mode!=='carrier'||!g.carrierWalk)return;
 if(Math.hypot(g.carrierWalk.x,g.carrierWalk.z-INTERIOR_HATCH_Z)>3.4){tell('Walk to the aft hatch at the far end of the flight deck.');return}
 g.carrierInterior=interiorSpawn();g.mode='interior';unpause();tell('Carrier interior entered. Walk forward to the bridge console.');
}
function leaveCarrierInterior(){
 if(g.mode!=='interior'||!g.carrierInterior)return;
 if(!interiorStatus(g.carrierInterior).atHatch){tell('Return to the aft hatch before leaving the carrier interior.');return}
 g.carrierInterior=null;g.mode='carrier';unpause();tell('Back on the flight deck. Your ship remains parked at the same coordinates.');
}
function toggleDrive(){
 const s=g.journey;if(!s)return;takeHelm();s.tenderApproach=false;s.tenderStage=null;s.harborApproach=false;s.burn=0;s.cruise=!s.cruise;s.tactical=!s.cruise;
 $('world-drive').textContent=s.cruise?'TRANSIT':'COMBAT';tell(s.cruise?'Transit: sustained forward thrust crosses planetary distances.':'Combat drive: precise low-speed maneuvering.');
}
function prepareSortie(){previousFlight=null;g.blockadeLink=false;g.impacts=[];g.mode='flight';g.x=0;g.z=4;g.shots=[];g.spirit=0;fire=0;enemyFire=2;
}
function patrol(){
 prepareSortie();
 g.enemies=save.claims.includes(sector)&&!blockadeActive(ledger,sector)?[]:Array.from({length:Math.min(5,2+sector%4)},(_,i)=>({x:(i-1)*3,z:-7-i*1.6,base:-7-i*1.6,hp:3,phase:i*2}));
 unpause();tell(g.enemies.length?'Hostile patrol ahead. Align your ship and fire.':'Friendly orbit. Open the chart to travel.');
 if(g.enemies.length)comms.say('Astra [Tactical]', `Warning: Orbital patrol detected. ${g.enemies.length} hostile signatures in firing arc.`, 'urgent', 'combat');
}
function convoyBrief(){
 const options=[['Bridge',bridge]];
 let message='Hearth medical transport Mercy Bell is crossing Aurelia orbit. Keep its shield intact through two waves. In wave two, fighters screen a centerline bomber. Break its five-second lock by destroying it. Fly between the transport and incoming fire, break up the raiders, or summon your spirit. To rescue the transport, fly inside its teal ring and use Shield relay (R). It restores up to 35 shield and spends your summon charge.';
 if(save.convoySecured)message='Mercy Bell reached the evacuation lane. Aurelia patrols now recognize your fleet.';
 else if(sector!==0)options.unshift(['Plot Aurelia',()=>inspect(0)]);
 else options.unshift(['Escort Mercy Bell',()=>{
   prepareSortie();
   g.convoy=launchConvoy();
   g.enemies=convoyRaiders(1);
   unpause();
   tell('Mercy Bell on station. Intercept the first wave.');
 }]);
 panel('Operation Mercy Bell',message,options);
}
function endConvoy(outcome){
 g.convoy=null;g.enemies=[];g.shots=[];
 if(outcome==='secured'){
   save.convoySecured=true;
   if(!save.claims.includes(0))save.claims.push(0);
   persist();
   panel('Evacuation lane secured','Mercy Bell cleared the crossing. Aurelia is now friendly to your fleet.',[['Return to deck',deck]]);
 }else{
   panel('Escort ended',outcome==='lost'?'The escort was overwhelmed. The fleet can muster another rescue attempt.':'Your vessel withdrew. The evacuation lane remains contested.',[['Return to hangar',hangar]]);
 }
}
function chart(){
 tick=cycle();
 const count=frontier(tick),last=Math.floor((count-1)/4);page=Math.max(0,Math.min(page,last));
 const opts=[];for(let i=page*4;i<Math.min(count,page*4+4);i++){const w=world(i,tick);opts.push([w.name+(save.claims.includes(i)?' · claimed':''),()=>inspect(i)])}
 if(page>0)opts.push(['Previous system',()=>{page--;chart()}]);
 if(page<last)opts.push(['Next system',()=>{page++;chart()}]);
 if(page!==Math.floor(sector/4))opts.push(['Current system',()=>{page=Math.floor(sector/4);chart()}]);
 if(page!==last)opts.push(['Frontier edge',()=>{page=last;chart()}]);
 opts.push(['Return',unpause]);
 panel('Star chart',count+' charted worlds · System '+(page+1)+' of '+(last+1)+' · One new world every eight colony cycles.',opts);
 const search=document.createElement('form'),field=document.createElement('input');
 search.className='chart-search';field.type='search';field.placeholder='World name or sector ID';field.setAttribute('aria-label','Find a charted world');
 search.append(field);const submit=document.createElement('button');submit.type='submit';submit.textContent='Find world';search.append(submit);
 search.onsubmit=e=>{
  e.preventDefault();const id=resolveChartWorld(field.value,cycle());
  if(id===null){tell('Not on the chart. Try Aurelia, Nacre 2 or a sector ID.');return}
  page=Math.floor(id/4);inspect(id);
 };
 $('choices').after(search);
}
function inspect(i){const w=world(i,tick);panel(w.name,w.governor+' oversees '+w.population+' settlers, '+w.buildings[0]+' habitats, '+w.buildings[1]+' reactors and '+w.buildings[2]+' shipyards. Next project: '+w.next+'.',[[i===sector?'Enter orbit':'Jump to orbit',()=>{save.sector=sector=i;g.world=w;persist();launch()}],['Star chart',chart]])}
const crewStorage={getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v)};
g.crew=loadCrew(crewStorage);
let crewCheckpointAge=0;
function saveCrewPose(){
 if(g.mode!=='journey'||g.crew.duty!=='helm')return;
 checkpoint(g.crew,g.journey);
 try{crewStorage.setItem('ashen-reach.navigator.v1',JSON.stringify(g.crew))}catch{}
}
window.addEventListener('pagehide',saveCrewPose);
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveCrewPose()});
let ledger=newLedger();
try{const l=JSON.parse(localStorage.getItem(LEDGER_KEY));if(l&&Array.isArray(l.ore)&&l.ore.length===4&&l.mined)ledger=l}catch{}
ledger.campaign=restoreCampaign(ledger.campaign);
ledger.air=restoreAir(ledger.air);
ledger.armory=restoreArmory(ledger.armory);
function ledgerAction(operate,onCommitted){
 const result=commitLedger(ledger,operate,serialized=>localStorage.setItem(LEDGER_KEY,serialized));
 if(result.status==='committed'){ledger=result.ledger;onCommitted?.()}
 return result;
}
function transact(operate,onCommitted){return ledgerAction(operate,onCommitted).message}
function releaseBerth(){
 return ledgerAction(draft=>{delete draft.harbor;return 'Berth released.'});
}
function harvest(){
 if(!g.survey?.lastSample)return tell('Fly through a survey beacon below 160 m to locate a deposit.');
 const p=g.survey.lastSample;
 if(Math.hypot(g.survey.x-p.x,g.survey.z-p.z)>145||g.survey.clearance>160)return tell('Return within 145 m of the scanned deposit below 160 m.');
 tell(transact(draft=>extract(draft,sector,p.id),()=>{
  audio.impact(false);
  comms.say('Astra [Geology]','Mineral sample extraction complete. Cargo hold updated.','normal','mine');
 }));
}
function fieldStation(message=''){
 const flight=g.mode==='journey'?g.journey:null;
 const station=stationFor(ledger,sector);
 const choices=[];
 let status='Land on solid terrain with 4 ferrite in the hold to assemble a field station.';
 if(station){
  const body=(flight||newJourney(sector)).body;
  const local=body.center.clone().fromArray(station.position).sub(body.center).normalize();
  const metres=stationDistance(station,flight);
  status=g.world.name+' field station · '+(Math.asin(local.y)*180/Math.PI).toFixed(4)+'° lat, '+(Math.atan2(local.z,local.x)*180/Math.PI).toFixed(4)+'° lon.';
  if(flight)choices.push([flight.trackStation?'Clear station bearing':'Track station bearing',()=>{flight.trackStation=!flight.trackStation;unpause()}]);
  if(Number.isFinite(metres))status+=' Range '+(metres<1000?Math.round(metres)+' m':Math.round(metres/1000)+' km')+'.';
  if(serviceAvailable(ledger,flight)){
   choices.push(['Repair hull',()=>fieldStation(serviceHull(ledger,flight,g,ships[g.ship].hull))]);
   if(ledger.rack<4)choices.push(['Fit cargo rack · '+45*(ledger.rack+1)+' cr',()=>fieldStation(transact(draft=>serviceRack(draft,flight)))]);
  }else status+=' Land within 65 m to use station services.';
 }else if(flight)choices.push(['Build station · 4 ferrite',()=>fieldStation(transact(draft=>buildStation(draft,flight,relief)))]);
 choices.push(['Free flight',launch],['Bridge',bridge]);
 panel('Field station',message+' '+status+' Ferrite aboard: '+ledger.ore[0]+'.',choices)
}
function borrowedAir(message=''){
 const chapter=airEpisode(ledger);if(!chapter)return campaignLog();
 const options=[];
 if(ledger.air.stage==='available')options.push(['Accept emergency supply run',()=>borrowedAir(transact(draft=>acceptAir(draft)?'Emergency supply run accepted.':'No emergency order is available.',()=>receipt('Accepted Borrowed Air')))]);
 if(ledger.air.stage==='supply'){
  options.push(sector===2?['Survey Veyra',survey]:['Plot Veyra',()=>inspect(2)]);
  if(sector===2)for(const [choice,label] of [['clinic','Supply clinic · 80 cr'],['condenser','Supply condenser · 100 cr']])options.push([label,()=>borrowedAir(transact(draft=>deliverAir(draft,sector,choice),()=>receipt('Delivered coolant to '+choice)))]);
 }
 panel(chapter.title,[message,chapter.body].filter(Boolean).join(' '),[...options,['The Choir Line',campaignLog],['Bridge',bridge]]);
 $('panel').classList.add('campaign-brief');$('panel').querySelector('small').textContent='BORROWED AIR / ACT II';
}
function projectBrief(){
 const job=commission(ledger);
 if(!job)return campaignLog();
 const objective='Gather '+job.units+' '+job.cargo+' on '+job.place+' and land at Hearth N-04. Hold: '+ledger.ore[job.resource]+'. Payment: '+job.reward+' cr.';
 const options=[['Plot '+job.place,()=>inspect(job.source)],['Approach Hearth',()=>hearth()],['Bridge',bridge]];
 panel(job.name,commissionedBuilding(ledger)?'Commission complete at Hearth Exchange.':objective,options);
}
function saveConvoy(){
 return transact(draft=>clearBlockade(draft,sector,g.blockadeLink)?
  'Convoy recovered. Open The Choir Line on your bridge.':'No convoy recovery to record.',
  ()=>receipt('Recovered the Nine Lanterns'));
}
function campaignLog(message=''){
 if(typeof message!=="string")message="";

 const chapter=episode(ledger),options=[];
 if(chapter.stage==='signal')options.push(['Trace the convoy signal',()=>{
  campaignLog(transact(draft=>acceptSignal(draft)?'Signal traced.':'Signal already traced.',()=>receipt('Accepted the Nine Lanterns call')))
 }]);
 if(chapter.stage==='repeater'){
  options.push(['Plot Aurelia',()=>inspect(0)],['Plot Nacre',()=>inspect(1)]);
  if(sector===1)options.push(['Enter Nacre freeport',freeport]);
 }
 if(chapter.stage==='blockade'){
  if(sector===3&&g.mode==='flight'&&g.hp>0&&g.blockadeLink&&!g.enemies.length)options.push(['Save recovered convoy',()=>campaignLog(saveConvoy())]);
  options.push(sector===3?['Enter Orison blockade',patrol]:['Plot Orison',()=>inspect(3)]);
 }
 if(chapter.stage==='broadcast')for(const ally of factions){
  const label=ally==='Lantern Guild'?'Guild · Nacre ferrite +3 cr/unit':'Wakekeepers · spirit cooldown −4 s';
  options.push([label,()=>campaignLog(transact(draft=>broadcast(draft,ally)?'Beacon entrusted.':'No broadcast is available.',()=>receipt('Entrusted the beacon to '+ally)))])
 }
 if(chapter.stage==='complete')options.push(['Continue · Borrowed Air',()=>borrowedAir()]);
 if(commission(ledger))options.unshift([commission(ledger).name,projectBrief]);
 panel(chapter.title,[message,chapter.body].filter(Boolean).join(' '),[...options,['Bridge',bridge]]);
 const briefing=$('panel');briefing.classList.add('campaign-brief');
 briefing.querySelector('small').textContent='THE CHOIR LINE  /  SHIP LOG';
 const route=document.createElement('ol');route.className='convoy-route';route.setAttribute('aria-label','Convoy route');
 const phases=['signal','repeater','blockade','broadcast','complete'];
 for(const [index,name] of ['Distress call','Nacre relay','Orison blockade','Broadcast'].entries()){
  const step=document.createElement('li');step.textContent=name;
  const progress=phases.indexOf(chapter.stage);
  if(index<progress)step.className='completed';
  if(index===progress)step.setAttribute('aria-current','step');
  route.append(step)
 }
 $('choices').prepend(route)
}
function hearthDocked(){
 const pose=ledger.harbor?.position,s=g.mode==='journey'?g.journey:null;
 return sector===1&&ledger.harbor?.body===1&&ledger.harbor?.hull===g.ship&&s?.body?.id===1&&
  Array.isArray(pose)&&pose.length===3&&pose.every((v,i)=>Number.isFinite(v)&&Math.abs(v-s.p.toArray()[i])<.1)
}
function cargoDesk(message=''){
 const active=activeMarketManifest(ledger), options=[];
 let briefing='Manifest cargo for Hearth Exchange on Nacre. Secure the ship at N-04 to collect payment.';
 if(active){
  briefing=active.id+' · '+active.units+' '+resources[active.resource]+' reserved for Hearth N-04 · '+active.value+' credits on delivery.';
  options.push(['Cancel '+active.id,()=>cargoDesk(transact(draft=>cancelMarketManifest(draft,active.id).message))]);
  if(sector!==1)options.push(['Plot Nacre',()=>inspect(1)]);
  else options.push(['Hearth harbor',()=>hearth()]);
 }else{
  for(const [i,name] of resources.entries()){
   if(!ledger.ore[i])continue;
   const price=quote(i,1)+salePremium(ledger,i,1);
   options.push(['Manifest '+ledger.ore[i]+' '+name+' · '+price+' cr/unit',()=>cargoDesk(transact(draft=>createMarketManifest(draft,i,1,price).message))]);
  }
  if(!options.length)briefing+=' Your hold is empty. Descend below 30 m and use Extract to load local minerals.';
 }
 panel('Outbound cargo', [message,briefing].filter(Boolean).join(' '), [...options,['Bridge',bridge]]);
}
const freightQA = new URLSearchParams(location.search).get('freightQA') === '1' ? freightPlaytest() : null;
let freightReport;
if(freightQA) document.addEventListener('visibilitychange',()=>{if(document.hidden)freightQA.cancel()});
function recordFreightSale(id){
 const delivered=ledger.market?.receipts?.[id];
 if(!freightQA||!freightQA.approach||delivered?.status!=='settled')return;
 freightReport={recordedAt:new Date().toISOString(),browser:navigator.userAgent,
  viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},approach:freightQA.approach,
  delivery:{...delivered},credits:ledger.credits,hold:[...ledger.ore],receiving:marketInventory(ledger,1)};
}
function exchange(message=''){
 const active=activeMarketManifest(ledger),atHearth=hearthDocked(),buttons=[];
 if(sector===1&&atHearth){
  if(active){
   buttons.push(['Deliver '+active.id+' · '+active.units+' '+resources[active.resource],()=>exchange(transact(draft=>settleMarketManifest(draft,active.id,sector).message,()=>recordFreightSale(active.id)))]);
   buttons.push(['Cancel '+active.id,()=>exchange(transact(draft=>cancelMarketManifest(draft,active.id).message))])
  }else for(const [i,r] of resources.entries()){
   if(!ledger.ore[i])continue;
   const price=quote(i,sector)+salePremium(ledger,i,sector);
   buttons.push(['Manifest '+ledger.ore[i]+' '+r+' · '+price+' cr/unit',()=>exchange(transact(draft=>createMarketManifest(draft,i,sector,price).message))])
  }
 }else if(sector!==1)for(const [i,r] of resources.entries()){
  const units=unmanifestedUnits(ledger,i);
  if(!units)continue;
  const premium=salePremium(ledger,i,sector);
  buttons.push(['Sell '+units+' '+r+' · '+(quote(i,sector)+premium)+' cr/unit',()=>exchange(transact(draft=>{
   const extra=unmanifestedUnits(draft,i)*premium,base=sell(draft,i,sector);draft.credits+=extra;
   return base+(extra?' Guild premium: '+extra+' credits.':'')
  }))])
 }
 if(ledger.campaign.stage==='repeater'&&sector===1)buttons.unshift(['Fit convoy repeater · 4 ferrite',()=>exchange(transact(draft=>fitRepeater(draft,sector)))]);
 if(atHearth&&!active&&dispatchState(ledger)==='complete')buttons.unshift(['First Dispatch receipt · next mission',()=>firstDispatch()]);
 if(freightReport)buttons.push(['Save freight playtest report',()=>downloadFreightReport(freightReport)]);
 if(ledger.rack<4)buttons.push(['Fit cargo rack · '+45*(ledger.rack+1)+' cr',()=>exchange(transact(draft=>upgrade(draft)))]);
 const stock=marketInventory(ledger,1),manifest=active?' · Loaded '+active.id:'',access=sector===1&&!atHearth?' Land at Hearth N-04 to manifest and deliver cargo.':'';
 panel(g.world.name+' exchange',message+access+' Trade credits '+ledger.credits+' · Hold '+ledger.ore.join(' / ')+' · Capacity '+capacity(ledger)+manifest+' · Hearth receiving '+stock.join(' / '),[...buttons,[atHearth?'Return to berth':'Return to district',atHearth?hearth:freeport],['Bridge',bridge]])
}
function receipt(event){recordCrew(g.crew,crewStorage,event,g.world.name,ships[g.ship].name)}
function crewStation(){
 const c=g.crew;
 const last=c.landings && c.landings[c.landings.length-1];
 const observation=last?' Last landing: '+world(last.world,tick).name+', '+(last.latitude*180/Math.PI).toFixed(2)+'° lat, '+(last.longitude*180/Math.PI).toFixed(2)+'° lon.':'';
 const history=c.log.slice(-3).map(e=>e.event+' · '+e.world).join(' / ');
 panel('Astra · navigator','Crew '+c.id.slice(0,8)+' · '+c.visits+' completed scans. '+observation+' '+history,[
 ['Command a landing',orderLanding],['Landing atlas',landingAtlas],['Crew passport',passportPanel],
 ['Assign survey pilot',()=>{relieveNavigator(c);c.duty='survey';receipt('Accepted survey command');survey()}],
 ['Relieve pilot',()=>{relieveNavigator(c);receipt('Returned manual control');unpause()}],['Bridge',bridge]])
}
function passportPanel(){
 panel('Crew passport','Transfer Astra’s identity, recent log and landing atlas between local saves.',[
  ['Export passport',()=>{
   const url=URL.createObjectURL(new Blob([exportPassport(g.crew)],{type:'application/json'}));
   const link=document.createElement('a');link.href=url;link.download='astra-crew.json';link.click();
   setTimeout(()=>URL.revokeObjectURL(url),30000);
  }],
  ['Import passport',()=>{
   const input=document.createElement('input');input.type='file';input.accept='.json,application/json';
   input.onchange=async()=>{
    const file=input.files[0];if(!file)return;
    try{
     if(file.size>131072)throw Error('Passport is too large.');
     const raw=await file.text(),next=readPassport(raw),replace=next.id!==g.crew.id;
     panel('Review crew passport','Incoming navigator '+next.id+' · '+next.sequence+' recorded events. '+(replace?'Replaces this save’s navigator and releases their orders.':'Conflicting history will be rejected.'),[
      [replace?'Replace navigator':'Import memories',()=>{
       try{g.crew=importPassport(g.crew,raw,crewStorage,replace);crewStation();tell('Crew passport restored.')}
       catch(error){tell(error.message)}
      }],['Cancel',crewStation]]);
    }catch(error){tell(error.message)}
   };input.click();
  }],['Crew station',crewStation]]);
}
function takeHelm(){
 if(g.crew.duty==='helm'){relieveNavigator(g.crew);receipt('Captain took the helm')}
}
function landingAtlas(){
 const j=g.mode==='journey'?g.journey:null;
 const r=j?.p.clone().sub(j.body.center);
 const here=r?{world:j.body.id,longitude:Math.atan2(r.z,r.x),latitude:Math.asin(r.y/r.length()),radius:j.body.r}:null;
 const entries=landingEntries(g.crew,here);
 const rows=entries.map(e=>{
  const distance=e.distance===null?'':' · '+(e.distance/1000).toFixed(1)+' km along surface';
  return '#'+e.beat+'  '+world(e.world,tick).name+' · '+ships[e.hull].name+' · '+(e.latitude*180/Math.PI).toFixed(2)+'°, '+(e.longitude*180/Math.PI).toFixed(2)+'°'+distance
 });
 panel('Landing atlas',rows.length?rows.join('\n'):'Assign Astra a landing to record the world, hull and surface coordinates.',[['Crew station',crewStation],['Outbound cargo',()=>cargoDesk()],['Bridge',bridge]]);
 $('body').style.whiteSpace='pre-line';
}
function orderLanding(){
 launch();
 const flight=g.journey;
 panel('Astra · flight order','Choose a destination. Astra will take the helm, fly the approach and record the landing. Move the stick to take control.',[
 ...flight.system.map(body=>[body.name,()=>{
  assignLanding(g.crew,flight,g.ship,body.id);crewCheckpointAge=0;
  receipt('Took helm for '+body.name);unpause();tell('Astra has the helm for '+body.name+'.');
  comms.say('Astra [Helm]', `Landing sequence calculated for ${body.name}. Descent profile engaged.`, 'high', 'nav');
 }]),['Bridge',bridge]])
}
let districtOpen=false,previousFlight=null;
function rememberOrbit(){
 if(g.mode==='flight')previousFlight={worldId:g.world.id,x:g.x,z:g.z,enemies:g.enemies,shots:g.shots,impacts:g.impacts,spirit:g.spirit}
}
function survey(){
 const origin=g.mode==='journey'&&g.journey?.alt<3500?g.journey:null;
 if(origin){takeHelm();origin.harborApproach=false;}
 rememberOrbit();g.mode='survey';g.survey=createSurvey(g.world.id,g.ship,origin);unpause();
 tell('Steer with the stick. Hold climb or descend to change clearance.');
 comms.say('Astra [Sensors]', `Surface survey grid activated. Mineral resonance scanner online.`, 'normal', 'survey');
}
function transfer(){
 rememberOrbit();g.mode='navigation';g.trajectory=createTrajectory(g.world,g.ship);unpause();
 tell('Forward burns prograde. Back lowers your orbit. Left and right apply radial thrust.')
}
function returnFlight(){
 if(g.mode==='survey'&&g.survey?.frame&&g.journey&&toJourney(g.survey,g.journey)){g.mode='journey';unpause();tell('Continuing flight from survey coordinates.');return}
 if(previousFlight?.worldId===g.world.id){
  Object.assign(g,previousFlight);previousFlight=null;g.mode='flight';unpause()
 }else launch()
}
function freeport(){
 if(districtOpen)return;stop();districtOpen=true;overlay=true;
 label('help','');$('panel').hidden=true;$('controls').hidden=true;
 try{openFreeport({worldId:g.world.id,shipId:g.ship,onExchange:()=>{districtOpen=false;exchange()},onExit:()=>{districtOpen=false;bridge()}})}
 catch(error){districtOpen=false;bridge();tell('Freeport could not open.');console.error(error)}
}

function settingsMenu(){
  panel('Ship Systems & AI Core', 'Configure audio synthesizers, camera perspectives, and embodied AI co-pilot behaviors.', [
    [cameraMode==='chase'?'Camera: Chase Cam (Toggle)':'Camera: Cockpit Cam (Toggle)', ()=>{
      const next = cameraMode==='chase'?'cockpit':'chase';
      setCameraMode(next);
      if($('view-toggle'))$('view-toggle').textContent='CAM: '+next.toUpperCase();
      settingsMenu();
    }],
    ['Autopilot: '+(aiHarness.autopilotMode||'OFF').toUpperCase(), ()=>{
      const modes=[null,'combat','transit'];
      const next=modes[(modes.indexOf(aiHarness.autopilotMode)+1)%modes.length];
      aiHarness.setAutopilot(next);
      if($('ai-policy-badge'))$('ai-policy-badge').textContent='AUTOPILOT: '+(next||'OFF').toUpperCase();
      settingsMenu();
    }],
    ['Audio: Toggle Mute', ()=>{
      audio.setMuted(!audio.masterGain || audio.masterGain.gain.value > 0);
      settingsMenu();
    }],
    ['AI Neural Visualizer (Toggle)', ()=>{
      const el=$('ai-telemetry');
      if(el)el.hidden=!el.hidden;
      settingsMenu();
    }],
    ['Return to Bridge', bridge]
  ]);
}

function hearth(message=''){
 const s=g.mode==='journey'?g.journey:null,p=s&&harborFor(s.body,relief),status=harborStatus(p,s);
 const options=[];
 if(sector!==1)options.push(['Plot Nacre',()=>inspect(1)]);
 else if(!s)options.push(['Enter Nacre flight',()=>{launch();hearth()}]);
 else{
  if(wormholeAvailable(s,p,relief))options.push(['Use Hearth Exchange wormhole',()=>gateApproach(s,p,false)]);
  options.push(['Request N-04 approach',()=>{takeHelm();aiHarness.setAutopilot(null);requestApproach(s,p);unpause();tell('N-04 clearance granted. Manual input cancels approach.')}]);
  if(status?.ready){
   if(!hearthDocked())options.unshift(['Secure landing gear',()=>{
    const pose={...s,v:s.v.clone()};
    hearth(transact(draft=>dockHarbor(pose,p,draft,g.ship)?'Landing gear secured.':'Return to the landing envelope.',()=>{
     s.v.copy(pose.v);s.harborApproach=pose.harborApproach;receipt('Docked at Hearth Exchange N-04');
    }));
   }]);
   if(hearthDocked()){
    const job=commission(ledger),building=commissionedBuilding(ledger);
    if(job&&!building)options.push(['Build '+job.name+' · '+job.units+' '+job.cargo,()=>hearth(transact(draft=>commissionDelivery(draft,hearthDocked())))]);
    if(building==='depot')options.push(['Depot service · restore hull',()=>{g.hp=ships[g.ship].hull;hearth('Depot crew restored your hull.')}]);
    if(building==='mast')options.push(['Listen at mast · recall spirit',()=>{recharge=0;hearth('Your spirit answered. Summon ready.')}]);
    const exchangeOption=['Enter mineral exchange',()=>exchange()];
    if(dispatchState(ledger)==='loaded')options.unshift(exchangeOption);
    options.push(['Visit weapons & equipment store',()=>armory()]);
    if(dispatchState(ledger)!=='loaded')options.push(exchangeOption);
    options.push(['Repair hull · 15 cr',()=>hearth(transact(draft=>{
     if(g.hp>=ships[g.ship].hull)return 'Hull fully repaired.';
     if(draft.credits<15)return 'Insufficient credits.';
     draft.credits-=15;return 'Hull restored.';
    },()=>{g.hp=ships[g.ship].hull}))],['Depart N-04',()=>{
     const result=releaseBerth();if(result.status==='rejected')return hearth(result.message);
     s.harborApproach=false;s.aim=false;unpause();tell('Hold Climb to clear the pad.');
    }]);
   }
  }
 }
 panel('Hearth Exchange · N-04',[message,status?'Range '+Math.round(status.range)+' m · Pad clearance '+Math.round(status.height)+' m · Speed '+Math.round(status.speed)+' m/s. Dock within 34 m, 0–6 m above deck and below 3 m/s.':'Nacre planetary harbor. Fly to the physical landing pad for services.'].filter(Boolean).join(' '),[...options,['Bridge',bridge]]);
}
function armory(message=''){
 if(!hearthDocked())return hearth('Equipment dealer requires a secured N-04 berth.');
 const rows=catalog.map(item=>{
 const owned=ledger.armory.owned.includes(item.id);
 const selected=item.slot==='ship'?ledger.armory.ship[g.ship]===item.id:ledger.armory[item.slot]===item.id;
 return [item.name+' · '+(selected?'EQUIPPED':owned?'Equip':item.price+' cr')+(item.damage?' · Power '+item.damage:''),()=>armory(transact(draft=>owned?equip(draft,item.id,g.ship):purchase(draft,item.id)))];
 });
 panel('Hearth Armory',message+' · Trade credits '+ledger.credits+' · Ship: '+shipWeapon(ledger,g.ship).name+' · Ground: '+groundWeapon(ledger).name,[...rows,['Return to berth',hearth]]);
}
function disembark(){
 const s=createExpedition(g.journey,ledger);
 if(!s){tell('Land on solid terrain and slow below 2.5 m/s before disembarking.');return}
 takeHelm();aiHarness.setAutopilot(null);g.journey.harborApproach=false;g.journey.v.set(0,0,0);g.expedition=s;g.mode='surface';unpause();tell('Collect geological samples, disable sentinels and return to your ship.');
}
function boardSurface(){
 const s=g.expedition;if(!s)return;
 if(s.hp>0&&Math.hypot(s.x,s.z)>8){tell('Return within 8 metres of your ship.');return}
 const result=s.hp<=0?{message:'Emergency recovery. Expedition reward forfeited.'}:ledgerAction(draft=>settleExpedition({...s},draft));
 if(result.status==='rejected'){tell(result.message);return}
 g.expedition=null;g.mode='journey';unpause();tell(result.message);
}
let war=null,warJoining=false;
function gateApproach(j,p,toWarfront){
 if(!wormholeAvailable(j,p,relief)){tell('Wormhole unavailable outside its orbital corridor.');return}
 if(ledger.harbor){const result=releaseBerth();if(result.status==='rejected')return tell(result.message)}
 crossWormhole(j,p,relief);
 takeHelm();aiHarness.setAutopilot(null);
 if(!toWarfront&&j.body.id===1){freightQA?.start();freightReport=undefined}
 j.warRally=toWarfront;requestApproach(j,p);audio.warpJump();unpause();
 const veil=document.createElement('div');veil.className='gate-veil';veil.setAttribute('aria-hidden','true');
 document.body.append(veil);veil.addEventListener('animationend',()=>veil.remove(),{once:true});setTimeout(()=>veil.remove(),1000);
 receipt('Wormhole transit to '+p.name+' approach');
 tell('Wormhole crossed. Landing assist is guiding you to '+p.id+'.');
}
function planetaryBerth(body){return body.id===0?rallyFor(body):harborFor(body,relief)}
function warfront(message=''){
 const j=g.mode==='journey'?g.journey:null,p=j&&rallyFor(j.body),status=harborStatus(p,j);
 const opts=[];
 if(!j)opts.push(['Return to flight',()=>{launch();warfront()}]);
 else if(!p)opts.push(['Plot Aurelia via flight computer',selectDestination]);
 else{
  if(wormholeAvailable(j,p,relief))opts.push(['Use Relay Crown wormhole',()=>gateApproach(j,p,true)]);
  opts.push(['Request Relay Crown approach',()=>{takeHelm();aiHarness.setAutopilot(null);j.warRally=true;requestApproach(j,p);unpause();tell('Relay Crown approach engaged.') }]);
  if(status?.ready){
   const parked=ledger.harbor?.pad===p.id&&ledger.harbor.hull===g.ship;
   if(parked){
    opts.push(['Depart A-01',()=>{
     const released=releaseBerth();if(released.status==='rejected'){tell(released.message);return}
     j.aim=false;unpause();tell('Landing gear released. Hold Climb to leave Relay Crown.');
    }]);
   }else{
    opts.push(['Secure A-01 landing gear',()=>{
     const result=transact(draft=>dockHarbor(j,p,draft,g.ship)?'Landing gear secured at Relay Crown.':'Landing envelope lost.');
     warfront(result);
    }]);
   }
   opts.push(['Resume saved character',()=>joinWar()]);
   for(const f of FACTIONS)opts.push(['Enlist · '+f,()=>joinWar(f)]);
  }
 }
 panel('Aurelia · Relay Crown',message+' Land at A-01 to enter the networked faction war. The online inventory is server-owned and separate from offline saves. '+(status?'Range '+Math.round(status.range)+' m · Clearance '+Math.round(status.height)+' m':'Travel to Aurelia first.'),[...opts,['Bridge',bridge]]);
}
async function joinWar(faction){
 if(warJoining)return;warJoining=true;
 const j=g.journey,p=j&&rallyFor(j.body);
 if(!harborStatus(p,j)?.ready){warJoining=false;return warfront('Landing required.')}
 const client=new WarClient();
 panel('Connecting to Relay Crown','Authenticating your faction session…',[]);
 try{await client.connect(faction);war=client;g.expedition=client.makeSurface();j.v.set(0,0,0);j.harborApproach=false;j.warRally=false;g.mode='surface';unpause();tell('Faction network connected. Server controls your equipment and combat.')}
 catch(e){warfront('Network unavailable: '+e.message+'. Start npm run multiplayer on the game host.')}
 finally{warJoining=false}
}
function exitWar(){war?.close();war=null;g.expedition=null;g.mode='journey';unpause();tell('Returned to parked vessel. Online character stays in the warfront.')}
function warSupply(){
 const s=war?.snapshot;if(!s)return;
 const options=[];
 if(s.supply?.available){
  options.push(['Carbine · 5 salvage',()=>{war.enqueue('supply',{item:'carbine'});unpause()}],['Restore 50 health · 2 salvage',()=>{war.enqueue('supply',{item:'repair'});unpause()}]);
 }
 for(const item of ['pulse','carbine'])if(s.self.inventory[item])options.push(['Equip '+item,()=>{war.enqueue('equip',{item});unpause()}]);
 options.push(['Return to action',unpause]);
 panel('Frontline supply', (s.supply?.available?'Friendly secured outpost. ':'Capture a point and approach within 8 m; hostile presence blocks supplies. ')+ 'Salvage '+(s.self.inventory.salvage||0)+' · Equipped '+s.self.weapon,options);
}
function warLoot(){const s=war?.snapshot;if(!s)return;const l=s.loot.find(l=>Math.hypot(l.x-s.self.x,l.z-s.self.z)<=4);if(l)war.enqueue('loot',{id:l.id});else tell('No loot within 4 m.')}
function bridge(){
 if(g.mode==='interior'){panel('Carrier interior','Walkable bridge corridor. The aft hatch returns to the flight deck.',[['Resume interior walk',unpause],['Bridge console',()=>{const hit=interiorInteract(g.carrierInterior);if(hit==='bridge-console'){g.carrierInterior.bridgeAccessed=true;receipt('Carrier bridge accessed');tell('Bridge console online. Flight deck control remains with you.')}else tell('Move to the illuminated bridge console first.')}],['Exit to flight deck',leaveCarrierInterior]]);return}
 if(g.mode==='carrier'){panel('Carrier flight deck','Your ship is parked at the landing point.',[['Resume deck walk',unpause],['Return to ship',leaveCarrier]]);return}
 if(g.mode==='surface'&&war){panel('Relay Crown · online','Your online character remains vulnerable while this menu is open.',[['Resume',unpause],['Return to offline vessel',exitWar]]);return}

 if(g.mode==='surface'){panel('Surface expedition','Your vessel remains at the landing coordinates.',[['Resume',unpause],['Board vessel',boardSurface]]);return}

 if(g.convoy){panel('Mercy Bell escort','The engagement is paused.',[['Resume escort',unpause],['Withdraw escort',()=>endConvoy('withdrawn')]]);return}
 if(g.mode==='hangar'){hangar();return}
 panel(ships[g.ship].name+' bridge',g.world.name+' · '+save.claims.length+' claimed worlds on this device.',[
 ['Resume',unpause],['First Dispatch',()=>firstDispatch()],['The Choir Line',campaignLog],['Free flight',launch],...(location.protocol.startsWith('http')?[['Armada · Fleet warfare',openFleetSortie]]:[]),['Convoy defense',convoyBrief],['Combat patrol',patrol],['Crew station',crewStation],['Outbound cargo',()=>cargoDesk()],['Field station',()=>fieldStation()],['Hearth harbor',()=>hearth()],['Faction warfront',()=>warfront()],['Orbital navigation',transfer],['Surface survey',survey],['Enter freeport',freeport],['Star chart',chart],['Walk the deck',deck],['Settings & AI Core',settingsMenu],['Change ship',hangar]])
}
function escortRelay(){
 if(overlay||!g.convoy)return;
 const result=relaySpirit(g.convoy,g,recharge);
 if(result.restored){
   recharge=spiritCooldown(ledger,g.ship===2?13:21);
   audio.spiritSummon();
 }
 tell(result.message);
}
function summon(){
 if(recharge>0){tell('Spirit returns in '+Math.ceil(recharge)+'s');return}
 audio.spiritSummon();addCameraShake(0.4);
 g.spirit=8;recharge=spiritCooldown(ledger,g.ship===2?13:21);spiritFire=0;
 if(g.enemies.length&&blockadeActive(ledger,sector)){
   g.blockadeLink=true;tell('Nine Lanterns identified. Clear the blockade.');
   comms.say('Ship Spirit', 'I remember the convoy roll call. The lost ships hear us.', 'urgent', 'spirit');
 } else {
   tell('Your spirit has joined the battle.');
   comms.say('Astra [Spirit]', 'Spirit companion deployed. Autonomous combat shielding active.', 'high', 'spirit');
 }
}
function interact(){
 if(g.mode==='surface'&&war){warLoot();return}
 if(g.mode==='surface'){tell(interactGround(g.expedition,ledger));return}
 if(g.mode==='carrier'){leaveCarrier();return}
 if(g.mode==='interior'){
  const hit=interiorInteract(g.carrierInterior);
  if(hit==='bridge-console'){g.carrierInterior.bridgeAccessed=true;receipt('Carrier bridge accessed');tell('Bridge console online. Carrier systems acknowledge your crew.');actions();return}
  if(hit==='flight-deck-hatch'){leaveCarrierInterior();return}
  tell('Move toward the illuminated console or aft hatch.');return
 }
 if(g.mode==='journey'){selectDestination();return}
 if(g.mode==='survey'||g.mode==='navigation'){returnFlight();return}
 if(g.mode==='deck'){if(g.z>-4){tell('Approach the forward helm.');return}launch();return}
 if(g.convoy)return;
 if(g.enemies.length){tell('Clear the orbital patrol first.');return}
 if(!save.claims.includes(sector)){
   save.claims.push(sector);persist();tell(g.world.name+' claimed. Fleet repaired.');
   audio.uiClick('confirm');
   g.hp=ships[g.ship].hull;actions()
 } else chart()
}
function actions(){
 document.body.classList.toggle('ground-combat',g.mode==='surface'&&!overlay);$('world-steer').querySelector('span').textContent=g.mode==='surface'?'AIM':'STEER';
 document.body.classList.toggle('world-flight',['journey','carrier','interior'].includes(g.mode)&&!overlay);document.body.classList.toggle('carrier-walk',g.mode==='carrier'&&!overlay);document.body.classList.toggle('carrier-interior',g.mode==='interior'&&!overlay);$('world-drive').textContent=g.journey?.cruise?'TRANSIT':'COMBAT';$('world-carrier').textContent=g.mode==='carrier'?'BOARD SHIP':g.mode==='interior'?'FLIGHT DECK':'CARRIER';document.body.classList.remove('journey-tools-open');$('journey-tool-toggle').setAttribute('aria-expanded','false');
 const a=$('actions'),previous=document.activeElement;
 const focused=a.contains(previous)?previous.textContent:null;
 buttonFlightHolds.clear();a.replaceChildren();renderActions(a);
 if(focused&&!focusPending&&!overlay&&!districtOpen){
  const next=[...a.querySelectorAll('button')].find(b=>b.textContent===focused);
  (next||$('controls')).focus({preventScroll:true});
 }
}
function holdFlightButton(label,key,a,onPress){
 const b=button(label,()=>{},a);
 b.setAttribute('aria-keyshortcuts',key.toUpperCase());
 b.title='Hold '+key.toUpperCase()+', Space or Enter';
 const set=(source,active)=>{
  const holds=buttonFlightHolds.get(b)||new Set();
  if(active){if(!holds.has(source))onPress?.();holds.add(source);}else holds.delete(source);
  if(holds.size)buttonFlightHolds.set(b,holds);else buttonFlightHolds.delete(b);
 };
 b.onpointerdown=e=>{
  if(e.button!==0)return;
  b.setPointerCapture(e.pointerId);set(e.pointerId,true);
 };
 b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>set(e.pointerId,false);
 b.onkeydown=e=>{
  if(![' ','Enter'].includes(e.key)||e.ctrlKey||e.metaKey||e.altKey||e.isComposing)return;
  e.preventDefault();
  if(!e.repeat)set('keyboard',true);
 };
 b.onkeyup=e=>{
  if(![' ','Enter'].includes(e.key))return;
  e.preventDefault();set('keyboard',false);
 };
 b.onblur=()=>set('keyboard',false);
 b.dataset.flightKey=key;
}
function renderActions(a){
 if(g.mode==='surface'&&war){holdFlightButton('Fire','fire',a,()=>{groundFireLatch=true});button('Loot',warLoot,a);button('Capture',()=>war.enqueue('capture'),a);button('Reload',()=>war.enqueue('reload'),a);button('Mouse aim',()=>{document.body.requestPointerLock?.()},a);button('Supply',warSupply,a);button('Respawn',()=>war.enqueue('respawn'),a);button('Exit warfront',exitWar,a);return}
 if(g.mode==='surface'){button('Collect sample',interact,a);holdFlightButton('Fire','fire',a,()=>{groundFireLatch=true});button('Reload',()=>reloadExpedition(g.expedition,ledger),a);button('Mouse aim',()=>document.body.requestPointerLock?.(),a);button('Board vessel',boardSurface,a);return}
 if(g.mode==='carrier'){button('Enter carrier interior',enterCarrierInterior,a);button('Return to parked vessel',leaveCarrier,a);return}
 if(g.mode==='interior'){button('Bridge console',()=>interact(),a);button('Exit to flight deck',leaveCarrierInterior,a);return}
 if(g.mode==='journey'){
  if(dispatchState(ledger)==='loaded')button('Dispatch',()=>firstDispatch(),a);
  for(const [label,key] of [['Climb','u'],['Descend','j'],['Pitch up','i'],['Pitch down','k']]){
   holdFlightButton(label,key,a)
  }
  button('Extract',()=>{
   const s=g.journey;if(s.alt>30)return tell('Descend below 30 metres to collect local resources.');
   const local=s.p.clone().sub(s.body.center);
   const site='field/'+local.toArray().map(v=>Math.floor(v/250)).join('/');
   tell(transact(draft=>extract(draft,sector,site)))
  },a);
  button('Disembark',disembark,a);if(g.journey.body.id===0)button('Warfront',()=>warfront(),a);button('Bearing',selectDestination,a);button('Harbor',()=>hearth(),a);
  if(g.journey.alt<3500){
   button('Survey descent',()=>{
    survey();
    tell('Entering atmospheric survey corridor.');
    comms.say('Astra [Transition]','Orbital descent confirmed. Engaging low-altitude survey grid.','high','survey');
   },a);
  }
  button(g.journey.cruise?'Combat drive':'Engage cruise',toggleDrive,a);
  button('Newtonian flight',()=>{takeHelm();g.journey.tenderApproach=false;g.journey.harborApproach=false;g.journey.cruise=false;g.journey.tactical=false;actions()},a);
  return
 }
 if(g.mode==='navigation'){
  button('Time ×'+g.trajectory.warp,()=>{g.trajectory.warp=g.trajectory.warp===20?100:g.trajectory.warp===100?1:20;actions()},a);
  button('Descend',survey,a);button('Freeport',freeport,a);button('Patrol',patrol,a);return
 }
 if(g.mode==='survey'){
  for(const [label,key] of [['Climb','u'],['Descend','j']]){
   holdFlightButton(label,key,a)
  }
  button('Extract',harvest,a);button('Return to orbit',returnFlight,a);return
 }
 if(g.mode==='deck'){
   button('Take helm',interact,a);button('The Choir Line',campaignLog,a);button('Chart',chart,a)
 } else {
   const b=button('Fire',()=>{if(!overlay)shoot()},a);
   b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);keys.add('fire')};
   b.onlostpointercapture=()=>keys.delete('fire');
   button('Spirit',summon,a);
   if(g.convoy)button('Shield relay',escortRelay,a);
   if(!g.convoy)button(save.claims.includes(sector)?'Chart':'Claim',interact,a)
 }
}

function shoot(){
 if(g.mode==='surface'&&war){war.enqueue('fire');return}
 if(g.mode==='surface'){fireGround(g.expedition,ledger);return}
 if(g.mode!=='flight'||fire>0)return;
 const weapon=shipWeapon(ledger,g.ship);
 fire=ships[g.ship].fire*weapon.rate;
 audio.laser(false);
 addCameraShake(0.06);
 g.shots.push({x:g.x,z:g.z-1,dx:0,dz:-weapon.speed,enemy:false,damage:weapon.damage})
}

// Global action listeners for AI Agents
window.addEventListener('ai-action-fire', ()=>{ if(!overlay)shoot(); });
window.addEventListener('ai-action-summon', ()=>{ if(!overlay)summon(); });

function update(dt){
 clock+=dt;notice-=dt;
 if(notice<=0&&$('feedback').textContent&&!$('feedback').classList.contains('flight-fault'))$('feedback').textContent='';
 const now=cycle();if(now!==tick){tick=now;g.world=world(sector,tick)}
 
 // Step AI agent harness & comms checks
 comms.checkAstra(g, clock);
 aiHarness.updateAutopilot(dt);

 if(overlay){if(war&&g.mode==='surface')war.step(g.expedition,{cancelFire:true},performance.now(),dt);return}
 const x=combineAxis(driveStick.x,Number(keys.has('d')||keys.has('arrowright'))-Number(keys.has('a')||keys.has('arrowleft'))),
       z=combineAxis(driveStick.y,Number(keys.has('s')||keys.has('arrowdown'))-Number(isHeld('w')||keys.has('arrowup')||throttleHeld)),
       mag=Math.max(1,Math.hypot(x,z)),speed=g.mode==='deck'?3.8:ships[g.ship].speed;

 // Audio engine hum update
 const throttleRatio = Math.min(1,Math.abs(z));
 // Audio is optional: a suspended/interrupted mobile AudioContext must never stop flight.
 try{audio.updateEngine(throttleRatio,g.mode==='journey'?Math.min(4,(g.journey?.v.length()||0)/10000):0.3,g.mode==='journey'&&g.journey?.cruise)}catch{ /* Audio interruption is nonfatal. */ }

 if(g.mode==='surface'&&war){const locked=!!document.pointerLockElement;const sendAim=locked&&!war.busy&&!war.pending&&performance.now()>=war.next;const turn=locked?(sendAim?Math.max(-1,Math.min(1,warMouseTurn)):0):combineAxis(driveStick.active?0:x/mag,steer.x);war.step(g.expedition,{turn,drive:-z/mag,strafe:locked||driveStick.active?x/mag:0,sprint:keys.has('shift'),fire:groundFireLatch||isHeld(' ')||isHeld('fire')},performance.now(),dt);groundFireLatch=false;if(sendAim)warMouseTurn-=turn;return}
 if(g.mode==='surface'){const locked=!!document.pointerLockElement,turn=locked?Math.max(-1,Math.min(1,warMouseTurn)):combineAxis(driveStick.active?0:x/mag,steer.x);stepExpedition(g.expedition,{turn,drive:-z/mag,strafe:locked||driveStick.active?x/mag:0,sprint:keys.has('shift'),fire:groundFireLatch||isHeld(' ')||isHeld('fire')},dt,ledger);groundFireLatch=false;if(locked)warMouseTurn-=turn*dt/.125;if(Math.abs(warMouseTurn)<.001)warMouseTurn=0;if(g.expedition.hp<=0)boardSurface();return}
 if(g.mode==='carrier'){walkTender(g.carrierWalk,dt,{turn:combineAxis(driveStick.active?0:x/mag,steer.x),drive:-z/mag,strafe:driveStick.active?x/mag:0});return}
 if(g.mode==='interior'){stepInterior(g.carrierInterior,dt,{turn:combineAxis(driveStick.active?0:x/mag,steer.x),drive:-z/mag,strafe:driveStick.active?x/mag:0});return}
 if(g.mode==='journey'){
  const s=g.journey,turn=combineAxis(driveStick.active?0:x/mag,steer.x),pitch=combineAxis(Number(isHeld('i'))-Number(isHeld('k')),-steer.y),near=s.alt<10000;
  const manual={turn,drive:-z/mag,strafe:driveStick.active?x/mag:0,pitch:near?0:pitch,lift:combineAxis(Number(isHeld('u'))-Number(isHeld('j')),near?pitch:0),brake:brakeHeld||isHeld('brake')||isHeld('b')};
  if(turn||pitch||manual.strafe||manual.lift)s.aim=false;
  if(Object.values(manual).some(Boolean)){
   if(ledger.harbor){const result=releaseBerth();if(result.status==='rejected'){stop();tell(result.message);return}}
   s.harborApproach=false;s.warRally=false;s.tenderApproach=false;s.tenderStage=null;
  }
  if(g.crew.duty==='helm'&&Object.values(manual).some(Boolean)){takeHelm();s.aim=false}
  if(s.tenderApproach){if(advanceTender(s,dt)){tell('Carrier touchdown confirmed. Tap Carrier to board.');actions()}}
  else if(s.harborApproach){
   if(advanceApproach(s,planetaryBerth(s.body),dt,relief)){if(s.body.id===1)freightQA?.landed();tell(s.warRally?'Relay Crown landing envelope reached. Open Warfront.':'N-04 landing envelope reached. Open Harbor to secure landing gear.');s.warRally=false;actions()}
  }else if(g.crew.duty==='helm'){
   const event=advanceLanding(g.crew,s,dt);
   crewCheckpointAge+=dt;
   if(event){recordCrew(g.crew,crewStorage,event,s.body.name,ships[g.ship].name);tell(event)}
   else if(crewCheckpointAge>=3||s.body.id!==sector){saveCrewPose();crewCheckpointAge=0}
  }else travel(s,dt,{...manual,manual:true,tactical:!!s.tactical});
  g.bank=manual.turn;
  if(encounterRange(s.encounter,s)<14000&&s.alt>85000){const e=s.encounter,damage=stepEncounter(e,s,dt,keys.has(' ')||keys.has('fire'));if(damage){g.hp=Math.max(0,g.hp-damage);audio.impact(false);addCameraShake(.2);}if(g.hp<=0){panel('Vessel lost','Your escape pod is secure. Relaunch from the hangar.',[['Return to hangar',()=>{g.journey=null;g.hp=ships[g.ship].hull;hangar()}]]);return;} }
  if(sector!==s.body.id){s.navTender=null;if(!g.encounterCache)g.encounterCache=new Map();if(s.encounter)g.encounterCache.set(s.encounter.bodyId,s.encounter);const staging=newJourney(s.body.id);staging.p.x-=3800;s.encounter=g.encounterCache.get(s.body.id)||createEncounter(staging);if(ledger.harbor)releaseBerth();sector=save.sector=s.body.id;g.world=world(sector,tick);persist()}return
 }

 const yaw=g.mode==='deck'?g.yaw:0,mx=Math.cos(yaw)*x+Math.sin(yaw)*z,mz=-Math.sin(yaw)*x+Math.cos(yaw)*z;
 if(g.mode==='survey'){
   const manual={turn:x/mag,throttle:-z/mag,lift:Number(isHeld('u'))-Number(isHeld('j'))};
   if(g.crew.duty==='survey'&&(x||z||manual.lift)){g.crew.duty='standby';receipt('Manual override')}
   const count=g.survey.scans,site=g.survey.site;advanceSurvey(g.survey,dt,g.crew.duty==='survey'?pilot(g.survey):manual);
   if(g.survey.scans>count){
     g.survey.lastSample={...site,id:count};
     if(g.crew.duty==='survey')harvest();
     if(g.crew.duty==='survey')g.crew.visits++;
     receipt('Survey logged');
   }
   return
 }
 if(g.mode==='navigation'){if(stepTrajectory(g.trajectory,dt*g.trajectory.warp,x/mag,-z/mag)==='entry')survey();return}
 g.bank=x/mag;const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 g.x=clamp(g.x+mx/mag*dt*speed,g.mode==='deck'?-2.4:-9,g.mode==='deck'?2.4:9);
 g.z=clamp(g.z+mz/mag*dt*speed,g.mode==='deck'?-6.6:-5,7);

 if(g.mode==='deck')return;
 g.impacts=g.impacts.filter(f=>(f.life-=dt)>0);fire-=dt;recharge=Math.max(0,recharge-dt);g.spirit=Math.max(0,g.spirit-dt);spiritFire-=dt;enemyFire-=dt;
 if(keys.has('fire')||keys.has(' '))shoot();

 if(g.convoy){
  const torpedo=maneuverRaiders(g.convoy,g.enemies,g,dt,clock);
  if(torpedo){g.shots.push(torpedo);audio.laser(true);tell('Torpedo away. Cover Mercy Bell!')}
 }else for(const e of g.enemies){e.x+=Math.cos(clock+e.phase)*dt*1.6;e.z=e.base+Math.sin(clock*.5+e.phase)*.7}
 if(g.enemies.length&&enemyFire<=0){
   enemyFire=1.6;const e=g.enemies[Math.floor(clock)%g.enemies.length];
   const target=g.convoy?convoyTarget(g.convoy,g):g,d=Math.hypot(target.x-e.x,target.z-e.z)||1;
   audio.laser(true);
   g.shots.push({x:e.x,z:e.z,dx:(target.x-e.x)/d*7,dz:(target.z-e.z)/d*7,enemy:true})
 }
 if(g.spirit>0&&spiritFire<=0&&g.enemies.length){
   spiritFire=.8;const e=g.enemies[0],x=g.x+1.9,d=Math.hypot(e.x-x,e.z-g.z)||1;
   audio.laser(false);
   g.shots.push({x,z:g.z,dx:(e.x-x)/d*21,dz:(e.z-g.z)/d*21,enemy:false})
 }

 g.shots=g.shots.filter(b=>{
   b.x+=b.dx*dt;b.z+=b.dz*dt;
   if(b.enemy&&Math.hypot(b.x-g.x,b.z-g.z)<1){
     g.hp-=Math.max(1,(b.torpedo?35:12)-armorAbsorb(ledger));
     audio.impact(true);addCameraShake(0.35);
     g.impacts.push({x:b.x,z:b.z,life:.25,duration:.25});return false
   }
   if(g.convoy&&hitConvoy(g.convoy,b)){
     g.impacts.push({x:b.x,z:b.z,life:.35,duration:.35});return false
   }
   if(!b.enemy){
     const e=g.enemies.find(e=>e.hp>0&&Math.hypot(b.x-e.x,b.z-e.z)<1.24);
     if(e){
       e.hp=Math.max(0,e.hp-(b.damage||1));
       const duration=e.hp===0?.58:.22;
       audio.impact(e.hp===0);addCameraShake(e.hp===0?0.2:0.08);
       g.impacts.push({x:b.x,z:b.z,life:duration,duration});return false
     }
   }
   return Math.abs(b.x)<25&&b.z>-27&&b.z<18
 });

 const n=g.enemies.length;g.enemies=g.enemies.filter(e=>e.hp>0);
 if(g.convoy){
  const result=convoyOutcome(g.convoy,g.hp,g.enemies.length);
  if(result==='reinforcements'){g.enemies=convoyRaiders(2);tell('Second wave inbound. Hold the lane.')}
  else if(result!=='fighting')endConvoy(result);
  return
 }
 if(n&&!g.enemies.length){
  if(g.hp>0&&blockadeActive(ledger,sector)){
   if(g.blockadeLink)tell(saveConvoy())
   else tell('Signal lost. Re-enter the Orison blockade and summon your spirit before the last ship falls.')
  }else tell('Orbit secured. Claim this world.')
 }
 if(g.hp<=0){
   g.hp=0;
   audio.impact(true);
   panel('Escape pod recovered','Your spirit guided the pod home. Previously claimed worlds remain in your fleet.',[['Return to hangar',hangar]])
 }
}

$('menu').onclick=()=>{if(g.hp<=0)hangar();else bridge()};

// Header Camera & AI buttons
const viewToggle = $('view-toggle');
if(viewToggle){
  viewToggle.onclick=()=>{
    const next = cameraMode === 'chase' ? 'cockpit' : 'chase';
    setCameraMode(next);
    viewToggle.textContent = 'CAM: ' + next.toUpperCase();
    audio.uiClick('click');
  };
}
const aiToggle = $('ai-toggle');
if(aiToggle){
  aiToggle.onclick=()=>{
    const el=$('ai-telemetry');
    if(el)el.hidden=!el.hidden;
    audio.uiClick('click');
  };
}

// Comms Display Subscriber
let commsTimer = null;
comms.subscribe(entry => {
  const commsBox = $('astra-comms');
  const senderEl = $('comms-sender');
  const textEl = $('comms-text');
  if (commsBox && senderEl && textEl) {
    senderEl.textContent = entry.sender;
    textEl.textContent = entry.text;
    commsBox.hidden = false;
    audio.uiClick('confirm');
    clearTimeout(commsTimer);
    commsTimer = setTimeout(() => { commsBox.hidden = true; }, 4500);
  }
});

// Setup Neural telemetry visualizer bars
const neuralBars = $('neural-bars');
if(neuralBars && neuralBars.children.length === 0){
  for(let i=0; i<32; i++){
    const bar = document.createElement('div');
    bar.className = 'neural-bar';
    neuralBars.appendChild(bar);
  }
}

let warMouseTurn=0;
document.addEventListener('mousemove',e=>{if(document.pointerLockElement&&g.mode==='surface'&&!overlay)warMouseTurn=Math.max(-4,Math.min(4,warMouseTurn+e.movementX*.045))});
document.addEventListener('mousedown',e=>{if(document.pointerLockElement&&g.mode==='surface'&&e.button===0&&!overlay){keys.add('fire');groundFireLatch=true}});
document.addEventListener('mouseup',e=>{if(e.button===0)keys.delete('fire')});
document.addEventListener('pointerlockchange',()=>{if(!document.pointerLockElement){warMouseTurn=0;keys.delete('fire')}});
const driveStick={x:0,y:0,active:false},steer={x:0,y:0,active:false};
const clearDrive=bindStick($('stick'),driveStick,{centered:true,onStart:()=>{try{audio.resume()}catch{}}});
const clearSteer=bindStick($('world-steer'),steer);
let throttleHeld=false,brakeHeld=false;
const clearThrottle=bindContact($('world-thrust'),{start:()=>{throttleHeld=true;$('world-thrust').classList.add('held')},end:()=>{throttleHeld=false;$('world-thrust').classList.remove('held')}});
const clearBrake=bindContact($('world-brake'),{start:()=>{brakeHeld=true;$('world-brake').classList.add('held')},end:()=>{brakeHeld=false;$('world-brake').classList.remove('held')}});
$('journey-tool-toggle').onclick=()=>{const open=!document.body.classList.contains('journey-tools-open');document.body.classList.toggle('journey-tools-open',open);$('journey-tool-toggle').setAttribute('aria-expanded',String(open));stop()};
$('world-drive').onclick=toggleDrive;
$('world-land').onclick=landMenu;
$('world-nav').onclick=selectDestination;
$('world-carrier').onclick=()=>g.mode==='carrier'?leaveCarrier():g.mode==='interior'?leaveCarrierInterior():carrierMenu();
const worldFire=$('world-fire');
// A press is a shot request, not a transient frame-level hold. Touchscreens
// may dispatch both touch and pointer events; only the first begins the hold.
function beginWorldFire(){
 if(overlay||districtOpen||keys.has('fire'))return;
 keys.add('fire');
 if(g.mode==='surface'){
  if(war)war.fireQueued=true;else fireGround(g.expedition,ledger);
 }
 audio.resume();
}
function endWorldFire(){keys.delete('fire')}
worldFire.onpointerdown=e=>{
 if(e.button!==0)return;
 e.preventDefault();beginWorldFire();
 try{worldFire.setPointerCapture(e.pointerId)}catch{/* Touch fallback remains active. */}
};
worldFire.onpointerup=worldFire.onpointercancel=worldFire.onlostpointercapture=endWorldFire;
worldFire.addEventListener('touchstart',e=>{e.preventDefault();beginWorldFire()},{passive:false});
for(const type of ['touchend','touchcancel'])worldFire.addEventListener(type,e=>{e.preventDefault();endWorldFire()},{passive:false});
// The native button remains operable by keyboard and assistive technology.
worldFire.onclick=e=>{if(e.detail===0){beginWorldFire();endWorldFire()}};
const flightKeys=new Set(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','i','k','u','j',' ','shift','b']);
const actionKeys=new Set(['e','f','v','escape','r','c']);
window.addEventListener('keydown',e=>{
  const target=e.target;
  if(e.defaultPrevented||overlay||districtOpen||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||
     target?.isContentEditable||target?.closest?.('input,textarea,select,[role="textbox"]'))return;
  const k=e.key.toLowerCase(),nativeKey=k===' '||k.startsWith('arrow');
  if(!flightKeys.has(k)&&!actionKeys.has(k))return;
  if(nativeKey&&target?.closest?.('button,a[href],summary,[role="button"],[role="link"],[role="slider"]'))return;
  if(nativeKey)e.preventDefault();
  // A repeat after focus is restored is not a fresh decision to move.
  if(e.repeat)return;
  audio.resume();
  if(flightKeys.has(k)){keys.add(k);if(k===' '&&g.mode==='surface')groundFireLatch=true;return}
  if(k==='e'&&g.mode==='flight')summon();
  if(k==='r'&&g.convoy&&!e.repeat)escortRelay();
  if(k==='f')interact();
  if(g.mode==='surface'&&k==='r'){if(war)war.enqueue(war.snapshot.self.hp<=0?'respawn':'reload');else reloadExpedition(g.expedition,ledger);}
  if(g.mode==='surface'&&war&&k==='c')war.enqueue('capture');
  if(k==='v'){
    const next=cameraMode==='chase'?'cockpit':'chase';
    setCameraMode(next);
    if(viewToggle)viewToggle.textContent='CAM: '+next.toUpperCase();
    audio.uiClick('click');
  }
  if(k==='escape')bridge();
});
window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
window.addEventListener('blur',()=>{stop();if(war)war.fireQueued=false;});
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden)return;
  stop();
  if(!overlay&&!districtOpen)bridge();
});

hangar();
let previous=performance.now(),hud='',lastRender=-Infinity;
const touchDevice=matchMedia('(any-pointer:coarse)').matches||navigator.maxTouchPoints>0;
let simulationFailed=false;
function simulate(now){
 const elapsed=Math.max(0,Math.min(.5,(now-previous)/1000));previous=now;
 if(simulationFailed||document.hidden)return;
 try{if(g.mode==='journey'||g.mode==='carrier'){let remain=elapsed;while(remain>1e-6){const dt=Math.min(.025,remain);update(dt);remain-=dt}}else update(Math.min(.05,elapsed))}
 catch(error){simulationFailed=true;stop();console.error('Flight simulation stopped',error);tell('Flight system stopped. Reload to recover.');$('feedback').classList.add('flight-fault');}
}
// Timers update the physical state even when the GPU presents fewer frames.
setInterval(()=>simulate(performance.now()),25);
function label(id,value){const el=$(id);if(el&&el.textContent!==value)el.textContent=value}

let physicalCockpit=false,worldReady=false;
function updateFlightInstruments(){
 const el=$('flight-instruments');if(!el)return;
 const s=g.mode==='journey'&&!overlay&&!districtOpen?g.journey:null;
 el.hidden=!s;
 if(!s)return;
 el.classList.toggle('cockpit-frame',cameraMode==='cockpit'&&!physicalCockpit);
 const normal=s.p.clone().sub(s.body.center).normalize();
 const port=s.harborApproach?(planetaryBerth(s.body)):null;
 const tender=s.tenderApproach?s.tender:s.navTender;
 const bearing=(port?port.position:tender?tender.pad:s.target.center).clone().sub(s.p);
 const vertical=s.v.dot(normal),north=normal.clone().multiplyScalar(-normal.y);north.y+=1;
 if(north.lengthSq()<1e-10)north.set(0,0,1);north.normalize();
 const east=north.clone().cross(normal).normalize(),heading=Math.atan2(s.forward.dot(east),s.forward.dot(north))*180/Math.PI;
 const format=n=>Math.round(n).toLocaleString('en-US');
 label('flight-speed',s.v.length()>=1000?(s.v.length()/1000).toFixed(1)+' km/s':format(s.v.length())+' m/s');
 label('flight-alt',s.alt>=1000?format(s.alt/1000)+' km':format(s.alt)+' m');
 label('flight-vs',(vertical>=0?'+':'')+format(vertical)+' m/s');
 label('flight-heading',String(Math.round((heading+360)%360)%360).padStart(3,'0')+'°');
 label('flight-target',port?(port.name+' '+port.id).toUpperCase():tender?tender.name.toUpperCase():s.target.name.toUpperCase());
 const distance=Math.max(0,bearing.length()-(port||tender?0:s.target.r));
 label('flight-distance',distance<1000?format(distance)+' m':format(distance/1000)+' km');
 label('flight-drive',s.cruise?'TRANSIT':s.tactical?'COMBAT DRIVE':'NEWTONIAN');
 label('flight-throttle',brakeHeld||keys.has('b')?'BRAKING':throttleHeld||keys.has('w')||keys.has('arrowup')||driveStick.y<-.12?'THRUST '+Math.round(100*Math.min(1,throttleHeld||keys.has('w')||keys.has('arrowup')?1:-driveStick.y))+'%':driveStick.y>.12?'REVERSE '+Math.round(100*driveStick.y)+'%':Math.abs(driveStick.x)>.12?'STRAFING':'NEUTRAL');
 label('flight-hull',Math.round(100*Math.max(0,g.hp)/ships[g.ship].hull)+'%');
 const mark=$('flight-marker');
 if(mark){
 const z=bearing.dot(s.forward),up=s.right.clone().cross(s.forward).normalize();
 mark.hidden=false;
 const markerRight=bearing.dot(s.right),markerUp=bearing.dot(up),projectDepth=Math.max(1,Math.abs(z));
 mark.firstElementChild.textContent=z>0?'◇':'↶';
 mark.style.left=(z>0?Math.max(8,Math.min(92,50+markerRight*innerHeight*.83/projectDepth/innerWidth*100)):markerRight<0?8:92)+'%';
 mark.style.top=Math.max(22,Math.min(70,50-markerUp*.83/projectDepth*100))+'%';
 }
}
function updateCockpitHUD(){
  const bracket = $('target-bracket');
  if(!bracket)return;
  if(g.mode==='flight' && g.enemies && g.enemies.length > 0 && !overlay){
    const e = g.enemies[0];
    const screenX = innerWidth * 0.5 + (e.x - g.x) * (innerWidth * 0.04);
    const screenY = innerHeight * 0.42 + (e.z - g.z) * (innerHeight * 0.015);
    bracket.hidden = false;
    bracket.style.left = Math.max(40, Math.min(innerWidth-40, screenX)) + 'px';
    bracket.style.top = Math.max(80, Math.min(innerHeight-80, screenY)) + 'px';
    const dist = Math.hypot(e.x - g.x, e.z - g.z) * 45;
    const distEl = bracket.querySelector('.target-dist');
    if(distEl)distEl.textContent = Math.round(dist) + 'm';
  } else {
    bracket.hidden = true;
  }

  // Update AI Telemetry Panel
  const telemetry = $('ai-telemetry');
  if(telemetry && !telemetry.hidden){
    const spd = g.mode==='journey' ? (g.journey?.v.length()||0) : g.mode==='survey' ? Math.hypot(g.survey?.vx||0, g.survey?.vz||0) : (keys.size?ships[g.ship].speed:0);
    const alt = g.mode==='journey' ? (g.journey?.alt||0) : g.mode==='survey' ? (g.survey?.clearance||0) : 142000;
    label('ai-stat-spd', Math.round(spd).toLocaleString() + ' m/s');
    label('ai-stat-alt', alt < 1000 ? Math.round(alt)+'m' : Math.round(alt/1000)+'km');
    label('ai-stat-hdg', Math.round(((g.yaw||0)*180/Math.PI + 360)%360) + '°');
    label('ai-stat-tgt', g.enemies?.length ? 'HOSTILE x'+g.enemies.length : g.journey?.target?.name || 'CLEAR');

    // Animate neural bars
    if(neuralBars){
      const bars = neuralBars.children;
      for(let i=0; i<bars.length; i++){
        const h = Math.abs(Math.sin(clock*3 + i*0.4)) * 20 + 2;
        bars[i].style.height = h + 'px';
      }
    }
  }
}

function groundMagazine(s){const w=expeditionWeapon(s,ledger);return w.name.toUpperCase()+' '+(w.reloadMs>0?'RECHARGING':w.charge+'/'+w.capacity)}
function frame(now){
  freightQA?.frame(now,!document.hidden&&!overlay&&g.mode==='journey'&&g.journey.body.id===1&&g.journey.harborApproach);
  requestAnimationFrame(frame);
  if(touchDevice&&now-lastRender<32)return;lastRender=now;
  try{
  g.canLook=!overlay||g.mode==='hangar';
  if(!districtOpen){
    const interior=drawCarrierInterior(g.mode==='interior'?g.carrierInterior:null,now);
    const orbit=interior?false:drawWorldOrbit(g.mode==='carrier'?tenderEye(g.journey,g.carrierWalk):g.mode==='journey'?g.journey:null,g,now,cameraMode==='cockpit');
    drawJourney(g.mode==='journey'&&!orbit?g.journey:null,now,stationFor(ledger,sector),commissionedBuilding(ledger));
    drawSurface(g.mode==='surface'?g.expedition:null,g.ship);
    if(g.mode==='surface')showTrajectory(null);
    else if(g.mode==='journey'||g.mode==='carrier')showTrajectory(null);
    else if(g.mode==='navigation')showTrajectory(g.trajectory);
    else{showTrajectory(null);render(g,clock)}
  }
  let cross=$('war-crosshair');if(!cross){cross=document.createElement('div');cross.id='war-crosshair';cross.textContent='+';document.body.append(cross)}cross.hidden=!(g.mode==='surface'&&!overlay);
  if(g.mode==='surface'&&!overlay){const s=g.expedition; if(s.feedbackShot!==undefined&&s.feedbackShot!==s.shotSerial)audio.laser(false);if(s.feedbackDamage!==undefined&&s.feedbackDamage!==s.damageSerial)audio.impact(false);s.feedbackShot=s.shotSerial;s.feedbackDamage=s.damageSerial;cross.textContent=g.expedition.hitFlash?'×':'+';cross.style.color=g.expedition.damageFlash?'#ff7760':'';cross.classList.toggle('confirmed-hit',!!g.expedition.hitFlash);}
  updateCockpitHUD();
  const flight=g.mode==='journey'&&!overlay&&!districtOpen?g.journey:null;
  physicalCockpit=false;
  if(flight&&cameraMode==='cockpit'){
   const port=flight.harborApproach?planetaryBerth(flight.body):null;
   const normal=flight.p.clone().sub(flight.body.center).normalize();
   const north=normal.clone().multiplyScalar(-normal.y);north.y+=1;
   if(north.lengthSq()<1e-10)north.set(0,0,1);north.normalize();
   const east=north.clone().cross(normal).normalize();
   const heading=(Math.atan2(flight.forward.dot(east),flight.forward.dot(north))*180/Math.PI+360)%360;
   physicalCockpit=renderCockpit(true,{hull:Math.max(0,g.hp)/ships[g.ship].hull*100,speed:flight.v.length(),drive:flight.cruise?'CRUISE':'NEWTONIAN',target:port?(port.name+' '+port.id).toUpperCase():flight.target.name,range:port?flight.p.distanceTo(port.position):Math.max(0,flight.p.distanceTo(flight.target.center)-flight.target.r),alt:flight.alt,vertical:flight.v.dot(normal),approach:!!port,heading},now);
  }else renderCockpit(false,null,now);
  $('flight-instruments')?.classList.toggle('physical-cockpit',physicalCockpit);
  updateFlightInstruments();
  const nav=g.mode==='navigation'?orbitReadout(g.trajectory):null;
  const tracked=g.mode==='journey'&&g.journey.trackStation&&stationFor(ledger,sector);
  const approachPort=g.mode==='journey'&&g.journey.harborApproach?planetaryBerth(g.journey.body):null;
  const portStatus=harborStatus(approachPort,g.journey);
  const bomber=g.convoy&&g.enemies.find(ship=>ship.role==='torpedo');
  const relayHint=g.convoy?' · '+relayGuidance(g.convoy,g,recharge):'';
  const threat=bomber?' · Bomber lock '+Math.ceil(5-bomber.lock)+'s':'';
  const h=overlay?'':g.mode==='carrier'?'Carrier deck · '+Math.round(Math.hypot(g.carrierWalk.x,g.carrierWalk.z))+' m to parked ship':g.mode==='interior'?'Carrier interior · '+Math.round(interiorStatus(g.carrierInterior).console)+' m to bridge console':g.mode==='surface'&&war?(g.expedition.name+' · '+war.snapshot.self.faction+' · HP '+g.expedition.hp+' · Kills '+war.snapshot.self.score+' · Nearby '+war.snapshot.players.filter(p=>p.hp>0).length+' · '+war.snapshot.self.weapon.toUpperCase()+' '+(war.snapshot.self.reloadMs>0?'RECHARGING':war.snapshot.self.charge+'/'+war.snapshot.self.capacity)+'\n'+Object.entries(war.snapshot.territory).map(([id,f])=>id.split('-').at(-1)+': '+f).join(' / ')+'\n'+Object.entries(war.snapshot.self.inventory).map(([k,v])=>k+' ×'+v).join(' · ')+'\n'+(war.failure?'NETWORK: ':'')+war.notice):g.mode==='surface'?(g.expedition.name+' · Suit '+Math.ceil(g.expedition.hp)+'% · '+groundMagazine(g.expedition)+'\nSamples '+g.expedition.sites.filter(t=>t.kind==='sample'&&t.taken).length+'/'+g.expedition.sites.filter(t=>t.kind==='sample').length+' · Sentinels '+g.expedition.sites.filter(t=>t.kind==='drone'&&t.hp>0).length+' · Ship '+Math.round(Math.hypot(g.expedition.x,g.expedition.z))+' m\n'+g.expedition.notice):g.mode==='journey'?((portStatus?approachPort.id+' APPROACH · '+Math.round(portStatus.range)+' m range · '+Math.round(portStatus.height)+' m deck clearance\n':'')+(tracked?stationBearing(tracked,g.journey)+'\n':'')+(g.crew.duty==='helm'?'Astra · '+g.crew.flightOrder.stage+' → '+g.journey.target.name+'\n':'')+(g.journey.tenderApproach?'Carrier approach · '+Math.round(tenderStatus(g.journey,g.journey.tender).distance)+' m':g.journey.alt<5?(sector%4===2?'Cloud skimming':'Surface drive'):g.journey.cruise?'Transit flight':'Combat flight')+' · '+(g.journey.alt<1000?Math.round(g.journey.alt)+' m':Math.round(g.journey.alt/1000).toLocaleString()+' km')+' altitude · '+Math.round(g.journey.v.length()).toLocaleString()+' m/s'):nav?('Orbit · '+Math.round(nav.altitude/1000)+' km　 '+(nav.speed/1000).toFixed(2)+' km/s　 ×'+g.trajectory.warp+'\nPeriapsis '+Math.round(nav.periapsis/1000)+' km  /  Apoapsis '+(Number.isFinite(nav.apoapsis)?Math.round(nav.apoapsis/1000)+' km':'escape')):g.mode==='survey'?(surveyStatus(g.survey)+(g.crew.duty==='survey'?' · Astra piloting':'')):g.mode==='deck'?'Forward helm · '+Math.max(0,Math.ceil(g.z+4))+' m':((g.convoy?'Mercy Bell '+g.convoy.shield+'% · Wave '+g.convoy.wave+'/2'+threat+relayHint+'\n':'')+'Hull '+g.hp+'/'+ships[g.ship].hull+'　 Patrol '+g.enemies.length+'　 Spirit '+(recharge?Math.ceil(recharge)+'s':'ready'));
  if(h!==hud){hud=h;$('hud').textContent=h}
  label('location',g.world.name+' / '+ships[g.ship].name);
  if(g.mode==='journey'&&!overlay){const e=g.journey.encounter;$('world-combat').textContent=encounterRange(e,g.journey)<14000?'FLEET CONTACT · '+'Lantern '+e.units.filter(u=>u.team===0&&u.hp>0).length+' / Ember '+e.units.filter(u=>u.team===1&&u.hp>0).length+' · '+(g.journey.team?'Ember':'Lantern')+' pilot · '+e.kills+' kills':'';}

  if(!worldReady){worldReady=true;window.dispatchEvent(new Event('ashen-world-ready'));}
  }catch(error){console.error('Flight display failed',error);$('feedback').textContent='Display error. Reload in compatibility mode if this continues.';$('feedback').classList.add('flight-fault')}
}
requestAnimationFrame(frame);
