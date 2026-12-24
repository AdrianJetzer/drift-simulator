# Drift-Simulator – Hinweise für Claude Code

Auto-Drift-Spiel im Browser: echtes 3D (three.js), Arcade-Fahrphysik mit Drift wie bei Mario Kart,
Regler für alle Fahrwerte, PS4-Controller, synthetischer Ton, drei Strecken. Stand: 24.12.2026 (v=126).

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
- Reihenfolge der Skripte in `index.html`: three, params, physics, arcade, track, audio, billboards, glb, cars, trees, horizon, bots, train, room, main.
- Die eigenen Skripte sind mit `?v=N` eingebunden. Nach Änderungen an `js/` die Nummer bei allen vierzehn (und beim Titelsong) erhöhen.
  Die Nummer steht im Spiel halb durchsichtig unten rechts (`#version`, Wunsch: «sonst weiss ich nie, ob ich schon das
  neuste fahre»), `main.js` liest sie aus der eigenen Skriptadresse. Darum bei jeder Änderung erhöhen, auch an `index.html`.
  `cars.js` hängt dieselbe Nummer auch an die Modelle in `models/` (liest sie aus der eigenen Skriptadresse).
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

- Aktualisieren: `sh deploy/deploy.sh` im Projektordner. Das kopiert `index.html`, `admin/`, `js/`, `models/`, `images/`, `music/` und `vendor/` nach
  `/srv/drift-simulator/site` (per SSH als `root@2.29.223.205`) und startet den Container, falls nötig.
  Nur auf Wunsch des Benutzers ausführen, der Stand ist danach sofort öffentlich.
- Auf dem Server liefert ein eigener kleiner Caddy-Container die Dateien aus (`deploy/server/compose.yaml`,
  `deploy/server/Caddyfile`), mit `Cache-Control: no-cache`, damit ein neuer Stand sofort gilt. Unter `/ws` leitet er
  an den Online-Dienst weiter (Container `relay`, `node:22-alpine`, nur im internen Netz `intern`).
- `deploy.sh` kopiert auch `relay.js`, `js/room.js`, `js/bots.js` und `js/track.js` nach `relay/` (die Gegner brauchen die Strecken, eine
  Änderung an `track.js` startet darum auch `relay` neu) und startet `relay` bzw. `web` nur neu, wenn sich deren Datei
  geändert hat (ein Neustart des Dienstes trennt alle Fahrer kurz, sie verbinden sich von selbst wieder).
  Vor einem Neustart von `web` prüft es die Caddy-Konfiguration.
- TLS und die Adresse macht der vordere Caddy des Servers: Eintrag am Ende von `/opt/specrun/caddy/Caddyfile`,
  Sicherung des Stands davor in `Caddyfile.vor-drift`. Diese Datei gehört auch anderen Projekten:
  nur in die bestehende Datei schreiben (gleiche Inode), vorher `caddy validate`, dann `caddy reload`.

## Einstellungen nur unter `/admin`

Wunsch: «die Einstellungen (der Button) ist nur noch verfügbar wenn man auf die url noch mit "/admin" geht». `admin/index.html`
leitet auf `/?admin` um, `ADMIN` in `main.js` setzt `body.admin`. Ohne das: kein Knopf, keine Taste H, und gespeicherte eigene
Fahrwerte oder der Simulationsmodus gelten nicht (sie bleiben im Speicher). Kein Passwortschutz. Unter `/admin` ist der Knopf
auch auf dem Handy da. Kamera «Übersicht», Streckenknopf, Taste T und Share sind entfernt (Wunsch).

## Anzeige (`index.html`, `stripHud` in `js/main.js`)

Wunsch: «neu sieht man klar und deutlich die aktuelle Position oben links, Runde 1/3, die verbleibende Zeit, aktuelles
Power-Up», «Die Buttons mit Text werden mit Icons dargestellt». Aus fünf Bildern wählte er «C - TV-Rennen».

- `#strip` oben links: schräge Leiste mit Position, Runde, Restzeit (rot unter 30 s) und Power-Up. Kein Power-Up: blasses
  Fragezeichen, Schild an: blau mit Sekunden. Ohne Online-Dienst «Solo» und Rundenzeit, auf der Testfläche nur das Power-Up,
  in Lobby und Streckenwahl ausgeblendet. Texte ändern sich nur bei neuem Wert (`stripSet`).
- Symbole: `ICON` in `main.js`, `setIcon(el, name)`. Knöpfe oben rechts nur mit Symbol, Text im Hinweis (`title`). Rote Zahl an der
  Flagge = Stimmen für den Abbruch, Flagge gelb = ich bin dafür, Lautsprecher gelb = Ton wartet auf einen Klick.
- Tempo-Karte (`#hudSpeedCard`) und Anzeige unten links (`#teleCard`, Boost, Gas, Bremse, Controller) nur unter `/admin` (Wunsch).
  Das Tempo sieht man sonst nirgends, darauf hat Claude hingewiesen, ohne Antwort.
- Niedrige Fenster (Handy) und schmale (`@container`) verkleinern die Leiste, hochkant stehen die Knöpfe darunter.

## Dateien

| Datei | Inhalt |
|---|---|
| `index.html` | Layout, CSS, HUD, Panel mit Reglern, Knöpfe |
| `admin/index.html` | Leitet `/admin` auf `/?admin` um |
| `js/params.js` | Regler, Standardwerte und Voreinstellungen beider Modi (`DS.MODES`, `DS.defaults`, `DS.derive`) |
| `js/arcade.js` | Arcade-Fahrmodell `DS.Arcade` (Standard) |
| `js/physics.js` | Simulationsmodell `DS.Physics` (Einspurmodell mit Reifenkurve) |
| `js/track.js` | Strecken `DS.TRACKS`, Geometrie und Höhenprofil (`DS.buildTrack`) |
| `js/audio.js` | Ton `DS.Audio`: V8-Motor im AudioWorklet, Reifen, Leitplanke, Boost |
| `js/billboards.js` | Fünf auf Canvas gemalte Werbetafeln `DS.Billboards` |
| `js/glb.js` | Kleiner eigener Lader für `.glb` aus Blender (`DS.loadGLB`) |
| `js/cars.js` | Das Auto `DS.Cars`: lädt `models/rally.glb`, Ersatzblock, falls das nicht geht |
| `js/trees.js` | Bäume `DS.Trees`: Laubbaum, Birke, Tanne, Busch |
| `js/train.js` | Bahn auf Rundkurs und Sprungkurs `DS.Train`: Gleis, Tunnel, Bahnübergang, Lok und drei Wagen |
| `js/horizon.js` | Horizont `DS.Horizon`: Alpen, Hügel, Stadt |
| `blender/rally.py` | Baut das Blender-Auto per Skript, schreibt `models/rally.glb` und `blender/rally.blend` |
| `js/main.js` | Szene, Eingabe, Kameras, Leitplanken, Flug, Federung, HUD, Online, Hauptschleife |
| `deploy/server/relay/relay.js` | Online-Dienst (Node ohne Pakete), läuft auf dem Server als Container `relay` |
| `js/room.js` | Raum: Rennuhr, Streckenwahl, Weitergabe. Läuft im Online-Dienst und im Browser (Offline-Modus) |
| `js/bots.js` | Computer-Gegner, laufen im Raum |
| `images/title.webp`, `title-small.webp` | Titelbild |
| `music/title.m4a` | Titelsong |
| `blender/titel/` | Skripte für das Titelbild |
| `serve.ps1` | Kleiner statischer Webserver in PowerShell |
| `tests/` | Prüfskripte für Node und unsichtbaren Browser, Übersicht in `tests/README.md` |

## Home, Offline und Online (`js/main.js` Abschnitt «Home», `js/room.js`, v=116)

Wunsch: «Wenn jemand neu auf die Seite kommt, landet er im Home … Auf dem Home Screen läuft dieser Song. Nur da, nicht im game.
Offline-Mode: er spielt gegen die 6 Gegner … Online-Mode: falls niemand da ist, ein Rennen started, sonst landet er in der Lobi».

- Jedes Laden beginnt im Home (`home.open`, `body.home`). Solange fährt und zeichnet das Spiel nichts und ist mit niemandem verbunden.
  `homePlay('offline' | 'online')` startet, `homeOpen()` (Haus-Knopf oben rechts, Wahl von Claude) meldet ab und räumt auf (`netLeave`).
- Die Versionsnummer unten rechts ist auch im Home zu sehen (Wunsch, v=118).
- Song: Browser erlauben ihn erst nach einem Klick. Lehnt der Browser ab, steht zuerst «Klicken oder Taste drücken» (`home.stage`
  `press`), danach kommen die Knöpfe (`menu`). Beim Start blendet er in 0.9 s aus. Motor und Reifen sind im Home still (`DS.Audio.setQuiet`).
  Der Ton ist bei jedem Laden an, auch wenn er zuletzt ausgeschaltet war (Wunsch, v=117). Der erste Klick auf den Lautsprecher startet den Song.
  Quelle: Suno, vom Benutzer geliefert, in AAC umgewandelt, ohne Metadaten, um 5.3 dB angehoben mit Begrenzer (v=120). Vorher war er
  11 dB leiser als der Motor (−20.7 gegen −9.2 LUFS beim Regler auf 70 %).
- Offline: `DS.Room.offline({ fill: 7 })` sieht aus wie ein WebSocket, dahinter läuft derselbe Raum wie im Online-Dienst (`room.js`).
  Sieben Autos, also sechs Gegner. Online bleiben es sechs Autos, allein also fünf Gegner.
  `room.js` und `bots.js` dürfen darum nichts nur für Node oder nur für den Browser benutzen.
- Titelbild: aus fünf und nochmals fünf Entwürfen wählte er «A4: Tief und nah». Neu rechnen:
  `sh blender/titel/alle.sh 6 2560 1440 220 fin`, danach mit ffmpeg leicht geschärft und mit cwebp gespeichert.
- Gemessen (Testbrowser am Mac): drei Offline-Rennen, Gegner stehen in 0 % der Bilder, längstes Bild 16.8 ms. Echtes Handy nicht geprüft,
  Mischung und Lautstärke des Songs nicht gehört.
- Prüfen: Tests müssen zuerst `DS.app.homePlay('online')` aufrufen, von selbst verbindet sich das Spiel nicht mehr.

## Koordinaten

Physik: x nach rechts, y nach oben (Norden), Winkel `psi` gegen den Uhrzeigersinn. In three.js gilt X = x, Z = −y,
Y ist die Höhe. Das Auto dreht mit `rotation.y = psi`, Rotationsreihenfolge `YZX` (Richtung, Nicken, Rollen).
Lenkung: `input.steer` positiv = nach rechts.

## Auto und Federung (`js/cars.js`, `js/main.js`)

Es gibt nur noch ein Auto: das Rally-Auto aus Blender (siehe unten). Die drei früheren, aus einfachen Körpern
gebauten Autos (Rally-Hatch, Achtziger-Coupé, Wüsten-Truck) hat der Benutzer entfernen lassen («die drei low poly
Autos fliegen nun raus, wir behalten nur das Blender Modell»), die Auswahl «Auto» im Panel ist weg.

- Achsen im Modell: x nach vorn, y nach oben, z nach rechts, Ursprung in der Mitte zwischen den Achsen am Boden.
  Aussenmasse rund 4.3 × 2 m, passend zu den Karosseriepunkten der Leitplanken. Frei erfunden, ohne Marken.
- `DS.Cars.build()` liefert `{ body, wheel(side), hub(side), tail, wheelR, ready }`. `carView.set()` in `main.js`
  baut das Auto. Lädt die Datei nicht (etwa unter `file://`), zeigt `cars.js` einen schlichten Block mit Rädern.
  Die Räder hängen an `carView.group`, nicht an der Karosserie: `wheels[i]` lenkt, `spin[i]` dreht sich mit dem Tempo.
- Federung (`updateSuspension`): nur das Bild, die Fahrphysik rechnet ohne sie. Drei gedämpfte Schwinger für Heben,
  Nicken und Wanken der Karosserie über den Rädern. Angetrieben von `car.gz` (Rampen, Mulden, Kuppen), vom Schlag
  bei der Landung (`car.kick`, in `vertical()` gesetzt) und von Längs- und Querbeschleunigung. Im Flug hängen die
  Räder aus (`susp.droop`), bei der Landung fällt die Karosserie in die Federn und schlägt am Federweg an.
- Regler in der Gruppe «Federung» (in beiden Modi, je eigene Werte): Federhärte, Dämpfung, Federweg,
  Schlag bei der Landung, Wanken und Nicken. `main.js` liest sie direkt aus `params`, nicht aus `P`.
- Gemessen im Standard (2 Hz, 30 %, 15 cm): Landung am steilen Kicker 15 cm tief (Anschlag), zurück auf +8 cm,
  dann −3 cm, nach 0.75 s ruhig. Über rund 20 cm Federweg schauen die Räder durch die Kotflügel.

### Auto aus Blender (`blender/rally.py`, `models/rally.glb`)

Auf Wunsch «super detailliertes Rally Auto», Weg über Blender. Vorbild war ein Bild des Benutzers (moderner Rally-Hatch
mit Red-Bull-Lackierung), sein Auftrag: «EINFACH OHNE RED BULL». Darum keine Logos, keine Sponsoren, auch kein
Löwe und keine «308» (Peugeot), Startnummer 18.

