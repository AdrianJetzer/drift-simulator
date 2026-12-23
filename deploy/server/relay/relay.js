/* Drift-Simulator – Online-Dienst. Reicht die Lage jedes Autos an alle anderen auf derselben Strecke weiter.
 * Er lässt auch die Computer-Gegner fahren (bots.js), wenn weniger als BOT_FILL Menschen im Rennen sind.
 * Er prüft Form und Menge der Meldungen und führt die Rennuhr samt Streckenwahl (siehe «Rennen»), Fahrphysik rechnet er nicht.
 * Node ohne Pakete, eigener kleiner WebSocket-Code.
 * Starten: node relay.js (Port 8378, oder PORT). Erlaubte Seiten: ORIGINS, durch Kommas getrennt.
 *
 * Meldungen (JSON, Text):
 *   an den Dienst: hi {name, track, r: 2 (Stand des Spiels)} · lp {lap, ms} (Runde fertig, Zeit seit dem Start)
 *                  pd {k: Strecke, d: [Weg, Seite, …]} (Lage der Power-Up-Platten, für die Gegner)
 *                  pk {k: Strecke} (Stimme bei der Streckenwahl) · ab {on: 0/1} (Rennen abbrechen) · tr {track} (Testfläche oder zurück zum Rennen) · nm {name} · s {d: Zahlen} (Lage, rund 20-mal pro Sekunde)
 *                  fx {k, d: Zahlen} (Ereignis, zum Beispiel eine abgefeuerte Rakete)
 *   vom Dienst:    me {i, c} (eigene Nummer und Farbe) · roster {list} · join {i, n, c, b: 1 = Computer-Gegner} · bye {i} · nm {i, n}
 *                  s {i, d} · fx {i, k, d} · full {} (Strecke voll)
 *                  race {k: Strecke, p, l, no, r, w, res, v, ab} (Stand des Rennens, siehe raceMsg) */
'use strict';
const http = require('http');
const crypto = require('crypto');
const Bots = require('./bots.js');

const PORT = +process.env.PORT || 8378;
const ORIGINS = (process.env.ORIGINS || 'http://localhost:8377,http://127.0.0.1:8377').split(',').map(function (s) { return s.trim(); });
const RACE_TRACKS = 3, FREE_TRACK = 3, MAX_TRACK = 16, MAX_ALL = 64;
// FREE_TRACK: Testfläche, dort wird frei gefahren, ohne Rennen
const MAX_MSG = 700;                 // Bytes je Meldung
const RATE = 40, BURST = 80;         // Meldungen je Sekunde und Vorrat
const COLORS = 12;

const clients = new Set();
let nextId = 1;

function log() { console.log(new Date().toISOString(), ...arguments); }

const server = http.createServer(function (req, res) {
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
  res.end('drift relay, ' + clients.size + ' verbunden\n');
});

server.on('upgrade', function (req, sock) {
  const key = req.headers['sec-websocket-key'];
  const origin = req.headers.origin || '';
  if ((req.headers.upgrade || '').toLowerCase() !== 'websocket' || !key || ORIGINS.indexOf(origin) < 0 || clients.size >= MAX_ALL) {
    sock.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    return;
  }
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  sock.setNoDelay(true);
  const c = { id: nextId++, sock: sock, buf: Buffer.alloc(0), track: -1, name: 'Fahrer', color: 0, tokens: BURST, t: Date.now(), alive: true, gone: false, old: false, prog: 0 };
  c.color = freeColor();
  clients.add(c);
  log('verbunden', c.id, 'jetzt', clients.size);
  sock.on('data', function (d) { onData(c, d); });
  sock.on('close', function () { drop(c); });
  sock.on('error', function () { drop(c); });
});

function freeColor() {
  const used = new Set();
  clients.forEach(function (c) { used.add(c.color); });
  bots.list.forEach(function (b) { used.add(b.color); });
  for (let k = 0; k < COLORS; k++) if (!used.has(k)) return k;
  return Math.floor(Math.random() * COLORS);
}

