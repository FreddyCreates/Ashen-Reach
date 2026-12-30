import {battleLedger,battleReceipt} from './battle-ledger.mjs';
import {roomCheckpoints,tokenDigest} from './fleet-checkpoints.mjs';
import { randomBytes,randomUUID } from 'node:crypto';
import { capacity, expand, frontPlan, frontSummary, indexBySector, match, sectorOf, spawn, tick } from './fleet-match.mjs';
import {deployStrategicReserve} from '../dist/war-campaign.mjs';
export function fleetService({historyDir,checkpointDir,clock=Date.now,combatantBudget=2000,settleBattle,reserve}={}) {
  const ledger=battleLedger(historyDir), checkpoints=roomCheckpoints(checkpointDir);
  function prepareReceipt(room,code){
    if(ledger&&room.game.stage==='finished')room.receipt??=battleReceipt(code,room.game,room.roundId,clock(),room.theater??null);
  }
  // Receipt identity must be checkpointed before writing the immutable ledger.
  function checkpoint(room,code,now){
    if(!checkpoints)return true;
    try{prepareReceipt(room,code);checkpoints.save(code,room);room.lastCheckpoint=now;room.storageError=false;return true;}
    catch(error){if(!room.storageError)console.error('Fleet checkpoint:',error.message);room.storageError=true;return false;}
  }
  function persist(room,code){
    if(!ledger||room.game.stage!=='finished'||room.saved||room.saving)return;
    if(room.storageError)return;
    prepareReceipt(room,code);
    if(checkpoints&&room.game.stage==='finished'&&!room.finishedCheckpoint){
      if(!checkpoint(room,code,clock()))return;
      room.finishedCheckpoint=true;
    }
    room.saving=true;
    ledger.append(room.receipt).then(()=>{
      if(room.theater==null)return null;
      if(!settleBattle)throw Error('Campaign storage unavailable');
      return settleBattle(room.receipt);
    })
      .then(()=>{room.saved=true;room.saveError=false}).catch(error=>{room.saveError=true;console.error('Battle settlement:',error.message)}).finally(()=>{room.saving=false});
  }
  const rooms = new Map(checkpoints?.restore()??[]);
  // Pre-seeded AI ships consume simulation capacity even if nobody occupies
  // them. Limit aggregate allocation to prevent unbounded fronts on one host.
  const budget=Number.isSafeInteger(combatantBudget)&&combatantBudget>=6?combatantBudget:2000;
  const allocated=()=>[...rooms.values()].reduce((total,r)=>total+r.game.ships.length,0);
  if(allocated()>budget)throw Error('Restored rooms exceed host combatant budget');
  for(const [code,room] of rooms){
    if(room.game.mode!=='armada')room.theater=null;
    const now=clock();
    room.lastTick=now;room.lastCheckpoint=now;
    for(const p of room.members.values()){p.lastInput=now-751;p.seen=Math.min(now,p.seen);}
    updatePresence(room,now);
    if(!checkpoint(room,code,now))throw Error('Could not checkpoint restored room');
  }
  function commanders(room) {
    const ids=[null,null];
    for(const id of room.members.keys()){
      const ship=room.game.ships[id];
      if(!ship.relief)ids[ship.team]??=id;
    }
    return ids;
  }
  function release(room, id) {
    room.tokens.delete(room.members.get(id).token);
    room.members.delete(id);
    const s = room.game.ships[id];
    delete s.nextHull;
    delete s.relief;
    s.bot = true;
    s.name = room.names[id];
    s.input = null;
    room.views = null;
  }
  // A lease reserves the vessel; control is a shorter, input-driven heartbeat.
  function updatePresence(room,now){
    let expired=false;
    for(const [id,p] of room.members){
      if(now-p.seen>45000){release(room,id);expired=true;continue;}
      if(room.game.stage==='battle'&&now-p.lastInput>750){
        const ship=room.game.ships[id];
        ship.input=null;
        ship.relief=true;
      }
    }
    return expired;
  }
  function reclaimPilot(ship,member,now){
    member.lastInput=now;
    if(ship.relief){
      delete ship.relief;
      delete ship.role;
      delete ship.objective;
    }
  }
  const timer = setInterval(() => {
    const now = clock();
    for (const [code, r] of rooms) {
      // Pause a faulted room until its state can be saved again.
      if(r.storageError&&!checkpoint(r,code,now))continue;
      if(updatePresence(r,now)&&!checkpoint(r,code,now))continue;
      persist(r,code);
      if (!r.members.size) {
        if(ledger&&r.game.stage==='finished'&&!r.saved&&(checkpoints||!r.saveError))continue;
        try{checkpoints?.remove(code);}catch(error){console.error('Fleet checkpoint removal:',error.message);continue;}
        rooms.delete(code);
        continue;
      }
      if (r.game.stage !== 'battle') {
        if(checkpoints&&now-r.lastCheckpoint>=1000)checkpoint(r,code,now);
        continue;
      }
      // Recover delayed ticks without allowing a stalled room to monopolize the process.
      r.lastTick = Math.max(now - 250, r.lastTick);
      while (r.lastTick + 50 <= now) {
        tick(r.game, 0.05);
        r.lastTick += 50;
      }
      r.views = null;
      persist(r,code);
      if(checkpoints&&now-r.lastCheckpoint>=1000)checkpoint(r,code,now);
    }
  }, 50);
  timer.unref();
  return (req, res) => {
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      return false;
    }
    if(url.pathname==='/api/fleet/history'&&req.method==='GET'){
      const send=(status,data)=>res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(data));
      if(!ledger){send(503,{error:'Battle history is not configured'});return true;}
      ledger.recent().then(rounds=>send(200,{rounds})).catch(()=>send(503,{error:'Battle history unavailable'}));return true;
    }
    if (url.pathname !== '/api/fleet') return false;
    function reply(status, data) {
      res
        .writeHead(status, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store'
        })
        .end(JSON.stringify(data));
      return true;
    }
    if (req.method === 'GET')
      return reply(
        200,
        [...rooms].map(([code, r]) => ({
          code,
          seats: r.members.size, capacity:r.queue==='quick'?r.game.ships.length:capacity,
          stage: r.game.stage, queue:r.queue??'custom', mode:r.game.mode, combatants:r.game.ships.length, sectors:r.game.relays.length,theater:r.theater??null
        }))
      );
    if (req.method !== 'POST') return reply(405, { error: 'POST required' });
    if (
      req.headers.origin &&
      !['https://' + req.headers.host, 'http://' + req.headers.host].includes(
        req.headers.origin
      )
    )
      return reply(403, { error: 'Origin mismatch' });
    const q = url.searchParams;
    let action=q.get('action');
    const quick=action==='quick';
    let quickLaunch=false;
    const faction=quick?'':q.get('faction')||'';
    if((action==='create'||action==='join')&&!['','lantern','ember'].includes(faction))return reply(400,{error:'Choose Automatic, Lantern or Ember'});
    let team=faction===''?null:Number(faction==='ember');
    const deploy=quick?null:q.get('deploySector');
    const preferred=deploy==null||deploy===''?null:Number(deploy)-1;
    const selectedTheater=quick?null:q.get('theater');
    const theater=selectedTheater==null||selectedTheater===''?null:Number(selectedTheater);
    if((action==='create'||action==='join')&&preferred!==null&&(!Number.isInteger(preferred)||preferred<0))return reply(400,{error:'Choose a valid entry sector'});
    if(action==='create'&&theater!==null&&(!Number.isInteger(theater)||theater<0||theater>=4))return reply(400,{error:'Choose a valid campaign theater'});
    if(action==='create'&&theater!==null){
      if(q.get('mode')!=='armada')return reply(400,{error:'Campaign theaters require 3D Armada'});
      if(!ledger||!reserve||!settleBattle)return reply(503,{error:'Shared campaign unavailable. Choose Practice.'});
    }
    let code = q.get('room'),r = rooms.get(code);
    const now=clock();
    // Public Quick Play is its own 24-vessel practice pool. Never autojoin
    // a custom/friend/strategic room, resize a live front or start another host's lobby.
    if(quick){
      const options=[...rooms].filter(([,room])=>room.queue==='quick'&&room.members.size>0&&!room.storageError&&room.game.stage==='battle'&&room.game.time>25&&Math.max(...room.game.score)<24&&room.game.ships.some(s=>s.bot&&s.hp>0));
      options.sort((a,b)=>b[1].members.size-a[1].members.size||b[1].game.time-a[1].game.time||a[0].localeCompare(b[0]));
      const candidate=options[0];
      if(candidate){[code,r]=candidate;action='join';}
      else{action='create';quickLaunch=true;}
    }
    if (action === 'create') {
      if (rooms.size >= 64) return reply(429, { error: 'Host at capacity' });
      do {
        code = randomBytes(3).toString('hex');
      } while (rooms.has(code));
      const density=quick?24:Number(q.get('fleetSize')), front=quick?'1':q.get('front')||'1';
      const plan=frontPlan(density,front);
      if(preferred!==null&&preferred>=Math.ceil(plan.combatants/plan.density))return reply(400,{error:'Entry sector is outside this front'});
      if(allocated()+plan.combatants>budget)return reply(503,{error:'Host combatant budget reached. Choose a smaller front or try later.'});
      const game = match(density,quick?'armada':q.get('mode'),front);
      if(game.mode==='armada'&&theater!==null)deployStrategicReserve(game,reserve?.(theater));
      r = { game,theater,queue:quick?'quick':'custom', roundId:randomUUID(), tokens: new Map(), members: new Map(), names: game.ships.map((s) => s.name) };
      rooms.set(code, r);
    }
    if (!r) return reply(404, { error: 'Room closed' });
    const unavailable=()=>reply(503,{error:'Room checkpoint unavailable; retry shortly'});
    if(r.storageError)return unavailable();
    if(updatePresence(r,now)&&!checkpoint(r,code,now))return unavailable();
    const g = r.game;
    if (action === 'create' || action === 'join') {
      if(preferred!==null&&preferred>=g.relays.length)return reply(400,{error:'Entry sector is outside this front'});
      if (r.queue!=='quick'&&preferred===null&&r.members.size === g.ships.length && r.members.size < capacity) {
        if(allocated()+Math.min(g.sectorSize,capacity-g.ships.length)>budget)return reply(503,{error:'Host combatant budget reached. Try another room.'});
        expand(g);
        r.names.push(...g.ships.slice(r.names.length).map(ship => ship.name));
      }
      if(quick){
        const count=[0,0];
        for(const id of r.members.keys())count[g.ships[id].team]++;
        const balanced=count[0]<=count[1]?0:1;
        team=g.ships.some(s=>s.bot&&s.hp>0&&s.team===balanced)?balanced:1-balanced;
      }
      const eligible=s=>s.bot&&(team===null||s.team===team)&&(preferred===null||sectorOf(s)===preferred);
      const s = g.ships.find(s=>eligible(s)&&s.hp>0)||g.ships.find(eligible);
      if (!s) return reply(409, { error: team!==null
        ?'No '+(team===0?'Lantern':'Ember')+' AI vessel available'+(preferred===null?'':' in that sector')+'. Choose another fleet, sector or automatic entry.'
        :preferred===null?'Room full':'No AI vessel available in that sector. Choose another or automatic entry.' });
      const token = randomBytes(24).toString('hex');
      const hashed=tokenDigest(token);
      r.tokens.set(hashed, s.id);
      r.members.set(s.id, { token:hashed, seen: now, lastInput: now });
      s.bot = false;
      delete s.relief;
      delete s.role;
      delete s.objective;
      s.name = (q.get('name') || 'Captain').trim().slice(0, 20) || 'Captain';
      s.nextHull = Math.max(0, Math.min(2, Number(q.get('hull')) | 0));
      if (g.stage === 'lobby') spawn(s,g.mode==='armada');
      if(quickLaunch){g.stage='battle';r.lastTick=now;}
      r.views = null;
      if(!checkpoint(r,code,now))return unavailable();
      return reply(200, { code, token, id: s.id });
    }
    if (!['start', 'leave', 'input','order'].includes(action))
      return reply(400, { error: 'Unknown room command' });
    const auth = req.headers.authorization;
    const id = auth?.startsWith('Bearer ') ? r.tokens.get(tokenDigest(auth.slice(7))) : undefined;
    const p = r.members.get(id);
    if (!p) return reply(403, { error: 'Seat expired' });
    p.seen = now;
    const host = r.members.keys().next().value;
    if (action === 'leave') {
      persist(r,code);
      release(r, id);
      if(!checkpoint(r,code,now))return unavailable();
      return reply(200, {});
    }
    if (action === 'start' && id !== host)
      return reply(403, { error: 'Only the host can launch' });
    if(action==='order'){
      const order=q.get('order');
      if(g.mode!=='armada'||g.stage!=='battle')return reply(403,{error:'Active faction commander required'});
      if(!['balanced','capture','escort','intercept','siege'].includes(order))return reply(400,{error:'Unknown fleet order'});
      // The menu's explicit resume-and-order is one input heartbeat, so a
      // delayed browser poll cannot race the command. It affects only this seat.
      if(q.get('resume')==='1'){
        reclaimPilot(g.ships[id],p,now);
        g.ships[id].input=null;
      }
      if(commanders(r)[g.ships[id].team]!==id)return reply(403,{error:'Active faction commander required'});
      g.orders[g.ships[id].team]=order;
      if(!checkpoint(r,code,now))return unavailable();
    }
    if (action === 'start' && g.stage !== 'battle') {
      if(g.stage==='finished'&&ledger&&!r.saved){persist(r,code);return reply(409,{error:'Battle result not yet stored'});}
      r.roundId=randomUUID();r.receipt=null;r.saved=false;r.saveError=false;r.finishedCheckpoint=false;
      const ships = g.ships;
      r.lastTick = now;
      const fresh = match(g.sectorSize,g.mode);
      while (fresh.ships.length < ships.length) expand(fresh);
      if(fresh.mode==='armada'&&r.theater!==null)deployStrategicReserve(fresh,reserve?.(r.theater));
      Object.assign(g, fresh, { ships, stage: 'battle' });
      r.views = null;
      for (const s of ships) {
        spawn(s,g.mode==='armada');
        delete s.relief;
        s.kills = 0;s.weaponShots=0;s.weaponHits=0;s.deaths=0;s.relaySeconds=0;
      }
      updatePresence(r,now);
      if(!checkpoint(r,code,now))return unavailable();
    }
    if (action === 'input') {
      const pilot=g.ships[id];
      reclaimPilot(pilot,p,now);
      const axis = (k) => Math.max(-1, Math.min(1, Number(q.get(k)) || 0));
      g.ships[id].input = {
        x: axis('x'),
        y: axis('y'),
        local:q.get('local')==='1', thrust:axis('thrust'),strafe:axis('strafe'),lift:axis('lift'),yaw:axis('yaw'),pitch:axis('pitch'),roll:axis('roll'),brake:q.get('brake')==='1',
        fire: q.get('fire') === '1',
        burst: q.get('burst') === '1'
      };
    }
    // Share neighborhood indexes for all pilots polling the same simulation tick.
    r.views ??= {
      ships: indexBySector(g.ships, g.relays.length),
      shots: indexBySector(g.shots, g.relays.length),
      front: frontSummary(g)
    };
    const pilot = g.ships[id], sector = sectorOf(pilot);
    const relay = g.relays[sector];
    const nearby = (items, limit) => {
      if (items.length <= limit) return items;
      const distance = item => Math.hypot(item.x - pilot.x, item.y - pilot.y,(item.z??0)-(pilot.z??0));
      return items.slice().sort((a,b) => distance(a) - distance(b)).slice(0, limit);
    };
    const ships = nearby(r.views.ships[sector].filter(s => s !== pilot), 47);
    const factionPilots=[0,0];
    for(const memberId of r.members.keys())factionPilots[g.ships[memberId].team]++;
    return reply(200, { host, commanders:commanders(r), game: {
      stage: g.stage, time: g.time, score: g.score, relay, control: relay.control,theater:r.theater??null,
      mode:g.mode,tickId:g.tickId,orders:g.orders,history:ledger?(r.saved?'saved':r.saveError?'error':'enabled'):'disabled',capitals:g.capitals.slice(sector*2,sector*2+2),
      campaign:r.theater==null?'practice':'strategic',queue:r.queue??'custom',
      sector, sectors: g.relays.length, pilots: r.members.size, factionPilots, reliefPilots: [...r.members.keys()].filter(id=>g.ships[id].relief).length, fleetSize: g.sectorSize, combatants: g.ships.length,
      front:r.views.front,
      ships: [...ships, pilot].sort((a,b) => a.id - b.id),
      shots: nearby(r.views.shots[sector], 96)
    }});
  };
}