- Gebaut wird nur per Skript, Blender läuft dafür im Hintergrund, die Blender-App muss nicht offen sein:
  `/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python blender/rally.py -- render`
  (`render` schreibt Ansichten nach `blender/render/`, nicht im Repo). Blender 5.3. Wer Masse oder Farben ändert,
  ändert `rally.py` und baut neu, `rally.blend` ist nur zum Anschauen und wird jedes Mal überschrieben.
- Karosserie: Querschnitte (`STATIONS`) entlang x, dazwischen glatt interpoliert, Radhäuser per Boolean ausgeschnitten.
  Die grossen Farbflächen (Silber vorn, Gelb, Rot) sind entlang von Ebenen in die Karosserie geschnitten
  (`paint_regions`), das gibt saubere Kanten. Kleine Teile (Scheiben, Lichter, Gitter, Nummern, Streifen) sind
  feine Netze, die per Shrinkwrap auf die Karosserie projiziert werden (`decal`). Auf stark gewölbte Stellen
  projiziert franst das aus, darum dort keine grossen Flächen projizieren.
- Aufbau, den `cars.js` erwartet: Objekt «Karosserie» (alles zu einem Netz zusammengefügt), «Rad» im Ursprung mit Achse
  entlang Blender-y und Aussenseite nach −y, «Nabe» (Bremssattel, lenkt mit, dreht nicht). Das Material «Ruecklicht»
  ersetzt das Spiel durch sein Bremslicht. Die linken Räder spiegelt das Spiel (`scale.z = −1` in eigener Gruppe).
- Heck auf Wunsch («heck nur flach, das muss detaillierter sein mit den lichtern»): Rückleuchten aus Gehäuse,
  rotem Glas, LED-Bändern, Blinker und Rückfahrlicht, aufgedickt (`decal(..., thick=)`), Leuchtband quer über die
  Klappe, drittes Bremslicht am Dachspoiler. Alle LED-Teile haben das Material «Ruecklicht» und leuchten beim Bremsen.
  Eigener Stossfänger mit Lüftungsgittern, Kennzeichen, Diffusor mit Finnen und vier dicken Endrohren darunter
  («da müssen 4 fette auspuffrohre hin»). Die rote Abschleppschlaufe hinten wollte er weg.
  Ansichten: `-- schoen` (drei Bilder) oder `-- schoen schoen_heck` (nur Nahansicht Heck).
- Rund 50 000 Dreiecke, 17 Materialien, Datei 2.4 MB. Gemessen: Bildaufbau gleich schnell wie mit den einfachen
  Autos, weniger Zeichenaufrufe (62 statt 114), weil die Karosserie ein Netz ist.
- Lack, Glas und Chrom glänzen über eine Spiegelung (`scene.environment` in `main.js`, Himmel und zwei helle Flächen).
  Die übrige Welt ist matt und davon nicht betroffen.
- `js/glb.js` ist eigener Code, weil der GLTFLoader von three.js für r159 nur als ES-Modul existiert. Er kann nur,
  was der Export aus `rally.py` braucht (siehe Kopf der Datei). Unter `file://` lädt der Browser keine `.glb`,
  dann fällt das Spiel auf Auto 0 zurück.

## Arcade-Modell (`js/arcade.js`)

Das Auto hat eine Blickrichtung `psi`, eine Fahrtrichtung `theta` und ein Tempo `s` mit Vorzeichen.
Die Fahrtrichtung läuft der Blickrichtung hinterher, der Grip bestimmt, wie schnell. Es gibt keine Reifenkräfte.

- Drift nur automatisch ab einer Querbeschleunigung (`driftG`). Die Drift-Taste (✕, R1, Shift) hat der Benutzer entfernen
  lassen («die taste muss raus»), samt Regler «Stick-Einfluss im Drift». `readInput()` gibt sie nur noch im
  Simulationsmodus als Handbremse weiter. Der Code in `arcade.js` (`driftHeld`, `driftRange`, Hüpfer) ist noch da, aber
  unbenutzt; was unten zur Drift-Taste steht, gilt nur dafür.
- Im Drift bleibt die Fahrtrichtung um einen Grundwinkel versetzt. «Direktheit im Drift» gibt einen Teil der Drehung
  sofort an die Fahrtrichtung weiter.
- Die Drift-Taste rastet die Seite ein, auf die der Stick selbst zeigt (`inp.steer`), nicht die der geglätteten Lenkung.
  Steht der Stick beim Drücken in der Mitte, wartet sie, bis er eine Seite zeigt. Sonst rastete kurz nach einem Drift
  die alte Seite ein.
- Drift-Haltezeit (`driftHold`, Regler, Wunsch des Benutzers mit Standard 0.25 s): Der automatische Drift beginnt erst, wenn
  die Querbeschleunigung so lange zur selben Seite reicht (`holdT`). Nicht mit der Drift-Taste, nicht beim Seitenwechsel
  und nicht kurz nach einem Drift (`dk` > 0.5).
- Drift-Ende: Im automatischen Drift wechselt die Seite nur, wenn auf der neuen Seite weitergedriftet wird
  (Querbeschleunigung mindestens `driftG / 2`). Nach dem Drift klingt der Grundwinkel `off` nur noch ab, und steht
  die Karosserie beim Ende noch nicht so quer wie `off`, gilt der echte Winkel. Ohne das sprang die Fahrtrichtung
  bei leichtem Gegenlenken 23–29° zur falschen Seite.
- Seitenwechsel im Drift (Gegenlenken, Wunsch: «wenn ich am driften bin, und lenke auf die andere seite, dann geht das zu
  ruckartig»): Beim Wechsel der Drift-Seite schwenken Grundwinkel `off` und Karosserie in `driftSwitch` Sekunden
  (Regler «Seitenwechsel im Drift», Standard 0.8 s) auf die neue Seite, weich an- und auslaufend (`swT`, `swLim`).
  Vorher riss eine feste Rate die Karosserie herum. Gemessen in Node, 120 km/h, voll Gegenlenken: höchste Drehrate der
  Karosserie 188 °/s vorher, 127 °/s nachher (0.4 s: 141, 1.2 s: 112), halb Gegenlenken 153 → 96 °/s.
- Gegenlenken fängt den Drift ab (Wunsch: «ich drifte gegen links … wenn ich gegen rechts lenke, dann schiebt es das
  Kart irgendwie komisch nach rechts vorne … speziell bei kleinen Lenkbewegungen nach rechts»). Vorher blieb das Auto beim
  Gegenlenken rund 22° quer stehen, die Fahrtrichtung drehte aber schon zur neuen Seite (Direktheit und eine Regel, die
  beim Einlenken die Karosserie querstellt, zogen die Nase zurück). Jetzt (`counter` in `step`): Je weiter gegengelenkt
  (bis `counterFull` = Stick 0.35), desto kleiner der Grundwinkel `off`. Er schrumpft weich (Rate bis `counterRate`,
  wächst langsam an, läuft aus), und zwar indem die Karosserie gerade dreht (`psi` macht die Änderung mit), nicht die
  Fahrtrichtung. Direktheit und Querstell-Regel sind beim Gegenlenken weich ausgeblendet. Abgefangen (`caught`) wächst
  der Winkel nicht wieder, bis man wieder deutlich in den Drift lenkt. Die Drift-Seite wechselt erst, wenn das Auto
  gerade steht (`|off| < 1.5°`), dann folgt der weiche Seitenwechsel. Mit gehaltener Drift-Taste gilt das alles nicht.
  Gemessen in Node (120 km/h, Linksdrift, dann rechts): Stick 0.2 dreht die Nase in rund 0.7 s von 23° auf 3° gerade,
  höchstens 56 °/s, die Fahrtrichtung bleibt fast ruhig. Grösster Ruck wie vorher (2.3 k°/s²). Drift ohne Gegenlenken
  und Slalom unverändert (gleiche Endlage). Prüfskripte lagen im Scratchpad (`arc/left.js`, `flip.js`, `same.js`).
- Behobener Fehler (v=76 bis 85, «wenn ich schnell von einem Drift rechts in den anderen Drift links wechsle, dann fährt das
  Auto zuerst noch ca. 2 Sekunden mit Grip»): Der Seitenwechsel wartete, bis `off` ausgeklungen war, obwohl die Nase
  längst gerade stand. Jetzt wechselt die Seite, sobald `beta` durch 0 geht: `off` übernimmt `beta`, die Drehung vom
  Abfangen läuft als `swing` aus, der neue Drift baut sich in `SWITCH_IN · driftSwitch` auf. Gemessen bei 120 km/h, voll
  von rechts nach links bis 18° quer: vorher 1.23 s, jetzt 0.79 s, davon 0.45 s bis gerade (aus der Geradeausfahrt 0.38 s).
  Regler «Seitenwechsel im Drift» 0.3 s: 0.58 s, 1.5 s: 1.07 s.
- Nase gerade = Reset (Wunsch: «den Drift zu "reseten" sobald die Nase gerade ist … diese Zeit ist super, solange man im
  Drift ist auf einer Seite»): War das Auto quer (`wide`, über 6°) und geht `beta` durch 0 (unter 1°), endet der Drift, und
  der Drift-Anteil `dk` ist in `RESET_T` = 0.1 s weg statt in `driftFade`. Danach gilt wieder die Haltezeit. Ausnahmen:
  Drift-Taste gehalten, oder der Stick verlangt gerade einen Drift zur anderen Seite (dann Seitenwechsel ohne Pause).
  Für den Seitenwechsel gilt jetzt dieselbe Schwelle wie aus der Geradeausfahrt (`driftG`, vorher die halbe): Vorher löste
  schon 35 % Gegenlenken einen vollen Drift zur anderen Seite aus.
- Behobener Fehler (v=76/77, «das auto bleibt mit einem kleinen drift hängen … mini Drift geradeaus»): Das Ausklingen von
  `off` hing an der Stärke des Gegenlenkens. `steerS` wird nach dem Loslassen nie ganz 0, also klang der Winkel nie aus.
  Jetzt läuft das normale Ausklingen immer, das Abfangen kommt nur dazu. Bei Änderungen am Drift prüfen: Zufallsfahrten in
  Node, am Ende 4 s Stick auf genau 0, der Restwinkel `psi − theta` muss 0 sein (400 Fahrten: vorher 32 schräg, jetzt 0).
- Gas weg bremst von selbst wie ein Elektroauto (`regen`).
- Boost in drei Stufen durch langes Driften. Im Standard ist `boost` 0 und damit aus.

## Strecken (`js/track.js`)

Drei Strecken, alle 21.6 m breit (`TRACK_WIDTH` in `main.js`), Abtastung alle 1.5 m, dazu die Testfläche (4.):

1. **Rundkurs**: Catmull-Rom durch Kontrollpunkte, rund 1600 m, mit Rally-Abschnitt im Sumpf, Steinfeld und Furt
   (siehe unten). Flach bis auf die drei Brücken und den Sprung über das Gleis, die zwei Dämme der Furt und den Ziel-Kicker, darum gilt `hasHeight` auch hier.
   - Ziel-Kicker (Wunsch: «damit man durch die Laser-Lichter fliegt», die Scanner sind inzwischen wieder ausgebaut):
     Rampe 20 m lang und 6 m hoch, Kante 20 m vor der Start-Ziel-Linie, ohne Lücke (wie der Kicker auf der Achterbahn). Davor nur 25 m gerade nach
     einer engen Kurve, weiter vorn ging nicht. Gemessen: Absprung 127–172 km/h, über den Scannern 9–17 m hoch, Landung
     50–100 m nach der Linie, 4–6 m neben der Mitte (die Rampe zeigt 2 Grad schräg). Ohne Lenken aus der Kurve heraus
     landet man auf der Wiese, mit Lenken nicht.
2. **Sprungkurs**: aus Geraden und Kreisbögen (`pathBuilder`), rund 2006 m (bis v=105 1480 m), mit Höhenprofil und Bahngleis (siehe «Zug auf dem Sprungkurs»):
   - zwei Sprünge (Rampe 3.2 m hoch, Lücken je 22 m mit Wassergraben, Landerampe 2.4 m hoch),
     nötig sind etwa 100 km/h an der Kante
   - Steilwand: 180 Grad, Radius 55 m, aussen 50° steil und 12.9 m hoch, Querschnitt parabelförmig
   - Ausbau nach einer Skizze des Benutzers (v=106): nach der Doppel-Haarnadel am Boden durch die Mitte mit zwei leichten
     Kurven, lange Linkskurve (266 Grad) zurück nach links unten, dort **Sprung über die eigene Strecke** (Rampe 4 m, Lücke 33 m,
     fast rechtwinklig) direkt in eine zweite Steilwand (137 Grad, Radius 40 m, `banks[].radius`) auf die Zielgerade.
     Gemessen: Ab rund 120 km/h an der Kante reicht es, bei 114 nicht. Flug 34–52 m, höchstens 8 m hoch. Bis 7 m neben der
     Mitte oder 8 Grad schräg landet man bei 120 und 165 km/h in der Wand. Anlauf nach dem Rücksetzen: 141 km/h.
     Runde mit Testfahrer 50–58 s, ohne Rücksetzen.
   - `jumps[].over`: `buildTrack` markiert `track.over` (1 = Strasse unten, 2 = Rampe, Lücke, Landung) und `track.overs`.
     `nearest(x, y, out, z)` wählt nach Höhe: Was mehr als 1.5 m über dem Auto liegt, zählt nicht, oben zählt die untere
     Strasse schlechter. Unter der Lücke kein Wasser und keine Planken. Wer zu kurz springt und auf die untere Strasse fällt,
     wird zurückgesetzt. Die Mauern von Rampe und Landung müssen mindestens 11.2 m neben der Mitte der unteren Strasse bleiben
     (jetzt 11.6 m).
