/* Drift-Simulator – Fahrphysik
 *
 * Einspurmodell (Vorder- und Hinterachse) mit:
 *  - Reifenkennlinie über den Schräglaufwinkel (Anstieg bis zum Limit, danach Abfall auf Gleitreibung)
 *  - Kammscher Kreis: Antriebs- und Bremskraft kosten Seitenführung
 *  - dynamische Achslasten (Lastverlagerung beim Bremsen und Beschleunigen)
 *  - blockierende Hinterräder bei gezogener Handbremse
 *
 * Koordinaten: x nach rechts, y nach oben, psi im Gegenuhrzeigersinn.
 * Im Fahrzeug: u = vorwärts, v = nach links. Lenkwinkel delta positiv = links.
 */
(function (DS) {
  'use strict';

  const G = 9.81;
  const clamp = function (x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); };

  /* Normierte Reifenkennlinie: s = Schräglaufwinkel / Winkel am Limit */
  function tireCurve(s, slide, sharp) {
    if (s < 1) return Math.sin(s * Math.PI / 2);
    return slide + (1 - slide) * Math.exp(-(s - 1) * sharp);
  }

  function createCar() {
    return {
      x: 0, y: 0, psi: 0, vx: 0, vy: 0, r: 0, delta: 0, axS: 0,
      // Telemetrie
      u: 0, v: 0, speed: 0, beta: 0, latG: 0, longG: 0,
      sF: 0, sR: 0, slideF: 0, slideR: 0, spinF: 0, spinR: 0, Nf: 0, Nr: 0
    };
  }

  const AF = { fx: 0, fy: 0, s: 0, slide: 0, spin: 0 };
  const AR = { fx: 0, fy: 0, s: 0, slide: 0, spin: 0 };

  /* Kräfte einer Achse im Radkoordinatensystem.
   * vlong/vlat: Geschwindigkeit des Radaufstandspunkts längs/quer zum Rad
   * N: Achslast, mu: Reibwert, fDrive: Antriebskraft, fBrake: Bremskraft (Betrag)
   * lock: 0..1 Anteil blockiert (Handbremse), mEff: wirksame Masse an der Achse */
  function axle(o, vlong, vlat, N, mu, fDrive, fBrake, lock, mEff, P, dt) {
    o.fx = 0; o.fy = 0; o.s = 0; o.slide = 0; o.spin = 0;
    const cap = mu * N;
    if (cap < 1e-6) return;

    // --- rollendes Rad
    let bx = 0;
    if (fBrake > 0 && Math.abs(vlong) > 1e-4) {
      bx = -Math.sign(vlong) * Math.min(fBrake, 0.9 * mEff * Math.abs(vlong) / dt);
    }
    let fx = fDrive + bx;
    let ratio = Math.abs(fx) / cap;
    let spin = 0;
    if (ratio > 1) {                       // Rad dreht durch oder blockiert
      spin = Math.min(1, ratio - 1);
      fx = Math.sign(fx) * cap * (1 - (1 - P.slide) * spin);
      ratio = 1;
    }
    const k = P.circle * ratio;
    const latCap = cap * Math.sqrt(1 - k * k);
    const alpha = Math.atan2(vlat, Math.abs(vlong));
    const s = Math.abs(alpha) / P.peak;
    let fy = latCap * tireCurve(s, P.slide, P.sharp);
    // nie mehr Kraft, als nötig ist, um die Quergeschwindigkeit abzubauen (stabil bei tiefem Tempo)
    fy = Math.min(fy, 0.9 * mEff * Math.abs(vlat) / dt);
    if (vlat > 0) fy = -fy;

    const gate = clamp((Math.abs(vlat) - 0.8) / 4, 0, 1);   // Rutschen zaehlt erst ab spuerbarer Gleitgeschwindigkeit
    let slide = clamp((s - 1) / 1.2, 0, 1) * gate;
    const sp = Math.hypot(vlong, vlat);
    if (spin > 0) slide = Math.max(slide, spin * clamp(0.5 + sp / 6, 0, 1));

    // --- blockiertes Rad: Reibkraft genau gegen die Gleitrichtung
    if (lock > 0 && sp > 1e-4) {
      const F = Math.min(cap * P.slide, 0.9 * mEff * sp / dt);
      fx = fx * (1 - lock) - lock * F * vlong / sp;
      fy = fy * (1 - lock) - lock * F * vlat / sp;
      slide = Math.max(slide, lock * clamp(sp / 3, 0, 1));
    }

    o.fx = fx; o.fy = fy; o.s = s * clamp((sp - 0.5) / 1.5, 0, 1); o.slide = slide; o.spin = spin;
  }

  /* Ein Zeitschritt.
   * inp: { steer -1..1 (rechts positiv), throttle 0..1, brake 0..1, handbrake bool }
   * surfF/surfR: Grip-Faktor des Untergrunds pro Achse (1 = Asphalt) */
  function step(c, P, inp, dt, surfF, surfR) {
    const cos = Math.cos(c.psi), sin = Math.sin(c.psi);
    const u = c.vx * cos + c.vy * sin;
    const v = -c.vx * sin + c.vy * cos;
    const speed = Math.hypot(u, v);

    // --- Lenkung
    // Voller Stick-Ausschlag entspricht bei Tempo ungefaehr der Haftgrenze:
    // Lenkwinkel fuer die maximal moegliche Kurve plus Reserve fuer den Schraeglaufwinkel.
    const ack = P.L * P.grip * G / Math.max(speed * speed, 1);
    const full = Math.min(P.steerMax, 1.3 * ack + 0.8 * P.peak);
    const lim = P.steerMax + (full - P.steerMax) * P.steerSens;
    // Richtung, in die sich die Vorderachse tatsaechlich bewegt (im Drift zeigt sie nach kurvenaussen)
    const betaF = u > 2 ? clamp((u - 2) / 4, 0, 1) * Math.atan2(v + P.a * c.r, u) : 0;
    // Gegenlenk-Hilfe: richtet die Raeder anteilig in Fahrtrichtung aus. Lenkt man selbst gegen,
    // steht der volle Gegenlenkwinkel zur Verfuegung, auch wenn die Hilfe auf 0 steht.
    const counter = clamp(-inp.steer * Math.sign(betaF), 0, 1);
    let tgt = -inp.steer * lim + betaF * (P.assist + (1 - P.assist) * counter);
    tgt = clamp(tgt, -P.steerMax, P.steerMax);
    const md = P.steerRate * dt;
    c.delta += clamp(tgt - c.delta, -md, md);

    // --- Achslasten mit Lastverlagerung
    const W = P.mass * G;
    const Nf = clamp(W * P.b / P.L - P.mass * c.axS * P.cgH / P.L, 0, W);
    const Nr = W - Nf;

    // --- Gas, Bremse, Rückwärtsgang
    const thr = inp.throttle;
    let brk = inp.brake, rev = 0;
    if (brk > 0.02 && thr < 0.05 && u < 0.6) { rev = brk; brk = 0; }
    const au = Math.abs(u);
    let Fd = thr * Math.min(P.tractionF, P.powerW / Math.max(au, 1));
    if (rev > 0 && u > -14) Fd -= rev * Math.min(0.6 * P.tractionF, 0.35 * P.powerW / Math.max(au, 1));
    const hb = inp.handbrake ? P.hb : 0;
    const FdF = Fd * (1 - P.rearBias);
    const FdR = Fd * P.rearBias * (1 - hb);
    const Fb = brk * P.brakeF;

    // --- Geschwindigkeiten an den Achsen
    const cd = Math.cos(c.delta), sd = Math.sin(c.delta);
    const vfy = v + P.a * c.r;
    const vry = v - P.b * c.r;
    const flong = u * cd + vfy * sd;
    const flat = -u * sd + vfy * cd;

    axle(AF, flong, flat, Nf, P.grip * surfF, FdF, Fb * P.brakeBias, 0, P.mEffF, P, dt);
    axle(AR, u, vry, Nr, P.grip * P.gripRear * surfR, FdR, Fb * (1 - P.brakeBias), hb, P.mEffR, P, dt);

    // --- Kräfte ins Fahrzeugsystem
    const ffx = AF.fx * cd - AF.fy * sd;
    const ffy = AF.fx * sd + AF.fy * cd;
    const ax = (ffx + AR.fx) / P.mass;
    const ay = (ffy + AR.fy) / P.mass;
    const Mz = P.a * ffy - P.b * AR.fy;

    // --- Integration
    c.vx += (ax * cos - ay * sin) * dt;
    c.vy += (ax * sin + ay * cos) * dt;
    const wsp = Math.hypot(c.vx, c.vy);
    if (wsp > 1e-5) {                      // Luft- und Rollwiderstand
      const dec = Math.min((P.dragK * wsp * wsp / P.mass + 0.012 * G) * dt, 0.9 * wsp);
      const f = 1 - dec / wsp;
      c.vx *= f; c.vy *= f;
    }
    c.r += Mz / P.Iz * dt;
    c.psi += c.r * dt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.axS += (ax - c.axS) * Math.min(1, dt / 0.1);

    if (thr < 0.02 && rev < 0.02 && Math.hypot(c.vx, c.vy) < 0.08 && Math.abs(c.r) < 0.05) {
      c.vx = 0; c.vy = 0; c.r = 0;
    }

    // --- Telemetrie
    c.u = u; c.v = v; c.speed = speed;
    c.beta = speed > 1.5 ? Math.atan2(v, Math.abs(u)) : 0;
    c.latG = ay / G; c.longG = ax / G;
    c.sF = AF.s; c.sR = AR.s;
    c.slideF = AF.slide; c.slideR = AR.slide;
    c.spinF = AF.spin; c.spinR = AR.spin;
    c.Nf = Nf; c.Nr = Nr;
  }

  DS.Physics = { createCar: createCar, step: step, tireCurve: tireCurve };
})(window.DS = window.DS || {});