// ---------------------------------------------------------------- Rahmen lesen und schreiben (RFC 6455, nur Text)
function onData(c, d) {
  c.buf = c.buf.length ? Buffer.concat([c.buf, d]) : d;
  if (c.buf.length > 4 * MAX_MSG) return kill(c);
  while (c.buf.length >= 2) {
    const b0 = c.buf[0], b1 = c.buf[1], op = b0 & 0x0f, fin = b0 & 0x80;
    let len = b1 & 0x7f, p = 2;
    if (!(b1 & 0x80)) return kill(c);                  // Meldungen vom Browser sind immer maskiert
    if (len === 126) { if (c.buf.length < 4) return; len = c.buf.readUInt16BE(2); p = 4; }
    else if (len === 127) return kill(c);
    if (len > MAX_MSG) return kill(c);
    if (c.buf.length < p + 4 + len) return;
    const mask = c.buf.subarray(p, p + 4), data = Buffer.allocUnsafe(len);
    for (let k = 0; k < len; k++) data[k] = c.buf[p + 4 + k] ^ mask[k & 3];
    c.buf = c.buf.subarray(p + 4 + len);
    if (op === 0x8) { sendRaw(c, 0x8, Buffer.alloc(0)); return kill(c); }
    if (op === 0x9) { sendRaw(c, 0xA, data); continue; }
    if (op === 0xA) { c.alive = true; continue; }
    if (op !== 0x1 || !fin) return kill(c);            // nur ganze Textmeldungen
    c.alive = true;
    if (!allow(c)) continue;
    let m;
    try { m = JSON.parse(data.toString('utf8')); } catch (e) { continue; }
    if (m && typeof m === 'object') onMessage(c, m);
  }
}

function sendRaw(c, op, data) {
  if (c.gone) return;
  const len = data.length;
  const head = len < 126 ? Buffer.from([0x80 | op, len]) : Buffer.from([0x80 | op, 126, len >> 8, len & 255]);
  c.sock.write(Buffer.concat([head, data]));
}
function send(c, text) { sendRaw(c, 0x1, Buffer.from(text, 'utf8')); }

// Mengenbegrenzung: Vorrat füllt sich mit RATE je Sekunde. Wer weit darüber liegt, fliegt raus.
function allow(c) {
  const now = Date.now();
  c.tokens = Math.min(BURST, c.tokens + (now - c.t) / 1000 * RATE);
  c.t = now;
  c.tokens -= 1;
  if (c.tokens < -4 * BURST) { kill(c); return false; }
  return c.tokens >= 0;
}

// ---------------------------------------------------------------- Meldungen
const cleanName = function (s) {
  return typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16) : '';
};
const numbers = function (d, max) {
  if (!Array.isArray(d) || d.length > max) return null;
  for (let k = 0; k < d.length; k++) if (typeof d[k] !== 'number' || !isFinite(d[k])) return null;
  return d;
};
function peers(c) { const out = []; clients.forEach(function (o) { if (o !== c && !o.gone && o.track === c.track && c.track >= 0) out.push(o); }); return out; }
function toPeers(c, text) { peers(c).forEach(function (o) { send(o, text); }); }

// ---------------------------------------------------------------- Rennen
/* Alle fahren im selben Rennen, eines nach dem anderen: Countdown, Rennen über LAPS Runden (höchstens RACE_MS oder bis alle im
 * Ziel sind), dann Ergebnis und Streckenwahl («pick»), dann der nächste Countdown auf der gewählten Strecke.
 * Wählen dürfen alle, auch wer in der Lobby wartet. Es gewinnt die Strecke mit den meisten Stimmen, bei Gleichstand das Los,
 * ohne Stimme bleibt die Strecke. Haben alle gewählt, geht es sofort weiter.
 * Abbruch: Haben alle, die noch fahren, «Rennen abbrechen» gedrückt, kommt sofort die Streckenwahl.
 * Wer während des Rennens dazukommt, steht nicht auf der Startliste (Lobby) und fährt ab dem nächsten Countdown mit.
 * Wer im Countdown kommt, darf noch mitfahren. Ist niemand da, ruht alles und es gilt wieder der Rundkurs. */
const LAPS = 3;
const COUNT_MS = +process.env.COUNT_MS || 6000, RACE_MS = +process.env.RACE_MS || 180000, PICK_MS = +process.env.PICK_MS || 15000;
const PICK_END_MS = 1200;            // nach der letzten Stimme noch kurz zeigen, was gewonnen hat
const MIN_LAP_MS = process.env.MIN_LAP_MS === undefined ? 15000 : +process.env.MIN_LAP_MS;   // schneller geht keine Runde
const room = { track: 0, phase: 'idle', no: 0, end: 0, start: 0, racers: new Map(), res: [], votes: new Map(), aborted: false, quiet: 0 };

