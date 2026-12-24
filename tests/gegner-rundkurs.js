// 14 Rennen der Gegner auf dem Rundkurs: Abkürzung und Zug.
const B=require('../js/bots.js');
let cuts=0,laps=0,hits=0,sp=0,nan=0,res=0,cl=[],nl=[];
for(let run=0;run<14;run++){let now=1000+run*1e6,prev={},t0=0,lt={},c={};
 const bots=B.create({send(m){m=JSON.parse(m);if(m.t==='fx'){if(m.k==='hit'&&m.d[0]===m.i&&Math.abs(m.d[1]-300)<9&&Math.abs(m.d[2]-183)<4)hits++;return}const p=prev[m.i],d=m.d;if(d.some(x=>!isFinite(x)))nan++;if(p&&!(d[13]&6)&&!(p[13]&6)){const q=Math.hypot(d[1]-p[1],d[2]-p[2],d[3]-p[3]);if(q>4.5)sp++}prev[m.i]=d},lap(b){laps++;const x=(now-t0)/1000,q=x-(lt[b.id]||0);(c[b.id]?cl:nl).push(q);lt[b.id]=x;c[b.id]=0}});
 bots.useTrack(0);for(let q=0;q<6;q++)bots.grid(bots.add(100+q,q),q);const T=bots._prepare(0);bots.pads(0,[]);
 for(let q=0;q<5;q++){bots.step(now,'count',[],-1);now+=50}t0=now;const on={};
 for(let q=0;q<20*175;q++){bots.step(now,'race',[],(now-t0)/1000);now+=50;bots.list.forEach(b=>{if(b.p.on&&!on[b.id]){cuts++;c[b.id]=1}on[b.id]=b.p.on})}}
const av=a=>(a.reduce((x,y)=>x+y,0)/a.length).toFixed(1);console.log('Runden',laps,'Abkürzungen',cuts,'vom Zug erwischt',hits,'Sprünge',sp,'NaN',nan,'Runde normal',av(nl),'mit Abkürzung',av(cl));
