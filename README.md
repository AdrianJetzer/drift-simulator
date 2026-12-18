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

Der Ton startet erst nach einem Klick oder Tastendruck in der Seite. Der Controller wird erkannt,
sobald eine Taste daran gedrückt wird.

## Steuerung

| Aktion | Controller | Tastatur |
|---|---|---|
| Lenken | Linker Stick | A / D oder Pfeiltasten |
| Gas | R2 | W oder Pfeil hoch |
| Bremse, Rückwärts | L2 | S oder Pfeil runter |
| Drift-Taste (Arcade), Handbremse (Simulation) | ✕ oder R1 | Leertaste |
| Kamera wechseln | △ | C |
| Zurück zum Start | Options | R |
| Strecke wechseln | Share | T |
| Ton an/aus | | M |
| Panel ausblenden | | H |

## Was drin ist

- **Zwei Fahrmodi**: Arcade (Standard) und Simulation mit Reifenphysik.
- **Drei Strecken**: Rundkurs, Sprungkurs mit zwei Sprüngen über Wassergräben und einer Steilwand, und die Achterbahn
  mit steilem Kicker, Anstieg im S auf eine obere Ebene, Steilwand, einer Brücke über die eigene Strecke, einem Kicker
  am höchsten Punkt, einer Doppelwelle und einem Wassergraben.
- **Drei Kameras**: von oben, von hinten, Übersicht.
- **Leitplanken** rundum, das Auto kann die Strecke nicht verlassen.
- **Ton**: V8-Motor, Reifenquietschen, Leitplanke.
- **Drei Rally-Autos** zur Wahl (Panel, Abschnitt «Ansicht»): Rally-Hatch, Achtziger-Coupé und Wüsten-Truck.
- **Federung**: Die Karosserie federt auf Rampen ein und wippt nach der Landung nach.
- **Regler** für Drift, Fahren, Lenkung und Federung, dazu Voreinstellungen. «Werte kopieren» legt die aktuellen Werte
  als JSON in die Zwischenablage.

## Weiterarbeiten mit Claude Code

Den ganzen Ordner kopieren und Claude Code darin öffnen. `CLAUDE.md` wird automatisch gelesen und enthält Aufbau,
Regeln und Prüfmethoden. `.claude/launch.json` startet die Vorschau.
