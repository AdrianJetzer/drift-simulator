# Tests

Prüfskripte zum Drift-Simulator, Node ohne Pakete. Sie messen und drucken Zahlen, nur `dienst.js` meldet selbst «alles ok».

**Ohne Browser** (`node tests/<Name>`): `strecke-rundkurs.js`, `strecke-sprungkurs.js` (vergleichen mit `HEAD`, anderer Stand
als Argument), `gegner-alle.js`, `gegner-rundkurs.js`, `gegner-sprungkurs.js`, `dienst.js`.

**Mit unsichtbarem Browser**: `sprungkurs-zug.js 1|2|3`, `rundkurs-zug.js 1|2|3`, `abkuerzung.js 1|2|3`, `nebel.js`, `live.js`.

- Das Spiel muss auf http://localhost:8377/ laufen (ausser für `live.js`).
- Chromium kommt aus dem Zwischenspeicher von Playwright auf dem Mac, sonst den Pfad in `CHROME` angeben.
- Bilder landen in `tests/bilder/`.
- `live.js` nimmt auf dem Server kurz am echten Online-Rennen teil, vorher schauen, ob jemand fährt.
