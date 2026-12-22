/* Drift-Simulator – Parameter, Presets und Umrechnung in SI-Einheiten */
(function (DS) {
  'use strict';

  DS.WHEELBASE = 2.6;      // m
  DS.TRACK_HALF = 0.86;    // m, halbe Spurweite
  DS.G = 9.81;

  const SIM_GROUPS = [
    {
      title: 'Reifen & Grip',
      items: [
        { key: 'grip', label: 'Haftgrenze', min: 0.05, max: 2.5, step: 0.05, def: 1.0, unit: 'g', dec: 2,
          hint: 'Ab dieser Querbeschleunigung beginnen die Reifen zu rutschen. Klein = driftet sofort.' },
        { key: 'gripRear', label: 'Grip hinten', min: 50, max: 130, step: 1, def: 90, unit: '%', dec: 0,
          hint: 'Relativ zu vorne. Unter 100 % bricht das Heck früher aus, darüber schiebt das Auto über die Vorderräder.' },
        { key: 'slide', label: 'Grip im Rutschen', min: 20, max: 100, step: 1, def: 80, unit: '%', dec: 0,
          hint: 'Wie viel Haftung beim Gleiten übrig bleibt. Tief = rutscht lange weiter und dreht sich leicht.' },
        { key: 'peak', label: 'Schräglaufwinkel am Limit', min: 2, max: 20, step: 0.5, def: 8, unit: '°', dec: 1,
          hint: 'Klein = direkt und nervös, gross = weich und gutmütig.' },
        { key: 'sharp', label: 'Abriss-Schärfe', min: 0.1, max: 5, step: 0.1, def: 1.2, unit: '', dec: 1,
          hint: 'Wie schlagartig die Haftung nach dem Limit abfällt.' }
      ]
    },
    {
      title: 'Antrieb & Bremsen',
      items: [
        { key: 'power', label: 'Motorleistung', min: 50, max: 1000, step: 10, def: 300, unit: 'PS', dec: 0,
          hint: 'Bestimmt die Beschleunigung bei höherem Tempo.' },
        { key: 'traction', label: 'Anzugskraft', min: 0.2, max: 2, step: 0.05, def: 0.8, unit: 'g', dec: 2,
          hint: 'Maximale Antriebskraft bei tiefem Tempo. Hoch = Räder drehen durch.' },
        { key: 'rearBias', label: 'Antrieb hinten', min: 0, max: 100, step: 5, def: 60, unit: '%', dec: 0,
          hint: '0 = Frontantrieb, 50 = Allrad, 100 = Heckantrieb.' },
        { key: 'circle', label: 'Grip-Verlust durch Gas/Bremse', min: 0, max: 100, step: 1, def: 90, unit: '%', dec: 0,
          hint: 'Wie stark Gasgeben und Bremsen die Seitenführung reduziert (Kammscher Kreis). Hoch = Powerslides.' },
        { key: 'brake', label: 'Bremskraft', min: 0.2, max: 2, step: 0.05, def: 0.9, unit: 'g', dec: 2,
          hint: 'Maximale Verzögerung bei voll gedrücktem L2.' },
        { key: 'brakeBias', label: 'Bremsbalance vorne', min: 30, max: 90, step: 1, def: 70, unit: '%', dec: 0,
          hint: 'Weniger vorne = Hinterräder blockieren früher, das Heck wird beim Anbremsen leicht.' },
        { key: 'handbrake', label: 'Handbrems-Wirkung', min: 0, max: 100, step: 5, def: 100, unit: '%', dec: 0,
          hint: '100 % blockiert die Hinterräder vollständig.' }
      ]
    },
    {
      title: 'Fahrzeug',
      items: [
        { key: 'mass', label: 'Masse', min: 600, max: 2500, step: 10, def: 1250, unit: 'kg', dec: 0,
          hint: 'Schwerer = träger beim Beschleunigen (Leistungsgewicht).' },
        { key: 'weightFront', label: 'Gewicht vorne', min: 35, max: 65, step: 1, def: 53, unit: '%', dec: 0,
          hint: 'Mehr Gewicht vorne = stabiler, mehr hinten = Heck pendelt stärker.' },
        { key: 'cgHeight', label: 'Schwerpunkthöhe', min: 0, max: 1.2, step: 0.05, def: 0.5, unit: 'm', dec: 2,
          hint: 'Bestimmt die Lastverlagerung: Bremsen entlastet das Heck, Gas belastet es.' },
        { key: 'yawInertia', label: 'Gierträgheit', min: 0.4, max: 3, step: 0.05, def: 1.0, unit: '×', dec: 2,
          hint: 'Hoch = dreht träge ein, driftet dafür ruhiger. Tief = zackig.' },
        { key: 'drag', label: 'Luftwiderstand', min: 0, max: 2.5, step: 0.05, def: 0.7, unit: 'm²', dec: 2,
          hint: 'cW × Fläche. Begrenzt die Höchstgeschwindigkeit.' }
      ]
    },
    {
      title: 'Lenkung',
      items: [
        { key: 'steerMax', label: 'Max. Lenkwinkel', min: 10, max: 60, step: 1, def: 35, unit: '°', dec: 0,
          hint: 'Voller Einschlag der Vorderräder im Stand.' },
        { key: 'steerRate', label: 'Lenkgeschwindigkeit', min: 30, max: 720, step: 10, def: 260, unit: '°/s', dec: 0,
          hint: 'Wie schnell die Räder dem Stick folgen.' },
        { key: 'steerSens', label: 'Tempo-Lenkbegrenzung', min: 0, max: 100, step: 5, def: 100, unit: '%', dec: 0,
          hint: '100 % = voller Stick-Ausschlag entspricht bei jedem Tempo etwa der Haftgrenze. 0 % = immer voller Lenkwinkel, sehr nervös.' },
        { key: 'steerExpo', label: 'Stick-Feinfühligkeit', min: 0, max: 100, step: 5, def: 30, unit: '%', dec: 0,
          hint: 'Macht den Stick um die Mitte herum feiner.' },
        { key: 'assist', label: 'Gegenlenk-Hilfe', min: 0, max: 100, step: 5, def: 40, unit: '%', dec: 0,
          hint: 'Richtet die Vorderräder in Fahrtrichtung aus, wie der Nachlauf beim echten Auto. 0 = alles von Hand.' }
      ]
    }
  ];

  const SIM_PRESETS = [
    { name: 'Rallye 4x4 (Standard)', set: {} },
    { name: 'Drift-Auto (Heckantrieb)', set: { rearBias: 100, power: 450, traction: 1.1, gripRear: 95, steerMax: 50, assist: 60, slide: 85 } },
    { name: 'Arcade (driftet leicht)', set: { grip: 1.1, gripRear: 90, slide: 92, sharp: 0.6, peak: 10, assist: 80, yawInertia: 1.3, rearBias: 75, power: 400, traction: 1.0 } },
    { name: 'Grip-Rennwagen', set: { grip: 1.7, slide: 90, peak: 6, power: 500, traction: 1.2, brake: 1.5, rearBias: 50, drag: 0.9 } },
    { name: 'Fronttriebler', set: { rearBias: 0, weightFront: 62, power: 180, traction: 0.6, gripRear: 105 } },
    { name: 'Schnee & Eis', set: { grip: 0.35, slide: 85, peak: 10, power: 200, traction: 0.4, brake: 0.4 } }
  ];

  const ARCADE_GROUPS = [
    {
      title: 'Drift',
      items: [
        { key: 'driftG', label: 'Drift beginnt ab', min: 0.2, max: 8, step: 0.1, def: 3, unit: 'g', dec: 1,
          hint: 'Ab dieser Querbeschleunigung driftet das Auto von selbst. Klein = driftet schon bei leichtem Einlenken. Ganz rechts = nur noch mit der Drift-Taste.' },
        { key: 'driftHold', label: 'Drift-Haltezeit', min: 0, max: 1, step: 0.05, def: 0.25, unit: 's', dec: 2,
          hint: 'So lange muss die Kurve stark genug sein, bevor der Drift beginnt. Kurze Lenkstösse lösen dann keinen Drift aus. 0 = sofort. Gilt nicht mit der Drift-Taste und nicht beim Wechsel von Drift zu Drift.' },
        { key: 'minDrift', label: 'Drift erst ab Tempo', min: 0, max: 150, step: 5, def: 30, unit: 'km/h', dec: 0,
          hint: 'Darunter wird nie gedriftet, auch nicht mit der Taste.' },
        { key: 'driftAngle', label: 'Driftwinkel', min: 0, max: 60, step: 1, def: 22, unit: '°', dec: 0,
          hint: 'Wie quer das Auto im Drift mindestens steht.' },
        { key: 'gripDrift', label: 'Grip im Drift', min: 0.5, max: 12, step: 0.1, def: 10.3, unit: '', dec: 1,
          hint: 'Tief = schmiert weit nach aussen, der Winkel wächst stark mit dem Einlenken. Hoch = folgt der Nase eng.' },
        { key: 'maxAngle', label: 'Max. Driftwinkel', min: 10, max: 85, step: 1, def: 63, unit: '°', dec: 0,
          hint: 'Obergrenze, weiter quer stellt sich das Auto nie.' },
        { key: 'driftTurn', label: 'Einlenken im Drift', min: 50, max: 220, step: 5, def: 135, unit: '%', dec: 0,
          hint: 'Wie schnell das Auto im Drift dreht, verglichen mit normalem Fahren.' },
        { key: 'driftDirect', label: 'Direktheit im Drift', min: 0, max: 100, step: 5, def: 65, unit: '%', dec: 0,
          hint: 'Wie unmittelbar der Bogen im Drift dem Stick folgt. Hoch = reagiert sofort, tief = schmiert zuerst träge nach.' },
        { key: 'driftRange', label: 'Stick-Einfluss im Drift', min: 0, max: 100, step: 5, def: 100, unit: '%', dec: 0,
          hint: 'Bei gehaltener Drift-Taste: wie stark der Stick den Bogen enger oder weiter macht.' },
        { key: 'driftDrag', label: 'Tempoverlust im Drift', min: 0, max: 60, step: 1, def: 30, unit: '%', dec: 0,
          hint: '0 = driftet ohne langsamer zu werden.' },
        { key: 'driftSwitch', label: 'Seitenwechsel im Drift', min: 0.1, max: 2, step: 0.05, def: 0.8, unit: 's', dec: 2,
          hint: 'Wie lange das Auto beim Gegenlenken braucht, um auf die andere Drift-Seite zu schwenken. Hoch = weich, tief = ruckartig.' },
        { key: 'driftFade', label: 'Drift ausklingen', min: 0.05, max: 3, step: 0.05, def: 0.5, unit: 's', dec: 2,
          hint: 'Wie lange das Auto nach dem Drift noch nachrutscht, bis es wieder voll greift. Hoch = bleibt länger quer.' },
        { key: 'boost', label: 'Drift-Boost', min: 0, max: 80, step: 5, def: 0, unit: '%', dec: 0,
          hint: 'Extra-Tempo nach einem langen Drift. 0 = kein Boost.' },
        { key: 'boostCharge', label: 'Boost-Ladezeit', min: 0.3, max: 4, step: 0.1, def: 1.0, unit: 's', dec: 1,
          hint: 'Drift-Dauer pro Boost-Stufe (drei Stufen: blau, orange, violett).' }
      ]
    },
    {
      title: 'Fahren',
      items: [
        { key: 'maxSpeed', label: 'Höchsttempo', min: 60, max: 300, step: 5, def: 175, unit: 'km/h', dec: 0,
          hint: 'Maximale Geschwindigkeit auf Asphalt ohne Boost.' },
        { key: 'accel', label: 'Beschleunigung', min: 0.2, max: 2.5, step: 0.05, def: 1.4, unit: 'g', dec: 2,
          hint: 'Schub aus dem Stand, nimmt zum Höchsttempo hin ab.' },
        { key: 'regen', label: 'Motorbremse (Gas weg)', min: 0, max: 1.5, step: 0.05, def: 1.3, unit: 'g', dec: 2,
          hint: 'Bremst automatisch, sobald du vom Gas gehst, wie bei einem Elektroauto. 0 = rollt frei aus.' },
        { key: 'brake', label: 'Bremskraft', min: 0.3, max: 3, step: 0.05, def: 2.2, unit: 'g', dec: 2,
          hint: 'Verzögerung bei voll gedrücktem L2.' }
      ]
    },
    {
      title: 'Lenkung',
      items: [
        { key: 'turnRate', label: 'Lenktempo', min: 30, max: 220, step: 5, def: 90, unit: '°/s', dec: 0,
          hint: 'Wie schnell sich das Auto bei vollem Stick dreht.' },
        { key: 'hsSteer', label: 'Lenkung bei Höchsttempo', min: 30, max: 100, step: 5, def: 70, unit: '%', dec: 0,
          hint: 'Unter 100 % lenkt das Auto bei hohem Tempo ruhiger.' },
        { key: 'turnRadius', label: 'Wendekreis', min: 3, max: 20, step: 0.5, def: 5, unit: 'm', dec: 1,
          hint: 'Engster Kurvenradius bei tiefem Tempo.' },
        { key: 'airSteer', label: 'Lenkung im Flug', min: 0, max: 60, step: 5, def: 15, unit: '°/s', dec: 0,
          hint: 'Wie stark sich das Auto in der Luft lenken lässt, wie ein Flugzeug: es legt sich in die Kurve und ändert die Flugrichtung. 0 = keine Kontrolle im Flug.' },
        { key: 'gripNormal', label: 'Grip normal', min: 2, max: 30, step: 0.5, def: 12, unit: '', dec: 1,
          hint: 'Wie direkt das Auto ohne Drift der Nase folgt. Tief = schwammig und rutschig.' },
        { key: 'steerResp', label: 'Lenk-Ansprechen', min: 2, max: 30, step: 1, def: 12, unit: '', dec: 0,
          hint: 'Hoch = reagiert sofort auf den Stick, tief = weich und träge.' },
        { key: 'steerExpo', label: 'Stick-Feinfühligkeit', min: 0, max: 100, step: 5, def: 30, unit: '%', dec: 0,
          hint: 'Macht den Stick um die Mitte herum feiner.' }
      ]
    }
  ];

  // Die früheren Standardwerte; die älteren Presets bauen darauf auf und bleiben so, wie sie waren.
  const KART = { driftG: 2.5, minDrift: 45, driftAngle: 28, gripDrift: 3.5, maxAngle: 55, driftTurn: 100, driftRange: 80, driftDrag: 12, driftFade: 0.5,
    boost: 25, maxSpeed: 150, accel: 0.85, regen: 0.4, brake: 1.5, turnRate: 75, turnRadius: 6 };
  const kart = function (set) { return Object.assign({}, KART, set); };
  const ARCADE_PRESETS = [
    { name: 'Standard', set: {} },
    { name: 'Standard mit Boost', set: { boost: 40 } },
    { name: 'Kart-Drift (alter Standard)', set: kart({}) },
    { name: 'Lange, weite Drifts', set: kart({ gripDrift: 2.0, driftAngle: 30, maxAngle: 65, driftFade: 1.2, driftDrag: 6, driftG: 1.8 }) },
    { name: 'Präzise, wenig Rutschen', set: kart({ gripNormal: 20, gripDrift: 6, driftAngle: 14, maxAngle: 35, driftG: 5, driftFade: 0.25 }) },
    { name: 'Eisbahn', set: kart({ gripNormal: 4, gripDrift: 1.2, driftG: 1.0, driftFade: 2, regen: 0.15, brake: 0.7, maxAngle: 75 }) },
    { name: 'Rakete', set: kart({ maxSpeed: 230, accel: 1.4, boost: 40, turnRate: 85, brake: 2.2 }) }
  ];


  // Federung: nur das Bild der Karosserie, gilt in beiden Modi
  const SUSP_GROUP = {
    title: 'Federung',
    items: [
      { key: 'suspHz', label: 'Federhärte', min: 0.8, max: 5, step: 0.1, def: 2.0, unit: 'Hz', dec: 1,
        hint: 'Wie schnell die Karosserie auf den Federn schwingt. Tief = weich, schaukelt langsam und tief. Hoch = hart und straff.' },
      { key: 'suspDamp', label: 'Dämpfung', min: 5, max: 100, step: 5, def: 30, unit: '%', dec: 0,
        hint: 'Tief = wippt nach der Landung lange nach. Hoch = setzt sich sofort.' },
      { key: 'suspTravel', label: 'Federweg', min: 5, max: 40, step: 1, def: 15, unit: 'cm', dec: 0,
        hint: 'Wie weit die Karosserie einfedern kann, bevor sie anschlägt. Im Flug hängen die Räder aus. Über rund 20 cm schauen die Räder beim Einfedern durch die Kotflügel.' },
      { key: 'suspLand', label: 'Schlag bei der Landung', min: 0, max: 200, step: 10, def: 100, unit: '%', dec: 0,
        hint: 'Wie stark eine Landung die Karosserie in die Federn drückt. 0 = kein Einfedern bei der Landung.' },
      { key: 'suspLean', label: 'Wanken und Nicken', min: 0, max: 300, step: 10, def: 100, unit: '%', dec: 0,
        hint: 'Wie stark sich die Karosserie in Kurven, beim Bremsen und beim Gasgeben neigt.' }
    ]
  };
  ARCADE_GROUPS.push(SUSP_GROUP);
  SIM_GROUPS.push(SUSP_GROUP);

  // Gelände: gilt in beiden Modi
  const TERRAIN_GROUP = {
    title: 'Gelände',
    items: [
      { key: 'mudDrag', label: 'Bremswirkung Sumpf', min: 0, max: 200, step: 10, def: 100, unit: '%', dec: 0,
        hint: 'Wie stark der Schlamm auf dem Rundkurs bremst. 100 % = bei Vollgas rund 125 statt 175 km/h. 0 = kein Unterschied.' },
      { key: 'rockShake', label: 'Steinfeld rüttelt', min: 0, max: 200, step: 10, def: 100, unit: '%', dec: 0,
        hint: 'Wie stark die kleinen Steine auf dem Rundkurs das Auto durchschütteln, versetzen und bremsen. Die Felsbrocken bleiben hart.' },
      { key: 'waterDrag', label: 'Bremswirkung Wasser', min: 0, max: 200, step: 10, def: 100, unit: '%', dec: 0,
        hint: 'Wie stark das tiefe Wasser vor dem Ziel auf dem Rundkurs bremst. 0 = kein Unterschied.' }
    ]
  };
  ARCADE_GROUPS.push(TERRAIN_GROUP);
  SIM_GROUPS.push(TERRAIN_GROUP);

  DS.MODES = {
    arcade: { label: 'Arcade', groups: ARCADE_GROUPS, presets: ARCADE_PRESETS },
    sim: { label: 'Simulation', groups: SIM_GROUPS, presets: SIM_PRESETS }
  };

  DS.defaults = function (mode) {
    const d = {};
    for (const g of DS.MODES[mode].groups) for (const it of g.items) d[it.key] = it.def;
    return d;
  };

  /* UI-Werte -> SI-Einheiten für die Physik */
  DS.derive = function (p) {
    const L = DS.WHEELBASE;
    const wf = p.weightFront / 100;
    const b = L * wf;          // Schwerpunkt -> Hinterachse
    const a = L - b;           // Schwerpunkt -> Vorderachse
    const m = p.mass;
    const Iz = m * a * b * p.yawInertia;
    const rad = Math.PI / 180;
    return {
      L: L, a: a, b: b, mass: m, Iz: Iz,
      mEffF: 1 / (1 / m + a * a / Iz),
      mEffR: 1 / (1 / m + b * b / Iz),
      grip: p.grip,
      gripRear: p.gripRear / 100,
      slide: p.slide / 100,
      peak: p.peak * rad,
      sharp: p.sharp,
      powerW: p.power * 735.5,
      tractionF: p.traction * m * DS.G,
      rearBias: p.rearBias / 100,
      circle: p.circle / 100,
      brakeF: p.brake * m * DS.G,
      brakeBias: p.brakeBias / 100,
      hb: p.handbrake / 100,
      cgH: p.cgHeight,
      dragK: 0.5 * 1.2 * p.drag,
      steerMax: p.steerMax * rad,
      steerRate: p.steerRate * rad,
      steerSens: p.steerSens / 100,
      expo: p.steerExpo / 100,
      assist: p.assist / 100
    };
  };
})(window.DS = window.DS || {});
