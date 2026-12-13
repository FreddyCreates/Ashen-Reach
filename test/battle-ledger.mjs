import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {battleLedger,battleReceipt} from '../server/battle-ledger.mjs';
import {match,tick} from '../server/fleet-match.mjs';
test('finished round survives reopening and duplicate write is idempotent',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'ashen-battle-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const m=match(12,'armada');const id=randomUUID();assert.throws(()=>battleReceipt('abc',m,id,1000));
 m.stage='finished';m.score=[12,8];const receipt=battleReceipt('abc',m,id,1000);
 await battleLedger(dir).append(receipt);await battleLedger(dir).append(receipt);
 assert.deepEqual(await battleLedger(dir).recent(),[receipt]);
 await assert.rejects(battleLedger(dir).append({...receipt,score:[0,8]}));
 assert.equal(receipt.winner,0);
});
test('fleet command changes the actual AI objective role',()=>{
 const m=match(12,'armada');m.stage='battle';m.orders[0]='siege';tick(m,.05);
 assert.ok(m.ships.filter(s=>s.team===0).every(s=>s.role==='siege'));
 assert.ok(m.ships.filter(s=>s.team===1).some(s=>s.role!=='siege'));
});
