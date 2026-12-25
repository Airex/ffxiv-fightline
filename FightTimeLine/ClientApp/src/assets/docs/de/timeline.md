# Arbeiten mit der Zeitleiste

Der Plan hat zwei Teile, die immer gemeinsam scrollen: die **Boss-Zeile** oben und den **Partybereich** darunter. Ziehe die Trennlinie zwischen ihnen, um einem der beiden mehr Platz zu geben.

## Navigieren

| Mach das | Um |
| --- | --- |
| Mausrad | in der Zeit vor- und zurückzugehen |
| Linke Maustaste auf einer leeren Stelle gedrückt halten und ziehen | in der Zeit vor- und zurückzugehen |
| **Ctrl** + Mausrad | hinein- und herauszuzoomen (3 bis 30 Minuten auf dem Bildschirm) |
| Schaltfläche Aktualisieren (⟳, oben rechts) | die Zeitleiste neu zu zeichnen, wenn sie verschoben aussieht |

Die Zeit wird als `minutes:seconds` (Minuten:Sekunden) ab dem Pull angezeigt. Die Zeitleiste reicht von 30 Sekunden vor dem Pull bis 30 Minuten danach.

## Hinzufügen

| Doppelklick auf … | Um … |
| --- | --- |
| eine leere Stelle der **Boss-Zeile** | einen Boss-Angriff zu diesem Zeitpunkt hinzuzufügen |
| eine **Fähigkeitszeile** | diese Fähigkeit zu diesem Zeitpunkt einzusetzen |
| einen **Boss-Angriff** | den Angriff zu bearbeiten |
| die leere Zeile eines **Tank-Jobs** | diesen Tank zum ersten Ziel des Bosses zu machen |

## Auswählen

- Klicke auf ein Element, um es auszuwählen. Seine Details öffnen sich in der [Seitenleiste](#mitigation).
- Halte **Ctrl** gedrückt und klicke, um mehrere Elemente auszuwählen. Sind mehrere Angriffe oder Fähigkeiten ausgewählt, bietet die Seitenleiste Aktionen für alle gleichzeitig.
- Klicke links auf den Namen eines Jobs oder einer Fähigkeit, um die zugehörigen Optionen zu sehen.

Die Seitenleiste zeigt, was ausgewählt ist. Schließe sie mit **×** oder **Esc**, oder klicke auf eine leere Stelle der Zeitleiste. Ziehe ihren linken Rand, um sie breiter zu machen: Sie behält diese Breite. Klicke auf den Titel eines Abschnitts, etwa *Mitigation*, um ihn einzuklappen; er bleibt auch beim nächsten Element eingeklappt.

## Verschieben und entfernen

- **Ziehe** ein ausgewähltes Element, um seinen Zeitpunkt zu ändern. Sind mehrere ausgewählt, bewegen sie sich gemeinsam.
- Drücke **←** oder **→**, um die Auswahl um 1 Sekunde zu verschieben. Halte **Ctrl** gedrückt, um sie um 10 Sekunden zu verschieben. Halte die Taste gedrückt, um weiter zu verschieben.
- Eine Fähigkeit kann nicht auf einen Zeitpunkt verschoben werden, an dem sie noch im Recast ist. Die Verschiebung wird abgelehnt.
- **Ziehe das Ende des Effekts** einer Fähigkeit, die der Spieler früher beenden kann, etwa *Waffengang*, um festzulegen, nach wie vielen Sekunden er endet. Siehe [Mitigation prüfen](#mitigation).
- Drücke **Delete**, um die ausgewählten Elemente zu entfernen.
- **Ctrl+Z** macht rückgängig, **Ctrl+Y** stellt wieder her. Du kannst auch die Schaltflächen *Rückgängig* und *Wiederherstellen* verwenden. Sie betreffen nur deine eigenen Änderungen, nicht die von Personen, die mit dir bearbeiten.

## Zeilen anordnen

- Ziehe den Namen eines Jobs nach oben oder unten, um die Reihenfolge der Jobs zu ändern. Ziehe den Namen einer Fähigkeit, um die Fähigkeiten innerhalb ihres Jobs neu zu ordnen.
- Doppelklicke auf einen **Job-Namen**, um den Job auf weniger Zeilen zusammenzuklappen, und doppelklicke erneut, um ihn wieder aufzuklappen.
- Doppelklicke auf einen **Fähigkeitsnamen**, um diese Zeile auf die kompakte Ansicht umzuschalten.

## Werkzeuge

Das Panel **Werkzeuge** führt die Werkzeuge auf und sagt, wofür jedes da ist. Ein Werkzeug schaltet die Zeitleiste in einen besonderen Modus. Solange ein Werkzeug aktiv ist, stehen sein Name und der nächste Schritt anstelle der Schaltfläche **Werkzeuge** in der oberen Leiste. Klicke auf **Fertig** oder drücke **Esc**, um das Werkzeug auszuschalten.

- **Phasen.** Doppelklicke einmal auf die Boss-Zeile, wo eine Phase beginnt, und einmal, wo sie endet. Siehe [Boss-Angriffe und Phasen](#boss-attacks).
- **Kopieren & Einfügen.** Doppelklicke auf die Boss-Zeile, um kopierte Boss-Angriffe zu diesem Zeitpunkt einzufügen. Es lässt sich einschalten, sobald Boss-Angriffe kopiert sind.
- **Angriffspalette.** Zeigt die Angriffe des Plans in der Seitenleiste. Klicke dort einen an, um das Werkzeug **Stempeln** einzuschalten: Jeder Doppelklick auf die Boss-Zeile fügt diesen Angriff dann zu dieser Zeit hinzu. Siehe [Boss-Angriffe und Phasen](#boss-attacks). Eine Sequenz wird genauso platziert.
