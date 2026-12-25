// follow named roads with real physics: node env ROADS=name,name
module.exports=async({p,shot,ev})=>{
const names=(process.env.RD||'Oravalantie').split(',');
await ev(()=>{window.L=null;return import('./js/land.js').then(m=>{window.L=m})});
await ev(()=>{const g=__game,L=window.L;
g.chain=name=>{ // join the pieces of a road
  const R=L.ROADS.filter(r=>r.name===name&&!r.kind.trail).map(r=>{const o=[];for(let k=0;k<r.p.length;k+=3)o.push([r.p[k],r.p[k+1],r.p[k+2]]);return o});if(!R.length)return null;
  R.sort((a,b)=>b.length-a.length);let c=R.shift(),go=true;const d=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
  while(go){go=false;for(let i=0;i<R.length;i++){const s=R[i],a=c[0],b=c.at(-1);if(d(b,s[0])<2.5)c=c.concat(s.slice(1));else if(d(b,s.at(-1))<2.5)c=c.concat([...s].reverse().slice(1));else if(d(a,s.at(-1))<2.5)c=s.concat(c.slice(1));else if(d(a,s[0])<2.5)c=[...s].reverse().concat(c.slice(1));else continue;R.splice(i,1);go=true;break}}
  return c};
g.follow=(c,vmax,secs)=>{ // pure pursuit
  const car=g.car,o={len:0,done:0,maxLat:0,minClear:9,maxClear:-9,jump:0,jumps:[],hits:0,stuck:null,top:0,ms:0,maxms:0,tilt:1};const K=L.HEAD;for(let i=1;i<c.length;i++)o.len+=Math.hypot(c[i][0]-c[i-1][0],c[i][2]-c[i-1][2]);
  const inside=q=>q[0]>-3500&&q[0]<700&&q[2]>-1000&&q[2]<1700;let i=0;while(i<c.length-2&&!inside(c[i]))i++;let end=c.length-1;while(end>i&&!inside(c[end]))end--;
  if(!g.keep){const a=Math.atan2(c[i+1][0]-c[i][0],c[i+1][2]-c[i][2]);car.reset({x:c[i][0],y:c[i][1]+.7,z:c[i][2],a});}
  const inp=g.inp;let slow=0,T=0;const N=secs*60;let lvy=0,h0=null;const kinds={};
  for(let n=0;n<N;n++){const t=car.b.translation(),r=car.b.rotation(),v=Math.abs(car.speed);
    while(i<end){const d=Math.hypot(c[i][0]-t.x,c[i][2]-t.z);if(d<Math.max(4.5,v*.55))i++;else break}
    if(i>=end&&Math.hypot(c[end][0]-t.x,c[end][2]-t.z)<5){o.done=1;break}
    const f=new g.THREE.Vector3(0,0,1).applyQuaternion(new g.THREE.Quaternion(r.x,r.y,r.z,r.w)),yaw=Math.atan2(f.x,f.z),want=Math.atan2(c[i][0]-t.x,c[i][2]-t.z);let e=want-yaw;e=Math.atan2(Math.sin(e),Math.cos(e));
    let bend=0;for(let k=i;k<Math.min(end-1,i+7);k++){const a=Math.atan2(c[k+1][0]-c[k][0],c[k+1][2]-c[k][2]);let q=a-yaw;q=Math.abs(Math.atan2(Math.sin(q),Math.cos(q)));bend=Math.max(bend,q)}
    const goal=Math.min(vmax,Math.max(5,vmax*(1-bend*.95)));const s=Math.max(-1,Math.min(1,e*(v>9?3.2:2.4)));inp.left=Math.max(0,s);inp.right=Math.max(0,-s);inp.fwd=car.speed<goal;inp.back=car.speed>goal+2.5;
    const t0=performance.now();g.tick(1/60);const ms=performance.now()-t0;o.ms+=ms;o.maxms=Math.max(o.maxms,ms);T++;
    const q=car.b.translation(),h=L.surfaceAt(q.x,q.z),cl=q.y-h;if(T>60){o.minClear=Math.min(o.minClear,cl);o.maxClear=Math.max(o.maxClear,cl);const vy=car.b.linvel().y,dv=Math.abs(vy-lvy);if(dv>o.jump)o.jump=dv;if(dv>1.2&&o.jumps.length<6)o.jumps.push([Math.round(q.x),Math.round(q.z),+dv.toFixed(1),+v.toFixed(0)]);lvy=vy;o.tilt=Math.min(o.tilt,car.upright());
      const ra=L.roadAt(q.x,q.z);o.maxLat=Math.max(o.maxLat,ra.edge);const ks=car.under[2];}
    o.top=Math.max(o.top,v);slow=v<.8?slow+1:0;if(slow>240){o.stuck=[Math.round(q.x),Math.round(q.z)];break}}
  inp.left=inp.right=0;inp.fwd=inp.back=false;o.secs=Math.round(T/60);o.at=Object.values(car.b.translation()).map(v=>Math.round(v));o.ms=+(o.ms/T).toFixed(2);o.maxms=+o.maxms.toFixed(1);for(const k of['maxLat','minClear','maxClear','jump','top','tilt'])o[k]=+o[k].toFixed(2);o.len=Math.round(o.len);return o};0});
for(const n of names){const [name,v]=n.split(':');console.log(name,JSON.stringify(await ev(`(()=>{const c=__game.chain(${JSON.stringify(name)});if(!c)return 'none';return __game.follow(c,${v||16},240)})()`)))}
};
