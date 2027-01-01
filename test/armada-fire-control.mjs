import test from 'node:test';
import assert from 'node:assert/strict';
import {ARMADA_BOLT,interceptSolution,fireContacts,fireContact} from '../dist/armada-fire-control.mjs';
import {match,tick,hulls,spawn} from '../server/fleet-match.mjs';
import {localArmada} from '../dist/local-armada.mjs';

test('lead solves the same finite-lifetime 3D bolt trajectory, not current position or inherited velocity',()=>{
  const shooter={x:100,y:200,z:20,vx:150,vy:40,vz:20};
  const target={x:400,y:200,z:50,vx:0,vy:120,vz:-20};
  const lead=interceptSolution(shooter,target);
  assert.ok(lead&&lead.time>0&&lead.time<ARMADA_BOLT.life);
  assert.ok(lead.point[1]>target.y&&lead.point[2]<target.z);
  assert.ok(Math.abs(Math.hypot(lead.point[0]-100,lead.point[1]-200,lead.point[2]-20)-lead.time*ARMADA_BOLT.speed)<1e-9);
  assert.deepEqual(lead,interceptSolution({...shooter,vx:0,vy:0,vz:0},target));
  assert.equal(interceptSolution(shooter,{x:900,y:200,z:20}),null);
  assert.equal(interceptSolution(shooter,{x:400,y:200,z:20,vx:700}),null);
  assert.ok(interceptSolution(shooter,{x:800,y:200,z:20,vx:-150}),'approaching target can enter range');
  assert.ok(interceptSolution(shooter,{x:400,y:200,z:20,vx:-ARMADA_BOLT.speed}),'linear intercept');
  assert.equal(interceptSolution(shooter,{x:400,y:NaN,z:20}),null);
});

test('hostile contact lock cycles, retains ID through bearing changes and never selects destroyed/friendly/hidden ships',()=>{
  const me={id:0,team:0,hp:90,x:100,y:100,z:0,angle:0,pitch:0,roll:0};
  const a={id:1,team:1,hp:60,x:400,y:100,z:0};
  const b={id:3,team:1,hp:60,x:400,y:150,z:80};
  const capital={id:'capital-0-1',team:1,hp:1800,x:700,y:100,z:-42,radius:55};
  const game={ships:[me,a,b,{...a,id:2,team:0},{...a,id:5,hp:0},{...a,id:7,x:1800}],capitals:[capital,{...capital,id:'not-deployed',deployed:false}]};
  assert.deepEqual(fireContacts(game,me).map(c=>c.target.id),[1,'capital-0-1',3]);
  assert.equal(fireContact(game,me,null).target.id,1);
  assert.equal(fireContact(game,me,1,true).target.id,'capital-0-1');
  assert.equal(fireContact(game,{...me,angle:Math.PI},1).target.id,1,'lock does not jump as camera turns');
  assert.equal(fireContact(game,me,1).aligned,true);
  assert.equal(fireContact(game,me,3).aligned,false);
  assert.ok(fireContact(game,me,3).pitch>0);
  a.hp=0;
  assert.equal(fireContact(game,me,1).target.id,'capital-0-1');
  assert.equal(fireContact({ships:[me],capitals:[]},me,1),null);
});

test('real manual fire increments emission and impact only after swept collision; cooldown and respawn preserve vessel counters',()=>{
  const g=match(6,'armada');g.stage='battle';
  for(const s of g.ships){s.bot=false;s.input=null;}
  const pilot=g.ships[0],foe=g.ships[1];
  Object.assign(pilot,{x:150,y:155,z:0,angle:0,cool:0,input:{fire:true}});
  Object.assign(foe,{x:350,y:155,z:0});
  const hp=foe.hp,shield=foe.shield;
  tick(g,.05);
  assert.equal(pilot.weaponShots,1);assert.equal(pilot.weaponHits,0);assert.equal(foe.hp,hp);
  for(let i=0;i<9;i++)tick(g,.05);
  assert.equal(pilot.weaponShots,1,'held fire cannot bypass cooldown');
  assert.equal(pilot.weaponHits,1);assert.equal(foe.hp,hp);assert.equal(foe.shield,shield-hulls[pilot.hull].damage);
  // Move the only opponent on the firing axis to another altitude; a shot
  // cannot claim a hit simply because the client keeps firing.
  foe.z=100;pilot.cool=0;tick(g,.05);pilot.input=null;
  for(let i=0;i<24;i++)tick(g,.05);
  assert.equal(pilot.weaponShots,2);assert.equal(pilot.weaponHits,1);
  spawn(pilot,true);assert.equal(pilot.weaponHits,1);assert.equal(pilot.weaponShots,2);
});

test('solo rematch resets actual weapon stats; legacy ships without counters can emit',()=>{
  const local=localArmada({fleetSize:6});
  let state=local.command('start',{},0);
  for(let t=50;t<=800;t+=50)state=local.command('input',{fire:true},t);
  assert.ok(state.game.ships.find(s=>s.id===0).weaponShots>0);
  for(let t=1050;t<=122000&&state.game.stage==='battle';t+=250)state=local.command('input',{},t);
  assert.equal(state.game.stage,'finished');
  state=local.command('start',{},122000);
  assert.equal(state.game.ships.find(s=>s.id===0).weaponShots,0);
  assert.equal(state.game.ships.find(s=>s.id===0).weaponHits,0);
  // Legacy checkpoint shape: no new keys until an authoritative emission.
  const g=match(6,'armada');g.stage='battle';const s=g.ships[0];s.bot=false;s.input={fire:true};s.cool=0;
  delete s.weaponShots;delete s.weaponHits;tick(g,.05);
  assert.equal(s.weaponShots,1);assert.equal(s.weaponHits??0,0);
});

test('constant-velocity lead succeeds on a moving 3D target where pointing at its current position misses',()=>{
  function simulate(useLead){
    const g=match(6,'armada');g.stage='battle';
    for(const s of g.ships){s.bot=false;s.input=null;if(s.id>1)s.hp=0;}
    const pilot=g.ships[0],foe=g.ships[1];
    Object.assign(pilot,{x:150,y:155,z:0,angle:0,cool:0});
    // This Bastion maintains its normal 110 m/s transverse flight input.
    Object.assign(foe,{x:450,y:155,z:30,vx:0,vy:110,vz:0,input:{y:1}});
    const point=useLead?interceptSolution(pilot,foe).point:[foe.x,foe.y,foe.z];
    const [x,y,z]=point.map((v,i)=>v-[pilot.x,pilot.y,pilot.z][i]);
    pilot.angle=Math.atan2(y,x);pilot.pitch=Math.atan2(z,Math.hypot(x,y));pilot.input={fire:true};
    tick(g,.05);pilot.input=null;
    for(let n=0;n<24;n++)tick(g,.05);
    return {shots:pilot.weaponShots,hits:pilot.weaponHits,hp:foe.hp,shield:foe.shield};
  }
  assert.deepEqual(simulate(false),{shots:1,hits:0,hp:hulls[1].hp,shield:50});
  assert.deepEqual(simulate(true),{shots:1,hits:1,hp:hulls[1].hp,shield:50-hulls[0].damage});
});
