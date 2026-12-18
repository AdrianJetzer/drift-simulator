/* Drift-Simulator – Automodelle: drei Rally-Autos, aus einfachen Körpern gebaut, ohne Modelldateien.
 * Achsen: x nach vorn, y nach oben, z nach rechts. Ursprung: Mitte zwischen den Achsen, auf dem Boden.
 * DS.Cars.build(i) liefert { body, wheel(), tail, wheelR }: die Karosserie als Gruppe, eine Funktion für ein Rad
 * (Achse quer, dreht sich um z), das Material der Rücklichter (leuchtet beim Bremsen) und den Radius der Räder. */
(function (DS) {
  'use strict';
  const THREE = window.THREE;
  const AX = DS.WHEELBASE / 2;

  function mat(color, extra) { return new THREE.MeshLambertMaterial(Object.assign({ color: color }, extra || {})); }
  function put(parent, geo, m, x, y, z) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x || 0, y || 0, z || 0); mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function box(parent, lx, hy, wz, m, x, y, z) { return put(parent, new THREE.BoxGeometry(lx, hy, wz), m, x, y, z); }
  function cyl(parent, r, len, m, x, y, z, axis) {
    const g = new THREE.CylinderGeometry(r, r, len, 16);
    if (axis === 'x') g.rotateZ(Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2);
    return put(parent, g, m, x, y, z);
  }
  /* Rohr zwischen zwei Punkten */
  function tube(parent, a, b, r, m) {
    const va = new THREE.Vector3(a[0], a[1], a[2]), vb = new THREE.Vector3(b[0], b[1], b[2]);
    const mesh = put(parent, new THREE.CylinderGeometry(r, r, va.distanceTo(vb), 8), m,
      (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.sub(va).normalize());
    return mesh;
  }
  /* Seitenprofil (Punkte x, y oder eine fertige Form) quer durch das Auto gezogen, width breit, Kanten leicht gerundet */
  function slab(parent, pts, width, m, bevel) {
    let sh = pts;
    if (Array.isArray(pts)) {
      sh = new THREE.Shape();
      pts.forEach(function (p, i) { if (i) sh.lineTo(p[0], p[1]); else sh.moveTo(p[0], p[1]); });
      sh.closePath();
    }
    const b = bevel || 0;
    const geo = new THREE.ExtrudeGeometry(sh, { depth: width - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b,
      bevelSegments: 2, curveSegments: 12 });
    geo.translate(0, 0, -(width - 2 * b) / 2);
    return put(parent, geo, m);
  }
  /* Seitenlinie der Karosserie: oben die Punkte von hinten nach vorn, unten gerade auf Höhe y0 mit zwei Radhäusern
   * (Mitte auf Höhe cy, Radius r). Der erste und der letzte Punkt liegen auf y0. */
  function bodyShape(top, y0, cy, r) {
    const sh = new THREE.Shape(), th = Math.asin(Math.max(-1, Math.min(1, (y0 - cy) / r)));
    sh.moveTo(top[0][0], top[0][1]);
    for (let i = 1; i < top.length; i++) sh.lineTo(top[i][0], top[i][1]);
    sh.absarc(AX, cy, r, th, Math.PI - th, false);
    sh.absarc(-AX, cy, r, th, Math.PI - th, false);
    sh.closePath();
    return sh;
  }
  /* Dünne Platte auf einer schrägen Fläche des Profils, von (x1, y1) hinten nach (x2, y2) vorn: Scheiben, Streifen, Lampen */
  function strip(parent, x1, y1, x2, y2, width, m, z, lift, thick) {
    const a = Math.atan2(y2 - y1, x2 - x1), l = lift === undefined ? 0.035 : lift;
    const mesh = box(parent, Math.hypot(x2 - x1, y2 - y1), thick || 0.02, width, m,
      (x1 + x2) / 2 - Math.sin(a) * l, (y1 + y2) / 2 + Math.cos(a) * l, z || 0);
    mesh.rotation.z = a; mesh.castShadow = false;
    return mesh;
  }
  /* Kotflügelverbreiterung: halber Ring über dem Rad, aussen an der Karosserie */
  function flare(parent, cx, cy, r, t, m, side, hw, wide) {
    const sh = new THREE.Shape();
    sh.moveTo(cx + r + t, cy);
    sh.absarc(cx, cy, r + t, 0, Math.PI, false);
    sh.absarc(cx, cy, r, Math.PI, 0, true);
    sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: wide, bevelEnabled: false, curveSegments: 12 });
    geo.translate(0, 0, side > 0 ? hw - 0.03 : -(hw - 0.03) - wide);
    return put(parent, geo, m);
  }
  /* Eckige Verbreiterung im Stil der Achtziger: Kasten mit rundem Radausschnitt */
  function boxFlare(parent, cx, cy, r, m, side, hw, wide, top) {
    const sh = new THREE.Shape(), y0 = cy - 0.06;
    sh.moveTo(cx + r + 0.20, y0);
    sh.lineTo(cx + r + 0.09, top); sh.lineTo(cx - r - 0.09, top); sh.lineTo(cx - r - 0.20, y0);
    sh.lineTo(cx - r, y0);
    sh.absarc(cx, cy, r, Math.PI, 0, true);
    sh.lineTo(cx + r, y0);
    sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: wide, bevelEnabled: false, curveSegments: 12 });
    geo.translate(0, 0, side > 0 ? hw - 0.03 : -(hw - 0.03) - wide);
    return put(parent, geo, m);
  }
  /* Runder Zusatzscheinwerfer, schaut nach vorn */
  function lamp(parent, x, y, z, r, mHouse, mLens) {
    cyl(parent, r, 0.12, mHouse, x, y, z, 'x');
    cyl(parent, r * 0.82, 0.02, mLens, x + 0.062, y, z, 'x').castShadow = false;
  }
  /* Startnummer auf der Tür */
  function decal(parent, text, w, h, x, y, z, bg, fg, ring) {
    const c = document.createElement('canvas'); c.width = 160; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = ring || bg; g.beginPath(); g.roundRect(4, 4, 152, 120, 22); g.fill();
    g.fillStyle = bg; g.beginPath(); g.roundRect(13, 13, 134, 102, 15); g.fill();
    g.fillStyle = fg; g.font = '900 92px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 80, 70);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex, transparent: true }));
    mesh.position.set(x, y, z);
    if (z < 0) mesh.rotation.y = Math.PI;
    parent.add(mesh);
    return mesh;
  }
  /* Rad: Reifen, dunkle Felgenschüssel, sechs Speichen, Felgenring. Die Speichen zeigen, dass sich das Rad dreht. */
  function wheelMaker(r, w, spokeColor, ringColor) {
    const turn = function (g) { g.rotateX(Math.PI / 2); return g; };
    const tireG = turn(new THREE.CylinderGeometry(r, r, w, 24));
    const dishG = turn(new THREE.CylinderGeometry(r * 0.66, r * 0.66, w + 0.01, 20));
    const hubG = turn(new THREE.CylinderGeometry(r * 0.2, r * 0.2, w + 0.07, 10));
    const spokeG = new THREE.BoxGeometry(r * 1.24, r * 0.15, w + 0.04);
    const ringG = new THREE.TorusGeometry(r * 0.66, 0.028, 6, 22);
    const mTire = mat(0x0d0d0f), mDish = mat(0x24262b), mSpoke = mat(spokeColor), mRing = mat(ringColor);
    return function () {
      const g = new THREE.Group();
      put(g, tireG, mTire); put(g, dishG, mDish);
      for (let k = 0; k < 3; k++) put(g, spokeG, mSpoke).rotation.z = k * Math.PI / 3;
      put(g, hubG, mSpoke);
      put(g, ringG, mRing, 0, 0, w / 2); put(g, ringG, mRing, 0, 0, -w / 2);
      return g;
    };
  }
  const SIDES = [1, -1];

  // ------------------------------------------------------------------ 1: moderner Rally-Hatch, blau mit Gelb
  function hatch() {
    const body = new THREE.Group(), hw = 0.89;
    const mB = mat(0x1565d8), mA = mat(0xffc400), mD = mat(0x15181c), mG = mat(0x101a26), mR = mat(0xc0181c), mS = mat(0x9299a1);
    const mL = mat(0xfff3c4, { emissive: 0x77693a }), mT = mat(0x8a1010, { emissive: 0x200000 });
    box(body, 3.9, 0.56, 1.36, mD, 0, 0.52, 0);                                    // Unterboden, füllt die Radhäuser
    slab(body, bodyShape([[-2.10, 0.26], [-2.15, 0.60], [-2.07, 0.93], [0.95, 0.93], [2.02, 0.76], [2.15, 0.52], [2.10, 0.26]],
      0.26, 0.33, 0.46), 2 * hw, mB, 0.03);
    slab(body, [[-2.0, 0.9], [-1.72, 1.30], [-1.55, 1.37], [0.05, 1.39], [0.95, 0.9]], 1.50, mB, 0.03);   // Kabine
    slab(body, [[-1.62, 0.99], [-1.50, 1.29], [0.0, 1.31], [0.68, 0.99]], 1.54, mG);                    // Seitenscheiben
    box(body, 0.08, 0.36, 1.56, mB, -0.62, 1.14, 0);                               // B-Säule
    strip(body, 0.09, 1.385, 0.92, 0.935, 1.34, mG);                               // Frontscheibe
    strip(body, -1.98, 0.95, -1.75, 1.28, 1.30, mG);                               // Heckscheibe
    SIDES.forEach(function (s) {
      strip(body, 0.99, 0.925, 2.0, 0.765, 0.2, mA, s * 0.26, 0.036, 0.012);       // Streifen Haube
      strip(body, -1.52, 1.372, 0.03, 1.39, 0.2, mA, s * 0.26, 0.036, 0.012);      // Streifen Dach
      strip(body, 2.04, 0.74, 2.14, 0.55, 0.42, mL, s * 0.58, 0.04, 0.03);         // Scheinwerfer
      box(body, 0.12, 0.09, 0.16, mB, 0.60, 1.02, s * 0.84);                       // Spiegel
      box(body, 0.52, 0.36, 0.04, mD, -1.94, 1.50, s * 0.82);                      // Endplatten Flügel
      box(body, 0.06, 0.24, 0.05, mD, -1.78, 1.44, s * 0.4);                       // Stützen Flügel
      box(body, 0.05, 0.12, 0.44, mT, -2.135, 0.80, s * 0.56);                     // Rücklichter
      box(body, 1.66, 0.07, 0.03, mA, 0, 0.36, s * (hw + 0.005));                  // Schweller
      box(body, 0.012, 0.48, 0.012, mD, 0.74, 0.66, s * (hw + 0.004));             // Türfugen
      box(body, 0.012, 0.48, 0.012, mD, -0.72, 0.66, s * (hw + 0.004));
      decal(body, '7', 0.46, 0.37, -0.02, 0.69, s * (hw + 0.012), '#ffffff', '#101418', '#ffc400');
      [AX, -AX].forEach(function (cx) {
        flare(body, cx, 0.33, 0.43, 0.09, mD, s, hw, 0.14);
        box(body, 0.03, 0.2, 0.28, mR, cx - 0.53, 0.28, s * 0.86);                 // Schmutzfänger
      });
    });
    box(body, 0.30, 0.05, 1.86, mD, 2.08, 0.215, 0);                               // Frontsplitter
    box(body, 0.05, 0.15, 1.0, mD, 2.165, 0.44, 0);                                // Kühlergrill
    box(body, 0.08, 0.05, 1.2, mD, 1.76, 0.86, 0);                                 // Lampenträger
    [-0.48, -0.16, 0.16, 0.48].forEach(function (z) { lamp(body, 1.80, 0.95, z, 0.12, mD, mL); });
    box(body, 0.40, 0.09, 0.44, mD, 0.0, 1.46, 0);                                 // Dachhutze
    tube(body, [-1.2, 1.40, 0.45], [-1.38, 1.95, 0.45], 0.012, mD);                // Antenne
    box(body, 0.44, 0.04, 1.64, mD, -1.96, 1.66, 0).rotation.z = -0.14;            // Heckflügel
    box(body, 0.06, 0.06, 1.64, mA, -2.17, 1.71, 0);                               // Abrisskante
    box(body, 0.30, 0.03, 1.60, mD, -1.99, 1.46, 0);                               // unteres Blatt
    box(body, 0.04, 0.12, 0.6, mD, -2.13, 0.80, 0);                                // Blende zwischen den Lichtern
    box(body, 0.16, 0.12, 1.2, mD, -2.10, 0.30, 0);                                // Diffusor
    cyl(body, 0.065, 0.16, mS, -2.15, 0.34, 0.5, 'x');                             // Auspuff
    return { body: body, wheel: wheelMaker(0.34, 0.30, 0xf0f0ec, 0xf0f0ec), tail: mT, wheelR: 0.34 };
  }

  // ------------------------------------------------------------------ 2: kantiges Coupé im Stil der Achtziger, weiss mit Rot und Blau
  function groupB() {
    const body = new THREE.Group(), hw = 0.88;
    const mB = mat(0xf1f0ea), mR = mat(0xd21f26), mU = mat(0x1c3f9e), mD = mat(0x15181c), mG = mat(0x101a26), mS = mat(0x9299a1);
    const mL = mat(0xfff3c4, { emissive: 0x77693a }), mT = mat(0x8a1010, { emissive: 0x200000 });
    box(body, 3.9, 0.56, 1.36, mD, 0, 0.52, 0);
    slab(body, bodyShape([[-2.08, 0.27], [-2.13, 0.58], [-2.10, 0.90], [0.92, 0.90], [2.06, 0.80], [2.14, 0.60], [2.10, 0.27]],
      0.27, 0.33, 0.46), 2 * hw, mB, 0.02);
    slab(body, [[-1.80, 0.88], [-1.22, 1.32], [-0.08, 1.35], [0.80, 0.88]], 1.46, mB, 0.02);            // Kabine
    slab(body, [[-1.48, 0.95], [-1.16, 1.26], [-0.12, 1.28], [0.54, 0.95]], 1.50, mG);                  // Seitenscheiben
    box(body, 0.09, 0.36, 1.51, mB, -0.50, 1.11, 0);                               // B-Säule
    strip(body, -0.06, 1.345, 0.77, 0.90, 1.30, mG, 0, 0.026);                     // Frontscheibe
    strip(body, -1.78, 0.895, -1.24, 1.305, 1.26, mG, 0, 0.026);                   // Heckscheibe
    for (let k = 0; k < 5; k++) {                                                  // Lamellen über der Heckscheibe
      const f = 0.12 + k * 0.19;
      box(body, 0.03, 0.025, 1.22, mB, -1.78 + f * 0.54 - 0.045, 0.895 + f * 0.41 + 0.055, 0).castShadow = false;
    }
    strip(body, 0.95, 0.898, 2.05, 0.802, 0.17, mR, -0.10, 0.026, 0.012);          // Doppelstreifen Haube
    strip(body, 0.95, 0.898, 2.05, 0.802, 0.17, mU, 0.10, 0.026, 0.012);
    strip(body, -1.20, 1.322, -0.10, 1.35, 0.17, mR, -0.10, 0.026, 0.012);         // Dach
    strip(body, -1.20, 1.322, -0.10, 1.35, 0.17, mU, 0.10, 0.026, 0.012);
    strip(body, -2.08, 0.90, -1.82, 0.90, 0.17, mR, -0.10, 0.026, 0.012);          // Heck
    strip(body, -2.08, 0.90, -1.82, 0.90, 0.17, mU, 0.10, 0.026, 0.012);
    SIDES.forEach(function (s) {
      box(body, 3.3, 0.085, 0.02, mR, 0, 0.71, s * (hw + 0.006));                  // Seitenbänder
      box(body, 3.3, 0.085, 0.02, mU, 0, 0.615, s * (hw + 0.006));
      box(body, 0.04, 0.13, 0.26, mL, 2.125, 0.69, s * 0.62);                      // eckige Scheinwerfer
      box(body, 0.12, 0.09, 0.16, mB, 0.48, 0.98, s * 0.82);                       // Spiegel
      box(body, 0.34, 0.32, 0.05, mB, -1.92, 1.05, s * 0.78);                      // Träger des Spoilers
      box(body, 0.04, 0.12, 0.5, mT, -2.135, 0.76, s * 0.55);                      // Rücklichter
      cyl(body, 0.05, 0.16, mS, -2.16, 0.34, s * 0.42, 'x');                       // zwei Endrohre
      decal(body, '3', 0.46, 0.37, 0.0, 0.66, s * (hw + 0.02), '#ffffff', '#101418', '#101418');
      [AX, -AX].forEach(function (cx) {
        boxFlare(body, cx, 0.33, 0.44, mB, s, hw, 0.14, 0.88);
        box(body, 0.03, 0.2, 0.30, mR, cx - 0.56, 0.28, s * 0.86);                 // Schmutzfänger
      });
    });
    box(body, 0.14, 0.16, 1.80, mD, 2.13, 0.36, 0);                                // Stossstange vorn
    box(body, 0.04, 0.13, 0.9, mD, 2.125, 0.69, 0);                                // Kühlergrill
    box(body, 0.06, 0.05, 1.24, mD, 2.20, 0.47, 0);                                // Lampenträger
    [-0.48, -0.16, 0.16, 0.48].forEach(function (z) { lamp(body, 2.25, 0.62, z, 0.14, mD, mL); });
    box(body, 0.12, 0.14, 1.78, mD, -2.12, 0.36, 0);                               // Stossstange hinten
    box(body, 0.04, 0.12, 0.56, mD, -2.13, 0.76, 0);
    box(body, 0.52, 0.05, 1.72, mB, -1.96, 1.22, 0).rotation.z = -0.12;            // grosser Heckspoiler
    box(body, 0.05, 0.07, 1.72, mR, -2.21, 1.28, 0);                               // rote Abrisskante
    box(body, 0.30, 0.06, 0.30, mD, -0.35, 1.39, 0);                               // Dachlüfter
    tube(body, [-0.9, 1.34, -0.4], [-1.1, 1.9, -0.4], 0.012, mD);                  // Antenne
    return { body: body, wheel: wheelMaker(0.34, 0.30, 0xd4a52a, 0xd4a52a), tail: mT, wheelR: 0.34 };
  }

  // ------------------------------------------------------------------ 3: Wüsten-Truck mit Überrollkäfig, orange und schwarz
  function baja() {
    const body = new THREE.Group(), hw = 0.90, R = 0.42;
    const mB = mat(0xf26a1b), mD = mat(0x16181b), mG = mat(0x101a26), mS = mat(0x9299a1), mY = mat(0xf2c200), mW = mat(0xf1f0ea);
    const mL = mat(0xfff3c4, { emissive: 0x77693a }), mT = mat(0x8a1010, { emissive: 0x200000 });
    const wheel = wheelMaker(R, 0.36, 0xd8d8d2, 0xf26a1b);
    box(body, 3.9, 0.5, 1.30, mD, 0, 0.74, 0);
    slab(body, bodyShape([[-2.10, 0.50], [-2.15, 0.82], [-2.10, 1.04], [0.80, 1.04], [2.00, 0.94], [2.14, 0.76], [2.06, 0.50]],
      0.50, R, 0.56), 2 * hw, mB, 0.03);
    slab(body, [[-0.62, 1.0], [-0.52, 1.52], [0.22, 1.54], [0.86, 1.0]], 1.52, mB, 0.03);               // Kabine
    slab(body, [[-0.42, 1.10], [-0.38, 1.44], [0.16, 1.46], [0.60, 1.10]], 1.56, mG);                   // Seitenscheiben
    strip(body, 0.25, 1.53, 0.84, 1.035, 1.36, mG);                                // Frontscheibe
    box(body, 0.03, 0.30, 1.2, mG, -0.60, 1.28, 0);                                // Heckscheibe
    strip(body, 0.84, 1.036, 1.98, 0.942, 0.9, mD, 0, 0.036, 0.012);               // schwarze Haube
    box(body, 0.5, 0.07, 0.36, mD, 1.25, 1.06, 0);                                 // Hutze
    strip(body, 2.02, 0.92, 2.13, 0.78, 0.78, mD, 0, 0.04, 0.03);                  // Kühlergrill
    box(body, 1.40, 0.02, 1.60, mD, -1.36, 1.075, 0);                              // Ladefläche
    box(body, 0.06, 0.10, 1.72, mB, -2.10, 1.12, 0);                               // Heckklappe
    const spare = wheel(); spare.rotation.x = Math.PI / 2; spare.rotation.z = 0.16; spare.position.set(-1.50, 1.30, 0);
    body.add(spare);                                                               // Ersatzrad auf der Ladefläche
    SIDES.forEach(function (s) {
      box(body, 1.45, 0.10, 0.06, mB, -1.36, 1.12, s * 0.86);                      // Bordwände
      strip(body, 2.02, 0.92, 2.13, 0.78, 0.34, mL, s * 0.60, 0.045, 0.03);        // Scheinwerfer
      box(body, 0.04, 0.12, 0.22, mT, -2.165, 0.90, s * 0.72);                     // Rücklichter
      box(body, 1.52, 0.14, 0.03, mD, 0, 0.60, s * (hw + 0.005));                  // Schweller
      box(body, 0.12, 0.10, 0.18, mD, 0.56, 1.14, s * 0.86);                       // Spiegel
      decal(body, '21', 0.52, 0.42, 0.05, 0.80, s * (hw + 0.012), '#ffffff', '#101418', '#101418');
      // Überrollkäfig
      tube(body, [-0.74, 1.04, s * 0.72], [-0.74, 1.64, s * 0.62], 0.04, mS);
      tube(body, [-0.74, 1.64, s * 0.62], [0.24, 1.62, s * 0.64], 0.04, mS);
      tube(body, [0.24, 1.62, s * 0.64], [0.90, 1.06, s * 0.74], 0.04, mS);
      tube(body, [-0.74, 1.64, s * 0.62], [-2.0, 1.10, s * 0.76], 0.04, mS);
      tube(body, [-1.02, 1.08, s * 0.52], [-0.80, 1.56, s * 0.44], 0.055, mY);     // Federbein
      tube(body, [2.22, 0.60, s * 0.6], [2.22, 0.98, s * 0.6], 0.04, mS);          // Rammbügel
      tube(body, [2.22, 0.98, s * 0.6], [1.98, 0.98, s * 0.7], 0.04, mS);
      lamp(body, 2.25, 0.80, s * 0.25, 0.13, mD, mL);
      [AX, -AX].forEach(function (cx) {
        flare(body, cx, R, 0.53, 0.10, mD, s, hw, 0.17);
        box(body, 0.03, 0.26, 0.36, mD, cx - 0.66, 0.40, s * 0.86);                // Schmutzfänger
      });
    });
    tube(body, [-0.74, 1.64, -0.62], [-0.74, 1.64, 0.62], 0.04, mS);               // Querrohre des Käfigs
    tube(body, [-2.0, 1.10, -0.76], [-2.0, 1.10, 0.76], 0.04, mS);
    tube(body, [-0.74, 1.64, -0.62], [-2.0, 1.10, 0.76], 0.03, mS);                // Kreuzstrebe
    tube(body, [2.22, 0.98, -0.6], [2.22, 0.98, 0.6], 0.04, mS);
    tube(body, [2.22, 0.60, -0.6], [2.22, 0.60, 0.6], 0.04, mS);
    strip(body, 1.86, 0.44, 2.16, 0.60, 1.3, mS, 0, -0.02, 0.04);                  // Unterfahrschutz
    box(body, 0.10, 0.09, 1.10, mD, 0.28, 1.69, 0);                                // Lichtbalken auf dem Dach
    [-0.44, -0.22, 0, 0.22, 0.44].forEach(function (z) { box(body, 0.03, 0.07, 0.17, mL, 0.34, 1.69, z).castShadow = false; });
    tube(body, [-2.2, 0.62, -0.8], [-2.2, 0.62, 0.8], 0.04, mS);                   // Stossstange hinten
    cyl(body, 0.06, 0.2, mS, -2.16, 0.56, -0.5, 'x');                              // Auspuff
    box(body, 0.9, 0.012, 0.5, mW, -0.15, 1.565, 0).castShadow = false;            // weisses Feld auf dem Dach
    return { body: body, wheel: wheel, tail: mT, wheelR: R };
  }

  const MODELS = [
    { name: 'Rally-Hatch, blau', make: hatch },
    { name: 'Achtziger-Coupé, weiss', make: groupB },
    { name: 'Wüsten-Truck, orange', make: baja }
  ];
  DS.Cars = {
    list: MODELS,
    build: function (i) { return MODELS[i >= 0 && i < MODELS.length ? i : 0].make(); }
  };
})(window.DS = window.DS || {});
