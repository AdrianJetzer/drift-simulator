/* Drift-Simulator – Bahn auf dem Rundkurs: Gleis, zwei Tunnel, Bahnübergang auf der Abkürzung, Zug (Lok und drei Wagen).
 * Gebaut wird in den Achsen des Gleises (siehe toRail in track.js), liegt es von Süden nach Norden, wird die ganze Gruppe gedreht.
 * Alles aus einfachen Formen gerechnet, keine Dateien, frei erfunden, ohne Marken. Wo der Zug wann ist, sagt der Fahrplan in track.js
 * (track.trainAt), Zusammenstoss und Ton macht main.js.
 * Koordinaten hier: Physik (x nach rechts, y nach oben), in der Szene X = x, Z = −y. */
(function (DS) {
  'use strict';

  /* Sammelt Flächen mit Farbe je Ecke, damit ein ganzer Wagen ein einziges Netz ist */
  function collector() {
    const pos = [], nor = [], col = [], c = new THREE.Color();
    const api = {
      add: function (geo, color, m) {
        const g = geo.index ? geo.toNonIndexed() : geo;
        if (m) g.applyMatrix4(m);
        const p = g.attributes.position, n = g.attributes.normal;
        c.set(color);
        for (let k = 0; k < p.count; k++) { pos.push(p.getX(k), p.getY(k), p.getZ(k)); nor.push(n.getX(k), n.getY(k), n.getZ(k)); col.push(c.r, c.g, c.b); }
        g.dispose(); geo.dispose();
        return api;
      },
      box: function (x, y, z, w, h, d, color, rz) {
        const m = new THREE.Matrix4().makeRotationZ(rz || 0).setPosition(x, y, z);
        return api.add(new THREE.BoxGeometry(w, h, d), color, m);
      },
      wheel: function (x, y, z, r, w, color) {
        return api.add(new THREE.CylinderGeometry(r, r, w, 18), color, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(x, y, z));
      },
      mesh: function (mat) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        const m = new THREE.Mesh(g, mat);
        m.castShadow = true; m.receiveShadow = true;
        return m;
      }
    };
    return api;
  }

  const RED = 0xb3221c, CREAM = 0xeadfc6, DARK = 0x1d2024, STEEL = 0x53585f, ROOF = 0x8b9097, GLASS = 0x10161d, YELLOW = 0xf2b51d;

  /* Umriss in der Seitenansicht (x, y), quer ausgezogen */
  function side(points, width) {
    const s = new THREE.Shape(points.map(function (p) { return new THREE.Vector2(p[0], p[1]); }));
    return new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.1, bevelSegments: 2 }).translate(0, 0, -width / 2);
  }
  /* Umriss quer (z, y), der Länge nach ausgezogen */
  function hull(points, x0, x1) {
    const s = new THREE.Shape(points.map(function (p) { return new THREE.Vector2(p[0], p[1]); }));
    return new THREE.ExtrudeGeometry(s, { depth: x1 - x0, bevelEnabled: false }).rotateY(Math.PI / 2).translate(x0, 0, 0);
  }
  function bogie(b, x) {
    b.box(x, 0.62, 0, 3.6, 0.3, 2.1, DARK);
    [-1.15, 1.15].forEach(function (d) { [-0.78, 0.78].forEach(function (z) { b.wheel(x + d, 0.48, z, 0.46, 0.14, STEEL); }); });
    [-1.12, 1.12].forEach(function (z) { b.box(x, 0.66, z, 2.9, 0.34, 0.12, 0x2c3036); });
  }

  function loco() {                                    // 18 m lang, Spitze bei x = 0
    const b = collector(), L = 18;
    b.add(side([[-L + 0.2, 1.0], [-0.5, 1.0], [-0.15, 1.35], [-0.35, 2.25], [-1.75, 3.75], [-2.4, 4.0], [-L + 0.9, 4.0], [-L + 0.2, 3.3]], 2.7), RED);
    [-1, 1].forEach(function (z) {
      b.box(-L / 2 - 0.2, 1.75, z * 1.46, L - 1.4, 0.42, 0.04, CREAM);                // heller Streifen
      b.box(-L / 2 - 0.2, 1.47, z * 1.46, L - 1.4, 0.07, 0.04, YELLOW);
      b.box(-2.3, 3.0, z * 1.46, 1.3, 0.75, 0.04, GLASS);                             // Führerstand
      b.box(-4.1, 2.6, z * 1.46, 0.8, 1.9, 0.03, 0x8f1b16);                           // Türe
      for (let k = 0; k < 4; k++) {                                                    // Lüftungsgitter
        b.box(-6.6 - k * 2.4, 2.95, z * 1.46, 1.9, 0.95, 0.04, DARK);
        for (let q = 0; q < 4; q++) b.box(-6.6 - k * 2.4, 2.62 + q * 0.22, z * 1.485, 1.9, 0.05, 0.03, STEEL);
      }
    });
    b.box(-1.08, 3.02, 0, 1.55, 0.05, 2.25, GLASS, -0.82);                             // Frontscheibe
    b.box(-0.02, 1.62, 0, 0.2, 0.5, 2.5, CREAM, 0.0);
    b.box(-0.15, 0.62, 0, 0.35, 0.65, 2.5, YELLOW);                                     // Bahnräumer
    for (let k = -2; k <= 2; k++) b.box(0.04, 0.62, k * 0.52, 0.05, 0.6, 0.2, DARK, 0.0);
    b.box(-6, 4.12, 0, 2.6, 0.3, 1.7, ROOF); b.box(-10.5, 4.12, 0, 3.4, 0.3, 1.7, ROOF); b.box(-14.5, 4.18, 0, 1.2, 0.35, 0.9, DARK);
    b.box(-3.0, 4.2, 0.5, 0.7, 0.12, 0.14, YELLOW); b.box(-3.0, 4.2, -0.5, 0.7, 0.12, 0.14, YELLOW);   // Hörner
    b.box(-9, 0.85, 0, 5.4, 0.7, 2.2, DARK);                                            // Tank
    bogie(b, -3.8); bogie(b, -L + 3.6);
    return b;
  }
  function coach() {                                   // 20 m lang, vorderes Ende bei x = 0
    const b = collector(), L = 20;
    b.add(hull([[-1.42, 1.0], [1.42, 1.0], [1.45, 1.3], [1.45, 3.35], [1.2, 3.8], [0.6, 4.05], [0, 4.1], [-0.6, 4.05], [-1.2, 3.8], [-1.45, 3.35], [-1.45, 1.3]], -L + 0.3, -0.3), RED);
    b.add(hull([[-1.24, 3.8], [1.24, 3.8], [0.62, 4.1], [0, 4.15], [-0.62, 4.1]], -L + 0.25, -0.25), ROOF);
    [-1, 1].forEach(function (z) {
      b.box(-L / 2, 2.62, z * 1.46, L - 0.7, 1.15, 0.03, CREAM);
      b.box(-L / 2, 1.42, z * 1.46, L - 0.7, 0.07, 0.03, YELLOW);
      [-1.6, -L + 1.6].forEach(function (x) { b.box(x, 2.35, z * 1.475, 1.1, 2.15, 0.03, 0x8f1b16); b.box(x, 2.85, z * 1.49, 0.6, 0.8, 0.03, GLASS); });
    });
    [-0.28, -L + 0.28].forEach(function (x) { b.box(x, 2.2, 0, 0.12, 2.3, 1.2, DARK); });
    for (let k = 0; k < 3; k++) b.box(-5 - k * 5, 4.2, 0, 1.5, 0.18, 0.9, STEEL);
    b.box(-L / 2, 0.8, 0, 5, 0.5, 2.0, DARK);
    bogie(b, -3.2); bogie(b, -L + 3.2);
    return b;
  }

  /* world = Gruppe der Strecke, tex(farbe, stärke, grösse, flecken, seed) = noiseTexture aus main.js. Liefert { update(z, due, t, x) } */
  function build(track, world, tex) {
    const R = track.rail, cut = track.cut, y = R.y, g = new THREE.Group();
    world.add(g);
    if (R.vert) g.rotation.y = Math.PI / 2;
    const lam = function (o) { return new THREE.MeshLambertMaterial(o); };
    const crs = R.cross.slice().sort(function (a, b) { return a.X - b.X; });             // Übergänge von x0 nach x1

    // ---- Schotterbett, Schwellen, Schienen (am Übergang bündig im Boden)
    const parts = [];
    let from0 = R.x0 - 12;
    crs.forEach(function (c) { parts.push([from0, c.X - c.W - 0.6]); from0 = c.X + c.W + 0.6; });
    parts.push([from0, R.x1 + 12]);
    const bedMat = lam({ map: tex('#77716a', 0.5, 256, 40, 21) });
    bedMat.map.repeat.set(60, 1);
    const steel = new THREE.MeshStandardMaterial({ color: 0x9a9fa6, roughness: 0.35, metalness: 0.7 });
    parts.forEach(function (p) {
      const L = p[1] - p[0], s = new THREE.Shape([[-2.3, 0], [2.3, 0], [1.6, 0.2], [-1.6, 0.2]].map(function (q) { return new THREE.Vector2(q[0], q[1]); }));
      const bed = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false }).rotateY(Math.PI / 2).translate(p[0], 0.005, -y), bedMat);
      bed.receiveShadow = true; g.add(bed);
      [-0.78, 0.78].forEach(function (z) {
        const r = new THREE.Mesh(new THREE.BoxGeometry(L, 0.16, 0.09).translate((p[0] + p[1]) / 2, 0.36, -y + z), steel);
        r.receiveShadow = true; g.add(r);
      });
    });
    const spots = [];
    parts.forEach(function (p) { for (let x = p[0] + 0.4; x < p[1]; x += 0.75) spots.push(x); });
    const ties = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 0.14, 2.6), lam({ color: 0x4d3b2b }), spots.length), m4 = new THREE.Matrix4();
    spots.forEach(function (x, k) { ties.setMatrixAt(k, m4.makeTranslation(x, 0.24, -y)); });
    ties.receiveShadow = true; ties.frustumCulled = false; g.add(ties);

    // ---- Tunnel an beiden Enden: Hügel mit Portal. Darin wartet der Zug, bis er dran ist.
    const hill = lam({ map: tex('#4b7a3c', 0.2, 256, 60, 31) }), conc = lam({ color: 0x9b9a94 }), black = new THREE.MeshBasicMaterial({ color: 0x050607 });
    hill.map.repeat.set(10, 5);
    [[R.x0, -1], [R.x1, 1]].forEach(function (e) {
      const x = e[0], d = e[1];
      const h = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(54, 15, 30).translate(x + d * 60, -0.2, -y), hill);
      h.castShadow = true; h.receiveShadow = true; g.add(h);
      const box = function (dx, by, dz, w, hh, dd, mat) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, hh, dd), mat);
        b.position.set(x + d * dx, by, -y + dz); b.castShadow = mat !== black; b.receiveShadow = mat !== black; g.add(b);
      };
      box(6, 2.9, 3.4, 12, 5.8, 1.6, conc); box(6, 2.9, -3.4, 12, 5.8, 1.6, conc); box(6, 6.4, 0, 12, 1.6, 8.4, conc);
      box(0.4, 7.4, 0, 1.6, 0.6, 9.2, conc);
      box(5, 2.8, 0, 0.2, 5.6, 5.4, black);
    });

    // ---- Abkürzung: Fahrbahn, Randlinien, Leitplanken, Übergang mit Blinklicht
    const lamps = [], b = collector();
    const strip = function (p, q, w, h, color, y0) {                                     // liegender Balken von p nach q
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      b.add(new THREE.BoxGeometry(L + 0.03, h, w), color, new THREE.Matrix4().makeRotationY(Math.atan2(q[1] - p[1], q[0] - p[0])).setPosition((p[0] + q[0]) / 2, y0 + h / 2, -(p[1] + q[1]) / 2));
    };
    if (cut) {
      const n2 = { dist: 0, idx: 0, nx: 0, ny: 0 }, hw = track.width / 2, ox = -cut.uy, oy = cut.ux;
      const P = function (q, u) { return [cut.ax + cut.ux * q + ox * u, cut.ay + cut.uy * q + oy * u]; };
      // Abstand zur Strecke selbst, ohne Abkürzung
      const main = function (p) { let b = 1e9; for (let i = cut.iA - 40; i < cut.iB + 40; i++) { const dd = Math.hypot(p[0] - track.px[i], p[1] - track.py[i]); if (dd < b) b = dd; } return b; };
      const from = function (f, end, lim) {                                             // Weg, ab dem ein Punkt den Rand der Strecke verlässt
        let q = end ? cut.len : 0; const st = end ? -0.1 : 0.1;
        for (let k = 0; k < 400; k++) { q += st; if (main(P(q, f * cut.half(q))) > lim) break; }
        return q;
      };
      const K = 10, M = 40, pos = [], uv = [], grid = [];
      for (let k = 0; k <= K; k++) {
        const f = -1 + 2 * k / K, a = from(f, false, hw - 0.02), b = from(f, true, hw - 1.05), row = [];
        for (let m = 0; m <= M; m++) { const q = a + (b - a) * m / M; row.push(P(q, f * cut.half(q))); }
        grid.push(row);
      }
      const push = function (p) { pos.push(p[0], 0.046, -p[1]); uv.push(p[0] / 16, p[1] / 16); };
      for (let k = 0; k < K; k++) for (let m = 0; m < M; m++) {
        const a = grid[k][m], b = grid[k][m + 1], c = grid[k + 1][m + 1], d = grid[k + 1][m];
        [a, b, c, a, c, d].forEach(push);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals();
      const road = new THREE.Mesh(geo, lam({ map: tex('#5a5f66', 0.18, 256, 34, 9), side: THREE.DoubleSide }));
      road.receiveShadow = true; g.add(road);

      const T = 0.35, H = 0.8;
      [-1, 1].forEach(function (f) {
        const a = from(f, false, hw), e = from(f, true, hw);
        let q = a, k = 0;
        while (q < e - 0.01) {
          const r = Math.min(e, q + 1.5), hq = cut.half(q), hr = cut.half(r);
          strip(P(q, f * (hq - 0.42)), P(r, f * (hr - 0.42)), 0.24, 0.01, 0xe9e9e4, 0.045);
          if (r < cut.railQ - 3 || q > cut.railQ + 3) strip(P(q, f * (hq + T / 2)), P(r, f * (hr + T / 2)), T, H, k % 4 < 2 ? 0xd2d6dd : 0xc42a20, 0);
          q = r; k++;
        }
      });
    }
    // ---- Bahnübergänge
    crs.forEach(function (c, n) {
      const cx = c.X, P = function (d, u) { return [cx + u, y + d]; };                    // d = quer zum Gleis, u = entlang
      // Zebra-Balken vor dem Gleis
      [-1, 1].forEach(function (f) { [-1, 1].forEach(function (s) { for (let z = 0.6; z < c.W - 0.6; z += 1.5) strip(P(s * 4.2, f * z), P(s * 4.2, f * (z + 0.8)), 0.6, 0.012, 0xf4f4ee, 0.045); }); });
      // Bohlen und bündige Schienen
      const x0 = cx - c.W - 0.6, x1 = cx + c.W + 0.6;
      b.box(cx, 0.03, -y, x1 - x0, 0.05, 3.4, 0x3a3029);
      for (let k = 0; k < 9; k++) b.box(cx, 0.058, -y - 1.6 + k * 0.4, x1 - x0, 0.008, 0.05, 0x1f1a16);
      [-0.78, 0.78].forEach(function (z) { b.box(cx, 0.045, -y + z, x1 - x0, 0.06, 0.09, 0xa9aeb5); });
      // Andreaskreuz mit zwei roten Lampen, an allen vier Ecken
      [-1, 1].forEach(function (s) { [-1, 1].forEach(function (f) {
        const p = P(s * 5, f * (c.W + 1.5)), z = -p[1], zf = z - s * 0.12;            // Vorderseite schaut dem entgegen, der auf das Gleis zufährt
        b.box(p[0], 1.9, z, 0.16, 3.8, 0.16, 0xd9dade);
        b.box(p[0], 3.7, zf, 1.9, 0.26, 0.06, 0xf2f2ee, 0.7); b.box(p[0], 3.7, zf, 1.9, 0.26, 0.06, 0xf2f2ee, -0.7);
        b.box(p[0], 3.7, zf - s * 0.035, 0.7, 0.1, 0.02, 0xc42a20, 0.7); b.box(p[0], 3.7, zf - s * 0.035, 0.7, 0.1, 0.02, 0xc42a20, -0.7);
        b.box(p[0], 2.55, zf, 1.5, 0.62, 0.12, 0x15171a);
        [-0.42, 0.42].forEach(function (dx, k) { [-0.09, 0.09].forEach(function (dz) { lamps.push({ x: p[0] + dx, y: 2.55, z: zf + dz, k: 2 * n + k }); }); });
      }); });
    });
    const glows = [], mats = [];
    if (crs.length) {
      g.add(b.mesh(lam({ vertexColors: true })));
      const cv = document.createElement('canvas'); cv.width = cv.height = 64;
      const c2 = cv.getContext('2d'), gr = c2.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,90,60,1)'); gr.addColorStop(0.25, 'rgba(255,40,20,0.6)'); gr.addColorStop(1, 'rgba(255,0,0,0)');
      c2.fillStyle = gr; c2.fillRect(0, 0, 64, 64);
      const glowTex = new THREE.CanvasTexture(cv);
      for (let k = 0; k < 2 * crs.length; k++) {                                           // je Übergang zwei Lampen im Wechsel
        mats.push(new THREE.MeshBasicMaterial({ color: 0x3a0a08 }));
        glows.push(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
      }
      lamps.forEach(function (q) {
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10).scale(1, 1, 0.45), mats[q.k]); l.position.set(q.x, q.y, q.z); g.add(l);
        const s = new THREE.Sprite(glows[q.k]); s.position.set(q.x, q.y, q.z); s.scale.set(3.2, 3.2, 1); s.layers.set(1); g.add(s);
      });
    }

    // ---- Zug: Spitze der Lok bei x = 0 der Gruppe, fährt nach +x
    const train = new THREE.Group(), paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.15, envMapIntensity: 0.7 });
    const lok = loco().mesh(paint), CARS = [-19.2, -39.8, -60.4], wagon = coach().mesh(paint);   // vorderes Ende der Wagen, Zuglänge steht in TRAIN.len
    train.add(lok);
    CARS.forEach(function (x, k) {
      const w = k ? new THREE.Mesh(wagon.geometry, paint) : wagon;
      w.castShadow = w.receiveShadow = true; w.position.x = x; train.add(w);
    });
    const lit = new THREE.MeshBasicMaterial({ color: 0xffd58a }), panes = [];             // beleuchtete Fenster
    CARS.forEach(function (x) { for (let k = 0; k < 8; k++) [-1.48, 1.48].forEach(function (z) { panes.push([x - 3.6 - k * 1.83, z]); }); });
    const win = new THREE.InstancedMesh(new THREE.BoxGeometry(1.35, 0.8, 0.03), lit, panes.length);
    panes.forEach(function (p, k) { win.setMatrixAt(k, m4.makeTranslation(p[0], 2.65, p[1])); });
    win.frustumCulled = false; train.add(win);
    const head = new THREE.MeshBasicMaterial({ color: 0xfff6d8 });
    [[0.1, 1.62, 0.85], [0.1, 1.62, -0.85], [-1.55, 3.72, 0]].forEach(function (p) { const h = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), head); h.position.set(p[0], p[1], p[2]); train.add(h); });
    const link = lam({ color: DARK });
    [-18.6, -39.5, -60.1].forEach(function (x) { const l = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.2, 1.1), link); l.position.set(x, 2.1, 0); train.add(l); });
    train.position.set(R.x0 - 8, 0.44, -y);
    g.add(train);

    return {
      group: g, train: train,
      /* z = Lage vom Fahrplan, warn(c) = Blinkt es am Übergang c (aus rail.cross)?, t = Uhr (s) */
      update: function (z, warn, t) {
        train.position.x = z.x;                         // steht er, wartet er unsichtbar im Tunnel
        train.position.y = 0.44 + (z.on ? 0.012 * Math.sin(t * 31) : 0);
        train.rotation.y = z.dir > 0 ? 0 : Math.PI;
        crs.forEach(function (c, n) {
          const a = warn(c) ? (Math.floor(t * 2.6) % 2) : -1;
          for (let k = 0; k < 2; k++) { mats[2 * n + k].color.setHex(a === k ? 0xff3a20 : 0x3a0a08); glows[2 * n + k].opacity = a === k ? 0.95 : 0; }
        });
      }
    };
  }

  DS.Train = { build: build };
})(window.DS = window.DS || {});
