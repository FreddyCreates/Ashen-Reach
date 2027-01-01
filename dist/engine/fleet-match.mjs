import {resetShield} from '../armada-shields.mjs';
import {resetFlight} from '../flight-dynamics.mjs';
import {capitalPair,tickArmada} from './armada-engine.mjs';
export const hulls = [
  { name: 'Peregrine', speed: 165, hp: 90, damage: 17 },
  { name: 'Bastion', speed: 110, hp: 150, damage: 23 },
  { name: 'Vesper', speed: 145, hp: 105, damage: 19 }
];
const callsigns = ['Astra', 'Cinder', 'Ibis', 'Wraith', 'Echo', 'Sable'];
export function spawn(s,armada=false) {
  s.hull = s.nextHull ?? s.hull;
  delete s.nextHull;
  const slot=s.homeSlot ?? s.id%6, home=s.homeSector ?? Math.floor(s.id/6);
  const row=Math.floor(slot/2), column=Math.floor(row/3);
  s.x = s.team ? 840+column*25 : 120-column*25;
  s.y = 155 + 125*(row%3) + 540*home;
  s.hp = hulls[s.hull].hp;
  s.angle = s.team ? Math.PI : 0;
  s.respawn = 0;
  s.cool = 0.4;
  s.input = null;
  s.spirit = 0;
  resetFlight(s);
  if(armada)resetShield(s);
}
export const capacity = 2000;
export function frontPlan(sectorSize=6,front='1') {
  const density=[6,12,24].includes(sectorSize)?sectorSize:6;
  const sectors=[1,4,12].includes(Number(front))?Number(front):1;
  return {density,combatants:front==='max'?capacity:density*sectors};
}
export function expand(game) {
  if(game.ships.length>=capacity)return;
  const sector = game.relays.length;
  if(game.mode==='armada')game.capitals.push(...capitalPair(sector));
  game.relays.push({ x: 480, y: 270 + sector * 540, control: -1, charge: 0, occupants:[0,0] });
  for (let i = 0; i < game.sectorSize && game.ships.length < capacity; i++) {
    const id = game.ships.length;
    const s = {
      id,
      team: id % 2,
      hull: id % 3,
      homeSector: sector, homeSlot: i,
      name: sector || i>=6 ? callsigns[i%6] + '-' + sector + '-' + Math.floor(i/6) : callsigns[i],
      bot: true,
      kills: 0,weaponShots:0,weaponHits:0,deaths:0,relaySeconds:0
    };
    spawn(s,game.mode==='armada');
    game.ships.push(s);
  }
}
export function match(sectorSize=6,mode='classic',front='1') {
  const {density,combatants}=frontPlan(sectorSize,front);
  const game = {
    mode:mode==='armada'?'armada':'classic',capitals:[],tickId:0,orders:['balanced','balanced'],
    sectorSize: density,
    ships: [],
    relays: [],
    shots: [],
    score: [0, 0],
    time: 120,

    stage: 'lobby',
    control: -1
  };
  while(game.ships.length<combatants)expand(game);
  game.relay = game.relays[0];
  return game;
}

