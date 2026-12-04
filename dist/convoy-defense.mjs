export function launchConvoy() {
  return { x: 0, z: -1, shield: 100, wave: 1, volleys: 0 };
}

export function convoyRaiders(wave) {
  const lanes = wave === 1 ? [0, -3] : [0, 3, -3];
  return lanes.map((x, index) => ({
    x, z: -8 - index, base: -8 - index, hp: 2, phase: index * 2
  }));
}

export function convoyTarget(convoy, captain) {
  convoy.volleys += 1;
  return convoy.volleys % 3 === 0 ? captain : convoy;
}

export function hitConvoy(convoy, shot) {
  if (!shot.enemy || Math.hypot(shot.x - convoy.x, shot.z - convoy.z) >= 1.25) return false;
  convoy.shield = Math.max(0, convoy.shield - 12);
  return true;
}

export function convoyOutcome(convoy, hull, remaining) {
  if (hull <= 0 || convoy.shield <= 0) return 'lost';
  if (remaining > 0) return 'fighting';
  if (convoy.wave === 2) return 'secured';
  convoy.wave = 2;
  return 'reinforcements';
}
