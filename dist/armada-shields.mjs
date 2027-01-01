// Fictional Armada balance. The browser and authoritative match share these
// profiles; shields never affect the Classic rules or strategic capital HP.
export const ARMADA_SHIELDS=Object.freeze([
  Object.freeze({capacity:30,delay:4,recharge:10}), // Peregrine
  Object.freeze({capacity:50,delay:5,recharge:9}),  // Bastion
  Object.freeze({capacity:42,delay:3,recharge:12})  // Vesper
]);
export const shieldProfile=ship=>ARMADA_SHIELDS[ship.hull];
export function resetShield(ship){
  ship.shield=shieldProfile(ship).capacity;ship.shieldDelay=0;
  ship.shieldHitsTaken=0;
}
// Legacy live checkpoints start empty and earn protection through recharge.
// New launches and respawns are initialized full by resetShield.
export function ensureShield(ship){
  const p=shieldProfile(ship);
  if(!Number.isFinite(ship.shield)||!Number.isFinite(ship.shieldDelay)){
    ship.shield=0;ship.shieldDelay=p.delay;
  }
  ship.shield=Math.max(0,Math.min(p.capacity,ship.shield));
  ship.shieldDelay=Math.max(0,Math.min(p.delay,ship.shieldDelay));
  if(!Number.isSafeInteger(ship.shieldHitsTaken)||ship.shieldHitsTaken<0)ship.shieldHitsTaken=0;
}
export function advanceShield(ship,dt){
  ensureShield(ship);
  if(ship.hp<=0)return;
  const p=shieldProfile(ship);
  const chargeTime=Math.max(0,dt-ship.shieldDelay);
  ship.shieldDelay=Math.max(0,ship.shieldDelay-dt);
  ship.shield=Math.min(p.capacity,ship.shield+p.recharge*chargeTime);
}
// The swept collision remains the sole hit authority; shield absorption is
// resolved before existing hull and kill logic. All hostile hits reset delay.
export function shieldOverflow(ship,damage){
  ensureShield(ship);
  const absorbed=Math.min(ship.shield,damage);
  ship.shield-=absorbed;ship.shieldDelay=shieldProfile(ship).delay;
  if(absorbed>0)ship.shieldHitsTaken++;
  return damage-absorbed;
}
