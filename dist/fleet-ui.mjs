import {sortieSelection,campaignResultText} from './campaign-sortie.mjs';
import {bindStick,combineAxis} from './touch-flight.mjs';
import {roomCode,inviteUrl} from './fleet-invite.mjs';
import {shieldProfile} from './armada-shields.mjs';
import {fireContact} from './armada-fire-control.mjs';
import {localArmada} from './local-armada.mjs';
const $ = (id) => document.getElementById(id),
  canvas = document.querySelector('canvas'),
  ctx = canvas.getContext('2d');
const pressedSincePoll = new Set();
function press(key) {
  keys.add(key);
  pressedSincePoll.add(key);
}
const keys = new Set(),
  colors = ['#70e6e1', '#ff996d'],
  factions = ['Lantern', 'Ember'],theaterNames=['Aurelia','Nacre','Veyra','Orison'];
const images = [0, 1, 2].map((i) => {
  const im = new Image();
  im.src = 'art/flight-' + i + '.webp';
  return im;
});
const planet = new Image();
planet.src = 'art/disc-3.webp';
let localSession=null;
const move={x:0,y:0},aim={x:0,y:0};
const clearMove=bindStick($('move-stick'),move),clearAim=bindStick($('aim-stick'),aim);
function releaseTouch(){clearMove();clearAim();keys.clear();pressedSincePoll.clear()}
function menu(open){$('flight-menu').hidden=!open;$('pause-menu').setAttribute('aria-expanded',String(open));releaseTouch()}
$('pause-menu').onclick=()=>menu($('flight-menu').hidden);$('close-menu').onclick=()=>menu(false);
window.addEventListener('contextmenu',e=>{if(document.body.classList.contains('in-battle'))e.preventDefault()});
document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseTouch()});
let seat,
  game,
  host,
  commanders=[null,null],
  timer,
  busy = false;
