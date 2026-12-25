module.exports=async({p,shot,ev})=>{
const S=(n,x)=>shot(n,`(()=>{const g=__game;${x};g.compose();return g.renderer.info.render.calls})()`);
// blows on a wall, seen from both sides
await ev(`(()=>{const g=__game;window.V3=(x,y,z)=>new g.THREE.Vector3(x,y,z);window.run=n=>{for(let i=0;i<n;i++){g.tick(1/60);if(i%8==7)g.frame(.13)}};
window.whack=(o,d,n,pw,tool)=>{const R=g.R;let c=0;for(let i=0;i<n;i++){const a=V3(...o),dd=V3(...d).normalize();const h=g.W.phys.castRay(new R.Ray(a,dd),2.2,true,undefined,(8<<16)|0xffff,undefined,undefined,k=>{const e=g.W.ents.get(k.handle);return e&&!(e.type==='frag'&&e.small)});if(!h)break;const e=g.W.ents.get(h.collider.handle);g.hit(e,a.addScaledVector(dd,h.timeOfImpact),dd,pw,tool);c++;run(18)}return c}})()`);
for(const n of [1,2,7]){ console.log(await ev(`(()=>{const a=whack([-4.35,1.5,6],[0,0,-1],${n},1.05,0),b=whack([-7.2,1.5,6],[0,0,-1],${n},.8,1);run(40);return JSON.stringify([a,b,__game.W.broken,__game.W.dyn.size])})()`));
await S('w'+n+'u',`g.frame(.016);g.view(-5.8,1.7,8.0,-5.8,1.35,4.3,60);g.renderer.toneMappingExposure=.6`);await S('w'+n+'s',`g.view(-5.8,1.9,1.7,-5.8,1.2,4.3,80);g.renderer.toneMappingExposure=1.6`);}
};
