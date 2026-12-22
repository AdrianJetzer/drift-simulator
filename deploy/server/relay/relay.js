/* Drift-Simulator – Online-Dienst. Reicht die Lage jedes Autos an alle anderen auf derselben Strecke weiter.
 * Er prüft Form und Menge der Meldungen und führt je Strecke die Rennuhr (siehe «Rennen»), Fahrphysik rechnet er nicht.
 * Node ohne Pakete, eigener kleiner WebSocket-Code.
 * Starten: node relay.js (Port 8378, oder PORT). Erlaubte Seiten: ORIGINS, durch Kommas getrennt.
 *
 * Meldungen (JSON, Text):
 *   an den Dienst: hi {name, track, r: 1 (kann Rennen)} · lp {lap, ms} (Runde fertig, Zeit seit dem Start) · tr {track} · nm {name} · s {d: Zahlen} (Lage, rund 20-mal pro Sekunde)
 *                  fx {k, d: Zahlen} (Ereignis, zum Beispiel eine abgefeuerte Rakete)
 *   vom Dienst:    me {i, c} (eigene Nummer und Farbe) · roster {list} · join {i, n, c} · bye {i} · nm {i, n}
 *                  s {i, d} · fx {i, k, d} · full {} (Strecke voll)
 *                  race {k: Strecke, p, l, no, r, w, res} (Stand des Rennens, siehe raceMsg) */
'use strict';
const http = require('http');
const crypto = require('crypto');

const PORT = +process.env.PORT || 8378;
const ORIGINS = (process.env.ORIGINS || 'http://localhost:8377,http://127.0.0.1:8377').split(',').map(function (s) { return s.trim(); });
const TRACKS = 4, FREE_TRACK = 3, MAX_TRACK = 16, MAX_ALL = 64;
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
  const c = { id: nextId++, sock: sock, buf: Buffer.alloc(0), track: -1, name: 'Fahrer', color: 0, tokens: BURST, t: Date.now(), alive: true, gone: false, race: false, prog: 0 };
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
/* Je Strecke ein Rennen nach dem anderen: Countdown, Rennen über LAPS Runden (höchstens RACE_MS oder bis alle im Ziel sind),
 * Ergebnis, dann der nächste Countdown. Wer während des Rennens dazukommt, steht nicht auf der Startliste (Lobby) und
 * fährt ab dem nächsten Countdown mit. Wer im Countdown kommt, darf noch mitfahren. Leere Strecken ruhen. */
const LAPS = 3;
const COUNT_MS = +process.env.COUNT_MS || 6000, RACE_MS = +process.env.RACE_MS || 180000, RESULT_MS = +process.env.RESULT_MS || 9000;
const MIN_LAP_MS = process.env.MIN_LAP_MS === undefined ? 15000 : +process.env.MIN_LAP_MS;   // schneller geht keine Runde
const rooms = [];
for (let k = 0; k < TRACKS; k++) rooms.push({ track: k, phase: 'idle', no: 0, end: 0, start: 0, racers: new Map(), res: [] });