let reconnecting=false, waypoint=null, leaving=false;
let targetId=null,lockedContact=null,lastFireHits=null,lastFireTick=null,impactUntil=0;
function clearFireControl(){
  targetId=null;lockedContact=null;lastFireHits=null;lastFireTick=null;impactUntil=0;
  $('fire-control').hidden=true;$('fire-markers').hidden=true;
}
function marker(id,point){
  const el=$(id);el.hidden=!point;
  if(point){el.style.left=point[0]+'%';el.style.top=point[1]+'%';}
}
function updateFireControl(g,me,cycle=false){
  const enabled=g.stage==='battle'&&g.mode==='armada'&&me.hp>0;
  if(!enabled){clearFireControl();return;}
  if(lastFireTick!==null&&(g.tickId??0)<lastFireTick){lastFireHits=null;impactUntil=0;targetId=null;}
  lastFireTick=g.tickId??0;
  const hits=me.weaponHits??0,shots=me.weaponShots??0;
  if(lastFireHits!==null&&hits>lastFireHits&&!reconnecting&&!me.relief)impactUntil=performance.now()+1000;
  lastFireHits=hits;
  lockedContact=fireContact(g,me,targetId,cycle);
  targetId=lockedContact?.target.id??null;
  $('fire-control').hidden=false;
  $('fire-markers').hidden=!flight;
  $('fire-shots').textContent=String(shots);$('fire-hits').textContent=String(hits);
  const cooldown=Math.max(0,me.cool??0);
  $('fire-ready').textContent=cooldown>0?'RECHARGING '+cooldown.toFixed(1)+' s':'WEAPON READY';
  $('fire-ready').dataset.ready=String(cooldown===0);
  const profile=shieldProfile(me),shield=Math.max(0,me.shield??0),delay=Math.max(0,me.shieldDelay??0);
  const gauge=$('shield-gauge');
  gauge.max=profile.capacity;gauge.value=shield;
  const shieldState=shield>=profile.capacity?'FULL':delay>0?(shield===0?'DOWN · ':'HOLD · ')+delay.toFixed(1)+'s':'RECHARGING';
  $('shield-status').textContent='Shield '+Math.ceil(shield)+'/'+profile.capacity+' · '+shieldState;
  $('shield-status').dataset.state=shield===0?'down':shield===profile.capacity?'full':delay>0?'hold':'charging';
  const c=lockedContact;
  $('target-next').disabled=!c;
  $('fire-target').textContent=c?(c.target.name??factions[c.target.team]+' capital'):'No hostile contact';
  $('fire-range').textContent=c?Math.round(c.range)+' m · Hull '+Math.ceil(c.target.hp)+(typeof c.target.id==='number'?' · Shield '+Math.ceil(c.target.shield??0):''):'Current sensor envelope';
  const guidance=$('fire-guidance');
  if(c){
    const deg=r=>Math.round(Math.abs(r)*180/Math.PI);
    const steering=(deg(c.yaw)>2?(c.yaw>0?'R ':'L ')+deg(c.yaw)+'°':'Yaw aligned')+' · '+(deg(c.pitch)>2?(c.pitch>0?'UP ':'DOWN ')+deg(c.pitch)+'°':'Pitch aligned');
    guidance.textContent=(c.solution?(c.aligned?'ALIGNED · ':'LEAD '+c.solution.time.toFixed(1)+' s · '):'OUT OF RANGE · ')+steering;
    guidance.dataset.yaw=String(c.yaw);guidance.dataset.pitch=String(c.pitch);
    guidance.dataset.state=c.aligned?'aligned':c.solution?'lead':'range';
  }else{
    guidance.textContent='Turn toward hostile contacts';
    delete guidance.dataset.yaw;delete guidance.dataset.pitch;guidance.dataset.state='search';
  }
  $('lead-marker').dataset.aligned=String(!!c?.aligned);
  $('impact-marker').hidden=performance.now()>=impactUntil;
}
function cycleTarget(){
  if(!game||!seat||!$('flight-menu').hidden)return;
  const me=game.ships.find(s=>s.id===seat.id);
  if(me)updateFireControl(game,me,true);
}
$('target-next').onclick=cycleTarget;
async function api(action, values = {}, credential = seat, signal) {
  if(localSession)return localSession.command(action,values);
  const q = new URLSearchParams({
    action,
    room: credential?.code || '',
    ...values
  });
  const response = await fetch('api/fleet?' + q, {
    method: 'POST',
    headers: credential ? { Authorization: 'Bearer ' + credential.token } : {},
    cache: 'no-store', signal
  });
  const data = await response.json().catch(() => {
    throw Error(
      'Fleet battles require the Ashen Reach server. See INSTALL.md in the download.'
    );
  });
  if (!response.ok) throw Error(data.error);
  return data;
}
function fail(error) {
  $('notice').textContent = error.message;
  if(!$('lobby').hidden)$('join-feedback').textContent=error.message;
}
function serverUnavailable(){
  $('online-availability').textContent='Online unavailable on this host · solo remains playable';$('quick').disabled=true;
  $('rooms').textContent='Online rooms unavailable here. Solo Armada is playable.';
}
async function browse() {
  const res = await fetch('api/fleet', { cache: 'no-store',signal:AbortSignal.timeout(5000) });
  if (!res.ok || !res.headers.get('content-type')?.includes('application/json'))
    throw Error(
      'Fleet battles require the Ashen Reach Node server. See INSTALL.md in the download.'
    );
  const rooms = await res.json();
  $('online-availability').textContent='Online server reachable';$('quick').disabled=false;
  $('rooms').replaceChildren();
  for (const r of rooms) {
    const btn = document.createElement('button');
    btn.textContent =
      (r.queue==='quick'?'Quick battle ':'Join ') + r.code + ' · ' + r.seats + '/' + r.capacity + ' pilots · ' + r.stage + (r.theater==null?' · practice':' · '+theaterNames[r.theater]+' orbit') + (r.combatants?' · '+r.combatants+' ships / '+r.sectors+' sectors':'');
    btn.disabled = r.seats >= r.capacity;
    btn.onclick = () => join(r.code).catch(fail);
    $('rooms').append(btn);
  }
  if (!rooms.length)
    $('rooms').textContent =
      'No open rooms. Host a battle to fly with AI wingmates.';
}
let campaignRequest=0;
async function refreshCampaign(){
  const request=++campaignRequest,selected=$('theater').value;
  if(selected===''){$('campaign-status').textContent='Practice battle · no territorial change';return;}
  $('campaign-status').textContent='Loading '+theaterNames[Number(selected)]+' orbit briefing…';
  try{
    const response=await fetch('api/campaign',{cache:'no-store',signal:AbortSignal.timeout(5000)}),data=await response.json();
    if(!response.ok||data.mode!=='shared')throw Error('Campaign unavailable');
    const world=data.worlds.find(w=>w.id===Number(selected)),owner=world.control==null?'unclaimed':factions[world.control];
    if(request!==campaignRequest)return;
    $('campaign-status').textContent=world.name+' orbit · '+owner+' control · fleet losses '+world.fighterLosses.join(' / ')+' · capital replacements queued '+world.replacementQueue.join(' / ')+' · yard parts '+world.yardParts+' / '+(world.yardParts+world.yardPartsNeeded)+' · rebuilt '+world.rebuilt.join(' / ');
  }catch{if(request===campaignRequest)$('campaign-status').textContent='Shared campaign unavailable. Choose Practice or play solo.';}
}
function selectFlightMode(){
  const classic=$('flight-mode').value==='classic';
  if(classic)$('theater').value='';
  $('theater').disabled=classic;
  refreshCampaign();
}
$('theater').onchange=refreshCampaign;
$('flight-mode').onchange=selectFlightMode;
async function join(code,quick=false) {
  if (busy || seat) return;
  busy = true;
  $('notice').textContent='';$('join-feedback').textContent='';
  try {
    seat = await api(
      quick?'quick':code?'join':'create',
      {
        room: code || '',
        name: $('name').value,
        hull: $('hull').selectedIndex,
        fleetSize: $('fleet-size').value, front:$('front-size').value, deploySector:$('deploy-sector').value, faction:$('faction').value, mode:$('flight-mode').value,theater:$('theater').value
      },
      null,AbortSignal.timeout(10000)
    );
    try{sessionStorage.setItem('fleet-seat', JSON.stringify(seat));}catch{}
    activate();
  } finally {
    busy = false;
    if(seat)poll();
  }
}
function activate() {
  clearFireControl();
  document.body.classList.add('in-battle');
  $('lobby').hidden = true;
  $('match').hidden = false;
  $('notice').textContent = '';
  $('connection').textContent = localSession?'Solo Armada · on-device AI':'Room ' + seat.code;
  $('invite').hidden=!!localSession;
  $('ready-room').hidden=true;
  $('ready-share').hidden=!!localSession;
  $('invite-status').textContent='';
  if(!localSession){
    $('room-code').value=seat.code;
    $('ready-code').textContent=seat.code.toUpperCase();
    $('invite-url').value=inviteUrl(location.href,seat.code);
  }
  timer = setInterval(poll, 100);
}
function reset() {
  clearFireControl();
  document.body.classList.remove('in-battle');
  clearInterval(timer);menu(false);
  localSession=null;
  reconnecting=false;
  waypoint=null;
  $('front-target').replaceChildren(new Option('No waypoint',''));
  seat = null;
  game = null;
  keys.clear();
  pressedSincePoll.clear();
  try{sessionStorage.removeItem('fleet-seat');}catch{}
  $('match').hidden = true;
  $('lobby').hidden = false;
  $('join-feedback').textContent='';
  $('connection').textContent = 'Fleet command';
  refreshCampaign();
  browse().catch(serverUnavailable);
}
async function poll() {
  if (busy || !seat || leaving) return;
  busy = true;
  const currentSeat=seat;
  try {
    const active = new Set([...keys, ...pressedSincePoll]);
    pressedSincePoll.clear();
    const x=combineAxis(Number(active.has('d')||active.has('arrowright'))-Number(active.has('a')||active.has('arrowleft')),move.x);
    const y=combineAxis(Number(active.has('s')||active.has('arrowdown'))-Number(active.has('w')||active.has('arrowup')),move.y);
    const r = await api('input', {
      x: flight ? -y * (seat.id % 2 ? -1 : 1) : x,
      y: flight ? x * (seat.id % 2 ? -1 : 1) : y,
      local:+(game?.mode==='armada'&&flight),thrust:-y,strafe:x,
      lift:Number(active.has('r'))-Number(active.has('f')),
      yaw:combineAxis(Number(active.has('l'))-Number(active.has('j')),aim.x),
      pitch:combineAxis(Number(active.has('i'))-Number(active.has('k')),-aim.y),
      roll:Number(active.has('o'))-Number(active.has('u')),brake:+active.has('b'),
      fire: +active.has(' '),
      burst: +active.has('e')
    },currentSeat,localSession?undefined:AbortSignal.timeout(4000));
    if (seat !== currentSeat) return;
    if(reconnecting){
      reconnecting=false;lastFireHits=null;impactUntil=0;
      $('connection').textContent='Room '+seat.code;
      if($('notice').textContent==='Reconnecting — AI may helm your ship')$('notice').textContent='';
    }
    game = r.game;
    host = r.host;
    commanders = r.commanders||[host,null];
    render();
  } catch (e) {
    if(seat!==currentSeat)return;
    if (/closed|expired/.test(e.message)){reset();fail(e);}
    else if(!localSession){
      releaseTouch();
      reconnecting=true;
      $('connection').textContent='Room '+seat.code+' · reconnecting';
      $('notice').textContent='Reconnecting — AI may helm your ship';
    }else fail(e);
  } finally {
    busy = false;
  }
}
$('front-target').onchange=()=>{waypoint=$('front-target').value===''?null:Number($('front-target').value);if(game)render();};
function renderFront(g,me){
  const front=g.front||[], select=$('front-target');
  $('front-command').hidden=front.length<2;
  if(!front.length)return '';
  if(waypoint!==null&&!front[waypoint])waypoint=null;
  if(select.options.length!==front.length+1){
    select.replaceChildren(new Option('No waypoint',''),...front.map((_,i)=>new Option('Sector '+(i+1),String(i))));
    select.value=waypoint===null?'':String(waypoint);
  }
  if(!$('flight-menu').hidden){
    const totals=[0,0,0];
    front.forEach((f,i)=>{
      totals[f[2]<0?2:f[2]]++;
      const text='Sector '+(i+1)+(i===g.sector?' (here)':'')+' · '+(f[2]<0?'Open / contested':factions[f[2]])+' · '+f[3]+' L / '+f[4]+' E';
      if(document.activeElement!==select&&select.options[i+1].text!==text)select.options[i+1].text=text;
    });
    $('front-summary').textContent='Relays · Lantern '+totals[0]+' / Ember '+totals[1]+' / open or contested '+totals[2];
  }
  if(waypoint===null)return '';
  const [x,y]=front[waypoint],dx=x-me.x,dy=y-me.y;
  const distance=Math.hypot(dx,dy,me.z||0),bearing=Math.atan2(dy,dx);
  const relative=Math.atan2(Math.sin(bearing-me.angle),Math.cos(bearing-me.angle));
  const compass=['E','SE','S','SW','W','NW','N','NE'][(Math.round(bearing/(Math.PI/4))+8)%8];
  const steering=Math.abs(relative)<Math.PI/18?'ahead':(relative>0?'right ':'left ')+Math.round(Math.abs(relative)*180/Math.PI)+'°';
  return ' · Target S'+(waypoint+1)+' · '+Math.round(distance)+' m '+compass+(flight&&g.mode==='armada'?' · '+steering:'');
}
function render() {
  const g = game,
    me = g.ships.find(s => s.id === seat.id),
    live = g.stage === 'battle';
  $('score').textContent =
    factions[0] +
    ' ' +
    g.score[0].toFixed(2) +
    '  /  ' +
    g.score[1].toFixed(2) +
    ' ' +
    factions[1];
  $('clock').textContent = Math.ceil(g.time) + ' s';
  $('controls').hidden = !live;
  $('touch-flight').hidden=!live;
  document.body.classList.toggle('armada-mode',g.mode==='armada');
  document.body.classList.toggle('battle-live',live);
  updateFireControl(g,me);
  $('ready-room').hidden=live;
  if(!live){
    $('ready-title').textContent=g.stage==='finished'?'Battle complete':'Ready room';
    $('ready-faction').textContent='You · '+factions[me.team];
    $('ready-faction').dataset.team=String(me.team);
    const human=g.factionPilots||(localSession?[1,0]:null);
    $('ready-pilots').textContent=human?'Pilots: '+human[0]+' Lantern / '+human[1]+' Ember · '+g.combatants+' ships (AI fills vacancies)':g.pilots+' human pilots · '+g.combatants+' ships';
    $('ready-status').textContent=g.stage==='finished'?(g.score[0]===g.score[1]?'Draw':factions[Number(g.score[1]>g.score[0])]+' fleet wins'):(host===seat.id?'You command the launch. Invite friends or launch now.':'Waiting for the host to launch.');
  }
  const finished=g.stage==='finished';
  $('battle-debrief').hidden=!finished||g.mode!=='armada';
  $('next-match').hidden=!finished||g.queue!=='quick'||!!localSession;
  $('ready-share').hidden=!!localSession||finished;
  if(finished&&g.mode==='armada'){
    $('end-score').textContent='Lantern '+g.score[0].toFixed(2)+' — '+g.score[1].toFixed(2)+' Ember';
    $('end-kills').textContent=String(me.kills??0);$('end-deaths').textContent=String(me.deaths??0);
    $('end-accuracy').textContent=me.weaponShots?Math.round(100*(me.weaponHits??0)/me.weaponShots)+'%':'—';
    $('end-relay').textContent=(me.relaySeconds??0).toFixed(1)+' s';
    $('end-result').textContent=campaignResultText(g)+' · History: '+g.history;
  }
  $('start').hidden = live || host !== seat.id;
  $('start').textContent = g.stage === 'finished' ? 'Rematch' : 'Launch battle';
  if(!live)releaseTouch();
  const winner =
    g.score[0] === g.score[1]
      ? 'Draw'
      : factions[Number(g.score[1] > g.score[0])] + ' fleet wins';
  $('status').textContent =
    g.stage === 'lobby'
      ? 'Ready room · ' +
        (host === seat.id ? 'Launch when ready.' : 'Waiting for host.')
      : g.stage === 'finished'
        ? winner
        : me.hp <= 0
          ? 'Reforming in ' + Math.ceil(me.respawn) + 's'
          : factions[me.team] +
            ' fleet · Hull ' +
            me.hp +
            ' · Spirit ' +
            (me.spirit > 0 ? Math.ceil(me.spirit) + 's' : 'ready') +
            ' · ' +
            me.kills +
            ' kills';
  if (live) {
    const hullNames = ['Peregrine', 'Bastion', 'Vesper'];
    $('status').textContent += ' · ' + hullNames[me.hull];
    if (me.nextHull != null && me.nextHull !== me.hull)
      $('status').textContent += ' · Next launch: ' + hullNames[me.nextHull];
  }
  $('status').textContent+=' · '+(g.theater==null?'Practice':theaterNames[g.theater]+' campaign');
  $('command-controls').hidden=!live||g.mode!=='armada'||commanders[me.team]!==seat.id;
  if(g.mode==='armada')$('order-status').textContent=factions.map((name,index)=>name+' order: '+g.orders[index]).join(' · ');
  $('return-after-battle').hidden=g.stage!=='finished';
  if(g.stage==='finished')$('status').textContent+=' · '+campaignResultText(g)+' · History: '+g.history;
  $('flight-controls').hidden=!live||g.mode!=='armada';
  $('capital-status').textContent=g.mode==='armada'?g.capitals.map(c=>factions[c.team]+' capital '+(c.deployed===false?'awaiting replacement':Math.ceil(c.hp)+'/'+c.maxHp)).join('  /  '):'';
  if(live&&g.mode==='armada')$('status').textContent+=' · ALT '+Math.round(me.z)+' m · SPD '+Math.round(Math.hypot(me.vx,me.vy,me.vz))+' m/s';
  $('roster').textContent = g.ships
    .map((s) => s.name + (s.bot ? ' [AI]' : s.id === me.id ? ' [you]' : '') + (s.relief ? ' [AI relief]' : ''))
    .join('   /   ');
  $('sector').textContent = 'Sector ' + (g.sector+1) + '/' + g.sectors +
    ' · ' + g.pilots + ' human pilots / '+g.combatants+' combatants'+(g.reliefPilots?' · '+g.reliefPilots+' in AI relief':'')+' · ' + (g.control < 0 ? 'Relay open' :
    factions[g.control] + ' support in ' + Math.max(0,3-g.relay.charge).toFixed(1) + 's') + (g.mode==='armada'&&g.relay.occupants?' · Relay '+(g.relay.occupants.every(n=>n>0)?'contested':g.control===me.team?'secured':g.control<0?'clear':'hostile')+' '+g.relay.occupants[0]+' L / '+g.relay.occupants[1]+' E · '+Math.round(Math.hypot(g.relay.x-me.x,g.relay.y-me.y,me.z??0))+' m':'') + renderFront(g,me);
  ctx.save();
  if (flight) {
    ctx.translate(480,270);
    ctx.rotate(me.team ? Math.PI/2 : -Math.PI/2);
    ctx.scale(.56, .56);
    ctx.translate(-480,-270);
  }
  ctx.fillStyle = '#06111b';
  ctx.fillRect(0, 0, 960, 540);
  if (planet.complete && planet.naturalWidth) {
    ctx.globalAlpha = 0.45;
    ctx.drawImage(planet, 650, -180, 500, 500);
    ctx.globalAlpha = 1;
  }
  for (let i = 1; i < 90; i++) {
    ctx.fillStyle = '#9bb8c0';
    ctx.fillRect((i * 727) % 960, (i * i * 53) % 540, 2, 2);
  }
  ctx.translate(0, -540*g.sector);
  if(waypoint!==null&&g.front?.[waypoint]){
    const [wx,wy]=g.front[waypoint];
    ctx.save();ctx.strokeStyle='#f8d58e';ctx.lineWidth=2;ctx.setLineDash([8,8]);
    ctx.beginPath();ctx.moveTo(me.x,me.y);ctx.lineTo(wx,wy);ctx.stroke();
    ctx.setLineDash([]);ctx.beginPath();ctx.arc(wx,wy,100,0,Math.PI*2);ctx.stroke();ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(g.relay.x, g.relay.y, 90, 0, Math.PI * 2);
  ctx.strokeStyle = g.control < 0 ? '#dfc594' : colors[g.control];
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = ctx.strokeStyle;
  ctx.font = '15px system-ui';
  ctx.fillText('RELAY', g.relay.x - 23, g.relay.y + 5);
  for(const c of g.capitals||[]){ctx.strokeStyle=colors[c.team];ctx.globalAlpha=c.hp>0?1:.25;ctx.strokeRect(c.x-22,c.y-36,44,72);ctx.globalAlpha=1;}
  for (const s of g.ships) {
    if (s.hp <= 0) continue;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle + Math.PI / 2);
    const im = images[s.hull];
    if (im.complete && im.naturalWidth) ctx.drawImage(im, -25, -25, 50, 50);
    ctx.restore();
    ctx.fillStyle = colors[s.team];
    ctx.fillRect(s.x - 15, s.y + 20, (30 * s.hp) / [90, 150, 105][s.hull], 3);
    ctx.textAlign = 'center';
    ctx.fillText(s.id === me.id ? 'YOU' : s.name, s.x, s.y - 24);
    ctx.textAlign = 'left';
  }
  for (const b of g.shots) {
    ctx.strokeStyle = colors[b.team];
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - b.dx * 0.027, b.y - b.dy * 0.027);
    ctx.stroke();
  }
  ctx.restore();
}
let flight = false;
const screen = $('flight');
let draw;
function view(enabled) {
  flight = enabled;
  screen.hidden = !enabled;
  canvas.classList.toggle('radar',enabled);
  $('switch').textContent = enabled ? 'Tactical map' : 'Flight view';
  document.body.classList.toggle('flight-active',enabled);
  if (game) render();
}
$('switch').onclick = () => view(!flight);
let lastDraw = -Infinity;
function frame(now) {
  const interval = game?.stage === 'battle' ? 0 : 250;
  if (game && flight && now-lastDraw >= interval) {
    lastDraw = now;
    const me=seat&&game.ships.find(s=>s.id===seat.id);
    if(me&&draw){
      const positions=draw(game,me,now,lockedContact);
      if(positions){
        marker('bore-marker',positions.bore);marker('contact-marker',positions.contact);marker('lead-marker',positions.lead);
      }else{
        marker('bore-marker',null);marker('contact-marker',null);marker('lead-marker',null);
      }
      $('impact-marker').hidden=now>=impactUntil;
    }
  }
  requestAnimationFrame(frame);
}
if (screen.getContext('webgl2',{antialias:true})) {
  import('./carrier-view.mjs').then(module=>{
    draw=module.carrierView(screen);
    $('switch').hidden=false;
    view(true);
    requestAnimationFrame(frame);
  }).catch(fail);
}
screen.addEventListener('webglcontextlost',()=>{view(false);$('switch').hidden=true;});
for(const button of document.querySelectorAll('[data-order]'))button.onclick=()=>api('order',{order:button.dataset.order,resume:1}).catch(fail);
$('history').onclick=async()=>{try{const r=await fetch('api/fleet/history',{cache:'no-store'}),d=await r.json();if(!r.ok)throw Error(d.error);$('history-results').textContent=d.rounds.length?d.rounds.map(x=>new Date(x.finishedAt).toLocaleString()+' · '+x.mode+(x.theater==null?' · practice':' · '+theaterNames[x.theater])+' · '+x.score.join(' : ')+' · '+x.combatants+' combatants').join('\n'):'No completed rounds yet';}catch(e){fail(e)}};
$('solo').onclick=()=>{if(seat||busy)return;if($('front-size').value==='max'){fail(Error('The 2,000-ship front requires an online host. Choose up to 12 sectors for solo.'));return;}localSession=localArmada({name:$('name').value,hull:$('hull').selectedIndex,fleetSize:$('fleet-size').value,front:$('front-size').value,mode:$('flight-mode').value});seat={id:0,code:'LOCAL'};activate();poll();};
function joinByCode(){
  const code=roomCode($('room-code').value,location.href);
  if(!code){fail(Error('Enter a six-character room code or an invite link from this host.'));return;}
  join(code).catch(fail);
}
$('join-form').onsubmit=e=>{e.preventDefault();joinByCode();};
$('create').onclick = () => join().catch(fail);
$('quick').onclick=()=>join(undefined,true).catch(fail);
$('refresh').onclick = () => browse().catch(serverUnavailable);
$('start').onclick = () => api('start').catch(fail);
async function leaveRoom(returnWorld=false,nextQuick=false){
  if(leaving)return;
  if(!seat){
    if(busy){fail(Error('Wait for the room request to finish.'));return;}
    if(returnWorld)location.assign('./');
    return;
  }
  leaving=true;
  releaseTouch();
  const currentSeat=seat;
  try{
    // Stop accepting inputs and let an in-flight poll settle before transferring seats.
    while(busy)await new Promise(resolve=>setTimeout(resolve,25));
    try{await api('leave',{},currentSeat,localSession?undefined:AbortSignal.timeout(5000));}
    catch(error){if(!/^(Seat expired|Room closed)$/.test(error.message))throw error;}
    if(seat===currentSeat)reset();
    if(returnWorld)location.assign('./');
    if(nextQuick)await join(undefined,true);
  }catch(error){fail(error);}
  finally{leaving=false;}
}
$('leave').onclick = $('ready-leave').onclick = () => leaveRoom();
$('next-match').onclick=()=>leaveRoom(false,true);
for(const link of document.querySelectorAll('[data-return-world]'))link.onclick=e=>{e.preventDefault();leaveRoom(true);};
async function copyInvite(){
  if(!seat||localSession)return;
  const url=inviteUrl(location.href,seat.code);
  try{
    await navigator.clipboard.writeText(url);
    $('invite-status').textContent='Invite copied';
    $('notice').textContent='Invite copied';
  }catch{
    if(!$('ready-room').hidden&&!$('flight-menu').hidden){menu(false);}
    if(!$('ready-room').hidden){
      $('invite-url').focus();$('invite-url').select();
      $('invite-status').textContent='Copy this link or share the room code.';
    }else $('notice').textContent=url;
  }
}
$('invite').onclick=$('ready-invite').onclick=copyInvite;
for (const b of document.querySelectorAll('[data-key]')) {
  b.onpointerdown = (e) => {
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    press(b.dataset.key);
  };
  b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>keys.delete(b.dataset.key);
}
onkeydown = (e) => {
  if(e.key.toLowerCase()==='t'&&game?.stage==='battle'&&game.mode==='armada'&&$('flight-menu').hidden){
    e.preventDefault();if(!e.repeat)cycleTarget();return;
  }
  if (
    game?.stage === 'battle' && $('flight-menu').hidden &&
    [
      'a',
      'w',
      's',
      'd',
      'e','r','f','j','l','i','k','u','o','b',
      ' ',
      'arrowup',
      'arrowdown',
      'arrowleft',
      'arrowright'
    ].includes(e.key.toLowerCase())
  ) {
    e.preventDefault();
    press(e.key.toLowerCase());
  }
};
onkeyup = (e) => keys.delete(e.key.toLowerCase());
onblur = releaseTouch;
const inviteQuery=new URLSearchParams(location.search).get('room');
const invite=roomCode(inviteQuery,location.href);
const selection=sortieSelection(location.search);
$('theater').value=selection.theater;
if(selection.hull!=='')$('hull').selectedIndex=Number(selection.hull);
try {
  seat = JSON.parse(sessionStorage.getItem('fleet-seat'));
} catch {}
if (seat && (inviteQuery===null || invite === seat.code)) activate();
else {
  seat = null;
  refreshCampaign();
  browse().catch(serverUnavailable);
  if (invite) {
    $('create').textContent = 'Join invited battle';
    $('room-code').value=invite;
    $('create').onclick = joinByCode;
  } else if(inviteQuery!==null){
    fail(Error('Invalid invite. Enter a valid room code or host a new battle.'));
  }
}


