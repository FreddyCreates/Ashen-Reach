// Navigation transfers the selected ship and current founding-world context,
// not the player's live position or the outcome of any local encounter.
export function fleetSortieUrl(sector,hull){
  const query=new URLSearchParams();
  if(Number.isInteger(sector)&&sector>=0&&sector<4)query.set('theater',String(sector));
  if(Number.isInteger(hull)&&hull>=0&&hull<3)query.set('hull',String(hull));
  return './fleet.html?'+query;
}
export function sortieSelection(search){
  const query=new URLSearchParams(search);
  const valid=(key,max)=>{const value=query.get(key);return value!==null&&/^[0-9]$/.test(value)&&Number(value)<max?value:'';};
  return query.has('room')?{theater:'',hull:''}:{theater:valid('theater',4),hull:valid('hull',3)};
}
export function campaignResultText(game){
  if(game.stage!=='finished')return '';
  if(game.theater==null)return 'Practice result · no territorial change';
  if(game.history==='saved')return 'Campaign result recorded';
  if(game.history==='error')return 'Campaign settlement failed · server retrying';
  if(game.history==='disabled')return 'Campaign settlement unavailable';
  return 'Awaiting campaign settlement';
}
