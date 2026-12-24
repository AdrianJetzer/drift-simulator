// Gegner auf allen drei Strecken im Zeitraffer.
// Rennen nur mit Gegnern, im Zeitraffer
const B=require('../js/bots.js');
for(const k of [0,1,2]){let now=1000,laps={},last={},fx={},maxn=0,jump=0,prev={},t0=0,cnt=0;
 const bots=B.create({send(m){m=JSON.parse(m);if(m.t==='fx'){fx[m.k]=(fx[m.k]||0)+1;return}const p=prev[m.i],d=m.d;if(m.d.some(x=>!isFinite(x)))throw 'NaN';if(p&&!(d[13]&6)&&!(p[13]&6)){const q=Math.hypot(d[1]-p[1],d[2]-p[2],d[3]-p[3]);if(q>4.5)jump++}prev[m.i]=d;cnt++},lap(b,l){(laps[b.name]=laps[b.name]||[]).push(((now-t0)/1000).toFixed(1))}});
 const t=Date.now();bots.useTrack(k);const tb=Date.now()-t;for(let q=0;q<6;q++)bots.grid(bots.add(100+q,q),q);
 const T=bots._prepare(k);const r=()=>0;const pd=[];for(let q=0;q<10;q++){pd.push(60+q*T.L/10.5,[-5,5,0][q%3])}bots.pads(k,pd);
 for(let q=0;q<20;q++){bots.step(now,'count',[]);now+=50}t0=now;let resets=0;const t1=Date.now();
 for(let q=0;q<20*180;q++){bots.step(now,'race',[]);now+=50;bots.list.forEach(b=>{if(!(b.dead>0))maxn=Math.max(maxn,Math.abs(b.n))})}
 console.log('Strecke',k,'Bau',tb,'ms, Rechnen',(Date.now()-t1),'ms für 180 s, max Seite',maxn.toFixed(1),'Sprünge',jump,JSON.stringify(fx));console.log('  ',JSON.stringify(laps))}
