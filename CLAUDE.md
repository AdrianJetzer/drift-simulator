# Drift-Simulator – Hinweise für Claude Code

Auto-Drift-Spiel im Browser: echtes 3D (three.js), Arcade-Fahrphysik mit Drift wie bei Mario Kart,
Regler für alle Fahrwerte, PS4-Controller, synthetischer Ton, drei Strecken. Stand: 18.12.2026.

## Mit dem Benutzer arbeiten

- Antworten und alle Texte im Spiel auf Deutsch mit Schweizer Schreibweise (ss statt ß).
- Ziel ist Fahrspass, nicht Realismus. Die realistische Simulation fand der Benutzer «nicht das, was ich suche».
  Der Arcade-Modus ist der Standard und der Modus, den er fährt. Der Simulationsmodus bleibt als zweiter Modus erhalten.
- Der Benutzer stimmt Werte selbst mit den Reglern ab und fügt dann das JSON aus «Werte kopieren» ein
  («neuer Arcade Standard»). Diese Werte kommen als `def` in `js/params.js`.
- Er fährt im Vorschau-Tab, während gearbeitet wird. Jedes Neuladen setzt sein Auto zurück und schaltet den Ton stumm,
  bis er wieder klickt. Darum selten neu laden und nie eine halb geänderte Datei liegen lassen.

## Technische Regeln

- Kein Build-Schritt, keine ES-Module, kein npm. Klassische `<script>`-Tags, alles hängt am globalen `window.DS`.
  Grund: Auf dem ursprünglichen Rechner gibt es weder Node noch Python.
- three.js liegt als `vendor/three.min.js` (r159) bei. Das ist die letzte Version mit klassischem Build,
  die Warnung dazu in der Konsole ist harmlos. Nicht aktualisieren.
- Ton ist vollständig mit Web Audio synthetisiert, es gibt keine Audiodateien.
- Reihenfolge der Skripte in `index.html`: three, params, physics, arcade, track, audio, billboards, cars, main.
- Die eigenen Skripte sind mit `?v=N` eingebunden. Nach Änderungen an `js/` die Nummer bei allen acht erhöhen.
  Sonst mischt der Browser beim Neuladen alte und neue Dateien aus dem Zwischenspeicher (so geschehen: neue `main.js`
  mit alter `params.js`, ein neuer Regler fehlte und das Auto rechnete mit NaN).

## Starten

