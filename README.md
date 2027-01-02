# schachfiguren

## Einstellungen

Neuinstallationen und **Zuruecksetzen** verwenden das Profil vom 1. Januar 2027 mit System Rund 4 und 99 % Feldrundung. Gespeicherte Werte haben beim Laden Vorrang. **Export** und **Zwischenablage** enthalten die zentralen Einstellungen einschließlich Klangkurven und Hall. Gespeicherte Zen- und Spielmodus-Einstellungen für Self Play, Bots und Platzierschach stehen separat unter `modeSettings` und bleiben beim Zurücksetzen erhalten. Partien, Aufgaben, Statistiken und Audiodateien sind vom Export ausgenommen. Eigene Klänge werden über ihre Dateinamen zugeordnet.

## Platzierschach

Auf der Lichess-Startseite öffnet **Platzierschach** den lokalen Plugin-Modus. Wähle die Farbe, die Zielstärke per Elo-Regler und optional Figuren, die aus der Startreserve einer Seite entfernt werden. Könige bleiben in beiden Reserven. Klicke eine Reservefigur und danach ein markiertes Feld, um sie zu setzen.

## Self Play

Wähle für jede neue Partie zuerst die Bedenkzeit und starte sie dann über **Klassisches Schach**, **Chess960** oder **Platzierschach**. **Ohne Zeitlimit** ist voreingestellt. Bei **3+2** erhält jede Seite drei Minuten und nach jedem Zug zwei Sekunden dazu. Unter **Eigene Zeit** kannst du Minuten, Sekunden und Inkrement getrennt eingeben.

Beim Öffnen bleibt die gespeicherte Stellung erhalten, auch mitten in einem Ast oder einer Aufgabe. Nach deinem Zug bevorzugt die Auswahl lange wartende und selten gespielte Partien. Fortgeschrittene Stellungen und Endspiele erhalten zusätzliches Gewicht. In verzweigten Partien kommen auch kürzere Nebenlinien wieder dran.

**Wiederholungen** legt den Zielanteil früherer Entscheidungen fest. Bei 15 % sind das mit genügend fälligen Stellungen etwa drei von 20 Zügen. Die Auswahl nutzt vorhandene lokale Zugbewertungen von Stockfish und Fairy-Stockfish. Sie bevorzugt schwierige Entscheidungen, Verzweigungen und Schlagzüge. Mit den Standardwerten kommt eine Stellung frühestens nach acht weiteren Zügen oder 15 Minuten wieder infrage. Mit jeder Wiederholung wächst der Abstand, bei präzisen Zügen stärker. Ohne Bewertung zählen Verlauf und Wartezeit. Bei 0 % spielst du offene Linien ohne automatische Rücksprünge weiter.

Beim Ziehen eines Reglers zeigt ein animierter Beispielbaum die Auswirkung. **Übernehmen** speichert alle Änderungen zusammen. **Verwerfen** oder **Esc** stellt die gespeicherten Werte wieder her. Ein niedrigeres **Limit** entfernt keine laufenden Partien. **Abstand für Ersatz** bestimmt den Mindestabstand in Zügen zwischen Ersatzpartien. Ersatz gibt es nur für abgeschlossene Partien. Ist keine Partie mehr offen, entfällt die Wartezeit. Bei 0 ist der automatische Ersatz aus.

Unter **Algorithmus anpassen** findest du zehn weitere Regler. Die Vorschau zeigt Beispielpartien. Bei den Balken markiert der senkrechte Strich die bisherige Gewichtung. **Standardwerte für den Algorithmus** setzt nur diese zehn Regler im Entwurf zurück.

