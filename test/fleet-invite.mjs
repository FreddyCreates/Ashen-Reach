import test from 'node:test';
import assert from 'node:assert/strict';
import {roomCode,inviteUrl} from '../dist/fleet-invite.mjs';

const base='https://play.example/game/fleet.html?theater=2&hull=1#bridge';
test('room-code entry accepts case-insensitive codes and same-host invite links only',()=>{
  assert.equal(roomCode(' A1B2C3 ',base),'a1b2c3');
  assert.equal(roomCode('https://play.example/game/fleet.html?room=A1B2C3',base),'a1b2c3');
  for(const value of ['',null,'a1b2','abcdzz','https://other.example/game/fleet.html?room=a1b2c3','https://play.example/other/fleet.html?room=a1b2c3','https://user:pass@play.example/game/fleet.html?room=a1b2c3']){
    assert.equal(roomCode(value,base),null);
  }
});
test('share URL includes only room identifier, not host settings or credential',()=>{
  const shared=inviteUrl(base+'&token=private','A1B2C3');
  assert.equal(shared,'https://play.example/game/fleet.html?room=a1b2c3');
  assert.equal(roomCode(shared,base),'a1b2c3');
  assert.throws(()=>inviteUrl(base,'LOCAL'),/Invalid room code/);
});
