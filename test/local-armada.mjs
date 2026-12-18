import test from 'node:test';
import assert from 'node:assert/strict';
import {localArmada} from '../dist/local-armada.mjs';
test('solo uses actual Armada simulation and pilot commands',()=>{const a=localArmada();let r=a.command('start',{},0);assert.equal(r.game.combatants,24);assert.equal(r.game.stage,'battle');for(let t=50;t<=1000;t+=50)r=a.command('input',{lift:1},t);assert.ok(r.game.ships[0].z>3);r=a.command('order',{order:'siege'},1000);assert.equal(r.game.orders[0],'siege');assert.equal(r.game.capitals.length,2);});
