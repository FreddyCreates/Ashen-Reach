export function launchConvoy() {
  return { x: 0, z: -1, shield: 100, wave: 1, volleys: 0 };
}

export function convoyRaiders(wave) {
  const lanes = wave === 1 ? [0, -3] : [0, 3, -3];
  return lanes.map((x, index) => ({
    role: wave === 2 && index === 0 ? 'torpedo' : 'fighter', lane: x, lock: 0,
    x, z: -8 - index, base: -8 - index, hp: 2, phase: index * 2
  }));
}

export function convoyTarget(convoy, captain) {
  convoy.volleys += 1;
  return convoy.volleys % 3 === 0 ? captain : convoy;
}

export function hitConvoy(convoy, shot) {
  if (!shot.enemy || Math.hypot(shot.x - convoy.x, shot.z - convoy.z) >= 1.25) return false;
  convoy.shield = Math.max(0, convoy.shield - (shot.torpedo ? 35 : 12));
  return true;
}

export function convoyOutcome(convoy, hull, remaining) {
  if (hull <= 0 || convoy.shield <= 0) return 'lost';
  if (remaining > 0) return 'fighting';
  if (convoy.wave === 2) return 'secured';
  convoy.wave = 2;
  return 'reinforcements';
}

export function maneuverRaiders(convoy, enemies, captain, dt, clock) {
  const bomber = enemies.find(enemy => enemy.role === 'torpedo');
  let torpedo = null;
  for (const ship of enemies) {
    const charging = ship === bomber;
    const targetX = charging ? convoy.x : ship.lane + Math.sin(clock + ship.phase) * 2;
    const cover = bomber && !charging ? 0.35 * (captain.x - ship.lane) : 0;
    const targetZ = charging ? -7 : ship.base + (bomber ? 3 : 0) + Math.cos(clock + ship.phase);
    const response = 1 - Math.exp(-dt * 1.4);
    ship.x += (targetX + cover - ship.x) * response;
    ship.z += (targetZ - ship.z) * response;
    if (charging) {
      ship.lock += dt;
      if (ship.lock >= 5) {
        ship.lock -= 5;
        const dx = convoy.x - ship.x, dz = convoy.z - ship.z;
        const length = Math.hypot(dx, dz) || 1;
        torpedo = {x: ship.x, z: ship.z, dx: 4*dx/length, dz: 4*dz/length, enemy: true, torpedo: true};
      }
    }
  }
  return torpedo;
}

export const relayRadius = 3;

function relayGap(convoy, captain) {
  return Math.max(0, Math.hypot(captain.x-convoy.x, captain.z-convoy.z)-relayRadius);
}

export function relayGuidance(convoy, captain, cooldown) {
  const gap = relayGap(convoy, captain);
  const position = gap > 0 ? 'Close '+(Math.ceil(gap*10)/10).toFixed(1)+' units' : 'In range';
  if (cooldown > 0) return position+' · Relay charging '+Math.ceil(cooldown)+'s';
  if (convoy.shield >= 100) return position+' · Shield full';
  if (gap > 0) return position+' for shield relay';
  return 'Relay ready · Restore '+Math.min(35,100-convoy.shield)+' shield';
}

export function relaySpirit(convoy, captain, cooldown) {
  if (convoy.shield <= 0) return { restored: 0, message: 'Transport lost.' };
  if (cooldown > 0) return { restored: 0, message: 'Spirit returns in '+Math.ceil(cooldown)+'s.' };
  if (convoy.shield >= 100) return { restored: 0, message: 'Mercy Bell shield is full.' };
  if (relayGap(convoy, captain) > 0)
    return { restored: 0, message: 'Move alongside Mercy Bell to relay spirit power.' };
  const restored = Math.min(35, 100-convoy.shield);
  convoy.shield += restored;
  return { restored, message: 'Spirit relay restored '+restored+' shield to Mercy Bell.' };
}
