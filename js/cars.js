/* Drift-Simulator – das Auto: Rally-Auto aus Blender (models/rally.glb, gebaut von blender/rally.py).
 * Achsen: x nach vorn, y nach oben, z nach rechts. Ursprung: Mitte zwischen den Achsen, auf dem Boden.
 * DS.Cars.build() liefert { body, wheel(side), hub(side), tail, wheelR, ready }: die Karosserie als Gruppe, Funktionen
 * für ein Rad (Achse quer, dreht sich um z) und den Bremssattel, das Material der Rücklichter (leuchtet beim Bremsen),
 * den Radius der Räder und ein Promise, das erfüllt ist, sobald das Modell geladen ist.
 * Die drei früheren, aus einfachen Körpern gebauten Autos hat der Benutzer entfernen lassen. */
(function (DS) {
  'use strict';
  const THREE = window.THREE;

  /* Aufbau der Datei: Objekt «Karosserie» mit allem, was federt; Objekt «Rad» im Ursprung, Achse quer, Aussenseite
   * rechts (in Blender nach −y); wahlweise «Nabe» im Ursprung (Bremssattel, dreht nicht mit, lenkt mit).
   * Das Material «Ruecklicht» ersetzt das Spiel durch sein Bremslicht. Die Datei wird einmal geladen und geteilt. */
  const V = ((document.currentScript && /v=(\d+)/.exec(document.currentScript.src)) || [])[1] || '0';
  const FILE = 'models/rally.glb';
  let cache = null;

  /* Ersatz, falls die Datei nicht lädt (zum Beispiel unter file://): ein schlichter Block mit Rädern, damit man fahren kann */
  function fallback(body, slots, out) {
    const m = new THREE.MeshLambertMaterial({ color: 0x1b2740 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.9, 1.8), m);
    b.position.y = 0.75; b.castShadow = true; body.add(b);
    const tg = new THREE.CylinderGeometry(0.34, 0.34, 0.28, 18); tg.rotateX(Math.PI / 2);
    const tm = new THREE.MeshLambertMaterial({ color: 0x141416 });
    slots.forEach(function (s) { if (s.kind === 'Rad') s.g.add(new THREE.Mesh(tg, tm)); });
    out.wheelR = 0.34;
  }

  function build() {
    const body = new THREE.Group(), slots = [];
    const tail = new THREE.MeshStandardMaterial({ color: 0x8a1010, emissive: 0x200000, roughness: 0.35 });
    const slot = function (kind) { return function (side) { const g = new THREE.Group(); slots.push({ g: g, side: side || 1, kind: kind }); return g; }; };
    const out = { body: body, tail: tail, wheelR: 0.34, wheel: slot('Rad'), hub: slot('Nabe') };
    if (!cache) cache = DS.loadGLB(FILE + '?v=' + V);
    out.ready = cache.then(function (root) {
      const b = root.getObjectByName('Karosserie').clone();
      b.traverse(function (n) { if (n.material && n.material.name === 'Ruecklicht') n.material = tail; });
      body.add(b);
      const rad = root.getObjectByName('Rad'), box = new THREE.Box3().setFromObject(rad);
      out.wheelR = (box.max.y - box.min.y) / 2;
      slots.forEach(function (s) {
        const src = root.getObjectByName(s.kind);
        if (!src) return;
        const w = src.clone(); w.position.set(0, 0, 0);
        if (s.side < 0) {                             // linke Seite: gespiegelt, damit die Aussenseite nach links zeigt
          const f = new THREE.Group();                // und der Bremssattel hinten bleibt. Eigene Gruppe, sonst
          f.scale.z = -1; f.add(w); s.g.add(f);       // vermischt es sich mit der Drehung aus Blender.
        } else s.g.add(w);
      });
      return out;
    }, function (e) {
      console.warn('Auto nicht geladen, Ersatzblock:', e);
      fallback(body, slots, out);
      return out;
    });
    return out;
  }

  DS.Cars = { build: build, name: 'Rally-Auto (Blender)' };
})(window.DS = window.DS || {});
