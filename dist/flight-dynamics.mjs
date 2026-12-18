// Simulation units: metres, seconds, radians. XY is the sector plane; Z is altitude.
export const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export const axis=x=>Number.isFinite(x)?clamp(x,-1,1):0;
export const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
export function basis(yaw,pitch,roll){
 const c=Math.cos(yaw),s=Math.sin(yaw),p=Math.sin(pitch),q=Math.cos(pitch),r=Math.sin(roll),t=Math.cos(roll);
 const f=[c*q,s*q,p],right=[-s,c,0],up=[-c*p,-s*p,q];
 return {forward:f,right:right.map((v,i)=>v*t+up[i]*r),up:up.map((v,i)=>v*t-right[i]*r)};
}
export function resetFlight(s){
 Object.assign(s,{z:0,vx:0,vy:0,vz:0,pitch:0,roll:0});
}
export function integrateFlight(s,input,profile,dt,limit){
 const yaw=axis(input.yaw),pitch=axis(input.pitch),roll=axis(input.roll);
 s.angle=wrap(s.angle+yaw*1.7*dt);
 s.pitch=clamp(s.pitch+pitch*1.25*dt,-1.45,1.45);
 s.roll=wrap(s.roll+roll*2.1*dt);
 const {forward,right,up}=basis(s.angle,s.pitch,s.roll);
 const local=[axis(input.thrust),axis(input.strafe),axis(input.lift)];
 let wanted=input.local?forward.map((v,i)=>v*local[0]+right[i]*local[1]+up[i]*local[2]):[axis(input.x),axis(input.y),axis(input.lift)];
 const magnitude=Math.max(1,Math.hypot(...wanted));
 const blend=1-Math.exp(-dt*(input.brake?7:2.4));
 wanted=wanted.map(v=>input.brake?0:v*profile.speed/magnitude);
 for(const [i,key] of ['vx','vy','vz'].entries())s[key]+=(wanted[i]-s[key])*blend;
 for(const [p,v,low,high] of [['x','vx',18,942],['y','vy',18,limit-18],['z','vz',-180,180]]){
  const next=s[p]+s[v]*dt;s[p]=clamp(next,low,high);if(s[p]!==next)s[v]=0;
 }
}
export const distance3=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,(a.z??0)-(b.z??0));
// Earliest segment-sphere intersection. Includes starting inside and rejects beyond segment.
export function segmentHit(a,b,c,r){
 const d=[b.x-a.x,b.y-a.y,(b.z??0)-(a.z??0)],m=[a.x-c.x,a.y-c.y,(a.z??0)-(c.z??0)];
 const dot=(u,v)=>u.reduce((sum,x,i)=>sum+x*v[i],0);
 const C=dot(m,m)-r*r;if(C<=0)return 0;
 const A=dot(d,d),B=dot(m,d);if(A===0||B>=0)return null;
 const discriminant=B*B-A*C;if(discriminant<0)return null;
 const t=(-B-Math.sqrt(discriminant))/A;return t>=0&&t<=1?t:null;
}