// Computer-Gegner füllen das Feld auf BOT_FILL Autos auf (0 = keine). Kommen Menschen dazu, machen sie Platz.
const BOT_FILL = process.env.BOT_FILL === undefined ? 6 : +process.env.BOT_FILL;
const BOT_END_MS = 8000;             // sind alle Menschen im Ziel, dürfen die Gegner noch so lange fertig fahren
const bots = Bots.create({
  send: function (text) { members().forEach(function (c) { send(c, text); }); },
  lap: function (b, lap) {
    const q = room.racers.get(b.id);
    if (!q || room.phase !== 'race') return;
    q.laps = lap;
    if (lap >= LAPS) q.ms = Date.now() - room.start;
    tellRace();
  }
});
const botInfo = function (b) { return { i: b.id, n: b.name, c: b.color, b: 1 }; };
function botAdd() {
  const b = bots.add(nextId++, freeColor());
  members().forEach(function (c) { send(c, JSON.stringify(Object.assign({ t: 'join' }, botInfo(b)))); });
  return b;
}
function botRemove(b) {
  bots.remove(b); room.racers.delete(b.id);
  members().forEach(function (c) { send(c, JSON.stringify({ t: 'bye', i: b.id })); });
}
function botFill(humans) {
  const want = bots.ok() && humans ? Math.max(0, Math.min(8, BOT_FILL - humans)) : 0;
  while (bots.list.length > want) botRemove(bots.list[bots.list.length - 1]);
  while (bots.list.length < want) botAdd();
}

