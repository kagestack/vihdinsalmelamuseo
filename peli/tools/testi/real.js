// node real.js: the real page with its real start button and real keys
const {chromium}=require('playwright'),http=require('http'),fs=require('fs'),path=require('path');
const R=process.env.ROOT||path.resolve(__dirname,'../../..'),O=(process.env.OUT||require('os').tmpdir()+'/peli-testi')+'/';fs.mkdirSync(O,{recursive:true});
const mt={json:'application/json',js:'text/javascript',css:'text/css',html:'text/html',webp:'image/webp',svg:'image/svg+xml',woff2:'font/woff2'};
const s=http.createServer((q,r)=>{let f=path.join(R,decodeURI(q.url.split('?')[0]));if(f.endsWith('/'))f+='index.html';fs.readFile(f,(e,d)=>{if(e){console.log('404',q.url);r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':mt[f.split('.').pop()]||'application/octet-stream'});r.end(d)})}).listen(0,async()=>{
const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}),p=await b.newPage({viewport:{width:480,height:300}});
p.on('console',m=>{if(m.type()==='error')console.log('error',m.text().slice(0,300))});p.on('pageerror',e=>console.log('PAGEERR',e.stack.slice(0,400)));
const t0=Date.now();await p.goto(`http://localhost:${s.address().port}/peli/?q=0`);await p.waitForSelector('#aloita:not([disabled])',{timeout:120000});console.log('ready',Date.now()-t0);
const st=()=>p.evaluate(()=>{const g=__game,t=g.car.b.translation();return {x:+t.x.toFixed(1),y:+t.y.toFixed(1),z:+t.z.toFixed(1),kmh:+(g.car.speed*3.6).toFixed(1),steer:String(g.car.steer),driving:g.driving,cls:document.body.className,map:g.map?.open,road:g.map?.road,dir:(()=>{const f=new g.THREE.Vector3(0,0,1).applyQuaternion(g.car.b.rotation());return Math.round(Math.atan2(f.x,f.z)*57.3)})()}});
await p.click('#aloita',{timeout:60000});await p.waitForTimeout(500);console.log('start',JSON.stringify(await st()));
await p.keyboard.down('w');await p.waitForTimeout(9000);console.log('w',JSON.stringify(await st()));
await p.keyboard.up('w');for(const k of ['a','d']){await p.keyboard.down('w');await p.keyboard.down(k);await p.waitForTimeout(3500);console.log('w+'+k,JSON.stringify(await st()));await p.keyboard.up(k);await p.keyboard.up('w');}
await p.keyboard.press('m');await p.waitForTimeout(800);console.log('m',JSON.stringify(await st()));await p.keyboard.press('m');
await p.keyboard.down('Space');await p.waitForTimeout(5000);await p.keyboard.up('Space');await p.keyboard.press('e');await p.waitForTimeout(1500);console.log('e',JSON.stringify(await st()));
await p.screenshot({path:O+'real.png',timeout:60000});await p.keyboard.press('r');await p.waitForTimeout(1500);console.log('r',JSON.stringify(await st()));
await b.close();s.close()});
