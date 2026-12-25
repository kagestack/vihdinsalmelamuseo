module.exports=async({shot,ev})=>{const S=(n,x)=>shot(n,`(()=>{const g=__game;${x};g.compose();return g.W.broken})()`);
await S('h1',`g.car.reset({x:-3.5,y:.62,z:22,a:Math.PI});g.car.b.setLinvel({x:0,y:0,z:-13},true);g.inp.fwd=true;for(let i=0;i<110;i++){g.tick(1/60);if(i%8==7)g.frame(.13)}g.inp.fwd=false;g.car.reset({x:9,y:.8,z:15,a:2});for(let i=0;i<60;i++){g.tick(1/60);if(i%8==7)g.frame(.13)}g.view(-7,2.2,12,-3.4,1.6,3,60);g.renderer.toneMappingExposure=.6`);
await S('h2',`g.view(-6.5,2.1,-2.5,-3.2,1.2,4,75);g.renderer.toneMappingExposure=1.4`);
await S('h3',`g.rebuild();g.frame(.016);g.view(-7,2.2,12,-3.4,1.6,3,60);g.renderer.toneMappingExposure=.6`);};