- Windows: `powershell -NoProfile -ExecutionPolicy Bypass -File serve.ps1`, dann http://localhost:8377/
- Für die Vorschau in Claude Code liegt `.claude/launch.json` bei (Name `drift-simulator`, Port 8377).
- Auf einem Rechner mit Python oder Node geht jeder statische Server, zum Beispiel `python -m http.server 8377`.
- `index.html` direkt per Doppelklick (file://) ist so gedacht, wurde aber nie geprüft.
- Auf dem Mac startet `.claude/launch.json` den Server mit `python3 -m http.server 8377`.

## Server (Hetzner)

Das Spiel läuft öffentlich unter https://drift-simulator.2-29-223-205.sslip.io/ (http leitet auf https um).

- Aktualisieren: `sh deploy/deploy.sh` im Projektordner. Das kopiert `index.html`, `js/` und `vendor/` nach
  `/srv/drift-simulator/site` (per SSH als `root@2.29.223.205`) und startet den Container, falls nötig.
  Nur auf Wunsch des Benutzers ausführen, der Stand ist danach sofort öffentlich.
- Auf dem Server liefert ein eigener kleiner Caddy-Container die Dateien aus (`deploy/server/compose.yaml`,
  `deploy/server/Caddyfile`), mit `Cache-Control: no-cache`, damit ein neuer Stand sofort gilt.
- TLS und die Adresse macht der vordere Caddy des Servers: Eintrag am Ende von `/opt/specrun/caddy/Caddyfile`,
  Sicherung des Stands davor in `Caddyfile.vor-drift`. Diese Datei gehört auch anderen Projekten:
  nur in die bestehende Datei schreiben (gleiche Inode), vorher `caddy validate`, dann `caddy reload`.

## Dateien

| Datei | Inhalt |
|---|---|
| `index.html` | Layout, CSS, HUD, Panel mit Reglern, Knöpfe |
| `js/params.js` | Regler, Standardwerte und Voreinstellungen beider Modi (`DS.MODES`, `DS.defaults`, `DS.derive`) |
| `js/arcade.js` | Arcade-Fahrmodell `DS.Arcade` (Standard) |
| `js/physics.js` | Simulationsmodell `DS.Physics` (Einspurmodell mit Reifenkurve) |
| `js/track.js` | Strecken `DS.TRACKS`, Geometrie und Höhenprofil (`DS.buildTrack`) |
| `js/audio.js` | Ton `DS.Audio`: V8-Motor im AudioWorklet, Reifen, Leitplanke, Boost |
| `js/billboards.js` | Fünf auf Canvas gemalte Werbetafeln `DS.Billboards` |
| `js/cars.js` | Drei Rally-Autos `DS.Cars`, aus einfachen Körpern gebaut |
| `js/main.js` | Szene, Eingabe, Kameras, Leitplanken, Flug, Federung, HUD, Hauptschleife |
| `serve.ps1` | Kleiner statischer Webserver in PowerShell |

## Koordinaten

Physik: x nach rechts, y nach oben (Norden), Winkel `psi` gegen den Uhrzeigersinn. In three.js gilt X = x, Z = −y,
Y ist die Höhe. Das Auto dreht mit `rotation.y = psi`, Rotationsreihenfolge `YZX` (Richtung, Nicken, Rollen).
Lenkung: `input.steer` positiv = nach rechts.

## Auto und Federung (`js/cars.js`, `js/main.js`)

Der Benutzer wollte «ein cooles Rally Auto», drei Vorschläge zum Aussuchen und eine Federung, die bei der Landung
nachfedert, alles über Regler steuerbar. Entschieden: «wir behalten alle drei». Alle drei bleiben im Panel wählbar,
Standard ist der Rally-Hatch (Nummer 0).

- `DS.Cars.list` hat drei Modelle: Rally-Hatch (blau/gelb), Achtziger-Coupé (weiss mit rot-blauen Streifen),
  Wüsten-Truck (orange, Überrollkäfig, grössere Räder). Frei erfunden, ohne Marken und ohne echte Lackierungen.
  Das soll so bleiben.
- Gebaut aus Seitenprofilen (`THREE.Shape`, quer durchgezogen, mit Radhäusern), Kästen, Zylindern und Rohren.
  Achsen im Modell: x nach vorn, y nach oben, z nach rechts, Ursprung in der Mitte zwischen den Achsen am Boden.
  Aussenmasse rund 4.3 × 2 m, passend zu den Karosseriepunkten der Leitplanken.
- `DS.Cars.build(i)` liefert `{ body, wheel(), tail, wheelR }`. `carView.set(i)` in `main.js` tauscht das Modell,
  `setCar(i)` speichert die Wahl (Auswahl «Auto» im Panel unter «Ansicht»). Die Räder hängen an `carView.group`,
  nicht an der Karosserie: `wheels[i]` lenkt, `spin[i]` dreht sich mit dem Tempo.
- Federung (`updateSuspension`): nur das Bild, die Fahrphysik rechnet ohne sie. Drei gedämpfte Schwinger für Heben,
  Nicken und Wanken der Karosserie über den Rädern. Angetrieben von `car.gz` (Rampen, Mulden, Kuppen), vom Schlag
  bei der Landung (`car.kick`, in `vertical()` gesetzt) und von Längs- und Querbeschleunigung. Im Flug hängen die
  Räder aus (`susp.droop`), bei der Landung fällt die Karosserie in die Federn und schlägt am Federweg an.
- Regler in der Gruppe «Federung» (in beiden Modi, je eigene Werte): Federhärte, Dämpfung, Federweg,
  Schlag bei der Landung, Wanken und Nicken. `main.js` liest sie direkt aus `params`, nicht aus `P`.
- Gemessen im Standard (2 Hz, 30 %, 15 cm): Landung am steilen Kicker 15 cm tief (Anschlag), zurück auf +8 cm,
  dann −3 cm, nach 0.75 s ruhig. Über rund 20 cm Federweg schauen die Räder durch die Kotflügel.

## Arcade-Modell (`js/arcade.js`)

Das Auto hat eine Blickrichtung `psi`, eine Fahrtrichtung `theta` und ein Tempo `s` mit Vorzeichen.
Die Fahrtrichtung läuft der Blickrichtung hinterher, der Grip bestimmt, wie schnell. Es gibt keine Reifenkräfte.

- Drift per gehaltener Taste (Kart-Stil) oder automatisch ab einer Querbeschleunigung (`driftG`).
- Im Drift bleibt die Fahrtrichtung um einen Grundwinkel versetzt. «Direktheit im Drift» gibt einen Teil der Drehung
  sofort an die Fahrtrichtung weiter.
- Die Drift-Taste rastet die Seite ein, auf die der Stick selbst zeigt (`inp.steer`), nicht die der geglätteten Lenkung.
  Steht der Stick beim Drücken in der Mitte, wartet sie, bis er eine Seite zeigt. Sonst rastete kurz nach einem Drift
  die alte Seite ein.
- Drift-Ende: Im automatischen Drift wechselt die Seite nur, wenn auf der neuen Seite weitergedriftet wird
  (Querbeschleunigung mindestens `driftG / 2`). Nach dem Drift klingt der Grundwinkel `off` nur noch ab, und steht
  die Karosserie beim Ende noch nicht so quer wie `off`, gilt der echte Winkel. Ohne das sprang die Fahrtrichtung
  bei leichtem Gegenlenken 23–29° zur falschen Seite.
- Gas weg bremst von selbst wie ein Elektroauto (`regen`).
- Boost in drei Stufen durch langes Driften. Im Standard ist `boost` 0 und damit aus.

## Strecken (`js/track.js`)

Drei Strecken, alle 21.6 m breit (`TRACK_WIDTH` in `main.js`), Abtastung alle 1.5 m:

1. **Rundkurs**: Catmull-Rom durch Kontrollpunkte, flach.
2. **Sprungkurs**: aus Geraden und Kreisbögen (`pathBuilder`), rund 1480 m, mit Höhenprofil:
   - zwei Sprünge (Rampe 3.2 m hoch, Lücken 22 m und 30 m mit Wassergraben, Landerampe 2.4 m hoch),
     nötig sind etwa 100 und 120 km/h an der Kante
   - Steilwand: 180 Grad, Radius 55 m, aussen 50° steil und 12.9 m hoch, Querschnitt parabelförmig
3. **Achterbahn**: ebenfalls mit `pathBuilder`, rund 2020 m, gebaut auf Wunsch «verrückt». Die erste Fassung mit
   Geraden von 400 m fand der Benutzer langweilig, «speziell wenn es zu lange geradeaus geht». Darum gilt hier:
   Gerade Stücke über rund 100 m nur dort, wo ein Kunststück darauf liegt. Der Reihe nach:
   - Startlinie hinter dem Wassergraben, dann der Slalom
   - steiler Kicker (anstelle des Loopings, den der Benutzer wieder draussen haben wollte: «das bringt's nicht»):
     Rampe 20 m lang und 8 m hoch, an der Kante 31 Grad. Flug 111 m bei 145 km/h, 150 m bei Höchsttempo, bis 29 m hoch.
     Die Kante liegt 162 m vor der Brücke, damit auch der weiteste Flug davor endet. Davor 60 m gerade zum Ausrichten.
   - unter der Brücke durch, schnelle Linkskurve, im S (Radius 60 m) hinauf auf die obere Ebene (26 m)
   - Steilwand oben über 180 Grad
   - Brücke auf Pfeilern: im S (Radius 80 m) zurück, über die eigene Strecke hinweg, Rechtskurve (siehe unten)
   - Kicker am Ende der Brücke: Rampe 22 m lang und 5 m hoch (ein Sprung ohne Lücke), dahinter fällt der Hang 26 m
     auf 130 m ab. Bei Vollgas 130 m Flug, höchster Punkt 37 m, Landung am Fuss des Hangs.
   - Doppelwelle: Kuppen 5 m und 6 m hoch, 26 m auseinander, Senke dazwischen nur 2 m tief. Ab rund 150 km/h
     springt das Auto von der ersten ab und landet auf dem Rücken der zweiten. Langsamer setzt es in der Auffahrt
     der zweiten auf und verliert Tempo (bis 30 %, in `vertical()`).
   - Haarnadel rechts (Radius 45 m), Sprung über den Wassergraben (Lücke 22 m)

   Die Grundhöhe steht als Stützpunkte `[Weg, Höhe]` in `hills`, dazwischen weiche Übergänge.
   `crest: true` schaltet für diese Strecke das Abheben an Kuppen und das Gefälle ein (siehe unten).
   Die Gerade auf der Brücke (`p.line(69.0136)`) schliesst die Strecke in Nord-Süd-Richtung. Wer Längen ändert,
   muss sie neu abgleichen (`closeError`), `close()` gleicht nur Ost-West aus.

`track.nearest(x, y, out, z)` liefert Abstand, Index, Abschnitt und Richtung nach aussen.
`track.surface(x, y, out, z)` liefert Höhe, Lücke, Quergefälle und seitliche Lage, dazu Steigung `hs`, Wölbung `hc`
und `loop` (Nummer des Loopings). `track.hAt(i, end, off)` ist für den Szenenaufbau.

Alles Streckenabhängige in der Szene hängt an der Gruppe `world` und wird in `buildWorld()` neu gebaut
(`setTrack(i)`). Werbetafeln und Bäume werden automatisch platziert.

## Höhe, Flug und Steilwand (`js/main.js`)

- `substep()` ist ein Physikschritt von 1/300 s: Fahrmodell oder `flyStep`, dann `collideWalls()`, dann `vertical()`.
- Das Auto klebt an der Fahrbahn. In die Luft kommt es nur über einer Lücke oder bei einem Absatz von mehr als 0.5 m.
- Im Flug gilt doppelte Schwerkraft (`G_AIR`), sonst wären die Sprünge bei Vollgas rund doppelt so weit.
  Der Stick dreht Nase und Flugrichtung (Regler «Lenkung im Flug», Standard 15 °/s), das Auto legt sich in die Kurve.
- Ein Absatz nach oben hält das Auto auf wie eine Mauer (`blockStep()`): Steigt die Fahrbahn in einem Schritt um mehr
  als 0.6 m, bleibt das Auto stehen, wo es war. Ohne das fuhr es rückwärts die Kante eines Kickers einfach hoch.
- Zu kurz gesprungen: `respawn()` setzt das Auto 70 m vor die Rampe.
- Im Flug begrenzt nichts (Wunsch des Benutzers): `collideWalls()` gilt nur am Boden. Wer neben der Strecke auf der Wiese
  aufkommt (`surf.lat` ausserhalb, Höhe 0), wird von `offTrack()` zurückgesetzt: nach einem Sprung 70 m vor dessen Rampe,
  nach dem Abheben an einer Kuppe 70 m vor die Stelle des Abhebens (`car.offIdx`). Gilt auf allen Strecken.
  Schon 6 Grad schief am Absprung reichen am steilen Kicker für die Wiese, im Flug lässt sich gegenlenken.
- Steilwand im Arcade-Modus: Die Neigung dreht das Auto zur Kurvenmitte. Die Stärke ist auf das Höchsttempo abgestimmt,
  bei Vollgas pendelt es sich ohne Lenken auf 80 % der Wandhöhe ein. Dazu kommt eine Dämpfung quer zur Strecke.
  Mit echter Schwerkraft wäre der Effekt bei Arcade-Tempo kaum spürbar.
- Rampen und Mulden drücken das Auto in die Federn (`car.gz`, geglättete Beschleunigung nach oben) und lassen den
  Controller vibrieren. Hängt ein Rad schon über einer Kante (Kicker), bleibt die Neigung des Autos, wie sie ist.
  Ohne das nickte die Nase am Absprung für ein, zwei Bilder steil nach unten.
- Leitplanken: Sechs Karosseriepunkte dürfen `track.width / 2` nicht überschreiten, am Boden und in der Wand.

- Nur Strecken mit `track.crest` (Achterbahn): Fällt die Fahrbahn an einer Kuppe schneller weg, als das Auto fallen kann
  (`v² · hc < −1.15 · G_AIR`), hebt es ab. Gefälle schiebt, Steigung bremst. Die alten Strecken bleiben, wie sie waren.
- Auf Strecken mit `track.high` steigt die Kamera von oben mit dem Auto mit.

## Brücke und Kreuzung (`js/track.js`, `js/main.js`)

Die Strecke kreuzt sich in der Draufsicht, `nearest` sucht aber nur in der Ebene. Darum:

- `bridges` in der Streckenbeschreibung markiert Abschnitte auf Pfeilern (`track.span`). Dort baut `buildWorld()`
  statt der Mauer eine eigene Fahrbahn mit Trägern und Pfeilern, unter der man durchfahren kann.
- `buildTrack` sucht, wo die Brücke die übrige Strecke quert (`track.crossings`), und markiert alle Abschnitte im
  Umkreis von 45 m. Dort zählt bei `nearest(x, y, out, z)` auch der Höhenunterschied zur Höhe `z`, und Fahrbahn,
  die mehr als 1.5 m über dem Auto liegt, zählt gar nicht (wer unter der Brücke fliegt, meint die Strasse).
  Fahrmodell, Leitplanken, Räder und Kamera geben darum immer `car.z` mit. Ohne `z` zählt nur die Draufsicht
  (Bäume, Werbetafeln).
- Kamera von oben: Die Brücke wird durchsichtig, solange das Auto darunter ist. Auf der Minikarte ist sie dunkel.
- Gemessen: In rund 600 Zufallsfällen an der Kreuzung wechselte das Auto nie die Ebene.

## Looping (`js/track.js`, `js/main.js`)

Zurzeit hat keine Strecke einen Looping: Der Benutzer liess ihn aus der Achterbahn wieder ausbauen. Der Code dafür
ist noch da und springt an, sobald eine Strecke `loops` angibt (in `coaster()` war es `p.shift(36, 26)` mit
`loops.push({ s0, s1, radius: 23 })`). Den Regler «Schwerkraft im Looping» gibt es nicht mehr, der Wert steht fest
in `G_LOOP_ARC`.

Die Strecke ist in der Draufsicht eine Linie, ein Looping passt da nicht hinein. Darum der Trick:

- In der Draufsicht steht für den Looping nur ein kurzes Verbindungsstück (`p.shift`), seine Abschnitte sind in
  `track.loopAt` markiert und gelten als Lücke. Dort wird keine Strasse gebaut.
- `track.loops[k].at(u, out)` beschreibt das Band im Raum: Schleifenlinie (unten weit, oben eng, Radius 13 m),
  149 m lang, und es wandert 26 m zur Seite, damit Einfahrt und Ausfahrt nebeneinander liegen.
- Fährt das Auto in einen markierten Abschnitt, übernimmt `loopStep`: Das Fahrmodell rechnet auf einem abgerollten,
  geraden Band gleicher Breite (`car.loop` mit `u` und `n`), Lenken, Driften und Leitplanken gehen wie überall.
  Nur das Bild wird um die Schleife gebogen. `car.x, y, z` bleiben die Lage in der Welt.
- Schwerkraft wirkt entlang des Bands, im Arcade-Modus mit 2 g (`G_LOOP_ARC`, der Benutzer fand 1 g «etwas schwach»),
  im Simulationsmodus mit 1 g. Mit 2 g fällt das Tempo
  bei Vollgas von 160 auf rund 100 km/h am Scheitel, unter rund 70 km/h Einfahrt reicht es nicht mehr.
  Die Fliehkraft drückt das Auto in die Federn und lässt den Controller vibrieren.
- Kopfüber und zu langsam fällt das Auto herunter und setzt 110 m vor dem Looping
  wieder auf. Von dort reicht Vollgas geradeaus wieder (Einfahrt mit 147 km/h).
- Kamera von hinten: fährt auf dem Band mit und steht oben kopfüber. Kamera von oben: Der Looping wird durchsichtig,
  solange das Auto darin ist.

## Ton (`js/audio.js`)

V8 mit Zündfolge, Krümmer- und Rohrresonanz, Basslage, Schubknallen. Virtuelles 6-Gang-Getriebe.
Reifen und Effekte laufen am Kompressor vorbei. Der Ton startet erst nach einem Klick oder Tastendruck (Browser-Regel).

Der Benutzer wollte ausdrücklich: viel Bass, und im Drift normalen Motorklang ohne Stottern. Darum bleibt die Drehzahl
unter dem Begrenzer (höchstens 6900/min, Begrenzer bei 7150/min).

## Prüfen

Claude kann weder hören noch mit dem Controller fahren. Darum messen und im Bericht klar sagen, was nur gemessen ist.

- **Fahrphysik**: synchron in der Seite. `DS.app.placeCar(idx)`, Zustand setzen (`car.s`, `car.theta` im Arcade-Modus,
  `car.vx`, `car.vy` im Simulationsmodus), `DS.app.input` füllen, dann `DS.app.substep()` in einer Schleife.
  Vorher `DS.Audio.hit` durch eine leere Funktion ersetzen und danach zurücksetzen, am Schluss `DS.app.reset()`.
  Synchrone Schleifen stören den fahrenden Benutzer nicht, laufende Tests über mehrere Bilder schon.
- **Arcade-Modell allein**: `js/params.js` und `js/arcade.js` laufen auch in Node (mit `vm` und einem leeren `window`),
  ohne Browser und ohne den fahrenden Benutzer zu stören. Gut für Vorher-Nachher-Vergleiche fester Abläufe.
- **Leitplanken**: einige hundert Zufallsfälle je Modus, grösste Überschreitung der Karosseriepunkte messen
  (bisher rund 3 cm).
- **Ton**: mit `OfflineAudioContext` durch `DS.Audio._buildGraph(ctx)` rendern, Pegel, Spitzen und Spektrum messen.
  Fahrmodell des Tons über `DS.Audio._createDrive()` und `_driveStep()`.
- **Bild**: Screenshots in der Sicht von hinten (`DS.app.ui.cam = 'chase'`), danach den alten Wert wiederherstellen.
  Für Nahaufnahmen des Autos: `DS.app.three` (`scene`, `camera`, `renderer`) mit eigener Kamera rendern und das Bild
  sofort mit `toDataURL()` lesen. `DS.app.setCar(i)` wechselt das Auto und speichert die Wahl, danach zurückstellen.
  Nach `placeCar()` erst ein Bild abwarten, sonst löscht der Kamerasprung den Schlag in die Federung (`cam.snap`).
  `DS.app.hold = true` hält die Fahrt an, Bild und Kamera laufen weiter: so lässt sich das Auto für ein Bild
  an eine Stelle setzen, auch mitten in den Looping (mit `substep()` hineinfahren). Danach wieder `false`.
  Ist der Vorschau-Bereich nicht sichtbar, läuft das Spiel dort nur mit wenigen Bildern pro Sekunde.
- Weitere Zugriffe: `DS.app.track`, `setTrack(i)`, `setMode('arcade' | 'sim')`, `getP()`, `applyPreset(i)`, `car`, `ui`,
  `susp` (Zustand der Federung).

## Gespeicherter Zustand

`localStorage`, Schlüssel `driftsim.v1`, mit `v: 2`. Das gewählte Auto steht dort als `car` (Nummer in `DS.Cars.list`). Ist eine Voreinstellung gewählt, gelten immer deren aktuelle Werte,
gespeicherte Reglerwerte zählen nur bei «Eigene Einstellung». Wer die Reihenfolge der Voreinstellungen ändert,
muss die Versionsnummer erhöhen und migrieren.

## Offene Punkte

- Die Standardwerte der Federung sind eine erste Annahme von Claude. Der Benutzer hat die Autos angesehen und behält
  alle drei, zur Federung fehlt noch eine Rückmeldung.

- «GTP who?» stand in der Vorgabe, gemalt ist «GPT who?». Ob der Dreher Absicht war, ist nicht geklärt.
- Kleine Zusatzzeilen auf drei Werbetafeln stammen von Claude, der Benutzer hat sie noch nicht kommentiert.
- Das Schubknallen des Motors ist noch drin, auch dazu fehlt eine Rückmeldung.
- Am Ausgang der Steilwand zieht die auslaufende Neigung rund 40 m lang nach links.
- Im Simulationsmodus wirkt in der Steilwand nur die echte Schwerkraft, die Wand trägt dort kaum.
- Achterbahn: Die kurvige Fassung fand der Benutzer «super», die Physik am Absprung «toll» (nach dem Beheben des
  Nickens an der Kante). Der steile Kicker und der freie Flug mit Rücksetzen von der Wiese sind gemessen und im
  Standbild geprüft, von ihm aber noch nicht gefahren.
- Im Flug gehen Auto und Bäume, Pfeiler oder Werbetafeln durcheinander hindurch, dafür gibt es keine Kollision.
- Am Kicker landet das Auto bei Vollgas flach am Fuss des Hangs. Ob das zu hart wirkt, ist offen.