3. **Achterbahn**: ebenfalls mit `pathBuilder`, rund 2090 m, gebaut auf Wunsch «verrückt». Die erste Fassung mit
   Geraden von 400 m fand der Benutzer langweilig, «speziell wenn es zu lange geradeaus geht». Darum gilt hier:
   Gerade Stücke über rund 100 m nur dort, wo ein Kunststück darauf liegt. Der Reihe nach:
   - Startlinie hinter dem Wassergraben, dann der Slalom
   - steiler Kicker (anstelle des Loopings, den der Benutzer wieder draussen haben wollte: «das bringt's nicht»):
     Rampe 20 m lang und 8 m hoch, an der Kante 31 Grad. Flug 111 m bei 145 km/h, 150 m bei Höchsttempo, bis 29 m hoch.
     Die Kante liegt 162 m vor der Brücke, damit auch der weiteste Flug davor endet. Davor 60 m gerade zum Ausrichten.
   - unter der Brücke durch, schnelle Linkskurve, im S (Radius 60 m) hinauf auf die obere Ebene (26 m)
   - Steilwand oben über 180 Grad
   - Brücke auf Pfeilern: im S (Radius 80 m) zurück, über die eigene Strecke hinweg, Rechtskurve (siehe unten)
   - Kicker am Ende der Brücke: Rampe 22 m lang und 5 m hoch (ein Sprung ohne Lücke), dahinter fällt der Hang von 26 m
     in eine **Mulde** 13 m unter der Wiese (v=107, Wunsch: «eine fette Delle …, so dass man nach dem Sprung so wie in ein
     Loch springt, dann gehts seamless hoch zum ersten gap jump»). Tiefster Punkt 160 m nach der Kante. Landung immer noch im
     Gefälle: bei 172 km/h nach 145 m, bei 110 nach 58 m.
   - Doppelwelle direkt aus der Mulde heraus: Kuppen 6 m und 7 m hoch, 30 m auseinander. Der Schwung trägt bei jedem
     Tempo über beide (ab bei rund 210 m, auf bei 261–268 m, ohne Tempoverlust, gemessen mit 70 bis 178 km/h Anlauf).
     Die Gerade ist 35 m länger als vorher (395 m), damit vor der Haarnadel Platz zum Bremsen bleibt.
   - Mulde im Bild: `setGround(holes)` baut die Wiese mit Löchern, `buildWorld()` sucht die Abschnitte mit Höhe unter 0
     (`pits`). Mauern lehnen sich um `PIT_LEAN` nach aussen. Geht auf jeder Strecke mit negativen Werten in `hills`.
     Raketen gleiten auf Strecken mit `crest` an der steigenden Strasse entlang, vorher explodierten sie nach dem tiefsten Punkt.
   - Haarnadel rechts (Radius 45 m), Sprung über den Wassergraben (Lücke 22 m)

4. **Testfläche** (Wunsch: «mega einfach, ich will einfach eine ganz grosse fläche, zum rumfahren und Fahrverhalten
   testen»): leere, flache Scheibe mit 800 m Durchmesser (`testArea`, `track.area` = Radius). Trick: Die Mittellinie ist
   ein Kreis mit Radius 200 m, die halbe Breite auch 200 m, so rechnet alles wie auf jeder Strecke. Leitplanke nur aussen.
   `buildArea()`: Linien alle 20 m (alle 100 m kräftiger), gelbe Kreise mit 25, 50 und 100 m Radius um die Mitte. Keine
   Pfützen, Platten und Runden. Online fährt man dort frei, ohne Rennen (`FREE_TRACK` in `relay.js`).
   Nur über den Knopf «Testfläche» zuoberst in den Einstellungen (`/admin`), derselbe Knopf führt zurück zum Rennen.

   Zur Achterbahn: Die Grundhöhe steht als Stützpunkte `[Weg, Höhe]` in `hills`, dazwischen weiche Übergänge.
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

## Wasserpfützen (`js/main.js`)

Auf Wunsch «Wasser Pfützen …, die spritzen wenn man drüber fährt». Seit v=108 bremsen sie auch (Wunsch: «du musst noch
"Bremswirkung Pfützen" einbauen, und es auch mal auf 100% setzen»): `car.puddle` = Anteil der Räder in einer Pfütze
(`wheelPositions()`), in `mudDrag()` mit `puddle · (3 + 0.012 · v²)` m/s², beide Modi. Regler «Bremswirkung Pfützen» (Gruppe
«Gelände», `params.puddleDrag`, bis 400 %, Standard seit v=109 200 %, Wunsch des Benutzers). Gemessen mit Vollgas, Tempo nach der Pfütze gegenüber 0 %: aus 170 km/h
9–20 km/h weniger, aus 120 7–16 weniger, bei 200 % aus 170 18–39 weniger. Mit ausgeschalteten Pfützen («Ansicht») bremst nichts.

- `buildPuddles()` (am Ende von `buildWorld()`): rund eine Pfütze je 170 m, fester Zufall je Strecke, also immer
  an denselben Stellen. Nicht auf Rampen und Landungen, über Lücken, auf der Brücke, in der Steilwand, an Kreuzungen,
  am Start und auf Stücken steiler als 6 %. Rundkurs 7, Sprungkurs 8, Achterbahn 5 (viele Stellen dort gesperrt).
  Umriss: Ellipse 5–12 × 4–8 m mit welligem Rand, darunter ein dunkler nasser Rand.
  Wasser ist ein glänzendes Material und spiegelt über `scene.environment`.
- `wetStep()` in `simulate()`: Rad in einer Pfütze (`puddleAt`) spritzt Tropfen (`spray`, Partikel mit Schwerkraft,
  `emitV`), beim Eintauchen ein Schwall mit Gischt, der Controller vibriert kurz.
- Ton: durchgehendes Rauschen, solange Räder im Wasser sind (`soundState.water`, Kanal «Wasser» in `audio.js`:
  helles Zischen um 2–4 kHz, tieferes Rauschen um 800 Hz, langsame Schwankung). Lauter mit Tempo und Zahl der
  nassen Räder, beim Eintauchen kurz noch lauter, klingt in rund 0.4 s aus. Die erste Fassung platschte kurz bei
  jedem Eintauchen und wiederholt im Wasser, der Benutzer: «macht es zisch wie ein pluck sound, es muss aber
  schschsch machen». Gemessen (offline): Wasser rund 0.085 RMS, lauter als Quietschen im Drift (rund 0.06).
  Danach ziehen die Reifen rund 30 m nasse Spuren (`wetT`, nur mit «Reifenspuren und Rauch»).
- Schalter «Wasserpfützen» im Panel unter «Ansicht», gespeichert als `puddles`.
- Prüfen: `DS.app.puddles()`, `DS.app.puddleAt(x, y, z)`, `DS.app.simulate(dt)` (ein Bild Simulation samt Spritzen,
  synchron, mit `hold = true`).

## Sumpf (`js/track.js`, `js/main.js`)

Auf Wunsch «auf der ersten strecke "dirt" section …, das Auto fährt dann durch den sumpf, ist dann etwas langsamer».

- Nur auf dem Rundkurs. Der Sumpf ist ein enger Rally-Abschnitt nach der Start-Ziel-Geraden, gebaut nach einer
  Skizze des Benutzers («ein richtig geiler enger Ralley abschnitt»): vier Geraden übereinander, 30 m auseinander,
  verbunden mit Haarnadeln (Radius 15 m, engste Stelle 13 m), dann eine Linkskurve zur oberen Gegengeraden.
  Kontrollpunkte `RALLY` in `track.js` (Kreisbögen über `arc()`), Sumpf = `RALLY0` bis `RALLY1`, rund 525 m.
  Vorher war hier eine lange, schnelle Linkskurve (Strecke 1275 m statt 1601 m).
- Steinfeld und Furt sind vom Rundenende aus gemessen (`L - …`), damit sie an ihrem Ort bleiben, wenn sich der
  Rally-Abschnitt ändert. Gemessen: benachbarte Fahrbahnen mindestens 28.4 m auseinander (Mittellinien), also nie
  überlappend. Die Strasse ist auch hier 21.6 m breit, eine schmalere Fahrbahn gibt es bisher nicht.
- Bild: `buildMud()` legt Schlamm über die ganze Breite samt Randlinien, an den Enden unregelmässige Flecken.
  Im Sumpf liegen keine Pfützen. Der Benutzer: «Im dirt bereich keine Wasser pfützen» (eine erste Fassung hatte
  sieben braune Pfützen, weil Claude «gibt es keine Wasser pfützen» als Wunsch nach Pfützen las). Der Code bleibt:
  `MUD_PUDDLES` in `buildPuddles()` legt Pfützen mit braunem Wasser (`p.mud`, Tropfen `mudDrops`) hinein.
- Im Sumpf quietschen die Reifen nicht («Im dirt bereich kein Quitschen der Räder»): `soundState.dirt = car.mud`
  dämpft in `audio.js` die Quietsch-Stimmen, Rutschen gibt dort stattdessen mehr Schlammgeräusch. Gemessen (offline,
  volles Rutschen): Quietschen auf Asphalt 0.08 RMS, im Sumpf 0.002.
  Minikarte: brauner Abschnitt.
- Physik: `wheelPositions()` setzt `WMUD` je Rad und `car.mud` (Anteil 0..1). `mudDrag()` nach dem Fahrmodell in
  `substep()` bremst mit `mud · (1 + 0.0045 · v²)` m/s², beide Modi. Regler «Bremswirkung Sumpf» (Gruppe «Gelände»,
  `params.mudDrag`, Standard 100 %). Gemessen mit Vollgas: Arcade von 170 auf 127 km/h am Ende des Sumpfs, mit 0 %
  164 km/h (die Kurve allein). Simulation von 178 auf 104 km/h, dort bremst es stärker.
- Effekte: `mudThrow()` wirft Dreck wie beim Wasser (Wunsch: «real matschig …, ich will den dreck fliegen sehen,
  ähnlich wie beim wasser»): feine nasse Spritzer (`mudDrops`, Punktwolke, Fächer und Fahne über `waterDrops()`,
  höher als in Pfützen), schwere Brocken, die das Profil nach hinten oben schleudert (`mudClumps`, bis 9 cm), und
  brauner Dunst (`mudMist`). Viel mehr beim Rutschen, hinten mehr als vorn. Farben bewusst etwas heller als der
  Boden, sonst sieht man die Spritzer auf dem Schlamm nicht. Kein Reifenrauch im Schlamm. Braune Furchen im Sumpf
  und 35 m braune Spuren danach. Gemessen: rund 0.2 ms je Bild für alle Partikel. Ton «Sumpf» in `audio.js`: tiefes, unruhiges Schmatzen (`soundState.mud`).
  Der Controller rüttelt leicht.

## Bäume (`js/trees.js`)

Auf Wunsch «zum abschluss machen wir jetzt noch die Bäume schön» (vorher 190 gleiche Kegel mit sieben Ecken).

- Vier Arten: Laubbaum, Birke, Tanne, Busch. Alles beim Laden gerechnet, keine Dateien. Stamm und Äste, dunkler Kern in der
  Krone, darum viele Blattflächen mit ausgestanzten Blättern (ein gemaltes Bild für alle, `makeAtlas`).
- Ein `InstancedMesh` je Art. Normalen zeigen aus der Krone heraus (weiches Licht), die Abendsonne scheint durch die Blätter,
  leichter Wind im Shader (`DS.Trees.uTime`). Fester Zufall, also immer dieselben Bäume an denselben 190 Stellen wie vorher.
  Ein Wellenmuster teilt sie in Tannen- und Laubgruppen (`buildWorld()`), dazu Büsche, mindestens 7 m neben der Fahrbahn.
- Handy: ohne Büsche. Büsche werfen nirgends Schatten. Gemessen am Mac (1280 × 800, noch mit Buschschatten): Bild 1.4 → 1.8 ms.
  Auf einem echten Handy nicht gemessen.

## Horizont (`js/horizon.js`)

Auf Wunsch «der Horizont ist noch etwas leer … hügel / berge / skylines». Aus sechs Bildern wählte der Benutzer «F, der Mix».

- Ein Ring, 640–1160 m weit weg, derselbe für alle Strecken: Alpen mit Schnee im Norden (`ALPS`), Stadt mit beleuchteten
  Fenstern im Osten (`CITY`), bewaldete Hügel rundherum, im Süden höher. Um die Sonne im Westen bleibt es niedrig.
- Licht (`SUN_DIR`) und Dunst sind beim Laden fest eingerechnet. Drei Netze, drei Zeichenaufrufe, kein Schatten. Der Ring wandert
  zu 80 % mit der Kamera mit, sonst stünden die Berge am Rand grosser Strecken plötzlich nah. Spiegelt sich in der Furt.
- Nur in der Sicht von hinten sichtbar. Handy: gröberes Netz. Gemessen am Mac (1600 × 1200): Bild rund 0.1–0.2 ms mehr,
  Bauen 42 ms beim Laden. Auf einem echten Handy nicht gemessen.
- Verworfene Vorschläge: nur Hügel, nur Alpen, nur Skyline, Tafelberge, Hügel mit Windrädern.

## Zug auf dem Sprungkurs (v=126)

Wunsch mit Skizze: «jetzt bauen wir den geilen Zug auch in der zweiten Strecke ein. hier geht die Strecke aber nie über den Zug, also keine
Brücken. Man muss also glück haben … Die Rampe kommt also unmittelbar immer nach dem Bahnübergang.»

- Gleis von Süden nach Norden bei x = 304, zwei ebene Übergänge über die ganze Strassenbreite (Start-Ziel-Gerade und Gegengerade). Die Rampen
  beginnen 6 m dahinter. Er schrieb, der untere Sprung müsse nach links. Das ging nicht auf (unten fährt man nach rechts, oben nach links, der
  Zug muss zwischen den Schleifen durch), darum liegt er weiter rechts und die Mitte ist 34 m breiter (Strecke jetzt rund 2006 m).
- `rail.vert`: Gleisachsen X entlang, Y quer, `track.toRail(x, y, o)` rechnet um, `train.js` dreht die ganze Gruppe. `rail.cross` = Übergänge
  `{X, W, s}`, `trainDue(t, c)` je Übergang. `track.overRail` = Sprung über das Gleis (nur Rundkurs). `jumps[].pre` = 14 m vor der Rampe gehören beim
  Zurücksetzen dazu, sonst stünde man nach einem Zugtreffer ohne Anlauf auf dem Gleis.
- Lücke oben 22 statt 30 m, damit man nach dem Warten vor dem Gleis noch hinüberkommt (Wahl von Claude). Gemessen: aus dem Stand 8 m vor dem Gleis 100 km/h an der Kante, das reicht.
- Gegner (`railPlan` in `bots.js`) warten 45 m vor dem Gleis, wenn der Zug kommt, 12 % je Übergang schauen nicht. 252 Runden: 1 Treffer.
- Prüfen im Offline-Modus: Der Raum verbindet sich nach dem Trennen selbst neu und stellt den Rundkurs ein, vorher `DS.Room.offline` ersetzen.

## Zug und Abkürzung auf dem Rundkurs (`js/track.js`, `js/train.js`, `trainStep` in `js/main.js`, v=123)

Wunsch mit Skizze: «Wir bauen einen Zug ein, der durchfährt, während dem Spiel … die Strecke geht an den Stellen, wo sich der Zug kreuzt,
drüber (Brücke) … von beiden Seiten, eine Lok und zwei Wagons», dazu «Abkürzung ist riskant, denn sie geht beim Bahngleis drüber! Keine Brücke».

- Gleis gerade von Westen nach Osten (`rail.y` = 183), Tunnel bei x = −95 und 470. Drei Brücken, 6.2 m hoch: `RAMPS` in
  `classic()` aus den gemessenen Kreuzungen, `track.span` markiert die Brücken (Raum 6 m neben dem Gleis frei).
- Vierte Kreuzung oben links = Sprung über das Gleis (Wunsch: «die letzte Brücke oben links ist natürlich ein gap jump :)»): `jumps` mit `rail: true`,
  Rampe 1.2 m, Lücke 14 m, Landung im Gefälle, davor und danach gerade (Strecke dort umgezogen). Gemessen: reicht ab rund 80 km/h, bis 160 landet
  man auf der Strasse, nach dem Rücksetzen kommt man mit 90 an die Kante. Erste Fassung (18 m, 1.6 m hoch) warf mit Turbo auf die Wiese. Der Sumpf endet vor der ersten.
