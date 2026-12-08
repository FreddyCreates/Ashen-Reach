import { randomBytes } from 'node:crypto';
import { match, spawn, tick } from './fleet-match.mjs';
export function fleetService() {
  const rooms = new Map();
  function release(room, id) {
    room.members.delete(id);
    const s = room.game.ships[id];
    delete s.nextHull;
    s.bot = true;
    s.name = room.names[id];
    s.input = null;
  }
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [code, r] of rooms) {
      for (const [id, p] of r.members) {
        if (now - p.seen > 45000) release(r, id);
        else if (now - p.seen > 750) r.game.ships[id].input = null;
      }
      if (!r.members.size) {
        rooms.delete(code);
        continue;
      }
      tick(r.game, 0.05);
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
          seats: r.members.size,
          stage: r.game.stage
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
    const q = url.searchParams,
      action = q.get('action');
    let code = q.get('room'),
      r = rooms.get(code);
    if (action === 'create') {
      if (rooms.size >= 64) return reply(429, { error: 'Host at capacity' });
      do {
        code = randomBytes(3).toString('hex');
      } while (rooms.has(code));
      const game = match();
      r = { game, members: new Map(), names: game.ships.map((s) => s.name) };
      rooms.set(code, r);
    }
    if (!r) return reply(404, { error: 'Room closed' });
    const g = r.game;
    if (action === 'create' || action === 'join') {
      const s = g.ships.find((s) => s.bot);
      if (!s) return reply(409, { error: 'Room full' });
      const token = randomBytes(24).toString('hex');
      r.members.set(s.id, { token, seen: Date.now() });
      s.bot = false;
      s.name = (q.get('name') || 'Captain').trim().slice(0, 20) || 'Captain';
      s.nextHull = Math.max(0, Math.min(2, Number(q.get('hull')) | 0));
      if (g.stage === 'lobby') spawn(s);
      return reply(200, { code, token, id: s.id });
    }
    if (!['start', 'leave', 'input'].includes(action))
      return reply(400, { error: 'Unknown room command' });
    const member = [...r.members].find(
      ([, p]) => 'Bearer ' + p.token === req.headers.authorization
    );
    if (!member) return reply(403, { error: 'Seat expired' });
    const [id, p] = member;
    p.seen = Date.now();
    const host = r.members.keys().next().value;
    if (action === 'leave') {
      release(r, id);
      return reply(200, {});
    }
    if (action === 'start' && id !== host)
      return reply(403, { error: 'Only the host can launch' });
    if (action === 'start' && g.stage !== 'battle') {
      const ships = g.ships;
      Object.assign(g, match(), { ships, stage: 'battle' });
      for (const s of ships) {
        spawn(s);
        s.kills = 0;
      }
    }
    if (action === 'input') {
      const axis = (k) => Math.max(-1, Math.min(1, Number(q.get(k)) || 0));
      g.ships[id].input = {
        x: axis('x'),
        y: axis('y'),
        fire: q.get('fire') === '1',
        burst: q.get('burst') === '1'
      };
    }
    return reply(200, { game: g, host });
  };
}