const inRace = function (c) { return c.track >= 0 && c.track !== FREE_TRACK; };
function members() { const out = []; clients.forEach(function (c) { if (!c.gone && inRace(c)) out.push(c); }); return out; }
function counts() { const v = new Array(RACE_TRACKS).fill(0); room.votes.forEach(function (k) { v[k]++; }); return v; }
function raceMsg() {
  const r = [], list = members();
  room.racers.forEach(function (q, id) { r.push([id, q.laps, q.ms, q.slot, q.stop ? 1 : 0, q.bot ? 1 : 0]); });   // [Nummer, Runden, Zielzeit, Startplatz, will abbrechen, Computer]
  const o = { t: 'race', k: room.track, p: room.phase, l: Math.max(0, room.end - Date.now()), no: room.no, r: r,
    w: list.filter(function (c) { return !room.racers.has(c.id); }).length };
  if (room.phase === 'pick') { o.res = room.res; o.v = counts(); o.n = list.length; o.ab = room.aborted ? 1 : 0; }   // v: Stimmen je Strecke, n: Wähler
  return JSON.stringify(o);
}
function tellRace() { const m = raceMsg(); members().forEach(function (c) { send(c, m); }); }
function startCountdown() {
  const list = members();
  room.votes.clear();
  if (!list.length) { botFill(0); room.phase = 'idle'; room.track = 0; room.res = []; room.racers.clear(); return; }
  botFill(list.length); bots.useTrack(room.track);
  // Startplätze: der Sieger des letzten Rennens startet hinten, Neue ganz hinten
  const last = room.res.map(function (q) { return q.i; });
  const rank = function (c) { const k = last.indexOf(c.id); return k >= 0 ? last.length - k : (bots.list.indexOf(c) >= 0 ? 1000 : 1e6) + c.id; };
  const field = list.concat(bots.list).sort(function (a, b) { return rank(a) - rank(b); });
  room.racers = new Map(field.map(function (c, k) {
    const bot = bots.list.indexOf(c) >= 0;
    c.prog = 0;
    if (bot) bots.grid(c, k);
    return [c.id, { laps: 0, ms: 0, slot: k, stop: false, bot: bot }];
  }));
  room.humansDone = 0;
  room.phase = 'count'; room.no++; room.end = Date.now() + COUNT_MS;
  tellRace();
}
function startPick(aborted) {
  const res = [];
  Array.from(clients).concat(bots.list).forEach(function (c) {
    const q = room.racers.get(c.id);
    if (q) res.push({ i: c.id, n: c.name, c: c.color, laps: q.laps, ms: q.ms, prog: c.prog });
  });
  res.sort(function (a, b) { return a.ms && b.ms ? a.ms - b.ms : a.ms ? -1 : b.ms ? 1 : b.prog - a.prog; });
  res.forEach(function (q) { delete q.prog; });
  room.res = res; room.aborted = aborted; room.votes.clear();
  room.phase = 'pick'; room.end = Date.now() + PICK_MS;
  tellRace();
}
function endPick() {
  const v = counts(), max = Math.max.apply(null, v);
  if (max > 0) {
    const best = v.map(function (n, k) { return n === max ? k : -1; }).filter(function (k) { return k >= 0; });
    const k = best[Math.floor(Math.random() * best.length)];
    if (k !== room.track) {
      room.track = k;
      members().forEach(function (c) { c.track = k; });
      room.quiet = Date.now() + 500;                   // Lagen von der alten Strecke, die noch unterwegs sind, nicht weitergeben
    }
  }
  startCountdown();
}
function raceTick() {
  const now = Date.now(), list = members();
  if (room.phase === 'idle') { if (list.length) startCountdown(); return; }
  if (!list.length) { startCountdown(); return; }      // niemand mehr da: ruhen
  if (room.phase === 'pick') {
    if (list.every(function (c) { return room.votes.has(c.id); }) && room.end > now + PICK_END_MS) { room.end = now + PICK_END_MS; tellRace(); }
    if (now >= room.end) endPick();
    return;
  }
  const all = Array.from(room.racers.values()), human = all.filter(function (q) { return !q.bot; });
  if (!human.length) { startCountdown(); return; }     // alle Menschen weg: die Lobby ist dran
  const open = human.filter(function (q) { return !q.ms; });
  if (!open.length && !room.humansDone) room.humansDone = now;
  const over = !open.length && (all.every(function (q) { return q.ms; }) || now - room.humansDone > BOT_END_MS);
  if (open.length && open.every(function (q) { return q.stop; })) { startPick(true); return; }
  if (room.phase === 'count' && now >= room.end) {
    room.phase = 'race'; room.start = now; room.end = now + RACE_MS;
    tellRace();
  } else if (room.phase === 'race' && (over || now >= room.end)) startPick(false);
}
setInterval(raceTick, 100);
setInterval(function () {
  if (!bots.list.length) return;
  const now = Date.now();
  bots.step(now, room.phase, members().filter(function (c) { return room.racers.has(c.id) && now > room.quiet; }).map(function (c) { return { id: c.id, d: c.last, at: c.lastAt }; }));
}, 50);
function raceJoin(c) {
  c.prog = 0;
  if (room.phase === 'count') {
    const people = members().length;                     // ein Gegner macht Platz
    while (bots.list.length && people + bots.list.length > BOT_FILL) botRemove(bots.list[bots.list.length - 1]);
    // fester Startplatz: der erste, auf dem niemand steht (auch wenn vorher jemand ging)
    const used = Array.from(room.racers.values()).map(function (q) { return q.slot; });
    let slot = 0;
    while (used.indexOf(slot) >= 0) slot++;
    room.racers.set(c.id, { laps: 0, ms: 0, slot: slot, stop: false, bot: false });
  }
  if (room.phase === 'idle') startCountdown(); else tellRace();
}
function raceLeave(c) {
  room.racers.delete(c.id); room.votes.delete(c.id);
  if (room.phase !== 'idle') tellRace();
}
function raceLap(c, m) {
  const q = room.racers.get(c.id);
  if (!q || room.phase !== 'race' || q.ms || m.lap !== q.laps + 1) return;
  const past = Date.now() - room.start;
  if (past < MIN_LAP_MS * m.lap) return;
  q.laps = m.lap;
  // Zielzeit misst das Spiel des Fahrers (ohne Verzögerung des Netzes), sie muss aber zur Uhr hier passen
  if (q.laps >= LAPS) q.ms = typeof m.ms === 'number' && Math.abs(m.ms - past) < 2500 ? Math.max(1, Math.round(m.ms)) : past;
  tellRace();
}
function racePick(c, m) {
  if (room.phase !== 'pick' || !inRace(c) || !(m.k >= 0 && m.k < RACE_TRACKS && m.k === Math.floor(m.k)) || room.votes.get(c.id) === m.k) return;
  room.votes.set(c.id, m.k);
  tellRace();
}
function raceAbort(c, m) {
  const q = room.racers.get(c.id), on = m.on === 1;
  if (!q || q.ms || q.stop === on || (room.phase !== 'race' && room.phase !== 'count')) return;
  q.stop = on;
  tellRace();
}
function mayDrive(c) { return c.track === FREE_TRACK || (inRace(c) && room.racers.has(c.id) && Date.now() > room.quiet); }   // aus der Lobby kommt nichts auf die Strecke