- Abkürzung `track.cut` bei x = 300: vom Sumpf links ab, eben über das Gleis, auf die obere Gerade, 15 m breit, Enden ausgestellt.
  `nearest` und `surface` liefern dort `cut: 1` und tun, als wäre es ein Stück Strecke (`dist` verschoben, `idx` gleichmässig von A nach B).
  Darum stimmen Leitplanken, Runden, Platz und Neustart ohne Sonderfälle. Wer `track.dirt[seg]` und ähnliches liest, muss `cut` beachten.
- Fahrplan `TRAIN.at`: hängt nur an der Rennzeit, keine Meldung nötig, alle sehen den Zug am selben Ort. Elf Fahrten in 180 s (Wunsch «etwas öfter», vorher acht), abwechselnd
  von Westen und Osten, 42 m/s, Lok und drei Wagen (`TRAIN.len`, dritter Wagen war Wunsch). Eine Fahrt dauert 15.8 s, Abfahrten mindestens 16 s auseinander. `trainDue(t)` = Sekunden, bis er den Übergang belegt. 5 s vorher blinkt und bimmelt es. Hupe: ein kurzer Pfiff, nur wenn man
  selbst unter 75 m vom Übergang ist (Wunsch: «weniger hupen, es nervt mit der Zeit»).
- Wen er erwischt (auch mit Schild), der explodiert und steht danach auf der Brücke der normalen Strecke. Gemeldet als `fx` «hit» mit
  der eigenen Nummer. Raketen explodieren am Zug.
- Gegner (`cutPlan` in `bots.js`): kürzen in rund 36 % der Runden ab (`CUT_CHANCE` 0.7, Wunsch «öfter», vorher 0.3 und 15 %) und lassen es, wenn der Zug kommt (12 % wagen es trotzdem).
  Nachgezählt in zehn echten Rennen über den Dienst (je 76 s): 35 Fahrten über das Gleis (vorher 14), davon 6 in der ersten Runde, weil dann der
  Zug (ab 18 s) am Übergang ist.
- Tempo, Fahrplan, Blinklicht ohne Schranken, Schild hilft nicht, Verhalten der Gegner: Wahl von Claude.
- Gemessen: Abschnitt mit Autopilot 4.9 s statt 10.4 s. Zufallsfahrten auf der Abkürzung: Leitplanke hält (3–9 cm, selten mehr, siehe «Offene Punkte»). Ton nicht gehört.

## Raketenwerfer (`js/main.js`, `js/audio.js`)

Auf Wunsch: «bei "Space-Taste" kommt eine epische Cruise-Missile aus dem Auto "vorne", es dient später dazu, andere
Autos abzuknallen. Die Rakete explodiert beim Kontakt mit anderen Objekten, z.B. Rand bei der Kurve, später Auto».

- Tasten: Leertaste oder □ feuert. Drift-Taste und Handbremse liegen darum auf der Tastatur neu auf Shift (vorher
  Leertaste), am Controller weiter ✕ oder R1.
- `fireMissile()`: höchstens vier Raketen gleichzeitig (Vorrat `missilePool`, vorab gebaut und unter dem Boden
  geparkt, damit die Shader beim Laden übersetzt werden), 0.55 s zwischen zwei Schüssen. Start 2.35 m vor der
  Wagenmitte, Ausstoss mit leichtem Bogen, Zündung nach 0.28 s, dann bis 115 m/s. Rückstoss in der Federung.
- `updateMissiles()` je Bild in `simulate()`: fliegt geradeaus in Abschussrichtung und folgt dem Gelände in 55 cm Höhe
  (Marschflugkörper). Schritte von höchstens 0.5 m, damit sie nicht durch die Leitplanke tunnelt. Explodiert an der
  Leitplanke (seitlich über dem Rand und tiefer als 85 cm über der Fahrbahn, Leitplanken sind 80 cm hoch), am Boden
  (Rampe, Hang), weit neben der Strecke, an einem Ziel oder nach 6 s.
- Ein Druck feuert alle drei nacheinander, alle 0.5 s eine (`salvo`, `salvoStep`, Wunsch des Benutzers, «gleich wie Mine»).
  Jede fliegt dorthin, wohin das Auto beim Abschuss zeigt. Wird man getroffen, sind die übrigen weg.
- Raketen gibt es erst auf den Raketen-Platten (siehe unten). Ohne Vorrat klickt es nur, und oben erscheint ein Hinweis.
- Ziele für später: `missileTargets` (in `DS.app.missileTargets`), Einträge `{ x, y, z, r, onHit(m), onBlast(x, y, z) }`.
  `onHit` bei Treffer, `onBlast` für alles im Umkreis von 8 m um eine Explosion. Noch leer.
- `explode()`: Feuerball (`fireCore`, `fireOuter`, additiv, nach dem Rauch gezeichnet), Rauchsäule (`boomSmoke`),
  Funken (`embers`), Trümmer (`spray`), Druckwelle am Boden (`rings`), Brandfleck (`scorch`, bleibt, höchstens 24),
  greller Blitz (`boomFlash`), Lichtblitz (`boomLight`, eine `PointLight`, immer vorhanden, damit sich die Zahl der
  Lichter nie ändert), Knall (`DS.Audio.boom`, leiser mit Abstand), Vibration und wackelnde Kamera (`camShake`).
  Rauchspur und Flamme beim Flug. Alle Effekte auf Ebene 1 (nicht in der Wasserspiegelung), die Rakete selbst schon.
- Gemessen: sechs Raketen schnell hintereinander, 0.6 ms je Bild im Median, höchstens 5.8 ms.

## Online-Modus (`js/main.js`, `deploy/server/relay/relay.js`)

Auf Wunsch: «Jeder, der auf der Webseite ist erhält ein Auto, und alle spielen und fahren in der gleichen Strecke».

- Online-Dienst `relay.js`: Node ohne Pakete, eigener kleiner WebSocket-Code (nur Textmeldungen, maskiert, höchstens
  700 Bytes). Führt die Rennuhr (siehe «Rennen im Online-Modus»), sonst reicht er nur weiter: Lage (`s`, rund 20-mal pro Sekunde) und Ereignisse (`fx`, etwa eine
  abgefeuerte Rakete) an alle auf derselben Strecke. Dazu `hi` (Name, Strecke), `tr` (Strecke wechseln), `nm` (Name),
  zurück `me`, `roster`, `join`, `bye`. Höchstens 16 je Strecke und 64 insgesamt, 40 Meldungen je Sekunde, nimmt nur
  Verbindungen von den Seiten in `ORIGINS` an (Server: die sslip-Adresse; lokal: localhost:8377). Lebenszeichen alle 15 s.
  Farben: zwölf, jede Verbindung bekommt eine freie.
- Lokal: `node deploy/server/relay/relay.js` (Port 8378). Das Spiel sucht den Dienst unter localhost auf Port 8378,
  sonst unter `/ws` derselben Adresse. Ohne Dienst steht in der Leiste «Solo», es versucht es mit wachsendem Abstand
  (bis 30 s) wieder. Unter `file://` gibt es keinen Online-Modus.
- Im Spiel (Abschnitt «Online» in `main.js`): `netStep()` je Bild nach `updateCarView()` sendet Uhrzeit, Lage und
  Drehung von `carView.group` (Quaternion, gilt auch im Looping), Federung der Karosserie, Lenkwinkel, Tempo und
  Bremslicht. Die anderen Autos (`net.remotes`) sind dasselbe Blender-Modell, der Lack (Material «Lack») in ihrer Farbe,
  Namensschild darüber (Ebene 1), Punkt auf der Minikarte. Eingeblendet mit 110 ms Verzug zwischen zwei Meldungen,
  nach Uhr des Senders (kleinster Abstand der Uhren). Nach 3 s ohne Meldung ausgeblendet.
- Raketen gehen als `fx` mit und fliegen bei allen (`remoteMissile`, ohne Vorrat, höchstens 8 gleichzeitig, eigene
  höchstens 4).
- Treffer (Wunsch: «Raketen sollen andere Autos treffen, Auto explodiert und respawned dann einfach»): Ob eine Rakete
  trifft, entscheidet der Schütze. Trifft seine Rakete ein fremdes Auto (`missileTargets`, so wie er es sieht), meldet
  er `fx` «hit» mit der Nummer des Getroffenen. Fremde Raketen treffen hier keine Autos von selbst, sie fliegen weiter,
  bis die Meldung kommt (`netHit`: dann explodiert die Rakete des Schützen, die hier noch fliegt). Der Getroffene
  explodiert (`carBoom`: zwei Explosionen, Karosserieteile in seiner Farbe), steht `WRECK.t` = 2.2 s als Wrack
  (Auto unsichtbar, keine Fahrt), dann an derselben Stelle wieder auf der Strecke, still (vor einer Rampe 70 m davor),
  und ist `WRECK.shield` = 2.5 s geschützt: blinkt, wird nicht getroffen, prallt nicht ab. Meldungen «Treffer: Name!»
  und «Getroffen von Name!». Wrack und Schutz gehen als Merker in der Lage mit (Bit 2 und 4, Bit 1 = Bremslicht,
  Bit 8 = Schild). Bei den anderen bleibt ein getroffenes Auto mindestens `WRECK.t` weg und erscheint erst wieder, wenn
  sein Spiel sich nach dem Neustart meldet (`downSince`). Vorher tauchte es nach 1.5 s an der alten Stelle wieder auf,
  wenn sein Tab im Hintergrund lag und nichts schickte (der Benutzer: «der respawn kommt sofort»).
- Zusammenstoss (`collideCars()` in `substep()` nach den Leitplanken): jedes Auto als zwei Kreise (vorn und hinten,
  Radius 1.05 m). Jedes Spiel schiebt nur das eigene Auto heraus und tauscht den Schwung wie zwei gleich schwere Autos
  (Abprall 0.35). Die andere Hälfte des Schubs bekommt das fremde Auto hier sofort als Versatz (`kvx`, `ox`, klingt in
  rund 0.5 s ab), sonst bliebe man an seiner veralteten Lage hängen. Funken, Ton, Vibration. Gemessen: Auffahren mit
  81 km/h auf ein stehendes Auto, danach 29 km/h, das andere rund 3 m weitergeschoben, kein Durchdringen.
  Streifen mit 107 km/h kostet rund 10 km/h. Mit zwei echten Fahrern noch nicht gefahren.
- Panel «Online»: Name (`ui.name`, gespeichert, sonst «Fahrer NN»). Zeile «Online» in Panel und Tempo-Karte (nur `/admin`): allein, n Fahrer, offline.
  Alle im Rennen sehen sich, wer auf der Testfläche ist, sieht nur die Fahrer dort.
