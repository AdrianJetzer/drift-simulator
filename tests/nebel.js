// Sprung durch den Nebel am Ziel-Kicker: Bilder und Bildzeit.
(async()=>{const b=await require('./browser').open(9581);await b.size(1200,720,1);await b.send('Page.addScriptToEvaluateOnNewDocument',{source:`window.ERR=[];addEventListener("error",e=>ERR.push(e.message+' '+e.lineno))`});
await b.send('Page.navigate',{url:'http://localhost:8377/'});await b.sleep(2500);await b.ev(`DS.app.homePlay('offline')`);
await b.ev(`(async()=>{const t=performance.now();while(DS.app.race.phase!=='race'&&performance.now()-t<12000)await new Promise(r=>setTimeout(r,50))})()`);
console.log(await b.ev(`(async()=>{const A=DS.app,c=A.car,T=A.track,j=T.jumps.find(q=>q.fog),R=A.renderer,p0=R.info.programs.length;window.SH=[];A.placeCar(j.start-6);await new Promise(r=>requestAnimationFrame(r));c.s=39;dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW'}));dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowUp'}));
const f=[];let l=performance.now(),t0=0,next=0.12,big=0;while(true){await new Promise(r=>requestAnimationFrame(r));const n=performance.now();if(!t0&&c.air)t0=n;if(t0){const t=(n-t0)/1000;if(t>next){SH.push([t.toFixed(2),R.domElement.width,(()=>{A.three.renderer.render(A.three.scene,A.three.camera);return R.domElement.toDataURL('image/jpeg',.85)})()]);next+=.3;await new Promise(r=>requestAnimationFrame(r));l=performance.now();continue}if(t>1.75)break}f.push(n-l);l=n;if(n-t0>15000&&t0)break}
f.sort((a,b)=>a-b);return JSON.stringify({bilder:SH.map(q=>q[0]),median:f[f.length>>1].toFixed(1),laengstes:f[f.length-1].toFixed(1),shader:[p0,R.info.programs.length],ERR})})()`));
const n=await b.ev('SH.length');for(let k=0;k<n;k++)require('./browser').save('nb'+k+'.jpg',Buffer.from((await b.ev('SH['+k+'][2]')).split(',')[1],'base64'));
b.close();process.exit()})();
