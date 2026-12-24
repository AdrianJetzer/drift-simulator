// Abkürzung. Aufruf mit 1 (Zufallsfahrten, Leitplanken), 2 (Rundenzeit mit und ohne), 3 (Zugtreffer, Bildzeit).
(async()=>{const part=+process.argv[2];const b=await require('./browser').open(9520+part);await b.size(1200,720,1);await b.send('Page.addScriptToEvaluateOnNewDocument',{source:`window.ERR=[];addEventListener("error",e=>ERR.push(e.message+' '+e.lineno))`});
await b.send('Page.navigate',{url:'http://localhost:8377/'});await b.sleep(2500);await b.ev(`DS.app.homePlay('offline')`);await b.sleep(800);
await b.ev(`{DS.Room.offline=()=>({send(){},close(){},readyState:0});const q=DS.app.net.ws;q.onmessage=null;DS.app.net.url=null;q.close()};DS.app.race.on=false;DS.app.hold=true;DS.app.home.left=-1e9;`);await b.sleep(1200);
if(part===1){ // Zufallsfahrten auf der Abkürzung: bleibt das Auto drin?
console.log('Leitplanken',await b.ev(`(()=>{const A=DS.app,c=A.car,T=A.track,K=T.cut,h=DS.Audio.hit;DS.Audio.hit=()=>{};const B=[[2.15,1],[2.15,-1],[-2.15,1],[-2.15,-1]],n={};let worst=0,air=0,cnt=0,nan=0,ends={vor:0,zurueck:0,drin:0};const t0=performance.now();
for(let r=0;r<160&&performance.now()-t0<2600;r++){cnt++;A.placeCar(K.iA);const q=6+Math.random()*52,u=(Math.random()-.5)*9;c.x=K.ax+K.ux*q-K.uy*u;c.y=K.ay+K.uy*q+K.ux*u;c.z=0;c.air=false;c.psi=c.theta=Math.random()*6.283;c.s=10+Math.random()*38;A.input.throttle=1;A.input.brake=0;A.input.steer=(Math.random()-.5)*2;
for(let k=0;k<500;k++){A.substep();if(k>60){for(const p of B){const x=c.x+p[0]*Math.cos(c.psi)-p[1]*Math.sin(c.psi),y=c.y+p[0]*Math.sin(c.psi)+p[1]*Math.cos(c.psi);T.nearest(x,y,n,c.z);worst=Math.max(worst,n.dist-10.8)}}if(c.air)air++;if(!isFinite(c.x))nan++}T.nearest(c.x,c.y,n,c.z);ends[n.cut?'drin':(n.idx<K.iA+40?'zurueck':'vor')]++}
DS.Audio.hit=h;return JSON.stringify({faelle:cnt,weitesteUeberschreitung:+worst.toFixed(3),schritteInDerLuft:air,nan,ends})})()`));
console.log('ganze Strecke',await b.ev(`(()=>{const A=DS.app,c=A.car,T=A.track,h=DS.Audio.hit;DS.Audio.hit=()=>{};const n={};let worst=0,air=0,cnt=0;const t0=performance.now();
for(let r=0;r<200&&performance.now()-t0<2600;r++){cnt++;const i=400+Math.floor(Math.random()*450);A.placeCar(i);c.s=15+Math.random()*33;c.psi=c.theta=Math.atan2(T.ty[i],T.tx[i])+(Math.random()-.5);A.input.throttle=1;A.input.steer=(Math.random()-.5)*1.6;for(let k=0;k<450;k++){A.substep();if(c.air)air++;T.nearest(c.x,c.y,n,c.z);if(k>60)worst=Math.max(worst,n.dist-9.8)}}DS.Audio.hit=h;return JSON.stringify({faelle:cnt,mitteUeber:+worst.toFixed(3),schritteInDerLuft:air})})()`));
}
if(part===2){ // Autopilot: normale Runde gegen Abkürzung, zählt die Runde?
for(const cut of [false,true])console.log(cut?'mit Abkürzung':'normal',await b.ev(`(()=>{const A=DS.app,c=A.car,T=A.track,K=T.cut,h=DS.Audio.hit;let hits=0;DS.Audio.hit=()=>{hits++};A.train.free=performance.now()+1e9;A.reset();const n={};let t=0,out={},step=1/60,laps=0,prev=A.solo.laps;A.solo.laps=0;const L=[];
const line=[];if(${cut}){for(let i=0;i<K.s0/T.ds;i++)line.push([T.px[i],T.py[i]]);K.line.forEach(p=>line.push(p));for(let i=Math.ceil(K.s1/T.ds);i<T.N;i++)line.push([T.px[i],T.py[i]])}else for(let i=0;i<T.N;i++)line.push([T.px[i],T.py[i]]);
let j=4;const M=line.length,at=k=>line[(k+M)%M];let maxv=0,vb=0,split={};const t0=performance.now();
while(t<75&&A.solo.laps<1&&performance.now()-t0<9000){let b=1e9;for(let k=j-3;k<j+12;k++){const p=at(k),d=Math.hypot(p[0]-c.x,p[1]-c.y);if(d<b){b=d;var jj=k}}j=jj;const la=Math.round(7+c.speed*.32),p=at(j+la);let e=Math.atan2(p[1]-c.y,p[0]-c.x)-c.psi;e=Math.atan2(Math.sin(e),Math.cos(e));let kap=0;for(let q=0;q<c.speed*1.0+8;q+=3){const a=at(j+q),m=at(j+q+5),z=at(j+q+10);let w=Math.atan2(z[1]-m[1],z[0]-m[0])-Math.atan2(m[1]-a[1],m[0]-a[0]);w=Math.abs(Math.atan2(Math.sin(w),Math.cos(w)))/7;kap=Math.max(kap,w)}const vt=Math.min(48,Math.sqrt(22/Math.max(kap,1e-3)));
A.input.steer=Math.max(-1,Math.min(1,-e*2.6));A.input.throttle=c.speed<vt?1:0;A.input.brake=c.speed>vt+4?.8:0;for(let k=0;k<5;k++)A.substep();const it={};A.simulate(1e-9);t+=step;T.nearest(c.x,c.y,it,c.z);if(!split.a&&it.idx*T.ds>560&&it.idx*T.ds<620)split.a=t;if(split.a&&!split.b&&it.idx*T.ds>805&&it.idx*T.ds<850)split.b=t;if(it.idx*T.ds>560&&it.idx*T.ds<800)maxv=Math.max(maxv,c.z)}
DS.Audio.hit=h;return JSON.stringify({zeit:+t.toFixed(1),rundeGezaehlt:A.solo.laps,abschnitt:+(split.b-split.a).toFixed(1),planken:hits,hoechste:+maxv.toFixed(1)})})()`));
}
if(part===3){ // Zug trifft Auto, Schild, Rakete
console.log('Treffer',await b.ev(`(async()=>{const A=DS.app,c=A.car,T=A.track,K=T.cut,out={};A.hold=false;const put=async(t,z,u)=>{A.wreck.t=0;A.wreck.shield=0;A.placeCar(K.iA);c.x=K.ax+K.ux*K.railQ;c.y=T.rail.y+(u||0);c.z=z||0;c.s=0;c.psi=c.theta=1.57;A.train.free=performance.now()-t*1000};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
await put(17.2);let t0=performance.now();while(!(A.wreck.t>0)&&performance.now()-t0<4000)await wait(16);out.erwischtNach=((performance.now()-t0)/1000).toFixed(2);const xs=c.x;await wait(3500);out.danach=[c.x.toFixed(0),c.y.toFixed(0),c.z.toFixed(1),'Wrack '+A.wreck.t];
await wait(2600);A.wreck.shield=0;A.shield.on=8;await put(17.2);A.shield.on=8;t0=performance.now();while(!(A.wreck.t>0)&&performance.now()-t0<4000)await wait(16);out.mitSchild=A.wreck.t>0;await wait(5500);
A.shield.on=0;await put(17.2,0,-9);await wait(3500);out.neunMeterDaneben=A.wreck.t>0?'getroffen':'heil';
A.train.free=performance.now()+1e9;return JSON.stringify(out)})()`));
console.log('Bildzeit',await b.ev(`(async()=>{const A=DS.app;A.placeCar(560);A.train.free=performance.now()-14000;const d=[];let l=performance.now();for(let k=0;k<420;k++){await new Promise(r=>requestAnimationFrame(r));const n=performance.now();d.push(n-l);l=n}d.sort((a,b)=>a-b);const r=A.renderer.info;return JSON.stringify({median:d[210].toFixed(1),laengstes:d[419].toFixed(1),programme:r.programs.length})})()`));
}
console.log(part,await b.ev(`JSON.stringify(ERR)`));b.close();process.exit()})();