- Gemessen: lokal mit 0–45 ms zufälligem Verzug je Meldung fährt ein fremdes Auto gleichmässig (30 m/s, ±2 %).
  Auf dem Server über wss: grösster Tempo-Sprung zwischen zwei Bildern 1.5 m/s. Mit zwei echten Fahrern über
  verschiedene Netze nicht geprüft.
- Prüfen: `DS.app.net` (Zustand, `remotes`), ein zweiter Tab oder ein eigener `WebSocket` in der Konsole, der `hi` und
  `s`-Meldungen schickt. Hintergrund-Tabs senden kaum (der Browser bremst sie), darum Testfahrer im vorderen Tab.

### Rempler (v=111)

Wunsch: «wenn sich die Autos berühren, müsste das einen stärken effekt haben, jetzt stossen sie zwar an, aber nix passiert».
Ursache: Den seitlichen Schwung schluckte der Grip sofort, und die Computer-Gegner wussten nichts vom Stoss.

- `BUMP`, `takeBump`, `bumpStep` in `main.js`: Zum Schwungtausch kommt ein Stoss am Grip vorbei (3 m/s + 0.8 × Aufprall, höchstens
  12 m/s, klingt in 0.3 s ab). Das Heck schwingt aus (`bump.yaw`, nur Bild, die Lenkung bleibt), Karosserie wankt, Kamera wackelt,
  mehr Funken, lauterer Schlag. Wer hineinfährt, bekommt 60 % (`BUMP.own`), der andere 100 %.
- Meldung `fx` «bp» `[Nummer, Schwung x, y, Stoss x, y, Drehung]` an den anderen. Menschen übernehmen sie nur, wenn ihr Spiel die
  Berührung nicht schon selbst gespürt hat (0.6 s). Gegner: `shove`/`shoveStep` in `bots.js`, rutschen weg, prallen an der
  Leitplanke ab und drehen sich ab Stoss 9 einmal um sich selbst (rund halbes Tempo). Gegner untereinander weichen nur aus.
- Behoben: Die Fahrtrichtung fremder Autos (`r.vx`, `r.vy`) kommt aus ihren Lagen statt aus der Blickrichtung, im Drift war sie falsch.
- Gemessen gegen Gegner: seitlich hinein 2.6–5.4 m weggeschoben, Auffahren mit 65 km/h Überschuss: Dreher, 91 → 50 km/h.
  Zwei Menschen nur mit künstlichem Fahrer geprüft, Ton nicht gehört.

## Touch-Steuerung für Handy und Tablet (`index.html`, `js/main.js`)

Auf die Frage «erkennst du, wenn das Game auf einem Handy läuft? Kannst du eine Handy Steuerung bauen?».

- Erkennung: grober Zeiger laut Browser (`matchMedia('(pointer: coarse)')`) oder Touch-Punkte, sonst bei der ersten
  Berührung (`touchstart`). Dann `body.touch` und `touch.on`.
- Bedienung (`#touchUI`): links ein Stick zum Lenken (nur waagrecht, Weg ±58 px, kleine tote Zone, dazu `P.expo` wie
  beim Controller), rechts Gas (gross) und Power-Up (zeigt das getragene Power-Up). Bremse und Drift sind ausgeblendet
  (Wunsch: «den Drift Button will ich nicht, den Bremsen Button will ich nicht (macht alles einfacher für den moment)»),
  die Knöpfe stehen noch im HTML. Gas weg bremst von selbst, rückwärts fahren geht auf dem Handy so nicht. Pointer Events mit
  Capture, jedes Feld folgt seinem Finger, mehrere gleichzeitig. `readInput()` mischt `touch` wie Tastatur und Controller.
- Layout mit `body.touch`: Knopf «Einstellungen» und damit das Namensfeld nur unter `/admin`, Anzeige mit Gas, Bremse, Lenkung (`#teleCard`) aus, Rennleiste kleiner,
  Ränder der Kamera-Aussparung (`env(safe-area-inset-…)`). Kein Zoomen und Scrollen (`viewport`, `touch-action`).
  Hochkant: Hinweis «Handy quer halten», spielbar bleibt es.
- Ton startet mit der ersten Berührung (`pointerdown` in `audio.js`).
- Vollbild (Wunsch: «kann man im Browser noch eine "voll bild" button haben?»): Knopf «Vollbild» oben und Taste F
  (`toggleFull`, Fullscreen API mit `webkit`-Variante). Auf Handys mit Touch dreht es danach wenn möglich ins Querformat
  (`screen.orientation.lock`, nur Android). iPhone-Safari kann kein Vollbild für Seiten, dort ist der Knopf ausgeblendet.
  Im Vorschau-Tab von Claude Code verweigert der Browser das Vollbild («Permissions check failed»), dort nicht prüfbar.
- Geprüft nur im Browser mit Handy-Grösse und künstlichen Fingern (zwei gleichzeitig: Gas und Lenken). Auf einem echten
  Handy nicht. Der lokale Server hört nur auf 127.0.0.1, ein Handy im WLAN erreicht ihn nicht.

## Raketen-Platten (`js/main.js`)

Auf Wunsch: «Die Raketen hat man nicht von Anfang an. Man muss sie erspielen … ca. 10 farbig blinkende platten am boden.
Wenn man drüber fährt, erhält man die Rakete (3 Stück). Die Platte erlischt, wird aber nach 1 Sekunde wieder aktiv …
mal links, mal rechts. Aber immer gleich.»

- `buildPads()` (am Ende von `buildWorld()`): zehn Platten je Strecke (Achterbahn 9, am steilen Mittelstück ist kein
  Platz), gleichmässig verteilt, fester Zufall je Strecke (`rng(7717 + ui.track * 131)`). Seiten gemischt aus je vier
  links und rechts und zwei in der Mitte, 3.4–7.4 m neben der Mitte. Nicht auf Rampen, Lücken, Brücken, Steilwand,
  Steinfeld, Furt, an Kreuzungen, auf der Startlinie, auf Stücken steiler als 10 % und nicht in Pfützen.
- Aussehen: dunkle Grundplatte 3.8 m, leuchtende Fläche mit Rahmen und drei Pfeilen in Fahrtrichtung (Canvas-Textur),
  farbiger Schein am Boden (additiv, Ebene 1). Die Lichtsäule darüber liess der Benutzer entfernen («Es reicht wenn die leuchten»). Die Farbe läuft durch, kurze helle Pulse.
  Auf der Minikarte als farbige Punkte, erloschen grau.
- `updatePads()` je Bild in `simulate()`: Auto am Boden über der Platte gibt zufällig 3 Raketen,
  ein Schild, eine Lenkrakete, einen Turbo oder 3 Minen (je ein Fünftel) (Wunsch: «Fährt man über das Power-Up … kommt zufällig: Raketen, Oder Shield … Man kann eins tragen, solange
  man es trägt, kann man keine neue Power-Ups einsammeln … Max 3»). Mit Raketen im Vorrat oder einem getragenen Schild
  bleibt die Platte liegen («Erst alle Raketen abfeuern» bzw. «Erst das Schild einschalten»). Die Platte erlischt für
  1 s, danach leuchtet sie kurz auf. Dazu Funken (`padSparks`), Meldung, Ton (`DS.Audio.pickup`), kurze Vibration.
  Anzeige in der Rennleiste und auf dem Handy-Knopf als Symbol, als Text («3 Raketen») in der Tempo-Karte (`hudAmmo`). Auf der Platte steht ein
  Fragezeichen (früher drei Pfeile), oben zeigt in Fahrtrichtung.

## Rennen im Online-Modus (`deploy/server/relay/relay.js`, `js/main.js` Abschnitt «Rennen»)

Auf Wunsch: «wir fahren Rennen auf drei Runden / kommt ein neuer Spieler rein, während ein Rennen läuft, da warted er in der
Lobby / ein Rennen geht fix maximal 3 Minuten, oder bis alle Fahrer im Ziel sind / nach drei Minuten started immer ein neues
Rennen / die in der Lobby dürfen jetzt mitfahren».

- Seit v=104 fahren alle im **selben** Rennen (`room`, vorher eines je Strecke), damit alle zusammen wählen können. Die Uhr
  führt der Online-Dienst: `count` (6 s Countdown) → `race` (3 Runden, höchstens 180 s oder bis alle im Ziel sind) → `pick`
  (15 s Ergebnis und Streckenwahl) → nächster Countdown. Niemand da: `idle`, danach wieder Rundkurs. Sind alle Fahrer weg,
  startet die Lobby sofort. Zeiten zum Prüfen: `COUNT_MS`, `RACE_MS`, `PICK_MS`, `MIN_LAP_MS`.
- Streckenwahl (Wunsch: «immer wenn ein Rennen endet kommt ein Auswahl Dialog, wo man die Strecke wählen kann»): `#racePick`,
  drei Karten mit Umriss, darüber das Ergebnis. Alle wählen, auch die Lobby (`pk`), umentscheiden geht. Meiste Stimmen
  gewinnen, bei Gleichstand das Los, ohne Stimme bleibt die Strecke. Haben alle gewählt, geht es nach 1.2 s weiter. Maus, Touch,
  Pfeile und Enter, 1/2/3, Steuerkreuz und ✕ (nicht die Leertaste, mit der schiesst man). Regeln und Dauer sind Wahl von Claude.
- «Rennen abbrechen» (`#btnAbort`, Wunsch: «wenn ALLE im Rennen den gedrückt haben, kommt wieder der Strecken-Auswahl
  Dialog»): Meldung `ab`, nochmals drücken nimmt es zurück. Es zählen nur Fahrer, die noch nicht im Ziel sind. Wer geht, zählt nicht mehr.
- Ohne Online-Dienst (`solo`): Nach drei Runden oder «Rennen abbrechen» kommt dieselbe Wahl, ohne Uhr.
- Meldung «race» an alle bei jeder Änderung: `{k: Strecke, p: Phase, l: Restzeit ms, no, r: [[Nummer, Runden, Zielzeit, Startplatz,
  will abbrechen]], w: Zahl in der Lobby, res: Ergebnis, v: Stimmen je Strecke, n: Wähler, ab: abgebrochen}`. Das Spiel folgt der
  Strecke `k` (`setTrack(k, true)`). Es meldet «lp» `{lap, ms}` je Runde. Der Dienst nimmt Runden nur der Reihe nach und nicht
  schneller als 15 s je Runde an. Zielzeit misst das Spiel, höchstens 2.5 s neben der Uhr des Diensts.
- `hi` trägt den Stand `r: 2`. Noch offene ältere Seiten bekommen «full» und fahren allein, bis sie neu geladen werden.
- Wer im Countdown kommt, darf noch mit. Startplätze: vier nebeneinander, vorne 30 m nach der Linie (`raceGrid`). Der
  Sieger startet hinten, Neue ganz hinten (Wahl von Claude, ebenso Countdown und Ergebnisdauer).
- Nie auf ein stehendes Auto (Wunsch: «wenn neue Autos ins Rennen kommen, dann bitte nicht dort, wo schon eins steht»):
  Der Dienst vergibt feste Startplätze (4. Wert in `r`), Neue bekommen den ersten freien. Vorher galt die Stelle in der
  Liste: Ging jemand im Countdown, rückte die Liste nach und der Nächste landete auf einem besetzten Platz.
  Sonst (Zurück zum Start, Neustart nach Treffer, Rücksetzen, Betreten der Testfläche) sucht `placeCarFree` daneben oder
  eine Reihe weiter. Beim Betreten kommt die Lage der anderen erst nach rund 0.7 s an, dann wird ausgewichen (`net.arrive`).
- Lobby = zuschauen (`race.watch`, `watchStep`): eigenes Auto weg, `car` übernimmt die Lage des vordersten Fahrers, Kamera
  und Ton folgen ihm. Gesendet wird nichts, der Dienst leitet aus der Lobby auch nichts weiter. Wer im Ziel ist, rollt 4 s
  aus und schaut dann ebenso zu. Keine Waffen, Treffer und Stösse ausserhalb des Rennens (`raceOut`).
  Beim Zuschauen vibriert nichts, weder Controller noch Handy (Wunsch des Benutzers).
- Anzeige: Lobby als grosser Dialog in der Mitte (`#raceLobby`, eine Zeile in der Leiste war ihm zu unauffällig),
  sonst Rennleiste oben links, Leiste unten nur beim Countdown und im Ziel, Countdown gross, Rangliste links (nicht auf dem Handy und unter 480 px, `/admin` 900 px
  Höhe), Ergebnis in der Mitte. Platz aus Runden und Weg (`myProg`, geht als 15. Wert in der Lage mit, Merker 16 = im Ziel).
- «Zurück zum Start» (Knopf, Taste R, Options) hat der Benutzer entfernen lassen. `resetCar()` braucht das Spiel selbst
  weiter (Startaufstellung, Streckenwechsel), zum Prüfen `DS.app.reset()`.
- Geprüft: Dienst mit fünf künstlichen Fahrern (13 Fälle), Spiel lokal mit zwei künstlichen Fahrern: Countdown, drei Runden
  mit Autopilot im Zeitraffer, Ziel, Zuschauen, Ergebnis, Einstieg mitten im Rennen, Abbruch der Verbindung,
  Streckenwechsel, Handy-Grösse. Nicht mit echten Fahrern.

## Computer-Gegner (`js/bots.js`)

