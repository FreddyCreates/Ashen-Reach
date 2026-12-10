import test from 'node:test';
import assert from 'node:assert/strict';
import { match, tick } from '../server/fleet-match.mjs';
test('AI fleets contest a moving relay, fight, and finish within the deadline', () => {
  const m = match();
  m.stage = 'battle';
  for (let i = 0; i < 2402; i++) tick(m, 0.05);
  assert.equal(m.stage, 'finished');
  assert.ok(m.ships.some((s) => s.kills));
  assert.ok(m.score.some((n) => n > 0));
  const end = JSON.stringify(m);
  tick(m, 0.05);
  assert.equal(JSON.stringify(m), end);
});

test('a queued refit preserves the full death timer and applies once on respawn', () => {
  const game = match();
  game.stage = 'battle';
  const ship = game.ships[1];
  Object.assign(ship, {bot: false, hp: 0, respawn: 4, nextHull: 2});
  tick(game, 0.05);
  assert.equal(ship.hp, 0);
  assert.equal(ship.hull, 1);
  for (let i = 0; i < 81; i++) tick(game, 0.05);
  assert.equal(ship.hull, 2);
  assert.equal(ship.hp, 105);
  assert.equal(ship.nextHull, undefined);
});