function members(room) { const out = []; clients.forEach(function (c) { if (c.race && !c.gone && c.track === room.track) out.push(c); }); return out; }
function raceMsg(room) {
  const r = [];
  room.racers.forEach(function (q, id) { r.push([id, q.laps, q.ms, q.slot]); });
  return JSON.stringify({ t: 'race', k: room.track, p: room.phase, l: Math.max(0, room.end - Date.now()), no: room.no, r: r,   // r: [Nummer, Runden, Zielzeit, Startplatz]
    w: members(room).filter(function (c) { return !room.racers.has(c.id); }).length, res: room.phase === 'result' ? room.res : [] });
}
function tellRace(room) { const m = raceMsg(room); members(room).forEach(function (c) { send(c, m); }); }
function startCountdown(room) {
  const list = members(room);
  if (!list.length) { room.phase = 'idle'; room.racers.clear(); return; }
  // Startplätze: der Sieger des letzten Rennens startet hinten, Neue ganz hinten
  const last = room.res.map(function (q) { return q.i; });
  const rank = function (c) { const k = last.indexOf(c.id); return k < 0 ? 1000 + c.id : last.length - k; };
  list.sort(function (a, b) { return rank(a) - rank(b); });
  room.racers = new Map(list.map(function (c, k) { c.prog = 0; return [c.id, { laps: 0, ms: 0, slot: k }]; }));
  room.phase = 'count'; room.no++; room.end = Date.now() + COUNT_MS;
  tellRace(room);
}
function endRace(room) {
  const res = [];
  clients.forEach(function (c) {
    const q = room.racers.get(c.id);
    if (q) res.push({ i: c.id, n: c.name, c: c.color, laps: q.laps, ms: q.ms, prog: c.prog });
  });
  res.sort(function (a, b) { return a.ms && b.ms ? a.ms - b.ms : a.ms ? -1 : b.ms ? 1 : b.prog - a.prog; });
  res.forEach(function (q) { delete q.prog; });
  room.res = res;
  room.phase = 'result'; room.end = Date.now() + RESULT_MS;
  tellRace(room);
}
function raceTick() {
  const now = Date.now();
  rooms.forEach(function (room) {
    if (room.track === FREE_TRACK) return;
    if (room.phase === 'idle') { if (members(room).length) startCountdown(room); return; }
    if (!room.racers.size && room.phase !== 'result') { startCountdown(room); return; }   // alle Fahrer weg: die Lobby ist dran
    if (room.phase === 'count' && now >= room.end) {
      room.phase = 'race'; room.start = now; room.end = now + RACE_MS;
      tellRace(room);
    } else if (room.phase === 'race') {
      const open = Array.from(room.racers.values()).some(function (q) { return !q.ms; });
      if (!open || now >= room.end) endRace(room);
    } else if (room.phase === 'result' && now >= room.end) startCountdown(room);
  });
}
setInterval(raceTick, 100);
function raceJoin(c) {
  if (!c.race || c.track < 0 || c.track === FREE_TRACK) return;
  const room = rooms[c.track];
  c.prog = 0;
  if (room.phase === 'count') {                        // fester Startplatz: der erste, auf dem niemand steht (auch wenn vorher jemand ging)
    const used = Array.from(room.racers.values()).map(function (q) { return q.slot; });
    let slot = 0;
    while (used.indexOf(slot) >= 0) slot++;
    room.racers.set(c.id, { laps: 0, ms: 0, slot: slot });
  }
  if (room.phase === 'idle') startCountdown(room); else tellRace(room);
}
function raceLeave(c, track) {
  if (track < 0) return;
  const room = rooms[track];
  room.racers.delete(c.id);
  if (room.phase !== 'idle') tellRace(room);
}
function raceLap(c, m) {
  const room = c.track >= 0 && rooms[c.track], q = room && room.racers.get(c.id);
  if (!q || room.phase !== 'race' || q.ms || m.lap !== q.laps + 1) return;
  const past = Date.now() - room.start;
  if (past < MIN_LAP_MS * m.lap) return;
  q.laps = m.lap;
  // Zielzeit misst das Spiel des Fahrers (ohne Verzögerung des Netzes), sie muss aber zur Uhr hier passen
  if (q.laps >= LAPS) q.ms = typeof m.ms === 'number' && Math.abs(m.ms - past) < 2500 ? Math.max(1, Math.round(m.ms)) : past;
  tellRace(room);
}
function mayDrive(c) { return !c.race || c.track === FREE_TRACK || (c.track >= 0 && rooms[c.track].racers.has(c.id)); }   // aus der Lobby kommt nichts auf die Strecke

function join(c, track) {
  if (c.track >= 0) toPeers(c, JSON.stringify({ t: 'bye', i: c.id }));
  const old = c.track;
  c.track = -1;
  raceLeave(c, old);
  if (!(track >= 0 && track < TRACKS && track === Math.floor(track))) return;
  let n = 0;
  clients.forEach(function (o) { if (o.track === track) n++; });
  if (n >= MAX_TRACK) { send(c, '{"t":"full"}'); return; }
  c.track = track;
  send(c, JSON.stringify({ t: 'roster', list: peers(c).map(function (o) { return { i: o.id, n: o.name, c: o.color }; }) }));
  toPeers(c, JSON.stringify({ t: 'join', i: c.id, n: c.name, c: c.color }));
  raceJoin(c);
}

function onMessage(c, m) {
  switch (m.t) {
    case 'hi':
      c.name = cleanName(m.name) || 'Fahrer';
      c.race = m.r === 1;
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
    case 's': {
      const d = numbers(m.d, 24);
      if (d && d.length > 14) c.prog = d[14];
      if (d && mayDrive(c)) toPeers(c, '{"t":"s","i":' + c.id + ',"d":' + JSON.stringify(d) + '}');
      break;
    }
    case 'fx': {
      const d = numbers(m.d, 12);
      if (d && mayDrive(c) && typeof m.k === 'string' && m.k.length <= 4) toPeers(c, JSON.stringify({ t: 'fx', i: c.id, k: m.k, d: d }));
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
  raceLeave(c, c.track);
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