Auf Wunsch «bau die Computer-Gegner, erst mal lokal» (v=110). Vorgeschlagen war: Feld auffüllen, driften, springen,
Power-Ups sammeln, zurückschiessen, Platz machen für echte Fahrer.

- Sie fahren im Online-Dienst, damit alle dieselben Autos sehen. Für das Spiel sind sie andere Fahrer (dieselben Meldungen `s` und
  `fx`), dazu `b: 1` in `join`/`roster` und ein sechster Wert in `r`. Ohne Dienst (Solo) und auf der Testfläche gibt es keine.
- `BOT_FILL` (Umgebungsvariable, Standard 6): So viele Autos sind im Feld, allein also fünf Gegner. 0 schaltet sie ab.
  Kommt im Countdown ein Mensch dazu, geht einer; mitten im Rennen warten Menschen wie bisher in der Lobby.
- Kein Fahrmodell des Spiels: Weg `s` und Seite `n` auf der echten Geometrie aus `js/track.js` (in Node mit `vm` geladen), Tempo aus der
  Krümmung mit Bremsweg, Driftwinkel nur fürs Bild. Flug, Landung und Abheben an Kuppen rechnen sie wie `vertical()`.
  Wer `track.js` ändert, prüft sie mit. Rempler von Menschen spüren sie (siehe «Rempler»).
- Können je Gegner (`SKILL`), Gummiband zum vordersten Menschen (−6 % bis +5 % Tempo). Rundenzeiten allein gemessen rund 46–61 s.
- Waffen: Platten liegen im Spiel, darum schickt es ihre Lage mit `pd`. Der Dienst rechnet die Geschosse der Gegner und meldet `hit`.
  Nach einem Treffer schonen sie denselben Menschen 12 s (`SPARE`, gilt für Raketen, nicht für Minen).
- Abbruch und Streckenwahl zählen nur Menschen. Sind alle Menschen im Ziel, endet das Rennen nach 8 s. Beim ersten Rennen
  starten die Gegner vorn. Namen erfunden, Zusatz «(CPU)». Schwierigkeit, Anzahl, Namen und Schonzeit sind Wahl von Claude.
- Handy: fremde Autos ohne Schatten. Geprüft: Dienst (17 Prüfungen, dazu die alten mit `BOT_FILL=0`), Rennen auf allen drei
  Strecken im Browser. Last auf dem Server mit fünf Gegnern: 6 % CPU, 14 MB. Nicht geprüft: echtes Handy.

## Explosionen (`js/main.js`, `js/audio.js`)

Auf Wunsch: «die Explosionen müssen bei allen Waffen anders sein. Und etwas schöner mit mehr bass», dann aus zehn
Vorschlägen von Claude «baue alle 10 und spiele sie mir ab».

- `boomAt(x, y, z, type, opt)` mit `BOOM[type]` (Licht, Farbe, Ring, Blitz, Kamera, Vibration, Schub, Druckwelle):
  - `rocket`: kurz, hart, nach vorn gerichtet (Feuer und viele Funken in Flugrichtung `opt.dir`, wenig Rauch).
  - `homing`: grosser runder Feuerball, steigt auf zur kleinen Pilzwolke (Stiel und Hut aus Rauch), langes Nachglühen.
  - `mine`: Dreck- und Erdfontäne nach oben (`mudClumps`, `mudMist`), wenig Feuer, grosser Krater.
  - `car` (in `carBoom`): erster Knall, 0.3 s später der Tank (`tank`, grösserer Feuerball), das Wrack brennt bis zum
    Neustart (`addBurn`), ein Rad rollt davon (`rollWheel`).
  - `shield`: blauer Energieblitz, blaue Funken prallen ab (`blueSparks`, `blueGlow`), blauer Ring und blaues Licht,
    kein Feuer und kein Brandfleck. Bei jeder Abwehr durch ein Schild (eigenes oder fremdes, `m.blocked`).
- Ton (`graph.boom(a, type)`): je Art eigene Mischung aus Tiefbass-Sinus (fällt z. B. von 62 auf 22 Hz), Anteil um
  100 Hz für Handy-Lautsprecher, gefiltertem Rauschen und Knall. Rakete trocken, Lenkrakete langer Donner, der nachschwillt,
  Mine dumpf mit prasselnden Brocken, Auto zwei Schläge und Knistern, Schild elektrisch mit Klirren.
  Gemessen (offline, ohne Motor): Anteil unter 120 Hz 68 % (Rakete) bis 83 % (Lenkrakete, Mine), Dauer 0.4 bis 2.1 s.
- Druckwelle im Bild (`addWave`, `renderMain`): Solange eine Welle läuft, wird die Szene in einen Zwischenpuffer gezeichnet
  (`postTarget`, sRGB, damit keine Shader neu übersetzt werden müssen) und mit einem Shader ringförmig verzerrt.
  Nahe Explosionen schubsen das eigene Auto (Tempo und Federung).
- Licht: `boomLight` je Art in Farbe und Stärke, Reichweite 150 m, langsames Nachglühen.
- Kamera wackelt je Art (`addShake(a, f, dec, up)`, `applyShake`): Rakete kurz und schnell, Lenkrakete lang und tief,
  Mine nach oben. Controller-Vibration über `wallHit`, auf Handys `navigator.vibrate` (nur Android).
- Ruckeln beim Treffer («bei treffer (explosion auto) rucket es stark») war nicht die Rechenzeit (höchstens 8 ms je Bild bei
  3000 × 1800), sondern die Kamera: Sie hing starr am Auto und stand mit ihm in einem Bild von 150 km/h still. Jetzt rollt
  sie aus (`cam.gx/gvx`), fährt zurück und hoch (`cam.back`) und gleitet beim Neustart hin (`cam.blend`). Das Wackeln ist
  eine weiche Schwingung ohne Zufall je Bild, beim Auto schwächer; die Zeitlupe blendet weich (`slowEase`).
  Gemessen als grösster Sprung der Kamerageschwindigkeit zwischen zwei Bildern (m/s, 118 Bilder/s), vorher → nachher:
  Treffer 96 → 20, danach 61 → 14, Neustart 92 → 25. Zum Prüfen: `DS.app.myWreck('Test')`.
- Zeitlupe beim eigenen Tod (`startSlowmo`): 0.6 s halbe Geschwindigkeit, der Ton dumpf (`DS.Audio.muffle`, Tiefpass vor
  dem Begrenzer).
- Vorführung: Knopf «Explosionen vorführen» im Panel unter «Ansicht» (`demoBooms`), alle 3.2 s eine Art 28 m vor dem Auto,
  am Schluss explodiert das eigene Auto (Zeitlupe).
- Gemessen: eine Explosion kostet rund 1 ms (Simulation) und 2 ms (Bild). Direkt nach dem Laden hängt das erste Bild
  bis rund 1 s, das kommt vom Start (Modell, Shader), nicht von den Explosionen.

## Lenkrakete (`js/main.js`)

Auf Wunsch: «cruise missile, sie geht nach vorne, und verfolgt das nächste Auto und zerstört es. Die Missile fährt also
die Strecke ab (schneller als die Autos, logisch). Und wenn man alleine fährt, dann zerstört man so sich selber».

- Drittes Power-Up auf den Platten. Leertaste oder □ feuert sie
  (`fireHoming`). Sie benutzt den Vorrat der Raketen (`missilePool`, `m.homing`, 1.3-mal so gross).
- Flug (`homingStep`): entlang der Strecke über Weg `m.s` und Seite `m.n` (`homingPlace`), 60 cm über der Fahrbahn
  (`hAt`, auch auf Rampen und in der Steilwand, über Lücken bleibt die Höhe). Tempo 100 m/s (`HOM.speed`).
  **Ziel ist im Rennen immer der Führende** (v=115, Wunsch: «ab sofort jagt sie immer nur den ersten im Feld», `homingLead`), auch wenn er
  im Flug wechselt. Den anderen weicht sie aus (`dodge`). Wer selbst führt, kann sie nicht abfeuern und behält sie (Wahl von Claude,
  sonst träfe sie ihn selbst). Überholt man nach dem Schuss den Ersten, jagt sie einen selbst. Gegner (`first` in `bots.js`): dieselbe
  Regel, nur eine Lenkrakete der Gegner gleichzeitig. Gemessen: 208 Schüsse der Gegner auf drei Strecken, alle 205 Treffer auf Platz 1.
  Allein ist das Ziel das eigene Auto, erst nach `HOM.arm` = 80 m Flug. Bis 220 m vor dem Ziel
  rückt sie seitlich auf dessen Spur, ab 40 m fliegt sie direkt darauf zu. Treffer unter 2 m.
- Treffer: Wie bei der Rakete entscheidet der Schütze (fremde Autos über `target.onHit`). Trifft sie das eigene Auto,
  meldet das Spiel `fx` «hit» mit der eigenen Nummer, damit die anderen die Explosion sehen. Ein Schild wehrt sie ab.
  Warnung «Achtung: Lenkrakete hinter dir!», sobald sie einen in 150 m verfolgt. Nach 90 s explodiert sie von selbst.
- Online: `fx` «h» mit Weg, Seite, Höhe und Tempo, die anderen fliegen sie selbst nach (`remoteHoming`).
- Zurück zum Start entfernt die eigenen Raketen samt Lenkrakete.
- Gemessen allein, Auto steht: Treffer von hinten nach 16.4 s (eine Runde Rundkurs), mit Warnung vorher.
- Achtung beim Prüfen: Der Vorschau-Tab ist mit dem lokalen Online-Dienst verbunden. Fährt der Benutzer gleichzeitig
  lokal, treffen Test-Raketen sein Auto (ist passiert). Vorher trennen: `net.url = null`, `net.ws.close()`.

## Minen (`js/main.js`)

Auf Wunsch: «Mienen! Es fallen drei Stück hinten raus und bleiben am Boden. Bei Kontakt mit Auto explodieren sie, oder
nach 5 Sekunden.»

- Viertes Power-Up. Leertaste oder □ wirft die drei nacheinander
  hinten ab, alle 0.5 s eine (`dropMines`, `mineItem.queue`, Wunsch: «nicht gleichzeitig …, sondern nacheinander mit etwas
  Abstand von ca. 0.5s»). Sie rutschen aus und liegen still, ein rotes Licht blinkt immer schneller.
- Modell: dunkle Scheibe mit Kuppel, gelbem Ring und sechs Zündern, rotes Licht mit Schein (Ebene 1). Vorrat von 15
  (`minePool`), vorab gebaut und unter dem Boden geparkt.
- `updateMines()` je Bild in `simulate()`: Berührt das eigene Auto eine Mine (zwei Kreise wie beim Zusammenstoss, unter
  1.45 m), explodiert sie und das Auto auch (`myWreck`), ein Schild schützt. Eigene Minen lösen erst nach 1 s aus,
  fremde nach 0.3 s. Nach 5 s explodiert jede Mine von selbst, wer näher als 3.5 m steht, explodiert mit.
- Online: Abwurf als `fx` «mi» (je Mine eine Meldung: Nummer, Lage, Tempo). Jedes Spiel entscheidet selbst, ob das
  eigene Auto eine Mine berührt, und meldet `fx` «mx» (Besitzer, Nummer, getroffen). Die anderen lassen die Mine
  explodieren und zeigen die Explosion am Auto. Die Zeit-Explosion rechnet jedes Spiel selbst.
- Zurück zum Start räumt die eigenen Minen weg, ein Streckenwechsel alle.
- Geprüft lokal (allein): Abwurf bei 80 km/h ohne Selbsttreffer, nach 5 s explodiert, rückwärts hineinfahren löst aus
  («Getroffen von der eigenen Mine!»). Gegen einen zweiten Fahrer nicht geprüft.

## Turbo und Sperre für Platz 1 (`js/main.js`, v=112)

Wunsch: «neues Power-Up: TURBO, man fährt für 5 Sekunden Schneller», «der Player an der Position 1 kann keine PowerUps aufnehmen».

- Fünftes Power-Up, alle fünf gleich häufig (je ein Fünftel). Leertaste, □ oder Handy-Knopf zündet (`turbo.held` → `turbo.on`).
  `TURBO`: 5 s, 30 % mehr Höchsttempo, mehr Schub (`car.turbo` in `arcade.js`, wirkt nur mit Gas). `turbo.mix` blendet ein und aus.
  Prozentwert ist Wahl von Claude. Bild: Flammen aus den vier Endrohren (`makeFlames`), Funken, weiteres Bild. Andere sehen es
  am Merker 32 in der Lage. Ton: Zündschlag (`launch`) und Rauschen, vom Benutzer noch nicht gehört.
- Gemessen: 172 → rund 225 km/h auf der Geraden, aus 100 km/h in 5 s rund 50 m mehr. Dauerturbo auf allen drei Strecken: keine
  Rücksetzung, Flüge bis 201 m, Runde rund 6 s schneller. Ziel-Kicker: Landung nach 144 statt 86 m, 2 m neben der Mitte.
- `padLocked()`: Wer im Rennen führt, sieht die Platten grau, in der Rennleiste ein Schloss und beim Überfahren «Platz 1: keine
  Power-Ups». Ein Power-Up, das er schon trägt, behält er. Gilt nicht allein ohne Dienst und nicht auf der Testfläche. Die Gegner
  halten sich auch daran (`lead` in `bots.js`), den Turbo zünden sie auf schnellen Stücken.

## Schild (`js/main.js`, `js/audio.js`)

