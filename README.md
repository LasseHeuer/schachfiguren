# schachfiguren

## Platzierschach

Auf der Lichess-Startseite öffnet **Platzierschach** den lokalen Plugin-Modus. Wähle die Farbe, die Zielstärke per Elo-Regler und optional Figuren, die aus der Startreserve einer Seite entfernt werden. Könige bleiben in beiden Reserven. Klicke eine Reservefigur und danach ein markiertes Feld, um sie zu setzen.

## Self Play

Wähle für jede neue Partie zuerst die Bedenkzeit und starte sie dann über **Klassisches Schach**, **Chess960** oder **Platzierschach**. **Ohne Zeitlimit** ist voreingestellt. Bei **3+2** erhält jede Seite drei Minuten und nach jedem Zug zwei Sekunden dazu. Unter **Eigene Zeit** kannst du Minuten, Sekunden und Inkrement getrennt eingeben.

Die Zeitlinien am Brett zeigen die Restzeit beider Seiten. Nur die Seite am Zug verbraucht Zeit, solange das Brett sichtbar und spielbereit ist. Während einer Drehung, der Zugwiedergabe, einer Aufgabe oder in einem ausgeblendeten Tab pausieren die Uhren. Der Session-Timer läuft davon unabhängig. Bestehende Partien ohne Uhr bleiben zeitlich unbegrenzt.

Im Modus **Rechtsklick-Vorschau** schaltet **AltGr** die dauerhafte Vorschau ein und aus. **P** wechselt zwischen Zugvorschau und Wegeanalyse. Beim Aufgeben bestätigt ein zweiter Klick auf die Flagge innerhalb von drei Sekunden die Aufgabe. Mit **×** brichst du ab.

## Installation

`npm install` und `npm run build` erstellen die Plugin-Bundles. Danach die entpackte Erweiterung neu laden und die Lichess-Startseite aktualisieren. Die Engine läuft lokal mit klassischer Bewertung. Die spielbaren Regeln der Engine stehen in `deploymentchess.ini`. Der Client prüft dieselben Regeln in `deployment-chess.mjs`.

Der Build kopiert die unveränderte WASM-Ausgabe von `fairy-stockfish-nnue.wasm@1.1.12` samt GPL-3.0-Lizenz und Autorenliste nach `dist/fairy-stockfish/`. [Fairy-Stockfish-WASM-Quellcode und Buildanleitung](https://github.com/fairy-stockfish/fairy-stockfish.wasm/tree/1.1.12)

Gezielte Tests laufen mit `node --test deployment-chess.test.mjs self-play.test.mjs`.
