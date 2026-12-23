/* Drift-Simulator – Streckengeometrie (reine Mathematik, ohne three.js)
 *
 * Eine Strecke ist eine geschlossene Mittellinie mit fester Breite. Dazu kommt ein Höhenprofil:
 *  - Grundhöhe: Anstiege, Ebenen, Abfahrten und Buckel entlang der Strecke
 *  - Sprünge: Absprungrampe, Lücke (Wassergraben) und Landerampe entlang der Strecke
 *  - Steilwand: Querneigung, die zur Kurvenaussenseite hin immer steiler wird
 *  - Looping: ein Band, das sich überschlägt. In der Draufsicht steht dafür nur ein kurzes Verbindungsstück.
 */
(function (DS) {
  'use strict';

  const clamp = function (x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); };

  // ------------------------------------------------------------------ Strecke 1: Rundkurs
  // Kontrollpunkte in Metern (x rechts, y oben), Fahrtrichtung Gegenuhrzeigersinn.
  // Rally-Abschnitt (Sumpf) nach der Start-Ziel-Geraden, nach der Skizze des Benutzers: vier Geraden übereinander,
  // 30 m auseinander, verbunden mit Haarnadeln (Radius 15 m), dann eine Linkskurve hinauf zur oberen Gegengeraden.
  const arc = function (cx, cy, r, a0, a1, n) {      // Punkte auf einem Kreisbogen, Winkel in Grad
    const out = [];
    for (let k = 0; k <= n; k++) {
      const a = (a0 + (a1 - a0) * k / n) * Math.PI / 180;
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    return out;
  };
  const RALLY = [].concat(
    arc(345, 47, 15, -90, 90, 4),                          // Haarnadel links hinauf
    [[322, 62]],                                           // Gerade nach Westen
    arc(300, 77, 15, -90, -270, 4),                        // Haarnadel rechts
    [[325, 92]],                                           // Gerade nach Osten
    arc(350, 107, 15, -90, 90, 4),                         // Haarnadel links
    [[312, 122]],                                          // Gerade nach Westen
    arc(275, 137, 15, -90, -270, 4),                       // Haarnadel rechts
    [[312, 152]],                                          // Gerade nach Osten
    arc(350, 172, 20, -90, 0, 2),                          // Linkskurve hinauf
    arc(350, 185, 20, 0, 90, 2)                            // und nach Westen auf die Gegengerade
  );
  const CONTROL = [
    [130, 30], [200, 30], [300, 32]                        // Start-Ziel-Gerade
  ].concat(RALLY, [
    [275, 222],
    [220, 205], [190, 170], [150, 160], [120, 185], [90, 215], [50, 220], // S-Kurven
    [22, 195], [25, 150],                                  // mittlere Linkskurve
    [60, 128], [110, 122], [146, 122], [160, 116], [166, 102], [160, 88], [146, 82], [110, 82], // enge Haarnadel
    [50, 80], [32, 73], [25, 55], [32, 37], [50, 30]                 // Schlusskurven
  ]);
  const RALLY0 = 3, RALLY1 = 3 + RALLY.length;           // Kontrollpunkte des Rally-Abschnitts

  /* Zentripetale Catmull-Rom-Kurve (kein Überschwingen in engen Kurven) */
  function catmull(p0, p1, p2, p3, t) {
    const d = function (a, b) { return Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5) || 1e-6; };
    const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
    const tt = t1 + (t2 - t1) * t;
    const mix = function (a, b, ta, tb) {
      const w = (tt - ta) / (tb - ta);
      return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w];
    };
    const A1 = mix(p0, p1, t0, t1), A2 = mix(p1, p2, t1, t2), A3 = mix(p2, p3, t2, t3);
    const B1 = mix(A1, A2, t0, t2), B2 = mix(A2, A3, t1, t3);
    return mix(B1, B2, t1, t2);
  }

  function classic() {
    const n = CONTROL.length, dense = [];
    for (let i = 0; i < n; i++) {
      const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i], p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
      for (let k = 0; k < 40; k++) dense.push(catmull(p0, p1, p2, p3, k / 40));
    }
    // Weg entlang der Mittellinie bis zu jedem Punkt; L = ganze Runde
    const sAt = [0];
    for (let k = 1; k <= dense.length; k++) {
      const a = dense[k - 1], b = dense[k % dense.length];
      sAt.push(sAt[k - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const L = sAt[dense.length];
    // Sumpf: der ganze Rally-Abschnitt. Steinfeld und Furt liegen auf dem unveränderten Teil vor dem Ziel, darum vom
    // Rundenende aus gemessen: so bleiben sie an ihrem Ort, wenn sich der Rally-Abschnitt ändert.
    // Furt: auf der Geraden vor dem Ziel taucht die Strasse 40 m lang 36 cm unter Wasser. Damit das Wasser nicht
    // aus der Strecke läuft, liegt davor und danach ein Damm (75 cm), der Wasserspiegel liegt dazwischen.
    const F0 = L - 223, F1 = L - 183;
    // Ziel-Kicker: Rampe 20 m lang und 6 m hoch, Kante 20 m vor der Start-Ziel-Linie, beim ersten Scannerpaar. Davor
    // 25 m gerade nach der Kurve. Man fliegt über die Linie mitten durch die Lichtshow und landet auf der Start-Ziel-Geraden
    // (ein Sprung ohne Lücke wie auf der Achterbahn).
    return {
      dense: dense, jumps: [{ s: L - 20, ramp: 20, height: 6, gap: 0, land: 0, landH: 0, fog: true }], banks: [],
      dirt: [{ s0: sAt[RALLY0 * 40] - 6, s1: sAt[(RALLY1 - 1) * 40] + 10 }],
      rocks: [{ s0: L - 405, s1: L - 315 }],      // Steinfeld: Schotter und Steine in allen Grössen
      fords: [{ s0: F0, s1: F1, level: 0.36 }],
      hills: [[F0 - 48, 0], [F0 - 24, 0.75], [F0 - 14, 0.75], [F0 + 4, 0], [F1 - 4, 0], [F1 + 14, 0.75], [F1 + 24, 0.75],
        [F1 + 48, 0]]
    };
  }

  // ------------------------------------------------------------------ Strecke 2: Sprungkurs
  /* Mittellinie aus Geraden und Kreisbögen. Winkel in Grad, positiv = Linkskurve. */
  function pathBuilder(x0, y0, headingDeg) {
    const STEP = 0.5, pts = [];
    let x = x0, y = y0, h = headingDeg * Math.PI / 180, len = 0;
    const api = {
      pts: pts,
      len: function () { return len; },
      line: function (L) {
        const n = Math.max(1, Math.ceil(L / STEP)), cx = Math.cos(h), cy = Math.sin(h);
        for (let k = 0; k < n; k++) pts.push([x + cx * L * k / n, y + cy * L * k / n]);
        x += cx * L; y += cy * L; len += L;
        return api;
      },
      arc: function (R, deg) {
        const sg = deg < 0 ? -1 : 1, rad = deg * Math.PI / 180, L = R * Math.abs(rad);
        const mx = x - Math.sin(h) * R * sg, my = y + Math.cos(h) * R * sg;
        const n = Math.max(1, Math.ceil(L / STEP));
        for (let k = 0; k < n; k++) {
          const a = h + rad * k / n;
          pts.push([mx + R * sg * Math.sin(a), my - R * sg * Math.cos(a)]);
        }
        h += rad;
        x = mx + R * sg * Math.sin(h); y = my - R * sg * Math.cos(h); len += L;
        return api;
      },
      /* seitlicher Versatz mit zwei gleichen Bögen, danach wieder dieselbe Richtung (left > 0 = nach links) */
      shift: function (fwd, left) {
        const a = 2 * Math.atan2(Math.abs(left), fwd), R = fwd / (2 * Math.sin(a));
        const deg = a * 180 / Math.PI * (left < 0 ? -1 : 1);
        return api.arc(R, deg).arc(R, -deg);
      },
      /* letzte Gerade zurück zum Startpunkt; liefert den verbleibenden Fehler in Metern */
      close: function () {
        const L = (x0 - x) * Math.cos(h) + (y0 - y) * Math.sin(h);
        api.line(L);
        return Math.hypot(x - x0, y - y0);
      }
    };
    return api;
  }

  function stunt() {
    const p = pathBuilder(165, 30, 0), jumps = [], banks = [];
    // Start-Ziel-Gerade mit dem ersten Sprung
    p.line(126);
    jumps.push({ s: p.len(), ramp: 20, height: 3.2, gap: 22, land: 24, landH: 2.4 });
    p.line(109);
    // Steilwand: 180 Grad nach links
    const b0 = p.len();
    p.arc(55, 180);
    // volle Neigung im Bogen; sie baut sich 40 m vor der Kurve auf und läuft 40 m danach aus
    banks.push({ s0: b0 + 20, s1: p.len() - 20, tin: 60, tout: 60, side: -1 });
    p.line(70);
    p.arc(20, -180);                    // Haarnadel rechts, direkt nach der Steilwand
    p.line(90);
    p.arc(25, 180);                     // Haarnadel links
    // Gegengerade mit dem zweiten, weiteren Sprung
    p.line(136);
    jumps.push({ s: p.len(), ramp: 20, height: 3.2, gap: 30, land: 24, landH: 2.4 });
    p.line(134);
    p.arc(30, 90);
    p.line(30);
    p.arc(20, -180);                    // Doppel-Haarnadel
    p.line(20);
    p.arc(25, 180);
    // Nach der Skizze des Benutzers: am Boden durch die Mitte mit zwei leichten Kurven, dann eine lange Linkskurve
    // zurück nach links unten. Dort kreuzt sich die Strecke fast rechtwinklig: Man springt über die eigene Strasse
    // und landet in einer Steilwand, die zurück auf die Zielgerade führt.
    p.line(33);
    p.arc(35, 100); p.arc(43, -53);
    p.line(42);
    p.arc(74, 125); p.arc(54, 141);
    p.line(109.3330);                   // schliesst die Strecke in Nord-Süd-Richtung, siehe closeError
    // Kreuzung 88.6 m nach dem Beginn dieser Geraden, die Lücke liegt je 16.5 m davor und dahinter
    const lip = p.len() - 109.3330 + 72.15, w0 = p.len();
    jumps.push({ s: lip, ramp: 22, height: 4, gap: 33, land: 48, landH: 2.6, over: true });
    p.arc(40, 137);
    banks.push({ s0: w0 + 16, s1: p.len() - 22, tin: 24, tout: 44, side: -1, radius: 40 });
    const err = p.close();
    return { dense: p.pts, jumps: jumps, banks: banks, bankAngle: 50, bankRadius: 55, closeError: err };
  }

  // ------------------------------------------------------------------ Strecke 3: Achterbahn
  /* Kompakt und kurvig, längere Geraden gibt es nur dort, wo ein Kunststück darauf liegt.
   * Slalom, steiler Kicker, unter der Brücke durch, im S hinauf auf die obere Ebene, Steilwand über 180 Grad,
   * auf der Brücke im S zurück und über die eigene Strecke, Kicker mit Landehang, Doppelwelle, Haarnadel, Wassergraben.
   * hills = Stützpunkte [Weg, Höhe] der Grundhöhe, bridges = Abschnitte auf Pfeilern statt auf einer Mauer.
   * Die Startlinie liegt hinter dem Wassergraben: so kommt der steile Kicker gleich nach dem Start, mit Anlauf. */
  function coaster() {
    const p = pathBuilder(-52, 30, 0), jumps = [], banks = [], hills = [], loops = [], bridges = [];
    const TOP = 26;
    // Slalom
    p.line(20);
    p.arc(35, -50); p.arc(35, 100); p.arc(35, -50);
    // Steiler Kicker: 8 m hoch auf 20 m, an der Kante 31 Grad. Davor 60 m gerade, um das Auto nach dem Slalom
    // auszurichten: Schon 6 Grad schief am Absprung führen neben die Strecke. Die Kante liegt so, dass der Flug auch
    // bei Höchsttempo (150 m) vor der Brücke endet.
    p.line(80);
    jumps.push({ s: p.len(), ramp: 20, height: 8, gap: 0, land: 0, landH: 0 });
    // Landung, unter der Brücke durch, dann eine schnelle Linkskurve
    p.line(223);
    p.arc(60, 90);
    // im S hinauf auf die obere Ebene
    const c0 = p.len();
    p.arc(60, -45); p.arc(60, 90); p.arc(60, -45);
    hills.push([c0 + 5, 0], [p.len() - 5, TOP]);
    p.line(35);
    // Steilwand oben: 180 Grad nach links
    const b0 = p.len();
    p.arc(55, 180);
    banks.push({ s0: b0 + 15, s1: p.len() - 25, tin: 50, tout: 45, side: -1 });
    // Brücke auf Pfeilern: im S zurück nach Süden, über die eigene Strecke hinweg, dann eine Rechtskurve
    const v0 = p.len();
    p.line(30);
    p.arc(80, -40); p.arc(80, 80); p.arc(80, -40);
    p.line(69.0136);               // schliesst die Strecke in Nord-Süd-Richtung, siehe closeError
    p.arc(50, -90);
    p.line(75);
    bridges.push({ s0: v0 + 25, s1: p.len() - 27 });
    // Kicker am höchsten Punkt: 5 m hohe Rampe, dahinter fällt der Hang in eine 13 m tiefe Mulde unter die Wiese ab (Wunsch:
    // «so dass man nach dem Sprung so wie in ein Loch springt»). Bei Vollgas setzt man kurz vor dem tiefsten Punkt auf.
    const k0 = p.len();
    jumps.push({ s: k0, ramp: 22, height: 5, gap: 0, land: 0, landH: 0 });
    hills.push([k0, TOP], [k0 + 160, -13]);
    // Aus der Mulde geht es ohne Absatz hinauf auf die Doppelwelle: zwei Kuppen 30 m auseinander, die zweite etwas höher.
    // Mit Vollgas springt man von der ersten ab und setzt auf dem Rücken der zweiten auf.
    // Die Senke dazwischen ist flach gehalten: Eine steile zweite Auffahrt schleudert das Auto, das zu kurz springt, 100 m weit.
    hills.push([k0 + 228, 6], [k0 + 240, 4.5], [k0 + 258, 7], [k0 + 323, 0]);
    p.line(395);
    p.arc(45, -180);                    // Haarnadel rechts zurück auf die Start-Ziel-Gerade
    // Sprung über den Wassergraben, die Landung liegt kurz vor der Startlinie
    p.line(45);
    jumps.push({ s: p.len(), ramp: 20, height: 3.2, gap: 22, land: 24, landH: 2.4 });
    const err = p.close();
    return { dense: p.pts, jumps: jumps, banks: banks, hills: hills, loops: loops, bridges: bridges, crest: true,
      bankAngle: 50, bankRadius: 55, closeError: err };
  }

  /* Testfläche: eine leere, flache Kreisfläche. Mittellinie ist ein Kreis mit Radius AREA_R, die halbe Breite ist gleich
   * gross. So reicht die «Strasse» innen genau bis zum Mittelpunkt und aussen bis 2 · AREA_R: eine volle Scheibe,
   * nur der äussere Rand hat eine Leitplanke, und alles andere rechnet wie auf jeder Strecke. */
  const AREA_R = 200;
  function testArea() {
    const dense = [];
    for (let k = 0; k < 720; k++) { const a = k / 720 * Math.PI * 2 - Math.PI / 2; dense.push([AREA_R * Math.cos(a), AREA_R * Math.sin(a)]); }
    return { dense: dense, jumps: [], banks: [], area: 2 * AREA_R, width: 2 * AREA_R };
  }

  const TRACKS = [
    { name: 'Rundkurs', make: classic },
    { name: 'Sprungkurs', make: stunt },
    { name: 'Achterbahn', make: coaster },
    { name: 'Testfläche', make: testArea }
  ];

  // ------------------------------------------------------------------ Aufbau
  function buildTrack(which, width, spacing) {
    width = width || 12; spacing = spacing || 1.5;
    const def = TRACKS[which] || TRACKS[0];
    const made = def.make(), dense = made.dense;
    width = made.width || width;
    // Bogenlänge und gleichmässige Neuabtastung
    const m = dense.length, cum = [0];
    for (let i = 1; i <= m; i++) {
      const a = dense[i - 1], b = dense[i % m];
      cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const length = cum[m];
    const N = Math.round(length / spacing), ds = length / N;
    const px = new Float32Array(N), py = new Float32Array(N);
    let j = 0;
    for (let i = 0; i < N; i++) {
      const s = i * length / N;
      while (cum[j + 1] < s) j++;
      const a = dense[j], b = dense[(j + 1) % m];
      const w = (s - cum[j]) / (cum[j + 1] - cum[j]);
      px[i] = a[0] + (b[0] - a[0]) * w;
      py[i] = a[1] + (b[1] - a[1]) * w;
    }
    // Tangente, Normale (nach links), Krümmung
    const tx = new Float32Array(N), ty = new Float32Array(N), curv = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const ip = (i + 1) % N, im = (i - 1 + N) % N;
      const dx = px[ip] - px[im], dy = py[ip] - py[im], l = Math.hypot(dx, dy);
      tx[i] = dx / l; ty[i] = dy / l;
    }
    for (let i = 0; i < N; i++) {
      const ip = (i + 3) % N, im = (i - 3 + N) % N;
      let da = Math.atan2(ty[ip], tx[ip]) - Math.atan2(ty[im], tx[im]);
      while (da > Math.PI) da -= 2 * Math.PI;
      while (da < -Math.PI) da += 2 * Math.PI;
      curv[i] = da / (6 * length / N);
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < N; i++) {
      minX = Math.min(minX, px[i]); maxX = Math.max(maxX, px[i]);
      minY = Math.min(minY, py[i]); maxY = Math.max(maxY, py[i]);
    }

    if (made.area) { minX = minY = -made.area; maxX = maxY = made.area; }   // Testfläche: ganze Scheibe

    // ---------------- Höhenprofil
    // Abschnitt i reicht von Stützpunkt i bis i+1. hA/hB = Höhe am Anfang/Ende des Abschnitts
    // (getrennt, damit Rampenkanten senkrecht abfallen können). gap = Lücke eines Sprungs.
    const hw = width / 2;
    const hA = new Float32Array(N), hB = new Float32Array(N), gap = new Uint8Array(N);
    const bank = new Float32Array(N);              // -1..1 je Stützpunkt; Vorzeichen = hohe Seite (+ links)
    const BANK_SLOPE = Math.tan((made.bankAngle || 35) * Math.PI / 180);   // Steigung der Wand am äusseren Rand
    const BANK_H = width * BANK_SLOPE / 2;                                 // Höhe der Wand am äusseren Rand
    const idxOf = function (s) { return Math.round(s / ds); };
    const up = function (t) { return Math.pow(t, 1.5); };      // Rampe: flach anlaufend, an der Kante am steilsten
    const smooth = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
    const jumps = made.jumps.map(function (jd) {
      const lip = idxOf(jd.s), nR = Math.round(jd.ramp / ds), nG = Math.round(jd.gap / ds), nL = Math.round(jd.land / ds);
      for (let k = 0; k < nR; k++) {
        const i = (lip - nR + k + N) % N;
        hA[i] = jd.height * up(k / nR); hB[i] = jd.height * up((k + 1) / nR);
      }
      for (let k = 0; k < nG; k++) gap[(lip + k) % N] = 1;
      for (let k = 0; k < nL; k++) {
        const i = (lip + nG + k) % N;
        hA[i] = jd.landH * up(1 - k / nL); hB[i] = jd.landH * up(1 - (k + 1) / nL);
      }
      return {
        start: (lip - nR + N) % N, lip: lip % N, gapEnd: (lip + nG) % N, end: (lip + nG + nL) % N,
        height: jd.height, landH: jd.landH, gapLen: nG * ds, fog: !!jd.fog, over: !!jd.over
      };
    });
    const bankK = new Float32Array(N).fill(1 / (made.bankRadius || 55));   // Krümmung, auf die die Steilwand abgestimmt ist
    made.banks.forEach(function (bd) {
      const i0 = idxOf(bd.s0), i1 = idxOf(bd.s1), nIn = Math.round(bd.tin / ds), nOut = Math.round(bd.tout / ds);
      for (let i = i0 - nIn; i <= i1 + nOut; i++) {
        const f = i < i0 ? smooth((i - (i0 - nIn)) / nIn) : (i > i1 ? smooth(((i1 + nOut) - i) / nOut) : 1);
        bank[(i + N) % N] = bd.side * f;
        if (bd.radius) bankK[(i + N) % N] = 1 / bd.radius;
      }
    });
    // ---------------- Grundhöhe: zwischen den Stützpunkten weiche Übergänge, an jedem Stützpunkt waagrecht
    const hills = made.hills || [];
    const baseAt = function (s) {
      if (!hills.length || s <= hills[0][0]) return hills.length ? hills[0][1] : 0;
      for (let k = 1; k < hills.length; k++) {
        const a = hills[k - 1], b = hills[k];
        if (s <= b[0]) return a[1] + (b[1] - a[1]) * smooth((s - a[0]) / (b[0] - a[0]));
      }
      return hills[hills.length - 1][1];
    };
    const hcv = new Float32Array(N);               // Wölbung der Grundhöhe je Stützpunkt (negativ = Kuppe)
    if (hills.length) {
      for (let i = 0; i < N; i++) {
        hA[i] += baseAt(i * ds); hB[i] += baseAt((i + 1) * ds);
        hcv[i] = (baseAt((i + 1) * ds) - 2 * baseAt(i * ds) + baseAt((i - 1) * ds)) / (ds * ds);
      }
    }

    // ---------------- Loopings
    // In der Draufsicht führt nur ein Verbindungsstück von der Einfahrt zur Ausfahrt (Abschnitte i0 bis i1).
    // Das Band selbst ist eine Schleifenlinie: unten weit, oben eng, und sie kommt um D weiter vorn wieder an.
    // Dabei wandert es um W zur Seite, damit Einfahrt und Ausfahrt nebeneinander Platz haben.
    const loopAt = new Uint8Array(N);
    const loops = (made.loops || []).map(function (ld, k) {
      const i0 = Math.floor(ld.s0 / ds), i1 = Math.ceil(ld.s1 / ds);
      for (let i = i0; i < i1; i++) { loopAt[i % N] = k + 1; gap[i % N] = 1; }
      const ex = px[i0], ey = py[i0], qx = px[(i0 - 3 + N) % N], qy = py[(i0 - 3 + N) % N];
      const fl = Math.hypot(ex - qx, ey - qy), fx = (ex - qx) / fl, fy = (ey - qy) / fl, lx = -fy, ly = fx;
      const D = (px[i1 % N] - ex) * fx + (py[i1 % N] - ey) * fy, W = (px[i1 % N] - ex) * lx + (py[i1 % N] - ey) * ly;
      const a = D / (2 * Math.PI), b = ld.radius, M = 720, cu = new Float32Array(M + 1);
      const side = function (t) { return smooth(t / (2 * Math.PI)); };
      const local = function (t, o) {
        o.X = a * t + b * Math.sin(t); o.Y = W * side(t); o.Z = b * (1 - Math.cos(t));
      };
      const q0 = { X: 0, Y: 0, Z: 0 }, q1 = { X: 0, Y: 0, Z: 0 };
      let maxX = 0;
      for (let j = 1; j <= M; j++) {
        local(2 * Math.PI * (j - 1) / M, q0); local(2 * Math.PI * j / M, q1);
        cu[j] = cu[j - 1] + Math.hypot(q1.X - q0.X, q1.Y - q0.Y, q1.Z - q0.Z);
        maxX = Math.max(maxX, q1.X);
      }
      const S = cu[M];
      const loop = {
        i0: i0, i1: i1 % N, S: S, D: D, W: W, height: 2 * b, ex: ex, ey: ey, fx: fx, fy: fy, lx: lx, ly: ly,
        heading: Math.atan2(fy, fx),
        /* Lage des Bands beim Weg u ab der Einfahrt: Punkt in der Mitte (x, y, z), Richtung F, quer L, nach oben N
         * (N zeigt ins Innere der Schleife) und Krümmung k. Vor und nach dem Looping geht es gerade weiter. */
        at: function (u, o) {
          let X, Y, Z, FX = 1, FY = 0, FZ = 0, k = 0;
          if (u <= 0) { X = u; Y = 0; Z = 0; }
          else if (u >= S) { X = D + (u - S); Y = W; Z = 0; }
          else {
            let lo = 0, hi = M;
            while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cu[mid] <= u) lo = mid; else hi = mid; }
            const t = 2 * Math.PI * (lo + (u - cu[lo]) / (cu[lo + 1] - cu[lo])) / M;
            const ct = Math.cos(t), st = Math.sin(t), x01 = t / (2 * Math.PI);
            X = a * t + b * st; Y = W * side(t); Z = b * (1 - ct);
            const dX = a + b * ct, dZ = b * st, dY = W * 6 * x01 * (1 - x01) / (2 * Math.PI);
            const dl = Math.hypot(dX, dY, dZ);
            FX = dX / dl; FY = dY / dl; FZ = dZ / dl;
            k = (a * b * ct + b * b) / Math.pow(dX * dX + dZ * dZ, 1.5);
          }
          // quer: waagrecht nach links, senkrecht zur Richtung gestellt
          let LX = -FY * FX, LY = 1 - FY * FY, LZ = -FY * FZ;
          const ll = Math.hypot(LX, LY, LZ); LX /= ll; LY /= ll; LZ /= ll;
          const NX = FY * LZ - FZ * LY, NY = FZ * LX - FX * LZ, NZ = FX * LY - FY * LX;
          o.x = ex + fx * X + lx * Y; o.y = ey + fy * X + ly * Y; o.z = Z;
          o.Fx = fx * FX + lx * FY; o.Fy = fy * FX + ly * FY; o.Fz = FZ;
          o.Lx = fx * LX + lx * LY; o.Ly = fy * LX + ly * LY; o.Lz = LZ;
          o.Nx = fx * NX + lx * NY; o.Ny = fy * NX + ly * NY; o.Nz = NZ;
          o.k = k;
          return o;
        },
        /* Liegt der Punkt im Grundriss des Loopings (plus Rand m)? Für Bäume und Werbetafeln. */
        covers: function (x, y, m) {
          const X = (x - ex) * fx + (y - ey) * fy, Y = (x - ex) * lx + (y - ey) * ly;
          const y0 = Math.min(0, W) - hw - m, y1 = Math.max(0, W) + hw + m;
          return X > -m && X < Math.max(maxX, D) + m && Y > y0 && Y < y1;
        }
      };
      return loop;
    });
    // über Lücken und unter dem Looping liegt keine Fahrbahn
    if (hills.length) for (let i = 0; i < N; i++) if (gap[i]) { hA[i] = 0; hB[i] = 0; }

    // ---------------- Brücken und Kreuzungen
    // span = Abschnitte auf Pfeilern. Wo eine Brücke die Strecke quert, liegen in der Draufsicht zwei Fahrbahnen
    // übereinander. Im Umkreis der Kreuzung (cz) entscheidet darum auch die Höhe, welche gemeint ist.
    const dirt = new Uint8Array(N);                // 1 = Sumpf (Schlamm auf der Fahrbahn)
    (made.dirt || []).forEach(function (d) {
      for (let i = Math.floor(d.s0 / ds); i < Math.ceil(d.s1 / ds); i++) dirt[((i % N) + N) % N] = 1;
    });
    // Furt: alle Abschnitte, deren Fahrbahn unter dem Wasserspiegel liegt
    const rock = new Uint8Array(N);                // 1 = Steinfeld
    (made.rocks || []).forEach(function (d) {
      for (let i = Math.floor(d.s0 / ds); i < Math.ceil(d.s1 / ds); i++) rock[((i % N) + N) % N] = 1;
    });
    const ford = new Uint8Array(N);
    let fordLevel = 0;
    (made.fords || []).forEach(function (f) {
      fordLevel = f.level;
      for (let i = Math.floor((f.s0 - 14) / ds); i < Math.ceil((f.s1 + 14) / ds); i++) {   // zwischen den Dammkronen
        const k = ((i % N) + N) % N;
        if (hA[k] < f.level - 0.01 || hB[k] < f.level - 0.01) ford[k] = 1;
      }
    });
    const span = new Uint8Array(N), cz = new Uint8Array(N), crossings = [];
    (made.bridges || []).forEach(function (bd) {
      const i0 = idxOf(bd.s0), i1 = idxOf(bd.s1);
      for (let i = i0; i < i1; i++) span[i % N] = 1;
      let best = Infinity, bi = 0, bj = 0;
      for (let i = i0; i < i1; i++) {
        for (let j = 0; j < N; j++) {
          if (span[j]) continue;
          const dx = px[i % N] - px[j], dy = py[i % N] - py[j], d = dx * dx + dy * dy;
          if (d < best) { best = d; bi = i % N; bj = j; }
        }
      }
      if (best > hw * hw) return;                    // die Brücke quert nichts
      const R = 45, cx = px[bi], cy = py[bi];
      for (let i = 0; i < N; i++) if (Math.hypot(px[i] - cx, py[i] - cy) < R) cz[i] = 1;
      crossings.push({ x: cx, y: cy, h: hA[bi], low: hA[bj], top: bi, under: bj, radius: R });
    });
    const zoned = crossings.length > 0;
    /* Sprung über die eigene Strecke (jumps[].over): Auch dort liegen in der Draufsicht zwei Fahrbahnen übereinander.
     * over: 1 = Strasse unten, 2 = Rampe, Lücke und Landung; overH = Höhe, in der man dort unterwegs ist (über der Lücke
     * die Flughöhe von der Kante zur Landung). Wer unten fährt, sieht nichts, was mehr als 1.5 m über ihm liegt. */
    const over = new Uint8Array(N), overH = new Float32Array(N), overs = [];
    jumps.forEach(function (j) {
      if (!j.over) return;
      const nAll = (j.end - j.start + N) % N, nGap = (j.gapEnd - j.lip + N) % N, mid = (j.lip + (nGap >> 1)) % N;
      for (let k = 0; k <= nAll; k++) {
        const i = (j.start + k) % N, g = (i - j.lip + N) % N;
        over[i] = 2; overH[i] = gap[i] ? j.height + (j.landH - j.height) * g / nGap : hA[i];
      }
      let best = Infinity, bj = 0;
      for (let i = 0; i < N; i++) {
        const d = Math.hypot(px[i] - px[mid], py[i] - py[mid]);
        if (!over[i] && d < best) { best = d; bj = i; }
      }
      for (let k = -30; k <= 30; k++) { const i = (bj + k + N) % N; if (!over[i]) over[i] = 1; }
      overs.push({ x: px[bj], y: py[bj], under: bj, jump: j });
    });
    const stacked = overs.length > 0;

    /* Höhe aus der Querneigung b an der seitlichen Position off (positiv = links der Mittellinie) */
    const bankH = function (b, off) {
      if (b === 0) return 0;
      const sg = b > 0 ? 1 : -1, u = clamp((off * sg + hw) / width, 0, 1.1);
      return Math.abs(b) * BANK_H * u * u;
    };

    const tmp = { dist: 0, idx: 0, seg: 0, t: 0, nx: 0, ny: 0 };
    const track = {
      name: def.name, N: N, ds: ds, px: px, py: py, tx: tx, ty: ty, curv: curv, width: width, length: length,
      bbox: { minX: minX, maxX: maxX, minY: minY, maxY: maxY },
      gap: gap, bank: bank, dirt: dirt, ford: ford, fordLevel: fordLevel, rock: rock, jumps: jumps, loops: loops, loopAt: loopAt, span: span, crossings: crossings, over: over, overs: overs, bankK: bankK, bankHeight: BANK_H, bankSlope: BANK_SLOPE, bankCurv: 1 / (made.bankRadius || 55), closeError: made.closeError || 0,
      hasHeight: jumps.length > 0 || made.banks.length > 0 || hills.length > 0 || loops.length > 0,
      high: hills.length > 0 || loops.length > 0,       // echte Höhenunterschiede: die Kamera von oben fährt mit
      area: made.area || 0,                             // Testfläche: Radius der Scheibe um (0, 0), sonst 0
      crest: !!made.crest,                              // Kuppen heben das Auto ab, Gefälle beschleunigt
      /* Abstand eines Punkts zur Mittellinie, Index des nächsten Stützpunkts und Richtung nach aussen.
       * seg/t: Abschnitt und Lage darin (0..1). z = Höhe des Punkts: an einer Kreuzung gilt damit die Fahrbahn
       * auf der eigenen Höhe (Brücke oder Strasse darunter). Ohne z zählt nur die Draufsicht. */
      nearest: function (x, y, out, z) {
        let best = Infinity, bi = 0;
        const byHeight = zoned && z !== undefined, byLevel = stacked && z !== undefined;
        for (let i = 0; i < N; i++) {
          const dx = x - px[i], dy = y - py[i];
          let d = dx * dx + dy * dy;
          if (byHeight && cz[i]) {
            const dz = hA[i] - z;
            if (dz > 1.5) continue;              // liegt über dem Auto (Brücke): wer darunter fährt oder fliegt, meint die Strasse
            d += 4 * dz * dz;
          }
          if (byLevel && over[i]) {
            if (over[i] === 2) { if (overH[i] - z > 1.5) continue; }   // liegt über dem Auto
            else if (z > 0) d += 4 * z * z;                            // Strasse unten, das Auto ist darüber
          }
          if (d < best) { best = d; bi = i; }
        }
        best = (x - px[bi]) * (x - px[bi]) + (y - py[bi]) * (y - py[bi]);
        // auf die beiden angrenzenden Segmente projizieren
        let bd = best, bqx = px[bi] - x, bqy = py[bi] - y, seg = bi, st = 0;
        for (let s = -1; s <= 0; s++) {
          const i0 = (bi + s + N) % N, i1 = (i0 + 1) % N;
          const ex = px[i1] - px[i0], ey = py[i1] - py[i0];
          const t = Math.max(0, Math.min(1, ((x - px[i0]) * ex + (y - py[i0]) * ey) / (ex * ex + ey * ey)));
          const qx = px[i0] + ex * t - x, qy = py[i0] + ey * t - y;
          const d2 = qx * qx + qy * qy;
          if (d2 < bd) { bd = d2; bqx = qx; bqy = qy; seg = i0; st = t; }
        }
        out.dist = Math.sqrt(bd); out.idx = bi; out.seg = seg; out.t = st;
        // Richtung von der Mittellinie zum Punkt (für die Leitplanken)
        if (out.dist > 1e-6) { out.nx = -bqx / out.dist; out.ny = -bqy / out.dist; } else { out.nx = 0; out.ny = 0; }
        return out;
      },
      onTrack: function (x, y) {
        return track.nearest(x, y, tmp).dist <= width / 2;
      },
      /* Höhe der Fahrbahn am Anfang (end 0) oder Ende (end 1) von Abschnitt i, seitlich bei off. Für den Aufbau der Szene. */
      hAt: function (i, end, off) {
        return (end ? hB[i] : hA[i]) + bankH(bank[(i + end) % N], off);
      },
      /* Fahrbahn unter einem Punkt: Höhe h, Lücke gap, Quergefälle gl (Höhenänderung pro Meter nach links),
       * Richtung nach links (lx, ly), Abschnitt seg und seitliche Position lat.
       * Dazu Steigung hs und Wölbung hc entlang der Strecke und loop (Nummer des Loopings, 0 = keiner).
       * z wie bei nearest. */
      surface: function (x, y, out, z) {
        track.nearest(x, y, tmp, z);
        const i = tmp.seg, t = tmp.t, k = tmp.idx;
        const lx = -ty[k], ly = tx[k];
        const lat = tmp.dist * (tmp.nx * lx + tmp.ny * ly >= 0 ? 1 : -1);
        const b = bank[i] + (bank[(i + 1) % N] - bank[i]) * t;
        let h = hA[i] + (hB[i] - hA[i]) * t, gl = 0;
        if (b !== 0) {
          const sg = b > 0 ? 1 : -1, u = clamp((lat * sg + hw) / width, 0, 1.1);
          h += Math.abs(b) * BANK_H * u * u;
          gl = sg * Math.abs(b) * BANK_H * 2 * u / width;
        }
        out.h = h; out.gap = gap[i] === 1; out.gap = out.gap && Math.abs(lat) <= hw + 1;
        out.gl = gl; out.b = b; out.lx = lx; out.ly = ly; out.seg = i; out.lat = lat;
        out.hs = (hB[i] - hA[i]) / ds; out.hc = hcv[i] + (hcv[(i + 1) % N] - hcv[i]) * t; out.loop = loopAt[i];
        return out;
      }
    };
    return track;
  }

  DS.TRACKS = TRACKS;
  DS.buildTrack = buildTrack;
})(window.DS = window.DS || {});
