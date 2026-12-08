export const hulls = [
  { name: 'Peregrine', speed: 165, hp: 90, damage: 17 },
  { name: 'Bastion', speed: 110, hp: 150, damage: 23 },
  { name: 'Vesper', speed: 145, hp: 105, damage: 19 }
];
const callsigns = ['Astra', 'Cinder', 'Ibis', 'Wraith', 'Echo', 'Sable'];
export function spawn(s) {
  s.hull = s.nextHull ?? s.hull;
  delete s.nextHull;
  s.x = s.team ? 840 : 120;
  s.y = 155 + 125 * Math.floor(s.id / 2);
  s.hp = hulls[s.hull].hp;
  s.angle = s.team ? Math.PI : 0;
  s.respawn = 0;
  s.cool = 0.4;
  s.input = null;
  s.spirit = 0;
}
export function match() {
  const ships = Array.from({ length: 6 }, (_, id) => {
    const s = {
      id,
      team: id % 2,
      hull: id % 3,
      name: callsigns[id],
      bot: true,
      kills: 0
    };
    spawn(s);
    return s;
  });
  return {
    ships,
    shots: [],
    score: [0, 0],
    time: 120,
    relay: { x: 480, y: 270 },
    stage: 'lobby',
    control: -1
  };
}
export function tick(m, dt) {
  if (m.stage !== 'battle') return;
  m.time = Math.max(0, m.time - dt);
  m.relay.y = [270, 140, 400][Math.min(2, Math.floor((120 - m.time) / 40))];
  for (const s of m.ships) {
    if (s.respawn > 0) {
      s.respawn -= dt;
      if (s.respawn <= 0) spawn(s);
      continue;
    }
    const h = hulls[s.hull];
    let { x = 0, y = 0, fire = false, burst = false } = s.input || {};
    const foes = m.ships.filter((p) => p.team !== s.team && p.hp > 0);
    const distance = (p) => Math.hypot(s.x - p.x, s.y - p.y);
    const target = foes.sort((a, b) => distance(a) - distance(b))[0];
    if (s.bot) {
      const phase = m.time * 0.75 + s.id;
      x = (m.relay.x + Math.cos(phase) * 60 - s.x) / 35;
      y = (m.relay.y + Math.sin(phase) * 60 - s.y) / 35;
      fire = true;
      burst = s.hp < h.hp * 0.45;
    }
    const mag = Math.max(1, Math.hypot(x, y));
    s.x = Math.max(18, Math.min(942, s.x + (x / mag) * h.speed * dt));
    s.y = Math.max(18, Math.min(522, s.y + (y / mag) * h.speed * dt));
    s.cool -= dt;
    s.spirit = Math.max(0, s.spirit - dt);
    if (target) s.angle = Math.atan2(target.y - s.y, target.x - s.x);
    if (burst && s.spirit === 0) {
      s.spirit = 16;
      s.hp = Math.min(h.hp, s.hp + 40);
    }
    if (target && fire && s.cool <= 0 && distance(target) < 350) {
      s.cool = 0.55;
      m.shots.push({
        x: s.x,
        y: s.y,
        dx: Math.cos(s.angle) * 410,
        dy: Math.sin(s.angle) * 410,
        life: 0.85,
        owner: s.id,
        damage: h.damage
      });
    }
  }
  m.shots = m.shots.filter((b) => {
    b.x += b.dx * dt;
    b.y += b.dy * dt;
    b.life -= dt;
    const owner = m.ships[b.owner],
      hit = m.ships.find(
        (s) =>
          s.hp > 0 &&
          s.team !== owner.team &&
          Math.hypot(b.x - s.x, b.y - s.y) < 16
      );
    if (!hit) return b.life > 0;
    hit.hp = Math.max(0, hit.hp - b.damage);
    if (!hit.hp) {
      hit.respawn = 4;
      owner.kills++;
    }
    return false;
  });
  const present = new Set(
    m.ships
      .filter(
        (s) => s.hp > 0 && Math.hypot(s.x - m.relay.x, s.y - m.relay.y) < 90
      )
      .map((s) => s.team)
  );
  m.control = present.size === 1 ? [...present][0] : -1;
  if (m.control >= 0) m.score[m.control] += dt;
  if (m.time === 0 || Math.max(...m.score) >= 30) m.stage = 'finished';
}
