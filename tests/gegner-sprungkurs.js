// 14 Rennen der Gegner auf dem Sprungkurs: Bahnübergänge.
const B=require('../js/bots.js');let laps=0,hits=0,sp=0,nan=0,back=0,wait=0,L=[],lt;
for(let run=0;run<14;run++){let now=1000+run*1e6,t0=0,prev={};lt={};const bots=B.create({send(m){m=JSON.parse(m);if(m.t==='fx'){if(m.k==='hit'&&m.d[0]===m.i&&Math.abs(m.d[1]-304)<6)hits++;return}if(m.d.some(x=>!isFinite(x)))nan++},lap(b){laps++;const x=(now-t0)/1000;L.push(x-(lt[b.id]||0));lt[b.id]=x}});
bots.useTrack(1);for(let q=0;q<6;q++)bots.grid(bots.add(100+q,q),q);bots.pads(1,[]);for(let q=0;q<5;q++){bots.step(now,'count',[],-1);now+=50}t0=now;const st={};
for(let q=0;q<20*178;q++){bots.step(now,'race',[],(now-t0)/1000);now+=50;bots.list.forEach(b=>{const p=prev[b.id];if(p!==undefined&&b.s<p-20)back++;prev[b.id]=b.s;const w=!b.done&&!b.dead&&b.v<2&&q>60;if(w&&!st[b.id])wait++;st[b.id]=w})}}
L.sort((a,b)=>a-b);console.log('Sprungkurs: Runden',laps,'Rundenzeit',L[0].toFixed(1),L[L.length>>1].toFixed(1),L[L.length-1].toFixed(1),'| vom Zug',hits,'zurückgesetzt',back,'angehalten',wait,'NaN',nan);
