# Drift-Simulator

Auto-Drift-Spiel im Browser. Echtes 3D, Arcade-Fahrphysik mit Drift wie bei Mario Kart, alle Fahrwerte per Regler
einstellbar, PS4-Controller per USB, Ton komplett synthetisch.

## Starten

Unter Windows in diesem Ordner:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File serve.ps1
```

Dann im Browser http://localhost:8377/ öffnen. Es braucht keine Installation und keinen Build-Schritt.

Auf einem anderen System geht jeder einfache Webserver für diesen Ordner, zum Beispiel `python -m http.server 8377`.

Auf dem Titelbild wählen Pfeiltasten und Enter, Steuerkreuz und ✕ oder ein Klick. Der Ton startet erst nach einem Klick oder Tastendruck in der Seite. Der Controller wird erkannt,
sobald eine Taste daran gedrückt wird.

## Steuerung

| Aktion | Controller | Tastatur |
|---|---|---|
| Lenken | Linker Stick | A / D oder Pfeiltasten |
| Gas | R2 | W oder Pfeil hoch |
| Bremse, Rückwärts | L2 | S oder Pfeil runter |
| Handbremse (nur Simulation) | ✕ oder R1 | Shift |
| Rakete abfeuern | □ | Leertaste |
| Kamera wechseln | △ | C |
| Strecke wählen (nach dem Rennen) | Steuerkreuz und ✕ | Pfeiltasten und Enter, oder 1 / 2 / 3 |
| Ton an/aus | | M |
| Vollbild ein/aus | | F |
| Einstellungen ein/aus (nur unter `/admin`) | | H |

## Was drin ist

- **Zwei Fahrmodi**: Arcade (Standard) und Simulation mit Reifenphysik.
- **Drei Strecken**: Rundkurs, Sprungkurs mit zwei Sprüngen über Wassergräben, einem Sprung über die eigene Strecke und zwei Steilwänden, und die Achterbahn
  mit steilem Kicker, Anstieg im S auf eine obere Ebene, Steilwand, einer Brücke über die eigene Strecke, einem Kicker
  am höchsten Punkt, einer tiefen Mulde, einer Doppelwelle und einem Wassergraben.
- **Rennleiste** oben links: Position, Runde, Restzeit und Power-Up. Tempo und Fahrdaten nur unter `/admin`.
- **Zwei Kameras**: von oben, von hinten.
- **Einstellungen**: nur unter `/admin`, zum Beispiel http://localhost:8377/admin.
- **Leitplanken** rundum, das Auto kann die Strecke nicht verlassen.
- **Ton**: V8-Motor, Reifenquietschen, Leitplanke.
- **Rally-Auto** aus Blender, detailliert (Skript `blender/rally.py`, Modell `models/rally.glb`).
- **Titelbild** (Home) mit Titelsong. Zur Wahl stehen **Offline** (gegen sechs Computer-Gegner, ohne Verbindung) und **Online** (mit allen, die gerade da sind). Der Haus-Knopf führt zurück.
- **Zug**: Lok und drei Wagen fahren während des Rennens quer über Rundkurs und Sprungkurs. Auf dem Rundkurs führen Brücken und ein
  Sprung darüber, die riskante Abkürzung kreuzt das Gleis. Auf dem Sprungkurs muss man zweimal pro Runde über einen Bahnübergang.
- **Start**: Jedes Spiel beginnt auf dem Rundkurs in der Sicht von hinten.
- **Ziel-Kicker** auf dem Rundkurs: Sprung über die Ziellinie, auf der Kante liegt dichter Nebel, man springt blind.
- **Handy und Tablet**: Touch-Steuerung schaltet sich von selbst ein (Lenk-Stick links, Gas und Power-Up rechts), am besten quer halten.
- **Explosionen**: jede Waffe hat ihre eigene, mit viel Bass, Druckwelle und Zeitlupe beim eigenen Tod. Knopf «Explosionen vorführen» im Panel.
- **Testfläche**: vierte Strecke, eine leere Fläche mit 800 m Durchmesser zum freien Fahren, ohne Rennen. Knopf zuoberst in den Einstellungen.
- **Online-Rennen**: 3 Runden, höchstens 3 Minuten, danach wählen alle die nächste Strecke. Drücken alle «Rennen abbrechen», kommt die Wahl sofort. Wer mitten im Rennen kommt, schaut aus der Lobby zu und fährt beim nächsten mit.
- **Computer-Gegner**: Sind weniger als sechs Menschen im Rennen, füllen Computer-Autos das Feld auf (Zusatz «CPU» am Namen). Sie driften, springen, sammeln Power-Ups und schiessen. Kommt ein Mensch dazu, macht eines Platz. Sie fahren im Online-Dienst (`js/bots.js`), im Offline-Modus im Browser.
- **Online-Modus**: Alle, die gerade auf der Webseite sind, fahren auf derselben Strecke mit (Name im Panel). Autos prallen voneinander ab, Raketen treffen andere Autos: Das getroffene explodiert und steht kurz darauf wieder auf der Strecke. Online-Dienst: `deploy/server/relay/relay.js`, lokal mit `node deploy/server/relay/relay.js`.
- **Raketenwerfer**: Leertaste oder □ feuert eine Cruise-Missile, die an der Leitplanke explodiert. Power-Ups gibt es auf rund zehn farbig blinkenden Platten je Strecke: zufällig 3 Raketen, ein Schild (wehrt 8 s lang Raketen ab, mit der Leertaste einschalten) eine Lenkrakete (fliegt die Strecke ab und jagt immer den Führenden, allein trifft sie einen selbst) oder 3 Minen (fallen hinten raus, explodieren bei Berührung oder nach 5 s). Dazu der Turbo: 5 s lang rund 30 % schneller. Man trägt nur eines. Wer im Rennen auf Platz 1 liegt, bekommt keine Power-Ups.
- **Federung**: Die Karosserie federt auf Rampen ein und wippt nach der Landung nach.
- **Rally-Abschnitt im Sumpf** auf dem Rundkurs: vier enge Haarnadeln im Schlamm, ohne Reifenquietschen, das Auto wird
  langsamer (Regler «Bremswirkung Sumpf»).
- **Steinfeld** auf dem Rundkurs: Schotter und über tausend Steine in allen Grössen, die das Auto durchschütteln.
- **Furt** auf dem Rundkurs: tiefes Wasser mit echter Spiegelung, Wellen und Gischt (Regler «Bremswirkung Wasser»).
- **Abendsonne** tief im Westen, warmes Licht, lange Schatten, Scheinwerfer, die die Strasse ausleuchten.
- **Wasserpfützen** auf allen Strecken: Es spritzt und platscht beim Durchfahren, danach nasse Reifenspuren.
- **Regler** für Drift, Fahren, Lenkung und Federung, dazu Voreinstellungen. «Werte kopieren» legt die aktuellen Werte
  als JSON in die Zwischenablage.

## Weiterarbeiten mit Claude Code

Den ganzen Ordner kopieren und Claude Code darin öffnen. `CLAUDE.md` wird automatisch gelesen und enthält Aufbau,
Regeln und Prüfmethoden. `.claude/launch.json` startet die Vorschau.
