// Invite URLs only identify a room. The private seat credential stays in the
// pilot's browser and is never propagated to a friend's device.
export function roomCode(value,base){
  const raw=String(value??'').trim();
  if(/^[a-f0-9]{6}$/i.test(raw))return raw.toLowerCase();
  try{
    const here=new URL(base),url=new URL(raw);
    if(url.origin!==here.origin||url.pathname!==here.pathname||url.username||url.password)return null;
    const code=url.searchParams.get('room');
    return /^[a-f0-9]{6}$/i.test(code??'')?code.toLowerCase():null;
  }catch{return null}
}
export function inviteUrl(base,code){
  if(!/^[a-f0-9]{6}$/i.test(code??''))throw Error('Invalid room code');
  const url=new URL(base);
  url.search='';url.hash='';url.username='';url.password='';
  url.searchParams.set('room',code.toLowerCase());
  return url.href;
}