- **Partiewahl** gewichtet selten gespielte Partien und Endspiele ab 20 geschlagenen Figuren. **Streuung** wählt bei 0 die höchste Punktzahl. Größere Werte erhöhen die Chance der übrigen verfügbaren Partien. Diese beiden Prinzipien orientieren sich an [Leelas Einstellungen für Exploration und Temperatur](https://lczero.org/play/configuration/flags/).
- **Wechsel** bestimmt den gewünschten Abstand zwischen zwei Zügen derselben Partie, soweit genügend andere Bretter verfügbar sind. **Ältester Ast** steuert, wie oft der am längsten wartende Ast vor dem tiefsten Ast Vorrang hat.
- **Was wiederholen?** gewichtet eigene Fehler und Stellungen mit Verzweigungen oder Schlagzügen getrennt. Das Prinzip, besonders informative Situationen häufiger zu üben, ist an [Prioritized Experience Replay](https://arxiv.org/abs/1511.05952) angelehnt.
- **Wann wiederholen?** legt die erste Wartezeit in Zügen und Minuten sowie das Wachstum der Abstände fest. Die frühere Grenze zählt. Bei 1× bleiben die Abstände konstant. Bei 2× verdoppeln sie sich nach präzisen Zügen und wachsen nach großen Fehlern langsamer. Die Obergrenze ist das 32-Fache des ersten Abstands.

Die Zeitlinien am Brett zeigen die Restzeit beider Seiten. Nur die Seite am Zug verbraucht Zeit, solange das Brett sichtbar und spielbereit ist. Während einer Drehung, der Zugwiedergabe, einer Aufgabe oder in einem ausgeblendeten Tab pausieren die Uhren. Der Session-Timer läuft davon unabhängig. Bestehende Partien ohne Uhr bleiben zeitlich unbegrenzt.

Im Zen-Modus sitzt unter der Flagge für **Aufgeben** das Gleichheitszeichen für **Remis**. Klicke zweimal innerhalb von drei Sekunden auf dasselbe Symbol, um die Partie zu beenden. Im Self Play wird das Remis direkt gewertet. Mit **×** oder **Esc** brichst du die Bestätigung ab.

Mit **←** und **→** gehst du in der aktuellen Partie jeweils einen Halbzug zurück oder vor. Die Brettausrichtung bleibt dabei erhalten. In einer aktiven Vorschau bewegen sich die Pfeiltasten nur durch die Vorschauzüge.

## Eigene Klänge für Ereignisse

Öffne **Sounds**, wähle oben ein Ereignis und klicke auf **Klang**. Der Hover-Klang ist zunächst ausgeschaltet. **Abspielen** spielt die aktuelle Einstellung direkt im Popup vor. Über die Pfeile neben dem Ereignis wechselst du zum nächsten oder vorherigen Klang. Ein ♪ markiert aktive Synthesizerklänge.

- **Klang** schaltet beim zweiten Klick zur vorherigen Quelle zurück. Deine Kurven bleiben gespeichert. Die Quellenauswahl links bietet auch **Aus**, eigene Dateien und für die üblichen Lichess-Ereignisse die verfügbaren Soundpacks.
- **Klang übernehmen** kopiert den Drehton oder einen schon bearbeiteten Ereignisklang. Die Kopie hat zunächst eine feste Dauer und lässt sich unabhängig bearbeiten.
- **Mit Glanz** übernimmt die Dauer der Aufhellung. Beim Hover gilt dieselbe Wartezeit wie beim Glanz. Der Klang erklingt einmal pro Figur, auch wenn sie allein steht oder die Animationen ausgeschaltet sind. **Zugzeit** übernimmt die eingestellte Grunddauer der Zuganimation mit mindestens 80 ms.
- **Zug · Figur absetzen** und **Schlag** sind getrennt belegbar. Die Rochade übernimmt zunächst den Zugklang. Umwandlung und Einsetzen aus der Reserve haben eigene Klänge. Eigene Belegungen für diese Sonderzüge greifen, wenn die Zugnotation vorliegt. Schach und Matt können zusätzlich erklingen.
- Für die Rechtsklick-Vorschau kannst du eigene Klänge zum Ein- und Ausschalten, Setzen, Schlagen und Speichern oder Laden von Snapshots wählen. Die Vorschauklänge sind im Standardprofil aktiv.
- **Zugablauf · Vor- und Rücklauf** begleitet Snapshot-Wechsel, den Rücklauf beim Schließen und die schnellen Zugfolgen im Self Play und bei Rätseln. Wähle **Klang**, um die Klangkurve zu bearbeiten. Mit **Ganze Dauer** läuft die Klangkurve einmal über die gesamte Zugfolge, bei einem Astwechsel über beide Richtungen. Eine eigene Audiodatei wiederholt sich bei Bedarf. Ohne Kopplung startet der Klang einmal in seiner eigenen Länge. Unter **Zugzeiten** hörst du den Klang mit den eingestellten Zeiten.
- **Loop** verbindet Anfang und Ende jeder Kurve. Beim Einschalten übernimmt der letzte Punkt den Wert des ersten. Du kannst beide gemeinsam von jeder Seite aus ändern. Der Dauerregler bestimmt die Länge einer Schleife. Sie wiederholt sich bis zum letzten Zug und darf auch mitten im Durchlauf enden. Die Hörprobe dauert eine Sekunde oder mindestens zwei Schleifen.
- **Einblenden · Attack** und **Ausblenden · Release** gelten für die gesamte Zugfolge, auch bei einer eigenen Audiodatei. Die Zeiten sind unabhängig von der Klangvorlage. Passen beide zusammen nicht in einen kurzen Ablauf, verkürzen sie sich proportional.

Bei einem Tab- oder Fensterwechsel verstummen die Brettklänge. Beim Zurückkehren werden verpasste Züge nicht nachträglich abgespielt. Die Signale des Aufgaben- und Session-Timers bleiben aktiv.

Auf dem Brett gelten die Lichess-Lautstärke und die Stummschaltung für die erzeugten Klänge. Falls der Browser die Audioausgabe beim ersten Hover sperrt, klicke einmal auf die Seite. Die Erweiterung bleibt bei laufenden eigenen Onlinepartien wie bisher auf die Brettgestaltung beschränkt.

## Zufall im Klangmodul

Wähle unter **Sounds** ein Ereignis wie **Hover · Figurenglanz** und öffne **Klang**. Für Pegel, Hochpass, Tiefpass, Tonhöhe, Panorama und Tonanteil gibt es jeweils einen **Zufall**-Regler. Bei 0 % bleibt die Spur unverändert. Das orange Band zeigt die Grenzen um die grüne Grundkurve. Die Stärke variiert für jede Spur unabhängig. Für häufige Brettklänge werden drei bis acht Varianten vorbereitet. Das Klangmodul wählt bei jeder Auslösung zufällig eine andere aus.

Als Einstieg für Hover eignen sich bei **Tonhöhe** etwa ±1,2 Halbtöne (HT) und bei **Hochpass** 5 %. Über **Verlauf** bearbeitest du die orange Kurve im selben Diagramm. Setze zum Beispiel den ersten Punkt auf 100 % und den letzten auf 0 %. Dann variiert der Anschlag, während der Klang immer zum selben Ziel zurückkehrt. **Grundkurve** wechselt zurück. Bei Loops bleibt die gewählte Variante über alle Wiederholungen eines Durchlaufs gleich.

## Gemeinsamer Hall

Unter **Sounds → Gemeinsamer Hall** spielt **Probehören** die Klangvorlagen für Auswahl, Schlag und Drehung kurz hintereinander. Schalte **Hall aktiv** zum Vergleichen aus und wieder ein. Die vier Vorlagen **Studio**, **Kammer**, **Saal** und **Wolke** reichen vom kurzen Raum bis zum langen Ausklang. Das Standardprofil verwendet 25 % Hallanteil und 2,06 Sekunden Nachhallzeit.

- **Hallanteil** regelt die Mischung aus direktem und verhalltem Signal.
- **Nachhallzeit** legt fest, in welcher Zeit der Hall um etwa 60 dB abklingt.
- **Vorverzögerung** lässt vor den ersten Reflexionen Platz für den Anschlag. Das Direktsignal bleibt unverzögert.
- **Dämpfung** nimmt hohe Frequenzen aus dem Hall.

Die Grafik zeigt die berechnete Stereo-Impulsantwort. Die goldene Linie markiert das Direktsignal. Die grünen Flächen darüber und darunter zeigen die Pegelspitzen des linken und rechten Kanals auf einer logarithmischen Skala. Die Zeitachse passt sich an den Raum an.

Die Brettklänge, eigenen Dateien, Soundpacks und regulären Lichess-Samples teilen sich auf der Seite einen Hall. Popup und seitenübergreifende Benachrichtigungen nutzen dieselben Einstellungen in ihrer eigenen Audioausgabe. Der Hall klingt nach dem Ende einzelner Stimmen weiter. Bis zu 32 Stimmen des Klangmoduls können gleichzeitig spielen. In Self Play startet ein zugewiesener Zugklang mit der angezeigten Stellung, auch wenn der Spielstand noch gespeichert wird.

## Drehton für Rätsel und Self Play

Im Popup unter **Brettdrehung → Klang** oder **Sounds → Drehton bearbeiten** öffnest du den Synthesizer. **Abspielen** zeigt das Brett mit Ton. **Mit Drehung** übernimmt die Dauer einschließlich Nachwippen. Nach einem Partieende setzt der Ton erst beim Eindrehen ein. Ohne Kopplung kannst du 80 bis 3000 ms einstellen.

Vorschau und Spiel verwenden dieselben Klangkurven und dasselbe Rauschmuster. Der Drehton wird vorab berechnet. Sobald beide Brettseiten bereit sind, stimmt die Erweiterung den Start auf die Audioausgabe und den gemessenen Bildtakt ab. Deine gespeicherten Punkte bleiben dabei unverändert.

Alle acht Vorlagen behalten ihre eigenen Kurven und Klangquellen. Neben **Luftzug**, **Glitzer** und **Glocke** stehen **Schimmer**, **Holz**, **Schlag**, **Klick** und **Doppeltipp** zur Wahl. **Vorlage** setzt den gewählten Klang zurück. **Tonanteil** mischt Rauschen (0 %) und Ton (100 %). Für einen breiten Luftzug ziehst du zum Beispiel den Hochpass in der Mitte nach unten und an beiden Enden nach oben.

Wähle eine Spur und klicke in die Kurve, um Punkte einzufügen. Verschiebe sie mit der Maus oder den Pfeiltasten. **Bild auf/ab** wählt den nächsten oder vorherigen Punkt. Die Zahlenfelder ändern Zeitpunkt und Wert direkt. **Weich/Linear** schaltet die Interpolation der Spur um. Rechtsklick oder **Entf** entfernt einen inneren Punkt.

## Rechtsklick-Vorschau

**AltGr** schaltet die dauerhafte Vorschau ein und aus. **P** wechselt zwischen Zugvorschau und Wegeanalyse.

Im eigenen Zen-Modus führt das Haus oben links in allen Spielmodi direkt zur Lichess-Startseite.

Bei Lichess-Rätseln findest du rechts eine Glühbirne für **Hinweis anzeigen** und ein Häkchen für **Lösung anzeigen**. Beide werden mit den entsprechenden Lichess-Buttons freigeschaltet. Die Glühbirne schaltet den Hinweis auch wieder aus. Die Lösung beendet den Lösungsversuch.

Der Regler **Vorschau: Vorausahnung** gilt für den normalen Hover und die Zugvorschau nach einem Klick. Bei **0 %** gleitet die Figur von Feld zu Feld. Höhere Werte lassen sie bei gleichmäßiger Bewegung früher in Richtung des nächsten Zielfelds gleiten. Beim Abbremsen oder Wenden nimmt die Vorausahnung ab.

Bei aktiver Vorausahnung fängt ein schmaler Bereich an der Feldgrenze kleine Handbewegungen ab. Die Vorschau wechselt dort erst, wenn der Zeiger etwa 4 % einer Feldbreite ins nächste Feld gewandert ist. Für einen Klick oder das Ablegen zählt immer das Feld direkt unter dem Zeiger. Beim Ziehen mit gedrückter Maustaste folgt die Figur der Maus unmittelbar.

Jeder Halbzug erhält auf seinem Zielfeld eine fortlaufende Nummer über beide Farben hinweg. Bei mehreren Besuchen desselben Felds bleiben die einzelnen Nummern sichtbar. Unter **Pfeile → Größe der Zugnummern** stellst du die Zahlen in Vorschau und Wegeanalyse von 60 bis 150 % ein. Mit **Zuglinien in der Vorschau** blendest du die Linien unabhängig von den Zahlen aus. **Hintergrund der Vorschau färben** verlegt die Tönung vom Brett auf seine Umgebung. Farbe und Deckkraft bleiben für beide Ansichten getrennt gespeichert.

Tippe **Strg** allein an oder klicke auf **+**, um die angezeigte Stellung samt Zugfolge und Zugfarbe als Minibrett zu speichern. Gespeichert wird beim Loslassen von Strg. So bleiben Tastenkombinationen und AltGr frei. Das geht auch beim Betrachten eines Snapshots oder beim Ausprobieren eines Zielfelds nach dem ersten Klick. Die laufende Variante bleibt dabei erhalten.

Mit **AltGr** oder dem Augensymbol schließt du die dauerhafte Vorschau ohne Rückfrage. Öffnest du sie am selben Zug der Partie wieder, erscheint der gespeicherte Baum. Zugvorschau und Wegeanalyse haben jeweils eigene Bäume. Die Erweiterung speichert die Zugfolgen im Sitzungsspeicher für diesen Tab. Sie überstehen ein Neuladen der Seite. Am Partieende werden alle Snapshots dieser Partie gelöscht. Beim Schließen des Tabs werden die übrigen Snapshots des Tabs entfernt.

Im eigenen Zen-Modus gleitet das Brett nach rechts, sobald du die Vorschau mit **AltGr** einschaltest oder mit **Alt** oder der **rechten Maustaste** den ersten gültigen Vorschauzug absetzt. Beim Schließen gleitet es zurück. Unter **Pfeile → Zen · Brett nach rechts** stellst du den Versatz ein. **0 %** lässt das Brett mittig, **100 %** nutzt den verfügbaren Weg bis zum rechten Seitenabstand. Voreingestellt sind **30 %**.

Unter **Pfeile → Zen · Brettbewegung** kannst du die **Gleitdauer** und die Bézier-Kurve für beide Richtungen unabhängig von den Figuren einstellen. Die Griffe lassen sich mit der Maus oder den Pfeiltasten bewegen. Ein Klick auf das Minibrett spielt beide Richtungen vor. **Standardkurve** setzt die Griffe zurück. Die Gleitdauer beträgt anfangs 360 ms. Bei eingeschalteter Hintergrundfärbung regelt **Zen · Hintergrund ein- und ausblenden** die Dauer je Richtung, anfangs 500 ms. Beide Zeitregler schalten bei 0 ms den jeweiligen Übergang aus.

Links steht die runde **Basis** mit dem gebogenen Pfeil oben in der Mitte. Von dort verzweigen sich die Varianten nach unten. Der aktive Ast richtet sich senkrecht unter der Basis aus. Mit **←** und **→** gehst du die Züge einzeln durch. Zwischen zwei gespeicherten Stellungen zeigt ein Punkt auf der Verbindung, wie weit du auf diesem Zugweg bist. Die schmalen grauen Scrollgriffe werden beim Überfahren breiter. Du kannst sie ziehen, ohne die Stellung zu wechseln. Beim Auswählen eines Snapshots zentriert sich sein Ast wieder. **+** sitzt auf halber Höhe direkt links neben dem Brett. Bei wenig Platz und außerhalb des Zen-Modus stehen Fortsetzungen neben ihrem Ausgangssnapshot und weitere Varianten darunter. Die dezente weiße Umrandung markiert die letzte gespeicherte Stellung auf deinem aktuellen Zugweg oder die Basis.

Beim Wechsel zwischen Minibrettern ziehen die Figuren bis zum letzten gemeinsamen Halbzug zurück und spielen dann den anderen Ast vor. Die farbige Umrandung folgt dem Zugweg. Verlässt du den Baum oder bewegst die Maus auf **+**, spielen die Figuren auf demselben Weg zu deiner aktuellen Stellung zurück. Ein Klick übernimmt die gewählte Stellung.

Unter **Zugzeiten → Snapshot-Tempo** stellst du die Geschwindigkeit von 0,25× bis 4× ein. Die maximale Zeit gilt für den gesamten Weg. Bei raschen Mausbewegungen kürzt die Vorschau den Ablauf ab und berücksichtigt nur das neueste Ziel.

Unter **Pfeile** oder in den Optionen unter **Zugmarkierungen** stellst du die **Breite der Snapshot-Bretter** und den **Snapshot-Zoom bei Hover** ein. Größere Bäume verkleinern sich automatisch. Wenn der Platz bei der Mindestgröße knapp wird, kannst du im Baum scrollen. Bei 1× bleibt die Größe beim Überfahren gleich.

Gehst du mit **←** zu einem früheren Zug zurück und speicherst dort einen Snapshot, wird er vor den bereits gespeicherten Fortsetzungen desselben Zugwegs eingefügt. Ein **Rechtsklick** löscht einen Snapshot. Seine Fortsetzungen bleiben erhalten.

Ein Klick auf **Basis** bringt dich zur Ausgangsstellung der Vorschau zurück. Alle Snapshots bleiben dabei erhalten.

## Installation

`npm install` und `npm run build` erstellen die Plugin-Bundles. Danach die entpackte Erweiterung neu laden und die Lichess-Startseite aktualisieren. Die Engine läuft lokal mit klassischer Bewertung. Die spielbaren Regeln der Engine stehen in `deploymentchess.ini`. Der Client prüft dieselben Regeln in `deployment-chess.mjs`.

Der Build kopiert die unveränderte WASM-Ausgabe von `fairy-stockfish-nnue.wasm@1.1.12` samt GPL-3.0-Lizenz und Autorenliste nach `dist/fairy-stockfish/`. [Fairy-Stockfish-WASM-Quellcode und Buildanleitung](https://github.com/fairy-stockfish/fairy-stockfish.wasm/tree/1.1.12)

Gezielte Tests laufen mit `node --test deployment-chess.test.mjs self-play.test.mjs`.

Mit `node scripts/check-settings.cjs lichess-figurensets-einstellungen.json` prüfst du beide Einstellungsseiten, Export und Zurücksetzen in einem temporären Chrome-Profil. Ohne Dateinamen entfällt der Abgleich mit der ursprünglichen JSON-Datei.

Die Klangtests laufen mit `node --test event-sounds.test.mjs flip-sound.test.mjs sound-reverb.test.mjs`. Für den optionalen Browsertest lädt `node scripts/check-event-sounds.cjs` die Erweiterung in einem temporären Chromium-Profil. Der Test verwendet ein lokales Testbrett, prüft die Speicherung im Popup und rendert alle acht Vorlagen sowie die Hallantwort mit Web Audio. Außerdem löst er sechs überlappende Stimmen aus und prüft das Abspielen eigener Dateien. `CHROME_PATH` und `PLAYWRIGHT_CORE` funktionieren wie beim folgenden Leistungstest.

Mit `node scripts/sound-performance.cjs 0edf55f` vergleichst du den früheren Stand mit deinem Arbeitsverzeichnis. Ohne Commit-Angabe misst das Skript nur die aktuelle Engine. Es gibt Median und 95. Perzentil in Mikrosekunden je Folge aus Auswahl, Schlag und Drehung aus. Gemessen wird die synchrone Arbeit beim Start der Klänge im Browser. Vorberechnung, späteres Auffüllen der Abspielquellen, laufende Audioverarbeitung und Gerätelatenz liegen außerhalb dieses Messfensters. Die Messung umfasst eine einzelne Folge, acht direkt aufeinanderfolgende Wiederholungen, Kurven mit 24 Punkten pro Spur und die erste Folge nach zehn Countdown-Klängen.

## Figurenanimation und Speicher prüfen

`node scripts/animation-performance.cjs d9c31a3 --repeat` startet pro Version einen eigenen lokalen Chrome mit einer Analysestellung, 32 Figuren und 120 Einträgen. Der Test misst die Ruhephase, die Zugvorschau per Maus, das Ziehen und normale Züge. Der zweite Durchlauf zeigt das Verhalten nach der ersten Benutzung. Über `FRAMES` lässt sich die Zahl der Bilder pro Abschnitt festlegen, über `PIECE_SET` das Figurenset. Für Chrome und Playwright gelten die Pfade aus dem Abschnitt zur Zugvorschau.

- `TaskDuration` misst die mittlere Arbeit des Browser-Hauptthreads pro Bild in Millisekunden. `p95Frame` und `worst` messen Abstände zwischen Animationsbildern. `insertedNodes` zählt Einfügungen ins Brett, auch wenn ein Element erneut eingefügt wird.
- Beim Brettwechsel unterbricht der Test 68 laufende Züge. Nach 4, 36 und 68 Wechseln prüft er mit schwachen Referenzen und der Speicherbereinigung in Chrome, ob entfernte Bretter noch erreichbar sind.
- `--profile` erfasst zusätzlich ein CPU-Profil. `--visual` vergleicht zehn ruhende Ansichten in beiden Ausrichtungen mit einer Toleranz von einer Farbstufe pro Kanal für die Kantenglättung. `--outlines` vergleicht Ladezeit und exakte Konturwerte aller neun Figurensets.

Die Konturen unter `dist/figure-radii/` sind vorberechnete Daten. Nach Änderungen an den Figuren-SVGs erzeugt `npm run build:radii` die Tabellen mit lokalem Chrome neu. `node --test figure-radii.test.js` prüft, ob sie zu den aktuellen Quelldateien passen. Der normale Build nutzt die mitgelieferten Tabellen.

## Start der Brettdrehung prüfen

Nach `npm run build` vergleicht `node scripts/flip-performance.cjs d9c31a3` den früheren Stand mit den aktuellen Bundles. Die Pfade für Chrome und Playwright sind wie bei der Zugvorschau einstellbar. Der lokale Test dreht ein Self-Play-Brett mit drei Halbzügen, abgeschrägten oder runden Ecken und fester oder wechselnder Größe. Er prüft die Sichtbarkeit beider Seiten und misst nach drei Aufwärmrunden jeweils 31 Starts.

Die Ausgabe zeigt den Median und das 95. Perzentil in Millisekunden. `withLayoutMs` schließt die Berechnung der Position und Größe des neuen Bretts ein. Die Vorbereitung während der Leerlaufzeit, Ton, Grafikprozessor und Bildschirm bleiben außerhalb der Messung.

## Laufzeit der Zugvorschau prüfen

`node scripts/preview-performance.cjs d940d5e` vergleicht den Stand vor der Optimierung mit dem Arbeitsverzeichnis. Ohne Git-Revision misst das Skript nur das Arbeitsverzeichnis. Es benötigt Chrome und das optionale Node-Modul `playwright-core`. Über `CHROME_PATH` und `PLAYWRIGHT_CORE` lassen sich eine vorhandene Browserdatei und ein vorhandener Modulordner angeben.

Der lokale Test lädt die beim Seitenstart aktiven Skripte und Styles aus dem Manifest in eine gemeinsame Testseite mit simuliertem Erweiterungsspeicher. Er schaltet AltGr ein, wählt e2 aus und prüft die Vorschau auf e4. Er vergleicht kurze und lange Analyselisten, eine Liste ohne aktuelle Analysestellung und ein nachgebildetes Self-Play-Brett. Pro Fall folgen auf vier Aufwärmrunden 31 Messungen. `ROUNDS` ändert die Anzahl.

Die Ausgabe nennt je Messgröße den Median und das 95. Perzentil in Millisekunden. `lock` bezeichnet AltGr und `select` die erste Figurenauswahl. `Sync` misst die direkte Ereignisverarbeitung. `Layout` schließt DOM-Beobachter und Layoutberechnung ein. `FrameTask` reicht bis zur anschließenden Browser-Aufgabe und nähert die Arbeit am ersten Bild an. Die tatsächliche Verzögerung von Tastatur und Bildschirm erfasst der Test nicht.

Lokaler Vergleich mit `d940d5e` in Chrome unter Windows am 31.12.2026, jeweils vorher → nachher in ms (Median aus 31 Durchläufen).

| Testseite | AltGr direkt | AltGr mit Layout | AltGr bis Folgeaufgabe | Figur direkt | Figur mit Layout | Figur bis Folgeaufgabe |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Analyse, 80 Einträge | 1,415 → 0,115 | 1,760 → 0,370 | 2,350 → 1,025 | 9,485 → 1,475 | 10,545 → 3,605 | 12,390 → 5,485 |
| Analyse, 600 Einträge | 1,530 → 0,115 | 1,985 → 0,400 | 2,605 → 1,095 | 16,020 → 1,490 | 17,365 → 3,590 | 19,430 → 5,465 |
| 600 Einträge ohne aktuelle Analysestellung | 1,545 → 0,140 | 2,025 → 0,455 | 2,630 → 1,230 | 16,055 → 2,555 | 17,350 → 4,845 | 19,290 → 6,620 |
| Self Play | 1,850 → 0,105 | 2,200 → 0,375 | 2,800 → 0,940 | 10,355 → 1,425 | 11,555 → 3,985 | 13,510 → 5,775 |

### Abstand zur Maus messen

`node scripts/preview-performance.cjs 2a8a7f2 --hover` vergleicht den normalen Hover, die Zugvorschau nach einem Klick und das freie Ziehen in Analyse und Self Play. Auf dem 640 Pixel breiten Brett bewegt sich der Mauszeiger in 700 ms von a4 nach h4 und dann genauso schnell zurück. Nach einer Aufwärmrunde folgen drei Messrunden.

`pxMedianP95` gibt den Median und das 95. Perzentil des horizontalen Abstands zwischen Mauszeiger und Turmmitte in CSS-Pixeln an. Der Test liest die Position im ersten Browserframe nach jeder simulierten Mausbewegung aus. Die Messung erfasst weder die Eingabelatenz der Maus noch die Ausgabe auf dem Monitor.
