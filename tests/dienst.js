// Online-Dienst mit künstlichen Fahrern. Startet einen eigenen Dienst auf Port 8396.
const { spawn } = require('child_process');const fs=require('fs');
const PORT=8396,R=require('path').join(__dirname,'../deploy/server/relay/relay.js');
const srv=spawn('node',[R],{env:{...process.env,PORT,ORIGINS:' ',COUNT_MS:'1200',RACE_MS:'14000',PICK_MS:'1500',MIN_LAP_MS:'100'}});srv.stderr.on('data',d=>console.log('FEHLER',d+''));
const wait=ms=>new Promise(r=>setTimeout(r,ms));let bad=0;const ok=(t,b,x='')=>{if(!b)bad++;console.log((b?'ok     ':'FALSCH ')+t,x)};
async function client(name,track=0){const c={got:[],cars:new Map(),ws:new WebSocket('ws://localhost:'+PORT+'/ws')};c.ws.onmessage=e=>{const m=JSON.parse(e.data);c.got.push(m);if(m.t==='me')c.id=m.i;if(m.t==='race')c.race=m;if(m.t==='roster'){c.cars.clear();m.list.forEach(q=>c.cars.set(q.i,q))}if(m.t==='join')c.cars.set(m.i,m);if(m.t==='bye')c.cars.delete(m.i)};await new Promise((y,j)=>{c.ws.onopen=y;c.ws.onerror=j});c.send=o=>c.ws.send(JSON.stringify(o));c.send({t:'hi',name,track,r:2});await wait(80);return c}
(async()=>{await wait(500);const a=await client('A');const bots=c=>[...c.cars.values()].filter(q=>q.b);
ok('fünf Gegner füllen auf',bots(a).length===5&&a.race.r.length===6,bots(a).map(b=>b.n).join(', '));
ok('Farben verschieden',new Set([...a.cars.values()].map(q=>q.c)).size===5);
ok('Mensch startet hinten',a.race.r.find(q=>q[0]===a.id)[3]===5);
const b=await client('B');ok('zweiter Mensch: ein Gegner macht Platz',bots(a).length===4&&bots(b).length===4&&b.race.r.length===6);
ok('Startplätze verschieden',new Set(b.race.r.map(q=>q[3])).size===6,JSON.stringify(b.race.r.map(q=>q[3])));
while(a.race.p!=='race')await wait(20);a.got.length=0;await wait(2000);const s=a.got.filter(m=>m.t==='s');
ok('Lage rund 20-mal je Sekunde',s.length/4/2>17&&s.length/4/2<23,(s.length/8).toFixed(1));ok('Quaternion hat Länge 1',s.every(m=>Math.abs(Math.hypot(m.d[4],m.d[5],m.d[6],m.d[7])-1)<.01));
const x=bots(a)[0].i;b.got.length=0;a.send({t:'s',d:[1,500,0,500,0,0,0,1,0,0,0,0,0,0,0]});a.send({t:'fx',k:'hit',d:[x,0,0,0]});await wait(200);
const f=a.got.filter(m=>m.t==='s'&&m.i===x).pop().d[13];ok('getroffener Gegner ist ein Wrack',(f&2)>0);ok('B sieht den Treffer',b.got.some(m=>m.t==='fx'&&m.k==='hit'&&m.d[0]===x));
await wait(2400);const g=a.got.filter(m=>m.t==='s'&&m.i===x).pop().d;ok('danach geschützt und wieder unterwegs',!(g[13]&2)&&(g[13]&4)>0,'Tempo '+g[12]);
// Gegner auf eine Mine fahren lassen: genau vor ihn legen
const y=bots(a)[1].i,q=a.got.filter(m=>m.t==='s'&&m.i===y).slice(-2).map(m=>m.d),k=(0.9*1000)/(q[1][0]-q[0][0]);a.got.length=0;
for(let n=0;n<5;n++)a.send({t:'fx',k:'mi',d:[900+n,q[1][1]+(q[1][1]-q[0][1])*k*(.8+n*.12),-(q[1][3]+(q[1][3]-q[0][3])*k*(.8+n*.12)),q[1][2]+.3,0,0]});await wait(2500);
console.log('       Minen berührt:',a.got.filter(m=>m.t==='fx'&&m.k==='mx').length);
a.send({t:'ab',on:1});b.send({t:'ab',on:1});await wait(250);ok('Abbruch braucht nur die Menschen',a.race.p==='pick');ok('Ergebnis mit allen sechs',a.race.res.length===6);
b.ws.close();await wait(100);while(a.race.p!=='race')await wait(20);ok('B weg: wieder fünf Gegner',bots(a).length===5);
for(let l=1;l<=3;l++){await wait(110);a.send({t:'lp',lap:l,ms:l*110})}const t0=Date.now();while(a.race.p==='race'&&Date.now()-t0<12000)await wait(20);ok('Mensch im Ziel: nach 8 s ist Schluss',Math.abs(Date.now()-t0-8100)<500,Date.now()-t0);
a.send({t:'tr',track:3});await wait(300);const r=await client('C',3);ok('Testfläche ohne Gegner',bots(r).length===0&&bots(a).length===0);
console.log(bad?bad+' FALSCH':'alles ok');srv.kill();process.exit()})();