/* track: Testfläche oder irgendeine andere Zahl für das gemeinsame Rennen, dessen Strecke bestimmt der Dienst */
function join(c, track) {
  if (c.track >= 0) toPeers(c, JSON.stringify({ t: 'bye', i: c.id }));
  const was = inRace(c);
  c.track = -1;
  if (was) raceLeave(c);
  if (typeof track !== 'number') return;
  const to = track === FREE_TRACK ? FREE_TRACK : room.track;
  let n = 0;
  clients.forEach(function (o) { if (o.track === to) n++; });
  if (c.old || n >= MAX_TRACK) { send(c, '{"t":"full"}'); return; }
  c.track = to;
  send(c, JSON.stringify({ t: 'roster', list: peers(c).map(function (o) { return { i: o.id, n: o.name, c: o.color }; }).concat(inRace(c) ? bots.list.map(botInfo) : []) }));
  toPeers(c, JSON.stringify({ t: 'join', i: c.id, n: c.name, c: c.color }));
  if (inRace(c)) raceJoin(c);
}

function onMessage(c, m) {
  switch (m.t) {
    case 'hi':
      c.name = cleanName(m.name) || 'Fahrer';
      c.old = m.r !== 2;                               // Seite noch vom Stand vor der Streckenwahl offen: fährt allein, bis sie neu geladen wird
      send(c, JSON.stringify({ t: 'me', i: c.id, c: c.color }));
      join(c, m.track);
      break;
    case 'tr':
      join(c, m.track);
      break;
    case 'nm':
      c.name = cleanName(m.name) || c.name;
      toPeers(c, JSON.stringify({ t: 'nm', i: c.id, n: c.name }));
      break;
    case 'lp':
      raceLap(c, m);
      break;
    case 'pk':
      racePick(c, m);
      break;
    case 'pd': {
      const d = numbers(m.d, 24);
      if (d && inRace(c)) bots.pads(m.k, d);
      break;
    }
    case 'ab':
      raceAbort(c, m);
      break;
    case 's': {
      const d = numbers(m.d, 24);
      if (d && d.length > 14) { c.prog = d[14]; c.last = d; c.lastAt = Date.now(); }
      if (d && mayDrive(c)) toPeers(c, '{"t":"s","i":' + c.id + ',"d":' + JSON.stringify(d) + '}');
      break;
    }
    case 'fx': {
      const d = numbers(m.d, 12);
      if (d && mayDrive(c) && typeof m.k === 'string' && m.k.length <= 4) {
        toPeers(c, JSON.stringify({ t: 'fx', i: c.id, k: m.k, d: d }));
        if (inRace(c) && room.phase === 'race') bots.fx(c.id, m.k, d);
      }
      break;
    }
  }
}

function kill(c) { try { c.sock.destroy(); } catch (e) { /* schon zu */ } drop(c); }
function drop(c) {
  if (c.gone) return;
  if (c.track >= 0) toPeers(c, JSON.stringify({ t: 'bye', i: c.id }));
  c.gone = true;
  clients.delete(c);
  if (inRace(c)) raceLeave(c);
  log('getrennt', c.id, 'jetzt', clients.size);
}

// Lebenszeichen: wer auf zwei Pings nicht antwortet, wird getrennt
setInterval(function () {
  clients.forEach(function (c) {
    if (!c.alive) return kill(c);
    c.alive = false;
    sendRaw(c, 0x9, Buffer.alloc(0));
  });
}, 15000);

server.listen(PORT, function () { log('Online-Dienst auf Port', PORT, 'für', ORIGINS.join(' ')); });
process.on('SIGTERM', function () { process.exit(0); });
