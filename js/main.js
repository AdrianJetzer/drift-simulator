/* Drift-Simulator – Szene, Eingabe, HUD und Hauptschleife */
(function (DS) {
  'use strict';

  const THREE = window.THREE;
  const $ = function (id) { return document.getElementById(id); };
  // Version unten rechts: dieselbe Nummer wie ?v=N an den Skripten, kommt aus der eigenen Skriptadresse
  $('version').textContent = 'v' + (((document.currentScript && /v=(\d+)/.exec(document.currentScript.src)) || [])[1] || '?');
  const clamp = function (x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); };
  const STORE_KEY = 'driftsim.v1';
  const FOV = 45;
  const DT = 1 / 300;              // fester Physik-Zeitschritt
  const TRACK_WIDTH = 21.6;

  // Symbole für Knöpfe und Power-Ups, 24 × 24, nur Linien in der Schriftfarbe (svg.ic in index.html)
  const ICON = {
    home: '<path d="M3.500 11.500 12 4l8.500 7.500M6 9.800V20h4.500v-5.500h3V20H18V9.800"/>',
    abort: '<path d="M5 22V3M5 4h13l-3 4.5 3 4.5H5M14.5 16.5l6 6M20.5 16.5l-6 6"/>',
    cam: '<rect x="2.5" y="7" width="13" height="11" rx="2.5"/><path d="m15.5 11 6-3.5v10l-6-3.5"/>',
    sound: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.500 4.500 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11"/>',
    mute: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"/>',
    full: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
    small: '<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>',
    gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    rocket: '<path d="M12 2.500c3 2.300 4.300 5.400 4.300 8.600V16H7.700v-4.900c0-3.200 1.300-6.300 4.300-8.600z"/><circle cx="12" cy="9.500" r="1.600"/><path d="M7.700 11.500 4.500 15v3l3.200-1.500M16.300 11.500l3.200 3.500v3l-3.200-1.500M10 19v2M14 19v2M12 19v3"/>',
    homing: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/><circle cx="12" cy="12" r="1.200" fill="currentColor"/>',
    shield: '<path d="M12 2.500 20 5.500v6c0 5-3.400 8.500-8 10-4.600-1.500-8-5-8-10v-6zM8.500 12l2.500 2.500 4.500-5"/>',
    mine: '<circle cx="12" cy="13" r="6"/><circle cx="12" cy="13" r="1.800" fill="currentColor"/><path d="M12 7V3M6.500 9 4 6.500M17.500 9 20 6.500M6 14H2.500M18 14h3.500M8 17.800 6 20.500M16 17.800l2 2.700"/>',
    turbo: '<path d="M13.500 2 4.500 13.500H11L9.500 22l9.500-12H12.500z" fill="currentColor"/>',
    lock: '<rect x="5" y="10.500" width="14" height="10" rx="2"/><path d="M8 10.500V7.500a4 4 0 0 1 8 0v3M12 14.500v2"/>',
    none: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.600 2.200c-.7.400-1.100.8-1.100 1.600M12 16.300v.1"/>'
  };
  function setIcon(el, name) {                       // ersetzt nur das Symbol, anderes im Element (Zähler) bleibt
    if (el.dataset.shown === name) return;
    el.dataset.shown = name;
    const old = el.querySelector('svg');
    if (old) old.remove();
    el.insertAdjacentHTML('afterbegin', '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + ICON[name] + '</svg>');
  }
  document.querySelectorAll('[data-icon]').forEach(function (el) { setIcon(el, el.dataset.icon); });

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

  /* Einstellungen gibt es nur unter /admin (admin/index.html leitet auf ?admin um). Alle anderen fahren mit dem Standard,
   * auch wenn in ihrem Browser noch eigene Werte oder der Simulationsmodus gespeichert sind: Sie könnten sie nicht mehr ändern. */
  const ADMIN = /[?&]admin\b/.test(location.search);
  document.body.classList.toggle('admin', ADMIN);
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
    if (!ADMIN || presetBy[m] >= list.length) presetBy[m] = 0;
    if (presetBy[m] >= 0) paramsBy[m] = Object.assign(DS.defaults(m), list[presetBy[m]].set);
  });
  const CAMS = ['follow', 'chase'];
  const CAM_LABEL = { follow: 'von oben', chase: 'von hinten' };
  const ui = {
    mode: ADMIN && saved.mode === 'sim' ? 'sim' : 'arcade',
    cam: 'chase',                                  // jedes Spiel beginnt in der Sicht von hinten (Wunsch des Benutzers)
    zoom: saved.zoom || 45,
    sound: true,                                   // bei jedem Besuch an, auch wenn er letztes Mal aus war (Wunsch des Benutzers)
    volume: typeof saved.volume === 'number' ? saved.volume : 70,
    rumble: saved.rumble !== false,
    marks: saved.marks !== false,
    puddles: saved.puddles !== false,
    panelHidden: true,                             // Einstellungen zu Beginn eingeklappt (Wunsch des Benutzers)
    name: cleanName(saved.name) || ('Fahrer ' + (10 + Math.floor(Math.random() * 90))),   // Name im Online-Modus
    track: 0                                       // und auf dem Rundkurs; gewechselt wird im Spiel
  };
  function cleanName(s) {
    return typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16) : '';
  }
  let params = paramsBy[ui.mode];
  function derive() { return ui.mode === 'sim' ? DS.derive(paramsBy.sim) : DS.Arcade.derive(paramsBy.arcade); }
  let P = derive();
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        v: 2, mode: ADMIN ? ui.mode : saved.mode,      // ohne /admin bleiben gespeicherte Fahrwerte unberührt
        arcade: ADMIN ? { params: paramsBy.arcade, preset: presetBy.arcade } : saved.arcade,
        sim: ADMIN ? { params: paramsBy.sim, preset: presetBy.sim } : saved.sim,
        track: ui.track, cam: ui.cam, zoom: ui.zoom, sound: ui.sound, volume: ui.volume, rumble: ui.rumble, marks: ui.marks, panelHidden: ui.panelHidden,
        puddles: ui.puddles, name: ui.name
      }));
    } catch (e) { /* Speicher nicht verfügbar */ }
  }

  let track = DS.buildTrack(ui.track, TRACK_WIDTH, 1.5);
  const car = Object.assign(DS.Physics.createCar(), DS.Arcade.createCar(), { z: 0, vz: 0, gz: 0, air: false, squash: 0, airSteer: 0, loop: null, fell: false, offIdx: 0, wide: false, kick: 0, mud: 0, ford: 0, gravel: 0 });
  const bests = [];                              // beste Runde je Strecke
  const input = { steer: 0, throttle: 0, brake: 0, handbrake: false };
  let wallHit = 0;                               // Stärke des letzten Schlags an der Leitplanke (für die Vibration)
  const lap = { running: false, time: 0, best: null, last: null, mid: false, prevIdx: 0 };

  // ------------------------------------------------------------------ Renderer und Szene
  const stage = $('stage');
  const canvas = $('view');
  const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
  const PR_MAX = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(PR_MAX);
  /* Auflösung passt sich an: Dauern die Bilder im Schnitt länger als 21 ms (unter rund 48 Bilder pro Sekunde),
   * sinkt die Pixeldichte in Schritten von 0.25 bis 1. Laufen sie lange flüssig, steigt sie wieder. */
  const autoRes = { ema: 1 / 60, slow: 0, fast: 0, pr: PR_MAX };
  function adaptResolution(dt) {
    if (document.hidden || dt <= 0 || dt > 0.1) return;   // Aussetzer (Tab im Hintergrund) nicht mitzählen
    autoRes.ema += (dt - autoRes.ema) * 0.05;
    if (autoRes.ema > 0.021) { autoRes.slow += dt; autoRes.fast = 0; } else if (autoRes.ema < 0.0175) { autoRes.fast += dt; autoRes.slow = 0; }
    let pr = autoRes.pr;
    if (autoRes.slow > 1.5 && pr > 1) { pr = Math.max(1, pr - 0.25); autoRes.slow = 0; }
    else if (autoRes.fast > 12 && pr < PR_MAX) { pr = Math.min(PR_MAX, pr + 0.25); autoRes.fast = 0; }
    if (pr !== autoRes.pr) { autoRes.pr = pr; renderer.setPixelRatio(pr); resize(); }
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x47763a);
  // Später Nachmittag: Die Sonne steht tief im Westen (rund 10 Grad hoch), warmes Licht, lange Schatten.
  // Dieselbe Richtung gilt für Licht, Schatten, Sonnenscheibe am Himmel, Spiegelung im Lack und Glitzern im Wasser.
  const SUN_DIR = new THREE.Vector3(-0.80, 0.18, -0.57).normalize();
  // Spiegelung für glänzende Materialien (Lack, Glas, Chrom, Wasser): Abendhimmel, Horizont, Boden und die Sonne.
  // Die matte Welt ist davon nicht betroffen.
  scene.environment = (function () {
    const env = new THREE.Scene(), geo = new THREE.SphereGeometry(50, 32, 16), col = [], c = new THREE.Color();
    const pos = geo.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const y = pos.getY(k) / 50;
      if (y > 0.05) c.setRGB(0.42 + 0.5 * (1 - y), 0.52 + 0.28 * (1 - y), 0.78 - 0.1 * (1 - y));   // Himmel, unten warm
      else if (y > -0.05) c.setRGB(0.98, 0.78, 0.55);                                            // Horizont
      else c.setRGB(0.15, 0.15, 0.12);                                                           // Boden
      col.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    env.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const sunM = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(40, 30, 18) });
    const sunP = new THREE.Mesh(new THREE.CircleGeometry(2.2, 24), sunM);
    sunP.position.copy(SUN_DIR).multiplyScalar(45); sunP.lookAt(0, 0, 0); env.add(sunP);
    const glowM = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.2, 1.5, 0.9) });
    const glowP = new THREE.Mesh(new THREE.CircleGeometry(9, 24), glowM);
    glowP.position.copy(SUN_DIR).multiplyScalar(46); glowP.lookAt(0, 0, 0); env.add(glowP);
    const soft = new THREE.Mesh(new THREE.PlaneGeometry(30, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1.6, 1.7, 1.9) }));
    soft.position.set(10, 40, 15); soft.lookAt(0, 0, 0); env.add(soft);
    const pm = new THREE.PMREMGenerator(renderer), tex = pm.fromScene(env, 0.02).texture;
    pm.dispose();
    return tex;
  })();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 3000);
  camera.up.set(0, 0, -1);         // Norden (physikalisch +y) ist auf dem Bildschirm oben
  camera.layers.enable(1);         // Ebene 1: Partikel und Lichtshow, nur im Hauptbild (nicht in der Wasserspiegelung)

  scene.add(new THREE.HemisphereLight(0xc4d2ea, 0x56603f, 1.2));
  const sun = new THREE.DirectionalLight(0xffc68e, 3.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.08;
  scene.add(sun); scene.add(sun.target);

  // Himmel mit Abendlicht und Sonnenscheibe (nur in der Sicht von hinten zu sehen, von oben sieht man den Boden)
  const SKY_HORIZON = new THREE.Color(0xf0c79a);
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1200, 48, 24), new THREE.ShaderMaterial({
    uniforms: {
      uSun: { value: SUN_DIR }, uZenith: { value: new THREE.Color(0x3d6fae) }, uHorizon: { value: SKY_HORIZON },
      uGround: { value: new THREE.Color(0x8d8f74) }, uSunCol: { value: new THREE.Color(0xffb46a) }
    },
    vertexShader: ['varying vec3 vDir;', 'void main() {', '  vec4 w = modelMatrix * vec4(position, 1.0);', '  vDir = w.xyz - cameraPosition;', '  gl_Position = projectionMatrix * viewMatrix * w;', '}'].join('\n'),
    fragmentShader: ['uniform vec3 uSun, uZenith, uHorizon, uGround, uSunCol;', 'varying vec3 vDir;', 'void main() {', '  vec3 d = normalize(vDir);', '  float h = d.y;', '  vec3 sky = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.42));', '  if (h < 0.0) sky = mix(uHorizon, uGround, clamp(-h * 5.0, 0.0, 1.0));', '  float s = max(dot(d, uSun), 0.0);', '  sky += uSunCol * (pow(s, 5.0) * 0.32 + pow(s, 48.0) * 0.55 + pow(s, 900.0) * 1.2);   // Schein um die Sonne', '  sky = mix(sky, vec3(1.0, 0.97, 0.88), smoothstep(0.99950, 0.99972, s));               // Sonnenscheibe', '  gl_FragColor = vec4(sky, 1.0);', '  #include <tonemapping_fragment>', '  #include <colorspace_fragment>', '}'].join('\n'),
    side: THREE.BackSide, depthWrite: false, fog: false
  }));
  skyDome.renderOrder = -10;
  skyDome.frustumCulled = false;
  scene.add(skyDome);
  // Alpen, Hügel und Stadt am Horizont (js/horizon.js), für alle Strecken dieselben
  const horizon = DS.Horizon.build(SUN_DIR, !!(window.matchMedia && matchMedia('(pointer: coarse)').matches));
  scene.add(horizon);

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
  let pits = [];                   // Mulden unter der Wiese: { i0, n } Abschnitte, deren Fahrbahn tiefer als 0 liegt
  const PIT_LEAN = 0.25;           // so weit lehnt sich die Mauer der Mulde nach aussen (m je m Tiefe)
  const setGround = (function () {
    const tex = noiseTexture('#4f8040', 0.16, 512, 160, 11);
    tex.repeat.set(100, 100);
    const ground = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ map: tex }));
    ground.receiveShadow = true;
    scene.add(ground);
    /* Wiese mit Löchern (Umrisse in Koordinaten der Physik), dort liegt die Fahrbahn tiefer */
    return function (holes) {
      const V = function (x, y) { return new THREE.Vector2(x, y); };
      const shape = new THREE.Shape([V(-1800, -1875), V(2200, -1875), V(2200, 2125), V(-1800, 2125)]);
      holes.forEach(function (h) { shape.holes.push(new THREE.Path(h.map(function (q) { return V(q[0], q[1]); }))); });
      const geo = new THREE.ShapeGeometry(shape), p = geo.attributes.position, uv = geo.attributes.uv;
      for (let k = 0; k < p.count; k++) uv.setXY(k, (p.getX(k) + 1800) / 4000, (p.getY(k) + 1875) / 4000);
      ground.geometry.dispose();
      ground.geometry = geo.rotateX(-Math.PI / 2);
    };
  })();
  setGround([]);

  // Alles, was zur gewählten Strecke gehört, hängt an dieser Gruppe und wird beim Streckenwechsel neu gebaut
  const world = new THREE.Group();
  scene.add(world);
  const train = { view: null, at: { on: false, dir: 1, x: 0, x0: 0, x1: 0 }, due: 99, free: 0, horn: -1, bell: 0 };   // Zug, siehe trainStep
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
  /* Führt der linke Rand von Abschnitt i in die Abkürzung? Dort steht keine Leitplanke. */
  function cutMouth(i) {
    const c = track.cut, o = track.width / 2 + 0.1, m = (i + 0.5), k = (i + 1) % track.N;
    if (!c || (Math.abs(m - c.iA) > 20 && Math.abs(m - c.iB) > 20)) return false;
    c.locate((track.px[i] + track.px[k]) / 2 - track.ty[i] * o, (track.py[i] + track.py[k]) / 2 + track.tx[i] * o, cutQ);
    return cutQ.pen < 0;
  }
  const cutQ = { q: 0, u: 0, pen: 0, nx: 0, ny: 0 };
  /* Zu nah am Gleis, am Tunnel oder an der Abkürzung für Bäume und Tafeln? */
  const railQ = { X: 0, Y: 0 };                      // Lage in den Achsen des Gleises, siehe toRail in track.js
  function byRail(x, y, m) {
    const r = track.rail;
    if (!r) return false;
    const X = track.toRail(x, y, railQ).X, d = Math.abs(railQ.Y - r.y);
    if (d < 5 + m && X > r.x0 - 110 && X < r.x1 + 110) return true;
    if (d < 32 + m && (X < r.x0 + 6 + m || X > r.x1 - 6 - m) && X > r.x0 - 130 && X < r.x1 + 130) return true;
    if (!track.cut) return false;
    track.cut.locate(x, y, cutQ);
    return cutQ.pen < m;
  }
  const loopMats = [];             // Materialien des Loopings: von oben gesehen wird er durchsichtig, solange das Auto darin fährt
  const spanMats = [];             // ebenso die Brücke, solange das Auto darunter durchfährt
  /* Testfläche: Asphaltscheibe mit Linien alle 20 m (alle 100 m kräftiger), damit man Tempo und Rutschen sieht, und drei
   * gelben Kreisen (Radius 25, 50, 100 m) um die Mitte für gleichmässige Kurven und Drifts. */
  function buildArea() {
    const R = track.area, geo = new THREE.CircleGeometry(R, 200), uv = geo.attributes.uv, p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) uv.setXY(k, p.getX(k) / 12, p.getY(k) / 12);
    const disc = new THREE.Mesh(geo.rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: noiseTexture('#5f646b', 0.14, 256, 30, 5) }));
    disc.position.y = 0.02; disc.receiveShadow = true;
    world.add(disc);
    const lines = function (color, opacity, y, fill) {
      const pos = [], g = new THREE.BufferGeometry();
      fill(function (a, b, c, d) { [a, b, c, a, c, d].forEach(function (q) { pos.push(q[0], y, -q[1]); }); });
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: color, transparent: opacity < 1, opacity: opacity, depthWrite: false, side: THREE.DoubleSide }));
      m.receiveShadow = true; world.add(m);
    };
    const grid = function (big) { return function (quad) {
      for (let v = -R + 20; v < R; v += 20) {
        if ((v % 100 === 0) !== big) continue;
        const h = Math.sqrt(R * R - v * v) - 1, w = big ? 0.25 : 0.12;
        quad([v - w, -h], [v + w, -h], [v + w, h], [v - w, h]);
        quad([-h, v - w], [h, v - w], [h, v + w], [-h, v + w]);
      }
    }; };
    lines(0xe8e8e4, 0.35, 0.03, grid(false));
    lines(0xf2f2ee, 0.8, 0.035, grid(true));
    lines(0xffb400, 1, 0.04, function (quad) {
      [25, 50, 100].forEach(function (r) {
        const n = 160, at = function (k, d) { const a = k / n * Math.PI * 2; return [(r + d) * Math.cos(a), (r + d) * Math.sin(a)]; };
        for (let k = 0; k < n; k++) quad(at(k, -0.2), at(k, 0.2), at(k + 1, 0.2), at(k + 1, -0.2));
      });
    });
  }

  function buildWorld() {
  clearWorld();
  loopMats.length = 0; spanMats.length = 0;

  // --- Mulden: Wo die Fahrbahn unter der Wiese liegt, bekommt die Wiese ein Loch
  pits = [];
  if (track.hasHeight && !track.area) {
    const N = track.N, low = function (i) { i = (i + N) % N; return !track.gap[i] && Math.min(track.hAt(i, 0, 0), track.hAt(i, 1, 0)) < 0; };
    for (let i = 0; i < N; i++) {
      if (!low(i) || low(i - 1)) continue;
      let n = 1; while (n < N && low(i + n)) n++;
      pits.push({ i0: i, n: n });
    }
  }
  setGround(pits.map(function (q) {
    const N = track.N, L = [], R = [];
    for (let k = 0; k <= q.n; k++) {
      const i = (q.i0 + k) % N, o = track.width / 2 + 0.35 + PIT_LEAN * Math.max(0, -track.hAt(i, 0, 0));
      R.push([track.px[i] + track.ty[i] * o, track.py[i] - track.tx[i] * o]);
      L.push([track.px[i] - track.ty[i] * o, track.py[i] + track.tx[i] * o]);
    }
    return R.concat(L.reverse());
  }));

  // --- Strecke
  if (track.area) buildArea();
  else (function () {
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
        if (j.over || j.rail) return;                // dort führt das Gleis oder die eigene Strasse durch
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
    (track.area ? [-1] : [1, -1]).forEach(function (side) {   // Testfläche: nur aussen
      const o0 = side * hw, o1 = side * (hw + T);
      for (let i = 0; i < N; i++) {
        if (track.loopAt[i] || track.span[i]) continue;   // Looping und Brücke haben eigene Leitplanken
        if (side > 0 && cutMouth(i)) continue;            // Einfahrt und Ausfahrt der Abkürzung
        if (track.rail && track.rail.vert) {              // Lücke in der Leitplanke, wo das Gleis durchführt
          const k = (i + 1) % N, o = side * hw;
          track.toRail((track.px[i] + track.px[k]) / 2 - track.ty[i] * o, (track.py[i] + track.py[k]) / 2 + track.tx[i] * o, railQ);
          if (Math.abs(railQ.Y - track.rail.y) < 2.7) continue;
        }
        if (track.gap[i] && (track.over[i] || track.overRail)) continue;      // Sprung über das Gleis oder über die eigene Strecke: unten keine Planken quer über die Strasse
        // Aussenseite enger Kurven rot-weiss, sonst hell-grau im Wechsel (Bewegungsreferenz)
        const warn = -side * track.curv[i] > 1 / 45;
        const cl = warn ? ((i >> 1) % 2 ? LIGHT : RED) : ((i >> 2) % 2 ? LIGHT : GREY);
        quad(pt(i, 0, o0, H), pt(i, 1, o0, H), pt(i, 1, o1, H), pt(i, 0, o1, H), cl, 1);        // Oberseite
        quad(pt(i, 0, o0, 0), pt(i, 1, o0, 0), pt(i, 1, o0, H), pt(i, 0, o0, H), cl, SIDE);     // zur Strecke
        quad(pt(i, 0, o1, 0), pt(i, 1, o1, 0), pt(i, 1, o1, H), pt(i, 0, o1, H), cl, SIDE);     // nach aussen
        // Stützmauer unter erhöhter Fahrbahn (Rampen, Steilwand)
        const g0 = pt(i, 0, o1, 0), g1 = pt(i, 1, o1, 0);
        if (g0[1] > 0.03 || g1[1] > 0.03) quad(floor(g0), floor(g1), g1, g0, (i >> 2) % 2 ? CONC : CONC2, 1);
        // Mulde: Mauer von der Fahrbahn hinauf zur Wiese, oben mit einem hellen Rand
        if (g0[1] < 0 || g1[1] < 0) {
          const top = function (end, more, up) {
            const k = (i + end) % N, o = side * (hw + T + PIT_LEAN * Math.max(0, -track.hAt(i, end, 0)) + more);
            return [track.px[k] - track.ty[k] * o, up, -(track.py[k] + track.tx[k] * o)];
          };
          quad(g0, g1, top(1, 0, 0.12), top(0, 0, 0.12), (i >> 2) % 2 ? CONC : CONC2, 1);
          quad(top(0, 0, 0.12), top(1, 0, 0.12), top(1, 0.7, 0.12), top(0, 0.7, 0.12), LIGHT, 1);
          quad(top(0, 0.7, 0.12), top(1, 0.7, 0.12), top(1, 0.7, 0), top(0, 0.7, 0), LIGHT, SIDE);
        }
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
  if (track.span.some(function (v) { return v; })) (function () {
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
      if (!free || h < 2 || track.rail) continue;                   // die kurzen Brücken über das Gleis brauchen keine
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
            const free = function (off, min) { return !byRail(x - ty * off, y + tx * off, min) && track.nearest(x - ty * off, y + tx * off, tmp).dist > hw + min; };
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
      if (track.nearest(x, y, tmp).dist < track.width / 2 + 11 || byRail(x, y, 3)) continue;
      if (track.loops.some(function (l) { return l.covers(x, y, 6); })) continue;                  // keine Bäume im Looping
      if (boardSpots.some(function (s) { return Math.hypot(s.x - x, s.y - y) < 16; })) continue;   // keine Bäume in den Werbetafeln
      list.push([x, y, 0.7 + r() * 0.8, r()]);
    }
    // Arten in Gruppen statt bunt gemischt: ein langsames Wellenmuster über dem Gelände teilt Wäldchen ein (js/trees.js)
    const r2 = rng(4242), r3 = rng(777), spots = [], phone = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);   // Handy: ohne Büsche
    list.forEach(function (t) {
      const w = Math.sin(t[0] * 0.013 + 1.3) + Math.sin(t[1] * 0.017 - 0.6) + (r2() - 0.5) * 1.3;
      const kind = w > 0.35 ? 'tanne' : (r2() < 0.27 ? 'birke' : 'laub');
      spots.push([t[0], t[1], t[2] * (kind === 'tanne' ? 0.95 : 1), t[3], kind]);
      for (let k = Math.floor(r3() * 2.6); k > 0; k--) {             // Büsche am Fuss
        const a = r3() * 6.283, d = 2.2 + r3() * 3.5, x = t[0] + Math.cos(a) * d, y = t[1] + Math.sin(a) * d, z = r3();
        if (!phone && !byRail(x, y, 0.5) && track.nearest(x, y, tmp).dist > track.width / 2 + 7) spots.push([x, y, 0.6 + 0.7 * z, r3(), 'busch']);
      }
    });
    world.add(DS.Trees.build(spots, rng, SUN_DIR));
  })();
  buildMud();
  buildFord();
  buildRocks();
  train.view = track.rail ? DS.Train.build(track, world, noiseTexture) : null;
  if (LIGHT_SHOW) buildLightShow();
  if (!track.area) { buildPuddles(); buildPads(); } else { puddles = []; pads = []; }   // Testfläche: leer
  buildFogBank();
  }

  // ------------------------------------------------------------------ Lichtshow an Start und Ziel
  /* Je Seite sechs grosse Scanner auf Sockeln neben der Strecke, 8 m auseinander rund um die Startlinie. Jeder hat einen
   * breiten Lichtkegel, einen Fächer aus fünf Laserstrahlen und wirft einen farbigen Lichtfleck, wo der Kegel den
   * Boden trifft. Sechs Programme wechseln alle 9 s (Schwenken, Kreuzen, Welle, Fächer, Boden mit Blitzen, Kreise),
   * die Farben laufen durch, als Regenbogen, gegenläufig oder im Wechsel. Alles additiv, ohne echte Lichter (billig). */
  const SHOW = { fixtures: [], t: 0, built: false };
  const BEAM_L = 75, LASER_L = 110, LASERS = 5;
  const beamGeo = new THREE.CylinderGeometry(2.6, 0.14, BEAM_L, 20, 1, true).translate(0, BEAM_L / 2, 0);
  const laserGeo = new THREE.CylinderGeometry(0.035, 0.035, LASER_L, 5, 1, true).translate(0, LASER_L / 2, 0);
  const laserFade = (function () {
    const c = document.createElement('canvas'); c.width = 4; c.height = 128;
    const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 128);
    return new THREE.CanvasTexture(c);
  })();
  const spotTex = (function () {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const showMetal = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.45, metalness: 0.7, envMapIntensity: 0.8 });
  const showDark = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.6, metalness: 0.3 });
  let laserMesh = null, spotMesh = null;
  const LIGHT_SHOW = false;                      // der Benutzer liess die Scanner wieder ausbauen («die Scanner fliegen wieder raus»)
  function buildLightShow() {
    SHOW.fixtures = []; laserMesh = null; spotMesh = null;
    const N = track.N, hw = track.width / 2, g = new THREE.Group();
    world.add(g);
    [-1, 1].forEach(function (sd) {
      [-20, -12, -4, 4, 12, 20].forEach(function (along, k) {
        const i = ((Math.round(along / track.ds) % N) + N) % N, off = sd * (hw + 3.4);
        const nx = -track.ty[i], ny = track.tx[i];
        const x = track.px[i] + nx * off, y = track.py[i] + ny * off, h0 = track.hasHeight ? track.hAt(i, 0, sd * hw) : 0;
        const f = { sd: sd, k: k, x: x, y: y, h: h0 + 3.6, F: new THREE.Vector3(-nx * sd, 0, ny * sd), pan: 0, tilt: 0.4,
          col: new THREE.Color(), dir: new THREE.Vector3(), int: 1 };
        // Sockel mit Traverse, Bügel und Kopf
        const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 1.4), showDark); base.position.set(x, h0 + 0.25, -y);
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.6, 10), showMetal); mast.position.set(x, h0 + 1.8, -y);
        g.add(base, mast);
        f.yoke = new THREE.Group(); f.yoke.position.set(x, h0 + 3.1, -y); g.add(f.yoke);
        const arm = new THREE.BoxGeometry(0.14, 0.9, 0.14);
        const a1 = new THREE.Mesh(arm, showMetal), a2 = new THREE.Mesh(arm, showMetal), bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.1), showMetal);
        a1.position.set(0, 0.45, 0.5); a2.position.set(0, 0.45, -0.5); f.yoke.add(a1, a2, bar);
        f.head = new THREE.Group(); f.head.position.set(x, f.h, -y); g.add(f.head);
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.46, 1.1, 18).translate(0, -0.2, 0), showDark);
        f.lensMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.34, 20).rotateX(-Math.PI / 2).translate(0, 0.36, 0), f.lensMat);
        f.head.add(body, lens);
        f.beamMat = new THREE.ShaderMaterial({
          uniforms: { uColor: { value: f.col }, uInt: { value: 1 }, uLen: { value: BEAM_L } },
          vertexShader: ['uniform float uLen;', 'varying float vL;', 'varying vec3 vN;', 'varying vec3 vV;', 'void main() {', '  vec4 w = modelMatrix * vec4(position, 1.0);', '  vL = clamp(position.y / uLen, 0.0, 1.0);', '  vN = normalize(mat3(modelMatrix) * normal);', '  vV = normalize(cameraPosition - w.xyz);', '  gl_Position = projectionMatrix * viewMatrix * w;', '}'].join('\n'),
          fragmentShader: ['uniform vec3 uColor;', 'uniform float uInt;', 'varying float vL;', 'varying vec3 vN;', 'varying vec3 vV;', 'void main() {', '  float core = pow(abs(dot(normalize(vN), normalize(vV))), 1.8);   // Mitte des Kegels heller als der Rand', '  float fade = pow(1.0 - vL, 1.4) * smoothstep(0.0, 0.03, vL);', '  gl_FragColor = vec4(uColor * (0.25 + 1.2 * core) * fade * uInt, 1.0);', '  #include <colorspace_fragment>', '}'].join('\n'),
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false
        });
        f.beam = new THREE.Mesh(beamGeo, f.beamMat);
        f.beam.position.set(x, f.h + 0.3, -y); f.beam.frustumCulled = false; f.beam.renderOrder = 6; f.beam.layers.set(1);
        g.add(f.beam);
        SHOW.fixtures.push(f);
      });
    });
    laserMesh = new THREE.InstancedMesh(laserGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, alphaMap: laserFade,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), SHOW.fixtures.length * LASERS);
    laserMesh.frustumCulled = false; laserMesh.renderOrder = 7; laserMesh.layers.set(1);
    spotMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      map: spotTex, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), SHOW.fixtures.length);
    spotMesh.frustumCulled = false; spotMesh.renderOrder = 4; spotMesh.layers.set(1);
    const c0 = new THREE.Color(0, 0, 0);
    for (let k = 0; k < SHOW.fixtures.length * LASERS; k++) laserMesh.setColorAt(k, c0);
    for (let k = 0; k < SHOW.fixtures.length; k++) spotMesh.setColorAt(k, c0);
    g.add(laserMesh, spotMesh);
    SHOW.built = true;
  }
  const SH_up = new THREE.Vector3(0, 1, 0), SH_R = new THREE.Vector3(), SH_q = new THREE.Quaternion(), SH_m = new THREE.Matrix4();
  const SH_d = new THREE.Vector3(), SH_p = new THREE.Vector3(), SH_s = new THREE.Vector3(), SH_c = new THREE.Color();
  /* Programme: Schwenk- und Neigewinkel (rad, Neigung 0 = waagrecht, positiv = in den Himmel), Farbe, Helligkeit */
  function showPattern(p, f, t, out) {
    const k = f.k, sd = f.sd, side = sd > 0 ? 0.5 : 0;
    switch (p) {
      case 0:   // alle schwenken gemeinsam über die Strecke, Farbe läuft durch
        out.pan = 0.7 * Math.sin(t * 1.1); out.tilt = 0.32 + 0.18 * Math.sin(t * 0.6);
        out.hue = (t * 0.08) % 1; out.spread = 0.12; out.int = 1; break;
      case 1:   // Kreuz: beide Seiten gegenläufig, Komplementärfarben
        out.pan = sd * 0.65 * Math.sin(t * 1.6); out.tilt = 0.45 + 0.1 * Math.sin(t * 3.2);
        out.hue = (t * 0.05 + side) % 1; out.spread = 0.2 + 0.15 * Math.sin(t * 2); out.int = 1; break;
      case 2:   // Welle läuft die Reihe entlang, Regenbogen
        out.pan = 0.55 * Math.sin(t * 2.2 - k * 0.7); out.tilt = 0.3 + 0.3 * Math.sin(t * 2.2 - k * 0.7 + 1.4);
        out.hue = (k / 6 + t * 0.12 + side * 0.3) % 1; out.spread = 0.1; out.int = 1; break;
      case 3:   // Fächer öffnet und schliesst sich, zwei Farben im Wechsel
        out.pan = (k - 2.5) * 0.22 * Math.sin(t * 0.9); out.tilt = 0.7 + 0.15 * Math.sin(t * 1.3 + k);
        out.hue = ((k + (sd > 0 ? 1 : 0)) % 2 ? 0.83 : 0.5) + 0.04 * Math.sin(t); out.spread = 0.45 * (0.5 + 0.5 * Math.sin(t * 0.9)); out.int = 1; break;
      case 4:   // Boden: Kegel tanzen auf der Strasse, kurze Blitze
        out.pan = 0.5 * Math.sin(t * 1.7 + k * 0.9 + sd); out.tilt = -0.32 + 0.12 * Math.sin(t * 2.3 + k);
        out.hue = (0.95 + 0.1 * Math.sin(t * 0.7 + k)) % 1; out.spread = 0.25;
        out.int = (Math.sin(t * 22 + k * 1.3) > 0.2 || (t % 2.2) > 1.4) ? 1.25 : 0.15; break;
      default:  // Kreise, jede Lampe etwas versetzt
        out.pan = 0.45 * Math.cos(t * 2 + k * 0.55 + side * 3.1); out.tilt = 0.4 + 0.3 * Math.sin(t * 2 + k * 0.55 + side * 3.1);
        out.hue = (t * 0.15 + k * 0.05) % 1; out.spread = 0.18; out.int = 1;
    }
  }
  const SH_o = { pan: 0, tilt: 0, hue: 0, spread: 0, int: 1 }, SH_o2 = { pan: 0, tilt: 0, hue: 0, spread: 0, int: 1 };
  function updateLightShow(dt) {
    if (!SHOW.built || !laserMesh) return;
    SHOW.t += dt;
    const t = SHOW.t, P = 9, prog = Math.floor(t / P) % 6, next = (prog + 1) % 6, ph = (t % P) / P;
    const mix = ph > 0.9 ? (ph - 0.9) / 0.1 : 0;     // die letzte Sekunde gleitet ins nächste Programm
    SHOW.fixtures.forEach(function (f, n) {
      showPattern(prog, f, t, SH_o);
      if (mix > 0) {
        showPattern(next, f, t, SH_o2);
        SH_o.pan += (SH_o2.pan - SH_o.pan) * mix; SH_o.tilt += (SH_o2.tilt - SH_o.tilt) * mix;
        SH_o.spread += (SH_o2.spread - SH_o.spread) * mix; SH_o.int += (SH_o2.int - SH_o.int) * mix;
        if (mix > 0.5) SH_o.hue = SH_o2.hue;
      }
      f.pan += (SH_o.pan - f.pan) * Math.min(1, dt * 10); f.tilt += (SH_o.tilt - f.tilt) * Math.min(1, dt * 10);
      f.col.setHSL(((SH_o.hue % 1) + 1) % 1, 1, 0.5);
      f.int = SH_o.int;
      // Richtung: quer über die Strecke (F), um die Senkrechte geschwenkt, dann geneigt
      SH_R.crossVectors(f.F, SH_up);
      f.dir.copy(f.F).multiplyScalar(Math.cos(f.pan)).addScaledVector(SH_R, Math.sin(f.pan)).multiplyScalar(Math.cos(f.tilt))
        .addScaledVector(SH_up, Math.sin(f.tilt)).normalize();
      SH_q.setFromUnitVectors(SH_up, f.dir);
      f.beam.quaternion.copy(SH_q); f.head.quaternion.copy(SH_q);
      f.yoke.rotation.y = Math.atan2(-f.dir.z, f.dir.x) - Math.PI / 2;
      f.beamMat.uniforms.uInt.value = 0.22 * f.int;
      f.lensMat.color.copy(f.col).multiplyScalar(0.4 + 0.6 * Math.min(1, f.int));
      // Laserfächer um den Kegel
      for (let l = 0; l < LASERS; l++) {
        const a = (l - (LASERS - 1) / 2) * SH_o.spread;
        SH_d.copy(f.F).multiplyScalar(Math.cos(f.pan + a)).addScaledVector(SH_R, Math.sin(f.pan + a)).multiplyScalar(Math.cos(f.tilt + 0.05 * l))
          .addScaledVector(SH_up, Math.sin(f.tilt + 0.05 * l)).normalize();
        SH_q.setFromUnitVectors(SH_up, SH_d);
        SH_m.compose(SH_p.set(f.x, f.h + 0.3, -f.y), SH_q, SH_s.set(1, 1, 1));
        laserMesh.setMatrixAt(n * LASERS + l, SH_m);
        SH_c.copy(f.col).offsetHSL(l * 0.03, 0, 0).multiplyScalar(0.55 * f.int);
        laserMesh.setColorAt(n * LASERS + l, SH_c);
      }
      // Lichtfleck, wo der Kegel den Boden trifft
      const gy = f.h - 3.6, sDist = f.dir.y < -0.03 ? (gy + 0.06 - (f.h + 0.3)) / f.dir.y : -1;
      if (sDist > 0 && sDist < BEAM_L) {
        const r = 0.6 + 2.6 * sDist / BEAM_L, stretch = 1 / Math.max(0.25, -f.dir.y);
        SH_q.setFromAxisAngle(SH_up, Math.atan2(-f.dir.z, f.dir.x));
        SH_m.compose(SH_p.set(f.x + f.dir.x * sDist, gy + 0.07, -f.y + f.dir.z * sDist), SH_q, SH_s.set(r * 2 * Math.min(stretch, 4), 1, r * 2));
        spotMesh.setMatrixAt(n, SH_m);
        spotMesh.setColorAt(n, SH_c.copy(f.col).multiplyScalar(0.9 * f.int * (1 - sDist / BEAM_L)));
      } else {
        SH_m.makeScale(0, 0, 0); spotMesh.setMatrixAt(n, SH_m);
      }
    });
    laserMesh.instanceMatrix.needsUpdate = true; laserMesh.instanceColor.needsUpdate = true;
    spotMesh.instanceMatrix.needsUpdate = true; spotMesh.instanceColor.needsUpdate = true;
  }

  // ------------------------------------------------------------------ Steinfeld (track.rock, Rundkurs)
  /* Schotter über die ganze Breite, rund 220 kleine Steine, über die man fährt (sie heben das Rad, schütteln die
   * Karosserie, versetzen und bremsen das Auto ein wenig), und 12 Felsbrocken, an denen man abprallt wie an einer
   * Mauer. Fester Zufall, also immer gleich. Steine: rockStep() je Bild, Felsbrocken: collideRocks() je Physikschritt. */
  let smallRocks = [], boulders = [];
  const ROCK_COUNT = 1100, BOULDERS = 0;
  const rockBox = { x0: 0, x1: 0, y0: 0, y1: 0 };
  const gravelMat = new THREE.MeshLambertMaterial({ map: noiseTexture('#7a7468', 0.3, 256, 140, 21) });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8d877c, roughness: 0.95, metalness: 0, flatShading: true, envMapIntensity: 0.4 });
  const rockGeo = (function () {
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, r = rng(9);   // 80 Dreiecke je Stein
    const seen = {};
    for (let k = 0; k < p.count; k++) {            // Ecken zufällig verschieben, gleiche Punkte gleich weit
      const key = p.getX(k).toFixed(3) + ',' + p.getY(k).toFixed(3) + ',' + p.getZ(k).toFixed(3);
      if (seen[key] === undefined) seen[key] = 0.78 + r() * 0.36;
      const f = seen[key];
      p.setXYZ(k, p.getX(k) * f, p.getY(k) * f, p.getZ(k) * f);
    }
    g.computeVertexNormals();
    return g;
  })();
  function buildRocks() {
    smallRocks = []; boulders = [];
    const N = track.N, hw = track.width / 2;
    if (!track.rock || !track.rock.some(function (v) { return v; })) return;
    ribbon(hw + 0.2, -hw - 0.2, 0.043, gravelMat, function (i) { return track.rock[i] === 1; });
    const r = rng(5150), idx = [];
    for (let i = 0; i < N; i++) if (track.rock[i]) idx.push(i);
    const at = function (i, off) { return { x: track.px[i] - track.ty[i] * off, y: track.py[i] + track.tx[i] * off }; };
    // Felsbrocken: abwechselnd an den Rand und in die Mitte, so dass immer ein Weg frei bleibt (Slalom).
    // Zurzeit keine (BOULDERS = 0): Der Benutzer wollte, dass man über alle Steine fahren kann.
    for (let j = 0; j < BOULDERS; j++) {
      const i = idx[Math.min(idx.length - 1, Math.floor(idx.length * (j + 0.5) / BOULDERS))];
      const side = j % 2 ? 1 : -1, mid = j % 3 === 1;
      const off = mid ? (r() - 0.5) * 4 : side * (5 + r() * 4);
      const p = at(i, off), rad = 0.9 + r() * 0.8;
      boulders.push({ x: p.x, y: p.y, r: rad, h: rad * (0.9 + r() * 0.5) });
    }
    // Steine in allen Grössen, alle überfahrbar: viele Kiesel, weniger mittlere, einzelne grosse (bis 45 cm Radius,
    // 30 cm hoch). Verteilung mit r()^2.4: die meisten klein.
    let tries = 0;
    while (smallRocks.length < ROCK_COUNT && tries++ < ROCK_COUNT * 6) {
      const i = idx[Math.floor(r() * idx.length)], off = (r() * 2 - 1) * (hw - 0.6), p = at(i, off + 0);
      const rad = 0.05 + Math.pow(r(), 2.4) * 0.4;
      if (boulders.some(function (b) { return Math.hypot(b.x - p.x, b.y - p.y) < b.r + rad + 0.6; })) continue;
      smallRocks.push({ x: p.x + (r() - 0.5) * 1.5 * track.tx[i], y: p.y + (r() - 0.5) * 1.5 * track.ty[i], r: rad, h: rad * (0.4 + r() * 0.3) });
    }
    rockBox.x0 = Infinity; rockBox.x1 = -Infinity; rockBox.y0 = Infinity; rockBox.y1 = -Infinity;
    smallRocks.concat(boulders).forEach(function (s) {
      rockBox.x0 = Math.min(rockBox.x0, s.x - 4); rockBox.x1 = Math.max(rockBox.x1, s.x + 4);
      rockBox.y0 = Math.min(rockBox.y0, s.y - 4); rockBox.y1 = Math.max(rockBox.y1, s.y + 4);
    });
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    // grosse Steine werfen Schatten, Kiesel nicht (spart die Hälfte der Dreiecke im Schattenbild)
    const bigOnes = smallRocks.filter(function (s) { return s.r >= 0.2; }), pebbles = smallRocks.filter(function (s) { return s.r < 0.2; });
    [[bigOnes, 0.62, true], [pebbles, 0.62, false], [boulders, 0.72, true]].forEach(function (set) {
      if (!set[0].length) return;
      const list = set[0], mesh = new THREE.InstancedMesh(rockGeo, rockMat, list.length);
      list.forEach(function (s, k) {
        const sy = s.h / set[1];                     // Mitte unter dem Boden, Spitze auf Höhe h
        e.set((r() - 0.5) * 0.4, r() * 6.28, (r() - 0.5) * 0.4); q.setFromEuler(e);
        m.compose(new THREE.Vector3(s.x, s.h - sy, -s.y), q, new THREE.Vector3(s.r, sy, s.r * (0.8 + r() * 0.3)));
        mesh.setMatrixAt(k, m);
        mesh.setColorAt(k, col.setHSL(0.08 + r() * 0.04, 0.06 + r() * 0.08, 0.36 + r() * 0.18));
      });
      mesh.castShadow = set[2]; mesh.receiveShadow = true;
      world.add(mesh);
    });
  }
  /* Höhe der kleinen Steine unter dem Punkt (x, y): Kuppe, in der Mitte h */
  function rockLift(x, y) {
    if (x < rockBox.x0 || x > rockBox.x1 || y < rockBox.y0 || y > rockBox.y1) return 0;
    let h = 0;
    for (let k = 0; k < smallRocks.length; k++) {
      const s = smallRocks[k], dx = x - s.x, dy = y - s.y, d2 = dx * dx + dy * dy, rr = s.r + 0.12;   // Reifen ist breit
      if (d2 < rr * rr) h = Math.max(h, s.h * (1 - d2 / (rr * rr)));
    }
    return h;
  }
  /* Felsbrocken: das Auto als Rechteck 4.3 × 2 m gegen Kreise, abprallen wie an der Leitplanke */
  function collideRocks() {
    if (!boulders.length || car.air || car.loop) return;
    if (car.x < rockBox.x0 || car.x > rockBox.x1 || car.y < rockBox.y0 || car.y > rockBox.y1) return;
    const arcade = ui.mode === 'arcade';
    for (let k = 0; k < boulders.length; k++) {
      const b = boulders[k], dx = b.x - car.x, dy = b.y - car.y;
      if (dx * dx + dy * dy > (b.r + 2.5) * (b.r + 2.5)) continue;
      const cos = Math.cos(car.psi), sin = Math.sin(car.psi);
      const lx = dx * cos + dy * sin, ly = -dx * sin + dy * cos;
      const cx = clamp(lx, -2.15, 2.15), cy = clamp(ly, -1.0, 1.0);
      let nlx = lx - cx, nly = ly - cy, d = Math.hypot(nlx, nly);
      if (d >= b.r) continue;
      let pen;
      if (d < 1e-4) {                               // Mitte im Auto: kürzester Weg hinaus
        const px = 2.15 - Math.abs(lx), py = 1.0 - Math.abs(ly);
        if (px < py) { nlx = Math.sign(lx) || 1; nly = 0; pen = px + b.r; } else { nlx = 0; nly = Math.sign(ly) || 1; pen = py + b.r; }
      } else { nlx /= d; nly /= d; pen = b.r - d; }
      const nx = nlx * cos - nly * sin, ny = nlx * sin + nly * cos;   // vom Auto zum Brocken
      car.x -= nx * pen; car.y -= ny * pen;
      const ccx = cx * cos - cy * sin, ccy = cx * sin + cy * cos;      // Berührpunkt relativ zur Mitte
      car.psi += clamp((ccy * nx - ccx * ny) * pen / (ccx * ccx + ccy * ccy + 1) * 0.8, -0.05, 0.05);
      let vx = arcade ? Math.cos(car.theta) * car.s : car.vx, vy = arcade ? Math.sin(car.theta) * car.s : car.vy;
      const vn = vx * nx + vy * ny;
      if (vn <= 0) continue;
      vx -= 1.35 * vn * nx; vy -= 1.35 * vn * ny;  // prallt etwas mehr ab als an der Leitplanke
      const sp0 = Math.hypot(vx, vy), f = sp0 > 0.01 ? Math.max(0, 1 - 0.3 * vn / sp0) : 1;
      vx *= f; vy *= f;
      car.vx = vx; car.vy = vy;
      if (arcade) {
        const sp = Math.hypot(vx, vy), fwd = vx * cos + vy * sin >= 0;
        car.s = fwd ? sp : -sp;
        if (sp > 0.2) car.theta = fwd ? Math.atan2(vy, vx) : Math.atan2(-vy, -vx);
      } else car.r *= 0.9;
      if (vn > wallHit) wallHit = vn;
      DS.Audio.rock(clamp(vn / 10, 0.3, 1)); DS.Audio.hit(vn * 0.6);
      const hx = car.x + ccx, hy = car.y + ccy;
      for (let n = Math.min(12, Math.round(vn * 2)); n > 0; n--) smoke.emit(hx, hy, vx * 0.3, vy * 0.3, S_DUST, car.z);
      for (let n = Math.min(10, Math.round(vn)); n > 0; n--) spray.emitV(hx, hy, car.z + 0.4, (Math.random() - 0.5) * 6 - nx * 3,
        (Math.random() - 0.5) * 6 - ny * 3, 2 + Math.random() * 4, C_CHIP, 0.05 + Math.random() * 0.05);
    }
  }

  // ------------------------------------------------------------------ Furt: tiefes Wasser mit Spiegelung
  /* Wasserfläche auf track.fordLevel über allen Abschnitten mit track.ford. Eigener Shader: Wellen aus sechs
   * Wellenzügen, echte Spiegelung (die Szene wird von einer gespiegelten Kamera in waterRT gerendert, nur oben über
   * dem Wasser), Fresnel, Sonnenglitzern, Schaum am Ufer (Attribut depth = Wassertiefe), Farbe je nach Tiefe. */
  const waterRT = new THREE.WebGLRenderTarget(256, 256);
  const mirrorCam = new THREE.PerspectiveCamera();
  const waterU = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    tRefl: { value: null }, uTexMat: { value: new THREE.Matrix4() }, uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color(0xffd6a0) },
    uDeep: { value: new THREE.Color(0x0c3138) }, uShallow: { value: new THREE.Color(0x3d8a83) }
  }]);
  waterU.tRefl.value = waterRT.texture;
  waterU.uSunDir.value.copy(SUN_DIR);
  const waterMat = new THREE.ShaderMaterial({
    uniforms: waterU, transparent: true, fog: true,
    vertexShader: ['uniform mat4 uTexMat;', 'attribute float depth;', 'varying vec4 vMir;', 'varying vec3 vW;', 'varying float vDepth;', '#include <fog_pars_vertex>', 'void main() {', '  vec4 w = modelMatrix * vec4(position, 1.0);', '  vW = w.xyz; vDepth = depth; vMir = uTexMat * w;', '  vec4 mvPosition = viewMatrix * w;', '  gl_Position = projectionMatrix * mvPosition;', '  #include <fog_vertex>', '}'].join('\n'),
    fragmentShader: ['uniform sampler2D tRefl;', 'uniform float uTime;', 'uniform vec3 uSunDir, uSunCol, uDeep, uShallow;', 'varying vec4 vMir;', 'varying vec3 vW;', 'varying float vDepth;', '#include <fog_pars_fragment>', 'void main() {', '  vec2 p = vW.xz, g = vec2(0.0);', '  // Wellen: fünf Wellenzüge in verschiedenen Richtungen, Steigung analytisch', '  #define WAVE(dx, dz, f, a, s) { vec2 d = normalize(vec2(dx, dz)); g += d * (a * f * cos(dot(d, p) * f + uTime * s)); }', '  WAVE(1.0, 0.3, 1.6, 0.022, 1.5)', '  WAVE(-0.4, 1.0, 2.7, 0.013, 2.0)', '  WAVE(0.7, -0.8, 5.1, 0.007, 2.8)', '  WAVE(-1.0, -0.2, 8.9, 0.0035, 3.6)', '  WAVE(0.25, 1.0, 14.3, 0.0018, 4.7)', '  WAVE(-0.6, 0.6, 23.0, 0.0009, 6.1)', '  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));', '  vec3 V = normalize(cameraPosition - vW);', '  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, V), 0.0), 5.0);', '  vec4 mc = vMir;', '  mc.xy += n.xz * mc.w * 0.045;                    // Spiegelbild von den Wellen verzerrt', '  vec3 refl = texture2DProj(tRefl, mc).rgb;', '  float dF = clamp(vDepth / 0.36, 0.0, 1.0);', '  vec3 body = mix(uShallow, uDeep, dF);', '  vec3 col = mix(body, refl, clamp(fres + 0.22, 0.0, 1.0));', '  vec3 R = reflect(-V, n);', '  float s = max(dot(R, uSunDir), 0.0);', '  col += uSunCol * (pow(s, 900.0) * 9.0 + pow(s, 90.0) * 0.6 + pow(s, 12.0) * 0.08);   // Sonnenglitzern', '  float foam = smoothstep(0.07, 0.0, vDepth) * (0.55 + 0.45 * sin(vW.x * 6.0 + uTime * 1.9) * sin(vW.z * 5.0 - uTime * 1.4));', '  col = mix(col, vec3(0.93, 0.95, 0.96), clamp(foam, 0.0, 1.0) * 0.75);', '  float alpha = clamp(mix(0.62, 0.98, fres) + dF * 0.2 + foam * 0.5, 0.0, 1.0);', '  gl_FragColor = vec4(col, alpha);', '  #include <tonemapping_fragment>', '  #include <colorspace_fragment>', '  #include <fog_fragment>', '}'].join('\n')
  });
  let fordMesh = null;
  const fordC = new THREE.Vector3();
  function buildFord() {
    fordMesh = null;
    if (!track.ford || !track.ford.some(function (v) { return v; })) return;
    const N = track.N, hw = track.width / 2 + 0.6, W = track.fordLevel, S = 10, pos = [], dep = [];
    let n = 0;
    fordC.set(0, W, 0);
    const vtx = function (i, end, off) {
      const k = (i + end) % N, x = track.px[k] - track.ty[k] * off, y = track.py[k] + track.tx[k] * off;
      pos.push(x, W, -y); dep.push(Math.max(0, W - track.hAt(i, end, off)));
    };
    for (let i = 0; i < N; i++) {
      if (!track.ford[i]) continue;
      fordC.x += track.px[i]; fordC.z -= track.py[i]; n++;
      for (let s = 0; s < S; s++) {
        const oL = hw - 2 * hw * s / S, oR = hw - 2 * hw * (s + 1) / S;
        vtx(i, 0, oR); vtx(i, 1, oR); vtx(i, 1, oL);
        vtx(i, 0, oR); vtx(i, 1, oL); vtx(i, 0, oL);
      }
    }
    fordC.x /= n; fordC.z /= n;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('depth', new THREE.Float32BufferAttribute(dep, 1));
    geo.computeBoundingSphere();
    fordMesh = new THREE.Mesh(geo, waterMat);
    fordMesh.renderOrder = 3;
    world.add(fordMesh);
  }
  const reflPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const rV = new THREE.Vector3(), rT = new THREE.Vector3(), rU = new THREE.Vector3();
  /* Spiegelbild für das Wasser rendern, nur wenn die Furt in der Nähe ist */
  const waterFrustum = new THREE.Frustum(), waterPV = new THREE.Matrix4();
  function renderWater(dt, always) {                 // always: auch ausser Sicht, zum Vorwärmen
    if (!fordMesh) return;
    waterU.uTime.value += dt;
    if (!always && camera.position.distanceTo(fordC) > 450) return;
    camera.updateMatrixWorld();
    waterPV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    waterFrustum.setFromProjectionMatrix(waterPV);
    if (!always && !waterFrustum.intersectsObject(fordMesh)) return;   // Furt nicht im Bild: keine Spiegelung rechnen
    const W = track.fordLevel;
    camera.updateMatrixWorld();
    mirrorCam.copy(camera);
    rV.copy(camera.position); rV.y = 2 * W - rV.y;
    camera.getWorldDirection(rT).add(camera.position); rT.y = 2 * W - rT.y;
    rU.copy(camera.up); rU.y = -rU.y;
    mirrorCam.position.copy(rV); mirrorCam.up.copy(rU); mirrorCam.lookAt(rT);
    mirrorCam.layers.set(0);                        // Partikel und Lichtshow (Ebene 1) nicht spiegeln
    mirrorCam.updateMatrixWorld();
    mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
    mirrorCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    waterU.uTexMat.value.copy(BIAS).multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse);
    reflPlane.constant = -W;
    const bg = scene.background;
    scene.background = ui.cam === 'chase' ? SKY : SKY_TOP;     // von oben spiegelt sich der Himmel über dem Auto
    fordMesh.visible = false;
    skyDome.position.copy(mirrorCam.position);
    renderer.shadowMap.autoUpdate = false;
    renderer.clippingPlanes = [reflPlane];
    renderer.setRenderTarget(waterRT);
    renderer.clear();
    renderer.render(scene, mirrorCam);
    renderer.setRenderTarget(null);
    renderer.clippingPlanes = [];
    renderer.shadowMap.autoUpdate = true;
    fordMesh.visible = true;
    scene.background = bg;
    skyDome.position.copy(camera.position);
  }

  // ------------------------------------------------------------------ Sumpf (track.dirt, nur Rundkurs)
  /* Schlamm deckt die ganze Fahrbahn samt Randlinien. An den Enden unregelmässige Flecken, damit keine gerade Kante
   * entsteht. Schlammlöcher mit brauner Brühe legt buildPuddles() dazu (p.mud). */
  const mudMat = new THREE.MeshLambertMaterial({ map: noiseTexture('#4e3c29', 0.28, 256, 60, 13) });
  function buildMud() {
    const N = track.N, hw = track.width / 2;
    if (!track.dirt.some(function (v) { return v; })) return;
    ribbon(hw + 0.2, -hw - 0.2, 0.043, mudMat, function (i) { return track.dirt[i] === 1; });
    const r = rng(77), pos = [], idx = [];
    for (let i = 0; i < N; i++) {
      if (track.dirt[i] === track.dirt[(i - 1 + N) % N]) continue;      // Anfang oder Ende des Sumpfs
      for (let k = 0; k < 7; k++) {
        const off = -hw + 1.5 + (2 * hw - 3) * (k + r() * 0.6) / 7, len = 2 + r() * 4.5, wid = 1.6 + r() * 2;
        const along = (r() - 0.5) * 3;
        const cx = track.px[i] + track.tx[i] * along - track.ty[i] * off, cy = track.py[i] + track.ty[i] * along + track.tx[i] * off;
        const b = pos.length / 3, M = 20;
        pos.push(cx, 0.041, -cy);
        const ph = r() * 6.28;
        for (let m = 0; m < M; m++) {
          const a = m / M * Math.PI * 2, f = 1 + 0.18 * Math.sin(3 * a + ph) + 0.1 * Math.sin(5 * a + ph * 2);
          const ax = Math.cos(a) * len * f, ay = Math.sin(a) * wid * f;
          pos.push(cx + track.tx[i] * ax - track.ty[i] * ay, 0.041, -(cy + track.ty[i] * ax + track.tx[i] * ay));
          idx.push(b, b + 1 + m, b + 1 + (m + 1) % M);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const uv = []; for (let k = 0; k < pos.length; k += 3) uv.push(pos[k] / 16, -pos[k + 2] / 16);
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mudMat);
    mesh.receiveShadow = true;
    world.add(mesh);
  }

  // ------------------------------------------------------------------ Wasserpfützen
  /* Auf jeder Strecke liegen Pfützen, rund eine je 170 m, immer an denselben Stellen (fester Zufall je Strecke).
   * Nicht auf Rampen, Lücken, Brücken, in der Steilwand, an Kreuzungen und am Start. Fahren die Räder hindurch,
   * spritzt es (simulate), es platscht (DS.Audio.splash), der Controller vibriert kurz und die Reifen ziehen danach
   * rund 30 m nasse Spuren. Die Fahrphysik merkt nichts davon. Schalter «Wasserpfützen» im Panel. */
  let puddles = [];
  const puddleGroup = new THREE.Group();
  const puddleMats = {
    water: new THREE.MeshStandardMaterial({ color: 0x2c3f4d, roughness: 0.04, metalness: 0.15, transparent: true,
      opacity: 0.9, depthWrite: false, envMapIntensity: 0.95 }),
    wet: new THREE.MeshLambertMaterial({ color: 0x2b2f34, transparent: true, opacity: 0.5, depthWrite: false }),
    mudWater: new THREE.MeshStandardMaterial({ color: 0x4a3a28, roughness: 0.06, metalness: 0.1, transparent: true,
      opacity: 0.9, depthWrite: false, envMapIntensity: 1.0 }),           // braunes, aber spiegelndes Wasser
    mudWet: new THREE.MeshLambertMaterial({ color: 0x2a1e13, transparent: true, opacity: 0.6, depthWrite: false })
  };
  function puddleShape(p, a) {                    // Umriss: Ellipse mit welligem Rand, Faktor in Richtung a
    return 1 + p.k1 * Math.sin(2 * a + p.a1) + p.k2 * Math.sin(3 * a + p.a2) + p.k3 * Math.sin(5 * a + p.a3);
  }
  function buildPuddles() {
    puddles = [];
    world.add(puddleGroup);
    puddleGroup.clear();
    puddleGroup.visible = ui.puddles;
    const N = track.N, hw = track.width / 2, r = rng(4021 + ui.track * 977);
    const banned = new Uint8Array(N);
    const ban = function (i0, i1) { for (let k = i0; k <= i1; k++) banned[((k % N) + N) % N] = 1; };
    track.jumps.forEach(function (j) { ban(j.start - 25, j.start + ((j.end - j.start + N) % N) + 15); });
    for (let i = 0; i < N; i++) {
      if (track.gap[i] || track.span[i] || track.bank[i] || track.loopAt[i] || track.dirt[i]) ban(i - 10, i + 10);
      if (track.ford[i]) ban(i - 30, i + 30);
      if (track.rock[i]) ban(i - 10, i + 10);
      if (track.crossings.some(function (c) { return Math.hypot(track.px[i] - c.x, track.py[i] - c.y) < c.radius + 15; })) banned[i] = 1;
    }
    ban(-20, 30);                                   // Start und Ziel frei lassen
    const s = { h: 0, gap: false, gl: 0, b: 0, lx: 0, ly: 0, seg: 0, lat: 0 };   // surf ist hier noch nicht angelegt
    const count = Math.max(4, Math.round(track.length / 170));
    // Im Sumpf keine Pfützen (Wunsch des Benutzers). Der Code für Pfützen mit braunem Wasser (p.mud) bleibt:
    // MUD_PUDDLES > 0 legt so viele in den Sumpf.
    const mudIdx = [];
    for (let i = 0; i < N; i++) if (track.dirt[i]) mudIdx.push(i);
    const want = [];
    const MUD_PUDDLES = 0;
    if (mudIdx.length > 40) for (let k = 0; k < MUD_PUDDLES; k++) want.push({ i: mudIdx[Math.floor(mudIdx.length * (k + 0.5) / MUD_PUDDLES)], mud: true });
    for (let k = 0; k < count + want.length; k++) {
      const pre = k < want.length ? want[k] : null;
      let i = pre ? pre.i : Math.floor(N * (k - want.length + 0.3 + r() * 0.4) / count), tries = 0;
      if (pre) {
        addPuddle(i, true);
        continue;
      }
      const free = function (c) { for (let d = -6; d <= 6; d++) if (banned[((c + d) % N + N) % N]) return false; return true; };
      while (!free(i) && tries++ < 80) i = (i + 3) % N;
      if (!free(i)) continue;
      if (track.hasHeight) {
        track.surface(track.px[i], track.py[i], s);
        if (Math.abs(s.hs || 0) > 0.06) continue;   // nicht auf steilen Stücken
      }
      addPuddle(i, false);
    }
    function addPuddle(i, isMud) {
      const rx = isMud ? 3 + r() * 2.2 : 2.6 + r() * 3.6, ry = isMud ? 2 + r() * 1.6 : 1.8 + r() * 2.4;
      const off = (r() * 2 - 1) * Math.max(0, hw - ry * 1.3 - 1.0);
      const p = {
        cx: track.px[i] - track.ty[i] * off, cy: track.py[i] + track.tx[i] * off, ux: track.tx[i], uy: track.ty[i],
        rx: rx, ry: ry, h: 0, mud: isMud, k1: 0.06 + r() * 0.1, a1: r() * 6.28, k2: 0.04 + r() * 0.08, a2: r() * 6.28,
        k3: 0.02 + r() * 0.04, a3: r() * 6.28
      };
      p.R = Math.max(rx, ry) * 1.35 + 0.5;
      if (track.hasHeight) { track.surface(p.cx, p.cy, s); p.h = s.h; }
      puddles.push(p);
      [['wet', 1.22, 0.040], ['water', 1, 0.047]].forEach(function (lay) {
        const M = 56, pos = [p.cx, p.h + lay[2], -p.cy], idx = [];
        for (let m = 0; m < M; m++) {
          const a = m / M * Math.PI * 2, f = puddleShape(p, a) * lay[1];
          const ax = Math.cos(a) * rx * f, ay = Math.sin(a) * ry * f;
          const x = p.cx + p.ux * ax - p.uy * ay, y = p.cy + p.uy * ax + p.ux * ay;
          let h = p.h;
          if (track.hasHeight) { track.surface(x, y, s, p.h); h = s.h; }
          pos.push(x, h + lay[2], -y);
          idx.push(0, 1 + m, 1 + (m + 1) % M);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        const mesh = new THREE.Mesh(geo, puddleMats[isMud ? (lay[0] === 'water' ? 'mudWater' : 'mudWet') : lay[0]]);
        mesh.receiveShadow = true;
        mesh.renderOrder = lay[0] === 'water' ? 2 : 1;
        puddleGroup.add(mesh);
      });
    }
  }
  /* Pfütze unter dem Punkt (x, y) auf Höhe z, sonst null */
  function puddleAt(x, y, z) {
    for (let k = 0; k < puddles.length; k++) {
      const p = puddles[k], dx = x - p.cx, dy = y - p.cy;
      if (dx * dx + dy * dy > p.R * p.R || Math.abs(z - p.h) > 1) continue;
      const u = (dx * p.ux + dy * p.uy) / p.rx, v = (-dx * p.uy + dy * p.ux) / p.ry;
      if (Math.hypot(u, v) <= puddleShape(p, Math.atan2(v, u))) return p;
    }
    return null;
  }

  // ------------------------------------------------------------------ Raketen-Platten
  /* Rund zehn farbig blinkende Platten am Boden je Strecke, mal links, mal rechts, mal in der Mitte, fester Zufall je
   * Strecke (immer am selben Ort). Wer darüberfährt, bekommt 3 Raketen (höchstens 9). Die Platte erlischt und ist nach
   * 1 s wieder aktiv. Aufsammeln und Blinken: updatePads() je Bild. */
  const PAD = { count: 10, half: 1.7, give: 3, max: 3, off: 1.0 };
  let pads = [];
  const padGroup = new THREE.Group();
  const padTex = (function () {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(255,255,255,0.32)'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#fff'; g.lineWidth = 18; g.strokeRect(12, 12, 232, 232);
    g.lineWidth = 6; g.strokeRect(36, 36, 184, 184);
    g.fillStyle = '#fff';                            // Fragezeichen: zufälliges Power-Up. Oben zeigt in Fahrtrichtung (+x)
    g.save(); g.translate(128, 128); g.rotate(Math.PI / 2);
    g.font = '900 170px system-ui, -apple-system, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('?', 0, 8);
    g.restore();
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
  })();
  const padGlowTex = (function () {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 10, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const padBaseGeo = new THREE.BoxGeometry(2 * PAD.half + 0.4, 0.07, 2 * PAD.half + 0.4);
  const padTopGeo = new THREE.PlaneGeometry(2 * PAD.half, 2 * PAD.half).rotateX(-Math.PI / 2);
  const padGlowGeo = new THREE.PlaneGeometry(7.5, 7.5).rotateX(-Math.PI / 2);
  const padBaseMat = new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.55, metalness: 0.6 });

  function buildPads() {
    pads = [];
    world.add(padGroup);
    padGroup.clear();
    const N = track.N, hw = track.width / 2, r = rng(7717 + ui.track * 131);
    const banned = new Uint8Array(N);
    const ban = function (i0, i1) { for (let k = i0; k <= i1; k++) banned[((k % N) + N) % N] = 1; };
    track.jumps.forEach(function (j) { ban(j.start - 12, j.start + ((j.lip - j.start + N) % N) + 4); ban(j.lip, j.end + 6); });
    for (let i = 0; i < N; i++) {
      if (track.gap[i] || track.span[i] || track.bank[i] || track.loopAt[i] || track.rock[i]) ban(i - 6, i + 6);
      if (track.ford[i]) ban(i - 12, i + 12);
      if (track.crossings.some(function (c) { return Math.hypot(track.px[i] - c.x, track.py[i] - c.y) < c.radius + 10; })) banned[i] = 1;
    }
    ban(-8, 12);                                    // nicht direkt auf der Startlinie
    const s = { h: 0, gap: false, gl: 0, b: 0, lx: 0, ly: 0, seg: 0, lat: 0 };
    if (track.hasHeight) for (let i = 0; i < N; i++) {          // nicht auf steilen Stücken
      const hb = track.hAt((i - 1 + N) % N, 0, 0), hf = track.hAt((i + 1) % N, 0, 0);
      if (Math.abs(hf - hb) / (2 * track.ds) > 0.1) banned[i] = 1;
    }
    const free = function (c) { for (let d = -3; d <= 3; d++) if (banned[((c + d) % N + N) % N]) return false; return true; };
    // Seiten: je vier links und rechts, zwei in der Mitte, gemischt
    const sides = [1, -1, 1, -1, 1, -1, 1, -1, 0, 0];
    for (let k = sides.length - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)), t = sides[k]; sides[k] = sides[j]; sides[j] = t; }
    const taken = [], minGap = Math.round(N / PAD.count * 0.45);
    const farEnough = function (c) { return taken.every(function (q) { const d = Math.abs(c - q); return Math.min(d, N - d) >= minGap; }); };
    for (let k = 0; k < PAD.count; k++) {
      const want = Math.floor(N * (k + 0.5 + (r() - 0.5) * 0.4) / PAD.count) % N;
      let i = -1;
      for (let d = 0; d < N / 2 && i < 0; d++) {     // nächste freie Stelle, vorwärts und rückwärts
        const c1 = (want + d) % N, c2 = (want - d + N) % N;
        if (free(c1) && farEnough(c1)) i = c1; else if (free(c2) && farEnough(c2)) i = c2;
      }
      if (i < 0) continue;
      taken.push(i);
      const ux = track.tx[i], uy = track.ty[i];
      const sd = sides[k % sides.length];
      let off = sd === 0 ? (r() - 0.5) * 1.6 : sd * (3.4 + r() * 4.0);
      let x = track.px[i] - uy * off, y = track.py[i] + ux * off;
      const wet = function () { return puddles.some(function (p) { return Math.hypot(p.cx - x, p.cy - y) < p.R + PAD.half + 1; }); };
      if (wet()) { off = -off || 4; x = track.px[i] - uy * off; y = track.py[i] + ux * off; }   // nicht in eine Pfütze
      if (wet()) { off = 0; x = track.px[i]; y = track.py[i]; }
      let h = 0, pitch = 0;
      if (track.hasHeight) {
        const z0 = track.hAt(i, 0, 0);
        track.surface(x, y, s, z0); h = s.h;
        track.surface(x + ux * 1.6, y + uy * 1.6, s, z0); const hf = s.h;
        track.surface(x - ux * 1.6, y - uy * 1.6, s, z0); const hb = s.h;
        pitch = Math.atan2(hf - hb, 3.2);
      }
      const g = new THREE.Group();
      g.rotation.order = 'YZX';
      g.rotation.set(0, Math.atan2(uy, ux), pitch);
      g.position.set(x, h + 0.03, -y);
      const base = new THREE.Mesh(padBaseGeo, padBaseMat); base.receiveShadow = true;
      const topM = new THREE.MeshBasicMaterial({ map: padTex, color: 0xffffff, transparent: true, depthWrite: false, polygonOffset: true,
        polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const top = new THREE.Mesh(padTopGeo, topM); top.position.y = 0.045; top.renderOrder = 3;
      const glowM = new THREE.MeshBasicMaterial({ map: padGlowTex, color: 0xffffff, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0.6 });
      const glow = new THREE.Mesh(padGlowGeo, glowM); glow.position.y = 0.02; glow.renderOrder = 2; glow.layers.set(1);
      g.add(base, top, glow);
      padGroup.add(g);
      pads.push({ x: x, y: y, h: h, ux: ux, uy: uy, i: i, k: k, off: 0, g: g, topM: topM, glowM: glowM, pop: 0 });
    }
  }

  // ------------------------------------------------------------------ Nebel auf der Lippe des Ziel-Kickers
  /* Wunsch: «dichten Nebel beim Zielsprung, so dass man nicht sieht … nur ganz oben beim Kicker (Lippe) ein paar Meter
   * dick». Eine Nebelbank aus weichen Wolken (Sprites) sitzt auf der Kante: von FOG.a0 bis FOG.a1 Meter um die Lippe
   * entlang der Strecke, quer FOG.half Meter, in der Höhe von FOG.z0 bis FOG.z1 um die Kantenhöhe. Von der Rampe aus sieht
   * man die Landung nicht. Wer durchfährt, schiebt die Wolken zur Seite, und solange die Kamera drin steckt, wird das
   * ganze Bild weiss (fogVeil). Nur bei Sprüngen mit fog: true (Rundkurs, Ziel-Kicker). */
  const FOG = { a0: -4.5, a1: 1.5, half: 13, z0: -3.2, z1: 4.5, puffs: 110, soft: 1.8 };
  const fogGroup = new THREE.Group();
  let fogBank = null;
  const fogTex = (function () {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), r = rng(9091);
    for (let k = 0; k < 14; k++) {                   // mehrere weiche Flecken: wolkiger Rand
      const x = 64 + (r() - 0.5) * 44, y = 64 + (r() - 0.5) * 44, rad = 22 + r() * 30;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(255,255,255,0.42)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    }
    const t = new THREE.CanvasTexture(c); return t;
  })();
  function buildFogBank() {
    fogBank = null;
    world.add(fogGroup);
    fogGroup.clear();
    const j = track.jumps.find(function (q) { return q.fog; });
    if (!j) return;
    const i = j.lip, tx = track.tx[i], ty = track.ty[i], h = j.height, r = rng(5150 + ui.track);
    const fb = { x: track.px[i], y: track.py[i], tx: tx, ty: ty, h: h, puffs: [] };
    for (let k = 0; k < FOG.puffs; k++) {
      const a = FOG.a0 + r() * (FOG.a1 - FOG.a0), lat = (r() * 2 - 1) * (FOG.half - 2), z = h + FOG.z0 + 0.6 + Math.pow(r(), 1.4) * (FOG.z1 - FOG.z0 - 1.2);
      const x = fb.x + tx * a - ty * lat, y = fb.y + ty * a + tx * lat, size = 5 + r() * 6;
      const shade = 0.86 + r() * 0.1;
      const mat = new THREE.SpriteMaterial({ map: fogTex, color: new THREE.Color(shade, shade * 0.97, shade * 0.94), transparent: true,
        depthWrite: false, opacity: 0.55 + r() * 0.3, rotation: r() * 6.28 });
      const sp = new THREE.Sprite(mat);
      sp.scale.set(size, size * 0.8, 1);
      sp.position.set(x, z, -y);
      sp.renderOrder = 4;
      fogGroup.add(sp);
      fb.puffs.push({ sp: sp, x: x, y: y, z: z, ox: 0, oy: 0, oz: 0, vx: 0, vy: 0, vz: 0, spin: (r() - 0.5) * 0.15, ph: r() * 6.28, op: mat.opacity });
    }
    fogBank = fb;
  }
  // Schleier vor der Kamera, solange sie im Nebel steckt (Bildschirmfläche, eigener Shader mit wandernden Schwaden)
  const fogVeil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { uAlpha: { value: 0 }, uTime: { value: 0 }, uColor: { value: new THREE.Color(0xe6ded4) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: [
      'uniform float uAlpha; uniform float uTime; uniform vec3 uColor; varying vec2 vUv;',
      'float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
      'float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
      '  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }',
      'void main() {',
      '  if (uAlpha < 0.003) discard;',
      '  vec2 p = vUv * vec2(5.0, 3.0);',
      '  float w = 0.6 * n(p + vec2(uTime * 0.9, uTime * 0.3)) + 0.4 * n(p * 2.1 - vec2(uTime * 1.4, 0.0));',
      '  gl_FragColor = vec4(uColor * (0.92 + 0.12 * w), clamp(uAlpha * (0.82 + 0.3 * w), 0.0, 1.0));',
      '}'].join('\n'),
    transparent: true, depthTest: false, depthWrite: false
  }));
  fogVeil.frustumCulled = false; fogVeil.renderOrder = 1000; fogVeil.layers.set(1);
  scene.add(fogVeil);
  const fogSm = function (v, e0, e1) { const t = clamp((v - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  function fogInside(x, y, z, soft) {               // 0..1: wie tief ein Punkt in der Nebelbank steckt
    const fb = fogBank, dx = x - fb.x, dy = y - fb.y;
    const a = dx * fb.tx + dy * fb.ty, lat = -dx * fb.ty + dy * fb.tx, hz = z - fb.h;
    return fogSm(a, FOG.a0 - soft, FOG.a0 + soft) * (1 - fogSm(a, FOG.a1 - soft, FOG.a1 + soft))
      * (1 - fogSm(Math.abs(lat), FOG.half - soft, FOG.half + soft))
      * fogSm(hz, FOG.z0 - soft, FOG.z0 + soft) * (1 - fogSm(hz, FOG.z1 - soft, FOG.z1 + soft));
  }
  /* Nebelfetzen (Wunsch: «wenn ich durch den Nebel springe, dann sollten Nebelfetzen mit dem Auto mitfliegen»): Wer durch die Bank
   * fährt, nimmt Fetzen an Dach, Flanken und Heck mit. Sie folgen dem Auto erst ganz, dann immer weniger (der Fahrtwind reisst sie nach
   * hinten ab), wachsen und lösen sich auf. Gilt für alle Autos. Fester Vorrat, gleiches Material wie die Bank, also kein neuer Shader. */
  const wispTex = (function () {                    // zerrissene Schwaden: viele dünne, gebogene Fäden statt weicher Bälle
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), r = rng(4417);
    g.lineCap = 'round';
    for (let k = 0; k < 26; k++) {
      let x = 26 + r() * 50, y = 40 + r() * 48, a = (r() - 0.5) * 0.9;
      const bend = (r() - 0.5) * 0.22, wide = 2 + r() * 7, n = 9 + Math.floor(r() * 10);
      for (let i = 0; i < n; i++) {
        const f = Math.sin((i + 0.5) / n * Math.PI), rad = wide * (0.4 + f) + 1.5, edge = Math.max(0, 1 - Math.pow(Math.hypot(x - 64, y - 64) / 58, 3));
        const gr = g.createRadialGradient(x, y, 0, x, y, rad);
        gr.addColorStop(0, 'rgba(255,255,255,' + (0.3 * f * edge).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
        a += bend; x += Math.cos(a) * 4.2; y += Math.sin(a) * 4.2;
      }
    }
    return new THREE.CanvasTexture(c);
  })();
  const wisps = [], WISP = { n: 130, rate: 40, cling: 1.0 };
  let wispNext = 0;
  for (let k = 0; k < WISP.n; k++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: wispTex, color: new THREE.Color(0.88, 0.84, 0.79), transparent: true, depthWrite: false, opacity: 0 }));
    sp.visible = false; sp.renderOrder = 5; sp.layers.set(1);
    scene.add(sp);
    wisps.push({ sp: sp, g: null, t: 0, life: 1, size: 1, op: 0, spin: 0, vx: 0, vy: 0, vz: 0 });
  }
  const wispAt = new THREE.Vector3();
  function wispSource(g, dt, on) {                    // g = Gruppe eines Autos, on = sichtbar
    const u = g.userData, p = g.position;
    if (!u.wisp) u.wisp = { x: p.x, y: p.y, z: p.z, dx: 0, dy: 0, dz: 0, cling: 0, acc: 0 };
    const w = u.wisp;
    w.dx = p.x - w.x; w.dy = p.y - w.y; w.dz = p.z - w.z; w.x = p.x; w.y = p.y; w.z = p.z;
    const d = Math.hypot(w.dx, w.dy, w.dz);
    if (d > 8) { w.dx = w.dy = w.dz = 0; w.cling = 0; return; }      // versetzt (Neustart): Fetzen bleiben, wo sie sind
    if (!on || d < 3 * dt) { w.cling = 0; return; }
    w.cling = fogInside(p.x, -p.z, p.y + 0.8, 1) > 0.15 ? 1 : Math.max(0, w.cling - dt / WISP.cling);
    w.acc += WISP.rate * w.cling * dt;
    while (w.acc >= 1) {
      w.acc -= 1;
      const q = wisps[wispNext++ % WISP.n], R = Math.random, side = R() < 0.5 ? -1 : 1, top = R() < 0.45;
      wispAt.set(-2.3 + R() * 2.6, top ? 1.35 + R() * 0.35 : 0.35 + R() * 0.8, top ? (R() - 0.5) * 1.7 : side * (0.95 + R() * 0.3));
      g.localToWorld(wispAt);
      q.g = g; q.t = 0; q.life = 0.7 + R() * 1.0; q.size = 0.6 + R() * 0.9; q.op = (0.3 + R() * 0.35) * (0.4 + 0.6 * w.cling); q.spin = (R() - 0.5) * 2;
      q.vx = (R() - 0.5) * 1.6; q.vy = 0.2 + R() * 0.9; q.vz = (R() - 0.5) * 1.6;
      q.sp.position.copy(wispAt); q.sp.material.rotation = R() * 6.28; q.sp.visible = true;
    }
  }
  function updateWisps(dt) {
    if (fogBank && dt > 0) {
      wispSource(carView.group, dt, carView.group.visible);
      net.remotes.forEach(function (r) { wispSource(r.group, dt, r.visible); });
    }
    for (let k = 0; k < WISP.n; k++) {
      const q = wisps[k], sp = q.sp;
      if (!q.g) continue;
      q.t += dt;
      const a = q.t / q.life, w = q.g.userData.wisp;
      if (a >= 1 || !fogBank) { q.g = null; sp.visible = false; continue; }
      const follow = 1 - 0.14 * a;                // hängt erst am Auto, bleibt dann zurück
      sp.position.x += w.dx * follow + q.vx * dt; sp.position.y += w.dy * follow + q.vy * dt; sp.position.z += w.dz * follow + q.vz * dt;
      sp.material.rotation += q.spin * dt;
      const s = q.size * (1 + 1.9 * a);
      sp.scale.set(s * 1.7, s, 1);
      const near = fogSm(sp.position.distanceTo(camera.position), 1.5, 5);      // nie als weisse Wand vor der Kamera
      sp.material.opacity = q.op * near * Math.min(1, a * 9) * (1 - a) * 1.5;
    }
  }
  function updateFog(dt) {
    updateWisps(dt);
    const u = fogVeil.material.uniforms;
    u.uTime.value += dt;
    if (!fogBank) { u.uAlpha.value = 0; return; }
    const t = u.uTime.value;
    // Wolken: langsam drehen und wabern, das Auto schiebt sie beim Durchfahren zur Seite, danach ziehen sie zurück
    for (let k = 0; k < fogBank.puffs.length; k++) {
      const p = fogBank.puffs[k];
      const dx = p.x + p.ox - car.x, dy = p.y + p.oy - car.y, dz = p.z + p.oz - (car.z + 0.8), d = Math.hypot(dx, dy, dz);
      if (d < 6 && car.speed > 3) {
        const f = (6 - d) / 6 * car.speed * 0.9 * dt / Math.max(d, 0.5);
        p.vx += dx * f + car.vx * 0.15 * dt * (6 - d); p.vy += dy * f + car.vy * 0.15 * dt * (6 - d); p.vz += dz * f * 0.6;
      }
      const damp = Math.exp(-dt * 1.8);
      p.vx = (p.vx - p.ox * 0.6 * dt) * damp; p.vy = (p.vy - p.oy * 0.6 * dt) * damp; p.vz = (p.vz - p.oz * 0.6 * dt) * damp;
      p.ox += p.vx * dt; p.oy += p.vy * dt; p.oz += p.vz * dt;
      p.sp.position.set(p.x + p.ox + Math.sin(t * 0.4 + p.ph) * 0.4, p.z + p.oz + Math.sin(t * 0.3 + p.ph * 2) * 0.25, -(p.y + p.oy));
      p.sp.material.rotation += p.spin * dt;
      const away = Math.min(1, Math.hypot(p.ox, p.oy, p.oz) / 8);    // weit weggeschobene Wolken werden dünner
      p.sp.material.opacity = p.op * (1 - 0.7 * away);
    }
    // Kamera im Nebel: Bild wird weiss
    // sofort weiss, danach klingt der Schleier in rund einer halben Sekunde aus (Nebel hängt noch vor der Kamera)
    const cp = camera.position, inside = Math.min(0.97, 2.2 * fogInside(cp.x, -cp.z, cp.y, 1.2));
    u.uAlpha.value = Math.max(inside, u.uAlpha.value * Math.exp(-dt * 3.5));
    if (u.uAlpha.value < 0.003) u.uAlpha.value = 0;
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
    view.set = function () {
      drop(body); wheels.forEach(drop);
      const made = DS.Cars.build();
      body.add(made.body);
      view.spin = wheels.map(function (p, k) {
        const side = k % 2 ? 1 : -1;                     // rechts +1, links −1
        if (made.hub) p.add(made.hub(side));
        const w = made.wheel(side); p.add(w); return w;
      });
      view.tail = made.tail; view.r = made.wheelR; view.made = made;
      if (made.ready) made.ready.then(function () { if (view.made === made) view.r = made.wheelR; });
    };
    view.set();
    // Scheinwerfer: zwei Lichtkegel vorn auf die Strasse, dazu ein Leuchten an den Lampen. Hängen am Auto (group),
    // nicht an der Karosserie, die beim Autowechsel geleert wird.
    const glowTex = (function () {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,250,235,1)'); gr.addColorStop(0.25, 'rgba(255,236,200,0.55)'); gr.addColorStop(1, 'rgba(255,220,170,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(c);
    })();
    /* Die Lichter selbst hängen in einer eigenen, immer sichtbaren Gruppe (lampStep führt sie nach). Verschwänden sie mit dem Auto
     * (Wrack, Blinken, Zuschauen), änderte sich die Zahl der Lichter und die Grafikkarte baute alle Shader neu: ein starker Ruck. */
    view.beams = new THREE.Group(); scene.add(view.beams);
    view.lights = [];
    [1, -1].forEach(function (s) {
      const L = new THREE.SpotLight(0xfff0d2, 190, 80, 0.36, 0.55, 2);
      L.position.set(2.0, 0.68, 0.62 * s);
      L.target.position.set(17, -0.4, 1.9 * s);
      view.beams.add(L); view.beams.add(L.target);
      // Leuchten: Fläche, die nach vorn schaut, von hinten und von oben unsichtbar
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: glowTex,
        blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      glow.rotation.y = Math.PI / 2;
      glow.position.set(2.2, 0.68, 0.62 * s);
      group.add(glow);
      view.lights.push(L, glow);
    });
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
    let head = 0, dirty = false, from = 0, all = true;
    const Y = 0.05;
    function quad(w, cLx, cLy, cRx, cRy, z, c, alpha) {
      const p = head * 18, q = head * 24;
      const zs = [w.z, z, z, w.z, z, w.z];               // die Spur liegt auf der Fahrbahn, auch auf Rampen und in der Steilwand
      const v = [w.Rx, w.Ry, cRx, cRy, cLx, cLy, w.Rx, w.Ry, cLx, cLy, w.Lx, w.Ly];
      for (let i = 0; i < 6; i++) {
        pos[p + i * 3] = v[i * 2]; pos[p + i * 3 + 1] = zs[i] + Y; pos[p + i * 3 + 2] = -v[i * 2 + 1];
        col[q + i * 4] = c[0]; col[q + i * 4 + 1] = c[1]; col[q + i * 4 + 2] = c[2]; col[q + i * 4 + 3] = alpha;
      }
      if (!dirty) from = head;
      head = (head + 1) % SK_MAX; dirty = true;
      if (head === from) all = true;               // einmal ganz herum: alles hochladen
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
      flush: function () {
        if (!dirty) return;
        aPos.clearUpdateRanges(); aCol.clearUpdateRanges();
        if (!all) {                                 // nur die Stücke seit dem letzten Mal (auch über das Ende hinweg)
          const add = function (q0, q1) { aPos.addUpdateRange(q0 * 18, (q1 - q0) * 18); aCol.addUpdateRange(q0 * 24, (q1 - q0) * 24); };
          if (head > from) add(from, head); else { add(from, SK_MAX); if (head > 0) add(0, head); }
        }
        aPos.needsUpdate = true; aCol.needsUpdate = true; dirty = false; all = false;
      },
      clear: function () { pos.fill(0); col.fill(0); head = 0; dirty = true; all = true; wheels.forEach(function (w) { w.on = false; }); },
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
      parts.push({ life: 1, max: 1, x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, floor: 0, size: 0 });
      mesh.setMatrixAt(i, m.makeScale(0, 0, 0));
      mesh.setColorAt(i, col.setRGB(1, 1, 1));
    }
    mesh.layers.set(1);                             // nicht in der Wasserspiegelung
    scene.add(mesh);
    const r = rng(7);
    let next = 0, sizeMul = 1, alive = 0, idle = false;
    return {
      setScale: function (v) { sizeMul = v; },
      emit: function (x, y, vx, vy, c, z) {
        const p = parts[next];
        p.life = 0; p.max = cfg.life * (1 + r() * 0.85); p.size = cfg.size * (1 + r());
        p.x = x + (r() - 0.5) * 0.4; p.z = -y + (r() - 0.5) * 0.4; p.y = 0.3 + (z || 0);
        p.vx = vx * 0.15 + (r() - 0.5) * cfg.spread; p.vz = -vy * 0.15 + (r() - 0.5) * cfg.spread;
        mesh.setColorAt(next, col.setRGB(c[0], c[1], c[2]));
        mesh.instanceColor.needsUpdate = true;
        next = (next + 1) % SM_MAX; alive = 1; idle = false;
      },
      /* Tropfen mit eigener Geschwindigkeit (vz nach oben), fällt mit cfg.gravity und verschwindet am Boden */
      emitV: function (x, y, z, vx, vy, vz, c, size) {
        const p = parts[next];
        p.life = 0; p.max = cfg.life * (0.7 + r() * 0.6); p.size = size * (0.6 + r() * 0.8);
        p.x = x; p.z = -y; p.y = z; p.floor = z - 0.05;
        p.vx = vx; p.vz = -vy; p.vy = vz;
        mesh.setColorAt(next, col.setRGB(c[0], c[1], c[2]));
        mesh.instanceColor.needsUpdate = true;
        next = (next + 1) % SM_MAX; alive = 1; idle = false;
      },
      update: function (dt) {
        if (idle) return;                           // alle tot und schon unsichtbar hochgeladen
        alive = 0;
        for (let i = 0; i < SM_MAX; i++) {
          const p = parts[i];
          if (p.life >= p.max) continue;
          alive++;
          p.life += dt;
          const t = p.life / p.max;
          if (t >= 1) { mesh.setMatrixAt(i, m.makeScale(0, 0, 0)); continue; }
          p.x += p.vx * dt; p.z += p.vz * dt;
          if (cfg.gravity) {
            p.vy -= cfg.gravity * dt; p.y += p.vy * dt;
            if (p.y < p.floor) { p.life = p.max; mesh.setMatrixAt(i, m.makeScale(0, 0, 0)); continue; }
          } else p.y += cfg.rise * dt;
          const s = p.size * sizeMul * (0.5 + cfg.grow * t) * (t > 0.6 ? (1 - t) / 0.4 : 1);
          m.makeScale(s, s * (cfg.flat || 1), s); m.setPosition(p.x, p.y, p.z);
          mesh.setMatrixAt(i, m);
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (!alive) idle = true;                    // dieses Bild noch hochladen (alle unsichtbar), dann ruhen
      },
      clear: function () {
        parts.forEach(function (p) { p.life = p.max; });
        for (let i = 0; i < SM_MAX; i++) mesh.setMatrixAt(i, m.makeScale(0, 0, 0));
        mesh.instanceMatrix.needsUpdate = true; idle = true;
      }
    };
  }
  const splash = makeParticles(140, 0.55, { seg: 8, life: 0.55, size: 0.32, grow: 1.6, rise: 5, spread: 7 });
  const smoke = makeParticles(260, 0.14, { seg: 14, life: 0.7, size: 0.5, grow: 2.2, rise: 1.6, spread: 1.5 });
  const sparks = makeParticles(200, 0.9, { seg: 6, life: 0.22, size: 0.13, grow: 0.4, rise: 3, spread: 5 });
  const foam = makeParticles(200, 0.42, { seg: 10, life: 1.6, size: 0.16, grow: 2.2, rise: 0, spread: 1.0, flat: 0.12 });

  /* Wassertropfen und Gischt als Punktwolken: sehr viele, sehr kleine Tropfen (1–3 cm) mit Schwerkraft und
   * Luftwiderstand, dazu zarte, durchsichtige Gischtwolken. Grösse in Metern, auf dem Bildschirm perspektivisch. */
  function makeDrops(MAX, cfg) {
    const pos = new Float32Array(MAX * 3), size = new Float32Array(MAX), alpha = new Float32Array(MAX);
    const vel = new Float32Array(MAX * 3), life = new Float32Array(MAX).fill(1), maxL = new Float32Array(MAX).fill(1);
    const s0 = new Float32Array(MAX), a0 = new Float32Array(MAX), floor = new Float32Array(MAX);
    const geo = new THREE.BufferGeometry();
    const aPos = new THREE.BufferAttribute(pos, 3), aSize = new THREE.BufferAttribute(size, 1), aAl = new THREE.BufferAttribute(alpha, 1);
    aPos.setUsage(THREE.DynamicDrawUsage); aSize.setUsage(THREE.DynamicDrawUsage); aAl.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', aPos); geo.setAttribute('aSize', aSize); geo.setAttribute('aAlpha', aAl);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 500 }, uMax: { value: cfg.maxPx || 10 }, uColor: { value: new THREE.Color(cfg.color) },
        uSoft: { value: cfg.soft ? 1 : 0 } },
      vertexShader: ['attribute float aSize;', 'attribute float aAlpha;', 'uniform float uScale;', 'uniform float uMax;', 'varying float vA;', 'void main() {', '  vec4 mv = modelViewMatrix * vec4(position, 1.0);', '  float dist = -mv.z, px = aSize * uScale / max(dist, 0.1);', '  vA = aAlpha * clamp(px / 2.0, 0.0, 1.0) * smoothstep(1.5, 4.5, dist);   // klein: blasser, vor der Kamera: weg', '  gl_PointSize = clamp(px, 2.0, uMax);', '  gl_Position = projectionMatrix * mv;', '}'].join('\n'),
      fragmentShader: ['uniform vec3 uColor;', 'uniform float uSoft;', 'varying float vA;', 'void main() {', '  vec2 c = gl_PointCoord - 0.5;', '  float d = length(c);', '  if (d > 0.5) discard;', '  float a = vA * (uSoft > 0.5 ? pow(1.0 - d * 2.0, 1.6) : smoothstep(0.5, 0.3, d));', '  vec3 col = uColor + (uSoft > 0.5 ? vec3(0.0) : vec3(0.25) * smoothstep(0.25, 0.0, length(c + vec2(0.12, -0.12))));', '  gl_FragColor = vec4(col, a);', '  #include <colorspace_fragment>', '}'].join('\n'),
      transparent: true, depthWrite: false, blending: cfg.additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = cfg.order || 5;              // Feuer nach dem Rauch zeichnen, sonst verdeckt der Rauch es
    pts.layers.set(1);                              // nur im Hauptbild, nicht in der Wasserspiegelung
    scene.add(pts);
    // Lebende Tropfen liegen immer vorn (0 … n−1): Nur diese werden gerechnet, gezeichnet und zur Grafikkarte
    // geschickt. Stirbt einer, rückt der letzte an seinen Platz. Ist alles voll, wird reihum überschrieben.
    let n = 0, ring = 0, shown = 0;
    geo.setDrawRange(0, 0);
    const move = function (from, to) {
      const f = from * 3, t = to * 3;
      pos[t] = pos[f]; pos[t + 1] = pos[f + 1]; pos[t + 2] = pos[f + 2];
      vel[t] = vel[f]; vel[t + 1] = vel[f + 1]; vel[t + 2] = vel[f + 2];
      life[to] = life[from]; maxL[to] = maxL[from]; s0[to] = s0[from]; a0[to] = a0[from]; floor[to] = floor[from];
      size[to] = size[from]; alpha[to] = alpha[from];
    };
    const sys = {
      mat: mat, points: pts,
      emit: function (x, y, z, vx, vy, vz, sz, lf, al) {
        let i;
        if (n < MAX) i = n++;
        else { i = ring; ring = (ring + 1) % MAX; }
        const j = i * 3;
        pos[j] = x; pos[j + 1] = z; pos[j + 2] = -y;
        vel[j] = vx; vel[j + 1] = vz; vel[j + 2] = -vy;
        life[i] = 0; maxL[i] = lf; s0[i] = sz; a0[i] = al; floor[i] = z - 0.04; size[i] = 0; alpha[i] = 0;
      },
      update: function (dt) {
        if (!n && !shown) return;
        const g = cfg.gravity * dt, dr = Math.exp(-cfg.drag * dt);
        let i = 0;
        while (i < n) {
          life[i] += dt;
          const t = life[i] / maxL[i], j = i * 3;
          vel[j + 1] -= g;
          vel[j] *= dr; vel[j + 1] *= dr; vel[j + 2] *= dr;
          pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
          if (t >= 1 || pos[j + 1] < floor[i]) { n--; if (i < n) move(n, i); continue; }
          size[i] = s0[i] * (1 + cfg.grow * t);
          alpha[i] = a0[i] * Math.min(1, t * 12) * (cfg.soft ? (1 - t) * (1 - t) : 1 - t * t);
          i++;
        }
        if (ring >= n) ring = 0;
        geo.setDrawRange(0, n);
        if (n) {
          aPos.clearUpdateRanges(); aSize.clearUpdateRanges(); aAl.clearUpdateRanges();
          aPos.addUpdateRange(0, n * 3); aSize.addUpdateRange(0, n); aAl.addUpdateRange(0, n);
          aPos.needsUpdate = true; aSize.needsUpdate = true; aAl.needsUpdate = true;
        }
        shown = n;
      },
      clear: function () { n = 0; ring = 0; shown = 0; geo.setDrawRange(0, 0); }
    };
    ALL_DROPS.push(sys);
    return sys;
  }
  const ALL_DROPS = [];                            // alle Punktwolken (für die Grösse auf dem Bildschirm)
  // Schlamm: feine nasse Spritzer, schwere Brocken, brauner Dunst (siehe mudThrow)
  const mudDrops = makeDrops(50000, { color: 0x7a5d3e, gravity: 9.81, drag: 0.8, grow: 0, soft: false, maxPx: 10 });
  const mudClumps = makeDrops(9000, { color: 0x5a4229, gravity: 9.81, drag: 0.2, grow: 0, soft: false, maxPx: 26 });
  const mudMist = makeDrops(900, { color: 0x6a5640, gravity: 0.3, drag: 2.0, grow: 2.8, soft: true, maxPx: 500 });
  // ------------------------------------------------------------------ Raketenwerfer
  /* Leertaste oder □ feuert eine Cruise-Missile vorn aus dem Auto: Sie wird ausgestossen, zündet nach 0.28 s, beschleunigt
   * auf 115 m/s und folgt dem Gelände in 55 cm Höhe (wie ein Marschflugkörper), immer geradeaus. Sie explodiert an der
   * Leitplanke, am Boden (Rampe, Hang), an einem Ziel aus `missileTargets` (später andere Autos) oder nach 6 s.
   * Höchstens vier gleichzeitig, 0.55 s zwischen zwei Schüssen. Explosion: Feuerball, Rauchsäule, Funken, Trümmer,
   * Druckwelle am Boden, Brandfleck, Lichtblitz, Knall, Vibration und wackelnde Kamera. */
  // Raketenvorrat und Aufsammeln an den Platten
  let ammo = 0, noAmmoT = 0, padT = 0;
  const padSparks = makeDrops(1500, { color: 0xffffff, gravity: 5, drag: 1.2, grow: 0, soft: false, additive: true, maxPx: 7 });
  const padCol = new THREE.Color();
  function noAmmo() {
    DS.Audio.empty();
    const now = performance.now();
    if (now - noAmmoT > 1500) { noAmmoT = now; flash('Kein Power-Up – über eine blinkende Platte fahren'); }
  }
  // Wunsch: «der Player an der Position 1 kann keine PowerUps aufnehmen». Nur im Rennen gegen andere, sonst gäbe es allein nie eines.
  const padLocked = function () { return race.on && race.phase === 'race' && !race.watch && !race.done && race.pos === 1 && race.of > 1; };
  function updatePads(dt) {
    padT += dt;
    const locked = padLocked();
    for (let n = 0; n < pads.length; n++) {
      const p = pads[n];
      if (p.off > 0) {                              // erloschen, nach 1 s wieder aktiv
        p.off = Math.max(0, p.off - dt);
        p.topM.color.setRGB(0.07, 0.07, 0.08); p.glowM.opacity = 0;
        if (p.off === 0) p.pop = 1;
        continue;
      }
      // Aufsammeln: Auto über der Platte, am Boden
      const dx = car.x - p.x, dy = car.y - p.y, al = dx * p.ux + dy * p.uy, la = -dx * p.uy + dy * p.ux;
      if (!car.air && !car.loop && !raceOut() && Math.abs(al) < PAD.half + 1.7 && Math.abs(la) < PAD.half + 0.8 && Math.abs(car.z - p.h) < 1.2) {
        if (locked) {
          const now = performance.now();
          if (now - noAmmoT > 2500) { noAmmoT = now; flash('Platz 1: keine Power-Ups'); }
          p.topM.color.setRGB(0.16, 0.16, 0.18); p.glowM.opacity = 0;
          continue;
        }
        if (ammo > 0 || shield.held || homing.held || turbo.held || mineItem.held || mineItem.queue > 0) {  // Platz besetzt: erst das Power-Up benutzen
          const now = performance.now();
          if (now - noAmmoT > 2500) { noAmmoT = now; flash(shield.held ? 'Erst das Schild einschalten' : homing.held ? 'Erst die Lenkrakete abfeuern'
            : turbo.held ? 'Erst den Turbo zünden' : mineItem.held ? 'Erst die Minen abwerfen' : 'Erst alle Raketen abfeuern'); }
          continue;
        }
        p.off = PAD.off;
        const pick = Math.random();                 // je ein Fünftel
        if (pick < 0.2) { ammo = PAD.give; flash('+' + PAD.give + ' Raketen'); }
        else if (pick < 0.4) { shield.held = true; flash('Schild! Mit Leertaste einschalten'); }
        else if (pick < 0.6) { homing.held = true; flash('Lenkrakete! Sie jagt immer Platz 1'); }
        else if (pick < 0.8) { turbo.held = true; flash('TURBO! Mit Leertaste zünden'); }
        else { mineItem.held = true; flash('Minen! Mit Leertaste hinten abwerfen'); }
        DS.Audio.pickup();
        wallHit = Math.max(wallHit, 2.5);
        hud.ammoGot = true;
        padCol.setHSL((padT * 0.35 + p.k * 0.1) % 1, 1, 0.6);
        for (let q = 0; q < 160; q++) {
          const a = Math.random() * 6.283, sp = 2 + Math.random() * 6;
          padSparks.emit(p.x + (Math.random() - 0.5) * 3, p.y + (Math.random() - 0.5) * 3, p.h + 0.2, car.vx * 0.5 + Math.cos(a) * sp,
            car.vy * 0.5 + Math.sin(a) * sp, 3 + Math.random() * 7, 0.02 + Math.random() * 0.02, 0.4 + Math.random() * 0.6, 1);
        }
        continue;
      }
      if (locked) { p.topM.color.setRGB(0.16, 0.16, 0.18); p.glowM.opacity = 0; continue; }   // ich führe: die Platten sind für mich aus
      // farbig blinken: Farbe läuft durch, kurze helle Pulse
      const hue = (padT * 0.35 + p.k * 0.1) % 1, pulse = Math.sin(padT * 8 + p.k * 1.7) > -0.2 ? 1 : 0.35;
      p.pop = Math.max(0, p.pop - dt * 2.5);
      const L = 0.5 + 0.12 * pulse + 0.3 * p.pop;
      p.topM.color.setHSL(hue, 1, L);
      p.glowM.color.setHSL(hue, 1, 0.5); p.glowM.opacity = 0.5 + 0.45 * pulse + 0.6 * p.pop;
    }
    padSparks.update(dt);
  }

  const MSL = { MAX: 8, OWN: 4, speed: 115, accel: 75, eject: 0.28, life: 6, alt: 0.55, cool: 0.55 };
  const missiles = [], missilePool = [];
  const missileTargets = [];                       // { x, y, z, r, onHit(m) }: für andere Autos, später
  let fireCool = 0, wantFire = false;
  const surfM = { h: 0, gap: false, gl: 0, b: 0, lx: 0, ly: 0, seg: 0, lat: 0 }, nearM = { dist: 0, idx: 0, seg: 0, t: 0, nx: 0, ny: 0 };
  (function () {
    const white = new THREE.MeshStandardMaterial({ color: 0xd9dbe0, roughness: 0.32, metalness: 0.65 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x24272c, roughness: 0.5, metalness: 0.5 });
    const red = new THREE.MeshStandardMaterial({ color: 0xc4121b, roughness: 0.4, metalness: 0.2 });
    const flameM = new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    const coreM = new THREE.MeshBasicMaterial({ color: 0xfff1c4, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    const alongX = function (geo) { return geo.rotateZ(-Math.PI / 2); };
    for (let k = 0; k < MSL.MAX; k++) {
      const g = new THREE.Group();
      const add = function (geo, m, x) { const o = new THREE.Mesh(geo, m); o.position.x = x || 0; o.castShadow = true; g.add(o); return o; };
      add(alongX(new THREE.CylinderGeometry(0.12, 0.12, 1.3, 18)), white, 0);                  // Rumpf
      add(alongX(new THREE.ConeGeometry(0.12, 0.42, 18)), white, 0.86);                         // Spitze
      add(alongX(new THREE.CylinderGeometry(0.125, 0.125, 0.09, 18)), red, 0.42);              // rotes Band
      add(alongX(new THREE.CylinderGeometry(0.12, 0.085, 0.16, 18)), dark, -0.73);             // Heck
      add(alongX(new THREE.CylinderGeometry(0.085, 0.1, 0.14, 14)), dark, -0.87);              // Düse
      const wing = new THREE.Shape(); wing.moveTo(0.18, 0); wing.lineTo(-0.12, 0.62); wing.lineTo(-0.24, 0.62); wing.lineTo(-0.16, 0); wing.closePath();
      [1, -1].forEach(function (s) {                                                             // Flügel, nach hinten gepfeilt
        const geo = new THREE.ExtrudeGeometry(wing, { depth: 0.018, bevelEnabled: false }).rotateX(-Math.PI / 2 * s);
        const w = add(geo, white, 0.05); w.position.z = 0.1 * s;
      });
      for (let f = 0; f < 4; f++) {                                                            // Leitwerk
        const fin = add(new THREE.BoxGeometry(0.24, 0.3, 0.016), f % 2 ? dark : red, -0.6);
        fin.geometry.translate(0, 0.25, 0); fin.rotation.x = f * Math.PI / 2;
      }
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.1, 1.2, 12, 1, true).rotateZ(Math.PI / 2).translate(-1.55, 0, 0), flameM);
      const core = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.6, 10, 1, true).rotateZ(Math.PI / 2).translate(-1.24, 0, 0), coreM);
      g.add(flame, core);
      g.rotation.order = 'YZX';
      g.position.set(0, -500, 0);                    // unbenutzt unter dem Boden (bleibt im Bild, damit die Shader vorab übersetzt werden)
      scene.add(g);
      missilePool.push({ g: g, flame: flame, core: core, busy: false });
    }
  })();
  // Explosion: Feuer (additiv), Rauch, Rauchspur der Rakete, Funken
  const fireCore = makeDrops(1500, { color: 0xfff0c2, gravity: -1.2, drag: 2.6, grow: 2.4, soft: true, additive: true, maxPx: 900, order: 9 });
  const fireOuter = makeDrops(2500, { color: 0xff6d1a, gravity: -2.2, drag: 2.2, grow: 2.3, soft: true, additive: true, maxPx: 900, order: 8 });
  const boomSmoke = makeDrops(2500, { color: 0x2c2723, gravity: -1.4, drag: 1.3, grow: 3.0, soft: true, maxPx: 900, order: 6 });
  const trailSmoke = makeDrops(5000, { color: 0xdedbd5, gravity: -0.35, drag: 1.6, grow: 3.4, soft: true, maxPx: 700 });
  const embers = makeDrops(4000, { color: 0xffa648, gravity: 7, drag: 0.55, grow: 0, soft: false, additive: true, maxPx: 6 });
  const boomFx = [fireCore, fireOuter, boomSmoke, trailSmoke, embers];
  // Druckwelle und Brandfleck am Boden, Lichtblitz
  const radTex = function (inner, outer) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    inner.forEach(function (st) { gr.addColorStop(st[0], st[1]); });
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  };
  const ringTex = radTex([[0, 'rgba(255,255,255,0)'], [0.62, 'rgba(255,255,255,0)'], [0.82, 'rgba(255,240,210,1)'], [1, 'rgba(255,200,140,0)']]);
  const scorchTex = radTex([[0, 'rgba(10,8,6,0.95)'], [0.45, 'rgba(20,16,12,0.75)'], [1, 'rgba(20,16,12,0)']]);
  const rings = [];
  for (let k = 0; k < 6; k++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ringTex, color: 0xffb070,
      transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.layers.set(1); m.visible = true; m.position.y = -500; scene.add(m); rings.push({ m: m, t: 1 });
  }
  const SCORCH_MAX = 24;
  const scorch = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: scorchTex,
    transparent: true, depthWrite: false }), SCORCH_MAX);
  scorch.renderOrder = 1; scorch.frustumCulled = false;
  for (let k = 0; k < SCORCH_MAX; k++) scorch.setMatrixAt(k, new THREE.Matrix4().makeScale(0, 0, 0));
  scene.add(scorch);
  let scorchNext = 0;
  const boomFlash = { t: 1, m: new THREE.Sprite(new THREE.SpriteMaterial({ map: radTex([[0, 'rgba(255,255,240,1)'], [0.25, 'rgba(255,220,150,0.8)'],
    [1, 'rgba(255,140,60,0)']]), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })) };
  boomFlash.m.layers.set(1); boomFlash.m.position.y = -500; scene.add(boomFlash.m);
  const boomLight = new THREE.PointLight(0xffa458, 0, 150, 2);
  boomLight.position.set(0, -500, 0);
  scene.add(boomLight);

  function fireMissile() {
    if (fireCool > 0 || car.loop || car.fell) return false;
    if (ammo <= 0) { noAmmo(); fireCool = 0.25; return false; }
    const slot = missilePool.find(function (p) { return !p.busy; });
    if (!slot || missiles.filter(function (q) { return !q.remote; }).length >= MSL.OWN) return false;
    ammo--;
    const c = Math.cos(car.psi), s = Math.sin(car.psi), vf = Math.max(0, car.vx * c + car.vy * s);
    const m = { slot: slot, x: car.x + c * 2.35, y: car.y + s * 2.35, z: car.z + 0.78, dir: car.psi, v: vf + 9, vz: 2.4, t: 0, lit: false, acc: 0 };
    slot.busy = true;
    missiles.push(m);
    fireCool = MSL.cool;
    for (let k = 0; k < 14; k++) trailSmoke.emit(m.x, m.y, m.z, car.vx * 0.4 + (Math.random() - 0.5) * 3, car.vy * 0.4 + (Math.random() - 0.5) * 3,
      Math.random() * 1.5, 0.3 + Math.random() * 0.3, 0.8 + Math.random() * 0.8, 0.35);
    for (let k = 0; k < 30; k++) embers.emit(m.x, m.y, m.z, car.vx + c * (5 + Math.random() * 10) + (Math.random() - 0.5) * 6,
      car.vy + s * (5 + Math.random() * 10) + (Math.random() - 0.5) * 6, 1 + Math.random() * 3, 0.02, 0.2 + Math.random() * 0.3, 0.9);
    susp.pv += 0.5; susp.hv -= 0.4;                 // Rückstoss: die Nase hebt sich kurz
    wallHit = Math.max(wallHit, 3);
    addShake(0.06);
    DS.Audio.launch(1);
    netSend({ t: 'fx', k: 'm', d: [r3(m.x), r3(m.y), r3(m.z), r3(m.dir), r3(m.v), r3(m.vz)] });
    return true;
  }
  // Rakete eines anderen Fahrers: fliegt hier genauso, ohne Vorrat und Rückstoss
  function remoteMissile(d, owner) {
    const slot = missilePool.find(function (p) { return !p.busy; });
    if (!slot) return;
    const m = { slot: slot, x: d[0], y: d[1], z: d[2], dir: d[3], v: d[4], vz: d[5], t: 0, lit: false, acc: 0, remote: true, owner: owner };
    slot.busy = true;
    missiles.push(m);
    const dist = Math.hypot(m.x - car.x, m.y - car.y);
    if (dist < 200) DS.Audio.launch(clamp(1 - dist / 200, 0.1, 1) * 0.8);
  }

  function explode(m, hx, hy, hz) {
    m.slot.busy = false; m.slot.g.position.y = -500; m.slot.g.scale.setScalar(1);
    missiles.splice(missiles.indexOf(m), 1);
    boomAt(hx, hy, hz, m.blocked ? 'shield' : m.homing ? 'homing' : 'rocket', { dir: m.dir });
  }
  /* Explosionen: jede Waffe hat ihre eigene (Wunsch: «die Explosionen müssen bei allen Waffen anders sein. Und etwas
   * schöner mit mehr bass»). BOOM[type] hält Licht, Farbe, Druckwelle, Kamera, Vibration und Schub. type: rocket,
   * homing, mine, car, tank (zweiter Schlag beim Auto, ohne eigenen Ton), shield (Schild wehrt ab, blau). */
  const BOOM = {
    rocket: { light: 7000, col: 0xffa25a, decay: 8, ring: 22, ringCol: 0xffb070, flash: 1, shake: [0.45, 24, 9, 0], rumble: 12, push: 9, wave: 0.9, vib: [60] },
    homing: { light: 14000, col: 0xffb466, decay: 2.6, ring: 40, ringCol: 0xffc080, flash: 1.6, shake: [0.9, 7, 2.6, 0.2], rumble: 18, push: 16, wave: 1.6, vib: [120, 40, 200] },
    mine: { light: 4000, col: 0xffa060, decay: 7, ring: 18, ringCol: 0xc9a27a, flash: 0.7, shake: [0.55, 12, 6, 0.9], rumble: 14, push: 8, wave: 1.1, vib: [90, 30, 60] },
    car: { light: 9000, col: 0xff9a50, decay: 4, ring: 30, ringCol: 0xffb070, flash: 1.2, shake: [0.32, 9, 4, 0.2], rumble: 20, push: 12, wave: 1.3, vib: [100, 60, 220] },
    tank: { light: 12000, col: 0xffb060, decay: 3, ring: 34, ringCol: 0xffc080, flash: 1.5, shake: [0.3, 6, 3, 0.2], rumble: 16, push: 12, wave: 1.4, vib: null },
    shield: { light: 6000, col: 0x5ab8ff, decay: 9, ring: 16, ringCol: 0x66ccff, flash: 0.8, shake: [0.3, 30, 10, 0], rumble: 8, push: 6, wave: 0.7, vib: [40] }
  };
  const blueSparks = makeDrops(2500, { color: 0x7fdcff, gravity: 3, drag: 0.8, grow: 0, soft: false, additive: true, maxPx: 7, order: 9 });
  const blueGlow = makeDrops(400, { color: 0x3a9cff, gravity: -0.5, drag: 2.5, grow: 2.2, soft: true, additive: true, maxPx: 700, order: 9 });
  boomFx.push(blueSparks, blueGlow);
  const C_DIRT = [0.34, 0.27, 0.19];
  let boomLightDecay = 7;
  function boomAt(hx, hy, hz, type, opt) {
    type = BOOM[type] ? type : 'rocket';
    const B = BOOM[type], R = Math.random, dir = opt && opt.dir !== undefined ? opt.dir : R() * 6.283;
    const dx = Math.cos(dir), dy = Math.sin(dir);
    let gh = hz - 0.5;
    if (track.hasHeight) { track.surface(hx, hy, surfM, hz); gh = surfM.gap ? hz - 2 : surfM.h; } else gh = 0;
    if (type === 'rocket') {                         // kurz, hart, nach vorn gerichtet
      for (let k = 0; k < 80; k++) {
        const a = R() * 6.283, sp = 2 + R() * 8, fw = 6 + R() * 16;
        fireCore.emit(hx, hy, hz + 0.3, Math.cos(a) * sp * 0.4 + dx * fw * 0.6, Math.sin(a) * sp * 0.4 + dy * fw * 0.6, 1 + R() * 3, 1 + R() * 1.2, 0.25 + R() * 0.25, 0.6);
        fireOuter.emit(hx, hy, hz + 0.3 + R(), Math.cos(a) * sp + dx * fw, Math.sin(a) * sp + dy * fw, 1 + R() * 4, 1.2 + R() * 1.8, 0.35 + R() * 0.4, 0.5);
      }
      for (let k = 0; k < 40; k++) {
        const a = R() * 6.283, sp = R() * 3;
        boomSmoke.emit(hx + dx * R() * 6, hy + dy * R() * 6, hz + 0.6 + R() * 1.5, Math.cos(a) * sp + dx * 3, Math.sin(a) * sp + dy * 3, 2 + R() * 3,
          1.2 + R() * 1.4, 2 + R() * 2, 0.22);
      }
      for (let k = 0; k < 300; k++) {
        const a = R() * 6.283, sp = 4 + R() * 14, fw = 10 + R() * 26;
        embers.emit(hx, hy, hz + 0.3, Math.cos(a) * sp + dx * fw, Math.sin(a) * sp + dy * fw, 1 + R() * 9, 0.015 + R() * 0.025, 0.35 + R() * 0.8, 0.95);
      }
      for (let k = 0; k < 18; k++) spray.emitV(hx, hy, hz + 0.3, dx * (6 + R() * 10) + (R() - 0.5) * 8, dy * (6 + R() * 10) + (R() - 0.5) * 8, 3 + R() * 7, C_CHIP, 0.05 + R() * 0.07);
    } else if (type === 'homing' || type === 'tank') { // gross und rund, steigt auf zur kleinen Pilzwolke
      const big = type === 'homing' ? 1 : 0.7;
      for (let k = 0; k < 200 * big; k++) {
        const a = R() * 6.283, sp = 2 + R() * 9, up = 5 + R() * 10;
        fireCore.emit(hx, hy, hz + 0.6, Math.cos(a) * sp * 0.45, Math.sin(a) * sp * 0.45, up * 0.8, 1.8 + R() * 2.2, 0.45 + R() * 0.5, 0.65);
        fireOuter.emit(hx + (R() - 0.5) * 3, hy + (R() - 0.5) * 3, hz + 0.4 + R() * 2, Math.cos(a) * sp, Math.sin(a) * sp, up, 2.4 + R() * 3,
          0.8 + R() * 0.9, 0.5);
      }
      for (let k = 0; k < 90 * big; k++) {          // Stiel der Pilzwolke
        const a = R() * 6.283, sp = R() * 1.5;
        boomSmoke.emit(hx + (R() - 0.5) * 2, hy + (R() - 0.5) * 2, hz + 1 + R() * 3, Math.cos(a) * sp, Math.sin(a) * sp, 6 + R() * 6,
          1.8 + R() * 1.6, 3.5 + R() * 2.5, 0.34);
      }
      for (let k = 0; k < 110 * big; k++) {         // Hut: Ring, der oben auseinandergeht
        const a = R() * 6.283, sp = 3 + R() * 4;
        boomSmoke.emit(hx + Math.cos(a) * 1.5, hy + Math.sin(a) * 1.5, hz + 3 + R() * 2, Math.cos(a) * sp, Math.sin(a) * sp, 9 + R() * 4,
          2.4 + R() * 2.2, 4 + R() * 3, 0.32);
      }
      for (let k = 0; k < 260 * big; k++) {
        const a = R() * 6.283, sp = 6 + R() * 24, up = 4 + R() * 16;
        embers.emit(hx, hy, hz + 0.5, Math.cos(a) * sp, Math.sin(a) * sp, up, 0.015 + R() * 0.03, 0.6 + R() * 1.4, 0.95);
      }
      for (let k = 0; k < 30 * big; k++) { const a = R() * 6.283, sp = 4 + R() * 14; spray.emitV(hx, hy, hz + 0.4, Math.cos(a) * sp, Math.sin(a) * sp, 5 + R() * 12, C_CHIP, 0.06 + R() * 0.1); }
    } else if (type === 'mine') {                    // von unten nach oben: Dreck- und Erdfontäne, Brocken fallen zurück
      for (let k = 0; k < 500; k++) {
        const a = R() * 6.283, sp = R() * 5;
        mudClumps.emit(hx + (R() - 0.5), hy + (R() - 0.5), hz + 0.2, Math.cos(a) * sp, Math.sin(a) * sp, 9 + R() * 14, 0.03 + R() * 0.06, 1.2 + R() * 1.2, 1);
      }
      for (let k = 0; k < 70; k++) {
        const a = R() * 6.283, sp = R() * 3;
        mudMist.emit(hx + (R() - 0.5) * 2, hy + (R() - 0.5) * 2, hz + 0.5 + R() * 4, Math.cos(a) * sp, Math.sin(a) * sp, 3 + R() * 6, 1.5 + R() * 2, 1.8 + R() * 1.6, 0.5);
      }
      for (let k = 0; k < 40; k++) {
        const a = R() * 6.283, sp = 1 + R() * 3;
        fireCore.emit(hx, hy, hz + 0.3, Math.cos(a) * sp, Math.sin(a) * sp, 3 + R() * 6, 0.8 + R() * 1, 0.2 + R() * 0.2, 0.55);
        fireOuter.emit(hx, hy, hz + 0.3, Math.cos(a) * sp * 1.4, Math.sin(a) * sp * 1.4, 4 + R() * 8, 1 + R() * 1.4, 0.3 + R() * 0.3, 0.45);
      }
      for (let k = 0; k < 40; k++) { const a = R() * 6.283, sp = R() * 6; spray.emitV(hx, hy, hz + 0.2, Math.cos(a) * sp, Math.sin(a) * sp, 8 + R() * 12, C_DIRT, 0.06 + R() * 0.12); }
    } else if (type === 'car') {                     // erster Knall, die Teile fliegen
      for (let k = 0; k < 110; k++) {
        const a = R() * 6.283, sp = 2 + R() * 10, up = 2 + R() * 8;
        fireCore.emit(hx, hy, hz + 0.4, Math.cos(a) * sp * 0.5, Math.sin(a) * sp * 0.5, up * 0.7, 1.4 + R() * 1.4, 0.3 + R() * 0.35, 0.6);
        fireOuter.emit(hx + (R() - 0.5) * 2, hy + (R() - 0.5) * 2, hz + 0.3 + R(), Math.cos(a) * sp, Math.sin(a) * sp, up, 1.8 + R() * 2, 0.5 + R() * 0.6, 0.5);
      }
      for (let k = 0; k < 220; k++) {
        const a = R() * 6.283, sp = 6 + R() * 20, up = 2 + R() * 12;
        embers.emit(hx, hy, hz + 0.3, Math.cos(a) * sp, Math.sin(a) * sp, up, 0.015 + R() * 0.03, 0.5 + R() * 1.1, 0.95);
      }
    } else {                                         // Schild: blauer Energieblitz, Funken prallen ab, kein Feuer
      for (let k = 0; k < 220; k++) {
        const a = R() * 6.283, el = (R() - 0.3) * 1.6, sp = 8 + R() * 18;
        blueSparks.emit(hx, hy, hz, Math.cos(a) * Math.cos(el) * sp, Math.sin(a) * Math.cos(el) * sp, Math.sin(el) * sp + 3, 0.015 + R() * 0.02, 0.3 + R() * 0.6, 1);
      }
      for (let k = 0; k < 40; k++) {
        const a = R() * 6.283, sp = 1 + R() * 3;
        blueGlow.emit(hx, hy, hz, Math.cos(a) * sp, Math.sin(a) * sp, R() * 2, 1 + R() * 1.4, 0.25 + R() * 0.3, 0.6);
      }
    }
    // Blitz, Druckring am Boden, Brandfleck oder Krater
    boomFlash.t = 0; boomFlash.m.position.set(hx, hz + 1.2, -hy); boomFlash.k = B.flash;
    boomFlash.m.material.color.setHex(type === 'shield' ? 0x9fdcff : 0xffffff);
    const ring = rings.reduce(function (a, b) { return a.t > b.t ? a : b; });
    ring.t = 0; ring.size = B.ring; ring.m.position.set(hx, gh + 0.09, -hy); ring.m.material.color.setHex(B.ringCol);
    if (hz - gh < 3 && type !== 'shield') {
      const s = type === 'mine' ? 5 + R() * 1.5 : type === 'homing' ? 6 + R() * 2 : 3.5 + R() * 2;
      scorch.setMatrixAt(scorchNext, new THREE.Matrix4().compose(new THREE.Vector3(hx, gh + 0.055, -hy),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), R() * 6.28), new THREE.Vector3(s, 1, s)));
      scorch.instanceMatrix.needsUpdate = true;
      scorchNext = (scorchNext + 1) % SCORCH_MAX;
    }
    // Licht wie im Film: die ganze Umgebung leuchtet kurz in der Farbe der Explosion, dann Nachglühen
    if (B.light >= boomLight.intensity * 0.6) {
      boomLight.position.set(hx, hz + 2.5, -hy); boomLight.intensity = B.light; boomLight.color.setHex(B.col); boomLightDecay = B.decay;
    }
    const d = camera.position.distanceTo(new THREE.Vector3(hx, hz, -hy)), near = clamp(1 - d / 260, 0.08, 1);
    if (!(opt && opt.silent)) DS.Audio.boom(near, type === 'tank' ? 'homing' : type);
    wallHit = Math.max(wallHit, B.rumble * near * near);
    addShake(B.shake[0] * near * near, B.shake[1], B.shake[2], B.shake[3]);
    addWave(hx, hz + 0.8, -hy, B.wave * near);
    if (B.vib && !(race.on && race.watch) && touch.on && near > 0.35 && navigator.vibrate) { try { navigator.vibrate(B.vib); } catch (e) { /* nicht erlaubt */ } }
    // Druckwelle schubst das eigene Auto
    const cd = Math.hypot(car.x - hx, car.y - hy);
    if (cd < B.push * 1.8 && cd > 0.5 && !car.loop && wreck.t <= 0 && Math.abs(car.z - hz) < 4) {
      const k = (1 - cd / (B.push * 1.8)) * B.push * 0.45, nx = (car.x - hx) / cd, ny = (car.y - hy) / cd;
      if (ui.mode === 'arcade') {
        const vx = Math.cos(car.theta) * car.s + nx * k, vy = Math.sin(car.theta) * car.s + ny * k;
        const sp = Math.hypot(vx, vy), fwd = vx * Math.cos(car.psi) + vy * Math.sin(car.psi) >= 0;
        car.s = fwd ? sp : -sp; if (sp > 0.2) car.theta = fwd ? Math.atan2(vy, vx) : Math.atan2(-vy, -vx);
      } else { car.vx += nx * k; car.vy += ny * k; }
      susp.hv += k * 0.25; susp.rv += (nx * -Math.sin(car.psi) + ny * Math.cos(car.psi)) * k * 0.2;
    }
    for (let k = 0; k < missileTargets.length; k++) {   // Druckwelle trifft Ziele in der Nähe
      const tg = missileTargets[k];
      if (tg.onBlast && Math.hypot(tg.x - hx, tg.y - hy) < 8) tg.onBlast(hx, hy, hz);
    }
  }
  // Brennendes Wrack, davonrollendes Rad, verzögerte zweite Explosion
  const burns = [], later = [], rolls = [];
  (function () {
    const geo = new THREE.TorusGeometry(0.27, 0.11, 8, 18), mat = new THREE.MeshStandardMaterial({ color: 0x151517, roughness: 0.9 });
    for (let k = 0; k < 3; k++) { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.position.y = -500; scene.add(m); rolls.push({ m: m, t: 9 }); }
  })();
  function addBurn(x, y, z, dur) { burns.push({ x: x, y: y, z: z, t: dur, acc: 0 }); }
  function rollWheel(x, y, z) {
    const w = rolls.reduce(function (a, b) { return a.t > b.t ? a : b; });
    const a = Math.random() * 6.283, sp = 7 + Math.random() * 6;
    Object.assign(w, { x: x, y: y, z: z + 0.6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 5 + Math.random() * 3, t: 0, dir: a, spin: 0 });
  }
  function updateBooms(dt) {
    for (let i = later.length - 1; i >= 0; i--) { later[i].t -= dt; if (later[i].t <= 0) { const f = later[i].f; later.splice(i, 1); f(); } }
    for (let i = burns.length - 1; i >= 0; i--) {
      const b = burns[i];
      b.t -= dt;
      if (b.t <= 0) { burns.splice(i, 1); continue; }
      b.acc += dt * 60;
      while (b.acc >= 1) {
        b.acc -= 1;
        const R = Math.random;
        fireOuter.emit(b.x + (R() - 0.5) * 2.4, b.y + (R() - 0.5) * 2.4, b.z + 0.4 + R() * 0.6, (R() - 0.5), (R() - 0.5), 2 + R() * 2, 0.5 + R() * 0.6, 0.35 + R() * 0.3, 0.45);
        if (R() < 0.55) boomSmoke.emit(b.x + (R() - 0.5) * 2, b.y + (R() - 0.5) * 2, b.z + 1.2, (R() - 0.5) * 0.6, (R() - 0.5) * 0.6, 2.5 + R() * 2.5, 0.8 + R() * 0.8, 1.8 + R() * 1.4, 0.3);
      }
    }
    for (let k = 0; k < rolls.length; k++) {
      const w = rolls[k];
      if (w.t >= 2.4) { if (w.m.position.y > -400) w.m.position.y = -500; continue; }
      w.t += dt;
      w.vz -= 9.81 * dt; w.x += w.vx * dt; w.y += w.vy * dt; w.z += w.vz * dt;
      let gh = 0;
      if (track.hasHeight) { track.surface(w.x, w.y, surfM, w.z); gh = surfM.gap ? -50 : surfM.h; }
      if (w.z < gh + 0.38) { w.z = gh + 0.38; w.vz = Math.abs(w.vz) > 2 ? -w.vz * 0.35 : 0; const f = Math.exp(-dt * 0.8); w.vx *= f; w.vy *= f; }
      w.spin += Math.hypot(w.vx, w.vy) / 0.38 * dt;
      w.m.position.set(w.x, w.z, -w.y);
      w.m.rotation.set(0, Math.atan2(w.vy, w.vx) + Math.PI / 2, 0); w.m.rotateX(w.spin);
    }
  }

  // Kamera wackelt je nach Art: Stärke a, Frequenz f, Abklingen dec, Anteil nach oben up
  const shake = { a: 0, f: 20, dec: 6, up: 0, t: 0 };
  function addShake(a, f, dec, up) {
    if (a <= shake.a * 0.8) return;
    shake.a = a; shake.f = f || 22; shake.dec = dec || 6; shake.up = up || 0; shake.t = 0;
  }
  function applyShake(dt) {
    if (shake.a < 0.002) { shake.a = 0; return; }
    shake.t += dt;
    const w = shake.t * shake.f * 6.283, a = shake.a;
    const on = Math.min(1, shake.t * 12);          // schwillt kurz an, sonst springt das erste Bild
    camera.position.x += a * on * (0.6 * Math.sin(w) + 0.25 * Math.sin(w * 1.71 + 1));
    camera.position.z += a * on * (0.6 * Math.sin(w * 1.13) + 0.25 * Math.sin(w * 1.57 + 2));
    camera.position.y += a * on * (0.5 * Math.sin(w * 0.87) + 0.2 * Math.sin(w * 1.93 + 3)) + shake.up * a * Math.exp(-shake.t * 8) * 1.5;
    shake.a *= Math.exp(-dt * shake.dec);
  }

  // Druckwelle im Bild: das Bild verzerrt sich kurz wie Hitzeflimmern in einem Ring, der schnell wächst.
  // Nur solange eine Welle läuft, wird über einen Zwischenpuffer gezeichnet (post), sonst direkt.
  const post = { rt: null, scene: new THREE.Scene(), cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), waves: [], size: new THREE.Vector2() };
  post.mat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, uWaves: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
      uAspect: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: [
      'uniform sampler2D tDiffuse; uniform vec4 uWaves[4]; uniform float uAspect; varying vec2 vUv;',
      'void main() {',
      '  vec2 uv = vUv;',
      '  for (int i = 0; i < 4; i++) {',
      '    vec4 w = uWaves[i];',
      '    if (w.w <= 0.0) continue;',
      '    vec2 d = vUv - w.xy; d.x *= uAspect;',
      '    float r = length(d), band = 0.03 + w.z * 0.18;',
      '    float k = 1.0 - smoothstep(0.0, band, abs(r - w.z));',
      '    vec2 n = d / max(r, 1e-4); n.x /= uAspect;',
      '    uv -= n * k * w.w * 0.035 * sign(r - w.z);',
      '  }',
      '  gl_FragColor = texture2D(tDiffuse, uv);',
      '  #include <colorspace_fragment>',
      '}'].join('\n'),
    depthTest: false, depthWrite: false
  });
  post.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post.mat));
  const waveV = new THREE.Vector3();
  // Zwischenpuffer in sRGB: so gelten für die Szene dieselben Shader wie beim direkten Zeichnen (kein Neuübersetzen)
  function postTarget() {
    renderer.getDrawingBufferSize(post.size);
    if (!post.rt || post.rt.width !== post.size.x || post.rt.height !== post.size.y) {
      if (post.rt) post.rt.dispose();
      post.rt = new THREE.WebGLRenderTarget(post.size.x, post.size.y, { samples: 4, colorSpace: THREE.SRGBColorSpace });
    }
    return post.rt;
  }
  function addWave(x, y, z, strength) {
    if (strength < 0.05) return;
    if (post.waves.length >= 4) post.waves.shift();
    post.waves.push({ x: x, y: y, z: z, t: 0, s: Math.min(1.6, strength) });
  }
  function renderMain(dt) {
    for (let i = post.waves.length - 1; i >= 0; i--) { post.waves[i].t += dt / 0.5; if (post.waves[i].t >= 1) post.waves.splice(i, 1); }
    if (!post.waves.length) {
      const had = post.rt;                           // Grösse geändert: Zwischenpuffer schon jetzt anlegen, nicht erst bei der Explosion
      if (had && postTarget() !== had) { renderer.setRenderTarget(post.rt); renderer.clear(); renderer.setRenderTarget(null); }
      renderer.render(scene, camera); return;
    }
    postTarget();
    const U = post.mat.uniforms;
    U.uAspect.value = post.size.x / Math.max(1, post.size.y);
    for (let k = 0; k < 4; k++) {
      const w = post.waves[k], v = U.uWaves.value[k];
      if (!w) { v.set(0, 0, 0, 0); continue; }
      waveV.set(w.x, w.y, w.z).project(camera);
      if (waveV.z > 1) { v.set(0, 0, 0, 0); continue; }      // hinter der Kamera
      v.set(waveV.x * 0.5 + 0.5, waveV.y * 0.5 + 0.5, 0.02 + 0.55 * Math.sqrt(w.t), w.s * (1 - w.t) * (1 - w.t));
    }
    renderer.setRenderTarget(post.rt);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    U.tDiffuse.value = post.rt.texture;
    renderer.render(post.scene, post.cam);
  }

  // Zeitlupe, wenn das eigene Auto zerstört wird: 0.6 s halbe Geschwindigkeit, der Ton wird dumpf
  const slowmo = { t: 0 };
  function slowEase() {                              // 0..1, in 0.15 s hinein und in 0.25 s hinaus
    if (slowmo.t <= 0) return 0;
    const k = clamp(Math.min((0.6 - slowmo.t) / 0.15, slowmo.t / 0.25), 0, 1);
    return k * k * (3 - 2 * k);
  }
  function startSlowmo() { slowmo.t = 0.6; DS.Audio.muffle(0.6); }

  // Vorführung: alle Explosionen nacheinander vor dem Auto (Knopf «Explosionen vorführen»)
  function demoBooms() {
    const steps = [
      ['1/6 Rakete', function (p) { boomAt(p.x, p.y, p.z + 0.6, 'rocket', { dir: p.dir }); }],
      ['2/6 Lenkrakete', function (p) { boomAt(p.x, p.y, p.z + 0.6, 'homing'); }],
      ['3/6 Mine', function (p) { boomAt(p.x, p.y, p.z + 0.3, 'mine'); }],
      ['4/6 Auto explodiert', function (p) { carBoom(p.x, p.y, p.z, 0xe63946); }],
      ['5/6 Schild wehrt ab', function (p) { boomAt(p.x, p.y, p.z + 0.8, 'shield'); }],
      ['6/6 Zeitlupe: das eigene Auto', function () { myWreck('der Vorführung'); }]
    ];
    steps.forEach(function (st, k) {
      later.push({ t: 0.2 + k * 3.2, f: function () {
        flash(st[0]);
        track.nearest(car.x, car.y, near, car.z);
        const i = (near.idx + Math.round(28 / track.ds)) % track.N;
        const p = { x: track.px[i], y: track.py[i], z: track.hasHeight ? track.hAt(i, 0, 0) : 0, dir: car.psi };
        st[1](p);
      } });
    });
  }

  // ------------------------------------------------------------------ Lenkrakete (Power-Up)
  /* Wunsch: «cruise missile, sie geht nach vorne, und verfolgt das nächste Auto und zerstört es. Die Missile fährt also die
   * Strecke ab (schneller als die Autos) … wenn man alleine fährt, dann zerstört man so sich selber».
   * Sie fliegt entlang der Strecke (Weg s, seitlich n, 60 cm über der Fahrbahn, auch über Rampen und in der Steilwand),
   * mit HOM.speed. Im Rennen ist das Ziel immer, wer gerade führt (homingLead, Wunsch: «ab sofort jagt sie immer nur den ersten
   * im Feld»), den anderen weicht sie aus. Allein ist es das eigene Auto, sobald sie HOM.arm Meter weit geflogen ist. Liegt das Ziel bis HOM.track Meter vor ihr, rückt sie seitlich auf seine Spur, ab HOM.near Meter fliegt sie
   * direkt darauf zu. Treffer entscheidet wie bei der Rakete der Schütze, ein Schild wehrt sie ab. Nach HOM.life Sekunden
   * explodiert sie von selbst. */
  const HOM = { speed: 100, accel: 55, arm: 80, track: 220, near: 40, life: 90, hit: 2.0 };
  const homing = { held: false };
  const hNear = { dist: 0, idx: 0, seg: 0, t: 0, nx: 0, ny: 0 };
  function latAt(i, x, y) { return -(x - track.px[i]) * track.ty[i] + (y - track.py[i]) * track.tx[i]; }
  function homingPlace(m) {                          // Lage aus Weg und Seite
    const N = track.N, ds = track.ds, L = N * ds;
    m.s = ((m.s % L) + L) % L;
    const u = m.s / ds, i = Math.floor(u) % N, f = u - Math.floor(u), j = (i + 1) % N;
    const tx = track.tx[i] + (track.tx[j] - track.tx[i]) * f, ty = track.ty[i] + (track.ty[j] - track.ty[i]) * f;
    const px = track.px[i] + (track.px[j] - track.px[i]) * f, py = track.py[i] + (track.py[j] - track.py[i]) * f;
    m.x = px - ty * m.n; m.y = py + tx * m.n;
    let h = m.hRoad || 0;
    if (track.hasHeight && !track.gap[i]) h = track.hAt(i, 0, m.n) * (1 - f) + track.hAt(i, 1, m.n) * f;
    m.hRoad = h;
    return Math.atan2(ty, tx);
  }
  function fireHoming() {
    const slot = missilePool.find(function (p) { return !p.busy; });
    if (!slot) return false;
    const first = homingLead(), aim = first === null || first === 'me' ? null : net.remotes.get(first);
    if (first === 'me') {                            // sonst träfe sie nach einer Runde mich selbst
      fireCool = 0.25;
      if (performance.now() - noAmmoT > 1500) { noAmmoT = performance.now(); flash('Du führst: Die Lenkrakete jagt nur Platz 1'); }
      return false;
    }
    homing.held = false;
    track.nearest(car.x, car.y, hNear, car.z);
    const c = Math.cos(car.psi), s = Math.sin(car.psi), vf = Math.max(0, car.vx * c + car.vy * s);
    const i = hNear.idx;
    const m = { slot: slot, homing: true, s: i * track.ds + 3, n: clamp(latAt(i, car.x, car.y), -8, 8), x: car.x + c * 2.35, y: car.y + s * 2.35,
      z: car.z + 0.78, dir: car.psi, v: vf + 10, vz: 0, t: 0, lit: false, acc: 0, dist: 0, warned: false };
    slot.busy = true; slot.g.scale.setScalar(1.3);
    missiles.push(m);
    fireCool = MSL.cool;
    for (let k = 0; k < 20; k++) trailSmoke.emit(m.x, m.y, m.z, car.vx * 0.4 + (Math.random() - 0.5) * 3, car.vy * 0.4 + (Math.random() - 0.5) * 3,
      Math.random() * 1.5, 0.3 + Math.random() * 0.3, 0.8 + Math.random() * 0.8, 0.35);
    susp.pv += 0.5; susp.hv -= 0.4;
    wallHit = Math.max(wallHit, 3); addShake(0.08);
    DS.Audio.launch(1);
    flash(aim ? 'Lenkrakete jagt ' + cpuName(aim.name, aim.bot) + '!' : 'Lenkrakete los!');
    netSend({ t: 'fx', k: 'h', d: [r3(m.s), r3(m.n), r3(m.z), r3(m.v)] });
    return true;
  }
  function remoteHoming(d, owner) {
    const slot = missilePool.find(function (p) { return !p.busy; });
    if (!slot) return;
    const m = { slot: slot, homing: true, remote: true, owner: owner, s: d[0], n: d[1], z: d[2], v: d[3], vz: 0, dir: 0, t: 0, lit: false,
      acc: 0, dist: 0, warned: false, x: 0, y: 0 };
    m.dir = homingPlace(m);
    slot.busy = true; slot.g.scale.setScalar(1.3);
    missiles.push(m);
    const dist = Math.hypot(m.x - car.x, m.y - car.y);
    if (dist < 200) DS.Audio.launch(clamp(1 - dist / 200, 0.1, 1) * 0.8);
  }
  // Ein Schritt: Ziel suchen, fliegen, Treffer prüfen. Gibt true zurück, wenn sie explodiert.
  /* Wer führt von denen, die noch fahren? 'me', die Nummer eines anderen, oder null (kein Rennen oder kein Gegner: dann zählt jedes
   * Auto). Ein Wrack bleibt Erster, die Rakete fliegt dann weiter, bis er wieder da ist. */
  function homingLead() {
    if (!race.on || race.phase !== 'race') return null;
    let best = null, top = -1, others = 0;
    net.remotes.forEach(function (r) {
      if (!r.visible || r.done) return;
      others++;
      if (r.prog > top) { top = r.prog; best = r.id; }
    });
    if (!race.watch && !race.done && (others || race.of > 1) && myProg() >= top) best = 'me';
    return best;
  }
  function homingStep(m, dt) {
    const N = track.N, ds = track.ds, L = N * ds;
    m.v = Math.min(HOM.speed, m.v + HOM.accel * dt);
    m.dist += m.v * dt;
    const armed = m.dist > HOM.arm;
    // Ziel: das nächste Auto vor der Rakete auf der Strecke (kurz hinter ihr zählt auch, sonst verliert sie es beim Treffen)
    let best = null, bd = 1e9, dodge = null;
    const first = homingLead();
    const consider = function (x, y, z, who, r) {
      track.nearest(x, y, hNear, z);
      let d = hNear.idx * ds - m.s;
      d = ((d % L) + L) % L; if (d > L - 12) d -= L;
      if (first !== null && who !== first) {         // nicht der Erste: seitlich vorbei statt hindurch
        const lat = latAt(hNear.idx, x, y);
        if (d > -4 && d < 50 && Math.abs(lat - m.n) < 2.6) dodge = lat + (lat > 5 ? -3 : lat < -5 || m.n > lat ? 3 : -3);
        return;
      }
      if (d < bd) { bd = d; best = { x: x, y: y, z: z, who: who, r: r, lat: latAt(hNear.idx, x, y), d: d }; }
    };
    const meOwner = !m.remote;
    if (!car.loop && wreck.t <= 0 && wreck.shield <= 0 && !raceOut() && (armed || !meOwner)) consider(car.x, car.y, car.z, 'me', null);
    net.remotes.forEach(function (r) {
      if (!r.visible || r.target.alive === false) return;
      if (r.id === m.owner && !armed) return;          // das Auto des Schützen erst, wenn sie weit genug weg ist
      consider(r.target.x, r.target.y, r.target.z - 0.6, r.id, r);
    });
    const z0 = m.z;
    if (best && bd < HOM.near) {                         // nah: direkt darauf zu
      const tx = best.x - m.x, ty = best.y - m.y, tz = best.z + 0.6 - m.z, d = Math.hypot(tx, ty, tz) || 1;
      const step = Math.min(d, m.v * dt);
      m.x += tx / d * step; m.y += ty / d * step; m.z += tz / d * step;
      m.dir = Math.atan2(ty, tx);
      track.nearest(m.x, m.y, hNear, m.z);
      m.s = hNear.idx * ds; m.n = latAt(hNear.idx, m.x, m.y);
    } else {                                             // sonst der Strecke entlang, seitlich auf die Spur des Ziels
      m.s += m.v * dt;
      const want = best && bd < HOM.track ? clamp(best.lat, -9, 9) : m.n * Math.exp(-dt * 0.3);
      if (dodge !== null) m.n += clamp(dodge - m.n, -11 * dt, 11 * dt); else m.n += clamp(want - m.n, -7 * dt, 7 * dt);
      m.dir = homingPlace(m);
      m.z += (m.hRoad + 0.6 - m.z) * Math.min(1, dt * 14);
    }
    m.vz = (m.z - z0) / Math.max(dt, 1e-3);
    if (!best) return false;
    // Warnung, wenn sie hinter mir her ist
    if (best.who === 'me' && bd < 150 && !m.warned) { m.warned = true; flash('Achtung: Lenkrakete hinter dir!'); }
    // Treffer
    if (Math.hypot(best.x - m.x, best.y - m.y, best.z + 0.6 - m.z) > HOM.hit) return false;
    if (m.remote) return false;                          // fremde Lenkrakete: der Schütze meldet den Treffer
    if (best.who === 'me') {
      if (shield.on > 0) { shieldMat.uniforms.uHit.value = 1; m.blocked = true; flash('Schild hält!'); return true; }
      netSend({ t: 'fx', k: 'hit', d: [net.id, r3(m.x), r3(m.y), r3(m.z)] });
      myWreck('der eigenen Lenkrakete');
      return true;
    }
    best.r.target.onHit(m);
    return true;
  }

  // ------------------------------------------------------------------ Minen (Power-Up)
  /* Wunsch: «Mienen! Es fallen drei Stück hinten raus und bleiben am Boden. Bei Kontakt mit Auto explodieren sie, oder nach
   * 5 Sekunden.» Leertaste oder □ wirft alle drei auf einmal hinten ab, leicht gefächert. Sie rutschen aus und liegen
   * dann still, ein rotes Licht blinkt immer schneller. Berührt ein Auto eine Mine, explodiert sie und das Auto auch
   * (ein Schild schützt). Nach MINE.life Sekunden explodiert sie von selbst, und wer näher als MINE.blast Meter steht,
   * explodiert mit. Das eigene Auto löst eigene Minen erst nach MINE.armOwn Sekunden aus.
   * Online: Jedes Spiel entscheidet selbst, ob das eigene Auto eine Mine berührt, und meldet es (fx «mx»). Abwurf als
   * fx «mi» (je Mine eine Meldung). */
  const MINE = { life: 5, blast: 3.5, armOwn: 1.0, arm: 0.3, touch: 1.45, gap: 0.5, POOL: 15 };
  const mineItem = { held: false, queue: 0, wait: 0 };   // queue: Minen, die noch fallen (alle 0.5 s eine)
  const mines = [], minePool = [];
  let mineNext = 1;
  (function () {
    const bodyM = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.45, metalness: 0.7 });
    const ringM = new THREE.MeshStandardMaterial({ color: 0xd8a400, roughness: 0.5, metalness: 0.3 });
    const bodyG = new THREE.CylinderGeometry(0.34, 0.4, 0.14, 22).translate(0, 0.07, 0);
    const domeG = new THREE.SphereGeometry(0.22, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.13, 0);
    const ringG = new THREE.TorusGeometry(0.36, 0.03, 6, 24).rotateX(Math.PI / 2).translate(0, 0.1, 0);
    const pinG = new THREE.CylinderGeometry(0.025, 0.025, 0.12, 6);
    const ledG = new THREE.SphereGeometry(0.055, 10, 6);
    const glowT = radTex([[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,90,60,0.6)'], [1, 'rgba(255,40,20,0)']]);
    for (let k = 0; k < MINE.POOL; k++) {
      const g = new THREE.Group();
      const add = function (geo, mat) { const o = new THREE.Mesh(geo, mat); o.castShadow = true; g.add(o); return o; };
      add(bodyG, bodyM); add(domeG, bodyM); add(ringG, ringM);
      for (let p = 0; p < 6; p++) {                    // Zünder rundherum
        const pin = add(pinG, ringM), a = p / 6 * Math.PI * 2;
        pin.position.set(Math.cos(a) * 0.25, 0.2, Math.sin(a) * 0.25);
      }
      const ledM = new THREE.MeshBasicMaterial({ color: 0x400000 });
      const led = new THREE.Mesh(ledG, ledM); led.position.y = 0.36; g.add(led);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: 0xff3020, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0 }));
      glow.scale.set(1.1, 1.1, 1); glow.position.y = 0.38; glow.layers.set(1); g.add(glow);
      g.position.set(0, -500, 0);
      scene.add(g);
      minePool.push({ g: g, ledM: ledM, glow: glow, busy: false });
    }
  })();
  function spawnMine(owner, id, x, y, z, vx, vy) {
    const slot = minePool.find(function (p) { return !p.busy; });
    if (!slot) return null;
    slot.busy = true;
    const m = { slot: slot, owner: owner, id: id, x: x, y: y, z: z, vx: vx, vy: vy, vz: 1.2, t: 0, rest: false, spin: Math.random() * 6.28 };
    mines.push(m);
    return m;
  }
  function removeMine(m, boom) {
    m.slot.busy = false; m.slot.g.position.y = -500;
    mines.splice(mines.indexOf(m), 1);
    if (boom) boomAt(m.x, m.y, m.z + 0.3, 'mine');
  }
  function dropMines() {                             // drei Minen nacheinander, alle MINE.gap Sekunden eine
    mineItem.held = false; mineItem.queue = 3; mineItem.wait = 0;
    flash('Minen!');
    hud.ammoGot = true;
  }
  function dropOneMine() {
    const c = Math.cos(car.psi), s = Math.sin(car.psi), nx = -s, ny = c, k = (Math.random() - 0.5) * 0.6;
    const x = car.x - c * 2.5 + nx * k, y = car.y - s * 2.5 + ny * k;
    const vx = car.vx * 0.3 - c * 2 + nx * k * 2, vy = car.vy * 0.3 - s * 2 + ny * k * 2;
    const id = mineNext++;
    const m = spawnMine(net.id || 0, id, x, y, car.z + 0.45, vx, vy);
    if (m) netSend({ t: 'fx', k: 'mi', d: [id, r3(x), r3(y), r3(m.z), r3(vx), r3(vy)] });
    DS.Audio.rock(0.6);
  }
  function remoteMine(d, owner) {
    if (mines.some(function (m) { return m.owner === owner && m.id === d[0]; })) return;
    spawnMine(owner, d[0], d[1], d[2], d[3], d[4], d[5]);
  }
  function mineHitMe(m, byOwn) {                    // mein Auto hat die Mine ausgelöst (oder steht im Feuer)
    if (shield.on > 0) { shieldMat.uniforms.uHit.value = 1; boomAt(car.x, car.y, car.z + 0.8, 'shield'); flash('Schild hält!'); return; }
    const by = net.remotes.get(m.owner);
    myWreck(byOwn ? 'der eigenen Mine' : 'einer Mine von ' + (by ? by.name : 'jemandem'));
  }
  function netMineBoom(sender, d) {                 // jemand hat eine Mine ausgelöst
    const owner = d[0], id = d[1], hit = d[2] > 0.5;
    const m = mines.find(function (q) { return q.owner === owner && q.id === id; });
    if (m) removeMine(m, true);
    if (!hit) return;
    const r = net.remotes.get(sender);
    if (r && r.visible && !r.down && !r.bubble) {
      carBoom(r.group.position.x, -r.group.position.z, r.group.position.y, r.color);
      r.down = WRECK.t; r.downSince = performance.now();
    }
  }
  function updateMines(dt) {
    if (mineItem.queue > 0) {                        // die nächste Mine fällt
      mineItem.wait -= dt;
      if (mineItem.wait <= 0) {
        if (wreck.t > 0 || car.loop) mineItem.queue = 0;
        else { dropOneMine(); mineItem.queue--; mineItem.wait = MINE.gap; }
        hud.ammoGot = true;
      }
    }
    const myId = net.id || 0, t = performance.now() / 1000;
    const canHit = !raceOut() && !car.loop && !car.air && wreck.t <= 0 && wreck.shield <= 0;
    const c = Math.cos(car.psi), s = Math.sin(car.psi);
    for (let i = mines.length - 1; i >= 0; i--) {
      const m = mines[i];
      m.t += dt;
      // fallen, rutschen, liegen
      if (!m.rest) {
        m.vz -= 9.81 * dt;
        m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
        let gh = 0, gap = false;
        if (track.hasHeight) { track.surface(m.x, m.y, surfM, m.z + 0.5); gh = surfM.h; gap = surfM.gap; }
        if (!gap && m.z <= gh) {
          m.z = gh; m.vz = 0;
          const f = Math.exp(-dt * 5); m.vx *= f; m.vy *= f;
          if (Math.hypot(m.vx, m.vy) < 0.15) m.rest = true;
        }
        if (m.z < -30) { removeMine(m, false); continue; }
        m.spin += Math.hypot(m.vx, m.vy) * dt;
      }
      const own = m.owner === myId;
      // mein Auto berührt die Mine (zwei Kreise wie beim Zusammenstoss)
      if (canHit && m.t > (own ? MINE.armOwn : MINE.arm) && Math.abs(m.z - car.z) < 1.0) {
        const d1 = Math.hypot(car.x + c * CAR_OFF - m.x, car.y + s * CAR_OFF - m.y);
        const d2 = Math.hypot(car.x - c * CAR_OFF - m.x, car.y - s * CAR_OFF - m.y);
        if (Math.min(d1, d2) < MINE.touch) {
          netSend({ t: 'fx', k: 'mx', d: [m.owner, m.id, shield.on > 0 ? 0 : 1] });
          removeMine(m, true);
          mineHitMe(m, own);
          continue;
        }
      }
      if (m.t >= MINE.life) {                         // Zeit um: explodiert von selbst
        removeMine(m, true);
        if (canHit && Math.hypot(car.x - m.x, car.y - m.y) < MINE.blast && Math.abs(m.z - car.z) < 2) mineHitMe(m, own);
        continue;
      }
      // Bild: liegt auf dem Boden, Licht blinkt immer schneller
      const g = m.slot.g;
      g.position.set(m.x, m.z, -m.y); g.rotation.y = m.spin;
      const rate = 2 + 10 * Math.pow(m.t / MINE.life, 2), on = Math.sin(t * rate * 6.283) > 0;
      m.slot.ledM.color.setHex(on ? 0xff2a1a : 0x400000);
      m.slot.glow.material.opacity = on ? 0.9 : 0;
    }
  }
  function clearMines(onlyOwn) {
    const myId = net.id || 0;
    mines.slice().forEach(function (m) { if (!onlyOwn || m.owner === myId) removeMine(m, false); });
  }

  /* Ein Druck feuert alle Raketen des Vorrats, alle SALVO_GAP Sekunden eine (Wunsch: «bei einem Button Press werden gleich
   * alle drei abgefeuert, auch mit 0.5s Pause, gleich wie Mine»). Jede fliegt dorthin, wohin das Auto dann zeigt. */
  const SALVO_GAP = 0.5, salvo = { on: false, wait: 0 };
  function salvoStep(dt) {
    if (!salvo.on) return;
    if (ammo <= 0) { salvo.on = false; return; }
    if (wreck.t > 0 || raceOut()) { ammo = 0; salvo.on = false; return; }   // getroffen oder Rennen vorbei: der Rest ist weg
    salvo.wait -= dt;
    if (salvo.wait > 0) return;
    fireCool = 0;
    if (fireMissile()) salvo.wait = SALVO_GAP;
    if (ammo <= 0) salvo.on = false;
  }
  function inTrain(x, y, z, r) {
    const a = train.at;
    if (!a.on || z >= track.TRAIN.h) return false;
    track.toRail(x, y, railQ);
    return Math.abs(railQ.Y - track.rail.y) < track.TRAIN.half + r && railQ.X > a.x0 - r && railQ.X < a.x1 + r;
  }
  function updateMissiles(dt) {
    fireCool = Math.max(0, fireCool - dt);
    salvoStep(dt);
    const hw = track.width / 2;
    for (let i = missiles.length - 1; i >= 0; i--) {
      const m = missiles[i], c = Math.cos(m.dir), s = Math.sin(m.dir);
      m.t += dt;
      if (m.t >= MSL.eject && !m.lit) {              // Zündung
        m.lit = true;
        for (let k = 0; k < 24; k++) trailSmoke.emit(m.x - c, m.y - s, m.z, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4,
          Math.random() * 2, 0.35 + Math.random() * 0.4, 1 + Math.random(), 0.4);
      }
      if (m.lit) m.v = Math.min(MSL.speed, m.v + MSL.accel * dt);
      let exploded = false;
      if (m.homing) exploded = homingStep(m, dt);
      const steps = m.homing ? 0 : Math.max(1, Math.ceil(m.v * dt / 0.5)), h = dt / Math.max(1, steps);
      for (let k = 0; k < steps && !exploded; k++) {
        let gh = 0, gap = false;
        if (track.hasHeight) { track.surface(m.x, m.y, surfM, m.z); gh = surfM.h; gap = surfM.gap; if (gap && track.overRail) gh = 5.4; }   // über dem Gleis nicht in die Lücke tauchen
        if (m.lit) m.vz += ((gh + MSL.alt - m.z) * 7 - m.vz) * Math.min(1, h * 6);   // folgt dem Gelände
        else m.vz -= 9.81 * 0.6 * h;
        m.x += c * m.v * h; m.y += s * m.v * h; m.z += m.vz * h;
        // Mulde und Wellen der Achterbahn: Die Strasse steigt schneller, als die Rakete nachregelt. Sie gleitet dann daran entlang,
        // nur ein Absatz (Kante eines Kickers) hält sie auf.
        if (track.crest && m.lit && !gap && Math.abs(surfM.hs) < 1) {
          track.surface(m.x, m.y, surfM, m.z);
          const under = surfM.h + 0.3 - m.z;
          if (!surfM.gap && Math.abs(surfM.lat) <= hw && under > 0 && under < 0.6) {
            gh = surfM.h; m.z = gh + 0.3; m.vz = Math.max(m.vz, surfM.hs * m.v * (c * surfM.ly - s * surfM.lx));
          }
        }
        track.nearest(m.x, m.y, nearM, m.z);
        if (nearM.dist > hw - 0.12 && m.z - gh < 0.85) { exploded = true; break; }            // Leitplanke
        if (inTrain(m.x, m.y, m.z, 0.3)) { exploded = true; break; }
        if (nearM.dist > hw + 4) { exploded = true; break; }                                  // weit neben der Strecke
        if (!gap && m.z < gh + 0.06) { exploded = true; break; }                              // Boden, Rampe
        // Ob eine fremde Rakete ein Auto trifft, meldet ihr Schütze (fx «hit»), bis dahin fliegt sie hier weiter
        if (!m.remote) for (let q = 0; q < missileTargets.length; q++) {
          const tg = missileTargets[q];
          if (tg.alive === false) continue;
          if (Math.hypot(tg.x - m.x, tg.y - m.y, (tg.z || 0) - m.z) < (tg.r || 1.5)) { if (tg.onHit) tg.onHit(m); exploded = true; break; }
        }
      }
      if (exploded || m.t > (m.homing ? HOM.life : MSL.life)) { explode(m, m.x, m.y, m.z); continue; }
      const g = m.slot.g;
      g.position.set(m.x, m.z, -m.y);
      g.rotation.set(0, m.dir, Math.atan2(m.vz, Math.max(m.v, 1)));
      const fl = m.lit ? 0.75 + Math.random() * 0.5 : 0;
      m.slot.flame.scale.set(1, fl ? 1 : 0.001, fl ? 1 : 0.001); m.slot.flame.scale.x = fl || 0.001;
      m.slot.core.scale.set(fl ? 0.8 + Math.random() * 0.4 : 0.001, fl ? 1 : 0.001, fl ? 1 : 0.001);
      // Rauchspur und Funken aus der Düse
      m.acc += (m.lit ? 70 : 6) * dt;
      while (m.acc >= 1) {
        m.acc -= 1;
        const back = 0.9 + Math.random() * m.v * dt;
        trailSmoke.emit(m.x - c * back, m.y - s * back, m.z, (Math.random() - 0.5) * 1.2 - c * 3, (Math.random() - 0.5) * 1.2 - s * 3,
          Math.random() * 0.6, 0.18 + Math.random() * 0.14, 1.2 + Math.random() * 1.4, 0.32);
        if (m.lit && Math.random() < 0.6) embers.emit(m.x - c * back, m.y - s * back, m.z, -c * 8 + (Math.random() - 0.5) * 5,
          -s * 8 + (Math.random() - 0.5) * 5, (Math.random() - 0.3) * 3, 0.02, 0.15 + Math.random() * 0.25, 0.9);
      }
    }
    // Druckwellen, Lichtblitz, Partikel
    for (let k = 0; k < rings.length; k++) {
      const r = rings[k];
      if (r.t >= 1) { if (r.m.material.opacity) { r.m.material.opacity = 0; r.m.position.y = -500; } continue; }
      r.t = Math.min(1, r.t + dt / 0.55);
      const sz = 1 + (r.size || 30) * Math.sqrt(r.t);
      r.m.scale.set(sz, 1, sz); r.m.material.opacity = (1 - r.t) * 0.9;
    }
    if (boomFlash.t < 1) {
      boomFlash.t = Math.min(1, boomFlash.t + dt / 0.22);
      const fs = (6 + 26 * boomFlash.t) * (boomFlash.k || 1); boomFlash.m.scale.set(fs, fs, 1); boomFlash.m.material.opacity = (1 - boomFlash.t) * (1 - boomFlash.t);
      if (boomFlash.t >= 1) boomFlash.m.position.y = -500;
    }
    boomLight.intensity *= Math.exp(-dt * (boomLight.intensity > 1500 ? boomLightDecay : boomLightDecay * 0.45));   // Nachglühen
    if (boomLight.intensity < 1) boomLight.intensity = 0;
    updateBooms(dt);
    for (let k = 0; k < boomFx.length; k++) boomFx[k].update(dt);
  }

  const drops = makeDrops(60000, { color: 0xdbe8f2, gravity: 9.81, drag: 0.95, grow: 0, soft: false, maxPx: 8 });
  const mist = makeDrops(2500, { color: 0xf3f6f9, gravity: 0.4, drag: 2.0, grow: 3.0, soft: true, maxPx: 500 });
  const spray = makeParticles(700, 0.72, { seg: 5, life: 0.95, size: 0.07, grow: 0.9, rise: 0, spread: 0, gravity: 14 });

  // ------------------------------------------------------------------ Kamera
  const cam = { x: 0, y: 0, z: 0, h: 0, ppm: 10, yaw: 0, pull: 0, snap: true, blend: false, back: 0, gx: 0, gy: 0, gvx: 0, gvy: 0 };
  // Lage der Kamera von hinten: Ort, Blickpunkt, oben. mix baut den Sprung beim Wechsel in den Looping und heraus ab.
  const camP = new THREE.Vector3(), camT = new THREE.Vector3(), camU = new THREE.Vector3(0, 1, 0);
  const camMix = { p: new THREE.Vector3(), t: new THREE.Vector3(), u: new THREE.Vector3(), last: new THREE.Vector3(), w: 0, loop: false };
  const camA = {}, camB = {};
  let stageW = 1, stageH = 1;

  function resize() {
    stageW = Math.max(1, stage.clientWidth); stageH = Math.max(1, stage.clientHeight);
    renderer.setSize(stageW, stageH, false);
    const pr = renderer.getPixelRatio();
    waterRT.setSize(Math.max(64, Math.round(stageW * pr * 0.5)), Math.max(64, Math.round(stageH * pr * 0.5)));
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
  const SKY = SKY_HORIZON.clone(), SKY_TOP = new THREE.Color(0x6e93c2), GRASS_BG = new THREE.Color(0x47763a);
  const chaseFog = new THREE.Fog(0xe9c8a2, 160, 1150);           // Dunst in der Farbe des Abendhorizonts
  const wrapA = function (a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

  function updateChaseCamera(dt) {
    // Blickrichtung zwischen Nase und Fahrtrichtung: im Drift sieht man das Auto schräg von hinten
    const reversing = (ui.mode === 'arcade' ? car.s : car.u) < -0.5;
    const L = car.loop, snap = cam.snap;
    // Eigenes Auto zerstört: Es steht schlagartig, die Kamera rollt aber weich aus (wreck.gx, gy), behält ihre Richtung und
    // fährt etwas zurück und hoch. Ohne das stoppte das Bild von 150 km/h in einem einzigen Bild («rucket es stark»).
    const dead = wreck.t > 0;
    if (snap) cam.back = 0; else cam.back = (cam.back || 0) + ((dead ? 1 : 0) - (cam.back || 0)) * (1 - Math.exp(-dt * (dead ? 2.2 : 1.4)));
    const gl = Math.exp(-dt / 0.13);
    if (snap) cam.gx = cam.gy = cam.gvx = cam.gvy = 0;
    else if (dead) { cam.gx += cam.gvx * dt; cam.gy += cam.gvy * dt; cam.gvx *= gl; cam.gvy *= gl; }
    else { const k = Math.exp(-dt * 3); cam.gx *= k; cam.gy *= k; }
    let dir = L ? L.def.heading : dead ? cam.yaw : car.psi;
    if (!L && !reversing && car.speed > 2) dir += wrapA(Math.atan2(car.vy, car.vx) - car.psi) * 0.7 * clamp((car.speed - 2) / 6, 0, 1);
    const sp = clamp(car.speed / 50, 0, 1);
    if (cam.snap) { cam.yaw = dir; cam.pull = sp; cam.z = car.z; cam.snap = false; }
    else {
      cam.yaw += wrapA(dir - cam.yaw) * (1 - Math.exp(-dt * 5.5));
      cam.z += (car.z - cam.z) * (1 - Math.exp(-dt * 6));          // Höhe folgt dem Auto leicht verzögert
      cam.pull += (sp - cam.pull) * (1 - Math.exp(-dt * 2.5));
    }
    // bei Tempo rückt die Kamera etwas ab und der Blickwinkel wird weiter
    const dist = clamp(ui.zoom * 0.17, 4.5, 18) * (1 + 0.22 * cam.pull) + 5 * cam.back;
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
      const ax = car.x + cam.gx, ay = car.y + cam.gy, kx = ax - cx * dist, ky = ay - cy * dist;
      let kh = cam.z + 0.6 + dist * 0.34;
      if (track.hasHeight) {                                       // nicht in die Steilwand oder eine Rampe eintauchen
        track.surface(kx, ky, camSurf, car.z);
        if (Math.abs(camSurf.lat) <= track.width / 2 + 0.5) kh = Math.max(kh, camSurf.h + 1.5);
      }
      camP.set(kx, kh, -ky);
      const ahead = dist * 0.55 * (1 - 0.7 * cam.back);
      camT.set(ax + cx * ahead, 1.0 + 0.5 * (car.z + cam.z), -(ay + cy * ahead));
      camU.set(0, 1, 0);
    }
    if (snap) camMix.w = 0;
    else if (!!L !== camMix.loop || cam.blend) {
      camMix.p.copy(camera.position).sub(camP); camMix.t.copy(camMix.last).sub(camT); camMix.u.copy(camera.up).sub(camU);
      camMix.w = 1;
    }
    camMix.loop = !!L; cam.blend = false;
    if (camMix.w > 0) {
      camMix.w = Math.max(0, camMix.w - dt / 0.45);
      const w = camMix.w * camMix.w * (3 - 2 * camMix.w);
      camP.addScaledVector(camMix.p, w); camT.addScaledVector(camMix.t, w); camU.addScaledVector(camMix.u, w).normalize();
    }
    camMix.last.copy(camT);
    camera.up.copy(camU); camera.position.copy(camP); camera.lookAt(camT);
    camera.fov = 58 + 12 * cam.pull + 13 * turbo.mix;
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
      const see = c && ui.cam !== 'chase' && car.z < c.h - 4 && Math.hypot(car.x - c.x, car.y - c.y) < 42 ? 0.25 : 1;
      for (let i = 0; i < spanMats.length; i++) spanMats[i].opacity += (see - spanMats[i].opacity) * Math.min(1, dt * 8);
    }
    if (ui.cam === 'chase') { updateChaseCamera(dt); return; }
    if (scene.fog) { scene.fog = null; scene.background = GRASS_BG; camera.up.set(0, 0, -1); camera.fov = FOV; smoke.setScale(1); }
    // Alles skaliert mit der Fenstergrösse: grösseres Fenster = grössere Darstellung
    const viewM = ui.zoom * (1 + 0.35 * clamp(car.speed / 45, 0, 1));
    const ppm = Math.sqrt(stageW * stageH) / viewM;
    const tx = car.x + clamp(car.vx * 0.5, -0.27 * stageW / ppm, 0.27 * stageW / ppm);
    const ty = car.y + clamp(car.vy * 0.5, -0.27 * stageH / ppm, 0.27 * stageH / ppm);
    // auf Strecken mit echten Höhen steigt die Kamera mit dem Auto, sonst käme es ihr zu nah
    const th = track.high ? car.z : 0;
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
  const DRIVE_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight'];
  window.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target && e.target.tagName === 'INPUT' && e.target.type === 'text') {   // Namensfeld: Tasten gehören dem Feld
      if (e.code === 'Enter' || e.code === 'Escape') e.target.blur();
      return;
    }
    if (home.open) {                                // Titelbild: Pfeile wählen, Enter startet
      if (e.code === 'KeyF') toggleFull();
      else if (e.code === 'KeyM') toggleSound();
      else if (!e.repeat && homeKey(e.code)) e.preventDefault();
      return;
    }
    if (pickOpen() && (e.repeat || pickKey(e.code))) { e.preventDefault(); return; }
    if (e.code === 'Space') {                       // Rakete
      e.preventDefault();
      if (!e.repeat) wantFire = true;
      if (document.activeElement && document.activeElement.blur && document.activeElement !== document.body) document.activeElement.blur();
      return;
    }
    if (DRIVE_KEYS.indexOf(e.code) >= 0) {
      keys[e.code] = true; e.preventDefault();
      if (document.activeElement && document.activeElement.blur && document.activeElement !== document.body) document.activeElement.blur();
      return;
    }
    if (e.target && (e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.code === 'KeyC') toggleCam();
    else if (e.code === 'KeyH') { if (ADMIN) togglePanel(); }
    else if (e.code === 'KeyF') toggleFull();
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

  // ------------------------------------------------------------------ Touch-Steuerung (Handy, Tablet)
  /* Schaltet sich auf Geräten mit Touchscreen von selbst ein (grober Zeiger laut Browser), sonst bei der ersten Berührung.
   * Links ein Stick zum Lenken (nur waagrecht, Daumen), rechts Gas, Bremse, Drift und Power-Up. Jedes Feld folgt seinem
   * eigenen Finger (Pointer Events mit Capture), mehrere Finger gleichzeitig gehen. Hochkant erscheint ein Hinweis. */
  const touch = { on: false, steer: 0, gas: 0, brake: 0, drift: false };
  function touchEnable() { if (touch.on) return; touch.on = true; document.body.classList.add('touch'); }
  if ((window.matchMedia && matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints > 0 && 'ontouchstart' in window)) touchEnable();
  window.addEventListener('touchstart', touchEnable, { passive: true });
  (function () {
    const stick = $('tStick'), knob = $('tKnob');
    let R = 58;
    let sid = null, cx = 0;
    const move = function (e) {
      const dx = clamp(e.clientX - cx, -R, R);
      knob.style.transform = 'translateX(' + dx + 'px)';
      let s = dx / R;
      s = Math.abs(s) < 0.06 ? 0 : (s - Math.sign(s) * 0.06) / 0.94;
      touch.steer = s;
    };
    stick.addEventListener('pointerdown', function (e) {
      e.preventDefault(); sid = e.pointerId;
      try { stick.setPointerCapture(sid); } catch (err) { /* ältere Browser */ }
      const r = stick.getBoundingClientRect(); cx = r.left + r.width / 2; R = Math.min(58, r.width / 2 - 8); move(e);
    });
    stick.addEventListener('pointermove', function (e) { if (e.pointerId === sid) move(e); });
    const end = function (e) { if (e.pointerId !== sid) return; sid = null; touch.steer = 0; knob.style.transform = ''; };
    stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
    const btn = function (id, down, up) {
      const el = $(id);
      el.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* ältere Browser */ }
        el.classList.add('on'); down();
      });
      const u = function () { el.classList.remove('on'); if (up) up(); };
      el.addEventListener('pointerup', u); el.addEventListener('pointercancel', u);
      el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    };
    btn('tGas', function () { touch.gas = 1; }, function () { touch.gas = 0; });
    btn('tBrake', function () { touch.brake = 1; }, function () { touch.brake = 0; });
    btn('tDrift', function () { touch.drift = true; }, function () { touch.drift = false; });
    btn('tItem', function () { wantFire = true; });
  })();

  // Vollbild (Knopf «Vollbild», Taste F). Auf dem Handy dreht es danach wenn möglich ins Querformat (Android).
  function fullElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fullSupported() {
    const d = document.documentElement;
    return !!(d.requestFullscreen || d.webkitRequestFullscreen) && document.fullscreenEnabled !== false;
  }
  function toggleFull() {
    const d = document.documentElement;
    if (fullElement()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    const req = d.requestFullscreen || d.webkitRequestFullscreen;
    if (!req) return;
    const p = req.call(d, { navigationUI: 'hide' });
    const lock = function () { if (touch.on && screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function () {}); };
    if (p && p.then) p.then(lock).catch(function () {}); else lock();
  }
  function readInput(now) {
    if (wantFire) { wantFire = false; if (!pickOpen()) useItem(); }
    let steer = 0, thr = 0, brk = 0, hb = false;
    if (keys.ArrowLeft || keys.KeyA) steer -= 1;
    if (keys.ArrowRight || keys.KeyD) steer += 1;
    if (keys.ArrowUp || keys.KeyW) thr = 1;
    if (keys.ArrowDown || keys.KeyS) brk = 1;
    if (keys.ShiftLeft || keys.ShiftRight) hb = true;
    if (touch.on) {                                 // Touch-Steuerung
      const s = (1 - P.expo) * touch.steer + P.expo * touch.steer * touch.steer * touch.steer;
      if (Math.abs(s) > Math.abs(steer)) steer = s;
      thr = Math.max(thr, touch.gas); brk = Math.max(brk, touch.brake); hb = hb || touch.drift;
    }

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
      if (edge(2)) wantFire = true;                 // □: Rakete
      const pl = edge(14), pr = edge(15), px = edge(0);   // Streckenwahl: Steuerkreuz und ✕
      if (pickOpen()) { if (pl) pickKey('ArrowLeft'); if (pr) pickKey('ArrowRight'); if (px) pickKey('Enter'); }

      if (ui.rumble && !(race.on && race.watch) && g.vibrationActuator && g.vibrationActuator.playEffect && now - pad.lastRumble > 90) {
        const s = Math.max(Math.max(car.slideR, car.slideF * 0.7) * clamp(car.speed / 8, 0, 1),
          0.3 * car.mud * clamp(car.speed / 15, 0, 1),     // im Sumpf rüttelt es leicht
          0.4 * car.ford * clamp(car.speed / 10, 0, 1),    // im tiefen Wasser stärker
          0.22 * car.gravel * clamp(car.speed / 12, 0, 1));  // Schotter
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
    input.brake = clamp(brk, 0, 1); input.handbrake = hb && ui.mode === 'sim';   // im Arcade-Modus gibt es keine Drift-Taste mehr
    if (pickOpen()) { input.steer = input.throttle = input.brake = 0; input.handbrake = false; }   // die Tasten gehören der Streckenwahl
  }
  window.addEventListener('gamepadconnected', function () { pad.name = undefined; });
  window.addEventListener('gamepaddisconnected', function () { pad.name = undefined; });

  // ------------------------------------------------------------------ Aktionen
  function placeCar(i) {
    Object.assign(car, DS.Physics.createCar(), DS.Arcade.createCar(), { z: 0, vz: 0, gz: 0, air: false, squash: 0, airSteer: 0, loop: null, fell: false, offIdx: 0, wide: false, kick: 0, mud: 0, ford: 0, gravel: 0 });
    car.x = track.px[i]; car.y = track.py[i];
    if (track.hasHeight) car.z = track.hAt(i, 0, 0);                       // auch auf der oberen Ebene auf der Fahrbahn
    car.psi = Math.atan2(track.ty[i], track.tx[i]);
    car.theta = car.psi;
    skid.lift(); cam.snap = true; bumpClear();
  }
  /* Wie placeCar, aber nicht auf ein anderes Auto (Wunsch: «nicht dort, wo schon eins steht»): Ist der Platz besetzt, der
   * nächste freie daneben, sonst eine Reihe weiter (dir 1 = nach vorn, -1 = nach hinten). */
  function placeCarFree(i, dir) {
    const N = track.N, taken = function (x, y, z) {
      let hit = false;
      net.remotes.forEach(function (r) {
        if (r.visible && !r.done && Math.abs(r.group.position.y - z) < 3 && Math.hypot(r.group.position.x - x, -r.group.position.z - y) < 5.2) hit = true;
      });
      return hit;
    };
    placeCar(i);
    if (!net.remotes.size) return;
    for (let row = 0; row < 8; row++) {
      const k = (((i + dir * row * Math.round(7.5 / track.ds)) % N) + N) % N;
      if (track.gap[k] || track.loopAt[k]) continue;
      for (let q = 0; q < 3; q++) {
        const off = [0, 5.5, -5.5][q], x = track.px[k] - track.ty[k] * off, y = track.py[k] + track.tx[k] * off;
        const z = track.hasHeight ? track.hAt(k, 0, off) : 0;
        if (taken(x, y, z)) continue;
        placeCar(k); car.x = x; car.y = y; car.z = z;
        return;
      }
    }
  }
  function resetCar() {
    placeCarFree(4, 1);
    ammo = 0;                                       // Raketen gibt es erst auf den Platten
    wreck.t = 0; wreck.shield = 0; shield.held = false; shield.on = 0; homing.held = false; mineItem.held = false; mineItem.queue = 0; turboClear();
    clearMines(true);
    missiles.filter(function (m) { return !m.remote; }).forEach(function (m) {   // eigene Raketen weg, auch die Lenkrakete
      m.slot.busy = false; m.slot.g.position.y = -500; m.slot.g.scale.setScalar(1); missiles.splice(missiles.indexOf(m), 1);
    });
    lap.running = false; lap.time = 0; lap.mid = false; lap.prevIdx = 4;
  }
  let flashT = 0;
  function flash(text) {                         // kurze Meldung oben im Bild
    const el = $('hudMsg');
    el.textContent = text; el.classList.add('on');
    clearTimeout(flashT);
    flashT = setTimeout(function () { el.classList.remove('on'); }, 2400);
  }
  function updateTrackButton() { $('btnTest').textContent = track.area ? 'Zurück zum Rennen' : 'Testfläche'; }
  /* follow: Der Online-Dienst hat die Strecke gewechselt, alle kommen mit. Sonst melden wir uns dort um (Testfläche). */
  function setTrack(i, follow) {
    const n = DS.TRACKS.length;
    i = ((i % n) + n) % n;
    if (i === ui.track) return;
    bests[ui.track] = lap.best;
    ui.track = i;
    solo.laps = 0; solo.open = false;
    if (home.open && !follow) homePlay('offline');   // Testfläche vom Titelbild aus
    if (follow) net.remotes.forEach(function (q) { q.snaps.length = 0; q.visible = q.group.visible = q.tag.visible = false; q.target.y = -1e6; });   // ihre alte Lage gilt hier nicht
    else { netClear(); raceOff(); netSend({ t: 'tr', track: i }); }
    track = DS.buildTrack(i, TRACK_WIDTH, 1.5);
    buildWorld(); buildMini();
    train.free = performance.now(); railSide = 0;
    precompile = 2;                                  // neue Strecke: neue Materialien vorab übersetzen
    skid.clear(); smoke.clear(); sparks.clear(); splash.clear(); spray.clear(); foam.clear(); drops.clear(); mist.clear(); mudDrops.clear();
    mudClumps.clear(); mudMist.clear();
    missiles.slice().forEach(function (m) { m.slot.busy = false; m.slot.g.position.y = -500; }); missiles.length = 0;
    ammo = 0; padSparks.clear(); shield.held = false; shield.on = 0; homing.held = false; mineItem.held = false; mineItem.queue = 0; turboClear();
    clearMines(false);
    boomFx.forEach(function (f) { f.clear(); });
    for (let k = 0; k < SCORCH_MAX; k++) scorch.setMatrixAt(k, new THREE.Matrix4().makeScale(0, 0, 0));
    scorch.instanceMatrix.needsUpdate = true;
    lap.best = bests[i] || null; lap.last = null;
    resetCar();
    updateTrackButton(); save();
    flash(track.name);
  }
  function toggleCam() {
    ui.cam = CAMS[(CAMS.indexOf(ui.cam) + 1) % CAMS.length];
    $('btnCam').title = 'Kamera wechseln (C), jetzt: ' + CAM_LABEL[ui.cam];
    cam.snap = true;
    save();
  }
  let soundLabel = '';
  function toggleSound() {
    if (home.open && homeWake()) return;             // der Song wartet noch auf den ersten Klick: starten, nicht ausschalten
    ui.sound = !ui.sound;
    DS.Audio.setEnabled(ui.sound, true);
    if (home.open) songPlay();
    save();
  }
  function updateSoundButton() {
    const st = home.open ? (ui.sound ? 'on' : 'off') : DS.Audio.state();
    if (st === soundLabel) return;
    soundLabel = st;
    const b = $('btnSound');
    setIcon(b, st === 'on' ? 'sound' : 'mute');
    b.title = st === 'on' ? 'Ton ist an (M)' : st === 'off' ? 'Ton ist aus (M)' : 'Ton: klicken zum Starten';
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

  function setCar() { carView.set(); attachShell(); }            // baut das Auto neu (für Prüfungen)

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
    $('btnCam').addEventListener('click', toggleCam);
    $('btnTest').addEventListener('click', function () { setTrack(track.area ? 0 : TEST_TRACK); $('btnTest').blur(); });
    $('btnHome').addEventListener('click', function () { $('btnHome').blur(); homeOpen(); });
    $('btnAbort').addEventListener('click', function () { raceAbort(); $('btnAbort').blur(); });
    updateTrackButton();
    $('btnPanel').addEventListener('click', togglePanel);
    $('btnFull').addEventListener('click', function () { toggleFull(); $('btnFull').blur(); });
    if (!fullSupported()) $('btnFull').style.display = 'none';     // iPhone-Safari kann kein Vollbild für Seiten
    const fullLabel = function () { setIcon($('btnFull'), fullElement() ? 'small' : 'full'); };
    fullLabel();
    document.addEventListener('fullscreenchange', fullLabel); document.addEventListener('webkitfullscreenchange', fullLabel);
    $('btnDemoBoom').addEventListener('click', function () { $('btnDemoBoom').blur(); demoBooms(); });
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
      DS.Audio.setVolume(ui.volume / 100); if (home.open) song.volume = songVol(); save();
    });
    $('btnSound').addEventListener('click', toggleSound);
    DS.Audio.setVolume(ui.volume / 100);
    DS.Audio.setEnabled(ui.sound);
    $('netName').value = ui.name;
    $('netName').addEventListener('change', function () {
      const n = cleanName($('netName').value);
      if (n) { ui.name = n; save(); netSend({ t: 'nm', name: n }); }
      $('netName').value = ui.name;
    });
    $('puddles').checked = ui.puddles;
    $('puddles').addEventListener('change', function () {
      ui.puddles = $('puddles').checked; puddleGroup.visible = ui.puddles;
      if (!ui.puddles) { spray.clear(); wetT.fill(0); }
      save();
    });
    $('marks').checked = ui.marks;
    $('marks').addEventListener('change', function () { ui.marks = $('marks').checked; if (!ui.marks) { skid.clear(); smoke.clear(); } save(); });

    document.body.classList.toggle('panel-hidden', ui.panelHidden);
    $('btnCam').title = 'Kamera wechseln (C), jetzt: ' + CAM_LABEL[ui.cam];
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
    lap: $('hudLap'), best: $('hudBest'), ammo: $('hudAmmo'), net: $('hudNet'), ammoShown: -1, ammoGot: false, gF: $('gripF'), gR: $('gripR'),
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
    if (track.area) {                              // Testfläche: Scheibe mit den drei Kreisen
      const ring = function (r) { g.beginPath(); g.arc(X(0), Y(0), r * s, 0, Math.PI * 2); };
      ring(track.area); g.fillStyle = '#30353c'; g.fill(); g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = dpr; g.stroke();
      g.strokeStyle = 'rgba(255,180,0,0.6)'; [25, 50, 100].forEach(function (r) { ring(r); g.stroke(); });
      return { X: X, Y: Y };
    }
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
    if (track.cut) {                               // Abkürzung und Gleis
      const c = track.cut, hw = track.width / 2, a = [c.ax + c.ux * (hw - 1.5), c.ay + c.uy * (hw - 1.5)], b = [c.ax + c.ux * (c.len - hw + 1.5), c.ay + c.uy * (c.len - hw + 1.5)];
      const lw = g.lineWidth, line = function (w, color) { g.lineCap = 'butt'; g.lineWidth = w; g.strokeStyle = color; g.beginPath(); g.moveTo(X(a[0]), Y(a[1])); g.lineTo(X(b[0]), Y(b[1])); g.stroke(); };
      line(Math.max(3, 2 * c.W * s + 2 * dpr), 'rgba(255,255,255,0.85)'); line(Math.max(1.5, 2 * c.W * s), '#30353c');
      g.lineWidth = lw;
    }
    if (track.rail) {
      const lw = g.lineWidth;
      g.lineWidth = Math.max(1.5, 1.4 * dpr); g.strokeStyle = '#e0523f'; g.setLineDash([3 * dpr, 2 * dpr]);
      g.beginPath();
      if (track.rail.vert) { g.moveTo(X(-track.rail.y), 0); g.lineTo(X(-track.rail.y), H); } else { g.moveTo(0, Y(track.rail.y)); g.lineTo(W, Y(track.rail.y)); }
      g.stroke(); g.setLineDash([]); g.lineWidth = lw;
    }
    mark(function (i) { return Math.abs(track.bank[i]) > 0.5; }, '#7a8492');
    const overGap = function (i) { return track.gap[i] === 1 && (track.over[i] === 2 || track.overRail); };
    mark(function (i) { return track.gap[i] === 1 && !overGap(i); }, '#3d9bff');
    if (track.overs.length || track.overRail) {         // Sprung über die eigene Strecke: unten die Strasse, darüber gelb gestrichelt der Flug
      mark(function (i) { return track.over[i] === 1; }, '#30353c');
      const w = g.lineWidth; g.lineWidth = Math.max(2, w * 0.35);
      mark(function (i) { return overGap(i) && i % 4 < 2; }, '#ffb400');
      g.lineWidth = w;
    }
    mark(function (i) { return track.loopAt[i] > 0; }, '#ffb400');
    mark(function (i) { return track.span[i] === 1; }, '#565d68');           // Brücke: liegt über der Strasse
    mark(function (i) { return track.dirt[i] === 1; }, '#6e5233');           // Sumpf
    mark(function (i) { return track.ford[i] === 1; }, '#3d9bff');           // Furt
    mark(function (i) { return track.rock[i] === 1; }, '#9a948a');           // Steinfeld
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
    raceHud();
    let netText = '–';
    if (net.mode === 'offline') netText = 'Offline-Modus';
    else if (net.url && net.mode) {
      let n = 0;
      net.remotes.forEach(function (r) { if (r.visible && !r.bot) n++; });
      netText = net.state === 'online' ? (n ? (n + 1) + ' Fahrer' : 'allein') : net.state === 'voll' ? 'Strecke voll'
        : net.state === 'verbinde' ? 'verbinde …' : 'offline';
    }
    if (net.shown !== netText) { net.shown = netText; hud.net.textContent = netText; $('netOut').textContent = netText; }
    const itemText = ammo > 0 ? ammo + (ammo === 1 ? ' Rakete' : ' Raketen') : homing.held ? 'Lenkrakete' : mineItem.held ? '3 Minen' : mineItem.queue > 0 ? mineItem.queue + (mineItem.queue === 1 ? ' Mine' : ' Minen') : turbo.held ? 'Turbo' : turbo.on > 0 ? 'Turbo ' + Math.ceil(turbo.on) + ' s' : shield.held ? 'Schild' : shield.on > 0 ? 'Schild an ' + Math.ceil(shield.on) + ' s' : '–';
    const mines3 = mineItem.held ? 3 : mineItem.queue;
    const icon = ammo > 0 ? 'rocket' : homing.held ? 'homing' : mines3 > 0 ? 'mine' : turbo.held || turbo.on > 0 ? 'turbo' : shield.held || shield.on > 0 ? 'shield' : 'none';
    stripHud(icon === 'none' && padLocked() ? 'lock' : icon, icon === 'turbo' ? (turbo.held ? '' : Math.ceil(turbo.on) + ' s') : ammo > 0 ? '×' + ammo : icon === 'mine' ? '×' + mines3 : icon === 'shield' && !shield.held ? Math.ceil(shield.on) + ' s' : '');
    if (hud.ammoShown !== itemText || hud.ammoGot) {
      hud.ammo.textContent = itemText; hud.ammo.classList.toggle('has', ammo > 0 || shield.held || shield.on > 0 || homing.held || turbo.held || turbo.on > 0 || mineItem.held);
      setIcon($('tItem'), icon);
      $('tItem').classList.toggle('has', ammo > 0 || shield.held || homing.held || turbo.held || mineItem.held);
      if (hud.ammoGot) { hud.ammo.classList.remove('got'); strip.item.classList.remove('got'); void strip.item.offsetWidth; hud.ammo.classList.add('got'); strip.item.classList.add('got'); hud.ammoGot = false; }
      hud.ammoShown = itemText;
    }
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
    for (let n = 0; n < pads.length; n++) {         // Raketen-Platten
      const p = pads[n];
      m.fillStyle = p.off > 0 ? '#555a60' : 'hsl(' + Math.round(((padT * 0.35 + p.k * 0.1) % 1) * 360) + ',100%,60%)';
      m.fillRect(mini.X(p.x) - 2 * dpr, mini.Y(p.y) - 2 * dpr, 4 * dpr, 4 * dpr);
    }
    if (train.at.on) {                              // Zug
      const v = track.rail.vert, a = v ? mini.Y(train.at.x1) : mini.X(train.at.x0), b = v ? mini.Y(train.at.x0) : mini.X(train.at.x1), h = 5 * dpr;
      m.fillStyle = '#ff3b28';
      if (v) m.fillRect(mini.X(-track.rail.y) - h / 2, a, h, b - a); else m.fillRect(a, mini.Y(track.rail.y) - h / 2, b - a, h);
    }
    net.remotes.forEach(function (r) {              // andere Fahrer
      if (!r.visible) return;
      m.fillStyle = '#' + r.color.toString(16).padStart(6, '0');
      m.beginPath(); m.arc(mini.X(r.group.position.x), mini.Y(-r.group.position.z), 3.2 * dpr, 0, Math.PI * 2); m.fill();
    });
    m.fillStyle = '#ffb400';
    m.beginPath(); m.arc(mini.X(car.x), mini.Y(car.y), 4 * dpr, 0, Math.PI * 2); m.fill();
  }

  // ------------------------------------------------------------------ Simulation pro Bild
  const near = { dist: 0, idx: 0 };
  const WX = [0, 0, 0, 0], WY = [0, 0, 0, 0], WZ = [0, 0, 0, 0], WON = [true, true, true, true], WMUD = [0, 0, 0, 0];
  const WFORD = [0, 0, 0, 0];                    // Wassertiefe am Rad in der Furt (m)
  const WGRAV = [0, 0, 0, 0], WLIFT = [0, 0, 0, 0];   // Rad im Steinfeld, Rad auf einem Stein angehoben (m)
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
        WX[i] = LW.x + d.lx * n; WY[i] = LW.y + d.ly * n; WZ[i] = LW.z; WON[i] = true; WMUD[i] = 0; WFORD[i] = 0;
      }
      car.mud = 0; car.ford = 0; car.gravel = 0; car.puddle = 0;
      return;
    }
    let mud = 0, ford = 0, grav = 0;
    const cos = Math.cos(car.psi), sin = Math.sin(car.psi), h = DS.TRACK_HALF;
    for (let i = 0; i < 4; i++) {
      const lx = i < 2 ? P.a : -P.b, ly = i % 2 ? -h : h;
      WX[i] = car.x + lx * cos - ly * sin; WY[i] = car.y + lx * sin + ly * cos;
      if (track.hasHeight) {
        track.surface(WX[i], WY[i], surfW, car.z);
        WON[i] = Math.abs(surfW.lat) <= track.width / 2;
        WZ[i] = car.air || surfW.gap ? car.z : surfW.h;      // über der Lücke hängt das Rad in der Luft
        WMUD[i] = WON[i] && track.dirt[surfW.seg] && !surfW.cut ? 1 : 0;
        WFORD[i] = WON[i] && !car.air && track.ford[surfW.seg] ? Math.max(0, track.fordLevel - WZ[i]) : 0;
        WGRAV[i] = WON[i] && track.rock[surfW.seg] ? 1 : 0;
      } else {
        WON[i] = track.nearest(WX[i], WY[i], near).dist <= track.width / 2;
        WZ[i] = 0;
        WMUD[i] = WON[i] && track.dirt[near.idx] ? 1 : 0;
        WFORD[i] = 0;
        WGRAV[i] = WON[i] && track.rock[near.idx] ? 1 : 0;
      }
      grav += WGRAV[i];
      mud += WMUD[i];
      ford += clamp(WFORD[i] / 0.3, 0, 1);
    }
    car.mud = car.air ? 0 : mud / 4;              // Anteil der Räder im Sumpf, bremst in substep()
    car.ford = car.air ? 0 : ford / 4;            // wie tief die Räder im Wasser stecken, 0..1
    let pud = 0;
    if (ui.puddles && puddles.length && !car.air) for (let i = 0; i < 4; i++) if (puddleAt(WX[i], WY[i], WZ[i])) pud++;
    car.puddle = pud / 4;                         // Anteil der Räder in einer Pfütze
    car.gravel = car.air ? 0 : grav / 4;          // Anteil der Räder im Steinfeld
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
    placeCarFree((j.start - Math.round(70 / track.ds) + N) % N, -1);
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
    placeCarFree((from - Math.round(70 / track.ds) + N) % N, -1);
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
      if (track.over[surf.seg] === 1) { respawn(car.offIdx); return; }   // zu kurz: auf die Strasse unter dem Sprung gefallen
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
        const a = P.vmax * P.vmax * track.bankK[surf.seg] / (0.8 * track.bankSlope) * slope;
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
  const BODY = [[2.15, 1.0], [2.15, -1.0], [-2.15, 1.0], [-2.15, -1.0], [0, 1.0], [0, -1.0]];
  const nearB = { dist: 0, idx: 0, nx: 0, ny: 0 };
  const C_SPARK = [1, 0.8, 0.35];

  function collideWalls() {
    if (car.air) return;                              // im Flug begrenzt nichts: wer neben die Strecke fliegt, landet auf der Wiese
    track.nearest(car.x, car.y, nearB, car.z);        // car.z: an der Kreuzung gilt die Fahrbahn auf der eigenen Höhe
    if (nearB.dist < track.width / 2 - 2.6) return;
    const arcade = ui.mode === 'arcade';
    for (let k = 0; k < BODY.length; k++) {
      const cos = Math.cos(car.psi), sin = Math.sin(car.psi);
      const rx = BODY[k][0] * cos - BODY[k][1] * sin, ry = BODY[k][0] * sin + BODY[k][1] * cos;
      const wx = car.x + rx, wy = car.y + ry;
      track.nearest(wx, wy, nearB, car.z);
      const pen = nearB.dist - track.width / 2;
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
    else if (ui.mode === 'sim') {
      DS.Physics.step(car, P, input, DT, 1, 1);
      if (turbo.mix > 0 && car.speed > 1) { const q = 7 * turbo.mix * input.throttle * DT; car.vx += Math.cos(car.psi) * q; car.vy += Math.sin(car.psi) * q; }
    }
    else DS.Arcade.step(car, P, input, DT, 1);
    if ((car.mud > 0 || car.ford > 0 || car.gravel > 0 || car.puddle > 0) && !car.air) mudDrag(DT);
    collideWalls();
    collideCars();
    collideRocks();
    if (track.hasHeight) vertical(DT);
  }

  /* Sumpf bremst: zusätzlicher Widerstand, mit dem Tempo quadratisch wachsend. Bei Vollgas stellt sich im Arcade-
   * Standard rund 125 statt 175 km/h ein. Regler «Bremswirkung Sumpf» (params.mudDrag, beide Modi). */
  function mudDrag(dt) {
    const k = car.mud * (params.mudDrag === undefined ? 100 : params.mudDrag) / 100;
    const kw = car.ford * (params.waterDrag === undefined ? 200 : params.waterDrag) / 100;   // tiefes Wasser
    const kg = car.gravel * (params.rockShake === undefined ? 100 : params.rockShake) / 100;  // Schotter
    const kp = (car.puddle || 0) * (params.puddleDrag === undefined ? 200 : params.puddleDrag) / 100;   // Pfütze: kurz, darum kräftig
    if (k <= 0 && kw <= 0 && kg <= 0 && kp <= 0) return;
    const v = Math.hypot(car.vx, car.vy);
    if (v < 1e-3) return;
    const f = Math.max(0, v - (k * (1.0 + 0.0045 * v * v) + kw * (1.5 + 0.008 * v * v) + kg * (0.6 + 0.0016 * v * v) + kp * (3 + 0.012 * v * v)) * dt) / v;
    car.vx *= f; car.vy *= f; car.speed *= f; car.u *= f; car.v *= f;
    if (ui.mode !== 'sim') car.s *= f;
  }

  function simulate(fdt) {
    wheelPositions();
    wallHit *= 0.8;
    simulate.acc += fdt;
    let slF = 0, slR = 0;
    if (wreck.t > 0 || raceFrozen() || (race.on && race.watch)) simulate.acc = 0;   // Wrack, Startaufstellung und Lobby: das Auto fährt nicht
    while (simulate.acc >= DT) {
      substep();
      slF = Math.max(slF, car.slideF); slR = Math.max(slR, car.slideR);
      simulate.acc -= DT;
    }

    // Rundenzeit
    track.nearest(car.x, car.y, near, car.z);
    const N = track.N, idx = near.idx;
    if (!lap.running && car.speed > 0.5 && !(race.on && race.watch)) lap.running = true;
    if (lap.running) lap.time += fdt;
    if (track.area) { lap.running = false; lap.time = 0; }        // Testfläche: keine Runden
    else if (near.dist < track.width && !(race.on && race.watch)) {
      if (idx > N * 0.4 && idx < N * 0.6) lap.mid = true;
      if (lap.prevIdx > N * 0.9 && idx < N * 0.1 && lap.mid) {
        lap.last = lap.time;
        if (!lap.best || lap.time < lap.best) lap.best = lap.time;
        lap.time = 0; lap.mid = false;
        raceLap();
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
    wetStep(fdt);
    rockStep(fdt);
    updateMissiles(fdt);
    updateMines(fdt);
    updatePads(fdt);
    drops.update(fdt);
    mudDrops.update(fdt);
    mudClumps.update(fdt);
    mudMist.update(fdt);
    mist.update(fdt);

    // Spuren und Rauch
    if (ui.marks) {
      const rollDust = clamp((car.speed - 6) / 20, 0, 0.35);
      let emit = 0;
      for (let i = 0; i < 4; i++) {
        let I = i < 2 ? slF : slR;
        if (!WON[i]) I = Math.max(I, rollDust);
        if (car.air) I = 0;
        emit = Math.max(emit, I);
        let c = WON[i] ? C_ASPHALT : C_GRASS;
        const W = car.air ? 0 : wetT[i] * 0.45;      // nasse oder schlammige Reifen nach Pfütze oder Sumpf
        if (W > I) { I = W; c = wetC[i]; }
        if (WMUD[i] && !car.air && car.speed > 1) { I = Math.max(I, 0.6); c = C_MUD; }   // Furchen im Schlamm
        skid.update(i, WX[i], WY[i], WZ[i], car.loop ? 0 : I, c);   // keine Spuren im Looping
      }
      skid.flush();
      smokeAcc += emit * 50 * fdt * clamp(0.3 + car.speed / 12, 0, 1);
      while (smokeAcc >= 1) {
        smokeAcc -= 1;
        let pick = 2 + (Math.random() < 0.5 ? 0 : 1);
        if (slR < 0.1 && (slF > 0.1 || !WON[0] || !WON[1])) pick = Math.random() < 0.5 ? 0 : 1;
        // kein Rauch unter Wasser und im Schlamm (dort fliegt Dreck, siehe mudThrow)
        if (WFORD[pick] <= 0.04 && !WMUD[pick]) smoke.emit(WX[pick], WY[pick], car.vx, car.vy, WON[pick] ? S_ASPHALT : S_GRASS, WZ[pick]);
      }
      smoke.update(fdt);
    }
  }
  simulate.acc = 0;

  // --- Steinfeld je Bild: Räder über Steine, Federung, Tempo, Ton, Staub, Splitter
  const S_DUST = [0.72, 0.67, 0.58], C_CHIP = [0.5, 0.47, 0.42];
  let dustAcc = 0;
  function rockStep(fdt) {
    const k = (params.rockShake === undefined ? 100 : params.rockShake) / 100, sp = car.speed;
    soundState.gravel = car.gravel * clamp(sp / 14, 0.1, 1.3);
    for (let i = 0; i < 4; i++) {
      const lift = !car.air && !car.loop && WGRAV[i] ? rockLift(WX[i], WY[i]) : 0, prev = WLIFT[i];
      WLIFT[i] = lift;
      if (lift <= prev + 0.002 || sp < 0.5) continue;
      const up = Math.min((lift - prev) / Math.max(fdt, 1 / 240), 8) * k;   // wie schnell das Rad hochgeht
      susp.hv += up * 0.22;
      susp.pv += (i < 2 ? 1 : -1) * up * 0.035;
      susp.rv += (i % 2 ? -1 : 1) * up * 0.05;
      if (prev < 0.01 && lift > 0.035) {            // neuer Stein (keine Kiesel): Schlag, etwas Tempo weg, Auto versetzt
        const h = lift / 0.25;
        const f = 1 - clamp(0.035 * h * k, 0, 0.15);
        car.vx *= f; car.vy *= f; car.speed *= f; car.u *= f; car.v *= f;
        if (ui.mode !== 'sim') car.s *= f;
        const nudge = (Math.random() - 0.5) * 0.07 * h * k * clamp(sp / 15, 0.3, 1.2);
        car.psi += nudge;
        if (ui.mode === 'sim') car.r += nudge * 6;
        wallHit = Math.max(wallHit, (1 + 3 * h) * k);
        DS.Audio.rock(clamp(0.25 + 0.5 * h, 0.2, 1) * clamp(sp / 12, 0.3, 1));
        for (let n = 0; n < 3; n++) spray.emitV(WX[i], WY[i], WZ[i] + 0.1, car.vx * 0.3 + (Math.random() - 0.5) * 4,
          car.vy * 0.3 + (Math.random() - 0.5) * 4, 1.5 + Math.random() * 3, C_CHIP, 0.04 + Math.random() * 0.04);
      }
    }
    // Staub über dem Schotter
    if (car.gravel > 0 && sp > 6 && ui.marks) {
      dustAcc += car.gravel * Math.min(sp, 50) * 0.7 * fdt;
      while (dustAcc >= 1) {
        dustAcc -= 1;
        const w = 2 + (Math.random() < 0.5 ? 0 : 1);
        if (WGRAV[w]) smoke.emit(WX[w], WY[w], car.vx * 0.5, car.vy * 0.5, S_DUST, WZ[w]);
      }
    } else dustAcc = 0;
  }

  // --- Spritzwasser aus Pfützen (siehe buildPuddles)
  const wetIn = [false, false, false, false], wetT = [0, 0, 0, 0], sprayAcc = [0, 0, 0, 0], mudAcc = [0, 0, 0, 0];
  const C_WATER = [0.80, 0.89, 0.97], C_WET = [0.07, 0.08, 0.10];
  const C_MUD = [0.17, 0.12, 0.07], C_MUDDROP = [0.33, 0.24, 0.14], C_MUDWATER = [0.45, 0.36, 0.25], S_MUD = [0.55, 0.46, 0.34];
  const wetC = [C_WET, C_WET, C_WET, C_WET];
  const fordIn = [false, false, false, false], fordAcc = [0, 0, 0, 0], C_FOAM = [0.95, 0.97, 0.98];
  let splashBoost = 0;
  const dropAcc = [0, 0, 0, 0], mistAcc = [0, 0, 0, 0];
  let bowAcc = 0;
  const SPLASH_AMP = 1.45;                        // wie wild es spritzt: Höhe und Weite der Tropfen (Benutzer: «übertrieben»)
  /* Feine Tropfen am Rad i. deep 0..1: Pfütze flach, Furt tief. z0: Höhe, aus der sie kommen.
   * Zwei Arten wie bei echten Reifen: ein Fächer seitlich aus der Reifenflanke und eine Fahne aus dem Profil nach
   * hinten oben. Die Tropfen behalten einen Teil des Fahrzeugtempos, Schwerkraft und Luft bremsen sie. */
  function waterDrops(i, n, deep, z0, sys) {
    sys = sys || drops;
    const c = Math.cos(car.psi), s = Math.sin(car.psi), side = i % 2 ? -1 : 1, v = Math.min(car.speed, 60);
    const nx = -s * side, ny = c * side, rr = Math.random, amp = (0.55 + 0.6 * deep) * SPLASH_AMP;
    for (let k = 0; k < n; k++) {
      const keep = 0.2 + 0.6 * rr();
      let vx, vy, vz, ox = 0;
      if (rr() < 0.55) {                             // Fächer aus der Flanke: meist ein dichter Schleier, Rest gestreut
        const sheet = rr() < 0.7, a = rr();
        const out = v * (sheet ? 0.16 + 0.1 * rr() : 0.05 + 0.32 * rr()) * amp;
        vx = car.vx * keep + nx * out - c * v * 0.08 * a; vy = car.vy * keep + ny * out - s * v * 0.08 * a;
        vz = (v * (sheet ? 0.09 + 0.07 * rr() : 0.03 + 0.2 * rr() * rr()) + 0.4 * rr()) * amp;
        ox = 0.12;
      } else {                                       // Fahne aus dem Profil
        const sheet = rr() < 0.65, back = v * (sheet ? 0.12 + 0.08 * rr() : 0.04 + 0.22 * rr()), wob = (rr() - 0.4) * v * 0.05;
        vx = car.vx * keep - c * back + nx * wob; vy = car.vy * keep - s * back + ny * wob;
        vz = (v * (sheet ? 0.17 + 0.08 * rr() : 0.06 + 0.26 * rr() * rr()) + 0.3) * amp;
        ox = -0.02;
      }
      const sz = 0.008 + 0.024 * rr() * rr();        // meist sehr klein, einzelne grössere
      sys.emit(WX[i] - c * (0.2 + 0.25 * rr()) + nx * (ox + 0.08 * rr()), WY[i] - s * (0.2 + 0.25 * rr()) + ny * (ox + 0.08 * rr()),
        z0 + 0.02 * rr(), vx, vy, vz, sz, 0.5 + 0.9 * rr(), 0.4 + 0.4 * rr());
    }
  }
  /* Schlamm vom Rad i: feine Spritzer wie beim Wasser (Fächer und Fahne), dazu schwere Brocken, die das Profil
   * nach hinten oben schleudert, und brauner Dunst. Mehr beim Rutschen, hinten mehr als vorn. */
  const MUD_AMP = 1.25;
  function mudThrow(i, nFine, nClump, slide) {
    const z0 = WZ[i] + 0.03, rr = Math.random;
    if (nFine) waterDrops(i, nFine, 1.0 + 0.8 * slide, z0, mudDrops);     // höher als Wasser in Pfützen
    const c = Math.cos(car.psi), s = Math.sin(car.psi), side = i % 2 ? -1 : 1, v = Math.min(car.speed, 60);
    const nx = -s * side, ny = c * side;
    for (let k = 0; k < nClump; k++) {
      const keep = 0.25 + 0.5 * rr(), back = v * (0.08 + 0.25 * rr()) * MUD_AMP, out = v * (rr() - 0.2) * 0.14 * MUD_AMP * (1 + slide);
      mudClumps.emit(WX[i] - c * 0.35 + nx * 0.1 * rr(), WY[i] - s * 0.35 + ny * 0.1 * rr(), z0 + 0.05 * rr(),
        car.vx * keep - c * back + nx * out, car.vy * keep - s * back + ny * out,
        (v * (0.1 + 0.28 * rr()) + 1.2 + 2 * rr()) * MUD_AMP, 0.03 + 0.06 * rr() * rr(), 0.8 + 0.9 * rr(), 0.9 + 0.1 * rr());
    }
  }
  /* zarte Gischtwolke hinter dem Rad i */
  function waterMist(i, n, z0, k) {
    const rr = Math.random;
    for (let m = 0; m < n; m++)
      mist.emit(WX[i] + (rr() - 0.5) * 0.6, WY[i] + (rr() - 0.5) * 0.6, z0 + 0.15 + 0.2 * rr(),
        car.vx * (0.2 + 0.3 * rr()) + (rr() - 0.5) * 2, car.vy * (0.2 + 0.3 * rr()) + (rr() - 0.5) * 2, 0.4 + 1.0 * rr(),
        0.35 + 0.55 * rr(), 0.9 + 1.1 * rr(), (0.09 + 0.09 * rr()) * k);
  }
  /* Bugwelle in der Furt: Wasser schiesst vorn an den Ecken nach aussen und vorn */
  function bowWave(n, z0) {
    const c = Math.cos(car.psi), s = Math.sin(car.psi), v = Math.min(car.speed, 60), rr = Math.random;
    for (let k = 0; k < n; k++) {
      const side = rr() < 0.5 ? 1 : -1, nx = -s * side, ny = c * side, fx = car.x + c * 2.05 + nx * (0.55 + 0.4 * rr());
      const fy = car.y + s * 2.05 + ny * (0.55 + 0.4 * rr()), out = v * (0.2 + 0.4 * rr()) * SPLASH_AMP, fwd = 0.6 + 0.35 * rr();
      drops.emit(fx, fy, z0, car.vx * fwd + nx * out, car.vy * fwd + ny * out, (v * (0.06 + 0.22 * rr()) + 0.8 * rr()) * SPLASH_AMP,
        0.008 + 0.02 * rr() * rr(), 0.6 + 0.8 * rr(), 0.5 + 0.4 * rr());
    }
  }
  function sprayDrop(i, fs, burst, color, low, z0) {
    const c = Math.cos(car.psi), s = Math.sin(car.psi), side = i % 2 ? -1 : 1, rear = i >= 2;
    const nx = -s * side, ny = c * side, rr = Math.random, k = burst ? 1.6 : 1;
    const out = (0.8 + 3.2 * rr()) * fs * k, back = (0.5 + 2.5 * rr()) * fs, keep = 0.3 + 0.4 * rr();
    const up = (1.2 + (rear ? 4.2 : 3.0) * rr()) * fs * (burst ? 1.5 : 1) * (low ? 0.55 : 1);
    spray.emitV(WX[i] - c * 0.25 + nx * 0.12, WY[i] - s * 0.25 + ny * 0.12, z0 === undefined ? WZ[i] + 0.06 : z0,
      car.vx * keep + nx * out * (low ? 0.6 : 1) - c * back, car.vy * keep + ny * out * (low ? 0.6 : 1) - s * back, up,
      color || C_WATER, (0.08 + 0.06 * rr() * fs) * (low ? 1.3 : 1));
  }
  function wetStep(fdt) {
    const sp = car.speed, fs = clamp(sp / 25, 0.25, 1.6);
    // Sumpf: Schlammbrocken fliegen, mehr beim Rutschen; danach braune Spuren; Ton «Sumpf»
    for (let i = 0; i < 4; i++) {
      if (!WMUD[i] || car.air || sp < 1) { mudAcc[i] = 0; continue; }
      wetT[i] = 1; wetC[i] = C_MUD;
      const slide = clamp(i < 2 ? car.slideF : car.slideR, 0, 1);
      mudAcc[i] += Math.min(sp, 60) * (1 + 3 * slide) * (i >= 2 ? 1.5 : 0.8) * fdt;   // Einheiten: je 1 rund 28 Spritzer
      const nUnits = Math.floor(mudAcc[i]); mudAcc[i] -= nUnits;
      if (nUnits) mudThrow(i, nUnits * 34, Math.round(nUnits * (4 + 7 * slide)), slide);
      if (sp > 5 && Math.random() < (6 + 20 * slide) * fdt * (i >= 2 ? 1 : 0.4))   // brauner Dunst
        mudMist.emit(WX[i] + (Math.random() - 0.5) * 0.5, WY[i] + (Math.random() - 0.5) * 0.5, WZ[i] + 0.25,
          car.vx * 0.3, car.vy * 0.3, 0.4 + Math.random() * 0.6, 0.35 + 0.4 * Math.random(), 0.9 + 0.8 * Math.random(),
          0.06 + 0.06 * Math.random());
    }
    // Im Sumpf quietschen die Reifen nicht (soundState.dirt), Rutschen macht dort mehr Schlammgeräusch
    const slideNow = Math.max(car.slideR, car.slideF) * clamp(sp / 8, 0, 1);
    soundState.mud = car.mud * (clamp(sp / 15, 0.15, 1.2) + 0.8 * slideNow);
    soundState.dirt = car.mud;
    // Furt: alle Räder tief im Wasser: viel Gischt, Bugwelle, Schaum auf dem Wasser, lautes Rauschen
    let fordN = 0, fordEntry = 0;
    const FW = track.fordLevel;
    for (let i = 0; i < 4; i++) {
      if (WFORD[i] <= 0.04) { fordIn[i] = false; fordAcc[i] = 0; continue; }
      fordN++; wetT[i] = 1; wetC[i] = C_WET;
      if (!fordIn[i] && sp > 3) {                   // Eintauchen: ein Schwall aus feinen Tropfen
        fordEntry = Math.max(fordEntry, fs);
        waterDrops(i, Math.round(2200 * fs), 1.4, FW);
        waterMist(i, 22, FW, 1.8);
      }
      fordIn[i] = true;
      fordAcc[i] += Math.min(sp, 60) * (i < 2 ? 170 : 140) * fdt;
      const nd = Math.floor(fordAcc[i]); fordAcc[i] -= nd;
      if (nd) waterDrops(i, nd, 1, FW);
      mistAcc[i] += (sp > 4 ? Math.min(sp, 60) * 2.2 : 0) * fdt;
      while (mistAcc[i] >= 1) { mistAcc[i] -= 1; waterMist(i, 1, FW, 1.5); }
      if (sp > 1.5 && Math.random() < 10 * fdt) foam.emit(WX[i], WY[i], car.vx * 0.25, car.vy * 0.25, C_FOAM, FW - 0.3);
    }
    if (fordN >= 2 && sp > 3) {                     // Bugwelle vorn
      bowAcc += Math.min(sp, 60) * 110 * fdt;
      const nb = Math.floor(bowAcc); bowAcc -= nb;
      if (nb) bowWave(nb, FW);
    } else bowAcc = 0;
    const fordSound = fordN && sp > 0.5 ? (0.6 + 0.6 * fordN / 4) * clamp(sp / 18, 0.3, 1.4) : 0;
    if (fordEntry > 0) { splashBoost = Math.max(splashBoost, fordEntry * 0.8); wallHit = Math.max(wallHit, 3 + fordEntry * 3); }
    foam.update(fdt);
    if (!ui.puddles || !puddles.length) {
      splashBoost *= Math.exp(-fdt / 0.25);
      soundState.water = fordSound ? fordSound + splashBoost : 0;
      spray.update(fdt); return;
    }
    let wet = 0, entry = 0;
    for (let i = 0; i < 4; i++) {
      const pd = !car.air && !car.loop && sp > 0.5 ? puddleAt(WX[i], WY[i], WZ[i]) : null, inW = !!pd;
      if (inW) {
        const cw = pd.mud ? C_MUDWATER : C_WATER, cs = pd.mud ? C_MUDWATER : C_SPLASH;
        if (!wetIn[i] && sp > 3) {                  // Eintauchen: ein Schwall
          entry = Math.max(entry, fs);
          if (pd.mud) { waterDrops(i, Math.round(1100 * fs), 0.75, WZ[i] + 0.04, mudDrops); waterMist(i, 5, WZ[i], 0.6); }
          else { waterDrops(i, Math.round(1100 * fs), 0.75, WZ[i] + 0.04); waterMist(i, 10, WZ[i], 1.4); }
        }
        wetT[i] = 1; wetC[i] = pd.mud ? C_MUD : C_WET; wet++;
        {                                            // feine Tropfen und zarte Gischt, im Sumpf braun
          dropAcc[i] += Math.min(sp, 60) * 95 * fdt;
          const nd = Math.floor(dropAcc[i]); dropAcc[i] -= nd;
          if (nd) waterDrops(i, nd, 0.6, WZ[i] + 0.04, pd.mud ? mudDrops : drops);
          mistAcc[i] += (sp > 6 ? Math.min(sp, 60) * (i >= 2 ? 1.4 : 0.7) : 0) * fdt;
          while (mistAcc[i] >= 1) { mistAcc[i] -= 1; waterMist(i, 1, WZ[i], 1.2); }
        }
      } else {
        sprayAcc[i] = 0;
        if (!WMUD[i]) wetT[i] = Math.max(0, wetT[i] - sp * fdt / 35);   // trocknet nach rund 35 m
      }
      wetIn[i] = inW;
    }
    // Ton: Rauschen, solange Räder im Wasser sind, beim Eintauchen kurz lauter (DS.Audio, Kanal «Wasser»)
    splashBoost = Math.max(splashBoost * Math.exp(-fdt / 0.25), entry * 0.6);
    soundState.water = Math.max(wet && sp > 1 ? (0.45 + 0.55 * wet / 4) * clamp(sp / 22, 0.25, 1.3) + splashBoost : 0,
      fordSound ? fordSound + splashBoost : 0);
    if (entry > 0) wallHit = Math.max(wallHit, 2 + entry * 2);
    spray.update(fdt);
  }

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
    g.rotation.y = car.psi + bump.yaw; g.rotation.z = tilt.pitch; g.rotation.x = tilt.roll;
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
      carView.wheels[i].position.y = carView.r + WLIFT[i];
      carView.wheels[i].rotation.y = i < 2 ? car.delta : 0;
      carView.spin[i].rotation.z = (carView.spin[i].rotation.z - roll) % (2 * Math.PI);
    }
    const braking = input.brake > 0.05 || (ui.mode === 'sim' ? input.handbrake
      : (input.throttle < 0.05 && car.speed > 2 && P.regen > 0.5));
    carView.tail.emissive.setHex(braking ? 0xff1a1a : 0x200000);
    carView.tail.color.setHex(braking ? 0xff3030 : 0x8a1010);
    carView.braking = braking;
  }

  // ------------------------------------------------------------------ Schild (Power-Up)
  /* Die Platten geben zufällig 3 Raketen oder ein Schild. Man trägt höchstens ein Power-Up: Solange noch Raketen da
   * sind oder ein Schild getragen wird, nimmt man an den Platten nichts. Das Schild schaltet die Leertaste (□) ein, dann
   * ist der Platz wieder frei. Es hält SHIELD.time Sekunden und wehrt in dieser Zeit jede Rakete ab, die letzten
   * SHIELD.warn Sekunden flackert es. Online sehen es alle (Merker 8), und der Schütze meldet dann keinen Treffer. */
  const SHIELD = { time: 8, warn: 1.5 };
  const TURBO = { time: 5, speed: 0.3 }, turbo = { held: false, on: 0, mix: 0 };
  const shield = { held: false, on: 0 };
  // Bild: eine leuchtende Hülle direkt auf der Karosserie (dieselben Formen, 3 cm aufgeblasen, eigener Shader, additiv),
  // dazu ein blauer Schein am Boden. Wunsch des Benutzers: «ich will ein blau glühendes Auto, der Schild muss auf die
  // Karosserie». Die erste Fassung war eine Blase um das Auto («Schild ist nicht schön»).
  function makeShieldMat() {
    return new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uHit: { value: 0 }, uColor: { value: new THREE.Color(0x1f7dff) } },
      vertexShader: [
        'varying vec3 vN; varying vec3 vV; varying vec3 vP;',
        'void main() {',
        '  vec3 p = position + normal * 0.03;',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  vN = normalize(normalMatrix * normal); vV = -mv.xyz; vP = position;',
        '  gl_Position = projectionMatrix * mv;',
        '}'].join('\n'),
      fragmentShader: [
        'uniform float uTime; uniform float uAlpha; uniform float uHit; uniform vec3 uColor;',
        'varying vec3 vN; varying vec3 vV; varying vec3 vP;',
        'void main() {',
        '  if (uAlpha + uHit < 0.002) discard;',
        '  float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));',
        '  float rim = pow(f, 1.8);',
        '  float flow = 0.5 + 0.5 * sin(vP.x * 4.0 - uTime * 7.0);',
        '  float pulse = 0.85 + 0.15 * sin(uTime * 9.0);',
        '  float a = (0.34 + rim * 0.95 + flow * 0.2) * pulse * uAlpha + uHit * (0.6 + rim);',
        '  vec3 col = mix(uColor, vec3(0.7, 0.93, 1.0), clamp(rim * 0.6 + uHit * 0.5, 0.0, 1.0));',
        '  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));',
        '}'].join('\n'),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    });
  }
  function addGlowShell(target, src, mat) {          // Kopie der Karosserie mit dem Glüh-Material (Formen geteilt)
    const shell = src.clone();
    shell.traverse(function (n) {
      if (n.isMesh) { n.material = mat; n.castShadow = false; n.receiveShadow = false; n.renderOrder = 6; n.layers.set(1); }
    });
    shell.visible = false; mat.shell = shell;          // nur zeichnen, wenn sie leuchtet (50 000 Dreiecke je Auto)
    target.add(shell);
    return shell;
  }
  function makeGroundGlow() {                        // blauer Schein unter dem Auto
    const m = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 4.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: padGlowTex,
      color: 0x2a7dff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.y = 0.06; m.renderOrder = 2; m.layers.set(1); m.visible = false;
    return m;
  }
  const shieldMat = makeShieldMat(), shieldGlow = makeGroundGlow();
  carView.group.add(shieldGlow);
  // ------------------------------------------------------------------ Turbo (Power-Up)
  /* Wunsch: «neues Power-Up: TURBO, man fährt für 5 Sekunden Schneller». Mehr Höchsttempo (TURBO.speed) und Schub, Flammen aus
   * allen vier Endrohren, weiteres Bild. turbo.mix (0..1) blendet alles weich ein und aus. Andere sehen es am Merker 32. */
  function makeFlames() {
    const g = new THREE.Group();
    [[0.12, 2.3, 0xff7a1e, 0.8], [0.06, 1.3, 0xbfe0ff, 0.95]].forEach(function (q) {
      const geo = new THREE.ConeGeometry(q[0], q[1], 12, 1, true).rotateZ(Math.PI / 2).translate(-q[1] / 2, 0, 0);
      const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: q[2], transparent: true, opacity: q[3], blending: THREE.AdditiveBlending, depthWrite: false }), 4);
      m.layers.set(1); m.frustumCulled = false; g.add(m);
    });
    g.visible = false;
    return g;
  }
  const flameMat = new THREE.Matrix4();
  function setFlames(g, a) {                          // a = 0..1, jedes Rohr flackert für sich
    g.visible = a > 0.02;
    if (!g.visible) return;
    g.children.forEach(function (m) {
      for (let k = 0; k < 4; k++) {
        const len = a * (0.7 + Math.random() * 0.6), w = 0.6 + 0.5 * a;
        flameMat.makeScale(len, w, w).setPosition(-2.22, 0.306, [-0.205, -0.068, 0.068, 0.205][k]);
        m.setMatrixAt(k, flameMat);
      }
      m.instanceMatrix.needsUpdate = true;
    });
  }
  const myFlames = makeFlames();
  function turboClear() { turbo.held = false; turbo.on = turbo.mix = 0; car.turbo = 0; }
  function turboStep(dt) {
    if (turbo.on > 0) { turbo.on = Math.max(0, turbo.on - dt); if (turbo.on === 0) hud.ammoGot = true; }
    const to = turbo.on > 0 ? 1 : 0;
    turbo.mix += clamp(to - turbo.mix, -dt / 0.7, dt / 0.2);
    car.turbo = TURBO.speed * turbo.mix;
    setFlames(myFlames, carView.group.visible ? turbo.mix : 0);
    if (turbo.on > 0 && Math.random() < dt * 60) {
      const c = Math.cos(car.psi), s = Math.sin(car.psi);
      embers.emit(car.x - c * 2.4, car.y - s * 2.4, car.z + 0.35, car.vx * 0.6 + (Math.random() - 0.5) * 3, car.vy * 0.6 + (Math.random() - 0.5) * 3, 0.5 + Math.random() * 2, 0.02, 0.4, 0.9);
    }
  }
  function attachShell() {
    carView.body.add(myFlames);                           // die Hülle ist immer da (unsichtbar über uAlpha)
    const made = carView.made;
    made.ready.then(function () { if (carView.made === made) addGlowShell(carView.body, made.body, shieldMat); });
  }
  attachShell();
  function shieldStep(dt) {
    turboStep(dt);
    const u = shieldMat.uniforms;
    u.uTime.value += dt;
    if (shield.on > 0) {
      shield.on = Math.max(0, shield.on - dt);
      if (shield.on === 0) { DS.Audio.shield(0); flash('Schild weg'); }
    }
    const fadeIn = Math.min(1, (SHIELD.time - shield.on) * 6);
    u.uAlpha.value = shield.on > 0 ? fadeIn * (shield.on < SHIELD.warn ? (Math.sin(shield.on * 28) > 0 ? 1 : 0.2) : 1) : 0;
    u.uHit.value = Math.max(0, u.uHit.value - dt * 2.5);
    shieldGlow.visible = u.uAlpha.value + u.uHit.value > 0.002;
    if (shieldMat.shell) shieldMat.shell.visible = shieldGlow.visible;
    shieldGlow.material.opacity = Math.min(1, 0.9 * u.uAlpha.value + u.uHit.value);
  }
  function useItem() {                             // Leertaste oder □
    if (wreck.t > 0 || raceOut()) return;
    if (homing.held) { if (fireCool <= 0 && !car.loop) fireHoming(); return; }
    if (mineItem.held) { if (!car.loop) dropMines(); return; }
    if (mineItem.queue > 0) return;                 // Minen fallen noch
    if (turbo.held) {
      turbo.held = false; turbo.on = TURBO.time;
      DS.Audio.launch(0.6); flash('TURBO!'); hud.ammoGot = true; addShake(0.12, 24, 5); susp.pv += 0.7; wallHit = Math.max(wallHit, 5);
      return;
    }
    if (shield.held) {
      shield.held = false; shield.on = SHIELD.time;
      DS.Audio.shield(1); flash('Schild an!'); hud.ammoGot = true;
      return;
    }
    if (salvo.on) return;                           // Raketen gehen noch los
    if (ammo > 0) { salvo.on = true; salvo.wait = 0; } else fireMissile();   // ohne Vorrat: nur das Klicken und der Hinweis
  }

  // ------------------------------------------------------------------ Online
  /* Alle, die gerade auf der Webseite sind, fahren auf derselben Strecke. Ein kleiner Online-Dienst auf dem Server
   * (deploy/server/relay/relay.js, hinter /ws) reicht die Lage jedes Autos an alle anderen auf derselben Strecke weiter.
   * Jeder fährt sein eigenes Auto wie bisher. Die anderen sind Geister: Man fährt durch sie hindurch. Sie werden mit
   * 110 ms Verzug zwischen zwei Meldungen eingeblendet, damit sie trotz Netz flüssig fahren. Abgefeuerte Raketen gehen
   * als Ereignis mit und fliegen bei allen. Sie explodieren an den anderen Autos, schaden ihnen aber (noch) nicht.
   * Lokal (localhost) sucht das Spiel den Dienst auf Port 8378, unter file:// gibt es keinen Online-Modus. */
  const NET = { hz: 20, delay: 110, hide: 3000 };
  const NET_COLORS = [0xe63946, 0x2a9df4, 0x2ec27e, 0xf4a300, 0x9b5de5, 0xff6fb5, 0x00c2c7, 0xff7a1a, 0xc7e000, 0x6b7cff,
    0xffffff, 0x8d5a3b];
  const net = { url: null, mode: '', ws: null, state: 'aus', id: 0, color: 0, retry: 1, timer: 0, sendAcc: 0, remotes: new Map(), shown: '' };
  (function () {
    if (location.protocol === 'file:') return;
    const h = location.hostname;
    net.url = (h === 'localhost' || h === '127.0.0.1') ? 'ws://' + h + ':8378/ws'
      : (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
  })();
  const r3 = function (v) { return Math.round(v * 1000) / 1000; };
  const netQa = new THREE.Quaternion(), netQb = new THREE.Quaternion();

  function netConnect() {
    if (!net.mode || net.ws || (net.mode === 'online' && !net.url)) return;
    net.state = 'verbinde';
    let ws;
    // Offline-Modus: derselbe Raum wie im Online-Dienst (room.js), er läuft hier im Browser und füllt auf sieben Autos auf
    try { ws = net.mode === 'offline' ? DS.Room.offline({ fill: 7 }) : new WebSocket(net.url); } catch (e) { netRetry(); return; }
    net.ws = ws;
    ws.onopen = function () { net.retry = 1; net.state = 'online'; netSend({ t: 'hi', name: ui.name, track: ui.track, r: 2 }); };
    ws.onmessage = function (ev) { let m; try { m = JSON.parse(ev.data); } catch (e) { return; } netMessage(m); };
    ws.onclose = function () { if (net.ws !== ws) return; net.ws = null; net.state = 'offline'; netClear(); raceOff(); netRetry(); };
  }
  function netRetry() {
    clearTimeout(net.timer);
    if (net.retry === 1) flash('Keine Verbindung zu den anderen. Offline fährst du gegen den Computer.');
    net.timer = setTimeout(netConnect, Math.min(30, 2 * net.retry) * 1000);
    net.retry = Math.min(15, net.retry * 2);
  }
  function netLeave() {                              // zurück zum Titelbild: abmelden, alles vom Rennen wegräumen
    const ws = net.ws;
    clearTimeout(net.timer);
    net.ws = null; net.mode = ''; net.state = 'aus'; net.retry = 1; net.arrive = 0;
    if (ws) ws.close();
    netClear(); raceOff();
    solo.laps = 0; solo.open = false;
    resetCar(); clearMines(false);
    missiles.slice().forEach(function (m) { m.slot.busy = false; m.slot.g.position.y = -500; m.slot.g.scale.setScalar(1); }); missiles.length = 0;
  }
  function netSend(o) { if (net.ws && net.ws.readyState === 1) net.ws.send(JSON.stringify(o)); }

  function netMessage(m) {
    switch (m.t) {
      case 'me': net.id = m.i; net.color = m.c; net.state = 'online'; break;
      case 'full': net.state = 'voll'; netClear(); raceOff(); break;
      case 'race': raceMessage(m); break;
      case 'roster': net.state = 'online'; netClear(); (m.list || []).forEach(netAdd); net.arrive = performance.now(); break;
      case 'join': netAdd(m); break;
      case 'bye': netRemove(m.i); break;
      case 'nm': { const r = net.remotes.get(m.i); if (r) { r.name = m.n; netTag(r); } break; }
      case 's': {
        const r = net.remotes.get(m.i), d = m.d;
        if (!r || !Array.isArray(d) || d.length < 14) return;
        const now = performance.now(), off = now - d[0];
        /* Kleinster Abstand der Uhren = schnellste Meldung. Liegen acht Meldungen nacheinander weit darüber, ist die Uhr des Senders
         * stehen geblieben (Ruhezustand, Pause) und nicht das Netz langsam: neu messen, sonst ruckelt das Auto für immer. */
        if (r.off !== null && off > r.off + 150) { r.late++; r.lateOff = Math.min(r.lateOff, off); } else { r.late = 0; r.lateOff = Infinity; }
        r.off = r.off === null ? off : r.late >= 8 ? r.lateOff : Math.min(r.off, off);
        r.snaps.push(d); r.last = now;
        if (r.snaps.length > 40) r.snaps.shift();
        break;
      }
      case 'fx':
        if (!Array.isArray(m.d)) break;
        if (m.k === 'm' && m.d.length >= 6) remoteMissile(m.d, m.i);
        else if (m.k === 'hit' && m.d.length >= 3) netHit(m.i, m.d);
        else if (m.k === 'h' && m.d.length >= 4) remoteHoming(m.d, m.i);
        else if (m.k === 'mi' && m.d.length >= 6) remoteMine(m.d, m.i);
        else if (m.k === 'bp' && m.d.length >= 6) netBump(m.i, m.d);
        else if (m.k === 'mx' && m.d.length >= 3) netMineBoom(m.i, m.d);
        break;
    }
  }

  // Ein anderes Auto: dasselbe Blender-Modell, der Lack in seiner Farbe, Namensschild darüber
  function netAdd(m) {
    if (!m || m.i === net.id || net.remotes.has(m.i)) return;
    const color = NET_COLORS[(m.c | 0) % NET_COLORS.length];
    const group = new THREE.Group(), body = new THREE.Group();
    group.rotation.order = 'YZX'; group.add(body);
    const made = DS.Cars.build();
    body.add(made.body);
    const wheels = [], spin = [];
    for (let i = 0; i < 4; i++) {
      const p = new THREE.Group(), side = i % 2 ? 1 : -1;
      p.position.set(i < 2 ? P.a : -P.b, 0.33, side * DS.TRACK_HALF);
      if (made.hub) p.add(made.hub(side));
      const w = made.wheel(side); p.add(w);
      group.add(p); wheels.push(p); spin.push(w);
    }
    group.visible = false;
    const bubbleMat = makeShieldMat(), bubble = makeGroundGlow();
    group.add(bubble);
    scene.add(group);
    const r = { id: m.i, name: m.n || 'Fahrer', bot: m.b === 1, bubble: false, bubbleMat: bubbleMat, bubbleMesh: bubble, color: color, group: group, body: body, wheels: wheels, spin: spin, made: made,
      wheelR: 0.34, paint: null, tag: null, snaps: [], off: null, late: 0, lateOff: Infinity, last: 0, visible: false, vf: 0,
      target: { x: 0, y: -1e6, z: -100, r: 1.9, id: m.i, alive: true, onHit: null }, down: 0, downSince: 0, done: false, prog: 0, dead: false, shield: false,
      ix: 0, iy: 0, ox: 0, oy: 0, kvx: 0, kvy: 0, vx: 0, vy: 0, turbo: 0, flames: makeFlames() };
    body.add(r.flames);
    r.target.onHit = function (mm) {                 // meine Rakete trifft: melden, Explosion am Auto, kurz ausblenden
      if (r.bubble) { r.bubbleMat.uniforms.uHit.value = 1; mm.blocked = true; flash('Das Schild von ' + r.name + ' hält!'); return; }
      netSend({ t: 'fx', k: 'hit', d: [r.id, r3(mm.x), r3(mm.y), r3(mm.z)] });
      carBoom(r.group.position.x, -r.group.position.z, r.group.position.y, r.color);
      r.down = WRECK.t; r.downSince = performance.now();
      flash('Treffer: ' + r.name + '!');
    };
    made.ready.then(function () {
      r.wheelR = made.wheelR;
      made.body.traverse(function (n) {
        if (n.material && n.material.name === 'Lack') {
          if (!r.paint) { r.paint = n.material.clone(); r.paint.color.setHex(color); }
          n.material = r.paint;
        }
      });
      addGlowShell(body, made.body, bubbleMat);    // Schild: glühende Hülle, nur sichtbar mit Merker 8
      if (touch.on) group.traverse(function (n) { n.castShadow = false; });   // Handy: mehrere fremde Autos ohne Schatten
    });
    netTag(r);
    missileTargets.push(r.target);
    net.remotes.set(m.i, r);
  }
  const cpuName = function (name, bot) { return bot ? name + ' (CPU)' : name; };   // Computer-Gegner erkennt man am Namen
  function netTag(r) {
    const text = cpuName(r.name, r.bot);
    if (r.tag) { scene.remove(r.tag); r.tag.material.map.dispose(); r.tag.material.dispose(); }
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.font = '600 30px system-ui, -apple-system, sans-serif';
    const w = Math.min(248, g.measureText(text).width + 52), x0 = (256 - w) / 2;
    g.fillStyle = 'rgba(15,18,22,0.78)';
    g.beginPath(); g.roundRect(x0, 8, w, 48, 12); g.fill();
    g.fillStyle = '#' + r.color.toString(16).padStart(6, '0');
    g.beginPath(); g.arc(x0 + 22, 32, 9, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.textBaseline = 'middle';
    g.fillText(text, x0 + 40, 33, w - 50);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false }));
    sp.scale.set(4, 1, 1); sp.renderOrder = 10; sp.layers.set(1); sp.visible = r.visible;
    scene.add(sp);
    r.tag = sp;
  }
  function netRemove(id) {
    const r = net.remotes.get(id);
    if (!r) return;
    scene.remove(r.group); scene.remove(r.tag);
    r.tag.material.map.dispose(); r.tag.material.dispose();
    if (r.paint) r.paint.dispose();
    r.bubbleMat.dispose(); r.bubbleMesh.material.dispose(); r.bubbleMesh.geometry.dispose();
    r.flames.children.forEach(function (m) { m.geometry.dispose(); m.material.dispose(); m.dispose(); });
    r.made.tail.dispose();                           // die Formen teilt es mit dem eigenen Auto, die bleiben
    const k = missileTargets.indexOf(r.target);
    if (k >= 0) missileTargets.splice(k, 1);
    net.remotes.delete(id);
  }
  function netClear() { Array.from(net.remotes.keys()).forEach(netRemove); }

  // ------------------------------------------------------------------ Rennen (Online)
  /* Wunsch: «wir fahren Rennen auf drei Runden … kommt ein neuer Spieler rein, während ein Rennen läuft, da wartet er in
   * der Lobby … maximal 3 Minuten, oder bis alle Fahrer im Ziel sind … nach drei Minuten startet immer ein neues Rennen …
   * die in der Lobby dürfen jetzt mitfahren». Die Uhr, die Strecke und die Startliste führt der Online-Dienst (Meldung
   * «race»): count (Countdown, Autos stehen in der Startaufstellung), race, pick (Ergebnis und Streckenwahl). Dieses Spiel zählt die
   * eigenen Runden und meldet sie («lp»). Ohne Online-Dienst fährt man frei wie bisher (race.on = false).
   * Lobby und wer im Ziel ist (nach RACE.roll Sekunden): race.watch. Das eigene Auto ist weg, `car` übernimmt die Lage des
   * vordersten Fahrers, damit Kamera und Ton ihm folgen. Gesendet wird dabei nichts. */
  const RACE = { laps: 3, ms: 180000, roll: 4000 };
  const TEST_TRACK = 3, PICK_TRACKS = [0, 1, 2];       // die Testfläche steht nicht zur Wahl, sie gibt es nur in den Einstellungen
  const race = { on: false, phase: '', no: 0, end: 0, t0: 0, racers: [], res: [], wait: 0, laps: 0, done: false, doneAt: 0, myMs: 0, watch: false, target: null, shown: {},
    pos: 0, of: 0, votes: [], voters: 0, aborted: false, stop: false, stops: 0, mine: -1, focus: 0 };
  /* Ohne Online-Dienst (oder wenn das Rennen voll ist) fährt man allein: Nach drei Runden oder nach «Rennen abbrechen»
   * kommt dieselbe Streckenwahl, nur ohne Uhr. */
  const solo = { laps: 0, open: false, aborted: false };
  const soloMode = function () { return !race.on && !track.area && net.state !== 'online' && !home.open && performance.now() - home.left > 4000; };
  function raceMessage(m) {
    // Auf der Testfläche kann noch eine Meldung vom Rennen unterwegs sein: nicht beachten
    if (track.area || PICK_TRACKS.indexOf(m.k) < 0) return;
    const now = performance.now(), fresh = !race.on || race.no !== m.no, was = race.phase;
    race.on = true; race.phase = m.p; race.no = m.no; race.end = now + m.l; race.racers = m.r || []; race.res = m.res || []; race.wait = m.w | 0;
    race.votes = m.v || []; race.voters = m.n | 0; race.aborted = m.ab === 1; solo.open = false;
    if (m.p === 'pick' && (was !== 'pick' || fresh)) pickReset();
    if (m.k !== ui.track) setTrack(m.k, true);       // die Mehrheit hat eine andere Strecke gewählt, oder wir sind gerade dazugekommen
    if (m.p === 'count' && fresh && pads.length) {    // die Computer-Gegner fahren im Dienst und müssen wissen, wo die Platten liegen
      const d = [];
      pads.slice(0, 12).forEach(function (p) { d.push(r3(p.i * track.ds), r3(latAt(p.i, p.x, p.y))); });
      netSend({ t: 'pd', k: ui.track, d: d });
    }
    const slot = race.racers.findIndex(function (q) { return q[0] === net.id; });
    const stops = race.racers.filter(function (q) { return q[4]; }).length, mine = slot >= 0 && !!race.racers[slot][4];
    if (stops > race.stops && mine === race.stop && slot >= 0 && !race.done && (m.p === 'race' || m.p === 'count'))
      flash('Abbrechen? ' + stops + ' von ' + race.racers.filter(function (q) { return !q[2] && !q[5]; }).length + ' sind dafür');
    race.stops = stops; race.stop = mine;
    if (m.p === 'count' && slot >= 0 && (fresh || race.watch || was !== 'count')) raceGrid(race.racers[slot][3] === undefined ? slot : race.racers[slot][3]);
    else if (slot < 0 && !race.watch) raceWatch(true);
    if (m.p === 'race' && (was !== 'race' || fresh)) {
      race.t0 = now - (RACE.ms - m.l);
      if (slot >= 0) { lap.running = true; lap.time = 0; bigText('LOS!', 900); }
    }
  }
  function raceOff() {                               // Verbindung weg: wieder frei fahren
    if (!race.on) return;
    race.on = false; race.phase = '';
    if (race.watch) { raceWatch(false); resetCar(); }
  }
  function raceGrid(slot) {                          // Startaufstellung: vier nebeneinander, alle 8 m eine Reihe, vorne 30 m nach der Linie
    raceWatch(false);
    race.laps = 0; race.done = false; race.myMs = 0;
    resetCar();
    const i = Math.round((30 - 8 * Math.min(3, Math.floor(slot / 4))) / track.ds), off = [2.5, -2.5, 7.5, -7.5][slot % 4];
    placeCar(i);
    car.x -= track.ty[i] * off; car.y += track.tx[i] * off;
    if (track.hasHeight) car.z = track.hAt(i, 0, off);
    lap.prevIdx = i;
  }
  const raceFrozen = function () { return race.on && race.phase === 'count' && !race.watch; };
  const raceOut = function () { return race.on && (race.watch || race.done || race.phase !== 'race'); };   // keine Waffen, Treffer, Stösse
  function raceLap() {                               // Ziellinie nach einer ganzen Runde
    if (soloMode() && ++solo.laps >= RACE.laps) { solo.open = true; solo.aborted = false; pickReset(); }
    if (!race.on || race.phase !== 'race' || race.watch || race.done) return;
    race.laps++;
    const ms = Math.round(performance.now() - race.t0);
    netSend({ t: 'lp', lap: race.laps, ms: ms });
    if (race.laps >= RACE.laps) { race.done = true; race.doneAt = performance.now(); race.myMs = ms; bigText('ZIEL!', 2500); }
    else bigText(race.laps === RACE.laps - 1 ? 'Letzte Runde' : 'Runde ' + (race.laps + 1), 1400);
  }
  function myProg() {                                // Runden und Anteil der laufenden Runde
    let f = lap.prevIdx / track.N;
    if (!lap.mid && f > 0.6) f -= 1;                 // hinter der Linie (zurückgesetzt), Runde noch nicht angefangen
    return race.laps + f;
  }
  function ranking() {
    return race.racers.map(function (q) {
      const me = q[0] === net.id, r = me ? null : net.remotes.get(q[0]);
      return { id: q[0], me: me, r: r, name: me ? ui.name : r ? r.name : '…', color: me ? NET_COLORS[net.color % NET_COLORS.length] : r ? r.color : 0x888888,
        laps: me ? race.laps : q[1], ms: me && race.done ? race.myMs : q[2], prog: me ? (race.watch ? 0 : myProg()) : r ? r.prog : 0 };
    }).sort(function (a, b) { return a.ms && b.ms ? a.ms - b.ms : a.ms ? -1 : b.ms ? 1 : b.prog - a.prog; });
  }
  function raceWatch(on) {
    if (race.watch === on) return;
    race.watch = on; race.target = null;
    wreck.t = 0; wreck.shield = 0; ammo = 0; shield.held = false; shield.on = 0; homing.held = false; mineItem.held = false; mineItem.queue = 0; turboClear();
    if (on) placeCar(4);
  }
  function watchStep(dt) {                           // zuschauen: dem vordersten Fahrer folgen
    if (race.on && race.done && !race.watch && race.phase === 'race' && performance.now() - race.doneAt > RACE.roll
      && ranking().some(function (q) { return q.r && q.r.visible && !q.ms; })) raceWatch(true);
    if (!race.on || !race.watch) return;
    let t = race.target;
    if (!t || !t.visible || t.done || !net.remotes.has(t.id)) {
      const q = ranking().find(function (e) { return e.r && e.r.visible && !e.r.done && !e.ms; });
      const neu = q ? q.r : null;
      if (neu && neu !== t) { cam.snap = true; race.wx = neu.group.position.x; race.wy = -neu.group.position.z; car.vx = car.vy = 0; }
      if (neu || !t || !t.visible) race.target = t = neu;
    }
    car.air = false; car.vz = 0; car.drift = false;
    if (!t) { car.s = 0; car.vx = 0; car.vy = 0; car.speed = 0; return; }
    const g = t.group.position, x = g.x, y = -g.z, dx = x - race.wx, dy = y - race.wy, step = Math.hypot(dx, dy);
    car.x = x; car.y = y; car.z = g.y; car.psi = t.group.rotation.y;
    // Tempo wie gemeldet, Richtung aus dem Weg seit dem letzten Bild (im Drift nicht die Blickrichtung)
    if (step > 12) cam.snap = true;
    else if (step > 0.05) car.theta = Math.atan2(dy, dx);
    race.wx = x; race.wy = y;
    car.speed = car.s = Math.abs(t.vf);
    if (car.speed < 1) car.theta = car.psi;
    car.vx = Math.cos(car.theta) * car.s; car.vy = Math.sin(car.theta) * car.s;
  }
  // ---- Streckenwahl nach jedem Rennen, Rennen abbrechen
  const pickOpen = function () { return solo.open || (race.on && race.phase === 'pick'); };
  function pickReset() { race.mine = -1; race.focus = Math.max(0, PICK_TRACKS.indexOf(ui.track)); buildPick(); }
  function pickVote(k) {
    race.focus = PICK_TRACKS.indexOf(k);
    if (solo.open) { solo.open = false; solo.laps = 0; if (k === ui.track) resetCar(); else setTrack(k); return; }
    race.mine = k; netSend({ t: 'pk', k: k });
  }
  function pickKey(code) {                           // Tastatur und Controller: Pfeile wählen aus, Enter oder ✕ bestätigt (nicht die Leertaste, man schiesst sonst versehentlich eine Stimme ab)
    const n = PICK_TRACKS.length, d = /^(?:Digit|Numpad)([1-3])$/.exec(code);
    if (d) pickVote(PICK_TRACKS[d[1] - 1]);
    else if (code === 'ArrowLeft' || code === 'KeyA') race.focus = (race.focus + n - 1) % n;
    else if (code === 'ArrowRight' || code === 'KeyD') race.focus = (race.focus + 1) % n;
    else if (code === 'Enter' || code === 'NumpadEnter') pickVote(PICK_TRACKS[race.focus]);
    else return false;
    return true;
  }
  function buildPick() {                             // Karten mit dem Umriss jeder Strecke, einmal gebaut
    const host = $('pickTracks');
    if (host.firstChild) return;
    PICK_TRACKS.forEach(function (k) {
      const t = k === ui.track ? track : DS.buildTrack(k, TRACK_WIDTH, 1.5), b = document.createElement('button'), c = document.createElement('canvas');
      const n = document.createElement('b'), v = document.createElement('span'), w = 360, h = 210, bb = t.bbox;
      c.width = w; c.height = h;
      const g = c.getContext('2d'), f = Math.min((w - 40) / (bb.maxX - bb.minX), (h - 40) / (bb.maxY - bb.minY));
      const X = function (i) { return w / 2 + (t.px[i] - (bb.minX + bb.maxX) / 2) * f; }, Y = function (i) { return h / 2 - (t.py[i] - (bb.minY + bb.maxY) / 2) * f; };
      g.beginPath(); for (let i = 0; i < t.N; i += 2) g[i ? 'lineTo' : 'moveTo'](X(i), Y(i)); g.closePath(); g.lineJoin = 'round';
      g.lineWidth = 15; g.strokeStyle = 'rgba(255,255,255,0.9)'; g.stroke(); g.lineWidth = 11; g.strokeStyle = '#3a424d'; g.stroke();
      g.fillStyle = '#ffb547'; g.beginPath(); g.arc(X(0), Y(0), 8, 0, 6.3); g.fill();      // Start
      n.textContent = t.name; b.append(c, n, v); host.appendChild(b);
      b.addEventListener('click', function () { pickVote(k); b.blur(); });
    });
  }
  function raceAbort() {
    if (soloMode()) { solo.open = true; solo.aborted = true; pickReset(); return; }
    if (canAbort()) netSend({ t: 'ab', on: race.stop ? 0 : 1 });
  }
  const canAbort = function () {
    return race.on && !race.watch && !race.done && (race.phase === 'race' || race.phase === 'count') && race.racers.some(function (q) { return q[0] === net.id; });
  };
  function pickHud(left, show) {
    const open = pickOpen(), abort = !open && (soloMode() || canAbort()), btn = $('btnAbort');
    show(btn, abort);
    if (abort) {
      const n = race.on ? race.racers.filter(function (q) { return !q[2] && !q[5]; }).length : 1;
      const text = race.on && race.stops ? race.stops + '/' + n : '', key = text + race.stop;
      if (race.shown.abort !== key) { race.shown.abort = key; $('abortCount').textContent = text; btn.classList.toggle('attn', race.on && race.stop); }   // gelb: ich bin dafür
    }
    show($('racePick'), open);
    if (!open) return;
    const aborted = solo.open ? solo.aborted : race.aborted, voted = race.votes.reduce(function (a, b) { return a + b; }, 0);
    const foot = solo.open ? 'Du fährst allein, ohne Verbindung zu den anderen'
      : 'Weiter in ' + Math.max(0, Math.ceil(left / 1000)) + ' s' + (race.voters > 1 ? ' · ' + voted + ' von ' + race.voters + ' haben gewählt, die meisten Stimmen gewinnen' : '');
    const key = [aborted, foot, race.mine, race.focus, race.votes.join(), ui.track].join('|');
    if (race.shown.pick === key) return;
    race.shown.pick = key;
    $('pickHead').textContent = aborted ? 'Rennen abgebrochen' : 'Rennen beendet';
    $('pickFoot').textContent = foot;
    Array.prototype.forEach.call($('pickTracks').children, function (b, i) {
      const n = solo.open ? 0 : race.votes[PICK_TRACKS[i]] | 0;
      b.classList.toggle('mine', !solo.open && race.mine === PICK_TRACKS[i]); b.classList.toggle('focus', race.focus === i);
      b.lastChild.textContent = n ? n + (n === 1 ? ' Stimme' : ' Stimmen') : PICK_TRACKS[i] === ui.track ? 'eben gefahren' : '\u00a0';
    });
  }
  let bigUntil = 0;
  function bigText(text, ms) { const el = $('raceBig'); el.textContent = text; el.classList.toggle('word', text.length > 2); el.classList.add('on'); bigUntil = performance.now() + ms; }
  function clock(ms) { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function raceRows(el, head, rows) {                // Namen kommen von anderen Fahrern: nur als Text einsetzen, nie als HTML
    const key = head + JSON.stringify(rows);
    if (race.shown[el.id] === key) return;
    race.shown[el.id] = key;
    el.textContent = '';
    const h = document.createElement('div'); h.className = 'raceHead'; h.textContent = head; el.appendChild(h);
    rows.forEach(function (q, k) {
      const d = document.createElement('div'), dot = document.createElement('i'), n = document.createElement('span'), b = document.createElement('b');
      d.className = 'raceRow' + (q.me ? ' me' : '');
      dot.style.background = '#' + q.color.toString(16).padStart(6, '0');
      n.textContent = (k + 1) + '. ' + q.name; b.textContent = q.text;
      d.append(dot, n, b); el.appendChild(d);
    });
  }
  function raceHud() {
    const now = performance.now(), left = race.end - now, bar = $('raceBar'), list = $('raceList'), board = $('raceBoard');
    const show = function (el, on) { if (el.classList.contains('on') !== on) el.classList.toggle('on', on); };
    if (raceFrozen() || (race.on && race.watch && race.phase === 'count')) {
      const n = Math.ceil(left / 1000);
      if (n <= 3 && n >= 1) bigText(String(n), 200);
    }
    if (now > bigUntil || pickOpen()) show($('raceBig'), false);
    pickHud(left, show);
    const lobby = race.on && race.watch && race.phase === 'race' && !race.racers.some(function (q) { return q[0] === net.id; });
    show($('raceLobby'), lobby);                    // gross in der Mitte (Wunsch: «mehr als dialog, grösser, in der mitte … so dass man es checkt»)
    if (lobby) {
      const t = clock(left), who = race.target ? 'Du schaust ' + race.target.name + ' zu' : '';
      if (race.shown.lobby !== t + who) { race.shown.lobby = t + who; $('lobbyTime').textContent = t; $('lobbyWho').textContent = who; }
    }
    race.pos = race.of = 0;
    show(list, race.on && race.phase === 'race');
    show(board, race.on && race.phase === 'pick' && race.res.length > 0 && (!race.aborted || race.res.some(function (q) { return q.ms; })));
    if (!race.on) { show(bar, false); return; }
    const rk = ranking(), pos = rk.findIndex(function (q) { return q.me; }) + 1;
    race.pos = pos; race.of = rk.length;
    show(bar, !lobby && race.phase !== 'pick' && !(race.phase === 'race' && pos && !race.done));   // im Rennen steht alles in der Leiste oben
    let text;
    if (race.phase === 'count') text = 'Rennen über ' + RACE.laps + ' Runden · Start in ' + Math.max(0, Math.ceil(left / 1000));
    else if (race.phase === 'pick') text = '';
    else if (pos && race.done) text = 'Im Ziel: Platz ' + pos + ' · Rennen endet in höchstens ' + clock(left);
    else if (pos) text = '';
    else text = 'Lobby · nächstes Rennen in höchstens ' + clock(left);
    if (race.shown.bar !== text) { race.shown.bar = text; bar.textContent = text; }
    if (race.phase === 'race') raceRows(list, race.wait ? 'Rennen · ' + race.wait + ' in der Lobby' : 'Rennen', rk.slice(0, 10).map(function (q) {
      return { name: cpuName(q.name, q.r && q.r.bot), color: q.color, me: q.me, text: q.ms ? 'Ziel' : 'R' + Math.min(RACE.laps, q.laps + 1) };
    }));
    if (race.phase === 'pick') raceRows(board, 'Ergebnis', race.res.map(function (q) {
      const o = net.remotes.get(q.i);
      return { name: cpuName(q.n, o && o.bot), color: NET_COLORS[(q.c | 0) % NET_COLORS.length], me: q.i === net.id, text: q.ms ? fmtTime(q.ms / 1000) : q.laps + (q.laps === 1 ? ' Runde' : ' Runden') };
    }));
  }

  /* Rennleiste oben links (Wunsch: «neu sieht man klar und deutlich die aktuelle Position oben links, Runde 1/3, die
   * verbleibende Zeit, aktuelles Power-Up», ausgesucht «C - TV-Rennen»). Allein ohne Online-Dienst: eigene Rundenzeit statt
   * Restzeit. Auf der Testfläche nur das Power-Up. */
  const strip = { el: $('strip'), pos: $('sPos'), lap: $('sLap'), time: $('sTime'), item: $('sItem'), shown: {} };
  function stripSet(key, value, fn) { if (strip.shown[key] !== value) { strip.shown[key] = value; fn(value); } }
  function stripHud(icon, count) {
    const on = !pickOpen() && !(race.on && !race.pos), left = race.end - performance.now();
    stripSet('on', on, function (v) { strip.el.classList.toggle('off', !v); });
    if (!on) return;
    const alone = soloMode(), counts = !track.area;
    stripSet('pos', !counts ? '' : race.on ? race.pos + '/' + race.of : alone ? 'Solo' : '', function (v) {
      const q = v.split('/');
      strip.pos.classList.toggle('off', !v); strip.pos.classList.toggle('solo', v === 'Solo');
      strip.pos.children[0].textContent = q[0]; strip.pos.children[1].textContent = q[1] ? '/' + q[1] : '';
    });
    stripSet('lap', !counts ? '' : race.on && race.done ? 'Ziel' : Math.min(RACE.laps, (race.on ? race.laps : solo.laps) + 1) + '/' + RACE.laps, function (v) {
      strip.lap.classList.toggle('off', !v); strip.lap.querySelector('b').textContent = v;
    });
    const t = race.on ? clock(race.phase === 'count' ? RACE.ms : left) : clock(Math.floor(lap.time) * 1000);
    stripSet('time', !counts ? '' : (race.on ? 'RESTZEIT' : 'RUNDENZEIT') + '|' + t, function (v) {
      const q = v.split('|'), c = strip.time.firstElementChild;
      strip.time.classList.toggle('off', !v); if (v) { c.children[0].textContent = q[0]; c.children[1].textContent = q[1]; }
    });
    stripSet('last', race.on && race.phase === 'race' && left < 30000, function (v) { strip.time.classList.toggle('last', v); });
    stripSet('item', icon + '|' + count, function () {
      setIcon(strip.item.firstElementChild, icon); strip.item.lastElementChild.textContent = count;
      strip.item.classList.toggle('none', icon === 'none' || icon === 'lock'); strip.item.classList.toggle('turbo', icon === 'turbo'); strip.item.classList.toggle('shield', icon === 'shield');
    });
  }

  // Je Bild: eigene Lage senden (20-mal pro Sekunde), die anderen einblenden
  function netStep(dt) {
    if (!net.mode) return;
    const now = performance.now();
    net.sendAcc += dt;
    if (net.ws && net.ws.readyState === 1 && net.state === 'online' && !(race.on && race.watch) && net.sendAcc >= 1 / NET.hz) {
      net.sendAcc = 0;
      const g = carView.group, q = g.quaternion, b = carView.body;
      const vf = car.vx * Math.cos(car.psi) + car.vy * Math.sin(car.psi);
      net.ws.send(JSON.stringify({ t: 's', d: [Math.round(now), r3(g.position.x), r3(g.position.y), r3(g.position.z),
        r3(q.x), r3(q.y), r3(q.z), r3(q.w), r3(b.position.y), r3(b.rotation.x), r3(b.rotation.z), r3(car.delta || 0), r3(vf),
        (carView.braking ? 1 : 0) | (wreck.t > 0 ? 2 : 0) | (wreck.shield > 0 ? 4 : 0) | (shield.on > 0 ? 8 : 0) | (race.on && race.done ? 16 : 0) | (turbo.on > 0 ? 32 : 0),
        r3(race.on ? myProg() : 0)] }));
    }
    net.remotes.forEach(function (r) { remoteStep(r, now, dt); });
    // Neu auf der Strecke, ohne Startaufstellung (Testfläche): Die Lage der anderen kommt erst jetzt an, bei Bedarf ausweichen
    if (net.arrive && now - net.arrive > 700) {
      net.arrive = 0;
      if (!race.on && car.speed < 1 && !car.air) {
        let near1 = false;
        net.remotes.forEach(function (r) { if (r.visible && Math.hypot(r.ix - car.x, r.iy - car.y) < 5.2) near1 = true; });
        if (near1) resetCar();
      }
    }
  }
  // ------------------------------------------------------------------ Treffer, Wrack und Neustart (Online)
  /* Ob eine Rakete trifft, entscheidet der Schütze: Seine Rakete trifft ein fremdes Auto (so wie er es sieht), er meldet
   * fx «hit» mit der Nummer des Getroffenen. Alle zeigen dann die Explosion am Getroffenen, dessen Spiel lässt das eigene
   * Auto explodieren. Nach WRECK.t Sekunden steht es an derselben Stelle wieder auf der Strecke (vor einer Rampe 70 m davor),
   * still, und ist WRECK.shield Sekunden geschützt: Es blinkt, wird nicht getroffen und prallt nicht ab. */
  const WRECK = { t: 2.2, shield: 2.5 };
  const wreck = { t: 0, shield: 0 };
  const C_WRECK = [0.09, 0.09, 0.1];
  function carBoom(x, y, z, color) {
    boomAt(x, y, z + 0.4, 'car');
    later.push({ t: 0.3, f: function () { boomAt(x + (Math.random() - 0.5) * 1.2, y + (Math.random() - 0.5) * 1.2, z + 1.2, 'tank', { silent: true }); } });
    addBurn(x, y, z, WRECK.t);
    rollWheel(x, y, z);
    const R = Math.random, col = color === undefined ? null : [((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255];
    for (let k = 0; k < 40; k++) {                   // Teile der Karosserie fliegen weg
      const a = R() * 6.283, sp = 5 + R() * 14;
      spray.emitV(x, y, z + 0.6, Math.cos(a) * sp, Math.sin(a) * sp, 5 + R() * 12, k % 3 === 0 && col ? col : C_WRECK, 0.08 + R() * 0.16);
    }
  }
  function netHit(shooter, d) {
    const victim = d[0], hx = d[1], hy = d[2];
    // die Rakete des Schützen, die hier noch fliegt, explodiert jetzt
    let best = null, bd = 40;
    missiles.forEach(function (m) { if (m.remote && m.owner === shooter) { const dd = Math.hypot(m.x - hx, m.y - hy); if (dd < bd) { bd = dd; best = m; } } });
    const rv = net.remotes.get(victim);
    if (best && ((victim === net.id && shield.on > 0) || (rv && rv.bubble))) best.blocked = true;
    if (best) explode(best, best.x, best.y, best.z);
    const by = net.remotes.get(shooter), byName = by ? by.name : 'jemandem';
    if (victim === net.id) { myWreck(byName); return; }
    const r = net.remotes.get(victim);
    if (r && r.bubble) { r.bubbleMat.uniforms.uHit.value = 1; if (best) best.blocked = true; return; }   // sein Schild hält
    if (r && r.visible && !r.down) {
      carBoom(r.group.position.x, -r.group.position.z, r.group.position.y, r.color);
      r.down = WRECK.t; r.downSince = performance.now();
    }
  }
  function myWreck(byName) {
    if (raceOut()) return;
    if (shield.on > 0) {                             // mein Schild hält
      shieldMat.uniforms.uHit.value = 1; wallHit = Math.max(wallHit, 8);
      boomAt(car.x, car.y, car.z + 0.8, 'shield');
      flash('Schild hält! (' + byName + ')');
      return;
    }
    if (wreck.t > 0 || wreck.shield > 0 || car.loop) return;
    wreck.t = WRECK.t; bumpClear(); turbo.on = turbo.mix = 0;
    cam.gx = cam.gy = 0; cam.gvx = car.vx; cam.gvy = car.vy;   // Kamera rollt weiter, bei 150 km/h rund 5 m
    carBoom(car.x, car.y, car.z, null);
    car.s = 0; car.vx = 0; car.vy = 0; car.r = 0; car.vz = 0;
    carView.group.visible = false;
    wallHit = Math.max(wallHit, 20);
    startSlowmo();
    flash('Getroffen von ' + byName + '!');
  }
  function lampStep() {                               // Scheinwerfer am Auto halten, aus statt weg
    const g = carView.group, on = wreck.t > 0 || (race.on && race.watch) ? 0 : 190;
    carView.beams.position.copy(g.position); carView.beams.quaternion.copy(g.quaternion);
    carView.lights[0].intensity = carView.lights[2].intensity = on;
  }
  function wreckStep(dt) {
    if (wreck.t > 0) {
      wreck.t -= dt;
      car.s = 0; car.vx = 0; car.vy = 0; car.r = 0;
      if (wreck.t <= 0) {                            // wieder auf die Strecke, an derselben Stelle
        wreck.t = 0;
        const N = track.N, nn = { dist: 0, idx: 0 };
        track.nearest(car.x, car.y, nn, car.z);
        let i = nn.idx;
        track.jumps.forEach(function (j) {
          const d = (i - j.start + j.pre + N) % N, len = (j.end - j.start + N) % N + 25 + j.pre;
          if (d <= len) i = (j.start - Math.round(70 / track.ds) + N) % N;
        });
        for (let k = 0; k < 200 && (track.gap[i] || track.loopAt[i]); k++) i = (i - 1 + N) % N;
        const ox = car.x, oy = car.y;
        placeCarFree(i, -1);
        if (Math.hypot(car.x - ox, car.y - oy) < 40) { cam.snap = false; cam.blend = true; cam.gx = cam.gy = 0; }   // in der Nähe: Kamera gleitet hin statt zu springen
        wreck.shield = WRECK.shield;
      }
    } else if (wreck.shield > 0) wreck.shield = Math.max(0, wreck.shield - dt);
    carView.group.visible = wreck.t > 0 || (race.on && race.watch) ? false : wreck.shield > 0 ? Math.floor(wreck.shield * 8) % 2 === 0 : true;
    lampStep();
  }

  // ------------------------------------------------------------------ Zug (Rundkurs und Sprungkurs)
  /* Wunsch: «Wir bauen einen Zug ein, der durchfährt, während dem Spiel», «Abkürzung ist riskant, denn sie geht beim Bahngleis
   * drüber! Keine Brücke.» Der Fahrplan (track.trainAt) hängt nur an der Rennuhr, darum ist der Zug bei allen am selben Ort. Wen er
   * erwischt, der explodiert wie nach einem Treffer, auch mit Schild, und steht danach auf der normalen Strecke. */
  const TRAIN_WARN = 5;                              // so viele Sekunden vorher blinkt und bimmelt der Übergang
  function trainTime(now) {
    if (race.on) return race.phase === 'race' || race.phase === 'pick' ? (now - race.t0) / 1000 : -1;
    return (now - train.free) / 1000;
  }
  let railSide = 0;
  function trainStep(now, dt) {
    soundState.train = 0;
    if (!train.view) { train.at.on = false; return; }
    const t = trainTime(now), a = track.trainAt(t, train.at), R = track.rail, ry = R.y;
    track.toRail(car.x, car.y, railQ);
    const X = railQ.X, Y = railQ.Y;
    let ci = 0;                                      // der nächste Übergang
    for (let k = 1; k < R.cross.length; k++) if (Math.abs(R.cross[k].X - X) < Math.abs(R.cross[ci].X - X)) ci = k;
    train.due = track.trainDue(t, ci);
    const warn = train.due < TRAIN_WARN;
    train.view.update(a, function (c) { return track.trainDue(t, R.cross.indexOf(c)) < TRAIN_WARN; }, t);
    const toCross = Math.hypot(X - R.cross[ci].X, Y - ry);
    if (a.on) {
      const dx = Math.max(a.x0 - X, 0, X - a.x1), d = Math.hypot(dx, Y - ry), near = clamp(1 - d / 170, 0, 1);
      soundState.train = near * near;
      // Ein kurzer Pfiff, nur wenn man gerade selbst beim Übergang ist (Wunsch: «weniger hupen, es nervt mit der Zeit»)
      if (train.horn !== a.k && train.due > 0 && train.due < 2.5 && toCross < 75 && car.z < 3) { train.horn = a.k; DS.Audio.horn(1 - toCross / 150); }
      if (d < 22 && !race.watch) wallHit = Math.max(wallHit, 1.2 * (1 - d / 22));
    } else train.horn = -1;
    if (warn && toCross < 170) {
      train.bell -= dt;
      if (train.bell <= 0) { train.bell = 0.38; DS.Audio.bell(Math.pow(1 - toCross / 170, 1.5)); }
    } else train.bell = 0;
    // Schienen: kurzer Schlag beim Darüberfahren
    const sd = Y > ry ? 1 : -1;
    if (sd !== railSide && railSide && !car.air && toCross < R.cross[ci].W + 6.5 && car.speed > 3 && wreck.t <= 0) { DS.Audio.rock(0.5); susp.hv += 0.35; wallHit = Math.max(wallHit, 2); }
    railSide = sd;
    // Erwischt? Geprüft an den Ecken des Autos
    if (a.on && wreck.t <= 0 && wreck.shield <= 0 && !raceOut() && car.z < track.TRAIN.h && Math.abs(Y - ry) < 6) {
      const cs = Math.cos(car.psi), sn = Math.sin(car.psi);
      for (let k = 0; k < BODY.length; k++) {
        const x = car.x + BODY[k][0] * cs - BODY[k][1] * sn, y = car.y + BODY[k][0] * sn + BODY[k][1] * cs;
        if (!inTrain(x, y, car.z, 0.1)) continue;
        shield.on = 0;                                // gegen einen Zug hilft kein Schild
        netSend({ t: 'fx', k: 'hit', d: [net.id, r3(car.x), r3(car.y), r3(car.z)] });
        myWreck('dem Zug'); flash('Vom Zug erwischt!');
        if (R.vert) { cam.gvy = a.dir * 14; cam.gvx *= 0.3; } else { cam.gvx = a.dir * 14; cam.gvy *= 0.3; }
        break;
      }
    }
  }

  // ------------------------------------------------------------------ Zusammenstoss mit anderen Autos (Online)
  /* Jedes Auto als zwei Kreise (vorn und hinten, Radius 1.05 m, zusammen rund 4.4 × 2.1 m). Jedes Spiel schiebt nur
   * das eigene Auto aus dem fremden heraus, so wie es das fremde gerade sieht, und tauscht den Schwung wie zwei gleich
   * schwere Autos (Anteil 1/2, etwas Abprall). Das andere Spiel macht dasselbe von seiner Seite. */
  const CAR_R = 1.05, CAR_OFF = 1.15, CAR_E = 0.35;
  const colA = [[0, 0], [0, 0]], colB = [[0, 0], [0, 0]];
  const KICK_V = Math.exp(-DT / 0.35), KICK_O = Math.exp(-DT / 0.6);
  /* Rempler (Wunsch: «wenn sich die Autos berühren, müsste das einen stärken effekt haben»): Der Schwungtausch allein ist
   * seitlich kaum zu spüren, weil der Grip ihn gleich wieder schluckt. Darum bekommt das Auto dazu einen Stoss, der am Grip
   * vorbei wirkt und in BUMP.t abklingt, und das Heck schwingt sichtbar aus (nur Bild, die Lenkung bleibt unberührt).
   * Wer hineinfährt, bekommt den kleineren Anteil (BUMP.own), der andere den ganzen. Meldung «bp» sagt es dem anderen. */
  const BUMP = { t: 0.3, min: 0.8, base: 3, gain: 0.8, max: 12, own: 0.6, gap: 0.35 };
  const bump = { vx: 0, vy: 0, yaw: 0, yv: 0 }, BUMP_F = Math.exp(-DT / BUMP.t);
  function bumpClear() { bump.vx = bump.vy = bump.yaw = bump.yv = 0; }
  function bumpStep() {
    if (bump.vx || bump.vy) {
      if (!car.loop) { car.x += bump.vx * DT; car.y += bump.vy * DT; }
      bump.vx *= BUMP_F; bump.vy *= BUMP_F;
      if (Math.abs(bump.vx) + Math.abs(bump.vy) < 0.05) bump.vx = bump.vy = 0;
    }
    if (bump.yaw || bump.yv) {
      const w = 7;
      bump.yv += (-w * w * bump.yaw - 2 * 0.4 * w * bump.yv) * DT; bump.yaw += bump.yv * DT;
      if (Math.abs(bump.yaw) + Math.abs(bump.yv) < 0.002) bump.yaw = bump.yv = 0;
    }
  }
  function takeBump(sx, sy, spin) {
    bump.vx += sx; bump.vy += sy;
    const m = Math.hypot(bump.vx, bump.vy), f = Math.hypot(sx, sy);
    if (m > BUMP.max) { bump.vx *= BUMP.max / m; bump.vy *= BUMP.max / m; }
    bump.yv = clamp(bump.yv + spin, -7, 7);
    susp.rv += clamp((sy * Math.cos(car.psi) - sx * Math.sin(car.psi)) * 0.22, -1.8, 1.8); susp.hv += Math.min(0.6, f * 0.06);
    wallHit = Math.max(wallHit, 4 + f);
    addShake(Math.min(0.32, 0.06 + f * 0.022), 17, 6);
    DS.Audio.hit(4 + f * 1.2);
  }
  function netBump(from, d) {                         // ein anderer meldet, dass er mich gerammt hat
    const r = net.remotes.get(from), now = performance.now();
    if (d[0] !== net.id || !r || now - (r.bumpT || 0) < 600 || car.loop || wreck.t > 0 || wreck.shield > 0 || raceOut()) return;   // hier schon selbst gespürt
    r.bumpT = now;
    takeBump(clamp(d[3], -BUMP.max, BUMP.max), clamp(d[4], -BUMP.max, BUMP.max), clamp(d[5], -6, 6));
    for (let n = 14; n > 0; n--) sparks.emit((car.x + r.ix) / 2, (car.y + r.iy) / 2, car.vx, car.vy, C_SPARK, car.z + 0.4);
  }

  function collideCars() {
    bumpStep();
    if (!net.remotes.size) return;
    // Schub, den ein fremdes Auto hier bekommen hat: Es sieht sofort mitgeschoben aus, bis seine eigenen Meldungen nachkommen
    net.remotes.forEach(function (r) {
      if (!r.kvx && !r.kvy && !r.ox && !r.oy) return;
      r.ox = (r.ox + r.kvx * DT) * KICK_O; r.oy = (r.oy + r.kvy * DT) * KICK_O;
      r.kvx *= KICK_V; r.kvy *= KICK_V;
      if (Math.abs(r.kvx) + Math.abs(r.kvy) < 0.01 && Math.abs(r.ox) + Math.abs(r.oy) < 0.01) r.kvx = r.kvy = r.ox = r.oy = 0;
    });
    if (car.loop || wreck.t > 0 || wreck.shield > 0 || raceOut()) return;
    const arcade = ui.mode === 'arcade', c = Math.cos(car.psi), s = Math.sin(car.psi);
    colA[0][0] = car.x + c * CAR_OFF; colA[0][1] = car.y + s * CAR_OFF;
    colA[1][0] = car.x - c * CAR_OFF; colA[1][1] = car.y - s * CAR_OFF;
    net.remotes.forEach(function (r) {
      if (!r.visible || r.down > 0 || r.dead || r.shield || r.done) return;
      const g = r.group, rx = r.ix + r.ox, ry = r.iy + r.oy;
      if (Math.abs(g.position.y - car.z) > 1.6 || Math.abs(rx - car.x) > 6 || Math.abs(ry - car.y) > 6) return;
      const pr = g.rotation.y, cr = Math.cos(pr), sr = Math.sin(pr);
      colB[0][0] = rx + cr * CAR_OFF; colB[0][1] = ry + sr * CAR_OFF;
      colB[1][0] = rx - cr * CAR_OFF; colB[1][1] = ry - sr * CAR_OFF;
      let pen = 0, nx = 0, ny = 0, cx = 0, cy = 0;
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const dx = colA[i][0] - colB[j][0], dy = colA[i][1] - colB[j][1], d = Math.hypot(dx, dy);
        const p = 2 * CAR_R - d;
        if (p > pen && d > 1e-4) { pen = p; nx = dx / d; ny = dy / d; cx = (colA[i][0] + colB[j][0]) / 2; cy = (colA[i][1] + colB[j][1]) / 2; }
      }
      if (pen <= 0) return;
      car.x += nx * pen; car.y += ny * pen;           // ganz aus dem anderen heraus
      let vx = arcade ? Math.cos(car.theta) * car.s : car.vx, vy = arcade ? Math.sin(car.theta) * car.s : car.vy;
      const ovx = r.vx + r.kvx, ovy = r.vy + r.kvy;
      const vn = (vx - ovx) * nx + (vy - ovy) * ny;   // < 0: aufeinander zu
      if (vn >= 0) return;
      const mine = Math.max(0, -(vx * nx + vy * ny)), yours = Math.max(0, ovx * nx + ovy * ny);   // wer fährt in wen hinein
      const j = -(1 + CAR_E) * vn / 2;               // gleich schwer: jeder bekommt die Hälfte
      vx += j * nx; vy += j * ny;
      car.vx = vx; car.vy = vy;
      r.kvx -= j * nx; r.kvy -= j * ny;               // die andere Hälfte bekommt das fremde Auto
      const ox = cx - car.x, oy = cy - car.y;         // Stoss neben der Mitte dreht das Auto
      car.psi += clamp((ox * ny - oy * nx) * j * 0.012, -0.06, 0.06);
      if (arcade) {
        const sp = Math.hypot(vx, vy), fwd = vx * c + vy * s >= 0;
        car.s = fwd ? sp : -sp;
        if (sp > 0.2) car.theta = fwd ? Math.atan2(vy, vx) : Math.atan2(-vy, -vx);
      } else car.r *= 0.9;
      const hit = -vn, now = performance.now(), fresh = hit > BUMP.min && now - (r.bumpT || 0) > BUMP.gap * 1000;
      if (fresh) {
        r.bumpT = now;
        const push = Math.min(BUMP.max, BUMP.base + BUMP.gain * hit), part = mine + yours > 0.01 ? mine / (mine + yours) : 0.5;
        const a = push * (BUMP.own + (1 - BUMP.own) * (1 - part)), b = push * (BUMP.own + (1 - BUMP.own) * part);
        const arm = ox * ny - oy * nx, armR = -((cx - rx) * ny - (cy - ry) * nx);   // Stoss vorn oder hinten: Heck schwingt aus
        takeBump(nx * a, ny * a, clamp(arm * a * 0.5, -5, 5));
        r.kvx -= nx * b * 0.6; r.kvy -= ny * b * 0.6;
        netSend({ t: 'fx', k: 'bp', d: [r.id, r3(-j * nx), r3(-j * ny), r3(-nx * b), r3(-ny * b), r3(clamp(armR * b * 0.5, -6, 6))] });
      } else { if (hit > wallHit) wallHit = hit; DS.Audio.hit(hit); }
      if (hit > 0.8) for (let n = fresh ? Math.min(30, 10 + Math.round(hit * 1.5)) : Math.min(8, Math.round(hit)); n > 0; n--) sparks.emit(cx, cy, (vx + ovx) / 2, (vy + ovy) / 2, C_SPARK, car.z + 0.4);
    });
  }

  function remoteStep(r, now, dt) {
    const s = r.snaps;
    const vis = s.length > 0 && now - r.last < NET.hide;
    if (vis !== r.visible) { r.visible = vis; r.group.visible = vis; r.tag.visible = vis; if (!vis) r.target.y = -1e6; }
    if (!vis) return;
    r.off += dt * 2;                                 // Uhrenabstand langsam lösen, eine kleinere Messung setzt ihn neu
    const tt = now - r.off - NET.delay;
    let a = s[0], b = null;
    for (let k = s.length - 1; k >= 0; k--) if (s[k][0] <= tt) { a = s[k]; b = s[k + 1] || null; break; }
    while (s.length > 3 && s[1][0] < tt - 500) s.shift();
    let f = 0;
    if (b) f = clamp((tt - a[0]) / Math.max(1, b[0] - a[0]), 0, 1);
    else {                                           // die nächste Meldung ist verspätet: höchstens 120 ms weiterfahren, statt zu stocken
      const p = s.length > 1 ? s[s.length - 2] : null, dp = p ? a[0] - p[0] : 0;
      b = a;
      if (dp > 5 && dp < 200 && Math.hypot(a[1] - p[1], a[3] - p[3]) <= 12) { a = p; f = 1 + clamp((tt - b[0]) / dp, 0, 120 / dp); }
    }
    if (Math.hypot(b[1] - a[1], b[3] - a[3]) > 12) f = f < 0.5 ? 0 : 1;   // versetzt (Startaufstellung, Neustart): springen, nicht gleiten
    const L = function (k) { return a[k] + (b[k] - a[k]) * f; };
    const g = r.group;
    r.ix = L(1); r.iy = -L(3);
    g.position.set(r.ix + r.ox, L(2), -(r.iy + r.oy));
    netQa.set(a[4], a[5], a[6], a[7]); netQb.set(b[4], b[5], b[6], b[7]);
    g.quaternion.slerpQuaternions(netQa, netQb, Math.min(f, 1.5));
    r.body.position.set((P.a - P.b) / 2, L(8), 0);
    r.body.rotation.set(L(9), 0, L(10));
    r.vf = L(12);
    // Fahrtrichtung aus zwei Lagen, nicht aus der Blickrichtung: Im Drift und im Dreher schaut das Auto woanders hin
    const ds = b[0] - a[0], far = Math.hypot(b[1] - a[1], b[3] - a[3]);
    if (ds > 5 && far <= 12 && far / ds * 1000 < 90) { r.vx = (b[1] - a[1]) / ds * 1000; r.vy = -(b[3] - a[3]) / ds * 1000; }
    else if (ds > 5 || Math.abs(r.vf) < 0.5) { r.vx = Math.cos(g.rotation.y) * r.vf; r.vy = Math.sin(g.rotation.y) * r.vf; }
    const roll = r.vf / r.wheelR * Math.min(dt, 0.1);
    for (let i = 0; i < 4; i++) {
      r.wheels[i].position.set(i < 2 ? P.a : -P.b, r.wheelR, (i % 2 ? 1 : -1) * DS.TRACK_HALF);
      r.wheels[i].rotation.y = i < 2 ? L(11) : 0;
      r.spin[i].rotation.z = (r.spin[i].rotation.z - roll) % (2 * Math.PI);
    }
    const fl = (f < 0.5 ? a : b)[13] | 0, brake = (fl & 1) > 0;
    r.dead = (fl & 2) > 0; r.shield = (fl & 4) > 0; r.bubble = (fl & 8) > 0;
    r.turbo += clamp(((fl & 32) ? 1 : 0) - r.turbo, -dt / 0.7, dt / 0.2); setFlames(r.flames, r.turbo);
    r.bubbleMesh.visible = r.bubble || r.bubbleMat.uniforms.uHit.value > 0;
    if (r.bubbleMat.shell) r.bubbleMat.shell.visible = r.bubbleMesh.visible;
    r.bubbleMesh.material.opacity = Math.min(1, (r.bubble ? 0.9 : 0) + r.bubbleMat.uniforms.uHit.value);
    r.bubbleMat.uniforms.uAlpha.value = r.bubble ? 1 : 0; r.bubbleMat.uniforms.uTime.value = now / 1000;
    r.bubbleMat.uniforms.uHit.value = Math.max(0, r.bubbleMat.uniforms.uHit.value - dt * 2.5);
    if (r.down > 0) r.down -= dt;
    // Nach einem Treffer erst wieder zeigen, wenn sein Spiel sich nach dem Neustart gemeldet hat (ein Tab im Hintergrund
    // schickt nichts, sonst tauchte sein Auto nach Ablauf von down an der alten Stelle wieder auf)
    if (r.downSince) {
      if (r.down <= 0 && r.last > r.downSince + WRECK.t * 1000 - 200 && !r.dead) r.downSince = 0;
      else if (r.down <= 0) r.down = 0.05;
    }
    const show = !r.dead && !(r.down > 0) && (!r.shield || Math.floor(now / 62) % 2 === 0);
    r.group.visible = show; r.tag.visible = !r.dead && !(r.down > 0);
    r.done = (fl & 16) > 0; r.prog = (f < 0.5 ? a : b)[14] || 0;       // im Ziel, Fortschritt im Rennen
    r.target.alive = !r.dead && !(r.down > 0) && !r.shield && !r.done;
    r.made.tail.emissive.setHex(brake ? 0xff1a1a : 0x200000);
    r.made.tail.color.setHex(brake ? 0xff3030 : 0x8a1010);
    r.tag.position.set(g.position.x, g.position.y + 2.4, g.position.z);
    r.target.x = g.position.x; r.target.y = -g.position.z; r.target.z = g.position.y + 0.6;
  }

  // ------------------------------------------------------------------ Ton
  const soundState = { speed: 0, drive: 0, slide: 0, vref: 60, boost: false, turbo: 0, water: 0, mud: 0, gravel: 0, dirt: 0, train: 0 };
  function updateSound(fdt) {
    const arcade = ui.mode === 'arcade';
    const reversing = arcade ? car.s < -0.3 : car.u < -0.3;
    soundState.speed = car.speed;
    soundState.drive = reversing ? input.brake : input.throttle;
    soundState.slide = Math.max(car.slideR, car.slideF) * clamp(car.speed / 8, 0, 1);
    soundState.vref = arcade ? P.vmax * (1 + P.boost) : 62;   // ohne Turbo: Die Gänge bleiben gleich lang, darum dreht der Motor dann höher
    soundState.boost = arcade && car.boostT > 0 || turbo.on > 0;
    soundState.turbo = turbo.mix;
    DS.Audio.update(fdt, soundState);
    updateSoundButton();
  }

  // ------------------------------------------------------------------ Home (Titelbild)
  /* Wunsch: «Wenn jemand neu auf die Seite kommt, landet er im Home … Auf dem Home Screen läuft dieser Song. Nur da, nicht im
   * game. Der Benutzer kann dann wählen Offline-Mode … Online-Mode». Solange das Titelbild offen ist, fährt und zeichnet das
   * Spiel nichts und ist mit niemandem verbunden. Browser erlauben Musik erst nach einem Klick oder Tastendruck: Lehnt der
   * Browser sie ab, steht zuerst «Klick oder Taste» da (home.stage 'press'), damit man den Song überhaupt hört. */
  const home = { open: true, stage: 'wait', focus: 0, left: 0, prev: [] };
  const HOME_MODES = ['offline', 'online'], SONG_VOL = 0.95, SONG_FADE = 0.9;       // SONG_VOL gilt beim Standard von 70 %, so laut wie der Motor (gemessen)
  const song = $('song'), songVol = function () { return clamp(Math.pow(ui.volume / 70, 2) * SONG_VOL, 0, 1); };
  function homeStage(s) {
    home.stage = s; $('home').dataset.stage = s;
    $('homePress').textContent = touch.on ? 'Tippen zum Starten' : 'Klicken oder Taste drücken';
  }
  function songPlay() {                              // startet den Song, wenn er darf; true im Versprechen: er läuft
    if (!home.open || !ui.sound || document.hidden) { song.pause(); return Promise.resolve(false); }
    song.volume = songVol();
    const p = song.play();
    return p ? p.then(function () { if (!home.open || !ui.sound) song.pause(); return true; }, function (e) { return e && e.name === 'NotAllowedError' ? null : false; }) : Promise.resolve(true);
  }
  function songStep(dt) {                            // nach dem Start ausblenden (iPhone kennt keine Lautstärke je Seite, dort hört er einfach auf)
    if (home.open || song.paused) return;
    home.fade = (home.fade || 0) + dt / SONG_FADE;
    if (home.fade >= 1) { song.pause(); return; }
    song.volume = songVol() * (1 - home.fade);
  }
  function homeFocus(k) {
    home.focus = k;
    HOME_MODES.forEach(function (m, i) { $('home_' + m).classList.toggle('focus', i === k); });
  }
  function homeWake() { if (home.stage === 'press') { homeStage('menu'); songPlay(); return true; } return false; }
  function homeKey(code) {
    if (/^(Meta|Control|Alt|Shift|Tab)/.test(code)) return false;
    if (homeWake()) return true;
    if (/^(ArrowLeft|ArrowUp|KeyA|KeyW)$/.test(code)) homeFocus(0);
    else if (/^(ArrowRight|ArrowDown|KeyD|KeyS)$/.test(code)) homeFocus(1);
    else if (/^(Enter|NumpadEnter|Space)$/.test(code)) homePlay(HOME_MODES[home.focus]);
    else return false;
    return true;
  }
  function homePad() {                               // Controller: Steuerkreuz oder Stick wählt, ✕ startet
    const g = getPad();
    if (!g) return;
    const x = g.axes[0] || 0, y = g.axes[1] || 0, on = function (i) { return !!(g.buttons[i] && g.buttons[i].pressed); };
    const now = [on(14) || on(12) || x < -0.6 || y < -0.6, on(15) || on(13) || x > 0.6 || y > 0.6, on(0) || on(9)], was = home.prev;
    home.prev = now;
    pad.prev[0] = now[2];                            // dasselbe ✕ soll im Spiel nicht noch einmal zählen
    if (now[2] && was[2] === false) { if (!homeWake()) homePlay(HOME_MODES[home.focus]); }
    else if (now[0] && !was[0]) homeFocus(0);
    else if (now[1] && !was[1]) homeFocus(1);
  }
  function homePlay(mode) {
    if (!home.open) return;
    home.open = false; home.left = performance.now(); home.fade = 0;
    document.body.classList.remove('home');
    DS.Audio.setQuiet(false); DS.Audio.unlock();
    for (const k in keys) keys[k] = false;
    wantFire = false; cam.snap = true;
    net.mode = mode; net.retry = 1;
    if (mode === 'online' && !net.url) flash('Online geht nur über die Webseite');
    netConnect();
  }
  function homeOpen() {
    if (home.open) return;
    home.open = true; home.prev = [];
    netLeave();
    if (track.area) setTrack(0, true);
    document.body.classList.add('home');
    DS.Audio.setQuiet(true);
    homeStage('menu');
    song.currentTime = 0; songPlay();
  }
  (function () {
    HOME_MODES.forEach(function (m, i) {
      const b = $('home_' + m);
      b.addEventListener('click', function (e) { e.stopPropagation(); b.blur(); homePlay(m); });
      b.addEventListener('pointerenter', function () { homeFocus(i); });
    });
    $('home').addEventListener('click', function () { if (!homeWake() && song.paused) songPlay(); });
    document.addEventListener('visibilitychange', function () { if (home.open && home.stage === 'menu') songPlay(); else if (document.hidden) song.pause(); });
    DS.Audio.setQuiet(true);
    homeFocus(0);
    songPlay().then(function (ok) { if (home.stage !== 'menu') homeStage(ok === null ? 'press' : 'menu'); });
    setTimeout(function () { if (home.stage === 'wait') homeStage('menu'); }, 1500);
  })();

  // ------------------------------------------------------------------ Hauptschleife
  let last = performance.now();
  /* Alle Shader schon beim Laden übersetzen (mit und ohne Dunst der Sicht von hinten). Sonst übersetzt die
   * Grafikkarte sie beim ersten Spritzer, Schlamm oder Lichtstrahl und das Spiel hängt einen Moment. */
  let precompile = 2;
  function precompileAll() {
    const f = scene.fog;
    renderer.compile(post.scene, post.cam);          // Druckwelle im Bild
    renderer.setRenderTarget(postTarget());          // und die Szene für den Zwischenpuffer
    scene.fog = chaseFog; renderer.compile(scene, camera); scene.fog = null; renderer.compile(scene, camera);
    renderer.setRenderTarget(null);
    scene.fog = chaseFog; renderer.compile(scene, camera);
    scene.fog = null; renderer.compile(scene, camera);
    scene.fog = f;
    /* Alles einmal wirklich zeichnen, auch was gerade nicht im Bild ist: Die Spiegelung der Furt braucht eigene Shader (Schnittebene),
     * die compile() nicht kennt, und Formen und Bilder kommen erst beim ersten Zeichnen auf die Grafikkarte. */
    const culled = [];
    scene.traverse(function (o) { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
    renderer.render(scene, camera);
    renderWater(0, true);
    culled.forEach(function (o) { o.frustumCulled = true; });
  }
  /* Die Physik rechnet in festen Schritten (1/300 s), ein Bild dauert aber keine ganze Zahl davon. Ohne Ausgleich rückt das Auto
   * bei 120 Bildern pro Sekunde abwechselnd 2 und 3 Schritte vor und zittert gegenüber den anderen. Darum steht es fürs
   * Zeichnen um den Rest weiter vorn und danach wieder genau dort, wo die Physik es gelassen hat. */
  const lead = { on: false, x: 0, y: 0, z: 0, psi: 0, lx: 0, ly: 0 };
  function viewLead(start) {
    if (start) {
      const t = simulate.acc;
      lead.on = t > 0 && !DS.app.hold && !car.loop && wreck.t <= 0 && !(race.on && race.watch);
      if (!lead.on) return;
      lead.x = car.x; lead.y = car.y; lead.z = car.z; lead.psi = car.psi;
      car.x += car.vx * t; car.y += car.vy * t; car.psi += (car.r || 0) * t;
      if (Math.abs(car.vz) < 39) car.z += car.vz * t;
      lead.lx = car.x; lead.ly = car.y;
    } else if (lead.on) {
      lead.on = false;
      if (car.x === lead.lx && car.y === lead.ly) { car.x = lead.x; car.y = lead.y; car.z = lead.z; car.psi = lead.psi; }   // sonst inzwischen versetzt
    }
  }
  function frame(now) {
    if (precompile > 0 && --precompile === 0) { precompileAll(); last = performance.now(); now = last; }
    if (home.open && !precompile) {                  // Titelbild offen: nichts fahren, nichts zeichnen
      homePad(); updateSoundButton(); last = now;
      requestAnimationFrame(frame);
      return;
    }
    adaptResolution((now - last) / 1000);
    const fdt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    if (DS.app.hold) wheelPositions();           // für Prüfungen: Fahrt angehalten, Bild und Kamera laufen weiter
    else { readInput(now); simulate(fdt * (1 - 0.5 * slowEase())); }
    if (slowmo.t > 0) slowmo.t -= fdt;
    viewLead(true);
    songStep(fdt);
    updateSound(fdt);
    updateCarView(fdt);
    wreckStep(fdt);
    shieldStep(fdt);
    netStep(fdt);
    trainStep(now, fdt);
    watchStep(fdt);                                 // nach netStep: die Kamera folgt der Lage dieses Bilds
    updateCamera(fdt);
    applyShake(fdt);                                // Explosion in der Nähe: Kamera wackelt je nach Art
    updateHud(fdt);
    if (LIGHT_SHOW) updateLightShow(fdt);
    updateFog(fdt);
    DS.Trees.uTime.value = (now / 1000) % 3600;      // Wind in den Bäumen
    skyDome.position.copy(camera.position);
    horizon.visible = ui.cam === 'chase';           // von oben läge der Ring neben der Strecke
    const box = track.bbox, hx = (box.minX + box.maxX) / 2, hz = -(box.minY + box.maxY) / 2;
    horizon.position.set(hx + (camera.position.x - hx) * 0.8, 0, hz + (camera.position.z - hz) * 0.8);
    const dropScale = renderer.domElement.height * 0.5 * camera.projectionMatrix.elements[5];
    for (let k = 0; k < ALL_DROPS.length; k++) ALL_DROPS[k].mat.uniforms.uScale.value = dropScale;
    renderWater(fdt);
    renderMain(fdt);
    viewLead(false);
    requestAnimationFrame(frame);
  }

  buildPanel();
  resize();
  resetCar();
  requestAnimationFrame(frame);                      // verbunden wird erst nach der Wahl auf dem Titelbild (homePlay)

  // Für Tests in der Konsole
  DS.app = {
    collide: collideWalls, substep: substep, placeCar: placeCar,
    car: car, paramsBy: paramsBy, get track() { return track; }, setTrack: setTrack, input: input, ui: ui, setMode: setMode,
    getP: function () { return P; },
    setCar: setCar, susp: susp, fire: fireMissile, salvo: salvo, useItem: useItem, boomAt: boomAt, carBoom: carBoom, myWreck: myWreck, renderMain: renderMain, post: post, boomFx: boomFx, demoBooms: demoBooms, slowmo: slowmo, touch: touch, touchEnable: touchEnable, shield: shield, homing: homing, mineItem: mineItem, mines: mines, net: net, race: race, solo: solo, pickVote: pickVote, pickOpen: pickOpen, raceAbort: raceAbort, ranking: ranking, bump: bump, turbo: turbo, padLocked: padLocked, bigText: bigText, netConnect: netConnect, home: home, train: train, trainStep: trainStep, homePlay: homePlay, homeOpen: homeOpen, song: song, netStep: netStep, wreck: wreck, pads: function () { return pads; },
    getAmmo: function () { return ammo; }, setAmmo: function (n) { ammo = n; }, missiles: missiles, missileTargets: missileTargets, autoRes: autoRes, show: SHOW, rocks: function () { return { small: smallRocks, big: boulders }; }, renderWater: renderWater, sunDir: SUN_DIR, puddles: function () { return puddles; }, puddleAt: puddleAt, simulate: simulate, three: { scene: scene, camera: camera, renderer: renderer },
    reset: resetCar, applyPreset: applyPreset, renderer: renderer, hold: false
  };
})(window.DS = window.DS || {});