- Getragenes Schild (`shield.held`) schaltet die Leertaste oder □ ein (`useItem()`: Schild, sonst Rakete). Dann ist der
  Platz frei, man kann wieder sammeln. Es hält `SHIELD.time` = 8 s und wehrt in dieser Zeit jede Rakete ab, die letzten
  1.5 s flackert es. Gegen Zusammenstösse wirkt es nicht. Eigene Wahl von Claude: Dauer und dass es mehrere Treffer hält.
- Bild: Das Auto glüht blau. Eine Hülle aus denselben Formen wie die Karosserie (`addGlowShell`, Kopie mit geteilten
  Formen, im Shader 3 cm entlang der Normalen aufgeblasen), eigener Shader `makeShieldMat` (Grundglühen, heller Rand,
  Wellen entlang des Autos, Pulsieren, additiv, Ebene 1), dazu ein blauer Schein am Boden (`makeGroundGlow`).
  Die Hülle hängt an `carView.body` (federt mit) und ist immer da, nur über `uAlpha` unsichtbar. `setCar()` hängt sie neu
  an (`attachShell`). Bei einem abgewehrten Treffer leuchtet sie hell auf (`uHit`). Die erste Fassung war eine Blase um
  das Auto, der Benutzer: «Schild ist nicht schön, ich will ein blau glühendes Auto, der Schild muss auf die Karosserie».
- Ton `DS.Audio.shield(1)` beim Einschalten (aufsteigendes Summen mit Schimmer), `shield(0)` beim Erlöschen.
- Online: Merker 8 in der Lage. Andere sehen das Glühen (eigene Hülle je fremdem Auto). Trifft eine Rakete ein Auto mit Schild, meldet der Schütze keinen
  Treffer («Das Schild von Name hält!»). Kommt trotzdem ein Treffer an, wehrt das eigene Schild ihn ab («Schild hält!»).
- Zurück zum Start und Streckenwechsel nehmen Schild und Raketen weg.
- Zurück zum Start und Streckenwechsel setzen den Vorrat auf 0. Zum Prüfen: `DS.app.pads()`, `getAmmo()`, `setAmmo(n)`.
- Gemessen: Bildaufbau 1.3 ms im Median, höchstens 3.0 ms (wie vorher).

## Nebel auf dem Ziel-Kicker (`js/main.js`)

Auf Wunsch: «dichten Nebel beim Zielsprung, so dass man nicht sieht … der Nebel ist nur ganz oben beim Kicker (Lippe)
ein paar Meter dick». Nur bei Sprüngen mit `fog: true` in der Streckenbeschreibung (Rundkurs, Ziel-Kicker, `track.jumps[k].fog`).

- `buildFogBank()` (am Ende von `buildWorld()`): 110 weiche Wolken (Sprites, Canvas-Textur aus weichen Flecken, fester
  Zufall) in einem Kasten auf der Kante: von 4.5 m vor bis 1.5 m nach der Lippe, quer ±13 m, in der Höhe von 3.2 m unter
  bis 4.5 m über der Kante (`FOG`). Von der Rampe aus steht eine Nebelwand, die Landung ist nicht zu sehen.
- `updateFog()` je Bild: Wolken drehen und wabern langsam, das Auto schiebt sie beim Durchfahren zur Seite (sie werden
  dabei dünner) und sie ziehen danach zurück. Steckt die Kamera im Nebel (`fogInside`), wird das Bild weiss (`fogVeil`,
  Fläche vor der Kamera mit eigenem Shader und wandernden Schwaden, Ebene 1). Danach klingt der Schleier in rund 0.5 s aus.
- Nebelfetzen (v=124, Wunsch: «wenn ich durch den Nebel springe, dann sollten Nebelfetzen mit dem Auto mitfliegen»): `wispSource`, `updateWisps`.
  Hängen an Dach, Flanken und Heck, folgen dem Auto, bleiben zurück und lösen sich auf (0.7–1.7 s, neue bis 1.1 s nach dem Nebel). Auch bei
  anderen Autos. Nahe der Kamera blass, damit man die Landung sieht.
- Gemessen mit 140 km/h Anlauf: rund 10 Bilder ganz weiss (0.97), dann auslaufend.

## Lichtshow an Start und Ziel (`js/main.js`, ausgebaut)

Der Benutzer liess die Scanner wieder ausbauen («die Scanner fliegen wieder raus»). Der Code ist noch da,
`LIGHT_SHOW = true` in `main.js` baut sie wieder ein.

Auf Wunsch: «beim Start Ziel … je 6 fette Scanner mit Laser … Licht-Show vom feinsten, alle Farben, sie wechseln,
erzeugen Muster, wie auf einem Konzert». Auf allen Strecken an der Startlinie (Index 0).

- `buildLightShow()`: je Seite sechs Scanner, 8 m auseinander (−20 bis +20 m um die Linie), 3.4 m neben der
  Leitplanke auf Sockel und Mast, mit Bügel und Kopf. Je Scanner ein breiter Lichtkegel (eigener Shader, additiv,
  Mitte heller, läuft nach 75 m aus), ein Fächer aus fünf Laserstrahlen (`laserMesh`, ein `InstancedMesh` für alle) und
  ein Lichtfleck, wo der Kegel den Boden trifft (`spotMesh`). Keine echten Lichter, darum billig: gemessen 0.08 ms
  mehr je Bild.
- `updateLightShow()` je Bild: sechs Programme (`showPattern`), je 9 s, die letzte Sekunde gleitet ins nächste:
  gemeinsam schwenken, Kreuz (beide Seiten gegenläufig, Komplementärfarben), Welle (Regenbogen), Fächer (zwei Farben im
  Wechsel), Boden (Kegel tanzen auf der Strasse, Blitze), Kreise. `DS.app.show.t` setzt die Zeit, zum Prüfen.
- Helligkeit bewusst niedrig (`uInt` 0.22, Laser 0.55): heller addieren sich die Strahlen zu Weiss und die Farben
  verschwinden.

## Steinfeld (`js/track.js`, `js/main.js`)

Auf Wunsch «Steinfeld / Rockgarden». Rundkurs, `rocks: [{ s0: 870, s1: 960 }]`, 90 m in den Kurven vor der Furt,
`track.rock` markiert die Abschnitte.

- `buildRocks()`: Schotter über die ganze Breite und 1100 Steine in allen Grössen (Durchmesser 10–90 cm, höchstens
  30 cm hoch, die meisten klein: Radius 0.05 + 0.4 · r^2.4), alle überfahrbar. Aus einer verbeulten Ikosaeder-Form,
  als `InstancedMesh`, fester Zufall. Die erste Fassung hatte 220 grössere Steine und 12 Felsbrocken zum Umfahren,
  der Benutzer: «die steine sind zu gross, es braucht mehr, unterschiedliche grössen, aber über die grössten kann man
  immer noch fahren». Der Code für Felsbrocken (`collideRocks()`, Abprall wie an der Leitplanke) ist noch da,
  `BOULDERS = 0` schaltet sie ab.
- Steine (`rockStep()` je Bild): `rockLift()` gibt die Höhe des Steins unter jedem Rad (Kuppe). Das Rad wird sichtbar
  angehoben (`WLIFT`), die Federung bekommt einen Stoss (Heben, Nicken, Wanken je nach Rad). Ab 3.5 cm Höhe zählt
  es als Schlag: etwas Tempo weg, das Auto wird leicht versetzt, Schlag im Ton (`DS.Audio.rock`), Splitter, Vibration.
  Dazu Staub und knirschender Schotter im Ton (`soundState.gravel`) und etwas Rollwiderstand in `mudDrag()`.
  Regler «Steinfeld rüttelt» (Gruppe «Gelände», `params.rockShake`). Gemessen mit Vollgas: 139 auf 115–120 km/h
  durch das Feld, rund 50 Schläge, 2.9 s (ohne Wirkung 2.2 s).

## Furt, Abendsonne und Scheinwerfer (`js/track.js`, `js/main.js`)

Auf Wunsch: «ein Bereich, wo etwas mehr Wasser ist. Das Wasser muss richtig gute Qualität sein, und da Auto steckt
mit beiden Räder drin», dazu «eine Sonne …, mit guter Reflektion. Es ist eine späteren Nachmittag» und Scheinwerfer,
«die zünden geil auf die Strasse».

- Furt: Rundkurs, Gerade vor dem Ziel (`fords: [{ s0: 1052, s1: 1092, level: 0.36 }]`). Davor und danach ein Damm
  (`hills`, 75 cm), dazwischen liegt die Strasse auf 0 und das Wasser 36 cm darüber. `track.ford` markiert die
  Abschnitte zwischen den Dammkronen, deren Fahrbahn unter dem Spiegel liegt, `track.fordLevel` die Höhe.
- Wasser: eigener Shader (`waterMat`): sechs Wellenzüge, Fresnel, Sonnenglitzern, Schaum am Ufer (Attribut `depth`),
  Farbe nach Tiefe. Echte Spiegelung: `renderWater()` rendert vor jedem Bild die Szene von einer an der
  Wasserfläche gespiegelten Kamera in `waterRT` (halbe Auflösung), mit globaler Schnittebene, nur wenn die Kamera
  näher als 450 m ist. Gemessen: Bildaufbau gleich schnell wie ohne (rund 1.5 ms bei 1860 × 1640).
- Im Wasser: `WFORD` je Rad, `car.ford`; bremst in `mudDrag()` mit `ford · (1.5 + 0.008 · v²)`, Regler
  «Bremswirkung Wasser» (`params.waterDrag`, bis 400 %, Standard seit v=109 200 %, Wunsch des Benutzers). Gemessen mit Vollgas:
  mit 160 km/h hinein, bei 200 % mit 104 wieder hinaus (100 %: 130, 0 %: 167), aus dem Stand mitten drin 2.6 s bis draussen.
  Viel Gischt, Schaum auf dem Wasser (`foam`), lautes Rauschen, Vibration.
- Spritzwasser (Pfützen und Furt): Der Benutzer wollte statt grosser Kugeln «mehr kleine, feine Wasser spritzer, the
  real deal». Danach «noch etwas mehr übertrieben»: Mengen rund verdoppelt, `SPLASH_AMP` 1.45 macht es höher und weiter.
  Darum `makeDrops()`: Punktwolken mit eigenem Shader, `drops` (bis 60 000 Tropfen, 1–3 cm, Schwerkraft,
  Luftwiderstand) und `mist` (zarte Gischtwolken). `waterDrops()` wirft je Rad einen Fächer aus der Reifenflanke und
  eine Fahne aus dem Profil, meist als zusammenhängender Schleier. `bowWave()` gibt in der Furt eine Bugwelle.
  Tropfen vor der Kamera (unter 1.5–4.5 m) werden ausgeblendet, sonst sehen sie aus wie Schnee. Schlammlöcher spritzen
  weiter braune Brocken (`spray`). Von oben spiegelt das Wasser das Himmelsblau (`SKY_TOP`), sonst sah es braun aus.
- Sonne: `SUN_DIR` (rund 10 Grad hoch, Westen) gilt für Licht, Schatten, Himmel (`skyDome`, Shader mit Verlauf,
  Schein und Sonnenscheibe, nur in der Sicht von hinten zu sehen), Spiegelung im Lack (`scene.environment`) und
  Glitzern im Wasser. Warmes Licht, Dunst in Horizontfarbe.
- Scheinwerfer: zwei `SpotLight` an `carView.group` (nicht an der Karosserie, die beim Autowechsel geleert wird),
  dazu je eine nach vorn gerichtete leuchtende Fläche. Von oben sieht man die Lichtkegel auf der Strasse.
- Achtung beim Prüfen: Wird das Auto auf einen ungültigen Index gesetzt (`placeCar(undefined)`), wird alles NaN und
  die Spiegelung wirft «toArray is not a function». Das kam nur aus einem Test, nicht im Spiel.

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

Kratzen auf dem Handy nach längerem Spielen (gemeldet bei v=96, **Ursache nicht bewiesen**, auf dem Mac nicht nachstellbar).
Gemessen in WebKit und Node: kein Stau durch Regelbefehle oder Schläge, Motorberechnung über 40 min gleich. Vermutung:
Das Gerät wird warm, drosselt, und die Tonberechnung kommt nicht mehr nach. WebKit nutzt dabei nur 128 Werte Puffer.
Seit v=97: stumme Klangteile werden abgehängt (`gate`, Last in WebKit rund 13 → 10 %, Pegel gleich), auf Touch-Geräten
`latencyHint: 'playback'` (`PHONE`, wirkt in WebKit auf dem Mac messbar nicht), «Ton aus/an» baut den Ton neu auf (`teardown`).

Der Benutzer wollte ausdrücklich: viel Bass, und im Drift normalen Motorklang ohne Stottern. Darum bleibt die Drehzahl
unter dem Begrenzer (höchstens 6900/min, im Turbo sofort 12 % mehr und bis 8500/min, Begrenzer bei 8800/min).
Turbo höher drehen (v=119) war Wunsch, vorher sank die Drehzahl beim Zünden, weil die Gänge mit dem Höchsttempo länger wurden.

## Prüfen

Claude kann weder hören noch mit dem Controller fahren. Darum messen und im Bericht klar sagen, was nur gemessen ist.
Fertige Prüfskripte liegen in `tests/` (Strecken, Gegner, Zug, Dienst, öffentliche Seite). Nach Änderungen an `track.js` oder `bots.js` laufen lassen.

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
  sofort mit `toDataURL()` lesen. `DS.app.setCar()` baut das Auto neu.
  Nach `placeCar()` erst ein Bild abwarten, sonst löscht der Kamerasprung den Schlag in die Federung (`cam.snap`).
  `DS.app.hold = true` hält die Fahrt an, Bild und Kamera laufen weiter: so lässt sich das Auto für ein Bild
  an eine Stelle setzen, auch mitten in den Looping (mit `substep()` hineinfahren). Danach wieder `false`.
  Ist der Vorschau-Bereich nicht sichtbar, läuft das Spiel dort nur mit wenigen Bildern pro Sekunde.
