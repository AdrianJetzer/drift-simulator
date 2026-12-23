/* Drift-Simulator – Ton (alles synthetisch erzeugt, keine Audiodateien)
 *
 * Motor:  V8 mit ungleichmässiger Zündfolge je Zylinderbank. Jede Zündung schickt einen Druckstoss in das
 *         Auspuffrohr ihrer Bank; die Rohre sind Resonatoren. Das ergibt das tiefe, unruhige Blubbern.
 *         Dazu ein virtuelles 6-Gang-Getriebe, Schubblubbern beim Gaswegnehmen und ein Drehzahlbegrenzer.
 * Reifen: schmalbandiges, in der Tonhöhe wanderndes Quietschen plus Rauschen für das Schrubben.
 * Dazu:   Schlag an der Leitplanke, Boost-Fauchen, Fahrtwind.
 */
(function (DS) {
  'use strict';

  const clamp = function (x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); };

  /* Motor-Klangerzeugung. Wird als Text in den AudioWorklet kopiert und darf darum nichts von aussen verwenden.
   * Rückgabe: process(outL, outR, n, rpm, load, pop) */
  function makeEngineDSP(sr) {
    var BANK = [0, 1, 1, 0, 1, 0, 0, 1];                            // Zündfolge 1-8-4-3-6-5-7-2: Bank links/rechts
    var TRIM = [1.0, 0.9, 1.06, 0.88, 1.02, 0.94, 1.1, 0.92];       // kein Zylinder ist gleich laut
    var LIMIT = 8800;                                               // über allem, was driveStep verlangt (Turbo bis 8500)
    var phase = 0, cyl = 0, rpmS = 900, loadS = 0, cut = false, cutT = 0;
    var env = [0, 0], soft = [0, 0], burst = [0, 0];
    // Krümmer (kurz, Mitten) und Auspuffrohr (lang, Bass) je Bank, leicht verschieden lang
    var nH = [Math.round(sr / (2 * 305)), Math.round(sr / (2 * 362))];
    var nP = [Math.round(sr / (2 * 86)), Math.round(sr / (2 * 99))];
    var bufH = [new Float32Array(nH[0]), new Float32Array(nH[1])], posH = [0, 0], lpH = [0, 0];
    var bufP = [new Float32Array(nP[0]), new Float32Array(nP[1])], posP = [0, 0], lpP = [0, 0];
    var dcX = [0, 0], dcY = [0, 0], out = [0, 0];
    var seed = 22222;
    function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    var kR = 1 - Math.exp(-1 / (0.012 * sr)), kL = 1 - Math.exp(-1 / (0.02 * sr));
    var kB = Math.exp(-1 / (0.011 * sr));
    // Bass: tiefe Motorordnungen (halbe bis doppelte Kurbelwellendrehzahl), fest an die Zündung gekoppelt
    var ORD = [0.5, 1, 1.5, 2], SUBW = [0.5, 1.0, 0.7, 0.8], wS = [0, 0, 0, 0], subG = 1;

    return function (outL, outR, n, rpm, load, pop) {
      // Dauer eines Druckstosses: bei hoher Drehzahl kürzer und schärfer
      var tau = Math.min(0.0042, 7 / Math.max(rpmS, 400));
      var dec = Math.exp(-1 / (tau * sr));
      // nur die Ordnungen mitnehmen, die gerade im Bassbereich liegen (etwa 30 bis 200 Hz)
      for (var q = 0; q < 4; q++) {
        var fq = ORD[q] * rpmS / 60;
        var win = Math.min(1, Math.max(0, (fq - 24) / 18)) * (1 - Math.min(1, Math.max(0, (fq - 175) / 90)));
        wS[q] += (SUBW[q] * win - wS[q]) * 0.2;
      }
      for (var i = 0; i < n; i++) {
        rpmS += (rpm - rpmS) * kR;
        loadS += (load - loadS) * kL;
        // Drehzahlbegrenzer: Zündung setzt im Takt aus
        if (rpmS > LIMIT) { cutT += 1 / sr; if (cutT > 0.036) { cutT = 0; cut = !cut; } } else { cut = false; cutT = 0; }
        phase += rpmS / (15 * sr);                                  // vier Zündungen pro Umdrehung
        if (phase >= 1) {
          phase -= 1; cyl = (cyl + 1) & 7;
          var b = BANK[cyl];
          var lope = Math.max(0, 1 - (rpmS - 800) / 1500);          // unruhiger Leerlauf
          var a = TRIM[cyl] * (0.3 + 0.7 * loadS) * (1 + (rnd() - 0.5) * (0.18 + 0.55 * lope));
          if (cut) a *= 0.06;
          if (pop > 0 && rnd() < pop * 0.03) { a += 0.8 + rnd() * 0.9; burst[b] = 1; }   // Fehlzündung im Schub
          env[b] += a;
        }
        for (var k = 0; k < 2; k++) {
          env[k] *= dec;
          soft[k] += (env[k] - soft[k]) * 0.4;
          burst[k] *= kB;
          var x = soft[k] * (1 + (0.22 + 0.5 * loadS) * (rnd() * 2 - 1)) + burst[k] * (rnd() * 2 - 1) * 0.7;
          // Krümmer
          var h = bufH[k][posH[k]];
          lpH[k] += (h - lpH[k]) * 0.55;
          var y = x - 0.42 * lpH[k];
          bufH[k][posH[k]] = y; posH[k] = (posH[k] + 1) % nH[k];
          // Auspuffrohr
          var p = bufP[k][posP[k]];
          lpP[k] += (p - lpP[k]) * 0.3;
          var z = y - 0.6 * lpP[k];
          bufP[k][posP[k]] = z; posP[k] = (posP[k] + 1) % nP[k];
          // Sättigung gibt den rauen Ton unter Last, danach Gleichanteil entfernen
          var s = Math.tanh(z * (1.0 + 1.6 * loadS));
          dcY[k] = s - dcX[k] + 0.996 * dcY[k]; dcX[k] = s;
          out[k] = dcY[k];
        }
        var th = (cyl + phase) * 0.7853981634;                      // ein Arbeitsspiel (zwei Umdrehungen) = 2 Pi
        var sub = wS[0] * Math.sin(th) + wS[1] * Math.sin(2 * th) + wS[2] * Math.sin(3 * th + 1.1) + wS[3] * Math.sin(4 * th + 0.6);
        subG += ((cut ? 0.2 : 1) - subG) * 0.01;
        sub = Math.tanh(sub * 1.5) * (0.07 + 0.93 * loadS) * 0.5 * subG;
        outL[i] = 0.55 * (out[0] + 0.35 * out[1]) + sub;
        outR[i] = 0.55 * (out[1] + 0.35 * out[0]) + sub;
      }
    };
  }

  const WORKLET_SRC = 'var makeEngineDSP = ' + makeEngineDSP.toString() + ';\n' +
    'class DsEngine extends AudioWorkletProcessor {\n' +
    '  static get parameterDescriptors() { return [\n' +
    '    { name: "rpm", defaultValue: 900, minValue: 300, maxValue: 9000, automationRate: "k-rate" },\n' +
    '    { name: "load", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" },\n' +
    '    { name: "pop", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" } ]; }\n' +
    '  constructor() { super(); this.dsp = makeEngineDSP(sampleRate); }\n' +
    '  process(inputs, outputs, p) { var o = outputs[0]; this.dsp(o[0], o[1] || o[0], o[0].length, p.rpm[0], p.load[0], p.pop[0]); return true; }\n' +
    '}\nregisterProcessor("ds-engine", DsEngine);\n';

  /* Motor-Knoten: AudioWorklet, sonst (ältere Browser) derselbe Code über einen ScriptProcessor */
  function createEngine(ctx) {
    const fallback = function () {
      const dsp = makeEngineDSP(ctx.sampleRate), st = { rpm: 900, load: 0, pop: 0 };
      const node = ctx.createScriptProcessor(1024, 0, 2);
      node.onaudioprocess = function (e) {
        const o = e.outputBuffer;
        dsp(o.getChannelData(0), o.getChannelData(1), o.length, st.rpm, st.load, st.pop);
      };
      return { node: node, set: function (rpm, load, pop) { st.rpm = rpm; st.load = load; st.pop = pop; } };
    };
    if (!ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') return Promise.resolve(fallback());
    const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
    return ctx.audioWorklet.addModule(url).then(function () {
      URL.revokeObjectURL(url);
      const node = new AudioWorkletNode(ctx, 'ds-engine', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
      const pr = node.parameters.get('rpm'), pl = node.parameters.get('load'), pp = node.parameters.get('pop');
      return { node: node, set: function (rpm, load, pop) { pr.value = rpm; pl.value = load; pp.value = pop; } };
    }, fallback);
  }

  /* Baut den ganzen Klang-Graphen. Funktioniert auch mit einem OfflineAudioContext (für Messungen). */
  function buildGraph(ctx) {
    return createEngine(ctx).then(function (engine) {
      const sr = ctx.sampleRate;
      const gain = function (v) { const g = ctx.createGain(); g.gain.value = v; return g; };
      const filter = function (type, f, q, db) {
        const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f;
        if (q !== undefined) b.Q.value = q;
        if (db !== undefined) b.gain.value = db;
        return b;
      };
      const chain = function () { for (let i = 0; i < arguments.length - 1; i++) arguments[i].connect(arguments[i + 1]); };
      const loop = function (buf, rate) {
        const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate || 1; s.start();
        return s;
      };

      /* Stumme Klangteile abhängen: Was nirgends angeschlossen ist, rechnet der Browser nicht. Spart auf dem Handy Last.
       * Abgehängt wird erst 1.5 s nach dem Verstummen, dann ist der Teil ausgeklungen und es knackt nicht. */
      const gate = function (node, dest) {
        let on = true, quiet = -1;
        node.connect(dest);
        return function (active, t) {
          if (active) { quiet = -1; if (!on) { node.connect(dest); on = true; } }
          else if (on) { if (quiet < 0) quiet = t; else if (t - quiet > 1.5) { node.disconnect(dest); on = false; } }
        };
      };
      // Summe -> Kompressor (hält alles zusammen, verhindert Übersteuern) -> Lautstärke
      const bus = gain(1), master = gain(0);                        // applyVolume blendet ein
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -13; comp.knee.value = 10; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.16;
      // Schläge und Boost gehen am Kompressor vorbei, damit sie über dem Motor liegen; ein Begrenzer schützt am Schluss
      const fx = gain(0.8), limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -4; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.001; limiter.release.value = 0.08;
      const muffleF = filter('lowpass', 20000, 0.7);               // für die Zeitlupe
      chain(bus, comp, master, muffleF, limiter, ctx.destination);
      fx.connect(master);

      // ---- Motor
      const eLp = filter('lowpass', 1200, 0.7), eGain = gain(0.95);
      chain(engine.node, filter('highpass', 32, 0.7), filter('lowshelf', 220, undefined, 10), filter('peaking', 95, 1.0, 4),
        filter('peaking', 400, 0.9, 3.5), eLp, eGain, bus);
      // Biss: die oberen Mitten werden hart verzerrt und unter Last bei hoher Drehzahl dazugemischt
      const raspCurve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) raspCurve[i] = Math.tanh((i / 511.5 - 1) * 5);
      const raspSh = ctx.createWaveShaper(), rasp = gain(0);
      raspSh.curve = raspCurve;
      chain(engine.node, filter('bandpass', 1400, 0.6), gain(5), raspSh, filter('highpass', 900, 0.7), filter('lowpass', 4800, 0.7), rasp);
      const raspGate = gate(rasp, bus);

      // ---- Rauschquellen
      const white = ctx.createBuffer(1, sr * 2, sr);
      (function () { const d = white.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; })();
      // langsam wanderndes Signal für die Tonhöhe des Quietschens
      const wanderBuf = ctx.createBuffer(1, sr * 5, sr);
      (function () {
        // Summe langsamer Schwingungen mit ganzen Perioden: wirkt zufällig und läuft nahtlos in der Schleife
        const d = wanderBuf.getChannelData(0), n = d.length;
        let peak = 0;
        [2, 3, 7, 11, 17, 23, 31, 43].forEach(function (cycles) {
          const ph = Math.random() * 6.283, amp = 1 / Math.sqrt(cycles);
          for (let i = 0; i < n; i++) d[i] += amp * Math.sin(6.283185307 * cycles * i / n + ph);
        });
        for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
        for (let i = 0; i < n; i++) d[i] /= peak || 1;
      })();
      const noise = loop(white, 1);

      // ---- Reifen
      const tyreBus = gain(1);
      const tyreEnd = filter('lowpass', 6500, 0.7), tyreGate = gate(tyreEnd, master);
      chain(tyreBus, filter('highpass', 380, 0.7), tyreEnd);   // am Kompressor vorbei, sonst drückt der Motorbass die Reifen weg
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) curve[i] = Math.tanh((i / 511.5 - 1) * 2.4);
      const voice = function (rate) {
        // schmales Band aus Rauschen: ein rauer, lebendiger Ton statt eines sauberen Pfeifens
        const bp = filter('bandpass', 900, 32), pre = gain(16), sh = ctx.createWaveShaper(), g = gain(0);
        sh.curve = curve;
        chain(noise, bp, pre, sh, g, tyreBus);
        const depth = gain(55);
        chain(loop(wanderBuf, rate), depth, bp.frequency);
        return { f: bp.frequency, g: g.gain, depth: depth.gain };
      };
      const v1 = voice(1), v2 = voice(0.73);
      const scrub = gain(0), rumble = gain(0);
      chain(noise, filter('bandpass', 2100, 0.8), scrub, tyreBus);
      chain(noise, filter('lowpass', 230, 0.7), rumble, bus);

      // ---- Wasser: durchgehendes Rauschen, solange Räder durch eine Pfütze fahren («schschsch» statt Platschen).
      //      Helles Zischen und ein tieferes Rauschen, dazu eine langsame Schwankung, damit es nach Gischt klingt.
      const waterMix = gain(1), waterMod = gain(1), waterOut = gain(0);
      const wHissBp = filter('bandpass', 2600, 0.55);
      chain(noise, wHissBp, filter('lowpass', 7500, 0.6), gain(0.9), waterMix);
      chain(loop(white, 0.83), filter('bandpass', 780, 0.6), gain(0.6), waterMix);
      const waterEnd = filter('highpass', 180, 0.7), waterGate = gate(waterEnd, master);
      chain(waterMix, waterMod, waterOut, waterEnd);   // am Kompressor vorbei wie die Reifen
      chain(loop(wanderBuf, 3.1), gain(0.32), waterMod.gain);

      // ---- Schotter: knirschendes Rauschen, solange Räder im Steinfeld rollen
      const gravelMix = gain(1), gravelMod = gain(1), gravelOut = gain(0);
      chain(loop(white, 0.9), filter('bandpass', 1700, 0.8), gain(0.9), gravelMix);
      chain(loop(white, 0.57), filter('lowpass', 420, 0.8), gain(0.7), gravelMix);
      const gravelEnd = filter('highpass', 90, 0.7), gravelGate = gate(gravelEnd, master);
      chain(gravelMix, gravelMod, gravelOut, gravelEnd);
      chain(loop(wanderBuf, 7.3), gain(0.6), gravelMod.gain);

      // ---- Sumpf: tiefes, unruhiges Schmatzen und Blubbern, solange Räder im Schlamm sind
      const mudMix = gain(1), mudMod = gain(1), mudOut = gain(0);
      chain(loop(white, 0.61), filter('lowpass', 320, 0.8), gain(1.4), mudMix);
      chain(loop(white, 0.47), filter('bandpass', 950, 1.1), gain(0.45), mudMix);
      const mudEnd = filter('highpass', 60, 0.7), mudGate = gate(mudEnd, master);
      chain(mudMix, mudMod, mudOut, mudEnd);
      chain(loop(wanderBuf, 2.3), gain(0.55), mudMod.gain);

      // ---- Zug: tiefes Rollen, dazu das Rattern über die Schienenstösse (im Takt der Räder)
      const trainMix = gain(1), trainOut = gain(0), clack = gain(0.35);
      chain(loop(white, 0.4), filter('lowpass', 150, 0.8), gain(3.2), trainMix);
      chain(loop(white, 0.7), filter('bandpass', 620, 0.7), clack, trainMix);
      const clackBuf = ctx.createBuffer(1, Math.round(sr * 0.62), sr);
      (function () { const d = clackBuf.getChannelData(0); [0, 0.085, 0.31, 0.395].forEach(function (s) { for (let i = Math.round(s * sr), n = 0; n < sr * 0.06 && i < d.length; i++, n++) d[i] += Math.exp(-n / (sr * 0.014)); }); })();
      chain(loop(clackBuf, 1), gain(1.5), clack.gain);
      const trainEnd = filter('highpass', 35, 0.7), trainGate = gate(trainEnd, master);
      chain(trainMix, trainOut, trainEnd);

      // ---- Fahrtwind
      const windLp = filter('lowpass', 400, 0.5), wind = gain(0);
      chain(noise, windLp, wind, bus);

      const set = function (param, v, t, tc) { param.setTargetAtTime(v, t, tc); };

      return {
        ctx: ctx, master: master,
        /* p: { rpm, load, pop, tyre 0..1, speed m/s } */
        apply: function (p) {
          const t = ctx.currentTime;
          engine.set(p.rpm, p.load, p.pop);
          set(eLp.frequency, 750 + 4300 * p.load + 0.38 * p.rpm, t, 0.03);
          set(rasp.gain, 0.16 * p.load * p.load * clamp((p.rpm - 2200) / 4000, 0, 1), t, 0.04);
          const I = clamp(p.tyre, 0, 1) * (1 - clamp(p.dirt || 0, 0, 1));   // im Sumpf kein Quietschen
          const f = 720 + 330 * I + 3.2 * p.speed;
          set(v1.f, f, t, 0.06); set(v2.f, f * 1.27, t, 0.06);
          set(v1.depth, 30 + 45 * I, t, 0.1); set(v2.depth, 40 + 60 * I, t, 0.1);
          set(v1.g, 0.13 * Math.pow(I, 1.3), t, 0.05);
          set(v2.g, 0.1 * Math.pow(clamp((I - 0.3) / 0.7, 0, 1), 1.2), t, 0.05);
          set(scrub.gain, 0.06 * I, t, 0.05);
          set(rumble.gain, 0.2 * I, t, 0.05);
          raspGate(p.load > 0.02 && p.rpm > 2200, t); tyreGate(I > 0.002, t);
          waterGate(p.water > 0, t); mudGate(p.mud > 0, t); gravelGate(p.gravel > 0, t); trainGate(p.train > 0, t);
          set(trainOut.gain, 0.95 * clamp(p.train || 0, 0, 1), t, 0.08);
          const w = clamp(p.speed / 60, 0, 1.3);
          set(wind.gain, 0.11 * w * w, t, 0.2);
          set(windLp.frequency, 300 + 22 * p.speed, t, 0.2);
          const W = clamp(p.water || 0, 0, 1.5);
          set(waterOut.gain, 0.42 * W, t, W > waterOut.gain.value ? 0.03 : 0.13);
          set(wHissBp.frequency, 1900 + 35 * Math.min(p.speed, 60), t, 0.1);
          set(mudOut.gain, 0.5 * clamp(p.mud || 0, 0, 1.3), t, 0.08);
          set(gravelOut.gain, 0.32 * clamp(p.gravel || 0, 0, 1.3), t, 0.06);
        },
        /* Schlag an der Leitplanke, a = 0..1 */
        hit: function (a) {
          const t = ctx.currentTime;
          const burst = function (f, dur, level) {
            const s = ctx.createBufferSource(); s.buffer = white; s.loop = true;
            const g = gain(0);
            g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
            chain(s, f, g, fx);
            s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.02);
          };
          // dumpfer Schlag: tiefer Ton, der schnell absackt
          const o = ctx.createOscillator(), og = gain(0);
          o.frequency.setValueAtTime(135, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.13);
          og.gain.setValueAtTime(0.75 * a, t); og.gain.exponentialRampToValueAtTime(0.0008, t + 0.26);
          chain(o, og, fx); o.start(t); o.stop(t + 0.3);
          burst(filter('lowpass', 420, 0.7), 0.16, 2.3 * a);                  // Karosserie
          burst(filter('bandpass', 1900, 0.6), 0.1, 1.2 * a);                 // Knirschen
          [370, 1030, 1760].forEach(function (f0, i) {                       // Blech der Leitplanke klingt nach
            const c = ctx.createOscillator(), g = gain(0);
            c.frequency.value = f0 * (0.94 + Math.random() * 0.12);
            g.gain.setValueAtTime(0.26 * a / (i + 1), t); g.gain.exponentialRampToValueAtTime(0.0006, t + 0.36 - i * 0.07);
            chain(c, g, fx); c.start(t); c.stop(t + 0.42);
          });
        },
        /* Rad schlägt auf einen Stein, a = 0..1: dumpfer Schlag und kurzes Knacken */
        rock: function (a) {
          const t = ctx.currentTime;
          const o = ctx.createOscillator(), og = gain(0);
          o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
          og.gain.setValueAtTime(0.9 * a, t); og.gain.exponentialRampToValueAtTime(0.0008, t + 0.2);
          chain(o, og, fx); o.start(t); o.stop(t + 0.22);
          const burst = function (f, dur, level) {
            const s = ctx.createBufferSource(); s.buffer = white; s.loop = true;
            const g = gain(0);
            g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
            chain(s, f, g, fx); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.02);
          };
          burst(filter('lowpass', 650, 0.8), 0.12, 1.6 * a);
          burst(filter('bandpass', 2600, 1.8), 0.05, 0.9 * a);
        },
        /* Raketen aufgesammelt: drei Töne aufwärts und ein Glitzern */
        pickup: function () {
          const t = ctx.currentTime;
          [523, 784, 1047, 1568].forEach(function (f, i) {
            const d = i * 0.065, o = ctx.createOscillator(), g = gain(0);
            o.type = 'triangle'; o.frequency.setValueAtTime(f, t + d);
            g.gain.setValueAtTime(0.0008, t + d); g.gain.exponentialRampToValueAtTime(i === 3 ? 0.5 : 0.38, t + d + 0.012);
            g.gain.exponentialRampToValueAtTime(0.0008, t + d + (i === 3 ? 0.55 : 0.22));
            chain(o, g, fx); o.start(t + d); o.stop(t + d + 0.6);
          });
          const s = ctx.createBufferSource(); s.buffer = white; s.loop = true;
          const f = filter('highpass', 6000, 0.7), g = gain(0);
          g.gain.setValueAtTime(0.0008, t + 0.15); g.gain.exponentialRampToValueAtTime(0.25, t + 0.2);
          g.gain.exponentialRampToValueAtTime(0.0008, t + 0.7);
          chain(s, f, g, fx); s.start(t, Math.random()); s.stop(t + 0.75);
        },
        /* Schild an (on = 1): aufsteigendes, schimmerndes Summen; aus (on = 0): fällt ab */
        shield: function (on) {
          const t = ctx.currentTime, up = on > 0.5;
          [1, 1.5, 2.01].forEach(function (k, i) {
            const o = ctx.createOscillator(), g = gain(0);
            o.type = i === 0 ? 'sawtooth' : 'sine';
            o.frequency.setValueAtTime((up ? 180 : 520) * k, t);
            o.frequency.exponentialRampToValueAtTime((up ? 620 : 140) * k, t + (up ? 0.45 : 0.6));
            g.gain.setValueAtTime(0.0008, t); g.gain.exponentialRampToValueAtTime(i === 0 ? 0.12 : 0.22, t + 0.05);
            g.gain.exponentialRampToValueAtTime(0.0008, t + (up ? 0.8 : 0.7));
            chain(o, filter('lowpass', 2600, 0.8), g, fx); o.start(t); o.stop(t + 0.85);
          });
          if (up) {
            const s = ctx.createBufferSource(); s.buffer = white; s.loop = true;
            const f = filter('bandpass', 5200, 2), g = gain(0);
            g.gain.setValueAtTime(0.0008, t + 0.1); g.gain.exponentialRampToValueAtTime(0.2, t + 0.3);
            g.gain.exponentialRampToValueAtTime(0.0008, t + 0.9);
            chain(s, f, g, fx); s.start(t, Math.random()); s.stop(t + 0.95);
          }
        },
        /* Feuern ohne Raketen: trockenes Klicken */
        /* Horn der Lok: drei Töne zusammen, ein kurzer Pfiff. a = 0..1 */
        horn: function (a) {
          const t = ctx.currentTime, lp = filter('lowpass', 1900, 0.8), out = gain(0.8 * a);
          chain(lp, out, fx);
          [[0, 0.55]].forEach(function (b) {
            [277, 349, 415].forEach(function (f, i) {
              const o = ctx.createOscillator(), g = gain(0);
              o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.97, t + b[0]); o.frequency.exponentialRampToValueAtTime(f, t + b[0] + 0.08);
              g.gain.setValueAtTime(0.0008, t + b[0]); g.gain.exponentialRampToValueAtTime(0.42 - i * 0.06, t + b[0] + 0.05);
              g.gain.setValueAtTime(0.42 - i * 0.06, t + b[0] + b[1] - 0.12); g.gain.exponentialRampToValueAtTime(0.0008, t + b[0] + b[1]);
              chain(o, g, lp); o.start(t + b[0]); o.stop(t + b[0] + b[1] + 0.02);
            });
          });
        },
        /* Glocke am Bahnübergang, ein Schlag */
        bell: function (a) {
          const t = ctx.currentTime;
          [[880, 0.62, 0.5], [1319, 0.34, 0.34], [2217, 0.22, 0.18]].forEach(function (q) {
            const o = ctx.createOscillator(), g = gain(0);
            o.frequency.value = q[0]; g.gain.setValueAtTime(q[1] * a, t); g.gain.exponentialRampToValueAtTime(0.0006, t + q[2]);
            chain(o, g, fx); o.start(t); o.stop(t + q[2] + 0.02);
          });
        },
        empty: function () {
          const t = ctx.currentTime, o = ctx.createOscillator(), g = gain(0);
          o.type = 'square'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.05);
          g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.07);
          chain(o, filter('lowpass', 1800, 0.7), g, fx); o.start(t); o.stop(t + 0.08);
        },
        /* Rakete startet, a = 0..1: dumpfer Ausstoss, dann fauchender Motor, der sich entfernt */
        launch: function (a) {
          const t = ctx.currentTime;
          const o = ctx.createOscillator(), og = gain(0);
          o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.18);
          og.gain.setValueAtTime(0.9 * a, t); og.gain.exponentialRampToValueAtTime(0.0008, t + 0.25);
          chain(o, og, fx); o.start(t); o.stop(t + 0.28);
          const s = ctx.createBufferSource(); s.buffer = white; s.loop = true;
          const f = filter('bandpass', 400, 0.9), g = gain(0);
          f.frequency.setValueAtTime(350, t + 0.2); f.frequency.exponentialRampToValueAtTime(2600, t + 0.6);
          f.frequency.exponentialRampToValueAtTime(900, t + 2.2);
          g.gain.setValueAtTime(0.0008, t); g.gain.exponentialRampToValueAtTime(0.5 * a, t + 0.24);
          g.gain.exponentialRampToValueAtTime(2.2 * a, t + 0.4); g.gain.exponentialRampToValueAtTime(0.0008, t + 2.4);
          chain(s, f, g, fx); s.start(t, Math.random() * 1.5); s.stop(t + 2.5);
        },
        /* Explosion, a = 0..1 (nah = 1): tiefer Knall, Donnergrollen, Knistern */
        /* Explosion, a = 0..1 (nah = 1), type: rocket, homing, mine, car, shield. Jede Art klingt anders, alle mit
         * kräftigem Tiefbass (Sinus, der nach unten fällt) und einem Anteil um 100 Hz, den auch Handy-Lautsprecher zeigen. */
        boom: function (a, type) {
          const t0 = ctx.currentTime;
          const sub = function (f0, f1, dur, level, delay, attack) {          // Tiefbass-Schlag
            const t = t0 + (delay || 0), o = ctx.createOscillator(), g = gain(0);
            o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8);
            g.gain.setValueAtTime(0.0008, t); g.gain.exponentialRampToValueAtTime(level * a, t + (attack || 0.008));
            g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
            chain(o, g, fx); o.start(t); o.stop(t + dur + 0.05);
          };
          const burst = function (fl, dur, level, attack, delay) {          // gefiltertes Rauschen
            const t = t0 + (delay || 0), s = ctx.createBufferSource(); s.buffer = white; s.loop = true;
            const g = gain(0);
            g.gain.setValueAtTime(0.0008, t); g.gain.exponentialRampToValueAtTime(level * a, t + (attack || 0.006));
            g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
            chain(s, fl, g, fx); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
          };
          const ping = function (f, dur, level, delay) {                    // metallischer Klang
            const t = t0 + (delay || 0), o = ctx.createOscillator(), g = gain(0);
            o.frequency.setValueAtTime(f, t);
            g.gain.setValueAtTime(level * a, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
            chain(o, g, fx); o.start(t); o.stop(t + dur + 0.05);
          };
          switch (type) {
            case 'homing':                                                   // gross: tiefer Wumms, langer Donner, schwillt nach
              sub(62, 22, 1.8, 2.4);
              sub(48, 20, 2.6, 1.5, 0.35, 0.3);
              sub(115, 60, 0.6, 0.9);
              burst(filter('lowpass', 420, 0.7), 3.2, 2.6, 0.01);
              burst(filter('lowpass', 170, 0.7), 3.6, 2.4, 0.35, 0.2);
              burst(filter('bandpass', 1500, 0.7), 0.35, 1.4);
              burst(filter('highpass', 3200, 0.7), 1.4, 0.35, 0.08, 0.1);
              break;
            case 'mine':                                                     // dumpf wie unter der Erde, dann prasselnde Brocken
              sub(56, 24, 0.9, 2.4);
              sub(105, 55, 0.4, 1.0);
              burst(filter('lowpass', 280, 0.8), 0.9, 3.0, 0.004);
              burst(filter('bandpass', 650, 0.8), 0.25, 0.8);
              for (let k = 0; k < 16; k++) burst(filter('bandpass', 1800 + Math.random() * 2500, 1.2), 0.035, 0.25 + Math.random() * 0.3,
                0.002, 0.3 + Math.random() * 1.3);
              break;
            case 'car':                                                      // zwei Schläge: Knall, dann der Tank, danach Knistern
              sub(68, 24, 1.0, 2.2);
              burst(filter('bandpass', 1800, 0.7), 0.3, 1.6);
              burst(filter('lowpass', 520, 0.7), 1.2, 2.2);
              sub(54, 20, 1.6, 2.6, 0.3);
              sub(110, 55, 0.5, 1.0, 0.3);
              burst(filter('lowpass', 380, 0.7), 2.4, 2.8, 0.01, 0.3);
              burst(filter('bandpass', 1400, 0.7), 0.3, 1.2, 0.004, 0.3);
              burst(filter('highpass', 3500, 0.7), 1.8, 0.4, 0.15, 0.45);
              break;
            case 'shield':                                                   // Energie: tiefes elektrisches Wumm, helles Klirren
              sub(72, 30, 0.7, 1.8);
              (function () {
                const t = t0, o = ctx.createOscillator(), g = gain(0);
                o.type = 'square'; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.4);
                g.gain.setValueAtTime(0.35 * a, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.45);
                chain(o, filter('lowpass', 1400, 0.9), g, fx); o.start(t); o.stop(t + 0.5);
              })();
              ping(2400, 0.9, 0.22); ping(3610, 0.7, 0.16); ping(5230, 0.5, 0.1);
              burst(filter('bandpass', 4200, 6), 0.35, 0.9, 0.002);
              break;
            default:                                                         // Rakete: trocken und hart, kurzer Bass-Schlag
              sub(82, 30, 0.5, 2.0);
              sub(120, 65, 0.25, 0.9);
              burst(filter('bandpass', 2300, 0.8), 0.22, 2.2, 0.002);
              burst(filter('lowpass', 760, 0.7), 0.75, 1.8);
              burst(filter('highpass', 3800, 0.7), 0.5, 0.35, 0.02);
          }
        },
        /* Zeitlupe: alles klingt kurz dumpf (Tiefpass vor dem Begrenzer) */
        muffle: function (dur) {
          const t = ctx.currentTime;
          muffleF.frequency.cancelScheduledValues(t);
          muffleF.frequency.setValueAtTime(muffleF.frequency.value, t);
          muffleF.frequency.exponentialRampToValueAtTime(320, t + 0.08);
          muffleF.frequency.setValueAtTime(320, t + dur);
          muffleF.frequency.exponentialRampToValueAtTime(20000, t + dur + 0.35);
        },
        /* Boost zündet */
        whoosh: function () {
          const t = ctx.currentTime;
          const s = ctx.createBufferSource(); s.buffer = white; s.loop = true;
          const f = filter('bandpass', 450, 1.3), g = gain(0);
          f.frequency.setValueAtTime(450, t); f.frequency.exponentialRampToValueAtTime(2800, t + 0.7);
          g.gain.setValueAtTime(0.0008, t); g.gain.exponentialRampToValueAtTime(2.4, t + 0.07);
          g.gain.setTargetAtTime(0, t + 0.12, 0.28);
          chain(s, f, g, fx); s.start(t); s.stop(t + 1.6);
        }
      };
    });
  }

  // ------------------------------------------------------------------ Drehzahl aus dem Fahrzustand
  const GEARS = [0.2, 0.33, 0.47, 0.63, 0.81, 1.0];       // Höchsttempo je Gang als Anteil des Referenztempos
  const RED = 7000, IDLE = 850;
  const TURBO_REV = 0.12, TURBO_MAX = 1600;               // Turbo: dreht sofort 12 % höher und bis 1600/min über die übliche Grenze (Wunsch des Benutzers)
  function createDrive() {
    return { gear: 0, rpm: IDLE, shiftT: 0, up: false, load: 0, tyre: 0 };
  }
  /* s: { speed m/s, drive 0..1, slide 0..1, vref m/s, boost bool, turbo 0..1 } -> { rpm, load, pop, tyre, speed } */
  function driveStep(d, s, dt) {
    const vref = Math.max(20, s.vref);
    const wheel = function (g) { return RED * s.speed / (GEARS[g] * vref); };
    if (d.shiftT > 0) d.shiftT -= dt;
    else if (d.gear < GEARS.length - 1 && wheel(d.gear) > 6800) { d.gear++; d.shiftT = 0.11; d.up = true; }
    else if (d.gear > 0 && wheel(d.gear - 1) < 5300) { d.gear--; d.shiftT = 0.07; d.up = false; }
    const shifting = d.shiftT > 0;
    const thr = s.boost ? 1 : clamp(s.drive, 0, 1);
    let target = wheel(d.gear);
    target = Math.max(target, IDLE + thr * 2700 * clamp(1 - s.speed / 10, 0, 1));    // Anfahren: Kupplung schleift
    target += s.slide * thr * 450;                                                   // im Drift dreht der Motor nur leicht höher
    const tb = clamp(s.turbo || 0, 0, 1);
    target = clamp(target * (1 + TURBO_REV * tb), IDLE, 6900 + TURBO_MAX * tb);      // bleibt unter dem Begrenzer: kein Stottern
    d.rpm += (target - d.rpm) * Math.min(1, (target > d.rpm ? 11 : 8) * dt);
    // Gangwechsel: beim Hochschalten kurz Zündung weg, beim Runterschalten Zwischengas
    const want = shifting ? (d.up ? 0 : 0.55) : thr;
    d.load += (want - d.load) * Math.min(1, (want > d.load ? 30 : 18) * dt);
    let pop = 0;
    if (shifting && d.up) pop = 1;
    else if (d.load < 0.06 && d.rpm > 2800) pop = 0.85 * clamp((d.rpm - 2800) / 3200, 0, 1);
    d.tyre += (clamp(s.slide, 0, 1) - d.tyre) * Math.min(1, (s.slide > d.tyre ? 14 : 7) * dt);
    return { rpm: d.rpm, load: d.load, pop: pop, tyre: d.tyre, speed: s.speed };
  }

  // ------------------------------------------------------------------ Laufzeit
  let ctx = null, graph = null, building = false, enabled = true, quiet = false, volume = 0.7, lastHit = 0, lastRock = 0, lastBoom = 0, wasBoost = false;
  const drive = createDrive();
  // Handy und Tablet: grösserer Puffer, damit der Ton nicht kratzt, wenn das Gerät warm wird und langsamer rechnet
  const PHONE = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

  function applyVolume() {
    if (graph) graph.master.gain.setTargetAtTime(enabled && !quiet ? volume * volume : 0, ctx.currentTime, 0.03);
  }
  /* Browser erlauben Ton erst nach einem Klick oder Tastendruck */
  function unlock() {
    if (!enabled) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctx) {
      try { ctx = new AC({ latencyHint: PHONE ? 'playback' : 'interactive' }); } catch (e) { return; }
    }
    if (!graph && !building) {
      building = true;
      const c = ctx;
      buildGraph(c).then(function (g) { if (c !== ctx) return; graph = g; building = false; applyVolume(); },
        function () { if (c === ctx) building = false; });
    }
    if (ctx.state === 'suspended' && !document.hidden) { const p = ctx.resume(); if (p && p.catch) p.catch(function () {}); }
  }
  /* Ton ganz abbauen. Beim Einschalten entsteht er neu, das hilft auch, wenn die Tonausgabe des Geräts hängt.
   * Die Uhr des neuen Tons beginnt bei 0, darum auch die Sperrzeiten zurücksetzen. */
  function teardown() {
    const c = ctx;
    ctx = null; graph = null; building = false; lastHit = lastRock = lastBoom = 0;
    if (c) { const p = c.close(); if (p && p.catch) p.catch(function () {}); }
  }
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  document.addEventListener('visibilitychange', function () {
    if (!ctx) return;
    if (document.hidden) ctx.suspend();
    else if (enabled) ctx.resume();
  });

  DS.Audio = {
    unlock: unlock,
    setEnabled: function (on, gesture) {
      enabled = !!on;
      if (enabled && (gesture || ctx)) unlock();
      else if (!enabled) teardown();
      applyVolume();
    },
    setQuiet: function (q) { quiet = q; applyVolume(); },          // auf dem Home-Screen: Motor und Reifen still, dort läuft der Titelsong
    setVolume: function (v) { volume = clamp(v, 0, 1); applyVolume(); },
    /* 'off' = ausgeschaltet, 'locked' = wartet auf Klick oder Taste, 'on' = läuft */
    state: function () { return !enabled ? 'off' : (ctx && graph && ctx.state === 'running' ? 'on' : 'locked'); },
    update: function (dt, s) {
      const p = driveStep(drive, s, dt);
      p.water = s.water || 0;
      p.mud = s.mud || 0;
      p.gravel = s.gravel || 0;
      p.dirt = s.dirt || 0;
      p.train = s.train || 0;
      if (!graph || ctx.state !== 'running') { wasBoost = s.boost; return; }
      graph.apply(p);
      if (s.boost && !wasBoost) graph.whoosh();
      wasBoost = s.boost;
    },
    hit: function (strength) {
      if (!graph || ctx.state !== 'running' || strength < 1) return;
      const now = ctx.currentTime;
      if (now - lastHit < 0.13) return;
      lastHit = now;
      graph.hit(Math.pow(clamp(strength / 14, 0.05, 1), 0.6));     // auch leichte Streifer sollen hörbar sein
    },
    launch: function (a) { if (graph && ctx.state === 'running') graph.launch(clamp(a, 0.1, 1)); },
    pickup: function () { if (graph && ctx.state === 'running') graph.pickup(); },
    shield: function (on) { if (graph && ctx.state === 'running') graph.shield(on); },
    empty: function () { if (graph && ctx.state === 'running') graph.empty(); },
    horn: function (a) { if (graph && ctx.state === 'running') graph.horn(a); },
    bell: function (a) { if (graph && ctx.state === 'running') graph.bell(clamp(a, 0.02, 1)); },
    boom: function (a, type) {
      if (!graph || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      if (now - lastBoom < 0.06) return;
      lastBoom = now;
      graph.boom(clamp(a, 0.05, 1), type || 'rocket');
    },
    muffle: function (dur) { if (graph && ctx.state === 'running') graph.muffle(dur); },
    rock: function (strength) {
      if (!graph || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      if (now - lastRock < 0.045) return;
      lastRock = now;
      graph.rock(clamp(strength, 0.05, 1));
    },
    info: function () { return { gear: drive.gear + 1, rpm: Math.round(drive.rpm) }; },
    // für Messungen in der Konsole
    _buildGraph: buildGraph, _createDrive: createDrive, _driveStep: driveStep
  };
})(window.DS = window.DS || {});
