/* Drift-Simulator – Computer-Gegner. Online fahren sie im Online-Dienst (Node), damit alle Spieler dieselben Autos am selben Ort sehen,
 * im Offline-Modus im Browser. Dieselbe Datei läuft an beiden Orten, das Rennen drumherum führt room.js.
 * Für das Spiel sind sie gewöhnliche andere Fahrer: dieselben Meldungen (s, fx), dazu die Marke b: 1 in join und roster.
 *
 * Kein Fahrmodell wie im Spiel: Ein Gegner folgt der Strecke über Weg s (m ab der Startlinie) und Seite n (m, links positiv).
 * Tempo aus der Krümmung (mit Bremsweg), Driftwinkel nur fürs Bild. Springen, Fallen und Abheben an Kuppen rechnet er aber
 * wie das Spiel (vertical() in main.js), mit derselben Strecke aus js/track.js. */
(function () {
'use strict';
const NODE = typeof module !== 'undefined' && !!module.exports;

const WIDTH = 21.6, SPACING = 1.5, HW = WIDTH / 2;     // wie TRACK_WIDTH in main.js
const DT = 1 / 60, G = 19.62;                          // doppelte Schwerkraft im Flug, wie G_AIR
const LAPS = 3;
const NAMES = ['Turbo-Toni', 'Drift-Dora', 'Nitro-Nils', 'Raketen-Rita', 'Kurven-Kurt', 'Blech-Beat', 'Vollgas-Vreni', 'Schleuder-Sepp'];
const SKILL = [1.0, 0.985, 0.97, 0.955, 0.945, 0.965, 0.98, 0.95];
const LANE = [-2, 3, -5, 5, 0, -3.5, 2, 4];
const WRECK_T = 2.2, WRECK_SHIELD = 2.5, SHIELD_T = 8, TURBO_T = 5, TURBO_SPEED = 0.3;  // wie WRECK, SHIELD und TURBO im Spiel
const SPARE = 12;                                      // so lange (s) schiessen die Gegner nach einem Treffer nicht auf denselben Menschen
const PAD_HALF = 2.6;
const CUT_CHANCE = 0.7, CUT_DARE = 0.12;               // Abkürzung über das Gleis: so oft nehmen sie sie, und so oft trotz Zug

const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
const r3 = function (v) { return Math.round(v * 1000) / 1000; };
const rand = function (a, b) { return a + Math.random() * (b - a); };

// ---------------------------------------------------------------- Strecken
function loadBuilder() {
  if (!NODE) return window.DS.buildTrack;
  const fs = require('fs'), path = require('path'), vm = require('vm');
  const places = [path.join(__dirname, 'track.js'), path.join(__dirname, '../js/track.js')];
  const file = places.find(function (p) { return fs.existsSync(p); });
  if (!file) return null;
  const win = {};
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { window: win });
  return win.DS.buildTrack;
}

/* Strecke mit Tempoprofil: vt[i] = so schnell darf man an Punkt i sein, Bremsweg schon eingerechnet */
function prepare(build, k) {
  const t = build(k, WIDTH, SPACING), N = t.N, ds = t.ds, vt = new Float32Array(N), hc = new Float32Array(N), kS = new Float32Array(N), jumpy = new Uint8Array(N);
  t.jumps.forEach(function (j) {
    const n = (j.end - j.start + N) % N;
    for (let q = -28; q <= n + 2; q++) jumpy[(j.start + q + N) % N] = 1;
  });
  const near = function (i) { return !t.jumps.some(function (j) { return (i - j.start + N) % N <= (j.end - j.start + N) % N + 1; }); };
  for (let i = 0; i < N; i++) {
    let c = 0;
    for (let q = -4; q <= 4; q++) c += t.curv[(i + q + N) % N];
    kS[i] = c / 9;
    let v = Math.sqrt((Math.abs(t.bank[i]) > 0.3 ? 62 : 31) / Math.max(0.0005, Math.abs(kS[i])));
    if (t.dirt[i]) v = Math.min(v, 33);
    if (t.rock[i]) v = Math.min(v, 33);
    if (t.ford[i]) v = Math.min(v, 28);
    vt[i] = Math.min(v, 60);
    const a = (i - 1 + N) % N;
    if (t.crest && near(i) && near(a) && near((i + 1) % N)) hc[i] = (t.hAt(i, 1, 0) - 2 * t.hAt(i, 0, 0) + t.hAt(a, 0, 0)) / (ds * ds);
  }
  for (let pass = 0; pass < 2; pass++) for (let i = N - 1; i >= 0; i--) {
    const n = vt[(i + 1) % N];
    vt[i] = Math.min(vt[i], Math.sqrt(n * n + 2 * 17 * ds));
  }
  return { t: t, N: N, ds: ds, L: N * ds, vt: vt, hc: hc, k: kS, jumpy: jumpy, id: k };
}

function create(opt) {                                 // opt: { send(text), lap(bot, lap, ms) }
  let build = null;
  try { build = loadBuilder(); } catch (e) { console.log('Gegner aus:', e.message); }
  const cache = {}, list = [], shots = [], mines = [], lastHit = new Map();
  let T = null, lead = null, first = null, pads = [], padTrack = -1, clock = 0, acc = 0, last = 0, mineNo = 1;
  const near = {};

  const out = function (o) { opt.send(JSON.stringify(o)); };
  const fx = function (b, k, d) { out({ t: 'fx', i: b.id, k: k, d: d }); };

  // Lage aus Weg und Seite
  function place(s, n, o) {
    const w = ((s % T.L) + T.L) % T.L, c = T.t.cut;
    o.on = !!(o.cut && c && w >= c.s0 && w <= c.s1);
    if (o.on) {                                        // auf der Abkürzung: Fahrlinie aus track.js, eben am Boden
      const M = c.line.length - 1, v = (w - c.s0) / (c.s1 - c.s0) * M, k = Math.min(M - 1, Math.floor(v)), f = v - k, a = c.line[k], b = c.line[k + 1];
      const dirAt = function (m) { const p = c.line[Math.max(0, m - 1)], q = c.line[Math.min(M, m + 1)]; return Math.atan2(q[1] - p[1], q[0] - p[0]); };
      const d0 = dirAt(k); let dd = dirAt(k + 1) - d0; dd = Math.atan2(Math.sin(dd), Math.cos(dd));
      o.dir = d0 + dd * f; o.i = Math.floor(w / T.ds) % T.N; o.k = dd * M / c.lineLen;
      o.x = a[0] + (b[0] - a[0]) * f - Math.sin(o.dir) * n; o.y = a[1] + (b[1] - a[1]) * f + Math.cos(o.dir) * n;
      o.h = 0; o.hs = 0; o.gap = false; o.gl = 0; o.q = v / M * c.lineLen;
      return o;
    }
    const u = w / T.ds, i = Math.floor(u) % T.N, f = u - Math.floor(u), j = (i + 1) % T.N, t = T.t;
    const tx = t.tx[i] + (t.tx[j] - t.tx[i]) * f, ty = t.ty[i] + (t.ty[j] - t.ty[i]) * f;
    o.i = i; o.x = t.px[i] + (t.px[j] - t.px[i]) * f - ty * n; o.y = t.py[i] + (t.py[j] - t.py[i]) * f + tx * n;
    o.dir = Math.atan2(ty, tx);
    const h0 = t.hAt(i, 0, n), h1 = t.hAt(i, 1, n);
    o.h = h0 + (h1 - h0) * f; o.hs = (h1 - h0) / T.ds; o.gap = t.gap[i] === 1;
    o.gl = (t.hAt(i, 0, n + 0.5) - t.hAt(i, 0, n - 0.5)); o.k = T.k[i];
    return o;
  }
  const ahead = function (from, to) { let d = (to - from) % T.L; if (d < 0) d += T.L; return d; };   // Weg von from nach vorn bis to

  function useTrack(k) {
    if (!build) return;
    T = cache[k] || (cache[k] = prepare(build, k));
    if (padTrack !== k) pads = [];
    shots.length = 0; mines.length = 0;
  }

  function add(id, color) {
    const used = list.map(function (b) { return b.name; }), k = NAMES.findIndex(function (n) { return used.indexOf(n) < 0; });
    const b = { id: id, name: NAMES[k], color: color, skill: SKILL[k], lane: LANE[k], p: {} };
    reset(b, 0, 0);
    list.push(b);
    return b;
  }
  function reset(b, s, n) {
    Object.assign(b, { s: s, n: n, nv: 0, v: 0, z: 0, vz: 0, air: false, beta: 0, pitch: 0, roll: 0, lean: 0, dive: 0, dip: 0, dead: 0, prot: 0, brake: false,
      item: '', held: 0, cool: rand(1, 5), salvo: 0, salvoT: 0, shield: 0, turbo: 0, wait: rand(0.05, 0.45), laps: 0, done: 0, kn: 0, yaw: 0, yv: 0, turn: 0, side: 0, sideT: 0, prog: 0, cutLap: -1 });
    b.p.cut = false;
    if (T) { place(s, n, b.p); b.z = b.p.h; }
  }
  function grid(b, slot) {                             // dieselben Plätze wie raceGrid im Spiel
    reset(b, Math.round((30 - 8 * Math.min(3, Math.floor(slot / 4))) / T.ds) * T.ds, [2.5, -2.5, 7.5, -7.5][slot % 4]);
  }

  function crash(b) {                                  // getroffen: Wrack, danach an derselben Stelle weiter
    if (b.dead > 0 || b.prot > 0 || b.done) return false;
    if (b.shield > 0) return false;
    b.dead = WRECK_T; b.v = 0; b.vz = 0; b.nv = 0; b.item = ''; b.salvo = 0; b.turbo = 0; b.cool = rand(4, 9);
    return true;
  }
  /* Gerammt (Meldung «bp» vom Spiel): j = Schwungtausch, k = Stoss, beide in der Ebene, spin wie im Spiel.
   * Harte Schläge drehen den Gegner einmal um sich selbst, dabei verliert er viel Tempo. */
  function shove(b, jx, jy, kx, ky, spin) {
    if (b.dead > 0 || b.prot > 0 || b.done) return;
    const c = Math.cos(b.p.dir), s = Math.sin(b.p.dir), along = jx * c + jy * s, f = Math.hypot(kx, ky);
    b.v = clamp(b.v + clamp(along, -30, 14) + clamp(kx * c + ky * s, -8, 8) * 0.4, 0, 56);
    b.kn = clamp(b.kn + (jx + kx) * -s + (jy + ky) * c, -14, 14);
    b.yv = clamp(b.yv + spin * 1.3, -8, 8);
    b.lean += clamp((kx * s - ky * c) * -0.02, -0.12, 0.12);
    if (f > 9 && !b.turn && !b.air) { b.turn = (spin || Math.random() - 0.5) >= 0 ? 1 : -1; b.turnT = 0; b.yv = 0; }
    b.sideT = 0; b.salvo = 0;
  }
  function shoveStep(b) {
    if (b.kn) {
      b.n += b.kn * DT; b.kn *= Math.exp(-DT / 0.3);
      if (Math.abs(b.n) > 9.2) { b.n = Math.sign(b.n) * 9.2; b.v *= 1 - Math.min(0.35, Math.abs(b.kn) * 0.03); b.kn *= -0.35; }   // an die Leitplanke
      if (Math.abs(b.kn) < 0.05) b.kn = 0;
    }
    if (b.turn) {
      b.turnT += DT / 1.1; b.v -= b.v * 0.9 * DT;
      const u = Math.min(1, b.turnT); b.yaw = b.turn * 2 * Math.PI * (1 - (1 - u) * (1 - u));
      if (u >= 1) { b.turn = 0; b.yaw = 0; b.yv = 0; }
    } else if (b.yaw || b.yv) {
      b.yv += (-49 * b.yaw - 5.6 * b.yv) * DT; b.yaw += b.yv * DT; b.v -= b.v * Math.min(0.5, Math.abs(b.yaw)) * DT;
      if (Math.abs(b.yaw) + Math.abs(b.yv) < 0.002) b.yaw = b.yv = 0;
    }
  }
  function backUp(b, s) {                              // still auf die Strecke stellen, vor einer Rampe 70 m davor
    const i = Math.floor(((s % T.L) + T.L) % T.L / T.ds) % T.N, N = T.N;
    let to = s;
    T.t.jumps.forEach(function (j) {
      const d = (i - j.start + j.pre + N) % N, len = (j.end - j.start + N) % N + 25 + j.pre;      // mit Bahnübergang davor
      if (d <= len) to = s - (d - j.pre + 70 / T.ds) * T.ds;
    });
    b.s = to; b.n = clamp(b.n, -7, 7); b.v = 0; b.nv = 0; b.vz = 0; b.air = false; b.beta = 0; b.kn = b.yaw = b.yv = b.turn = 0; b.p.cut = false;      // nach einem Unfall auf der Abkürzung auf der normalen Strecke
    place(b.s, b.n, b.p); b.z = b.p.h;
  }

  // ---------------------------------------------------------------- Abkürzung und Zug
  let race = 0;                                        // Rennzeit in s, danach fährt der Zug (track.trainAt)
  const tr = { on: false, x0: 0, x1: 0, dir: 1 }, rq = { X: 0, Y: 0 };
  /* Entscheidet einmal je Runde kurz vorher und liefert das Tempo (m/s) davor und darauf. Einer, der abkürzt, schaut auf den Fahrplan
   * und lässt es, wenn der Zug dann dort ist. Manchmal (CUT_DARE) versucht er es trotzdem. */
  function cutPlan(b, f) {
    const c = T.t.cut, p = b.p;
    if (!c) return 0;
    const M = c.lineLen, slow = 21.5 * f, mid = 27 * f;
    if (p.on) {
      const left = M - p.q, turn = p.q < 36 ? 0 : left > 36 ? Math.max(0, left - 36) : -1;   // Bogen, Gerade, Bogen
      return turn > 0 ? Math.min(mid, Math.sqrt(slow * slow + 34 * turn)) : slow;
    }
    const d = ahead(b.s, c.s0), lap = Math.floor(b.s / T.L);
    if (d > 95) return 0;
    if (b.cutLap !== lap) {
      b.cutLap = lap; p.cut = false;
      if (!b.air && Math.random() < CUT_CHANCE) {
        const at = race + d / Math.max(18, b.v) + 38 / slow, due = T.t.trainDue(at - 1);     // so ist er am Gleis
        p.cut = due > 2.4 || Math.random() < CUT_DARE;
      }
    }
    return p.cut ? Math.sqrt(slow * slow + 34 * d) : 0;
  }
  /* Führt die Strecke selbst über das Gleis (Sprungkurs), hält ein Gegner 45 m davor an, wenn der Zug sonst dort wäre. So bleibt genug
   * Anlauf für die Rampe gleich dahinter. Manchmal (CUT_DARE) fährt er trotzdem. Liefert das erlaubte Tempo. */
  function railPlan(b) {
    const R = T.t.rail;
    if (!R || b.air) return 99;
    for (let k = 0; k < R.cross.length; k++) {
      const c = R.cross[k];
      if (c.s < 0) continue;
      const d = ahead(b.s, c.s);
      if (d > 150 || d < 20 || (d < 44 && b.v > 15)) continue;
      const key = Math.floor(b.s / T.L) * 2 + k;
      if (b.railKey !== key) { b.railKey = key; b.dare = Math.random() < CUT_DARE; }
      if (b.dare) continue;
      const eta = d / Math.max(4, (b.v + Math.min(46, Math.sqrt(b.v * b.v + 22 * d))) / 2);       // Ankunft mit Vollgas
      if (T.t.trainDue(race + Math.max(0, eta - 0.7), k) < 1.4) return Math.sqrt(28 * Math.max(0, d - 45));
    }
    return 99;
  }
  function trainHits() {
    const R = T.t.rail;
    if (!R) return;
    T.t.trainAt(race, tr);
    if (!tr.on) return;
    list.forEach(function (b) {
      if (b.z >= T.t.TRAIN.h || b.dead > 0 || b.prot > 0 || b.done) return;
      T.t.toRail(b.p.x, b.p.y, rq);
      if (Math.abs(rq.Y - R.y) > T.t.TRAIN.half + 1.9 || rq.X < tr.x0 - 1 || rq.X > tr.x1 + 1) return;
      b.shield = 0;
      if (crash(b)) fx(b, 'hit', [b.id, r3(b.p.x), r3(b.p.y), r3(b.z)]);
    });
  }

  // ---------------------------------------------------------------- Fahren
  function drive(b, cars, best) {
    const p = b.p, i = p.i;
    if (b.dead > 0) {
      b.dead -= DT;
      if (b.dead <= 0) { b.dead = 0; backUp(b, b.s); b.prot = WRECK_SHIELD; }
      return;
    }
    b.prot = Math.max(0, b.prot - DT); b.shield = Math.max(0, b.shield - DT); b.turbo = Math.max(0, b.turbo - DT);
    if (b.wait > 0) { b.wait -= DT; return; }
    shoveStep(b);
    if (b.air) {
      b.vz -= G * DT; b.z += b.vz * DT;
      b.s += b.v * DT / clamp(1 - b.n * T.k[i], 0.6, 1.4);
      place(b.s, b.n, p);
      if (p.gap) { if (b.z < -1.2) { backUp(b, b.s); b.prot = 1; } }
      else if (b.z <= p.h) {
        if (p.h - b.z > 0.7) { backUp(b, b.s); b.prot = 1; }   // zu kurz gesprungen
        else {
          const vr = p.hs * b.v;
          if (T.t.crest && b.v * b.v * T.hc[p.i] < -1.15 * G) { b.z = p.h; b.vz = vr; }
          else {
            const hit = vr - b.vz;
            if (vr > 1) b.v *= clamp(1 - 0.012 * hit, 0.7, 1);
            b.dip = Math.min(0.14, hit * 0.006); b.air = false; b.z = p.h; b.vz = vr;
          }
        }
      }
      b.pitch += (Math.atan2(b.vz, Math.max(b.v, 8)) * 0.7 - b.pitch) * 3 * DT; b.roll += (0 - b.roll) * 3 * DT;
      b.beta *= 1 - 2 * DT; b.brake = false;
    } else {
      // Tempo: Krümmung, Können, und ein leichtes Gummiband zum besten Menschen
      const band = best === null ? 0 : clamp((best - b.prog) * 0.5, -0.06, 0.05);
      const tb = b.turbo > 0, f = b.skill * (1 + band) * (tb ? 1.04 : 1), vmax = 48.6 * Math.min(1.02, b.skill * (1 + band)) * (tb ? 1 + TURBO_SPEED : 1);
      let want = Math.min(vmax, T.vt[i] >= 59.9 ? 99 : T.vt[i] * f);
      const inCut = cutPlan(b, f);                     // Tempo auf und vor der Abkürzung, 0 = nicht dort
      if (inCut) want = p.on ? inCut : Math.min(want, inCut);
      want = Math.min(want, railPlan(b));              // Bahnübergang: warten, wenn der Zug kommt
      if (b.done) want = 0;
      // Verkehr: andere Autos vor uns umfahren, nicht hineinfahren
      let nt = b.lane * 0.5;
      const kA = T.k[(i + Math.round(b.v * 0.7 / T.ds)) % T.N];
      nt += clamp(kA * 260, -5, 5);                    // Kurveninnenseite
      if (inCut) nt = clamp(b.lane * 0.4, -2, 2);
      const free = !T.jumpy[i];
      if (free && !inCut && !b.item && b.cool <= 0 && b !== lead) for (const q of pads) {
        const d = ahead(b.s, q.s);
        if (d < 70 && Math.abs(q.n - b.n) < 2 + d * 0.16) { nt = q.n; break; }
      }
      b.sideT -= DT;
      for (const o of cars) {
        if (o.id === b.id || Math.abs(o.z - b.z) > 3 || !!o.cut !== !!p.on) continue;   // Autos auf dem anderen Weg stören nicht
        let d = ahead(b.s, o.s); if (d > T.L / 2) d -= T.L;
        const dn = o.n - b.n;
        if (d > 0 && d < 8 + b.v * 0.45 && Math.abs(dn) < 2.6) {
          if (b.sideT <= 0) { b.side = o.n > 5 ? -1 : o.n < -5 ? 1 : dn > 0 ? -1 : 1; b.sideT = 1.2; }
          nt = o.n + b.side * 3.4;
          if (d < 6.5 && Math.abs(dn) < 2.1) want = Math.min(want, Math.max(4, o.v - 1));
        }
        if (Math.abs(d) < 4.4 && Math.abs(dn) < 2.2) { if (!o.human) b.n -= (dn >= 0 ? 1 : -1) * 3.5 * DT; if (o.human && d > 0 && b.v > o.v) b.v += (o.v - b.v) * 6 * DT; }
      }
      nt = clamp(nt, p.on ? -4.5 : -8.2, p.on ? 4.5 : 8.2);
      if (!free) nt = clamp(b.n, -6.5, 6.5);
      const lim = Math.min(7, b.v * 0.22), nvT = clamp((nt - b.n) * 1.6, -lim, lim);
      b.nv += (nvT - b.nv) * Math.min(1, 5 * DT);
      b.n = clamp(b.n + b.nv * DT, -9.2, 9.2);
      const v0 = b.v;
      if (b.v < want) b.v = Math.min(want, b.v + (b.turn ? 0 : tb ? 26 : 13.7) * Math.max(0.03, 1 - Math.pow(b.v / vmax, 3)) * DT);
      else b.v = Math.max(want, b.v - (b.done ? 11 : 19) * DT);
      b.brake = b.v < v0 - 5 * DT;
      b.s += b.v * DT / clamp(1 - b.n * p.k, 0.6, 1.4) * (p.on ? (T.t.cut.s1 - T.t.cut.s0) / T.t.cut.lineLen : 1);
      const zOld = b.z, was = p.on;
      place(b.s, b.n, p);
      if (was && !p.on) p.cut = false;
      if (p.gap || p.h < zOld - 0.5) { b.air = true; }
      else if (T.t.crest && b.v * b.v * T.hc[p.i] < -1.15 * G) { b.air = true; b.z = p.h; b.vz = p.hs * b.v; }
      else { b.vz = p.hs * b.v; b.z = p.h; }
      // Bild: Driftwinkel, Neigung der Strasse, Wanken und Nicken
      const lat = p.k * b.v * b.v, drift = Math.abs(lat) > 15 && Math.abs(T.t.bank[p.i]) < 0.3 ? clamp((Math.abs(lat) - 15) / 14, 0, 1) * 0.42 * Math.sign(lat) : 0;
      b.beta += (drift - b.beta) * Math.min(1, 3.2 * DT);
      if (!p.gap) { b.pitch += (Math.atan(p.hs) - b.pitch) * Math.min(1, 14 * DT); b.roll += (Math.atan(p.gl) - b.roll) * Math.min(1, 14 * DT); }
      b.lean += (clamp(lat / 9.81, -2, 2) * 0.05 - b.lean) * 6 * DT;
      b.dive += (clamp((b.v - v0) / DT / 9.81, -2, 2) * 0.03 - b.dive) * 6 * DT;
    }
    b.dip *= 1 - 5 * DT;
    b.psi = p.dir + Math.atan2(b.nv, Math.max(b.v, 6)) + b.beta + b.yaw;
    // Runden
    if (!b.done) {
      const lap = Math.floor(b.s / T.L);
      if (lap > b.laps) { b.laps = lap; opt.lap(b, lap); if (lap >= LAPS) { b.done = 0.001; b.item = ''; b.salvo = 0; } }
      b.prog = b.s / T.L;
    } else b.done += DT;
  }

  // ---------------------------------------------------------------- Power-Ups
  const spared = function (o) { return o.human && clock - (lastHit.get(o.id) || -1e9) < SPARE * 1000; };
  function items(b, cars) {
    if (b.dead > 0 || b.done) return;
    b.cool = Math.max(0, b.cool - DT);
    if (b.salvo > 0) {
      b.salvoT -= DT;
      if (b.salvoT <= 0) { rocket(b, b.aim); b.salvo--; b.salvoT = 0.5; }
      return;
    }
    if (!b.item) {
      if (b.cool > 0 || b.air || b === lead) return;   // wer führt, bekommt nichts (wie padLocked im Spiel)
      for (const q of pads) {
        let d = ahead(b.s, q.s); if (d > T.L / 2) d -= T.L;
        if (Math.abs(d) < PAD_HALF && Math.abs(q.n - b.n) < PAD_HALF) {
          b.item = ['rocket', 'shield', 'homing', 'mine', 'turbo'][Math.floor(Math.random() * 5)]; b.held = 0; b.delay = rand(1, 3); b.patience = rand(6, 14);
          return;
        }
      }
      return;
    }
    b.held += DT;
    if (b.held < b.delay) return;
    let front = null, fd = 1e9, back = 1e9;
    for (const o of cars) {
      if (o.id === b.id || !o.alive) continue;
      let d = ahead(b.s, o.s); if (d > T.L / 2) d -= T.L;
      if (d > 0 && d < fd) { fd = d; front = o; }
      if (d < 0 && -d < back) back = -d;
    }
    const spent = function () { b.item = ''; b.cool = rand(7, 14); };
    if (b.item === 'shield') { if (b.held > b.patience * 0.6 || back < 25) { b.shield = SHIELD_T; spent(); } }
    else if (b.item === 'turbo') {                   // auf einem schnellen Stück zünden
      let fast = !b.air;
      for (let q = 0; q < 70 && fast; q += 5) if (T.vt[(b.p.i + q) % T.N] < 46) fast = false;
      if (fast || b.held > 20) { b.turbo = TURBO_T; spent(); }
    } else if (b.item === 'mine') {
      if (b.air || T.jumpy[b.p.i]) return;
      if ((back > 5 && back < 40) || b.held > b.patience) { b.salvo = 3; b.salvoT = 0; b.aim = 'mine'; spent(); }
    } else if (b.item === 'rocket') {
      if (front && !spared(front) && fd > 9 && fd < 75 && !b.air && Math.abs(front.z - b.z) < 3) {
        const e = Math.atan2(front.y - b.p.y, front.x - b.p.x) - b.p.dir, err = Math.atan2(Math.sin(e), Math.cos(e));
        if (Math.abs(err) < 0.09) { b.salvo = 3; b.salvoT = 0; b.aim = 'rocket'; spent(); }
      } else if (b.held > 25) spent();
    } else if (b.item === 'homing') {
      // Jagt nur den Ersten. Nie zwei zugleich, sonst träfe die zweite ihn gleich nach dem Neustart
      if (first && first.id !== b.id && first.alive && !spared(first) && ahead(b.s, first.s) > 25 && !b.air && !shots.some(function (m) { return m.homing; })) {
        const h = { homing: true, b: b, s: b.s + 3, n: b.n, z: b.z + 0.78, v: b.v + 10, dist: 0, t: 0 };
        shots.push(h); fx(b, 'h', [r3(((h.s % T.L) + T.L) % T.L), r3(h.n), r3(h.z), r3(h.v)]); spent();
      } else if (b.held > 25) spent();
    }
  }
  function rocket(b, kind) {
    const c = Math.cos(b.psi), s = Math.sin(b.psi), p = b.p;
    if (kind === 'mine') {
      const m = { b: b, id: mineNo++, x: p.x - c * 2.5, y: p.y - s * 2.5, z: b.z + 0.45, vx: c * (b.v * 0.3 - 2), vy: s * (b.v * 0.3 - 2), vz: 1.2, t: 0 };
      m.owner = b.id; mines.push(m);
      fx(b, 'mi', [m.id, r3(m.x), r3(m.y), r3(m.z), r3(m.vx), r3(m.vy)]);
      return;
    }
    const dir = p.dir + Math.atan2(b.nv, Math.max(b.v, 6)), cd = Math.cos(dir), sd = Math.sin(dir);
    const m = { b: b, x: p.x + cd * 2.35, y: p.y + sd * 2.35, z: b.z + 0.78, dir: dir, v: b.v + 9, vz: 2.4, t: 0 };
    shots.push(m);
    fx(b, 'm', [r3(m.x), r3(m.y), r3(m.z), r3(dir), r3(m.v), r3(m.vz)]);
  }
  function hitCar(shot, o) {                           // der Dienst ist hier der Schütze und meldet den Treffer
    fx(shot.b, 'hit', [o.id, r3(shot.x), r3(shot.y), r3(shot.z)]);
    if (o.human) lastHit.set(o.id, clock); else crash(o.bot);
  }
  function fly(cars) {
    for (let q = shots.length - 1; q >= 0; q--) {
      const m = shots[q];
      let gone = false;
      m.t += DT;
      if (m.homing) {
        m.v = Math.min(100, m.v + 55 * DT); m.s += m.v * DT; m.dist += m.v * DT;
        let best = null, bd = 1e9;
        for (const o of cars) {
          if (o !== first || !o.alive || (o.id === m.b.id && m.dist < 80)) continue;
          let d = ahead(m.s, o.s); if (d > T.L - 12) d -= T.L;
          if (d < bd) { bd = d; best = o; }
        }
        if (best) {
          m.n += clamp(clamp(best.n, -9, 9) - m.n, -(bd < 40 ? 30 : 7) * DT, (bd < 40 ? 30 : 7) * DT);
          const p = place(m.s, m.n, m.p || (m.p = {}));
          m.x = p.x; m.y = p.y; m.z = p.gap ? m.z : p.h + 0.6;
          if (bd < 2.2 && (best.cut || Math.abs(best.n - m.n) < 2)) { hitCar(m, best); gone = true; }
        }
        if (m.t > 90) gone = true;                   // wie HOM.life im Spiel
      } else {
        if (m.t > 0.28) m.v = Math.min(115, m.v + 75 * DT);
        const c = Math.cos(m.dir), s = Math.sin(m.dir);
        for (let k = 0; k < 2 && !gone; k++) {
          m.x += c * m.v * DT / 2; m.y += s * m.v * DT / 2;
          for (const o of cars) {
            if (o.id === m.b.id || !o.alive || Math.abs(o.z - m.z) > 3) continue;
            if (Math.hypot(o.x - m.x, o.y - m.y) < 1.9) { hitCar(m, o); gone = true; break; }
          }
        }
        T.t.nearest(m.x, m.y, near, m.z);
        m.z += ((near.cut ? 0 : T.t.overRail && T.t.gap[near.idx] ? 5.4 : T.t.hAt(near.idx, 0, 0)) + 0.55 - m.z) * Math.min(1, 6 * DT);
        if (near.dist > HW || m.t > 6) gone = true;
      }
      if (gone) shots.splice(q, 1);
    }
    for (let q = mines.length - 1; q >= 0; q--) {
      const m = mines[q];
      m.t += DT;
      if (!m.rest) {
        m.vz -= 9.81 * DT; m.x += m.vx * DT; m.y += m.vy * DT; m.z += m.vz * DT;
        const o = T.t.surface(m.x, m.y, near, m.z + 0.5);
        if (!o.gap && m.z <= o.h) { m.z = o.h; m.vz = 0; const f = Math.exp(-DT * 5); m.vx *= f; m.vy *= f; if (Math.hypot(m.vx, m.vy) < 0.15) m.rest = true; }
      }
      const end = m.t >= 5;
      let used = false;
      for (const b of list) {
        if (b.dead > 0 || b.prot > 0 || b.done || (b.air && !end) || Math.abs(m.z - b.z) > 1) continue;
        if (m.t < (m.owner === b.id ? 1 : 0.3)) continue;
        const c = Math.cos(b.psi || 0) * 1.15, s = Math.sin(b.psi || 0) * 1.15;
        const d = Math.min(Math.hypot(b.p.x + c - m.x, b.p.y + s - m.y), Math.hypot(b.p.x - c - m.x, b.p.y - s - m.y));
        if (d < (end ? 3 : 1.45)) { fx(b, 'mx', [m.owner, m.id, crash(b) ? 1 : 0]); used = true; if (!end) break; }
      }
      if (used || end || m.z < -30) mines.splice(q, 1);
    }
  }

  // ---------------------------------------------------------------- Lage melden (Aufbau wie netStep im Spiel)
  function tell(b) {
    if (b.done > 4) return;                            // ausgerollt: verschwindet wie jeder, der im Ziel ist
    const hy = (b.psi === undefined ? b.p.dir : b.psi) / 2, hz = b.pitch / 2, hx = b.roll / 2;
    const cy = Math.cos(hy), sy = Math.sin(hy), cz = Math.cos(hz), sz = Math.sin(hz), cx = Math.cos(hx), sx = Math.sin(hx);
    const w = cy * cz, x = sy * sz, y = sy * cz, z = cy * sz;            // Drehung um y, dann z, dann x (Reihenfolge YZX)
    const steer = clamp(-b.beta * 0.7 + (b.p.k || 0) * 2.6, -0.5, 0.5);
    out({ t: 's', i: b.id, d: [Math.round(clock), r3(b.p.x), r3(b.z), r3(-b.p.y), r3(x * cx + w * sx), r3(y * cx + z * sx), r3(z * cx - y * sx), r3(w * cx - x * sx),
      r3(-b.dip), r3(b.lean), r3(b.dive), r3(steer), r3(b.v),
      (b.brake ? 1 : 0) | (b.dead > 0 ? 2 : 0) | (b.prot > 0 ? 4 : 0) | (b.shield > 0 ? 8 : 0) | (b.done ? 16 : 0) | (b.turbo > 0 ? 32 : 0), r3(b.prog)] });
  }

  /* Rund 20-mal je Sekunde. phase wie im Rennen, humans: [{ id, d: letzte Lage, at: Zeit davon }] */
  function step(now, phase, humans, elapsed) {
    const real = last ? Math.max(0, now - last) : 0, dt = Math.min(0.25, real / 1000);
    last = now;
    /* Die Uhr in den Meldungen muss immer weiterlaufen, auch in der Pause zwischen zwei Rennen und nach einem Aussetzer. Stand sie
     * still, hielt das Spiel ab dem zweiten Rennen jede Meldung für verspätet und die Gegner ruckelten. */
    if (!T || !list.length || (phase !== 'count' && phase !== 'race')) { clock += real; return; }
    clock += real - dt * 1000;
    acc += dt; race = elapsed === undefined ? race + dt : elapsed;
    const cars = [];
    let best = null, topHuman = -1;
    humans.forEach(function (h) {
      if (!h.d || now - h.at > 1000) return;
      const x = h.d[1], y = -h.d[3], z = h.d[2], fl = h.d[13] | 0;
      T.t.nearest(x, y, near, z);
      const i = near.idx, cut = near.cut === 1;
      cars.push(cut ? { id: h.id, human: true, cut: true, s: i * T.ds, n: (x - T.t.cut.ax) * -T.t.cut.uy + (y - T.t.cut.ay) * T.t.cut.ux, x: x, y: y, z: z, v: Math.max(0, h.d[12]), alive: !(fl & 22) }
        : { id: h.id, human: true, s: i * T.ds + (x - T.t.px[i]) * T.t.tx[i] + (y - T.t.py[i]) * T.t.ty[i], n: -(x - T.t.px[i]) * T.t.ty[i] + (y - T.t.py[i]) * T.t.tx[i],
        x: x, y: y, z: z, v: Math.max(0, h.d[12]), alive: !(fl & 22) });
      cars[cars.length - 1].prog = h.d[14]; cars[cars.length - 1].done = (fl & 16) > 0;
      topHuman = Math.max(topHuman, h.d[14]);
      if (!(fl & 16) && (best === null || h.d[14] > best)) best = h.d[14];
    });
    const mine = list.map(function (b) { const o = { id: b.id, human: false, bot: b }; cars.push(o); return o; });
    const sync = function () {
      mine.forEach(function (o) { const b = o.bot; o.s = b.s; o.n = b.n; o.cut = b.p.on; o.x = b.p.x; o.y = b.p.y; o.z = b.z; o.v = b.v; o.alive = !(b.dead > 0 || b.prot > 0 || b.done); o.prog = b.prog; o.done = !!b.done; });
      first = null;                                  // Ziel der Lenkrakete: wer führt von denen, die noch fahren (wie homingLead im Spiel)
      cars.forEach(function (o) { if (!o.done && (!first || o.prog > first.prog)) first = o; });
    };
    while (acc >= DT) {
      acc -= DT; clock += DT * 1000;
      if (phase !== 'race') continue;
      sync();
      lead = null;                                   // wer führt: ein Gegner, oder null, wenn es ein Mensch ist
      let top = topHuman;
      list.forEach(function (b) { if (b.prog > top) { top = b.prog; lead = b; } });
      list.forEach(function (b) { const ghost = b.dead > 0; drive(b, ghost ? [] : cars.filter(function (o) { return o.human ? o.alive : !(o.bot.dead > 0 || o.bot.done); }), best); items(b, cars); });
      sync();
      trainHits();
      fly(cars);
    }
    list.forEach(tell);
  }

  return {
    list: list, add: add, grid: grid, useTrack: useTrack, step: step, ok: function () { return !!build; },
    remove: function (b) { list.splice(list.indexOf(b), 1); },
    pads: function (k, d) {                            // [Weg, Seite, …], vom Spiel: Es legt die Platten aus
      if (!T || k !== T.id || padTrack === k || d.length % 2) return;
      padTrack = k; pads = [];
      for (let q = 0; q < d.length; q += 2) pads.push({ s: ((d[q] % T.L) + T.L) % T.L, n: clamp(d[q + 1], -8, 8) });
    },
    fx: function (from, k, d) {                        // Ereignisse der Menschen, die Gegner betreffen
      if (k === 'hit') { const b = list.find(function (q) { return q.id === d[0]; }); if (b) crash(b); if (!b && d[0] === from) lastHit.set(from, clock); }
      else if (k === 'bp' && d.length >= 6) { const b = list.find(function (q) { return q.id === d[0]; }); if (b) shove(b, d[1], d[2], d[3], d[4], d[5]); }
      else if (k === 'mi' && d.length >= 6 && mines.length < 40) mines.push({ owner: from, id: d[0], x: d[1], y: d[2], z: d[3], vx: d[4], vy: d[5], vz: 1.2, t: 0 });
      else if (k === 'mx') { const q = mines.findIndex(function (m) { return m.owner === d[0] && m.id === d[1]; }); if (q >= 0) mines.splice(q, 1); if (d[2] > 0.5) lastHit.set(from, clock); }
    },
    _prepare: function (k) { useTrack(k); return T; }
  };
}

const api = { create: create, LAPS: LAPS };
if (NODE) module.exports = api; else (window.DS = window.DS || {}).Bots = api;
})();
