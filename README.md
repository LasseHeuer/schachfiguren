# schachfiguren

## Platzierschach

Auf der Lichess-Startseite öffnet **Platzierschach** den lokalen Plugin-Modus. Wähle die Farbe, die Zielstärke per Elo-Regler und optional Figuren, die aus der Startreserve einer Seite entfernt werden. Könige bleiben in beiden Reserven. Klicke eine Reservefigur und danach ein markiertes Feld, um sie zu setzen.

Self Play speichert die Variante und die Startstellung jeder neuen Partie. Bestehende Partien laufen weiter. Wird eine Partie durch ihr Ergebnis aus der Rotation genommen, bleibt ihr Zugbaum gespeichert. Nach dem eingestellten Mindestabstand füllt ein Ersatzspiel den freien Platz mit einer der am schwächsten vertretenen Varianten auf. Bei einem neuen Fundus wird die Startgröße direkt auf Schach, Chess960 und Platzierschach verteilt.

`npm install` und `npm run build` erstellen die Plugin-Bundles. Danach die entpackte Erweiterung neu laden und die Lichess-Startseite aktualisieren. Die Engine läuft lokal mit klassischer Bewertung. Die spielbaren Regeln der Engine stehen in `deploymentchess.ini`; der Client prüft dieselben Regeln in `deployment-chess.mjs`.

Der Build kopiert die unveränderte WASM-Ausgabe von `fairy-stockfish-nnue.wasm@1.1.12` samt GPL-3.0-Lizenz und Autorenliste nach `dist/fairy-stockfish/`. [Fairy-Stockfish-WASM-Quellcode und Buildanleitung](https://github.com/fairy-stockfish/fairy-stockfish.wasm/tree/1.1.12)

Gezielte Tests laufen mit `node --test deployment-chess.test.mjs self-play.test.mjs`.