- Weitere Zugriffe: `DS.app.track`, `setTrack(i)`, `setMode('arcade' | 'sim')`, `getP()`, `applyPreset(i)`, `car`, `ui`,
  `susp` (Zustand der Federung).

## Leistung (`js/main.js`)

Auf «es ruckelt jetzt ein wenig» gemessen und optimiert (21.12.2026). Vorher im fahrenden Betrieb rund 48 ms je Bild
(Median), beim ersten Schlamm ein Hänger über 3 s. Danach 1.3 ms Median, höchstens 2.8 ms (gemessen im Vorschau-Tab,
Pixeldichte 2, Simulation + Spiegelung + Bild mit `gl.finish()`). Was es war und was gilt:

- Die Wasserspiegelung (`renderWater`) zeichnete die ganze Szene samt Partikeln jedes Bild ein zweites Mal, überall auf
  dem Rundkurs. Jetzt nur, wenn die Furt im Sichtfeld liegt (`Frustum`-Test), und ohne Ebene 1.
- Ebene 1 (`layers`): Partikel und Lichtshow sind nur im Hauptbild (`camera.layers.enable(1)`), nicht in der Spiegelung.
  Neue Effekte, die nicht gespiegelt werden müssen, gehören auch auf Ebene 1.
- Punktwolken (`makeDrops`): Lebende Teilchen liegen vorn im Puffer, nur sie werden gerechnet, gezeichnet
  (`setDrawRange`) und hochgeladen (`addUpdateRange`). Vorher wurden alle 60 000 Plätze jedes Bild hochgeladen.
- Kugel-Partikel (`makeParticles`) ruhen, wenn keines lebt. Reifenspuren laden nur die neuen Stücke hoch.
- Shader werden beim Laden und nach jedem Streckenwechsel vorab übersetzt (`precompileAll`, mit und ohne Dunst),
  sonst hängt das Spiel beim ersten Spritzer, Schlamm oder Lichtstrahl.
- Steine: Ikosaeder mit 80 statt 320 Dreiecken, Kiesel unter 20 cm Radius werfen keinen Schatten.
- Auflösung passt sich an (`adaptResolution`): Dauern die Bilder im Schnitt über 21 ms, sinkt die Pixeldichte in
  Schritten von 0.25 bis 1, laufen sie 12 s flüssig, steigt sie wieder. `DS.app.autoRes` zeigt den Stand.
- Beim Prüfen aufgefallen, nicht behoben: Reifenspuren auf Asphalt sind von oben kaum zu sehen (schmal, Deckkraft beim
  Rutschen oft nur rund 0.25). Das war schon vor der Optimierung so (auch auf dem Server, v=46).

### Ruckeln mit den Gegnern (v=113)

Meldung: «manchmal ruckelt es stark - manchmal habe ich das gefühl, erst im zweiten Rennen». Seine Aufnahme (v=111, Server) zeigte rund
57 Bilder pro Sekunde ohne grossen Aussetzer, die Ursachen kamen aus Messungen (Fenster 1147 × 820, Pixeldichte 2, Testbrowser am Mac):

- **Zahl der Lichter darf sich nie ändern.** Die Scheinwerfer verschwanden mit dem Auto (Wrack, Blinken, Zuschauen), dann baute die
  Grafikkarte alle Shader neu, nach jedem Streckenwechsel wieder. Jetzt eigene Gruppe `carView.beams`, `lampStep()` dreht nur die Stärke
  auf 0. Längstes Bild beim Treffer: 105 → 19 ms im ersten, 62 → 20 ms im zweiten Rennen.
- Die Spiegelung der Furt braucht eigene Shader (Schnittebene). `precompileAll()` zeichnet jetzt alles einmal wirklich, samt
  `renderWater(0, true)`. Erster Blick auf die Furt: 96 → 22 ms.
- Schildhüllen (`mat.shell`) nur zeichnen, wenn sie leuchten: 1.74 → rund 1.0–1.2 Mio. Dreiecke je Bild mit fünf Gegnern.
- `viewLead()`: Das Auto wird um den Rest des Physikschritts weiter vorn gezeichnet, sonst zittert es (feste Schritte von 1/300 s).
- Fremde Autos fahren bei verspäteter Meldung bis 120 ms weiter statt zu stocken (`remoteStep`).
- Bleibt: ein Hänger von rund 100 ms beim ersten Tastendruck, vermutlich der Start des Tons, und beim Streckenwechsel im Countdown.
- Prüfen: `renderer.info.programs` je Bild vergleichen. Neue Shader während der Fahrt sind immer ein Fehler.

### Gegner ruckelten ab dem zweiten Rennen (v=114)

Meldung mit v=113: «erstes Rennen lief super flüssig, dann strecke gewechselt, voll gerucket». Ursache: `clock` in `bots.js` stand während
Ergebnis und Streckenwahl still. Der Uhrenabstand `r.off` im Spiel gibt nur 2 ms je Sekunde nach, also galt danach jede Meldung als
verspätet, und die Gegner sprangen 20-mal je Sekunde. Die Bildrate war dabei gut, darum zeigten die früheren Messungen nichts.

- `clock` läuft jetzt immer mit der wirklichen Zeit. Im Spiel misst `r.late` den Abstand nach acht zu späten Meldungen neu (hilft auch,
  wenn der Rechner eines Menschen im Ruhezustand war).
- Gemessen (Bilder, in denen fahrende Gegner stillstehen), Rennen 1, 2, 3: vorher 0, 67, 67 %, nachher 0, 0, 0 %.
- Prüfen bei «es ruckelt»: nicht nur Bildzeiten, auch den Weg der fremden Autos je Bild, und immer über mehrere Rennen.

## Gespeicherter Zustand

`localStorage`, Schlüssel `driftsim.v1`, mit `v: 2`. Kamera und Strecke werden zwar gespeichert, aber beim Laden nicht
übernommen: Jedes Spiel beginnt in der Sicht von hinten auf dem Rundkurs (Wunsch des Benutzers: «beim ersten spiel
sieht man immer die 3d ansicht von hinten … und die erste strecke natürlich»). Auch die Einstellungen sind zu Beginn
immer eingeklappt («zu Beginn … sind die Einstellungen zugeklappt»), `panelHidden` wird nicht übernommen. Ist eine Voreinstellung gewählt, gelten immer deren aktuelle Werte,
gespeicherte Reglerwerte zählen nur bei «Eigene Einstellung». Wer die Reihenfolge der Voreinstellungen ändert,
muss die Versionsnummer erhöhen und migrieren.

## Offene Punkte

- Abkürzung, zwei Eckspitzen der Leitplanke (289/209 und 311/163): In 0.4 % der Zufallsfahrten (52 von 14 324) ragt das Auto kurz 15–60 cm
  hinein, sonst 3–9 cm. Es kommt nicht durch. Nicht behoben.
- Zug auf dem Sprungkurs (v=126): auf dem Server geprüft, Rückmeldung vom Benutzer fehlt noch.
- Zug und Abkürzung (v=121): vom Benutzer lokal gefahren («wahnsinn!!»). Sprung über das Gleis, dichterer Fahrplan, leisere Hupe, dritter Wagen (v=123), Nebelfetzen (v=124):
  auf dem Server geprüft, eine Rückmeldung von ihm fehlt noch.
- Hänger von rund 40 ms, wenn das Auto-Material «Rot» im Rennen zum ersten Mal neu übersetzt wird (schon in v=120, Auslöser nicht gesucht).
- Home, Titelsong, Offline-Modus (v=117): auf dem Server geprüft, Rückmeldung vom Benutzer fehlt noch. Den Song darf er veröffentlichen
  (von ihm bestätigt, 23.12.2026).
- Ruckeln der Gegner ab dem zweiten Rennen (v=114): gemessen behoben, vom Benutzer noch nicht bestätigt.
- Lenkrakete nur auf Platz 1 (v=115): vom Benutzer noch nicht gefahren.
- Turbo und Sperre für Platz 1 (v=112): vom Benutzer noch nicht gefahren.
- Computer-Gegner (v=110): auf dem Server geprüft, zur Schwierigkeit fehlt eine Rückmeldung. Rempler (v=111): vom Benutzer gutgeheissen («Passt so»).
- Sprungkurs-Ausbau (v=106): gemessen und im Standbild geprüft, vom Benutzer noch nicht gefahren.
- Stand v=126 ist auf dem Server (23.12.2026), mit Zug auf Rundkurs und Sprungkurs, Abkürzung, Sprung über das Gleis, Nebelfetzen, Home, Titelsong, Offline-Modus, Turbo, Sperre für Platz 1, behobenem Ruckeln, Computer-Gegnern, Remplern, Sprungkurs-Ausbau, Mulde der Achterbahn, bremsenden Pfützen, Rennleiste und Symbol-Knöpfen, Online-Rennen, Streckenwahl, «Rennen abbrechen» und `/admin`
  (diese drei geprüft mit künstlichen Fahrern, nicht mit echten): Blender-Auto, Rally-Abschnitt, Sumpf, Steinfeld, Furt, Abendsonne,
  Scheinwerfer, Pfützen, Leistungsoptimierung, Raketenwerfer, Ziel-Kicker mit Nebel, Power-Up-Platten (Raketen, Schild,
  Lenkrakete, Minen), Online-Modus mit Treffern und Zusammenstoss, Touch-Steuerung (nur Lenken, Gas, Power-Up), Vollbild-Knopf, eigene Explosionen je Waffe, weicher Seitenwechsel und Abfangen im Drift.
  Lichtshow ausgebaut. Danach Geändertes ist nur lokal.

- Das Blender-Auto ist vom Benutzer angesehen und nachgebessert (Heck, Endrohre).
- Sumpf: vom Benutzer gefahren («sehr gut»), danach zum Rally-Abschnitt umgebaut, das ist noch nicht gefahren.
  Testfahrer mit vorsichtigem Tempo: Runde 78 s, kein Leitplankenkontakt.
- Furt, Abendsonne, Scheinwerfer: vom Benutzer gesehen, Spritzwasser danach zweimal verstärkt.
- Online-Modus: lokal mit zwei Tabs und auf dem Server mit einem Testfahrer geprüft, noch nie mit zwei echten Fahrern.
  Treffer mit Explosion und Neustart sowie Zusammenstösse sind lokal und auf dem Server mit einem Testfahrer geprüft.
- Raketen-Platten: gemessen und im Standbild geprüft, vom Benutzer noch nicht gefahren, Ton nicht gehört.
- Minen: lokal und auf dem Server allein geprüft, gegen einen zweiten Fahrer nicht.
- Explosionen: vom Benutzer lokal angehört («ja passt alles»), auf dem Server.
- Lenkrakete: lokal allein geprüft (trifft nach einer Runde sich selbst). Gegen einen zweiten Fahrer nur gegen den
  Benutzer selbst (versehentlich, lokal), nicht gezielt mit Testfahrer gemessen. Auf dem Server allein geprüft.
- Schild: lokal und auf dem Server geprüft, das Glühen im Standbild. Ton nicht gehört. Dauer 8 s und «hält beliebig
  viele Treffer» sind Annahmen von Claude.
- Ziel-Kicker auf dem Rundkurs: gemessen und im Standbild geprüft, vom Benutzer noch nicht gefahren.
- Raketenwerfer: im Standbild und mit Messung geprüft, vom Benutzer noch nicht gefahren, Ton nicht gehört.
  Drift auf der Tastatur jetzt Shift statt Leertaste.
- Lichtshow: ausgebaut. Nebel auf dem Ziel-Kicker: im Standbild und mit Messung geprüft, vom Benutzer noch nicht gefahren.
- Steinfeld: gemessen und im Standbild geprüft, vom Benutzer noch nicht gefahren, Ton nicht gehört.
  Ganze Runde Rundkurs mit Testfahrer 34.8 s, ohne Abheben an den Dämmen.
- Wasserpfützen: vom Benutzer gefahren («ganz nett»), Ton danach auf Rauschen umgebaut, das ist noch nicht gehört.
 
- Die Standardwerte der Federung sind eine erste Annahme von Claude, eine Rückmeldung dazu fehlt.

- «GTP who?» stand in der Vorgabe, gemalt ist «GPT who?». Ob der Dreher Absicht war, ist nicht geklärt.
- Kleine Zusatzzeilen auf drei Werbetafeln stammen von Claude, der Benutzer hat sie noch nicht kommentiert.
- Das Schubknallen des Motors ist noch drin, auch dazu fehlt eine Rückmeldung.
- Am Ausgang der Steilwand zieht die auslaufende Neigung rund 40 m lang nach links.
- Im Simulationsmodus wirkt in der Steilwand nur die echte Schwerkraft, die Wand trägt dort kaum.
- Achterbahn: Die kurvige Fassung fand der Benutzer «super», die Physik am Absprung «toll» (nach dem Beheben des
  Nickens an der Kante). Der steile Kicker und der freie Flug mit Rücksetzen von der Wiese sind gemessen und im
  Standbild geprüft, von ihm aber noch nicht gefahren.
- Im Flug gehen Auto und Bäume, Pfeiler oder Werbetafeln durcheinander hindurch, dafür gibt es keine Kollision.
- Mulde der Achterbahn (v=107): gemessen und im Standbild geprüft, vom Benutzer noch nicht gefahren.
