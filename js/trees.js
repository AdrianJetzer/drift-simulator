/* Drift-Simulator – Bäume: Laubbaum, Birke, Tanne und Busch, alles beim Laden gerechnet (keine Dateien).
 *
 * Jede Art ist ein einziges Netz aus Stamm, Ästen, dunklem Kern und vielen Blattflächen mit ausgestanzten Blättern.
 * Alle Bäume einer Art sind ein InstancedMesh, also ein Zeichenaufruf je Art. Die Normalen der Blattflächen zeigen
 * aus der Krone heraus, darum wirkt sie rund und weich beleuchtet statt wie aus Pappe. */
(function (DS) {
  'use strict';
  const THREE = window.THREE;
  const uTime = { value: 0 }, uSunDir = { value: new THREE.Vector3(0, 1, 0) };
  let atlas = null;

  /* Bild: links ein Blattbüschel, in der Mitte ein Tannenzweig, rechts eine deckende weisse Fläche für Holz und Kern */
  function makeAtlas(rng) {
    const S = 256, W = S * 4, c = document.createElement('canvas'); c.width = W; c.height = S;
    const g = c.getContext('2d'), r = rng(9001);
    const leaf = function (x, y, a, l, w, v) {
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = 'rgb(' + v + ',' + v + ',' + Math.round(v * 0.86) + ')';
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * 0.45, -w, l, 0); g.quadraticCurveTo(l * 0.45, w, 0, 0); g.fill();
      g.restore();
    };
    for (let i = 0; i < 230; i++) {                                  // aussen locker, innen dicht, hinten dunkel
      const a = r() * 6.283, d = Math.pow(r(), 0.62) * S * 0.39;
      leaf(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, a + (r() - 0.5) * 2.2, 17 + r() * 13, 6 + r() * 3.5, Math.round(120 + 130 * (i / 230) * (0.75 + 0.25 * r())));
    }
    // Tannenzweig: Ansatz unten, Spitze oben, Seitenzweige mit Nadeln
    const ox = S * 1.5;
    const needles = function (x0, y0, x1, y1, len) {
      const n = Math.max(4, Math.round(Math.hypot(x1 - x0, y1 - y0) / 2.6)), a = Math.atan2(y1 - y0, x1 - x0);
      g.lineWidth = 2.4;
      for (let i = 0; i <= n; i++) {
        const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
        for (let s = -1; s <= 1; s += 2) {
          const v = Math.round(125 + 125 * r()), b = a + s * (0.75 + 0.3 * r()), l = len * (1 - 0.45 * t);
          g.strokeStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l); g.stroke();
        }
      }
    };
    for (let i = 0; i < 11; i++) {
      const y = S * (0.95 - i * 0.078), l = S * 0.44 * (1 - i / 12.5);
      for (let s = -1; s <= 1; s += 2) needles(ox, y, ox + s * l * (0.85 + 0.15 * r()), y - l * 0.62, 13);
    }
    needles(ox, S * 0.98, ox, S * 0.03, 15);
    g.fillStyle = '#fff'; g.fillRect(S * 2 + 8, 0, S * 2 - 8, S);
    // Durchsichtige Stellen einfärben, sonst bekommen die Blätter in der Ferne dunkle Ränder
    const im = g.getImageData(0, 0, W, S), d = new Uint8Array(im.data.length);
    for (let i = 0; i < d.length; i += 4) {
      const a = im.data[i + 3];
      for (let k = 0; k < 3; k++) d[i + k] = a > 40 ? im.data[i + k] : 165;
      d[i + 3] = a;
    }
    const t = new THREE.DataTexture(d, W, S, THREE.RGBAFormat);
    t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  }
  const UV_LEAF = [0.004, 0.246], UV_FIR = [0.254, 0.496], UV_SOLID = [0.75, 0.5];

  /* Sammelt Dreiecke. leaf = 1: Blatt (Gegenlicht, Wind), 0: Holz */
  function builder() {
    const P = [], N = [], U = [], C = [], L = [], I = [];
    const v = function (p, n, u, w, c, l) { P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); U.push(u, w); C.push(c[0], c[1], c[2]); L.push(l); return P.length / 3 - 1; };
    return {
      v: v, I: I,
      tube: function (a, b, ra, rb, n, col) {                         // Stamm oder Ast
        const ax = b.clone().sub(a).normalize(), s = new THREE.Vector3(Math.abs(ax.y) > 0.9 ? 1 : 0, Math.abs(ax.y) > 0.9 ? 0 : 1, 0).cross(ax).normalize(), t = ax.clone().cross(s);
        const base = P.length / 3;
        for (let i = 0; i <= n; i++) {
          const w = i / n * 6.2832, d = s.clone().multiplyScalar(Math.cos(w)).addScaledVector(t, Math.sin(w));
          v(a.clone().addScaledVector(d, ra), d, UV_SOLID[0], UV_SOLID[1], col(0, i), 0);
          v(b.clone().addScaledVector(d, rb), d, UV_SOLID[0], UV_SOLID[1], col(1, i), 0);
        }
        for (let i = 0; i < n; i++) { const k = base + i * 2; I.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
      },
      blob: function (c, rx, ry, col) {                               // dunkler Kern, damit man nicht durch die Krone sieht
        const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const n = new THREE.Vector3().fromBufferAttribute(p, i);
          I.push(v(new THREE.Vector3(c.x + n.x * rx, c.y + n.y * ry, c.z + n.z * rx), n, UV_SOLID[0], UV_SOLID[1], col, 0.35));
        }
        g.dispose();
      },
      geometry: function () {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
        g.setAttribute('leaf', new THREE.Float32BufferAttribute(L, 1)); g.setIndex(I);
        return g;
      }
    };
  }
  const V = function (x, y, z) { return new THREE.Vector3(x, y, z); };

  /* Laubkrone aus Ballen: blobs = [[x, y, z, Radius], …], n Blattflächen je Ballen */
  function crown(b, r, blobs, n, size, col, core) {
    let lo = 1e9, hi = -1e9; const mid = V(0, 0, 0);
    blobs.forEach(function (q) { lo = Math.min(lo, q[1] - q[3]); hi = Math.max(hi, q[1] + q[3]); mid.add(V(q[0], q[1], q[2])); });
    mid.multiplyScalar(1 / blobs.length); mid.y -= (hi - lo) * 0.12;
    blobs.forEach(function (q) {
      const c = V(q[0], q[1], q[2]), R = q[3];
      const cr = core || 1;
      b.blob(c, R * 0.72 * cr, R * 0.64 * cr, [col[0] * 0.2, col[1] * 0.2, col[2] * 0.2]);
      for (let i = 0; i < n; i++) {
        // gleichmässig auf der Kugel verteilt (goldener Winkel) mit etwas Zufall
        const y = 1 - 2 * (i + 0.5) / n, a = i * 2.39996 + r() * 0.7, h = Math.sqrt(1 - y * y);
        const d = V(Math.cos(a) * h, y, Math.sin(a) * h), p = c.clone().addScaledVector(d, R * (0.72 + 0.2 * r()));
        const face = d.clone().add(V(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.1)).normalize();
        const s = V(0, 1, 0).cross(face); if (s.lengthSq() < 0.01) s.set(1, 0, 0); s.normalize();
        const t = face.clone().cross(s), w = r() * 6.283, sz = size * (0.8 + 0.45 * r()) * 0.5;
        const e1 = s.clone().multiplyScalar(Math.cos(w)).addScaledVector(t, Math.sin(w)).multiplyScalar(sz);
        const e2 = s.clone().multiplyScalar(-Math.sin(w)).addScaledVector(t, Math.cos(w)).multiplyScalar(sz);
        const k = [];
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (e) {
          const o = p.clone().addScaledVector(e1, e[0]).addScaledVector(e2, e[1]);
          const nn = o.clone().sub(mid).normalize().multiplyScalar(0.7).addScaledVector(d, 0.5).add(V(0, 0.15, 0)).normalize();
          const ao = 0.5 + 0.5 * Math.min(1, Math.max(0, (o.y - lo) / (hi - lo) * 1.15)), j = 0.9 + 0.2 * r();
          k.push(b.v(o, nn, UV_LEAF[e[0] < 0 ? 0 : 1], e[1] < 0 ? 0.01 : 0.99, [col[0] * ao * j, col[1] * ao * j, col[2] * ao * j], 1));
        });
        b.I.push(k[0], k[1], k[2], k[0], k[2], k[3]);
      }
    });
  }

  const KINDS = {
    laub: function (r) {
      const b = builder(), bark = function (t, i) { const s = 0.85 + 0.3 * ((i * 7) % 3) / 2; return [0.115 * s, 0.075 * s, 0.05 * s]; };
      const top = V(0.12, 3.6, 0.05);
      b.tube(V(0, -0.3, 0), V(0.03, 0.7, 0), 0.5, 0.31, 9, bark); b.tube(V(0.03, 0.7, 0), top, 0.31, 0.21, 9, bark);
      const blobs = [[0.1, 7.3, 0, 1.75], [1.75, 5.5, 0.4, 1.6], [-1.55, 5.7, 0.9, 1.65], [0.3, 5.3, -1.8, 1.55], [-0.6, 4.6, 1.75, 1.3], [-1.6, 4.7, -1.15, 1.35], [1.5, 6.5, -0.9, 1.35]];
      blobs.forEach(function (q) { b.tube(V(0.08, 2.5, 0.03), V(q[0] * 0.8, q[1] - 0.3, q[2] * 0.8), 0.14, 0.05, 5, bark); });
      crown(b, r, blobs, 17, 2.0, [0.17, 0.30, 0.055]);
      return b.geometry();
    },
    birke: function (r) {
      const b = builder(), N = 34;                                    // weisse Rinde mit kurzen dunklen Querflecken
      let dark = -1;
      const bark = function (t, i) { return dark >= 0 && (i % 7 === dark || (i + 1) % 7 === dark) ? [0.05, 0.045, 0.04] : [0.62, 0.60, 0.55]; };
      let a = V(0, -0.3, 0);
      for (let k = 1; k <= N; k++) {
        const y = 7.6 * (k - (k % 2 ? 0.45 : 0)) / N, q = V(Math.sin(y * 0.65) * 0.13, y, Math.cos(y * 0.8) * 0.1 - 0.1);
        dark = k % 2 && r() < 0.75 ? Math.floor(r() * 7) : -1;
        b.tube(a, q, 0.2 - 0.0045 * (k - 1), 0.2 - 0.0045 * k, 7, bark); a = q;
      }
      const blobs = [[0, 8.6, 0, 0.95], [0.5, 7.4, 0.35, 1.1], [-0.55, 6.9, -0.3, 1.1], [0.35, 5.9, -0.75, 1.0], [-0.65, 5.5, 0.65, 1.05], [0.85, 5.0, 0.45, 0.9], [-0.3, 4.3, -0.7, 0.8]];
      crown(b, r, blobs, 14, 1.5, [0.27, 0.37, 0.07]);
      return b.geometry();
    },
    tanne: function (r) {
      const b = builder(), H = 10.5, bark = function () { return [0.10, 0.065, 0.045]; }, col = [0.065, 0.155, 0.065];
      b.tube(V(0, -0.3, 0), V(0, H * 0.96, 0), 0.3, 0.03, 7, bark);
      b.tube(V(0, 1.5, 0), V(0, H * 0.93, 0), 0.62, 0.03, 9, function () { return [0.010, 0.022, 0.011]; });     // dunkler Kern
      const T = 20;
      for (let k = 0; k < T; k++) {
        const f = k / (T - 1), y = 1.35 + (H - 1.75) * Math.pow(f, 0.92), len = 2.7 * Math.pow(1 - f, 0.9) + 0.5, n = Math.round(9 - 4 * f);
        for (let i = 0; i < n; i++) {
          const a = (i + (k % 2) * 0.5 + (r() - 0.5) * 0.5) / n * 6.283 + k * 0.7, l = len * (0.8 + 0.35 * r()), roll = (r() - 0.5) * 1.3;
          const o = V(Math.cos(a), 0, Math.sin(a)), s = V(-Math.sin(a), 0, Math.cos(a)), up = V(0, 1, 0);
          const side = s.clone().multiplyScalar(Math.cos(roll)).addScaledVector(up, Math.sin(roll)), w = l * 0.46;
          // Zweig in drei Reihen: erst hinaus, dann hängend, Spitze wieder leicht angehoben
          const rows = [[0, 0.16], [0.55, -0.2], [1, -0.5]].map(function (q) {
            const c = V(0, y, 0).addScaledVector(o, q[0] * l).addScaledVector(up, q[1] * l * (1 - 0.6 * f));
            const sh = 0.42 + 0.75 * q[0], j = 0.88 + 0.24 * r(), cc = [col[0] * sh * j, col[1] * sh * j, col[2] * sh * j];
            const nn = o.clone().multiplyScalar(0.75).add(V(0, 0.6, 0));
            return [-1, 1].map(function (e) {
              return b.v(c.clone().addScaledVector(side, e * w), nn.clone().addScaledVector(s, e * 0.35).normalize(), UV_FIR[e < 0 ? 0 : 1], 0.985 - 0.97 * q[0], cc, 0.25 + 0.6 * q[0]);
            });
          });
          for (let q = 0; q < 2; q++) b.I.push(rows[q][0], rows[q][1], rows[q + 1][1], rows[q][0], rows[q + 1][1], rows[q + 1][0]);
        }
      }
      return b.geometry();
    },
    busch: function (r) {
      const b = builder();
      crown(b, r, [[0, 0.75, 0, 0.95], [0.85, 0.55, 0.25, 0.75], [-0.7, 0.5, 0.5, 0.75], [-0.1, 0.5, -0.8, 0.7]], 17, 1.15, [0.14, 0.25, 0.05], 0.8);
      return b.geometry();
    }
  };

  function makeMaterial() {
    const m = new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide });
    m.onBeforeCompile = function (s) {
      s.uniforms.uTime = uTime; s.uniforms.uSunDir = uSunDir;
      s.vertexShader = 'attribute float leaf;\nvarying float vLeaf;\nuniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', [
        '#include <begin_vertex>', 'vLeaf = leaf;',
        '#ifdef USE_INSTANCING',                                      // Wind: die Krone wiegt, die Blätter zittern
        '  float ph = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17, hh = position.y * position.y * 0.0016;',
        '  transformed.x += (sin(uTime * 1.1 + ph) + 0.4 * sin(uTime * 2.7 + ph * 2.0)) * hh;',
        '  transformed.z += sin(uTime * 0.9 + ph * 1.4) * hh * 0.7;',
        '  transformed += normal * sin(uTime * 4.0 + position.x * 3.0 + position.y * 2.3 + ph) * 0.028 * leaf;',
        '#endif'].join('\n'));
      s.fragmentShader = 'varying float vLeaf;\nuniform vec3 uSunDir;\n' + s.fragmentShader
        // in der Ferne mittelt die Textur die Lücken weg, ohne Ausgleich würden die Bäume dort kahl
        .replace('#include <alphatest_fragment>', 'vec2 tx = vMapUv * vec2(1024.0, 256.0); vec2 dx = dFdx(tx), dy = dFdy(tx);\n' +
          'diffuseColor.a *= 1.0 + 0.28 * max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));\n#include <alphatest_fragment>')
        // Blattflächen von beiden Seiten gleich beleuchten
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
        // Abendsonne scheint durch die Blätter
        .replace('#include <opaque_fragment>', 'float thru = pow(max(0.0, dot(-normalize(vViewPosition), normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz))), 3.0);\n' +
          'outgoingLight += diffuseColor.rgb * vec3(1.0, 0.74, 0.36) * vLeaf * (0.12 + 1.5 * thru);\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = function () { return 'ds-tree'; };
    return m;
  }

  DS.Trees = {
    uTime: uTime,
    /* spots: [[x, y, Grösse, Zufall, Art], …] in Streckenkoordinaten. Liefert eine Gruppe mit einem Netz je Art */
    build: function (spots, rng, sunDir) {
      if (!atlas) atlas = makeAtlas(rng);
      uSunDir.value.copy(sunDir);
      const group = new THREE.Group(), mat = makeMaterial();
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
      Object.keys(KINDS).forEach(function (kind, n) {
        const list = spots.filter(function (s) { return s[4] === kind; });
        if (!list.length) return;
        const mesh = new THREE.InstancedMesh(KINDS[kind](rng(500 + n)), mat, list.length), r = rng(77 + n);
        list.forEach(function (t, i) {
          q.setFromEuler(e.set((r() - 0.5) * 0.07, t[3] * 6.283, (r() - 0.5) * 0.07));
          m.compose(V(t[0], 0, -t[1]), q, V(t[2] * (0.92 + 0.16 * r()), t[2] * (0.92 + 0.2 * r()), t[2] * (0.92 + 0.16 * r())));
          mesh.setMatrixAt(i, m);
          const warm = r(), l = 0.82 + 0.36 * r();                    // jeder Baum etwas anders im Ton
          mesh.setColorAt(i, col.setRGB(l * (0.88 + 0.42 * warm * (kind === 'tanne' ? 0.4 : 1)), l, l * (0.95 - 0.15 * warm)));
        });
        mesh.castShadow = kind !== 'busch';                          // spart Dreiecke, am Boden sieht man es kaum
        group.add(mesh);
      });
      return group;
    }
  };
})(window.DS = window.DS || {});