// Each sector borders the next. Query neighboring sectors across the seam.
export function sectorOf(ship) {
  return Math.floor(ship.y / 540);
}
export function indexBySector(items, count) {
  const bins = Array.from({length: count}, () => []);
  for (const item of items) bins[sectorOf(item)]?.push(item);
  return bins.map((bin, i) => bin.concat(bins[i-1] || [], bins[i+1] || []));
}
// Server and solo clients use the same concise front overview. Counts are
// actual living vessels in a sector, never double-counted at interest seams.
// Tuple: [relay X, relay Y, control, living Lantern, living Ember].
export function frontSummary(game){
  const front=game.relays.map(r=>[r.x,r.y,r.control,0,0]);
  for(const s of game.ships)if(s.hp>0&&front[sectorOf(s)])front[sectorOf(s)][3+s.team]++;
  return front;
}
export function tick(m, dt) {
  if (m.stage !== 'battle') return;
  if(m.mode==='armada')return tickArmada(m,dt,{hulls,spawn,indexBySector,sectorOf});
  m.time = Math.max(0, m.time - dt);
  const lanes = indexBySector(m.ships, m.relays.length);
  const offset = [270, 140, 400][Math.min(2, Math.floor((120 - m.time) / 40))];
  m.relays.forEach((relay, i) => { relay.y = offset + 540 * i; });
  for (const s of m.ships) {
    if (s.respawn > 0) {
      s.respawn -= dt;
      if (s.respawn <= 0) spawn(s);
      continue;
    }
    const h = hulls[s.hull];
    let { x = 0, y = 0, fire = false, burst = false } = s.input || {};
    const sector = sectorOf(s);
    const relay = m.relays[sector];
    let target, nearest = 350 ** 2;
    for (const foe of lanes[sector]) {
      if (foe.team === s.team || foe.hp <= 0) continue;
      const d = (s.x - foe.x) ** 2 + (s.y - foe.y) ** 2;
      if (d < nearest) {
        target = foe;
        nearest = d;
      }
    }
    if (s.bot || s.relief) {
      const phase = m.time * 0.75 + s.id;
      x = (relay.x + Math.cos(phase) * 60 - s.x) / 35;
      y = (relay.y + Math.sin(phase) * 60 - s.y) / 35;
      fire = true;
      burst = s.hp < h.hp * 0.45;
    }
    const mag = Math.max(1, Math.hypot(x, y));
    s.x = Math.max(18, Math.min(942, s.x + (x / mag) * h.speed * dt));
    s.y = Math.max(18, Math.min(540 * m.relays.length - 18, s.y + (y / mag) * h.speed * dt));
    s.cool -= dt;
    s.spirit = Math.max(0, s.spirit - dt);
    if (target) s.angle = Math.atan2(target.y - s.y, target.x - s.x);
    if (burst && s.spirit === 0) {
      s.spirit = 16;
      s.hp = Math.min(h.hp, s.hp + 40);
    }
    if (target && fire && s.cool <= 0) {
      s.cool = 0.55;
      m.shots.push({
        x: s.x,
        y: s.y,
        dx: Math.cos(s.angle) * 410,
        dy: Math.sin(s.angle) * 410,
        life: 0.85,
        team: s.team,
        owner: s.id,
        damage: h.damage
      });
    }
  }
  m.shots = m.shots.filter((b) => {
    b.x += b.dx * dt;
    b.y += b.dy * dt;
    b.life -= dt;
    if (b.y < 0 || b.y >= 540 * m.relays.length) return false;
    const hit = lanes[sectorOf(b)].find(
        (s) =>
          s.hp > 0 &&
          s.team !== b.team &&
          Math.hypot(b.x - s.x, b.y - s.y) < 16
      );
    if (!hit) return b.life > 0;
    hit.hp = Math.max(0, hit.hp - b.damage);
    if (!hit.hp) {
      hit.respawn = 4;
      if (b.owner != null) m.ships[b.owner].kills++;
    }
    return false;
  });
  for (const [i, relay] of m.relays.entries()) {
    const present = new Set();
    let closest, distance = Infinity;
    for (const ship of lanes[i]) {
      if (ship.hp <= 0) continue;
      const d = Math.hypot(ship.x - relay.x, ship.y - relay.y);
      if (d < 90) present.add(ship.team);
    }
    const previous = relay.control;
    relay.control = present.size === 1 ? [...present][0] : -1;
    if (previous !== relay.control) relay.charge = 0;
    if (relay.control < 0) {
      relay.charge = 0;
      continue;
    }
    m.score[relay.control] += dt / m.relays.length;
    relay.charge += dt;
    if (relay.charge < 3) continue;
    for (const ship of lanes[i]) {
      if (ship.hp <= 0 || ship.team === relay.control || sectorOf(ship) !== i) continue;
      const d = Math.hypot(ship.x - relay.x, ship.y - relay.y);
      if (d < distance) {
        distance = d;
        closest = ship;
      }
    }
    if (!closest) continue;
    relay.charge = 0;
    const team = relay.control;
    const x = team ? 700 : 260, y = i * 540 + (team ? 485 : 55);
    const angle = Math.atan2(closest.y - y, closest.x - x);
    m.shots.push({x, y, team, capital: true, damage: 42, life: 1.6,
      dx: 610 * Math.cos(angle), dy: 610 * Math.sin(angle)});
  }
  m.control = m.relay.control;
  if (m.time === 0 || Math.max(...m.score) >= 30) m.stage = 'finished';
}
