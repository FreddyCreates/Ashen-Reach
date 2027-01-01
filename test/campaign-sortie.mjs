import test from 'node:test';
import assert from 'node:assert/strict';
import {fleetSortieUrl,sortieSelection,campaignResultText} from '../dist/campaign-sortie.mjs';

test('captain carries world and hull into a sortie, frontier worlds remain practice',()=>{
  for(let theater=0;theater<4;theater++)for(let hull=0;hull<3;hull++)
    assert.deepEqual(sortieSelection(fleetSortieUrl(theater,hull).split('?')[1]),{theater:String(theater),hull:String(hull)});
  assert.deepEqual(sortieSelection(fleetSortieUrl(5,2).split('?')[1]),{theater:'',hull:'2'});
  for(const search of ['', '?theater=4&hull=3','?theater=1.0&hull=-1','?room=abc123&theater=1&hull=2'])
    assert.deepEqual(sortieSelection(search),{theater:'',hull:''});
});
test('the result only promises territorial change after server confirms settlement',()=>{
  const g={stage:'finished',theater:0};
  assert.equal(campaignResultText({...g,stage:'battle'}),'');
  assert.equal(campaignResultText({...g,history:'enabled'}),'Awaiting campaign settlement');
  assert.match(campaignResultText({...g,history:'error'}),/failed/);
  assert.match(campaignResultText({...g,history:'disabled'}),/unavailable/);
  assert.equal(campaignResultText({...g,history:'saved'}),'Campaign result recorded');
  assert.match(campaignResultText({...g,theater:null,history:'saved'}),/no territorial change/);
});
