const leela = "https://lczero.org/play/networks/legacy/";
const gyal = "https://github.com/dkappe/leela-chess-weights/wiki/Bad-Gyal";

export const opponentInfo = {
  maia: {
    title: "Maia 3",
    training: "Lernt aus menschlichen Blitzpartien auf Lichess und sagt typische Züge für die Spielstärke beider Seiten voraus.",
    technique: "Chessformer mit 23 Millionen Parametern. Die Stilregler beeinflussen, welche legalen Zugvorschläge die Erweiterung bevorzugt.",
    source: "https://github.com/CSSLab/maia3",
  },
  nova: {
    title: "NovaChess",
    training: "Trainiert auf Lichess-Rapidpartien aus sechs Spielstärkebereichen. Ziel sind Züge, die Menschen in der jeweiligen Spielstärke wählen.",
    technique: "Ein Transformer erzeugt Zugwahrscheinlichkeiten aus der aktuellen Stellung, der Zielstärke und den Reglern für Eröffnungsstil und Angriffslust.",
    source: "https://huggingface.co/novachess/novachess-engine",
  },
  "11258-96x8-se": {
    training: "Eine kleinere Version lernt, die Zugbewertungen des größeren Leela-Netzes 11258 aus dem T10-Lauf nachzuahmen.",
    technique: "Faltungsnetz mit 8 Blöcken und 96 Filtern. Jeder Block kann seine Merkmalskanäle unterschiedlich stark gewichten.",
    source: "https://github.com/dkappe/leela-chess-weights/wiki/Distilled-Networks",
  },
  "evilgyal-6": {
    training: "Die Gyal-Reihe verbindet menschliche Lichess-Partien mit Engine-Bewertungen. Diese Variante gewichtet menschliches Blitzspiel stärker und spielt gern Gambits.",
    technique: "Kompaktes Leela-Faltungsnetz mit 5 Blöcken und 48 Filtern.",
    source: gyal,
  },
  "mean-girl-8": {
    training: "Der Autor nennt rund fünf Millionen Trainingspartien. Das Modell ist für ungewöhnliche Angriffe und Opfer bekannt.",
    technique: "Kleines Leela-Faltungsnetz. Der Autor dokumentiert 4 Blöcke mit 32 Filtern.",
    source: "https://github.com/dkappe/leela-chess-weights/wiki/Mean-Girl%3A--the-most-fun-leela-style-net",
  },
  "tiny-gyal": {
    training: "Für die kleine Gyal-Variante dienten menschliche Lichess-Partien als Trainingsgrundlage. Sie eignet sich mit ihren häufigeren Fehlern für den Einstieg.",
    technique: "Leela-Faltungsnetz mit nur 2 Blöcken und 16 Filtern.",
    source: gyal,
  },
  "t70-703810": {
    training: "Letzter Stand der T70-Reihe von Leela Chess Zero. Die Trainingspartien entstanden durch Selbstspiel.",
    technique: "Faltungsnetz mit 10 Blöcken und 128 Filtern. Es gibt unter anderem eine Rangfolge für die möglichen Züge aus.",
    source: leela,
  },
  t42850: {
    training: "Letzter Stand des T40-Trainingslaufs von Leela Chess Zero. Gelernt wurde aus Partien gegen eigene Netzversionen.",
    technique: "Großes Faltungsnetz mit 20 Blöcken und 256 Filtern. Der STS-Wert im Menü stammt aus einem Stellungstest.",
    source: leela,
  },
  "t71-frc": {
    training: "Leela Chess Zero trainierte dieses Netz von Grund auf mit Chess960-Selbstspiel aus variierenden Startstellungen.",
    technique: "Faltungsnetz mit 19 Blöcken und 256 Filtern. Die Eingabe kodiert die Felder der Türme, mit denen noch rochiert werden darf.",
    source: leela,
  },
};
