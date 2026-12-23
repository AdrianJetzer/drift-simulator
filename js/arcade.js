/* Drift-Simulator – Arcade-Fahrmodell (Kart-Stil)
 *
 * Keine Reifenphysik. Das Auto hat eine Blickrichtung (psi) und eine Fahrtrichtung (theta).
 * Die Fahrtrichtung läuft der Blickrichtung hinterher; wie schnell, bestimmt der Grip.
 * Im Drift ist der Grip tief und die Fahrtrichtung bleibt um einen Grundwinkel versetzt,
 * dadurch fährt das Auto quer durch die Kurve, ohne sich je wegzudrehen.
 *
 * Drift startet automatisch ab einer Querbeschleunigung. Die frühere Drift-Taste (inp.handbrake, gehalten) hat der
 * Benutzer entfernen lassen: main.js gibt sie im Arcade-Modus nicht mehr weiter, der Code dafür ist noch da.
 * Langes Driften lädt einen Boost in drei Stufen, der beim Beenden des Drifts zündet.
 */
(function (DS) {
  'use strict';

  const G = 9.81, RAD = Math.PI / 180;
  const SWITCH_IN = 0.4;                     // Anteil von driftSwitch für den Aufbau des neuen Drifts
  const RESET_T = 0.1;                       // so schnell ist der Drift weg, wenn die Nase gerade ist (s)
  const HOP = 0.22;                          // Dauer des Hüpfers beim Drift-Start (s)
  const clamp = function (x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); };
  const wrap = function (a) {
    while (a > Math.PI) a -= 2 * Math.PI;
    while (a < -Math.PI) a += 2 * Math.PI;
    return a;
  };

  function createCar() {
    return {
      theta: 0, s: 0, omega: 0, steerS: 0, dk: 0, off: 0,
      drift: false, driftHeld: false, driftDir: 1, exitT: 0, swT: 0, holdT: 0,
      charge: 0, level: 0, boostT: 0, boostMax: 1, boostLevel: 0, hopT: 0
    };
  }

  /* Zustand aus dem Simulationsmodus übernehmen */
  function sync(c) {
    const sp = Math.hypot(c.vx, c.vy);
    c.theta = sp > 1 ? Math.atan2(c.vy, c.vx) : c.psi;
    c.s = Math.abs(wrap(c.psi - c.theta)) > Math.PI / 2 ? -sp : sp;
    if (c.s < 0) c.theta = wrap(c.theta + Math.PI);
    c.drift = false; c.driftHeld = false; c.dk = 0; c.off = 0; c.charge = 0; c.level = 0; c.boostT = 0; c.steerS = 0;
  }

  function derive(p) {
    const L = DS.WHEELBASE;
    return {
      L: L, a: L / 2, b: L / 2,
      vmax: p.maxSpeed / 3.6,
      accel: p.accel * G,
      regen: p.regen * G,
      brake: p.brake * G,
      turnRadius: p.turnRadius,
      turnRate: p.turnRate * RAD,
      airSteer: p.airSteer * RAD,
      hsSteer: p.hsSteer / 100,
      steerResp: p.steerResp,
      gripNormal: p.gripNormal,
      expo: p.steerExpo / 100,
      driftG: p.driftG,
      autoDrift: p.driftG < 7.95,
      minDrift: p.minDrift / 3.6,
      driftHold: p.driftHold === undefined ? 0.25 : p.driftHold,
      driftAngle: p.driftAngle * RAD,
      gripDrift: p.gripDrift,
      maxAngle: p.maxAngle * RAD,
      driftTurn: p.driftTurn / 100,
      driftRange: (p.driftRange === undefined ? 100 : p.driftRange) / 100,   // nur für die frühere Drift-Taste
      driftDirect: p.driftDirect / 100,
      driftDrag: p.driftDrag / 100,
      driftFade: Math.max(0.05, p.driftFade),
      driftSwitch: Math.max(0.05, p.driftSwitch === undefined ? 0.8 : p.driftSwitch),
      counterFull: 0.35,                                   // so weit gegengelenkt (Stick), ist der Driftwinkel ganz weg
      counterRate: 0.9,                                    // so schnell dreht die Nase dabei gerade (rad/s, rund 52 °/s)
      boost: p.boost / 100,
      boostCharge: p.boostCharge,
      steerMax: 35 * RAD
    };
  }

  function endDrift(c, P) {
    // Steht die Karosserie noch nicht so quer, wie der Grundwinkel verlangt (Drift eben erst begonnen oder
    // gerade die Seite gewechselt), gilt ab jetzt der Winkel, den das Auto wirklich hat.
    // Sonst springt die Fahrtrichtung dem Rest nach und reisst das Auto zur Seite.
    if (wrap(c.psi - c.off - c.theta) * c.driftDir < 0) c.off = wrap(c.psi - c.theta);
    if (c.level > 0 && P.boost > 0) {
      c.boostMax = 0.5 + 0.5 * c.level;
      c.boostT = c.boostMax;
      c.boostLevel = c.level;
    }
    c.drift = false; c.driftHeld = false; c.charge = 0; c.level = 0; c.exitT = 0;
  }

  /* Ein Zeitschritt.
   * inp: { steer -1..1 (rechts positiv), throttle 0..1, brake 0..1, handbrake = Drift-Taste }
   * surf: nicht mehr verwendet, die Leitplanken halten das Auto auf dem Asphalt */
  function step(c, P, inp, dt, surf) {
    c.steerS += (inp.steer - c.steerS) * Math.min(1, P.steerResp * dt);
    const st = c.steerS, btn = !!inp.handbrake;
    let s = c.s;
    const s0 = s, as = Math.abs(s);
    const hs = 1 - (1 - P.hsSteer) * clamp(as / P.vmax, 0, 1);
    const kin = as / P.turnRadius;                       // engster Wendekreis bei tiefem Tempo
    const wNorm = Math.min(kin, P.turnRate * hs);
    const latCmd = as * Math.abs(st) * wNorm / G;        // gewünschte Querbeschleunigung in g
    let beta = wrap(c.psi - c.theta);                    // > 0: Nase zeigt links der Fahrtrichtung

    // ---------------- Drift-Zustand
    // Die Taste rastet die Seite ein, auf die der Stick zeigt, nicht die der geglätteten Lenkung:
    // die hinkt beim schnellen Umlenken nach, und sonst rastet die alte Seite ein.
    // Steht der Stick beim Drücken noch in der Mitte, wartet die Taste, bis er eine Seite zeigt.
    const raw = inp.steer, rawSide = Math.abs(raw) > 0.2 ? (raw < 0 ? 1 : -1) : 0;
    const hold = btn && rawSide !== 0;
    const swLen = SWITCH_IN * P.driftSwitch;             // zweiter Teil des Seitenwechsels: aus der Geraden in den neuen Drift
    let wantSwitch = false;                              // Stick verlangt einen Drift zur anderen Seite
    if (!c.drift) {
      // Haltezeit: Die Querbeschleunigung muss P.driftHold Sekunden lang zur selben Seite reichen. Kurz nach einem Drift
      // (dk noch über 0.5) entfällt sie, damit Drift an Drift ohne Grip-Phase dazwischen geht.
      const wants = P.autoDrift && latCmd > P.driftG && s > P.minDrift, side = st < 0 ? 1 : -1;
      c.holdT = wants ? (side === c.holdSide ? c.holdT : 0) + dt : 0;
      c.holdSide = side;
      const auto = wants && (c.holdT >= P.driftHold || c.dk > 0.5);
      if (s > P.minDrift && Math.abs(st) > 0.2 && (hold || auto)) {
        c.drift = true; c.driftHeld = hold; c.driftDir = hold ? rawSide : (st < 0 ? 1 : -1);
        c.charge = 0; c.level = 0; c.exitT = 0; c.caught = false; c.holdT = 0; c.quick = false; c.wide = false; c.swing = 0;
        if (hold) c.hopT = HOP;
      }
    } else if (c.driftHeld) {
      if (!btn || s < P.minDrift * 0.6) endDrift(c, P);
    } else {
      if (hold) { c.driftHeld = true; c.driftDir = rawSide; }   // Taste während des Drifts: Seite des Sticks einrasten
      else {
        // Seite nur wechseln, wenn auf der neuen Seite auch weitergedriftet wird. Leichtes Gegenlenken
        // beim Herauskommen stellt das Auto gerade und beginnt keinen Drift zur anderen Seite.
        if (Math.abs(st) > 0.2 && latCmd > P.driftG) {   // gleiche Schwelle wie aus der Geradeausfahrt
          const nd = st < 0 ? 1 : -1;
          // Die Seite wechselt erst, wenn das Auto durch das Gegenlenken gerade steht; bis dahin fängt es den Drift ab
          wantSwitch = nd !== c.driftDir;
          // Gerade heisst: die Nase zeigt in die Fahrtrichtung (beta), nicht erst wenn auch `off` ausgeklungen ist. Sonst fuhr
          // das Auto zwischen zwei Drifts über eine halbe Sekunde mit Grip («fängt erst später mit dem Drift an»).
          if (wantSwitch && (Math.abs(c.off) < 1.5 * RAD || beta * c.driftDir <= 0)) {
            c.swT = swLen; c.driftDir = nd; wantSwitch = false; c.wide = false;
            c.off = beta;                            // steht gerade: gleiche Lage wie beim Einlenken aus der Geradeausfahrt
            c.swing = c.catchV || 0;                 // die Drehung vom Abfangen läuft weich aus statt abzubrechen
          }
        }
        c.exitT = latCmd < 0.5 * P.driftG ? c.exitT + dt : 0;
        if (c.exitT > 0.25 || s < P.minDrift * 0.6) endDrift(c, P);
      }
    }
    // Nase wieder gerade: Der Drift ist sofort vorbei (Wunsch: «Drift zu reseten, sobald die Nase gerade ist»), die
    // Ausklingzeit gilt nur, solange das Auto noch quer steht. Verlangt der Stick einen Drift zur anderen Seite, hat oben
    // schon der Seitenwechsel übernommen. Mit gehaltener Drift-Taste nie. In RESET_T statt schlagartig, sonst ruckt es.
    if (beta * c.driftDir > 6 * RAD && (c.drift || c.dk > 0)) c.wide = true;      // stand in diesem Drift schon quer
    if (c.wide && !c.driftHeld && !wantSwitch && c.swT <= 0 && beta * c.driftDir < 1 * RAD) {
      if (c.drift) endDrift(c, P);
      c.off = beta; c.quick = true; c.wide = false; c.swing = c.catchV || 0;
    }
    if (c.swT > 0) c.swT = c.drift ? Math.max(0, c.swT - dt) : 0;
    // Seitenwechsel im Drift: Grundwinkel und Karosserie schwenken in P.driftSwitch Sekunden auf die neue Seite,
    // weich an- und auslaufend. Vorher riss eine feste Rate die Karosserie mit bis 190 °/s herum («zu ruckartig»).
    const swU = c.swT > 0 ? 1 - c.swT / swLen : 1;
    const swTarget = c.swT > 0 ? 2 * P.driftAngle / swLen * (0.25 + 1.2 * Math.sin(Math.PI * swU)) : 12;
    // nach dem Wechsel wächst die Grenze nur langsam wieder, sonst gäbe es am Ende einen neuen Ruck
    c.swLim = Math.min(swTarget, (c.swLim === undefined ? 12 : c.swLim) + 3 * dt);
    const swLim = c.swLim;
    if (c.drift) c.dk += (1 - c.dk) * Math.min(1, 10 * dt);
    else c.dk = Math.max(0, c.dk - dt / (c.quick ? Math.min(RESET_T, P.driftFade) : P.driftFade));
    const dk = c.dk;

    // ---------------- Drehung der Karosserie
    let omega;
    if (c.drift && c.driftHeld) {
      // Kart-Stil: dreht immer in Drift-Richtung, der Stick macht den Bogen enger oder weiter
      const inDir = clamp(-st * c.driftDir, -1, 1);
      const f = 1 + P.driftRange * (inDir > 0 ? 0.6 : 0.9) * inDir;
      omega = c.driftDir * Math.min(kin, P.turnRate * hs * P.driftTurn) * f;
    } else {
      omega = -st * Math.min(kin, P.turnRate * hs * (1 + (P.driftTurn - 1) * dk)) * (s < 0 ? -1 : 1);
    }
    c.psi += omega * dt;

    // ---------------- Fahrtrichtung folgt der Blickrichtung
    const prevTheta = c.theta;
    const grip = P.gripNormal + (P.gripDrift - P.gripNormal) * dk;
    // Grundwinkel im Drift; wechselt die Seite weich statt schlagartig.
    // Nach dem Drift klingt er nur noch ab: er wächst nicht mehr und wechselt die Seite nicht.
    let offT = c.drift ? c.driftDir * P.driftAngle * dk
      : Math.sign(c.off) * Math.min(Math.abs(c.off), P.driftAngle * dk);
    // Gegenlenken fängt den Drift ab (Wunsch: «wenn ich gegen rechts lenke, dann schiebt es das Kart irgendwie komisch nach
    // rechts vorne … speziell bei kleinen Lenkbewegungen»): Der Driftwinkel schrumpft mit dem Gegenlenken, und zwar indem
    // die Karosserie gerade dreht, nicht die Fahrtrichtung. Gilt nicht, wenn die Drift-Seite schon gewechselt hat.
    const offSide = Math.sign(c.off);
    const counter = !c.driftHeld && offSide !== 0 && (!c.drift || c.driftDir === offSide) ? clamp(st * offSide / P.counterFull, 0, 1) : 0;
    if (counter > 0) c.caught = true;
    // abgefangen: der Winkel wächst nicht wieder, bis man wieder deutlich in den Drift lenkt oder die Seite wechselt
    if (c.caught) {
      if (st * offSide < -0.3 || c.swT > 0) c.caught = false;
      else if (Math.abs(offT) > Math.abs(c.off)) offT = c.off;
    }
    // Das normale Ausklingen läuft immer. Es darf nicht vom Gegenlenken abhängen: Die geglättete Lenkung wird nach dem
    // Loslassen nie ganz 0, sonst bliebe das Auto für immer schräg hängen (Fehler in v76).
    const offRate = Math.min(2.5, swLim);
    c.off += clamp(offT - c.off, -offRate * dt, offRate * dt);
    if (counter > 0) {                               // das Abfangen kommt dazu: weich an- und auslaufend
      c.cr = Math.min(P.counterRate * clamp(counter * 1.5, 0, 1), (c.cr || 0) + 4 * dt);
      const r = Math.min(c.cr * (wantSwitch ? clamp(0.8 / P.driftSwitch, 0.5, 3) : 1), swLim), goal = wantSwitch ? 0 : offT * (1 - counter);
      const d = clamp((goal - c.off) * Math.min(1, 5 * dt), -r * dt, r * dt);
      c.catchV = d * offSide < 0 ? d / dt : 0;
      if (d * offSide < 0) { c.off += d; c.psi += d; }   // die Nase dreht in die Fahrtrichtung, die Fahrtrichtung bleibt
    } else { c.cr = 0; c.catchV = 0; }
    if (c.swing) {
      c.psi += c.swing * dt;
      c.swing *= Math.exp(-7 * dt);
      if (Math.abs(c.swing) < 0.002) c.swing = 0;
    }
    // Direktheit: ein Teil der Drehung geht im Drift sofort in die Fahrtrichtung, der Bogen folgt dem Stick ohne Verzug.
    // Beim Gegenlenken und am Anfang eines Seitenwechsels nicht: dort dreht zuerst die Karosserie, die Fahrtrichtung folgt.
    c.theta += omega * dt * P.driftDirect * dk * (1 - counter);
    const err = wrap(c.psi - c.off - c.theta);
    let chase = err * Math.min(1, grip * dt);
    if (c.drift && err * c.driftDir < 0) {
      // beim Anstellen nicht nach aussen wegdrehen: stattdessen stellt sich die Karosserie quer.
      // Beim Gegenlenken weich ausgeblendet, sonst hält sie die Fahrtrichtung fest und die Nase quer.
      const w = 1 - clamp(counter * 4, 0, 1);
      chase *= 1 - w;
      c.psi -= clamp(err * Math.min(1, 6 * dt), -swLim * dt, swLim * dt) * w;
    }
    c.theta += chase;
    beta = wrap(c.psi - c.theta);
    if (Math.abs(beta) > P.maxAngle) {
      beta = Math.sign(beta) * P.maxAngle;
      c.theta = c.psi - beta;
    }
    if (as < 0.5) { c.theta = c.psi; beta = 0; }
    const dTheta = wrap(c.theta - prevTheta);

    // ---------------- Tempo
    if (c.boostT > 0) c.boostT -= dt;
    const boosting = c.boostT > 0;
    const turbo = c.turbo || 0;                      // Power-Up «Turbo»: Anteil mehr Höchsttempo, setzt main.js
    const vmax = P.vmax * (boosting ? 1 + P.boost : 1) * (1 + turbo);
    const thr = inp.throttle, brk = inp.brake;
    const room = Math.max(0, 1 - (s / vmax) * (s / vmax));
    let a = 0, driving = false;
    if (thr > 0.02) {
      if (s < -0.3) a += thr * P.brake;
      else { a += thr * P.accel * room; driving = true; }
    }
    if (brk > 0.02) {
      if (s > 0.3) a -= brk * P.brake;
      else {
        const vr = 0.3 * P.vmax;
        a -= brk * P.accel * 0.7 * Math.max(0, 1 - (s / vr) * (s / vr));
        driving = true;
      }
    }
    if (boosting && s >= 0) a += P.accel * 1.2 * room;
    if (turbo > 0 && thr > 0.02 && s >= 0) a += thr * P.accel * 4 * turbo * room;
    // Widerstände wirken immer gegen die Bewegung und halten bei 0 an
    let res = 0.15;
    // Motorbremse bei Gas weg: bremst bis zum Stillstand. Mit wenig Gas laesst sie das Auto noch anrollen.
    if (brk <= 0.02) res += P.regen * (1 - clamp(thr * 4, 0, 1)) * (thr > 0.02 ? clamp(as / 3, 0, 1) : 1);
    res += P.driftDrag * Math.abs(Math.sin(beta)) * as * 0.6;
    if (as > vmax) res += (as - vmax) * 2.5;
    s += a * dt;
    const dec = res * dt;
    if (Math.abs(s) <= dec) s = driving ? s : 0;
    else s -= Math.sign(s) * dec;

    // ---------------- Boost-Ladung
    if (c.drift) {
      if (Math.abs(beta) > 8 * RAD) c.charge += dt;
      c.level = P.boost > 0 ? Math.min(3, Math.floor(c.charge / P.boostCharge)) : 0;   // ohne Boost keine Ladung
    }
    if (c.hopT > 0) c.hopT = Math.max(0, c.hopT - dt);

    // ---------------- Position und Telemetrie
    c.s = s;
    const ct = Math.cos(c.theta), sn = Math.sin(c.theta);
    c.vx = ct * s; c.vy = sn * s;
    c.x += c.vx * dt; c.y += c.vy * dt;
    c.omega = omega; c.r = omega;
    c.speed = Math.abs(s);
    c.u = s * Math.cos(beta); c.v = -s * Math.sin(beta);
    c.beta = c.speed > 1.5 ? -beta : 0;
    c.latG = s * dTheta / dt / G;
    c.longG = (s - s0) / dt / G;
    const sl = clamp((Math.abs(beta) - 6 * RAD) / (20 * RAD), 0, 1) * clamp(c.speed / 8, 0, 1);
    c.slideR = sl; c.slideF = sl * 0.5;
    c.sF = 0; c.sR = 0; c.spinF = 0; c.spinR = 0;
    // Vorderräder: Lenkeinschlag, im Drift zeigen sie in Fahrtrichtung
    const tgt = clamp(-st * P.steerMax * (1 - 0.5 * sl) - beta * sl * 0.9, -50 * RAD, 50 * RAD);
    c.delta += (tgt - c.delta) * Math.min(1, 18 * dt);
  }

  DS.Arcade = { createCar: createCar, step: step, derive: derive, sync: sync, HOP: HOP };
})(window.DS = window.DS || {});
