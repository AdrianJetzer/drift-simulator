/* Drift-Simulator – Szene, Eingabe, HUD und Hauptschleife */
(function (DS) {
  'use strict';

  const THREE = window.THREE;
  const $ = function (id) { return document.getElementById(id); };
  const clamp = function (x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); };
  const STORE_KEY = 'driftsim.v1';
  const FOV = 45;
  const DT = 1 / 300;              // fester Physik-Zeitschritt
  const TRACK_WIDTH = 21.6;

  function rng(seed) {             // kleiner deterministischer Zufallsgenerator
    let a = seed >>> 0;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // ------------------------------------------------------------------ Zustand
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (e) { saved = {}; }
  // Seit Version 2 gelten neue Standardwerte und eine neue Preset-Reihenfolge: Arcade startet einmalig auf «Standard»
  if (saved.v !== 2 && saved.arcade) saved.arcade = { preset: 0 };

  const MODE_KEYS = ['arcade', 'sim'];
  const paramsBy = {
    arcade: Object.assign(DS.defaults('arcade'), saved.arcade && saved.arcade.params),
    sim: Object.assign(DS.defaults('sim'), (saved.sim && saved.sim.params) || saved.params)
  };
  const presetOf = function (o, fallback) { return o && typeof o.preset === 'number' ? o.preset : fallback; };
  const presetBy = {
    arcade: presetOf(saved.arcade, 0),
    sim: presetOf(saved.sim, typeof saved.preset === 'number' ? saved.preset : 0)
  };
  // Ist eine Voreinstellung gewählt, gelten immer deren aktuelle Werte;
  // gespeicherte Werte zählen nur für «Eigene Einstellung».
  MODE_KEYS.forEach(function (m) {
    const list = DS.MODES[m].presets;
    if (presetBy[m] >= list.length) presetBy[m] = 0;
    if (presetBy[m] >= 0) paramsBy[m] = Object.assign(DS.defaults(m), list[presetBy[m]].set);
  });
  const CAMS = ['follow', 'chase', 'overview'];
  const CAM_LABEL = { follow: 'von oben', chase: 'von hinten', overview: 'Übersicht' };
  const ui = {
    mode: saved.mode === 'sim' ? 'sim' : 'arcade',
    cam: CAMS.indexOf(saved.cam) >= 0 ? saved.cam : 'follow',
    zoom: saved.zoom || 45,
    sound: saved.sound !== false,
    volume: typeof saved.volume === 'number' ? saved.volume : 70,
    rumble: saved.rumble !== false,
    marks: saved.marks !== false,
    panelHidden: !!saved.panelHidden,
    track: saved.track > 0 && saved.track < DS.TRACKS.length ? saved.track | 0 : 0,
    carModel: saved.car > 0 && saved.car < DS.Cars.list.length ? saved.car | 0 : 0
  };
  let params = paramsBy[ui.mode];
  function derive() { return ui.mode === 'sim' ? DS.derive(paramsBy.sim) : DS.Arcade.derive(paramsBy.arcade); }
  let P = derive();
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        v: 2, mode: ui.mode,
        arcade: { params: paramsBy.arcade, preset: presetBy.arcade },
        sim: { params: paramsBy.sim, preset: presetBy.sim },
        track: ui.track, cam: ui.cam, zoom: ui.zoom, sound: ui.sound, volume: ui.volume, rumble: ui.rumble, marks: ui.marks, panelHidden: ui.panelHidden,
        car: ui.carModel
      }));
    } catch (e) { /* Speicher nicht verfügbar */ }
  }

  let track = DS.buildTrack(ui.track, TRACK_WIDTH, 1.5);
  const car = Object.assign(DS.Physics.createCar(), DS.Arcade.createCar(), { z: 0, vz: 0, gz: 0, air: false, squash: 0, airSteer: 0, loop: null, fell: false, offIdx: 0, wide: false, kick: 0 });
  const bests = [];                              // beste Runde je Strecke
  const input = { steer: 0, throttle: 0, brake: 0, handbrake: false };
  let wallHit = 0;                               // Stärke des letzten Schlags an der Leitplanke (für die Vibration)
  const lap = { running: false, time: 0, best: null, last: null, mid: false, prevIdx: 0 };

  // ------------------------------------------------------------------ Renderer und Szene
  const stage = $('stage');
  const canvas = $('view');
  const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x47763a);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 3000);
  camera.up.set(0, 0, -1);         // Norden (physikalisch +y) ist auf dem Bildschirm oben

  scene.add(new THREE.HemisphereLight(0xffffff, 0x5a6b4a, 1.5));
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.4);
  const SUN_DIR = new THREE.Vector3(-0.55, 1, -0.4).normalize();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  scene.add(sun); scene.add(sun.target);

  function noiseTexture(base, strength, size, blotches, seed) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'); const r = rng(seed);
    g.fillStyle = base; g.fillRect(0, 0, size, size);
    for (let i = 0; i < blotches; i++) {
      const x = r() * size, y = r() * size, rad = 8 + r() * 30;
      g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
      for (let ox = -size; ox <= size; ox += size) for (let oy = -size; oy <= size; oy += size) {
        g.beginPath(); g.arc(x + ox, y + oy, rad, 0, Math.PI * 2); g.fill();
      }
    }
    for (let i = 0; i < size * size * 0.3; i++) {
      g.fillStyle = (r() < 0.5 ? 'rgba(0,0,0,' : 'rgba(255,255,255,') + (strength * r()).toFixed(3) + ')';
      g.fillRect(r() * size, r() * size, 1 + r() * 2, 1 + r() * 2);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  // --- Boden
  (function () {
    const tex = noiseTexture('#4f8040', 0.16, 512, 160, 11);
    tex.repeat.set(100, 100);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshLambertMaterial({ map: tex }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(200, 0, -125);
    ground.receiveShadow = true;
    scene.add(ground);
  })();

  // Alles, was zur gewählten Strecke gehört, hängt an dieser Gruppe und wird beim Streckenwechsel neu gebaut
  const world = new THREE.Group();
  scene.add(world);
  function clearWorld() {
    world.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) { if (m.map) m.map.dispose(); m.dispose(); });
      }
    });
    world.clear();
  }

  /* Band entlang der Strecke zwischen zwei seitlichen Abständen (positiv = links).
   * Folgt der Höhe der Fahrbahn; in der Steilwand wird es quer in Streifen unterteilt (strips). */
  function ribbon(offL, offR, y, material, maskFn, colorFn, strips) {
    const N = track.N, pos = [], uv = [], col = [];
    const pt = function (i, end, off) {            // Punkt am Anfang (end 0) oder Ende (end 1) von Abschnitt i
      const k = (i + end) % N;
      return [track.px[k] - track.ty[k] * off, track.hAt(i, end, off) + y, track.py[k] + track.tx[k] * off];
    };
    const push = function (p, c) {
      pos.push(p[0], p[1], -p[2]); uv.push(p[0] / 16, p[2] / 16);
      if (c) col.push(c[0], c[1], c[2]);
    };
    for (let i = 0; i < N; i++) {
      if (track.gap[i] || track.span[i]) continue;   // Lücken bleiben leer, Brücken werden eigens gebaut
      if (maskFn && !maskFn(i)) continue;
      const c = colorFn ? colorFn(i) : null;
      const n = strips && (track.bank[i] !== 0 || track.bank[(i + 1) % N] !== 0) ? strips : 1;
      for (let s = 0; s < n; s++) {
        const oL = offL + (offR - offL) * s / n, oR = offL + (offR - offL) * (s + 1) / n;
        const L0 = pt(i, 0, oL), R0 = pt(i, 0, oR), L1 = pt(i, 1, oL), R1 = pt(i, 1, oR);
        push(R0, c); push(R1, c); push(L1, c);
        push(R0, c); push(L1, c); push(L0, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (colorFn) geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = true;
    world.add(mesh);
    return mesh;
  }

  let boardSpots = [];
  const loopMats = [];             // Materialien des Loopings: von oben gesehen wird er durchsichtig, solange das Auto darin fährt
  const spanMats = [];             // ebenso die Brücke, solange das Auto darunter durchfährt
  function buildWorld() {
  clearWorld();
  loopMats.length = 0; spanMats.length = 0;

  // --- Strecke
  (function () {
    const hw = track.width / 2;
    const asphalt = new THREE.MeshLambertMaterial({ map: noiseTexture('#5f646b', 0.14, 256, 30, 5) });
    ribbon(hw, -hw, 0.02, asphalt, null, null, 12);

    const paint = new THREE.MeshLambertMaterial({ vertexColors: true });
    const WHITE = [0.92, 0.92, 0.9], RED = [0.85, 0.12, 0.1];
    const inner = function (i, side) { return side * track.curv[i] > 1 / 130; };   // Kurveninnenseite
    const outer = function (i, side) { return -side * track.curv[i] > 1 / 45; };   // Aussenseite enger Kurven
    const curb = function (side) { return function (i) { return inner(i, side) || outer(i, side); }; };
    const stripes = function (i) { return (i >> 1) % 2 ? WHITE : RED; };
    const white = function () { return WHITE; };
    // Randsteine in Kurven, sonst weisse Randlinie
    ribbon(hw, hw - 1.0, 0.035, paint, curb(1), stripes);
    ribbon(-hw + 1.0, -hw, 0.035, paint, curb(-1), stripes);
    ribbon(hw - 0.3, hw - 0.55, 0.035, paint, function (i) { return !curb(1)(i); }, white);
    ribbon(-hw + 0.55, -hw + 0.3, 0.035, paint, function (i) { return !curb(-1)(i); }, white);

    // Sprünge: gelbe Kante an Absprung und Landung, Wasser in der Lücke
    if (track.jumps.length) {
      const N = track.N, YELLOW = [0.98, 0.78, 0.1];
      const atEdge = function (i) {
        return track.jumps.some(function (j) {
          const before = (j.lip - i + N) % N, after = (i - j.gapEnd + N) % N;
          return (before >= 1 && before <= 2) || after <= 1;
        });
      };
      ribbon(hw - 0.6, -hw + 0.6, 0.04, paint, atEdge, function () { return YELLOW; });
      const pos = [];
      const P3 = function (k, off) { k %= N; return [track.px[k] - track.ty[k] * off, 0.03, -(track.py[k] + track.tx[k] * off)]; };
      track.jumps.forEach(function (j) {
        for (let i = j.lip; i !== j.gapEnd; i = (i + 1) % N) {
          const L0 = P3(i, hw), R0 = P3(i, -hw), L1 = P3(i + 1, hw), R1 = P3(i + 1, -hw);
          [R0, R1, L1, R0, L1, L0].forEach(function (p) { pos.push(p[0], p[1], p[2]); });
        }
      });
      const wgeo = new THREE.BufferGeometry();
      wgeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      wgeo.computeVertexNormals();
      const water = new THREE.Mesh(wgeo, new THREE.MeshLambertMaterial({ color: 0x2a86d8 }));
      water.receiveShadow = true;
      world.add(water);
    }

    // Start-Ziel-Linie
    const c = document.createElement('canvas'); c.width = 32; c.height = 192;
    const g = c.getContext('2d');
    for (let y = 0; y < 12; y++) for (let x = 0; x < 2; x++) {
      g.fillStyle = (x + y) % 2 ? '#f2f2f2' : '#15171a'; g.fillRect(x * 16, y * 16, 16, 16);
    }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    const geo = new THREE.PlaneGeometry(2, track.width); geo.rotateX(-Math.PI / 2);
    const line = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex }));
    line.position.set(track.px[0], 0.04, -track.py[0]);
    line.rotation.y = Math.atan2(track.ty[0], track.tx[0]);
    line.receiveShadow = true;
    world.add(line);
  })();

  // --- Leitplanken an beiden Streckenrändern
  (function () {
    const N = track.N, H = 0.8, T = 0.35, hw = track.width / 2, pos = [], col = [];
    const LIGHT = [0.82, 0.84, 0.87], GREY = [0.56, 0.59, 0.64], RED = [0.85, 0.14, 0.11], SIDE = 0.72;
    const CONC = [0.62, 0.62, 0.6], CONC2 = [0.52, 0.52, 0.5];
    const pt = function (i, end, off, dy) {        // Punkt am Anfang/Ende von Abschnitt i, dy über der Fahrbahn
      const k = (i + end) % N;
      return [track.px[k] - track.ty[k] * off, track.hAt(i, end, off) + dy, -(track.py[k] + track.tx[k] * off)];
    };
    const quad = function (a, b, c, d, cl, f) {
      const v = [a, b, c, a, c, d];
      for (let k = 0; k < 6; k++) { pos.push(v[k][0], v[k][1], v[k][2]); col.push(cl[0] * f, cl[1] * f, cl[2] * f); }
    };
    const floor = function (p) { return [p[0], 0, p[2]]; };
    [1, -1].forEach(function (side) {
      const o0 = side * hw, o1 = side * (hw + T);
      for (let i = 0; i < N; i++) {
        if (track.loopAt[i] || track.span[i]) continue;   // Looping und Brücke haben eigene Leitplanken
        // Aussenseite enger Kurven rot-weiss, sonst hell-grau im Wechsel (Bewegungsreferenz)
        const warn = -side * track.curv[i] > 1 / 45;
        const cl = warn ? ((i >> 1) % 2 ? LIGHT : RED) : ((i >> 2) % 2 ? LIGHT : GREY);
        quad(pt(i, 0, o0, H), pt(i, 1, o0, H), pt(i, 1, o1, H), pt(i, 0, o1, H), cl, 1);        // Oberseite
        quad(pt(i, 0, o0, 0), pt(i, 1, o0, 0), pt(i, 1, o0, H), pt(i, 0, o0, H), cl, SIDE);     // zur Strecke
        quad(pt(i, 0, o1, 0), pt(i, 1, o1, 0), pt(i, 1, o1, H), pt(i, 0, o1, H), cl, SIDE);     // nach aussen
        // Stützmauer unter erhöhter Fahrbahn (Rampen, Steilwand)
        const g0 = pt(i, 0, o1, 0), g1 = pt(i, 1, o1, 0);
        if (g0[1] > 0.03 || g1[1] > 0.03) quad(floor(g0), floor(g1), g1, g0, (i >> 2) % 2 ? CONC : CONC2, 1);
      }
    });
    // Stirnseiten der Rampen an der Lücke und der Mauern, wo eine Brücke beginnt oder endet
    const face = function (i, end) {
      const L = pt(i, end, hw + T, 0), R = pt(i, end, -hw - T, 0);
      quad(floor(L), floor(R), R, L, CONC2, 0.8);
    };
    track.jumps.forEach(function (j) { face((j.lip - 1 + N) % N, 1); face(j.gapEnd, 0); });
    for (let i = 0; i < N; i++) if (track.span[i] !== track.span[(i - 1 + N) % N]) face(i, 0);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    mesh.castShadow = true; mesh.receiveShadow = true;
    world.add(mesh);
  })();

  // --- Brücke: Fahrbahn auf Pfeilern statt auf einer Mauer (track.span)
  if (track.crossings.length) (function () {
    const N = track.N, hw = track.width / 2, H = 0.8, T = 0.35, DEEP = 1.4;
    const road = [], ruv = [], pos = [], col = [];
    const LIGHT = [0.82, 0.84, 0.87], GREY = [0.56, 0.59, 0.64], WHITE = [0.92, 0.92, 0.9], CONC = [0.66, 0.66, 0.64], CONC2 = [0.55, 0.55, 0.53];
    const pt = function (i, end, off, dy) {
      const k = (i + end) % N;
      return [track.px[k] - track.ty[k] * off, track.hAt(i, end, off) + dy, -(track.py[k] + track.tx[k] * off)];
    };
    const quad = function (a, b, c, e, cl, f) {
      const v = [a, b, c, a, c, e];
      for (let k = 0; k < 6; k++) { pos.push(v[k][0], v[k][1], v[k][2]); col.push(cl[0] * f, cl[1] * f, cl[2] * f); }
    };
    for (let i = 0; i < N; i++) {
      if (!track.span[i]) continue;
      const r = [pt(i, 0, -hw, 0.02), pt(i, 1, -hw, 0.02), pt(i, 1, hw, 0.02), pt(i, 0, hw, 0.02)];
      [0, 1, 2, 0, 2, 3].forEach(function (q) { road.push(r[q][0], r[q][1], r[q][2]); ruv.push(r[q][0] / 16, -r[q][2] / 16); });
      const cl = (i >> 2) % 2 ? LIGHT : GREY;
      [1, -1].forEach(function (sd) {
        const o0 = sd * hw, o1 = sd * (hw + T), w0 = sd * (hw - 0.3), w1 = sd * (hw - 0.55);
        quad(pt(i, 0, o0, H), pt(i, 1, o0, H), pt(i, 1, o1, H), pt(i, 0, o1, H), cl, 1);                     // Leitplanke: Oberseite
        quad(pt(i, 0, o0, 0), pt(i, 1, o0, 0), pt(i, 1, o0, H), pt(i, 0, o0, H), cl, 0.72);                  // zur Fahrbahn
        quad(pt(i, 0, o1, 0), pt(i, 1, o1, 0), pt(i, 1, o1, H), pt(i, 0, o1, H), cl, 0.72);                  // nach aussen
        quad(pt(i, 0, o1, -DEEP), pt(i, 1, o1, -DEEP), pt(i, 1, o1, 0), pt(i, 0, o1, 0), CONC, 0.9);         // Träger
        quad(pt(i, 0, w0, 0.035), pt(i, 1, w0, 0.035), pt(i, 1, w1, 0.035), pt(i, 0, w1, 0.035), WHITE, 1);  // Randlinie
      });
      quad(pt(i, 0, -hw - T, -DEEP), pt(i, 1, -hw - T, -DEEP), pt(i, 1, hw + T, -DEEP), pt(i, 0, hw + T, -DEEP), (i >> 2) % 2 ? CONC : CONC2, 0.75);   // Unterseite
    }
    const rgeo = new THREE.BufferGeometry();
    rgeo.setAttribute('position', new THREE.Float32BufferAttribute(road, 3));
    rgeo.setAttribute('uv', new THREE.Float32BufferAttribute(ruv, 2));
    rgeo.computeVertexNormals();
    const rmat = new THREE.MeshLambertMaterial({ map: noiseTexture('#5f646b', 0.14, 256, 30, 5), transparent: true });
    const rmesh = new THREE.Mesh(rgeo, rmat);
    rmesh.receiveShadow = true;
    world.add(rmesh);
    const sgeo = new THREE.BufferGeometry();
    sgeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    sgeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    sgeo.computeVertexNormals();
    const smat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true });
    const smesh = new THREE.Mesh(sgeo, smat);
    smesh.castShadow = true; smesh.receiveShadow = true;
    world.add(smesh);
    spanMats.push(rmat, smat);

    // Pfeiler alle 36 m, ausser wo sie auf der Strasse darunter stünden
    const conc = new THREE.MeshLambertMaterial({ color: 0x9a9a96 });
    for (let i = 0; i < N; i++) {
      if (!track.span[i] || i % 24 !== 12) continue;
      let free = true;
      for (let j = 0; j < N && free; j++) {
        if (!track.span[j] && Math.hypot(track.px[i] - track.px[j], track.py[i] - track.py[j]) < hw + 8) free = false;
      }
      const h = track.hAt(i, 0, 0) - DEEP;
      if (!free || h < 2) continue;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(2.6, h, 14), conc);
      pier.position.set(track.px[i], h / 2, -track.py[i]);
      pier.rotation.y = Math.atan2(track.ty[i], track.tx[i]);
      pier.castShadow = true; pier.receiveShadow = true;
      world.add(pier);
    }
  })();

  // --- Looping: ein eigenes Band, das sich überschlägt (Lage aus track.loops[k].at)
  track.loops.forEach(function (d) {
    const hw = track.width / 2, n = Math.ceil(d.S / 1.5), A = {}, B = {};
    const H = 0.8, T = 0.35, DEEP = 0.7;
    const road = [], ruv = [], pos = [], col = [];
    const LIGHT = [0.9, 0.9, 0.88], RED = [0.85, 0.14, 0.11], WHITE = [0.92, 0.92, 0.9];
    const ORANGE = [0.96, 0.44, 0.08], RIB = [0.55, 0.22, 0.04];
    // Punkt des Bands: off quer (positiv = links), up über der Fahrbahn, also zum Inneren der Schleife
    const pt = function (o, off, up) { return [o.x + d.lx * off + o.Nx * up, o.z + o.Nz * up, -(o.y + d.ly * off + o.Ny * up)]; };
    const quad = function (a, b, c, e, cl, f) {
      const v = [a, b, c, a, c, e];
      for (let k = 0; k < 6; k++) { pos.push(v[k][0], v[k][1], v[k][2]); col.push(cl[0] * f, cl[1] * f, cl[2] * f); }
    };
    for (let j = 0; j < n; j++) {
      const u0 = d.S * j / n, u1 = d.S * (j + 1) / n;
      d.at(u0, A); d.at(u1, B);
      const r = [pt(A, -hw, 0.02), pt(B, -hw, 0.02), pt(B, hw, 0.02), pt(A, hw, 0.02)];
      [[0, u0, -hw], [1, u1, -hw], [2, u1, hw], [0, u0, -hw], [2, u1, hw], [3, u0, hw]].forEach(function (q) {
        road.push(r[q[0]][0], r[q[0]][1], r[q[0]][2]); ruv.push(q[1] / 16, q[2] / 16);
      });
      const cl = (j >> 1) % 2 ? LIGHT : RED;
      [1, -1].forEach(function (sd) {
        const e0 = sd * hw, e1 = sd * (hw + T), w0 = sd * (hw - 0.3), w1 = sd * (hw - 0.55);
        quad(pt(A, e0, H), pt(B, e0, H), pt(B, e1, H), pt(A, e1, H), cl, 1);                    // Leitplanke: Oberseite
        quad(pt(A, e0, 0), pt(B, e0, 0), pt(B, e0, H), pt(A, e0, H), cl, 0.72);                 // zur Fahrbahn
        quad(pt(A, e1, -DEEP), pt(B, e1, -DEEP), pt(B, e1, H), pt(A, e1, H), ORANGE, 0.85);     // Aussenseite samt Träger
        quad(pt(A, w0, 0.035), pt(B, w0, 0.035), pt(B, w1, 0.035), pt(A, w1, 0.035), WHITE, 1); // Randlinie
      });
      if ((j >> 1) % 2) quad(pt(A, 0.15, 0.035), pt(B, 0.15, 0.035), pt(B, -0.15, 0.035), pt(A, -0.15, 0.035), WHITE, 1);   // Mittellinie
      // Unterseite mit einer Rippe alle sechs Meter
      quad(pt(A, -hw - T, -DEEP), pt(B, -hw - T, -DEEP), pt(B, hw + T, -DEEP), pt(A, hw + T, -DEEP), j % 4 === 0 ? RIB : ORANGE, 1);
    }
    const rgeo = new THREE.BufferGeometry();
    rgeo.setAttribute('position', new THREE.Float32BufferAttribute(road, 3));
    rgeo.setAttribute('uv', new THREE.Float32BufferAttribute(ruv, 2));
    rgeo.computeVertexNormals();
    const rmat = new THREE.MeshLambertMaterial({ map: noiseTexture('#5f646b', 0.14, 256, 30, 5), side: THREE.DoubleSide, transparent: true });
    const rmesh = new THREE.Mesh(rgeo, rmat);
    rmesh.receiveShadow = true; rmesh.castShadow = true;
    world.add(rmesh);
    const sgeo = new THREE.BufferGeometry();
    sgeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    sgeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    sgeo.computeVertexNormals();
    const smat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true });
    const smesh = new THREE.Mesh(sgeo, smat);
    smesh.castShadow = true;
    world.add(smesh);
    loopMats.push(rmat, smat);

    // Stützen: Stahlrohre von den äusseren Rändern der beiden Flanken schräg auf den Boden
    const steel = new THREE.MeshLambertMaterial({ color: 0x4a5058 });
    const Y = new THREE.Vector3(0, 1, 0);
    const strut = function (a, b, r) {
      const va = new THREE.Vector3(a[0], a[1], a[2]), vb = new THREE.Vector3(b[0], b[1], b[2]);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, va.distanceTo(vb), 10), steel);
      m.position.copy(va).add(vb).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(Y, vb.sub(va).normalize());
      m.castShadow = true;
      world.add(m);
    };
    [0.24, 0.34, 0.66, 0.76].forEach(function (f) {
      d.at(d.S * f, A);
      const sd = (f < 0.5 ? -1 : 1) * (d.W >= 0 ? 1 : -1);           // äusserer Rand: weg vom anderen Strang
      const top = pt(A, sd * (hw + T), -DEEP), nl = Math.hypot(A.Nx, A.Ny) || 1;
      const out = 0.4 * top[1];                                      // Fuss steht ausserhalb der Schleife
      strut(top, [top[0] - A.Nx / nl * out, 0, top[2] + A.Ny / nl * out], 0.45);
    });
  });

  // --- Werbetafeln: klassische US-Billboards auf einem Stahlmast, eine vor jeder grösseren Kurve.
  // Sie stehen hinter der Leitplanke in der Verlängerung der Geraden, man fährt also frontal darauf zu.
  boardSpots = (function () {
    const N = track.N, ds = track.length / N, hw = track.width / 2, tmp = { dist: 0, idx: 0 }, spots = [];
    const BW = 22;
    const curv = function (i) { let s = 0; for (let k = -4; k <= 4; k++) s += track.curv[(i + k + N) % N]; return s / 9; };
    let straight = 0;
    for (let i = 0; i < N; i++) {
      const k = Math.abs(curv(i));
      if (k < 1 / 110) { straight += ds; continue; }
      if (k > 1 / 60) {
        if (straight > 30) {
          let j = i;                                         // zurück zum Punkt, an dem die Kurve beginnt
          while (Math.abs(curv(j - 1)) > 1 / 110 && i - j < 80) j--;
          j = (j + N) % N;
          const tx = track.tx[j], ty = track.ty[j];
          for (let d = 8; d < 260; d += 1) {
            const x = track.px[j] + tx * d, y = track.py[j] + ty * d;
            const free = function (off, min) { return track.nearest(x - ty * off, y + tx * off, tmp).dist > hw + min; };
            if (track.loops.some(function (l) { return l.covers(x, y, 14); })) continue;       // nicht im Looping
            if (free(0, 8) && free(BW / 2, 3) && free(-BW / 2, 3)) { spots.push({ x: x, y: y, tx: tx, ty: ty }); break; }
          }
        }
        straight = 0;
      }
    }
    return spots.slice(0, DS.Billboards.count);
  })();
  DS.boardSpots = boardSpots;
  (function () {
    const W = 22, H = W / DS.Billboards.aspect, bs = {};
    const steel = new THREE.MeshLambertMaterial({ color: 0x525a63 }), dark = new THREE.MeshLambertMaterial({ color: 0x23272c });
    const lampMat = new THREE.MeshLambertMaterial({ color: 0xfff3c4, emissive: 0x8a7a40 });
    boardSpots.forEach(function (s, i) {
      const g = new THREE.Group();
      const add = function (geo, mat, x, y, z) {
        const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m;
      };
      const tex = new THREE.CanvasTexture(DS.Billboards.paint(i));
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      // hinter der Steilwand steht die Tafel höher, damit sie über die Mauer schaut
      track.surface(s.x, s.y, bs);
      const BASE = Math.max(6.5, track.hAt(bs.seg, 0, (bs.lat > 0 ? 1 : -1) * track.width / 2) + 2);
      const cy = BASE + H / 2;
      add(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex }), 0, cy, 0.18).castShadow = false;
      add(new THREE.BoxGeometry(W + 0.5, H + 0.5, 0.3), dark, 0, cy, 0);                     // Rahmen und Rückwand
      add(new THREE.CylinderGeometry(0.5, 0.62, cy, 14), steel, 0, cy / 2, -0.75);           // Mast
      add(new THREE.BoxGeometry(1.4, 0.7, 0.8), steel, 0, cy - 0.4, -0.4);                   // Träger zum Mast
      add(new THREE.BoxGeometry(W + 0.5, 0.12, 1.0), steel, 0, BASE - 0.32, 0.65);           // Laufsteg
      add(new THREE.BoxGeometry(W + 0.5, 0.06, 0.06), steel, 0, BASE + 0.55, 1.12);          // Geländer
      for (let k = 0; k < 4; k++) {                                                          // Strahler
        const x = (k - 1.5) * (W / 4);
        add(new THREE.BoxGeometry(0.08, 0.08, 1.5), steel, x, BASE - 0.2, 1.4);
        add(new THREE.BoxGeometry(0.7, 0.2, 0.34), lampMat, x, BASE - 0.1, 2.15);
      }
      g.position.set(s.x, 0, -s.y);
      g.rotation.y = Math.atan2(-s.tx, s.ty);                                                // Vorderseite schaut der Fahrt entgegen
      world.add(g);
    });
  })();

  // --- Bäume (geben der Draufsicht Tiefe)
  (function () {
    const r = rng(42), list = [], tmp = { dist: 0, idx: 0 };
    const bb = track.bbox;
    let guard = 0;
    while (list.length < 190 && guard++ < 5000) {
      const x = bb.minX - 90 + r() * (bb.maxX - bb.minX + 180);
      const y = bb.minY - 90 + r() * (bb.maxY - bb.minY + 180);
      if (track.nearest(x, y, tmp).dist < track.width / 2 + 11) continue;
      if (track.loops.some(function (l) { return l.covers(x, y, 6); })) continue;                  // keine Bäume im Looping
      if (boardSpots.some(function (s) { return Math.hypot(s.x - x, s.y - y) < 16; })) continue;   // keine Bäume in den Werbetafeln
      list.push([x, y, 0.7 + r() * 0.8, r()]);
    }
    const geo = new THREE.ConeGeometry(2.6, 8, 7); geo.translate(0, 4, 0);
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ flatShading: true }), list.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    list.forEach(function (t, i) {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t[3] * 6.28);
      m.compose(new THREE.Vector3(t[0], 0, -t[1]), q, new THREE.Vector3(t[2], t[2], t[2]));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, col.setHSL(0.30 + t[3] * 0.06, 0.45, 0.20 + t[3] * 0.10));
    });
    mesh.castShadow = true;
    world.add(mesh);
  })();
  }
  buildWorld();

  // ------------------------------------------------------------------ Auto
  // Die Modelle stehen in js/cars.js. Die Karosserie hängt an body und sitzt auf Federn über den Rädern,
  // die Räder hängen an group (pivot lenkt, spin dreht sich).
  const carView = (function () {
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);
    const wheels = [];
    for (let i = 0; i < 4; i++) {                          // 0 VL, 1 VR, 2 HL, 3 HR
      const pivot = new THREE.Group();
      pivot.position.set(0, 0.33, (i % 2 ? 1 : -1) * DS.TRACK_HALF);
      group.add(pivot);
      wheels.push(pivot);
    }
    scene.add(group);
    const view = { group: group, body: body, wheels: wheels, spin: [], tail: null, r: 0.34 };
    const drop = function (parent) {
      while (parent.children.length) {
        const o = parent.children[0];
        o.traverse(function (n) {
          if (n.geometry) n.geometry.dispose();
          if (n.material) { if (n.material.map) n.material.map.dispose(); n.material.dispose(); }
        });
        parent.remove(o);
      }
    };
    view.set = function (i) {
      drop(body); wheels.forEach(drop);
      const made = DS.Cars.build(i);
      body.add(made.body);
      view.spin = wheels.map(function (p) { const w = made.wheel(); p.add(w); return w; });
      view.tail = made.tail; view.r = made.wheelR;
    };
    view.set(ui.carModel);
    return view;
  })();

  // ------------------------------------------------------------------ Reifenspuren
  const SK_MAX = 5000;
  const skid = (function () {
    const pos = new Float32Array(SK_MAX * 18), col = new Float32Array(SK_MAX * 24);
    const geo = new THREE.BufferGeometry();
    const aPos = new THREE.BufferAttribute(pos, 3), aCol = new THREE.BufferAttribute(col, 4);
    aPos.setUsage(THREE.DynamicDrawUsage); aCol.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', aPos); geo.setAttribute('color', aCol);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide
    }));
    mesh.frustumCulled = false;
    scene.add(mesh);
    const wheels = [0, 1, 2, 3].map(function () { return { on: false, has: false, x: 0, y: 0, z: 0, Lx: 0, Ly: 0, Rx: 0, Ry: 0 }; });
    let head = 0, dirty = false;
    const Y = 0.05;
    function quad(w, cLx, cLy, cRx, cRy, z, c, alpha) {
      const p = head * 18, q = head * 24;
      const zs = [w.z, z, z, w.z, z, w.z];               // die Spur liegt auf der Fahrbahn, auch auf Rampen und in der Steilwand
      const v = [w.Rx, w.Ry, cRx, cRy, cLx, cLy, w.Rx, w.Ry, cLx, cLy, w.Lx, w.Ly];
      for (let i = 0; i < 6; i++) {
        pos[p + i * 3] = v[i * 2]; pos[p + i * 3 + 1] = zs[i] + Y; pos[p + i * 3 + 2] = -v[i * 2 + 1];
        col[q + i * 4] = c[0]; col[q + i * 4 + 1] = c[1]; col[q + i * 4 + 2] = c[2]; col[q + i * 4 + 3] = alpha;
      }
      head = (head + 1) % SK_MAX; dirty = true;
    }
    return {
      mesh: mesh,
      update: function (i, x, y, z, intensity, c) {
        const w = wheels[i];
        if (intensity < 0.06) { w.on = false; return; }
        if (!w.on) { w.on = true; w.has = false; w.x = x; w.y = y; w.z = z; return; }
        const dx = x - w.x, dy = y - w.y, d = Math.hypot(dx, dy);
        if (d > 6) { w.has = false; w.x = x; w.y = y; w.z = z; return; }
        if (d < 0.3) return;
        const nx = -dy / d * 0.13, ny = dx / d * 0.13;
        if (!w.has) { w.Lx = w.x + nx; w.Ly = w.y + ny; w.Rx = w.x - nx; w.Ry = w.y - ny; w.has = true; }
        const cLx = x + nx, cLy = y + ny, cRx = x - nx, cRy = y - ny;
        quad(w, cLx, cLy, cRx, cRy, z, c, 0.18 + 0.5 * intensity);
        w.Lx = cLx; w.Ly = cLy; w.Rx = cRx; w.Ry = cRy; w.x = x; w.y = y; w.z = z;
      },
      flush: function () { if (dirty) { aPos.needsUpdate = true; aCol.needsUpdate = true; dirty = false; } },
      clear: function () { pos.fill(0); col.fill(0); head = 0; dirty = true; wheels.forEach(function (w) { w.on = false; }); },
      lift: function () { wheels.forEach(function (w) { w.on = false; }); }
    };
  })();

  // ------------------------------------------------------------------ Rauch und Staub
  function makeParticles(SM_MAX, opacity, cfg) {
    const mesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, cfg.seg, Math.max(4, cfg.seg - 4)),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: opacity, depthWrite: false }), SM_MAX);
    mesh.frustumCulled = false;
    const parts = [], m = new THREE.Matrix4(), col = new THREE.Color();
    for (let i = 0; i < SM_MAX; i++) {
      parts.push({ life: 1, max: 1, x: 0, y: 0, z: 0, vx: 0, vz: 0, size: 0 });
      mesh.setMatrixAt(i, m.makeScale(0, 0, 0));
      mesh.setColorAt(i, col.setRGB(1, 1, 1));
    }
    scene.add(mesh);
    const r = rng(7);
    let next = 0, sizeMul = 1;
    return {
      setScale: function (v) { sizeMul = v; },
      emit: function (x, y, vx, vy, c, z) {
        const p = parts[next];
        p.life = 0; p.max = cfg.life * (1 + r() * 0.85); p.size = cfg.size * (1 + r());
        p.x = x + (r() - 0.5) * 0.4; p.z = -y + (r() - 0.5) * 0.4; p.y = 0.3 + (z || 0);
        p.vx = vx * 0.15 + (r() - 0.5) * cfg.spread; p.vz = -vy * 0.15 + (r() - 0.5) * cfg.spread;
        mesh.setColorAt(next, col.setRGB(c[0], c[1], c[2]));
        mesh.instanceColor.needsUpdate = true;
        next = (next + 1) % SM_MAX;
      },
      update: function (dt) {
        for (let i = 0; i < SM_MAX; i++) {
          const p = parts[i];
          if (p.life >= p.max) continue;
          p.life += dt;
          const t = p.life / p.max;
          if (t >= 1) { mesh.setMatrixAt(i, m.makeScale(0, 0, 0)); continue; }
          p.x += p.vx * dt; p.z += p.vz * dt; p.y += cfg.rise * dt;
          const s = p.size * sizeMul * (0.5 + cfg.grow * t) * (t > 0.6 ? (1 - t) / 0.4 : 1);
          m.makeScale(s, s, s); m.setPosition(p.x, p.y, p.z);
          mesh.setMatrixAt(i, m);
        }
        mesh.instanceMatrix.needsUpdate = true;
      },
      clear: function () { parts.forEach(function (p) { p.life = p.max; }); for (let i = 0; i < SM_MAX; i++) mesh.setMatrixAt(i, m.makeScale(0, 0, 0)); }
    };
  }
  const splash = makeParticles(70, 0.55, { seg: 8, life: 0.55, size: 0.32, grow: 1.6, rise: 5, spread: 7 });
  const smoke = makeParticles(260, 0.14, { seg: 14, life: 0.7, size: 0.5, grow: 2.2, rise: 1.6, spread: 1.5 });
  const sparks = makeParticles(200, 0.9, { seg: 6, life: 0.22, size: 0.13, grow: 0.4, rise: 3, spread: 5 });

  // ------------------------------------------------------------------ Kamera
  const cam = { x: 0, y: 0, z: 0, h: 0, ppm: 10, yaw: 0, pull: 0, snap: true };
  // Lage der Kamera von hinten: Ort, Blickpunkt, oben. mix baut den Sprung beim Wechsel in den Looping und heraus ab.
  const camP = new THREE.Vector3(), camT = new THREE.Vector3(), camU = new THREE.Vector3(0, 1, 0);
  const camMix = { p: new THREE.Vector3(), t: new THREE.Vector3(), u: new THREE.Vector3(), last: new THREE.Vector3(), w: 0, loop: false };
  const camA = {}, camB = {};
  let stageW = 1, stageH = 1;

  function resize() {
    stageW = Math.max(1, stage.clientWidth); stageH = Math.max(1, stage.clientHeight);
    renderer.setSize(stageW, stageH, false);
    camera.aspect = stageW / stageH;
    cam.snap = true;
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
  window.addEventListener('resize', resize);

  function shadowBox(x, y, R) {
    const D = 300;
    sun.target.position.set(x, 0, -y);
    sun.position.set(x + SUN_DIR.x * D, SUN_DIR.y * D, -y + SUN_DIR.z * D);
    const sc = sun.shadow.camera;
    sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 1; sc.far = D * 2.2;
    sc.updateProjectionMatrix();
  }

  /* Kamera von hinten (3rd Person): sitzt hinter und über dem Auto und schaut nach vorn */
  const SKY = new THREE.Color(0xa7c8ea), GRASS_BG = new THREE.Color(0x47763a);
  const chaseFog = new THREE.Fog(0xa7c8ea, 140, 1100);
  const wrapA = function (a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

  function updateChaseCamera(dt) {
    // Blickrichtung zwischen Nase und Fahrtrichtung: im Drift sieht man das Auto schräg von hinten
    const reversing = (ui.mode === 'arcade' ? car.s : car.u) < -0.5;
    const L = car.loop, snap = cam.snap;
    let dir = L ? L.def.heading : car.psi;
    if (!L && !reversing && car.speed > 2) dir += wrapA(Math.atan2(car.vy, car.vx) - car.psi) * 0.7 * clamp((car.speed - 2) / 6, 0, 1);
    const sp = clamp(car.speed / 50, 0, 1);
    if (cam.snap) { cam.yaw = dir; cam.pull = sp; cam.z = car.z; cam.snap = false; }
    else {
      cam.yaw += wrapA(dir - cam.yaw) * (1 - Math.exp(-dt * 5.5));
      cam.z += (car.z - cam.z) * (1 - Math.exp(-dt * 6));          // Höhe folgt dem Auto leicht verzögert
      cam.pull += (sp - cam.pull) * (1 - Math.exp(-dt * 2.5));
    }
    // bei Tempo rückt die Kamera etwas ab und der Blickwinkel wird weiter
    const dist = clamp(ui.zoom * 0.17, 4.5, 18) * (1 + 0.22 * cam.pull);
    const cx = Math.cos(cam.yaw), cy = Math.sin(cam.yaw);
    if (L) {
      // Im Looping fährt die Kamera auf dem Band hinter dem Auto her und steht wie das Auto auf der Fahrbahn:
      // oben hängt sie kopfüber, der Horizont dreht sich einmal rundherum
      const d = L.def, back = Math.min(dist, 11), hgt = 0.6 + back * 0.34;
      d.at(L.u - back, camA); d.at(L.u, camB);
      camP.set(camA.x + d.lx * L.n + camA.Nx * hgt, camA.z + camA.Nz * hgt, -(camA.y + d.ly * L.n + camA.Ny * hgt));
      camT.set(camB.x + d.lx * L.n + camB.Nx + camB.Fx * 3, camB.z + camB.Nz + camB.Fz * 3, -(camB.y + d.ly * L.n + camB.Ny + camB.Fy * 3));
      camU.set(camA.Nx + camB.Nx, camA.Nz + camB.Nz, -(camA.Ny + camB.Ny)).normalize();
    } else {
      const kx = car.x - cx * dist, ky = car.y - cy * dist;
      let kh = cam.z + 0.6 + dist * 0.34;
      if (track.hasHeight) {                                       // nicht in die Steilwand oder eine Rampe eintauchen
        track.surface(kx, ky, camSurf, car.z);
        if (Math.abs(camSurf.lat) <= WALL + 0.5) kh = Math.max(kh, camSurf.h + 1.5);
      }
      camP.set(kx, kh, -ky);
      camT.set(car.x + cx * dist * 0.55, 1.0 + 0.5 * (car.z + cam.z), -(car.y + cy * dist * 0.55));
      camU.set(0, 1, 0);
    }
    if (snap) camMix.w = 0;
    else if (!!L !== camMix.loop) {
      camMix.p.copy(camera.position).sub(camP); camMix.t.copy(camMix.last).sub(camT); camMix.u.copy(camera.up).sub(camU);
      camMix.w = 1;
    }
    camMix.loop = !!L;
    if (camMix.w > 0) {
      camMix.w = Math.max(0, camMix.w - dt / 0.45);
      const w = camMix.w * camMix.w * (3 - 2 * camMix.w);
      camP.addScaledVector(camMix.p, w); camT.addScaledVector(camMix.t, w); camU.addScaledVector(camMix.u, w).normalize();
    }
    camMix.last.copy(camT);
    camera.up.copy(camU); camera.position.copy(camP); camera.lookAt(camT);
    camera.fov = 58 + 12 * cam.pull;
    camera.near = 0.8; camera.far = 1600;
    camera.updateProjectionMatrix();
    if (scene.fog !== chaseFog) { scene.fog = chaseFog; scene.background = SKY; smoke.setScale(0.5); }    // Rauch kleiner, sonst verdeckt er das Auto
    shadowBox(car.x + cx * 45, car.y + cy * 45, 85);
  }

  function updateCamera(dt) {
    if (loopMats.length) {                                         // von oben gesehen verdeckt der Looping das Auto
      const see = car.loop && ui.cam !== 'chase' ? 0.3 : 1;
      for (let i = 0; i < loopMats.length; i++) loopMats[i].opacity += (see - loopMats[i].opacity) * Math.min(1, dt * 8);
    }
    if (spanMats.length) {                                         // ebenso die Brücke über dem Auto
      const c = track.crossings[0];
      const see = ui.cam !== 'chase' && car.z < c.h - 4 && Math.hypot(car.x - c.x, car.y - c.y) < 42 ? 0.25 : 1;
      for (let i = 0; i < spanMats.length; i++) spanMats[i].opacity += (see - spanMats[i].opacity) * Math.min(1, dt * 8);
    }
    if (ui.cam === 'chase') { updateChaseCamera(dt); return; }
    if (scene.fog) { scene.fog = null; scene.background = GRASS_BG; camera.up.set(0, 0, -1); camera.fov = FOV; smoke.setScale(1); }
    let tx, ty, ppm;
    if (ui.cam === 'overview') {
      const bb = track.bbox;
      tx = (bb.minX + bb.maxX) / 2; ty = (bb.minY + bb.maxY) / 2;
      ppm = Math.min(stageW / (bb.maxX - bb.minX + 50), stageH / (bb.maxY - bb.minY + 50));
    } else {
      // Alles skaliert mit der Fenstergrösse: grösseres Fenster = grössere Darstellung
      const viewM = ui.zoom * (1 + 0.35 * clamp(car.speed / 45, 0, 1));
      ppm = Math.sqrt(stageW * stageH) / viewM;
      tx = car.x + clamp(car.vx * 0.5, -0.27 * stageW / ppm, 0.27 * stageW / ppm);
      ty = car.y + clamp(car.vy * 0.5, -0.27 * stageH / ppm, 0.27 * stageH / ppm);
    }
    // auf Strecken mit echten Höhen steigt die Kamera mit dem Auto, sonst käme es ihr zu nah
    const th = track.high && ui.cam !== 'overview' ? car.z : 0;
    if (cam.snap) { cam.x = tx; cam.y = ty; cam.ppm = ppm; cam.h = th; cam.snap = false; }
    else {
      const k = 1 - Math.exp(-dt * 5), kz = 1 - Math.exp(-dt * 2.5);
      cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; cam.h += (th - cam.h) * k;
      cam.ppm *= Math.pow(ppm / cam.ppm, kz);
    }
    const visH = stageH / cam.ppm, visW = stageW / cam.ppm;
    const H = visH / (2 * Math.tan(FOV * Math.PI / 360));
    camera.position.set(cam.x, H + cam.h, -cam.y);
    camera.lookAt(cam.x, cam.h, -cam.y);
    camera.near = H * 0.4; camera.far = H * 2.5 + cam.h;
    camera.updateProjectionMatrix();
    shadowBox(cam.x, cam.y, 0.62 * Math.max(visW, visH) + 15);
  }

  // ------------------------------------------------------------------ Eingabe
  const keys = {};
  const DRIVE_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'];
  window.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (DRIVE_KEYS.indexOf(e.code) >= 0) {
      keys[e.code] = true; e.preventDefault();
      if (document.activeElement && document.activeElement.blur && document.activeElement !== document.body) document.activeElement.blur();
      return;
    }
    if (e.target && (e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.code === 'KeyR') resetCar();
    else if (e.code === 'KeyT') setTrack(ui.track + 1);
    else if (e.code === 'KeyC') toggleCam();
    else if (e.code === 'KeyH') togglePanel();
    else if (e.code === 'KeyM') toggleSound();
  });
  window.addEventListener('keyup', function (e) { keys[e.code] = false; });
  window.addEventListener('blur', function () { for (const k in keys) keys[k] = false; });

  const pad = { prev: [], name: null, lastRumble: 0, lastUnlock: 0 };
  function getPad() {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    let best = null;
    for (let i = 0; i < list.length; i++) {
      const g = list[i];
      if (g && g.connected && (!best || (g.mapping === 'standard' && best.mapping !== 'standard'))) best = g;
    }
    return best;
  }

  function readInput(now) {
    let steer = 0, thr = 0, brk = 0, hb = false;
    if (keys.ArrowLeft || keys.KeyA) steer -= 1;
    if (keys.ArrowRight || keys.KeyD) steer += 1;
    if (keys.ArrowUp || keys.KeyW) thr = 1;
    if (keys.ArrowDown || keys.KeyS) brk = 1;
    if (keys.Space) hb = true;

    const g = getPad();
    if (g) {
      const b = function (i) { return g.buttons[i] ? (g.buttons[i].value || (g.buttons[i].pressed ? 1 : 0)) : 0; };
      let sx = g.axes[0] || 0;
      const dz = 0.08;
      sx = Math.abs(sx) < dz ? 0 : (sx - Math.sign(sx) * dz) / (1 - dz);
      sx = (1 - P.expo) * sx + P.expo * sx * sx * sx;
      if (b(14) > 0.5) sx = -1;
      if (b(15) > 0.5) sx = 1;
      if (Math.abs(sx) > Math.abs(steer)) steer = sx;
      thr = Math.max(thr, b(7)); brk = Math.max(brk, b(6));
      hb = hb || b(0) > 0.5 || b(5) > 0.5;
      const edge = function (i) { const d = b(i) > 0.5, was = !!pad.prev[i]; pad.prev[i] = d; return d && !was; };
      // Ton braucht eine Freigabe durch den Browser; manche lassen dafür auch eine Controller-Taste gelten
      if (soundLabel === 'locked' && now - pad.lastUnlock > 1500 && (b(0) > 0.5 || b(7) > 0.5 || b(6) > 0.5)) {
        pad.lastUnlock = now; DS.Audio.unlock();
      }
      if (edge(3)) toggleCam();
      if (edge(9)) resetCar();
      if (edge(8)) setTrack(ui.track + 1);

      if (ui.rumble && g.vibrationActuator && g.vibrationActuator.playEffect && now - pad.lastRumble > 90) {
        const s = Math.max(car.slideR, car.slideF * 0.7) * clamp(car.speed / 8, 0, 1);
        const hit = clamp(wallHit / 8, 0, 1);            // Schlag an der Leitplanke
        if (s > 0.12 || hit > 0.1) {
          pad.lastRumble = now;
          try {
            const pr = g.vibrationActuator.playEffect('dual-rumble', { duration: 110, weakMagnitude: clamp(Math.max(s * 0.7, hit), 0, 1), strongMagnitude: clamp(Math.max(s * 0.35, hit), 0, 1) });
            if (pr && pr.catch) pr.catch(function () {});
          } catch (e) { /* Vibration nicht unterstützt */ }
        }
      }
    }
    const name = g ? (g.id || 'Controller').split('(')[0].trim() : null;
    if (name !== pad.name) {
      pad.name = name;
      const el = $('padStatus');
      el.textContent = name ? 'Controller verbunden: ' + name : 'Kein Controller erkannt – eine Taste am Controller drücken';
      el.classList.toggle('off', !name);
    }
    input.steer = clamp(steer, -1, 1); input.throttle = clamp(thr, 0, 1);
    input.brake = clamp(brk, 0, 1); input.handbrake = hb;
  }
  window.addEventListener('gamepadconnected', function () { pad.name = undefined; });
  window.addEventListener('gamepaddisconnected', function () { pad.name = undefined; });

  // ------------------------------------------------------------------ Aktionen
  function placeCar(i) {
    Object.assign(car, DS.Physics.createCar(), DS.Arcade.createCar(), { z: 0, vz: 0, gz: 0, air: false, squash: 0, airSteer: 0, loop: null, fell: false, offIdx: 0, wide: false, kick: 0 });
    car.x = track.px[i]; car.y = track.py[i];
    if (track.hasHeight) car.z = track.hAt(i, 0, 0);                       // auch auf der oberen Ebene auf der Fahrbahn
    car.psi = Math.atan2(track.ty[i], track.tx[i]);
    car.theta = car.psi;
    skid.lift(); cam.snap = true;
  }
  function resetCar() {
    placeCar(4);
    lap.running = false; lap.time = 0; lap.mid = false; lap.prevIdx = 4;
  }
  let flashT = 0;
  function flash(text) {                         // kurze Meldung oben im Bild
    const el = $('hudMsg');
    el.textContent = text; el.classList.add('on');
    clearTimeout(flashT);
    flashT = setTimeout(function () { el.classList.remove('on'); }, 2400);
  }
  function updateTrackButton() { $('btnTrack').textContent = 'Strecke: ' + track.name; }
  function setTrack(i) {
    const n = DS.TRACKS.length;
    i = ((i % n) + n) % n;
    if (i === ui.track) return;
    bests[ui.track] = lap.best;
    ui.track = i;
    track = DS.buildTrack(i, TRACK_WIDTH, 1.5);
    buildWorld(); buildMini();
    skid.clear(); smoke.clear(); sparks.clear(); splash.clear();
    lap.best = bests[i] || null; lap.last = null;
    resetCar();
    updateTrackButton(); save();
    flash(track.name);
  }
  function toggleCam() {
    ui.cam = CAMS[(CAMS.indexOf(ui.cam) + 1) % CAMS.length];
    $('btnCam').textContent = 'Kamera: ' + CAM_LABEL[ui.cam];
    cam.snap = true;
    save();
  }
  let soundLabel = '';
  function toggleSound() {
    ui.sound = !ui.sound;
    DS.Audio.setEnabled(ui.sound, true);
    save();
  }
  function updateSoundButton() {
    const st = DS.Audio.state();
    if (st === soundLabel) return;
    soundLabel = st;
    const b = $('btnSound');
    b.textContent = st === 'on' ? 'Ton: an' : (st === 'off' ? 'Ton: aus' : 'Ton: klicken zum Starten');
    b.classList.toggle('attn', st === 'locked');
  }
  function togglePanel() {
    ui.panelHidden = !ui.panelHidden;
    document.body.classList.toggle('panel-hidden', ui.panelHidden);
    save(); resize();
  }

  // ------------------------------------------------------------------ Einstellungs-Panel
  const rows = { arcade: {}, sim: {} };
  function fmt(it, v) { return Number(v).toFixed(it.dec) + (it.unit ? '\u2009' + it.unit : ''); }
  function paramChanged() { P = derive(); save(); }

  function setCar(i) {
    ui.carModel = i >= 0 && i < DS.Cars.list.length ? i : 0;
    carView.set(ui.carModel);
    $('carSel').value = ui.carModel;
    save();
  }

  function buildPanel() {
    const host = $('groups');
    MODE_KEYS.forEach(function (mode) {
    const box = document.createElement('div'); box.id = 'groups_' + mode; host.appendChild(box);
    DS.MODES[mode].groups.forEach(function (grp) {
      const det = document.createElement('details'); det.open = true;
      const sum = document.createElement('summary'); sum.textContent = grp.title; det.appendChild(sum);
      grp.items.forEach(function (it) {
        const row = document.createElement('div'); row.className = 'prow';
        const head = document.createElement('div'); head.className = 'prow-head';
        const label = document.createElement('label'); label.textContent = it.label; label.htmlFor = 'p_' + mode + '_' + it.key;
        const out = document.createElement('output');
        head.appendChild(label); head.appendChild(out);
        const inp = document.createElement('input');
        inp.type = 'range'; inp.id = 'p_' + mode + '_' + it.key; inp.min = it.min; inp.max = it.max; inp.step = it.step;
        const hint = document.createElement('div'); hint.className = 'hint'; hint.textContent = it.hint;
        row.appendChild(head); row.appendChild(inp); row.appendChild(hint);
        det.appendChild(row);
        inp.addEventListener('input', function () {
          paramsBy[mode][it.key] = parseFloat(inp.value);
          out.textContent = fmt(it, paramsBy[mode][it.key]);
          presetBy[mode] = -1; $('preset').value = '-1';
          paramChanged();
        });
        rows[mode][it.key] = { it: it, inp: inp, out: out };
      });
      box.appendChild(det);
    });
    });

    const sel = $('preset');
    Array.prototype.forEach.call($('modeSeg').querySelectorAll('button'), function (b) {
      b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); b.blur(); });
    });
    sel.addEventListener('change', function () {
      const i = parseInt(sel.value, 10);
      if (i >= 0) applyPreset(i);
      sel.blur();
    });
    $('btnDefaults').addEventListener('click', function () { applyPreset(0); });
    $('btnCopy').addEventListener('click', copyParams);
    $('btnReset').addEventListener('click', resetCar);
    $('btnCam').addEventListener('click', toggleCam);
    $('btnTrack').addEventListener('click', function () { setTrack(ui.track + 1); $('btnTrack').blur(); });
    updateTrackButton();
    $('btnPanel').addEventListener('click', togglePanel);
    $('btnClearMarks').addEventListener('click', function () { skid.clear(); smoke.clear(); sparks.clear(); });

    const zoom = $('zoom');
    zoom.value = ui.zoom; $('zoomOut').textContent = ui.zoom + '\u2009m';
    zoom.addEventListener('input', function () { ui.zoom = parseFloat(zoom.value); $('zoomOut').textContent = ui.zoom + '\u2009m'; save(); });
    $('rumble').checked = ui.rumble;
    $('rumble').addEventListener('change', function () { ui.rumble = $('rumble').checked; save(); });
    const vol = $('volume');
    vol.value = ui.volume; $('volumeOut').textContent = ui.volume + '\u2009%';
    vol.addEventListener('input', function () {
      ui.volume = parseFloat(vol.value); $('volumeOut').textContent = ui.volume + '\u2009%';
      DS.Audio.setVolume(ui.volume / 100); save();
    });
    $('btnSound').addEventListener('click', toggleSound);
    DS.Audio.setVolume(ui.volume / 100);
    DS.Audio.setEnabled(ui.sound);
    const carSel = $('carSel');
    DS.Cars.list.forEach(function (c, i) {
      const o = document.createElement('option'); o.value = i; o.textContent = c.name; carSel.appendChild(o);
    });
    carSel.value = ui.carModel;
    carSel.addEventListener('change', function () { setCar(parseInt(carSel.value, 10)); carSel.blur(); });
    $('marks').checked = ui.marks;
    $('marks').addEventListener('change', function () { ui.marks = $('marks').checked; if (!ui.marks) { skid.clear(); smoke.clear(); } save(); });

    document.body.classList.toggle('panel-hidden', ui.panelHidden);
    $('btnCam').textContent = 'Kamera: ' + CAM_LABEL[ui.cam];
    syncPanel();
  }
  function syncPanel() {
    const rs = rows[ui.mode];
    for (const k in rs) { rs[k].inp.value = params[k]; rs[k].out.textContent = fmt(rs[k].it, params[k]); }
    MODE_KEYS.forEach(function (m) {
      $('groups_' + m).style.display = m === ui.mode ? '' : 'none';
      document.body.classList.toggle('mode-' + m, m === ui.mode);
    });
    Array.prototype.forEach.call($('modeSeg').querySelectorAll('button'), function (b) {
      b.classList.toggle('active', b.getAttribute('data-mode') === ui.mode);
    });
    const sel = $('preset');
    sel.textContent = '';
    const custom = document.createElement('option'); custom.value = '-1'; custom.textContent = 'Eigene Einstellung';
    sel.appendChild(custom);
    DS.MODES[ui.mode].presets.forEach(function (p, i) {
      const o = document.createElement('option'); o.value = String(i); o.textContent = p.name; sel.appendChild(o);
    });
    sel.value = String(presetBy[ui.mode]);
  }
  function applyPreset(i) {
    Object.assign(params, DS.defaults(ui.mode), DS.MODES[ui.mode].presets[i].set);
    presetBy[ui.mode] = i; syncPanel(); paramChanged();
  }
  function setMode(mode) {
    if (mode === ui.mode || MODE_KEYS.indexOf(mode) < 0) return;
    ui.mode = mode; params = paramsBy[mode];
    if (car.loop) loopLoad();                    // im Looping gilt die Lage auf dem abgerollten Band
    if (mode === 'arcade') DS.Arcade.sync(car);
    if (car.loop) { loopStore(); loopPose(); }
    P = derive(); syncPanel(); save();
  }
  function copyParams() {
    const text = JSON.stringify({ modus: DS.MODES[ui.mode].label, werte: params }, null, 2);
    const done = function () { const b = $('btnCopy'); b.textContent = 'Kopiert'; setTimeout(function () { b.textContent = 'Werte kopieren'; }, 1400); };
    const fallback = function () {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { /* nicht möglich */ }
      ta.remove();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  }

  // ------------------------------------------------------------------ HUD
  const hud = {
    speed: $('hudSpeed'), lat: $('hudLat'), beta: $('hudBeta'), drift: $('hudDrift'),
    lap: $('hudLap'), best: $('hudBest'), gF: $('gripF'), gR: $('gripR'),
    thr: $('barThr'), brk: $('barBrk'), steer: $('barSteer'), charge: $('barCharge'), boost: $('barBoost'),
    g: $('gmeter'), mini: $('minimap'), latS: 0, longS: 0, betaS: 0
  };
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  hud.g.width = hud.g.height = 116 * dpr;
  hud.mini.width = 210 * dpr; hud.mini.height = 140 * dpr;
  const speedText = document.createTextNode('0');
  hud.speed.replaceChild(speedText, hud.speed.firstChild);

  const miniBg = document.createElement('canvas');
  let mini = null;
  function buildMini() {
  mini = (function () {
    const W = hud.mini.width, H = hud.mini.height, bb = track.bbox, padPx = 10 * dpr;
    const s = Math.min((W - 2 * padPx) / (bb.maxX - bb.minX), (H - 2 * padPx) / (bb.maxY - bb.minY));
    const ox = (W - s * (bb.maxX - bb.minX)) / 2, oy = (H - s * (bb.maxY - bb.minY)) / 2;
    const X = function (x) { return ox + (x - bb.minX) * s; };
    const Y = function (y) { return H - oy - (y - bb.minY) * s; };
    miniBg.width = W; miniBg.height = H;
    const g = miniBg.getContext('2d');
    g.lineJoin = 'round'; g.beginPath();
    for (let i = 0; i < track.N; i++) { if (i) g.lineTo(X(track.px[i]), Y(track.py[i])); else g.moveTo(X(track.px[i]), Y(track.py[i])); }
    g.closePath();
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = Math.max(3, track.width * s); g.stroke();
    g.strokeStyle = '#30353c'; g.lineWidth = Math.max(1.5, track.width * s - 2 * dpr); g.stroke();
    // Steilwand heller, Sprünge blau
    const mark = function (test, color) {
      g.strokeStyle = color; g.lineCap = 'butt';
      for (let i = 0; i < track.N; i++) {
        if (!test(i)) continue;
        const k = (i + 1) % track.N;
        g.beginPath(); g.moveTo(X(track.px[i]), Y(track.py[i])); g.lineTo(X(track.px[k]), Y(track.py[k])); g.stroke();
      }
    };
    mark(function (i) { return Math.abs(track.bank[i]) > 0.5; }, '#7a8492');
    mark(function (i) { return track.gap[i] === 1; }, '#3d9bff');
    mark(function (i) { return track.loopAt[i] > 0; }, '#ffb400');
    mark(function (i) { return track.span[i] === 1; }, '#565d68');           // Brücke: liegt über der Strasse
    g.fillStyle = '#fff'; g.fillRect(X(track.px[0]) - dpr, Y(track.py[0]) - 4 * dpr, 2 * dpr, 8 * dpr);
    return { X: X, Y: Y };
  })();
  }
  buildMini();

  function fmtTime(t) {
    const m = Math.floor(t / 60), s = t - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2);
  }

  function updateHud(dt) {
    const k = 1 - Math.exp(-dt * 10);
    hud.latS += (car.latG - hud.latS) * k;
    hud.longS += (car.longG - hud.longS) * k;
    hud.betaS += (car.beta - hud.betaS) * k;
    speedText.nodeValue = String(Math.round(car.speed * 3.6));
    hud.lat.textContent = Math.abs(hud.latS).toFixed(2);
    const betaDeg = Math.abs(hud.betaS) * 180 / Math.PI;
    hud.beta.textContent = Math.round(betaDeg) + '°';
    hud.drift.classList.toggle('on', ui.mode === 'sim' ? (car.speed > 5 && betaDeg > 8 && car.sR > 0.9) : car.drift);

    const bar = function (el, s) {
      el.style.width = clamp(s / 2.5, 0, 1) * 100 + '%';
      el.style.background = s < 0.8 ? 'var(--good)' : (s < 1 ? 'var(--warn)' : 'var(--bad)');
    };
    if (ui.mode === 'sim') { bar(hud.gF, car.sF); bar(hud.gR, car.sR); }
    else {
      hud.charge.style.width = clamp(car.charge / (3 * P.boostCharge), 0, 1) * 100 + '%';
      hud.charge.style.background = LEVEL_CSS[car.drift ? car.level : 0];
      hud.boost.style.width = (car.boostT > 0 ? clamp(car.boostT / car.boostMax, 0, 1) * 100 : 0) + '%';
      hud.boost.style.background = LEVEL_CSS[car.boostLevel || 1];
    }
    hud.thr.style.width = input.throttle * 100 + '%';
    hud.brk.style.width = input.brake * 100 + '%';
    hud.steer.style.left = (50 + input.steer * 46) + '%';

    hud.lap.textContent = fmtTime(lap.time);
    hud.best.textContent = 'Beste Runde ' + (lap.best ? fmtTime(lap.best) : '–') + (lap.last ? ' · Letzte ' + fmtTime(lap.last) : '');

    // G-Kreis: Ring = Haftgrenze, Punkt = aktuelle Beschleunigung
    const g = hud.g.getContext('2d'), S = hud.g.width, c = S / 2;
    const ring = ui.mode === 'sim' ? params.grip : (P.autoDrift ? params.driftG : 0);
    const scale = (c - 6 * dpr) / (ring > 0 ? Math.max(1.3, ring * 1.35) : 4);
    g.clearRect(0, 0, S, S);
    g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = dpr;
    g.beginPath(); g.moveTo(c, 4 * dpr); g.lineTo(c, S - 4 * dpr); g.moveTo(4 * dpr, c); g.lineTo(S - 4 * dpr, c); g.stroke();
    g.strokeStyle = '#ffb400'; g.lineWidth = 1.5 * dpr;
    if (ring > 0) { g.beginPath(); g.arc(c, c, ring * scale, 0, Math.PI * 2); g.stroke(); }
    g.fillStyle = car.slideR > 0.2 || car.slideF > 0.2 ? '#ff4d3d' : '#ffffff';
    const lim = c - 5 * dpr;
    g.beginPath(); g.arc(c - clamp(hud.latS * scale, -lim, lim), c - clamp(hud.longS * scale, -lim, lim), 4.5 * dpr, 0, Math.PI * 2); g.fill();

    // Übersichtskarte
    const m = hud.mini.getContext('2d');
    m.clearRect(0, 0, hud.mini.width, hud.mini.height);
    m.drawImage(miniBg, 0, 0);
    m.fillStyle = '#ffb400';
    m.beginPath(); m.arc(mini.X(car.x), mini.Y(car.y), 4 * dpr, 0, Math.PI * 2); m.fill();
  }

  // ------------------------------------------------------------------ Simulation pro Bild
  const near = { dist: 0, idx: 0 };
  const WX = [0, 0, 0, 0], WY = [0, 0, 0, 0], WZ = [0, 0, 0, 0], WON = [true, true, true, true];
  const C_ASPHALT = [0.04, 0.04, 0.04], C_GRASS = [0.2, 0.14, 0.07];
  const S_ASPHALT = [0.95, 0.95, 0.95], S_GRASS = [0.62, 0.52, 0.36];
  const LEVEL_CSS = ['#8d96a3', '#3d9bff', '#ff9a1f', '#c56bff'];
  const LEVEL_RGB = [[1, 1, 1], [0.3, 0.65, 1], [1, 0.6, 0.12], [0.8, 0.42, 1]];
  let smokeAcc = 0, sparkAcc = 0;

  function wheelPositions() {
    if (car.loop) {                                // im Looping liegen die Räder auf dem Band
      const L = car.loop, d = L.def, c = Math.cos(L.psi), s = Math.sin(L.psi);
      for (let i = 0; i < 4; i++) {
        const lx = i < 2 ? P.a : -P.b, ly = i % 2 ? -DS.TRACK_HALF : DS.TRACK_HALF, n = L.n + lx * s + ly * c;
        d.at(L.u + lx * c - ly * s, LW);
        WX[i] = LW.x + d.lx * n; WY[i] = LW.y + d.ly * n; WZ[i] = LW.z; WON[i] = true;
      }
      return;
    }
    const cos = Math.cos(car.psi), sin = Math.sin(car.psi), h = DS.TRACK_HALF;
    for (let i = 0; i < 4; i++) {
      const lx = i < 2 ? P.a : -P.b, ly = i % 2 ? -h : h;
      WX[i] = car.x + lx * cos - ly * sin; WY[i] = car.y + lx * sin + ly * cos;
      if (track.hasHeight) {
        track.surface(WX[i], WY[i], surfW, car.z);
        WON[i] = Math.abs(surfW.lat) <= track.width / 2;
        WZ[i] = car.air || surfW.gap ? car.z : surfW.h;      // über der Lücke hängt das Rad in der Luft
      } else {
        WON[i] = track.nearest(WX[i], WY[i], near).dist <= track.width / 2;
        WZ[i] = 0;
      }
    }
  }

  // ------------------------------------------------------------------ Höhe: Rampen, Flug, Steilwand
  const G_AIR = 9.81 * 2;                        // Fallbeschleunigung im Flug: kurze, knackige Sprünge
  const AIR_STEER_SIM = 15 * Math.PI / 180;       // Lenkung im Flug im Simulationsmodus (Arcade: Regler)
  const surf = { h: 0, gap: false, gl: 0, b: 0, lx: 0, ly: 0, seg: 0, lat: 0 };
  const surfW = Object.assign({}, surf), camSurf = Object.assign({}, surf);
  const C_SPLASH = [0.78, 0.9, 1], C_DUST = [0.85, 0.85, 0.82];

  /* Im Flug: keine Lenkung, kein Antrieb, das Auto behält Tempo und Richtung */
  function flyStep(dt) {
    // Lenkung wie bei einem Flugzeug: der Stick dreht Nase und Flugrichtung, das Tempo bleibt
    car.airSteer += (input.steer - car.airSteer) * Math.min(1, 6 * dt);
    const d = -car.airSteer * (ui.mode === 'arcade' ? P.airSteer : AIR_STEER_SIM) * dt;
    if (d !== 0) {
      const cs = Math.cos(d), sn = Math.sin(d), vx = car.vx;
      car.vx = vx * cs - car.vy * sn; car.vy = vx * sn + car.vy * cs;
      car.psi += d; car.theta += d;
    }
    car.delta += (-car.airSteer * 0.45 - car.delta) * Math.min(1, 12 * dt);
    car.x += car.vx * dt; car.y += car.vy * dt;
    if (ui.mode === 'sim') car.psi += car.r * dt;
    car.slideF = 0; car.slideR = 0; car.latG = 0; car.longG = 0;
  }

  /* Sprung zu kurz: zurück vor die Rampe */
  function respawn(seg) {
    const N = track.N, lp = track.loopAt[seg];
    if (lp) {                                      // aus dem Looping gefallen: mit Anlauf davor wieder aufsetzen
      for (let n = 0; n < 16; n++) splash.emit(car.x, car.y, car.vx * 0.4, car.vy * 0.4, C_DUST, 0.1);
      DS.Audio.hit(10);
      wallHit = Math.max(wallHit, 8);
      placeCar((track.loops[lp - 1].i0 - Math.round(LOOP_BACK / track.ds) + N) % N);
      flash('Zu langsam für den Looping – mehr Tempo!');
      return;
    }
    let j = track.jumps[0], bestD = Infinity;
    track.jumps.forEach(function (q) {
      const d = Math.min((seg - q.lip + N) % N, (q.lip - seg + N) % N);
      if (d < bestD) { bestD = d; j = q; }
    });
    for (let n = 0; n < 26; n++) splash.emit(car.x, car.y, car.vx * 0.4, car.vy * 0.4, C_SPLASH, 0.1);
    DS.Audio.hit(10);
    wallHit = Math.max(wallHit, 8);
    placeCar((j.start - Math.round(70 / track.ds) + N) % N);
    flash('Zu kurz gesprungen – mehr Tempo!');
  }

  /* Absatz nach oben, etwa die Kante eines Kickers von hinten angefahren: Er hält das Auto auf wie eine Mauer.
   * Das Auto bleibt, wo es vor dem Schritt war, und verliert das Tempo gegen den Absatz. */
  let stepX = 0, stepY = 0;
  function blockStep(tX, tY) {
    const arcade = ui.mode === 'arcade';
    car.x = stepX; car.y = stepY;
    let vx = arcade ? Math.cos(car.theta) * car.s : car.vx;
    let vy = arcade ? Math.sin(car.theta) * car.s : car.vy;
    const vt = vx * tX + vy * tY, vn = Math.abs(vt);
    vx -= 1.15 * vt * tX; vy -= 1.15 * vt * tY;           // Anteil gegen den Absatz weg, leichter Abpraller
    car.vx = vx; car.vy = vy;
    if (arcade) {
      const sp = Math.hypot(vx, vy), fwd = vx * Math.cos(car.psi) + vy * Math.sin(car.psi) >= 0;
      car.s = fwd ? sp : -sp;
      if (sp > 0.2) car.theta = fwd ? Math.atan2(vy, vx) : Math.atan2(-vy, -vx);
    }
    if (vn > wallHit) wallHit = vn;
    DS.Audio.hit(vn);
  }

  /* Im Flug neben der Strecke auf der Wiese gelandet: zurück vor den Absprung, mit Anlauf.
   * Nach einem Sprung 70 m vor dessen Rampe, sonst (Kuppe) 70 m vor die Stelle, an der das Auto abgehoben hat. */
  function offTrack() {
    const N = track.N;
    let from = car.offIdx;
    track.jumps.forEach(function (q) {
      const d = (car.offIdx - q.lip + N) % N;
      if (d < 5 || d > N - 5) from = q.start;
    });
    for (let n = 0; n < 20; n++) splash.emit(car.x, car.y, car.vx * 0.4, car.vy * 0.4, C_DUST, 0.1);
    DS.Audio.hit(10);
    wallHit = Math.max(wallHit, 8);
    placeCar((from - Math.round(70 / track.ds) + N) % N);
    flash('Neben der Strecke gelandet – zurück!');
  }

  function vertical(dt) {
    track.surface(car.x, car.y, surf, car.z);
    // Einfahrt in den Looping; wer daraus heruntergefallen ist, fällt bis zum Boden
    if (surf.loop && (!car.air || (!car.fell && car.z < 0.4))) { enterLoop(track.loops[surf.loop - 1]); return; }
    const tX = surf.ly, tY = -surf.lx;                              // Richtung der Strecke
    if (car.air) {
      car.vz -= G_AIR * dt; car.z += car.vz * dt;
      // Neben der Strecke liegt die Wiese. Wer sie berührt, wird zurückgesetzt.
      if (Math.abs(surf.lat) > track.width / 2) { car.wide = true; if (car.z <= 0) offTrack(); return; }
      if (surf.gap || surf.loop) { if (car.z < -1.2) respawn(surf.seg); return; }
      if (car.z > surf.h) return;
      if (surf.h - car.z > 0.7) {                                   // an der Kante der Landerampe hängen geblieben
        if (car.wide) offTrack(); else respawn(surf.seg);           // oder von der Seite unter die Fahrbahn geraten
        return;
      }
      // Landung. Auf abfallender Fahrbahn zählt nur das Tempo gegen die Fahrbahn.
      const vAlong = car.vx * tX + car.vy * tY, vRoad = track.crest ? surf.hs * vAlong : 0;
      // noch auf der Kuppe: Das Auto streift die Fahrbahn nur und fliegt weiter
      if (track.crest && vAlong * vAlong * surf.hc < -1.15 * G_AIR) { car.z = surf.h; car.vz = vRoad; return; }
      const impact = vRoad - car.vz;
      car.air = false; car.fell = false; car.z = surf.h; car.vz = vRoad; car.gz = 0;
      if (vRoad > 1) {
        // auf ansteigender Fahrbahn aufgesetzt (Doppelwelle zu kurz gesprungen): der Schlag kostet Tempo
        const f = clamp(1 - 0.012 * impact, 0.7, 1);
        if (ui.mode === 'sim') { car.vx *= f; car.vy *= f; } else car.s *= f;
      }
      if (impact > 0.5) car.kick = Math.max(car.kick, impact);     // Stoss in die Federung
      if (impact > 2) {
        DS.Audio.hit(impact * 0.9);
        wallHit = Math.max(wallHit, impact * 0.5);
        for (let n = 0; n < 10; n++) splash.emit(WX[n % 4], WY[n % 4], car.vx * 0.5, car.vy * 0.5, C_DUST, car.z);
      }
      return;
    }
    // Die Fahrbahn steigt in einem Schritt nie mehr als rund 0.2 m. Mehr ist ein Absatz: kein Hochfahren.
    if (!surf.gap && surf.h > car.z + 0.6) { blockStep(tX, tY); return; }
    if (surf.gap || surf.h < car.z - 0.5) {                         // über die Kante: ab jetzt Flug
      car.air = true; car.airSteer = 0; car.offIdx = surf.seg; car.wide = false; skid.lift();
      return;
    }
    if (track.crest) {
      // Kuppe: Fällt die Fahrbahn schneller weg, als das Auto fallen kann, hebt es ab und fliegt weiter
      const vAlong = car.vx * tX + car.vy * tY;
      if (vAlong * vAlong * surf.hc < -1.15 * G_AIR) {
        car.z = surf.h; car.air = true; car.airSteer = 0; car.offIdx = surf.seg; car.wide = false; skid.lift();
        return;
      }
      // Gefälle schiebt, Steigung bremst
      const sl = 9.81 * surf.hs / (1 + surf.hs * surf.hs) * dt;
      if (ui.mode === 'sim') { car.vx -= sl * tX; car.vy -= sl * tY; }
      else car.s -= sl * (Math.cos(car.theta) * tX + Math.sin(car.theta) * tY);
    }
    const vz0 = car.vz;
    car.vz = clamp((surf.h - car.z) / dt, -40, 40);
    car.z = surf.h;
    // Rampe oder Mulde: Die Fahrbahn drückt das Auto nach oben. car.gz treibt die Federung (updateSuspension)
    // und lässt den Controller vibrieren. Geglättet, weil die Fahrbahn aus geraden Stücken besteht und die Steigung
    // in Stufen wechselt.
    car.gz += (clamp((car.vz - vz0) / dt, -600, 600) - car.gz) * Math.min(1, 12 * dt);
    const press = clamp((car.gz / 9.81 - 1) / 4, 0, 1);
    if (press * 4 > wallHit) wallHit = press * 4;
    if (surf.gl !== 0) {
      const sc = surf.gl / (1 + surf.gl * surf.gl);                 // Hangabtrieb quer zur Fahrbahn
      if (ui.mode === 'sim') { car.vx -= surf.lx * 9.81 * sc * dt; car.vy -= surf.ly * 9.81 * sc * dt; }
      else {
        // Arcade: Die Neigung der Wand liefert die Kraft zur Kurvenmitte und trägt das Auto um die Kurve.
        // Je steiler die Stelle, desto stärker. Bei Höchsttempo reicht sie auf 80 % der Wandhöhe genau für den Bogen:
        // wer schnell ist, fährt ohne Lenken oben; wer langsamer wird, wird nach unten gedreht.
        const slope = Math.abs(surf.gl), sg = surf.gl > 0 ? -1 : 1;
        const dx = sg * surf.lx, dy = sg * surf.ly;                 // Richtung bergab
        const a = P.vmax * P.vmax * track.bankCurv / (0.8 * track.bankSlope) * slope;
        const as = Math.abs(car.s);
        if (as > 3) {
          // Dämpfung quer zur Strecke (steht für die Reifen): ohne sie pendelt das Auto in der Wand auf und ab
          const damp = 1.3 * Math.abs(surf.b) * (1 - 0.7 * Math.abs(input.steer));
          const vLat = car.s * (Math.cos(car.theta) * surf.lx + Math.sin(car.theta) * surf.ly);
          const ax = a * dx - damp * vLat * surf.lx, ay = a * dy - damp * vLat * surf.ly;
          const aPerp = -Math.sin(car.theta) * ax + Math.cos(car.theta) * ay;
          const d = clamp(aPerp / car.s, -1.5, 1.5) * dt * clamp((as - 3) / 5, 0, 1);
          car.theta += d; car.psi += d;
        }
        // fast im Stand hält nichts mehr: das Auto rutscht die Wand hinunter
        const slide = 10 * clamp(slope - 0.25, 0, 1.5) * (1 - clamp(as / 15, 0, 1));
        if (slide > 0) { car.x += dx * slide * dt; car.y += dy * slide * dt; }
      }
    }
  }

  // ------------------------------------------------------------------ Looping
  /* Im Looping rechnet das Fahrmodell auf einem abgerollten, geraden Band gleicher Breite:
   * x = Weg u ab der Einfahrt, y = Lage quer. Lenken, Driften und Leitplanken gehen darum wie überall,
   * nur das Bild wird um die Schleife gebogen (track.loops[k].at). car.loop hält die Lage auf dem Band,
   * car.x, y, z, psi bleiben die Lage in der Welt für Kamera, Karte und Ton. */
  const G_LOOP_SIM = 9.81, G_LOOP_ARC = 2 * 9.81;   // Schwerkraft im Looping: Simulation, Arcade
  const LOOP_FALL = 0.8;           // kopfüber muss die Fliehkraft mindestens diesen Teil der Schwerkraft tragen
  const LOOP_BACK = 110;           // so weit vor dem Looping setzt das Auto nach einem Sturz wieder auf (m)
  const STRIP = {
    tx: [1], ty: [0],
    nearest: function (x, y, out) { out.dist = Math.abs(y); out.idx = 0; out.seg = 0; out.t = 0; out.nx = 0; out.ny = y < 0 ? -1 : 1; return out; }
  };
  const LS = {}, LW = {};
  function loopLoad() {
    const L = car.loop;
    car.x = L.u; car.y = L.n; car.psi = L.psi; car.theta = L.theta; car.vx = L.vx; car.vy = L.vy;
  }
  function loopStore() {
    const L = car.loop;
    L.u = car.x; L.n = car.y; L.psi = car.psi; L.theta = car.theta; L.vx = car.vx; L.vy = car.vy;
  }
  /* Lage in der Welt aus der Lage auf dem Band */
  function loopPose() {
    const L = car.loop, d = L.def;
    d.at(L.u, LS);
    car.x = LS.x + d.lx * L.n; car.y = LS.y + d.ly * L.n; car.z = LS.z;
    car.psi = d.heading + L.psi; car.theta = d.heading + L.theta;
    car.vx = LS.Fx * L.vx + LS.Lx * L.vy; car.vy = LS.Fy * L.vx + LS.Ly * L.vy; car.vz = LS.Fz * L.vx + LS.Lz * L.vy;
  }
  function enterLoop(d) {
    const rx = car.x - d.ex, ry = car.y - d.ey;
    let u = rx * d.fx + ry * d.fy, n = rx * d.lx + ry * d.ly;
    if (u > d.D / 2) { u = d.S + (u - d.D); n -= d.W; }            // rückwärts hinein: von der Ausfahrt her
    car.loop = {
      def: d, u: clamp(u, 0.01, d.S - 0.01), n: n, psi: car.psi - d.heading, theta: car.theta - d.heading,
      vx: car.vx * d.fx + car.vy * d.fy, vy: -car.vx * d.fy + car.vy * d.fx
    };
    car.air = false; car.fell = false;
    skid.lift();
    loopPose();
  }
  /* Zu langsam und kopfüber: Das Auto löst sich vom Band und fällt */
  function fallFromLoop() {
    const L = car.loop, c = Math.cos(L.psi), s = Math.sin(L.psi);
    loopPose();                                                    // Lage und Tempo in der Welt, samt Fallgeschwindigkeit
    const nx = LS.Fx * c + LS.Lx * s, ny = LS.Fy * c + LS.Ly * s;  // wohin die Nase waagrecht zeigt
    if (Math.hypot(nx, ny) > 0.3) car.psi = Math.atan2(ny, nx);
    const sp = Math.hypot(car.vx, car.vy), fwd = car.vx * Math.cos(car.psi) + car.vy * Math.sin(car.psi) >= 0;
    car.s = fwd ? sp : -sp;
    car.theta = sp > 0.5 ? (fwd ? Math.atan2(car.vy, car.vx) : Math.atan2(-car.vy, -car.vx)) : car.psi;
    tilt.roll = LS.Nz < 0 ? Math.PI : 0; tilt.pitch = 0;           // dreht sich im Fallen wieder auf die Räder
    car.loop = null; car.air = true; car.fell = true; car.airSteer = 0;
  }
  function loopStep(dt) {
    const L = car.loop, d = L.def, real = track;
    loopLoad();
    track = STRIP;                                                 // gerades Band: Fahrmodell und Leitplanken wie gewohnt
    if (ui.mode === 'sim') DS.Physics.step(car, P, input, dt, 1, 1);
    else DS.Arcade.step(car, P, input, dt, 1);
    collideWalls();
    track = real;
    // Schwerkraft entlang des Bands: hinauf bremst sie, hinunter schiebt sie
    d.at(car.x, LS);
    const gL = ui.mode === 'sim' ? G_LOOP_SIM : G_LOOP_ARC;
    if (ui.mode === 'sim') car.vx -= gL * LS.Fz * dt;
    else {
      car.s -= gL * LS.Fz * Math.cos(car.theta) * dt;
      // fast im Stand hält an der steilen Flanke nichts mehr: das Auto rutscht hinunter
      const slide = 12 * clamp(Math.abs(LS.Fz) - 0.25, 0, 1) * (1 - clamp(Math.abs(car.s) / 8, 0, 1));
      if (slide > 0) car.x -= (LS.Fz > 0 ? 1 : -1) * slide * dt;
    }
    loopStore();
    if (L.u <= 0 || L.u >= d.S) {                                  // wieder auf der Strasse
      loopPose();
      car.vz = 0; car.loop = null;
      tilt.pitch = 0; tilt.roll = 0;
      return;
    }
    const v2 = L.vx * L.vx + L.vy * L.vy;
    if (LS.Nz < -0.15 && v2 * LS.k < -gL * LS.Nz * LOOP_FALL) { fallFromLoop(); return; }
    // Die Fliehkraft drückt das Auto in die Federn und lässt den Controller vibrieren
    const press = clamp((v2 * LS.k / 9.81 - 1) / 5, 0, 1);
    if (press > car.squash) car.squash = press;
    if (press * 5 > wallHit) wallHit = press * 5;
    loopPose();
  }

  /* Leitplanken: sechs Punkte der Karosserie dürfen den Streckenrand nicht überschreiten.
   * Das Auto wird zurückgeschoben, verliert das Tempo in Richtung Planke und dreht sich parallel dazu. */
  const WALL = TRACK_WIDTH / 2;
  const BODY = [[2.15, 1.0], [2.15, -1.0], [-2.15, 1.0], [-2.15, -1.0], [0, 1.0], [0, -1.0]];
  const nearB = { dist: 0, idx: 0, nx: 0, ny: 0 };
  const C_SPARK = [1, 0.8, 0.35];

  function collideWalls() {
    if (car.air) return;                              // im Flug begrenzt nichts: wer neben die Strecke fliegt, landet auf der Wiese
    track.nearest(car.x, car.y, nearB, car.z);        // car.z: an der Kreuzung gilt die Fahrbahn auf der eigenen Höhe
    if (nearB.dist < WALL - 2.6) return;
    const arcade = ui.mode === 'arcade';
    for (let k = 0; k < BODY.length; k++) {
      const cos = Math.cos(car.psi), sin = Math.sin(car.psi);
      const rx = BODY[k][0] * cos - BODY[k][1] * sin, ry = BODY[k][0] * sin + BODY[k][1] * cos;
      const wx = car.x + rx, wy = car.y + ry;
      track.nearest(wx, wy, nearB, car.z);
      const pen = nearB.dist - WALL;
      if (pen <= 0) continue;
      const nx = nearB.nx, ny = nearB.ny;                // zeigt von der Strecke weg
      car.x -= nx * pen; car.y -= ny * pen;
      // die berührende Ecke von der Planke wegdrehen
      const turn = (ry * nx - rx * ny) * pen / (rx * rx + ry * ry);
      car.psi += clamp(turn * 0.6, -0.04, 0.04);
      if (k < 2) {
        // Nase zeigt in die Planke: rasch parallel dazu ausrichten, damit das Auto entlang gleitet statt hängen bleibt
        const hn = cos * nx + sin * ny, ht = sin * nx - cos * ny;
        if (hn > 0) {
          const phi = Math.atan2(hn, ht);
          // bei fast frontalem Aufprall in Fahrtrichtung der Strecke drehen
          const along = -ny * track.tx[nearB.idx] + nx * track.ty[nearB.idx] >= 0 ? 1 : -1;
          car.psi += clamp(ht + 0.35 * along >= 0 ? phi : phi - Math.PI, -0.03, 0.03);
        }
      }
      let vx = arcade ? Math.cos(car.theta) * car.s : car.vx;
      let vy = arcade ? Math.sin(car.theta) * car.s : car.vy;
      const vn = vx * nx + vy * ny;
      if (vn <= 0) continue;
      vx -= 1.15 * vn * nx; vy -= 1.15 * vn * ny;        // Anteil in die Planke weg, leichter Abpraller
      const sp0 = Math.hypot(vx, vy);
      const f = sp0 > 0.01 ? Math.max(0, 1 - 0.2 * vn / sp0) : 1;   // Reibung entlang der Planke
      vx *= f; vy *= f;
      car.vx = vx; car.vy = vy;
      if (arcade) {
        const sp = Math.hypot(vx, vy);
        const fwd = vx * cos + vy * sin >= 0;
        car.s = fwd ? sp : -sp;
        if (sp > 0.2) car.theta = fwd ? Math.atan2(vy, vx) : Math.atan2(-vy, -vx);
      } else {
        car.r *= 0.97;
      }
      if (vn > wallHit) wallHit = vn;
      DS.Audio.hit(vn);
      if (vn > 1.5 && !car.loop) {                       // im Looping sind wx, wy die Lage auf dem Band, nicht in der Welt
        for (let n = Math.min(5, Math.round(vn)); n > 0; n--) sparks.emit(wx, wy, vx, vy, C_SPARK, car.z);
      }
    }
  }

  function substep() {
    if (car.loop) { loopStep(DT); return; }
    stepX = car.x; stepY = car.y;
    if (car.air) flyStep(DT);
    else if (ui.mode === 'sim') DS.Physics.step(car, P, input, DT, 1, 1);
    else DS.Arcade.step(car, P, input, DT, 1);
    collideWalls();
    if (track.hasHeight) vertical(DT);
  }

  function simulate(fdt) {
    wheelPositions();
    wallHit *= 0.8;
    simulate.acc += fdt;
    let slF = 0, slR = 0;
    while (simulate.acc >= DT) {
      substep();
      slF = Math.max(slF, car.slideF); slR = Math.max(slR, car.slideR);
      simulate.acc -= DT;
    }

    // Rundenzeit
    track.nearest(car.x, car.y, near, car.z);
    const N = track.N, idx = near.idx;
    if (!lap.running && car.speed > 0.5) lap.running = true;
    if (lap.running) lap.time += fdt;
    if (near.dist < track.width) {
      if (idx > N * 0.4 && idx < N * 0.6) lap.mid = true;
      if (lap.prevIdx > N * 0.9 && idx < N * 0.1 && lap.mid) {
        lap.last = lap.time;
        if (!lap.best || lap.time < lap.best) lap.best = lap.time;
        lap.time = 0; lap.mid = false;
      }
      lap.prevIdx = idx;
    }

    wheelPositions();

    // Funken: Boost-Ladung an den Hinterrädern, Flamme am Heck während des Boosts
    if (ui.mode === 'arcade') {
      if (car.drift && car.level > 0) sparkAcc += 70 * fdt;
      if (car.boostT > 0) sparkAcc += 90 * fdt;
      while (sparkAcc >= 1) {
        sparkAcc -= 1;
        if (car.boostT > 0) {
          const bx = car.x - Math.cos(car.psi) * 2.2, by = car.y - Math.sin(car.psi) * 2.2;
          sparks.emit(bx, by, car.vx, car.vy, LEVEL_RGB[car.boostLevel || 1], car.z);
        } else {
          const w = Math.random() < 0.5 ? 2 : 3;
          sparks.emit(WX[w], WY[w], car.vx, car.vy, LEVEL_RGB[car.level], WZ[w]);
        }
      }
    }
    sparks.update(fdt);
    splash.update(fdt);

    // Spuren und Rauch
    if (ui.marks) {
      const rollDust = clamp((car.speed - 6) / 20, 0, 0.35);
      let emit = 0;
      for (let i = 0; i < 4; i++) {
        let I = i < 2 ? slF : slR;
        if (!WON[i]) I = Math.max(I, rollDust);
        if (car.air) I = 0;
        skid.update(i, WX[i], WY[i], WZ[i], car.loop ? 0 : I, WON[i] ? C_ASPHALT : C_GRASS);   // keine Spuren im Looping
        emit = Math.max(emit, I);
      }
      skid.flush();
      smokeAcc += emit * 50 * fdt * clamp(0.3 + car.speed / 12, 0, 1);
      while (smokeAcc >= 1) {
        smokeAcc -= 1;
        let pick = 2 + (Math.random() < 0.5 ? 0 : 1);
        if (slR < 0.1 && (slF > 0.1 || !WON[0] || !WON[1])) pick = Math.random() < 0.5 ? 0 : 1;
        smoke.emit(WX[pick], WY[pick], car.vx, car.vy, WON[pick] ? S_ASPHALT : S_GRASS, WZ[pick]);
      }
      smoke.update(fdt);
    }
  }
  simulate.acc = 0;

  const tilt = { pitch: 0, roll: 0 };
  const viewM = new THREE.Matrix4(), viewX = new THREE.Vector3(), viewY = new THREE.Vector3(), viewZ = new THREE.Vector3();
  carView.group.rotation.order = 'YZX';          // erst Richtung, dann Nicken, dann Rollen

  /* Federung: Die Karosserie sitzt auf Federn über den Rädern. Das ist nur das Bild, die Fahrphysik bleibt gleich.
   * Drei gedämpfte Schwinger: Heben (h), Nicken (pitch) und Wanken (roll). Angetrieben von der Fahrbahn (car.gz),
   * vom Schlag bei der Landung (car.kick) und von Längs- und Querbeschleunigung. Im Flug hängen die Räder aus: Die
   * Karosserie steht dann um droop höher über den Rädern und fällt bei der Landung in die Federn.
   * Regler: Gruppe «Federung» in js/params.js. */
  const susp = { h: 0, hv: 0, pitch: 0, pv: 0, roll: 0, rv: 0, droop: 0 };
  function updateSuspension(dt) {
    const w = 2 * Math.PI * params.suspHz, zeta = params.suspDamp / 100, travel = params.suspTravel / 100;
    const lean = params.suspLean / 100, land = params.suspLand / 100;
    if (car.kick > 0) {                            // Landung: Die Karosserie fällt weiter in die Federn
      susp.hv -= car.kick * 0.3 * land;
      susp.pv += clamp(tilt.pitch, -0.4, 0.4) * car.kick * 0.04 * land;
      car.kick = 0;
    }
    const ground = !car.air && !car.loop;
    const az = ground ? clamp(car.gz, -40, 80) : 0;
    const pitchT = ground ? clamp(car.longG, -2, 2) * 0.03 * lean : 0;
    const rollT = ground ? clamp(car.latG, -2, 2) * 0.05 * lean : 0;
    const t = Math.min(dt, 0.1), n = Math.max(1, Math.ceil(t * 240)), h = t / n;
    for (let k = 0; k < n; k++) {
      susp.hv += (-w * w * susp.h - 2 * zeta * w * susp.hv - az) * h;
      susp.h += susp.hv * h;
      if (susp.h < -travel) { susp.h = -travel; if (susp.hv < 0) susp.hv *= -0.2; }            // Anschlag, federt leicht zurück
      else if (susp.h > 0.6 * travel) { susp.h = 0.6 * travel; if (susp.hv > 0) susp.hv = 0; }
      susp.pv += (-w * w * (susp.pitch - pitchT) - 2 * zeta * w * susp.pv) * h; susp.pitch += susp.pv * h;
      susp.rv += (-w * w * (susp.roll - rollT) - 2 * zeta * w * susp.rv) * h; susp.roll += susp.rv * h;
    }
    susp.pitch = clamp(susp.pitch, -0.14, 0.14); susp.roll = clamp(susp.roll, -0.16, 0.16);
    susp.droop += ((car.air ? 0.7 * travel : 0) - susp.droop) * (1 - Math.exp(-dt * (car.air ? 8 : 30)));
  }
  function updateCarView(dt) {
    const g = carView.group;
    const hop = car.hopT > 0 ? Math.sin(Math.PI * (1 - car.hopT / DS.Arcade.HOP)) * 0.5 : 0;
    if (car.loop) {
      // Im Looping steht das Auto auf dem Band: Nase und Dach folgen der Schleife
      const L = car.loop, d = L.def, c = Math.cos(L.psi), s = Math.sin(L.psi);
      d.at(L.u, LW);
      viewX.set(LW.Fx * c + LW.Lx * s, LW.Fz * c + LW.Lz * s, -(LW.Fy * c + LW.Ly * s));           // Nase
      viewY.set(LW.Nx, LW.Nz, -LW.Ny);                                                               // Dach
      viewZ.set(LW.Fx * s - LW.Lx * c, LW.Fz * s - LW.Lz * c, -(LW.Fy * s - LW.Ly * c));           // rechts
      g.quaternion.setFromRotationMatrix(viewM.makeBasis(viewX, viewY, viewZ));
      g.position.set(LW.x + d.lx * L.n + LW.Nx * hop, LW.z + LW.Nz * hop, -(LW.y + d.ly * L.n + LW.Ny * hop));
    } else {
    // Das Auto liegt auf der Fahrbahn: Neigung aus den Höhen unter den vier Rädern, im Flug folgt die Nase der Flugbahn
    let pitchT = 0, rollT = 0;
    if (car.air) pitchT = clamp(Math.atan2(car.vz, Math.max(car.speed, 8)) * 0.8, -0.4, 0.4);
    else if (track.hasHeight) {
      if (Math.min(WZ[0], WZ[1], WZ[2], WZ[3]) < car.z - 2.5 || Math.max(WZ[0], WZ[1], WZ[2], WZ[3]) > car.z + 2.5) {
        // Ein Rad ist schon über der Kante (Kicker) oder steht von unten am Absatz an: Die Neigung bleibt,
        // sonst nickt die Nase am Absprung kurz steil nach unten
        pitchT = tilt.pitch; rollT = tilt.roll;
      } else {
        pitchT = Math.atan2((WZ[0] + WZ[1] - WZ[2] - WZ[3]) / 2, P.L);
        rollT = Math.atan2((WZ[0] + WZ[2] - WZ[1] - WZ[3]) / 2, 2 * DS.TRACK_HALF);
      }
    }
    const kt = 1 - Math.exp(-dt * (car.air ? 5 : 18));
    tilt.pitch += (pitchT - tilt.pitch) * kt;
    if (car.air) rollT = car.airSteer * 0.5;             // im Flug legt sich das Auto in die Kurve
    tilt.roll += (rollT - tilt.roll) * kt;
    if (cam.snap) { tilt.pitch = pitchT; tilt.roll = rollT; }
    g.position.set(car.x, car.z + hop, -car.y);
    g.rotation.y = car.psi; g.rotation.z = tilt.pitch; g.rotation.x = tilt.roll;
    }
    car.squash *= Math.exp(-dt * 7);               // nur noch vom Looping gesetzt
    if (cam.snap) { susp.h = susp.hv = susp.pitch = susp.pv = susp.roll = susp.rv = susp.droop = 0; car.kick = 0; }
    updateSuspension(dt);
    carView.body.position.y = susp.h + susp.droop - 0.16 * car.squash;
    carView.body.position.x = (P.a - P.b) / 2;
    carView.body.rotation.x = susp.roll;
    carView.body.rotation.z = susp.pitch;
    const roll = (car.vx * Math.cos(car.psi) + car.vy * Math.sin(car.psi)) / carView.r * Math.min(dt, 0.1);
    for (let i = 0; i < 4; i++) {
      carView.wheels[i].position.x = i < 2 ? P.a : -P.b;
      carView.wheels[i].position.y = carView.r;
      carView.wheels[i].rotation.y = i < 2 ? car.delta : 0;
      carView.spin[i].rotation.z = (carView.spin[i].rotation.z - roll) % (2 * Math.PI);
    }
    const braking = input.brake > 0.05 || (ui.mode === 'sim' ? input.handbrake
      : (input.throttle < 0.05 && car.speed > 2 && P.regen > 0.5));
    carView.tail.emissive.setHex(braking ? 0xff1a1a : 0x200000);
    carView.tail.color.setHex(braking ? 0xff3030 : 0x8a1010);
  }

  // ------------------------------------------------------------------ Ton
  const soundState = { speed: 0, drive: 0, slide: 0, vref: 60, boost: false };
  function updateSound(fdt) {
    const arcade = ui.mode === 'arcade';
    const reversing = arcade ? car.s < -0.3 : car.u < -0.3;
    soundState.speed = car.speed;
    soundState.drive = reversing ? input.brake : input.throttle;
    soundState.slide = Math.max(car.slideR, car.slideF) * clamp(car.speed / 8, 0, 1);
    soundState.vref = arcade ? P.vmax * (1 + P.boost) : 62;
    soundState.boost = arcade && car.boostT > 0;
    DS.Audio.update(fdt, soundState);
    updateSoundButton();
  }

  // ------------------------------------------------------------------ Hauptschleife
  let last = performance.now();
  function frame(now) {
    const fdt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    if (DS.app.hold) wheelPositions();           // für Prüfungen: Fahrt angehalten, Bild und Kamera laufen weiter
    else { readInput(now); simulate(fdt); }
    updateSound(fdt);
    updateCarView(fdt);
    updateCamera(fdt);
    updateHud(fdt);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  buildPanel();
  resize();
  resetCar();
  requestAnimationFrame(frame);

  // Für Tests in der Konsole
  DS.app = {
    collide: collideWalls, substep: substep, placeCar: placeCar,
    car: car, paramsBy: paramsBy, get track() { return track; }, setTrack: setTrack, input: input, ui: ui, setMode: setMode,
    getP: function () { return P; },
    setCar: setCar, susp: susp, three: { scene: scene, camera: camera, renderer: renderer },
    reset: resetCar, applyPreset: applyPreset, renderer: renderer, hold: false
  };
})(window.DS = window.DS || {});
