/* Drift-Simulator – Horizont: Alpen mit Schnee, bewaldete Hügel und eine Stadt, beim Laden gerechnet (keine Dateien).
 *
 * Ein Ring rund um das Gelände, 640 bis 1160 m weit weg, gemeinsam für alle Strecken. Licht und Dunst sind fest eingerechnet
 * (Abendsonne), darum kostet er nur drei Zeichenaufrufe. Er wandert zum grössten Teil mit der Kamera mit, sonst
 * stünden die Berge am Rand grosser Strecken plötzlich nah. Winkel: 0 = Osten, negativ = Norden (three.js, Z = −y). */
(function (DS) {
  'use strict';
  const THREE = window.THREE;
  const ALPS = -1.2, CITY = 0.36;                                     // Richtungen
  const wrap = function (x) { return Math.atan2(Math.sin(x), Math.cos(x)); };
  const ss = function (a, b, x) { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const mix = function (p, q, t) { return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]; };
  const hash = function (x, y) { let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
  const noise = function (x, y) {
    const i = Math.floor(x), j = Math.floor(y), u = ss(0, 1, x - i), v = ss(0, 1, y - j);
    return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
  };
  const fbm = function (x, y, o) { let s = 0, w = 0.5; for (let k = 0; k < o; k++) { s += w * noise(x, y); x = x * 2.03 + 17; y = y * 2.03 + 5; w *= 0.5; } return s; };
  const ridge = function (x, y, o) {                                  // scharfe Grate
    let s = 0, w = 0.55, p = 1;
    for (let k = 0; k < o; k++) { let n = 1 - Math.abs(2 * noise(x, y) - 1); n *= n; s += w * n * p; p = n; x = x * 2.07 + 11; y = y * 2.07 + 3; w *= 0.5; }
    return s;
  };

  /* kind: 0 Fels und Schnee, 1 Hügel (tex = Anteil Wald), ab 2 Hochhaus mit Fenstern (Zahl = Zufall je Haus) */
  function material() {
    return new THREE.ShaderMaterial({
      side: THREE.DoubleSide, fog: false,
      vertexShader: ['attribute vec3 col; attribute float haze, kind, tex;', 'varying vec3 vCol, vP; varying float vHaze, vKind, vTex; varying vec2 vU;',
        'void main() { vCol = col; vHaze = haze; vKind = kind; vTex = tex; vU = uv; vP = position;', '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'].join('\n'),
      fragmentShader: ['varying vec3 vCol, vP; varying float vHaze, vKind, vTex; varying vec2 vU;',
        'float r(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }',
        'float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(r(i), r(i + vec2(1, 0)), f.x), mix(r(i + vec2(0, 1)), r(i + vec2(1, 1)), f.x), f.y); }',
        'void main() {', '  vec3 c = vCol;',
        '  if (vKind > 1.5) {',
        '    vec2 g = floor(vU), f = fract(vU); float far = clamp(max(fwidth(vU.x), fwidth(vU.y)) * 1.1 - 0.45, 0.0, 1.0);',   // zu klein für das Bild: Mittelwert statt Flimmern
        '    float on = step(0.66, r(g + floor(vKind) * 7.0)) * step(0.2, f.x) * step(f.x, 0.8) * step(0.25, f.y) * step(f.y, 0.8);',
        '    c = mix(c, vec3(1.0, 0.62, 0.26), mix(on * 0.9, 0.07, far));',
        '  } else if (vKind > 0.5) {',                               // Baumkronen im Wald
        '    float a = atan(vP.z, vP.x) * 850.0; float t = n2(vec2(a, vP.y * 1.3 + length(vP.xz) * 0.25) * 0.24);',
        '    c *= mix(1.0, 0.45 + 1.1 * t, vTex);',
        '  } else {', '    float a = atan(vP.z, vP.x) * 1000.0; c *= 0.84 + 0.32 * n2(vec2(a * 0.22 + vP.y * 0.1, vP.y * 0.13)); }',
        '  c = mix(c, vec3(0.815, 0.57, 0.36), vHaze);', '  gl_FragColor = vec4(c, 1.0);',
        '  #include <tonemapping_fragment>', '  #include <colorspace_fragment>', '}'].join('\n')
    });
  }

  function mesh(d, mat) {
    const g = new THREE.BufferGeometry(), set = function (n, a, k) { g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); };
    set('position', d.P, 3); set('col', d.C, 3); set('haze', d.H, 1); set('kind', d.K, 1); set('tex', d.T, 1); set('uv', d.U, 2);
    if (d.I) g.setIndex(d.I);
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m;
  }

  /* Geländering: height(x, z, t, Winkel) mit t = 0 innen … 1 aussen, color(y, Normale, x, z) -> [Farbe, tex] */
  function land(o, sun, mat) {
    const d = { P: [], C: [], H: [], K: [], T: [], U: [], I: [] }, E = 2.5, n = new THREE.Vector3(), as = Math.atan2(sun.z, sun.x);
    const q = function (x, z) {
      const r = Math.hypot(x, z), b = Math.atan2(z, x);
      return o.height(x, z, (r - o.r0) / (o.r1 - o.r0), b) * (1 - 0.6 * Math.exp(-Math.pow(wrap(b - as) / 0.45, 2)));   // die Sonne bleibt frei
    };
    for (let j = 0; j <= o.nr; j++) for (let i = 0; i <= o.na; i++) {
      const b = i / o.na * 2 * Math.PI, r = o.r0 + (o.r1 - o.r0) * j / o.nr, x = Math.cos(b) * r, z = Math.sin(b) * r, y = q(x, z);
      n.set(-(q(x + E, z) - y) / E, 1, -(q(x, z + E) - y) / E).normalize();
      const L = Math.max(0, n.dot(sun)), c = o.color(y, n, x, z);
      d.P.push(x, y - 1.5, z); d.C.push(c[0][0] * (0.42 + 1.75 * L), c[0][1] * (0.46 + 1.25 * L), c[0][2] * (0.62 + 0.75 * L));
      d.H.push(o.haze[0] + (o.haze[1] - o.haze[0]) * ss(0, o.haze[2], y)); d.K.push(o.kind); d.T.push(c[1]); d.U.push(0, 0);
    }
    for (let j = 0; j < o.nr; j++) for (let i = 0; i < o.na; i++) {
      const k = j * (o.na + 1) + i;
      // wo der Ring flach unter der Wiese liegt, braucht es keine Dreiecke
      if (d.P[k * 3 + 1] < -1 && d.P[(k + o.na + 1) * 3 + 1] < -1 && d.P[k * 3 + 4] < -1 && d.P[(k + o.na + 2) * 3 + 1] < -1) continue;
      d.I.push(k, k + 1, k + o.na + 1, k + 1, k + o.na + 2, k + o.na + 1);
    }
    return mesh(d, mat);
  }

  function city(sun, mat) {
    const d = { P: [], C: [], H: [], K: [], T: [], U: [] };
    let k = 0; const rn = function () { return hash(k++, 991); };
    for (let i = 0; i < 190; i++) {
      const g = (rn() + rn() + rn()) / 1.5 - 1, b = CITY + g * 0.32, r = 830 + 230 * rn(), x = Math.cos(b) * r, z = Math.sin(b) * r;
      const w = 12 + 15 * rn(), l = 12 + 15 * rn(), big = Math.exp(-Math.pow(g / 0.34, 2)), a = rn() * 1.57, cs = Math.cos(a), sn = Math.sin(a);
      const h = 16 + 24 * rn() + big * 100 * Math.pow(rn(), 1.6) + (rn() < 0.05 ? 42 * big : 0), id = 2 + Math.floor(rn() * 90);
      const s = 0.8 + 0.5 * rn(), base = [0.036 * s, 0.043 * s, 0.066 * s];               // einheitliches Blaugrau, nur heller und dunkler
      const parts = h > 88 && rn() < 0.6 ? [[1, 0, h * 0.8, 1], [0.66, h * 0.8, h, 1], [0.06, h, h * 1.2, 0]] : [[1, 0, h, 1]];
      parts.forEach(function (q) {
        [[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(function (n) {
          const hw = w * q[0] / 2, hl = l * q[0] / 2, len = n[0] ? l * q[0] : w * q[0];
          const L = Math.max(0, (n[0] * cs - n[1] * sn) * sun.x + (n[0] * sn + n[1] * cs) * sun.z);
          const pt = function (e, y) {
            const lx = n[0] ? n[0] * hw : e * hw, lz = n[0] ? e * hl : n[1] * hl;
            d.P.push(x + lx * cs - lz * sn, y - 1.5, z + lx * sn + lz * cs); d.C.push(base[0] * (0.7 + 2.9 * L), base[1] * (0.7 + 1.9 * L), base[2] * (0.75 + 1.0 * L));
            d.H.push(0.34 - 0.24 * ss(0, 60, y)); d.K.push(q[3] ? id : 0); d.T.push(0); d.U.push((e + 1) / 2 * Math.round(len / 4), y / 4.6);
          };
          pt(-1, q[1]); pt(1, q[1]); pt(1, q[2]); pt(-1, q[1]); pt(1, q[2]); pt(-1, q[2]);
        });
      });
    }
    return mesh(d, mat);
  }

  DS.Horizon = {
    /* light = true: gröberes Netz für Handys */
    build: function (sun, light) {
      const group = new THREE.Group(), mat = material(), f = light ? 0.6 : 1;
      group.add(land({
        r0: 820, r1: 1160, na: Math.round(1100 * f), nr: Math.round(32 * f), kind: 0, haze: [0.48, 0.10, 115],
        height: function (x, z, t, b) {
          const e = ss(1.85, 0.95, Math.abs(wrap(b - ALPS)));
          return e < 0.001 ? 0 : ss(0, 0.3, t) * ss(0, 0.75, t) * (26 + 285 * ridge(x * 0.0033 + 3, z * 0.0033, 6)) * e;
        },
        color: function (y, n, x, z) {
          const snow = ss(80, 122, y + 60 * (fbm(x * 0.03, z * 0.03, 3) - 0.45)) * ss(0.36, 0.52, n.y);
          return [mix(mix([0.03, 0.06, 0.03], [0.105, 0.097, 0.11], ss(28, 66, y)), [0.50, 0.48, 0.54], snow), 0];
        }
      }, sun, mat));
      group.add(city(sun, mat));
      group.add(land({
        r0: 640, r1: 1000, na: Math.round(900 * f), nr: Math.round(26 * f), kind: 1, haze: [0.36, 0.09, 55],
        height: function (x, z, t, b) {
          const s = 0.42 + 0.5 * ss(0.8, 1.8, Math.abs(wrap(b - 0.1))) * ss(1.2, 2.2, Math.abs(wrap(b - ALPS)));       // im Süden höher, vor Stadt und Alpen flach
          return ss(0, 0.3, t) * (4 + 210 * s * Math.pow(fbm(x * 0.0042, z * 0.0042, 4), 1.25) * (0.3 + 0.7 * t));
        },
        color: function (y, n, x, z) {
          const w = ss(0.45, 0.47, fbm(x * 0.013 + 9, z * 0.013, 4));
          return [mix([0.125, 0.165, 0.045], [0.012, 0.030, 0.012], w), w];
        }
      }, sun, mat));
      return group;
    }
  };
})(window.DS = window.DS || {});
