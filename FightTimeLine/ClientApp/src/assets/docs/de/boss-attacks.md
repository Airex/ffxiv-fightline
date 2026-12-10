# Boss-Angriffe und Phasen

## Einen Angriff hinzufügen und bearbeiten

Doppelklicke auf eine leere Stelle der Boss-Zeile, um einen Angriff hinzuzufügen, oder doppelklicke auf einen vorhandenen Angriff, um ihn zu bearbeiten. **+ Angriff** oben fügt einen Angriff 10 Sekunden nach dem letzten hinzu und wählt ihn aus. Solange der Plan keine Angriffe hat, sagt die Boss-Zeile, wie du den ersten hinzufügst. Der Reiter **Angriff** des Dialogs enthält (der Cursor steht im Namen):

| Feld | Bedeutung |
| --- | --- |
| **Angriffsname** | Wird auf der Zeitleiste angezeigt. Angriffe mit demselben Namen werden unter *Ähnliche* aufgelistet. |
| **Schadensart** | *Physisch*, *Magisch* oder *Elementlos*. Mitigation, die nur gegen eine Art wirkt, wird nur für diese Art angerechnet. |
| **Trifft** | Wen der Angriff trifft. **Ganze Gruppe**: Alle erleiden den vollen Schaden. **Gezielt**: Jeder gewählte Spieler erleidet den vollen Schaden. **Sammeln**: Die gewählten Spieler teilen sich den Schaden zu gleichen Teilen. Wähle Spieler oder Gruppen: **Ziel des Bosses** (der Tank, den der Boss beim Treffer anvisiert, *Herausforderung* eingeschlossen), **Tanks**, **Heiler** und **DPS**. Eine Boss-Vorlage behält die Gruppen, aber nicht die Spieler, die zum Plan gehören. Ein Angriff ohne gewählte Spieler trifft niemanden und erscheint bei den Warnungen (rote ⚠-Schaltfläche), ebenso ein Angriff auf das Ziel des Bosses, wenn der Boss keines hat. |
| **Boss nicht anvisierbar** | Setze den Haken bei einem Angriff, den der Boss einsetzt, während er nicht anvisiert werden kann, etwa in einer Zwischenphase. Reflexion, Zermürben, Stumpfsinn und Zerlegen wirken dann nicht dagegen, und ein Einsatz dafür wird als Warnung gemeldet. |
| **Zeit** | `mm:ss` ab dem Pull; `m:ss` oder eine Zahl von Sekunden geht auch. Drehe das Mausrad über dem Feld, um sie um 1 Sekunde zu ändern. Halte **Shift** gedrückt, um sie um 10 Sekunden zu ändern, oder **Ctrl**, um sie um 1 Minute zu ändern. |
| **Farbe** | Färbt den Angriff auf der Zeitleiste und in Tabellen. Der durchgestrichene Kreis nimmt die Farbe weg. |
| **Tags** | Begriffe, nach denen du filtern kannst. Gib beliebige Tags ein. Wen der Angriff trifft, legst du unter **Trifft** fest. In Plänen von vor **Trifft** bestimmen die Tags **Tank Buster**, **Share Damage** und **AoE** das weiterhin, bis du **Trifft** änderst, und sie werden für ältere Versionen der Seite passend gehalten. |
| **Angriffsquelle** | Welcher Gegner ihn einsetzt, bei Kämpfen mit mehreren Gegnern. |
| **Roher Schaden** | Schaden vor Mitigation. Nötig für Todeswarnungen und HP-Werte. Gib ihn als `120000`, `120.000`, `300k` oder `1,5k` ein. |
| **Beschreibung** | Notizen für deine Party, angezeigt in der Seitenleiste und in Tabellen. |

- **Hinzufügen** (bei einem neuen Angriff) oder **Speichern** speichert diesen Angriff. **Enter** in einem Feld tut dasselbe. Speicherst du einen Angriff, ohne ihn zu ändern, entsteht kein Schritt zum Rückgängigmachen.
- **In allen speichern** speichert die Änderungen für **jeden Angriff mit demselben Namen**; jeder behält seine eigene Zeit. Das ist praktisch, um Schaden oder Tags einer Mechanik festzulegen, die sich wiederholt. Der Knopf erscheint, wenn der Plan mehr als einen Angriff mit diesem Namen hat, und nennt ihre Anzahl.
- Ein leerer Name oder eine Zeit, die nicht `mm:ss` ist, wird rot markiert, und der Angriff wird nicht gespeichert.

Die Reiter **FFLogs-Sync** und **Phasen** sind für [Boss-Vorlagen](#templates) gedacht und werden dort erklärt.

## Der Angriff in der Seitenleiste

Klicke auf einen Angriff, um Folgendes zu sehen:

- seine Zeit, Art, Tags, Quelle, rohen Schaden und Beschreibung, mit einer ✎-Schaltfläche zum Bearbeiten;
- **Anheften** (die Schaltfläche mit der Stecknadel, nur bei importierten Angriffen): Ein aus FFLogs importierter Angriff stammt entweder aus den Casts des Bosses oder aus dem Schaden, den deine Party erlitten hat, und der Filter zeigt nur eins von beiden (siehe [Optionen für Filter und Ansicht](#view-filter)). Ein angehefteter Angriff wird immer angezeigt, egal was du wählst;
- **Kopieren**: kopiert den Angriff und schaltet das Werkzeug *Kopieren & Einfügen* ein. Doppelklicke auf die Boss-Zeile, um ihn zu diesem Zeitpunkt einzufügen, und klicke dann auf **Fertig**.
- die Mitigation für diesen Angriff, erklärt unter [Mitigation prüfen](#mitigation);
- **Ähnliche**: jeder Angriff mit demselben Namen. Klicke auf eine Zeit, um dorthin zu springen, oder auf **Alle auswählen**, um alle davon auszuwählen.
- **FFLogs-Daten**: der tatsächliche Schaden, den jeder Spieler erlitten hat, bei importierten Kämpfen.

## Mehrere Angriffe gleichzeitig

Wähle mehrere Angriffe mit **Ctrl**+Klick aus oder mit *Alle auswählen* unter *Ähnliche*. Die Seitenleiste zeigt dann:

- **Abstand**: die Zeit vom ersten bis zum letzten ausgewählten Angriff. Wähle zwei aus, um den Abstand zwischen ihnen zu messen;
- **Kopieren** und **Entfernen** für alle;
- **Farbe festlegen**: Klicke auf eine Farbe, um alle auf einmal zu färben, oder auf den durchgestrichenen Kreis, um ihnen die Farbe zu nehmen;
- **Auswahl**: die ausgewählten Angriffe in zeitlicher Reihenfolge. Klicke auf einen, um nur ihn auszuwählen.

Um eine ganze Abfolge zu duplizieren, wähle sie aus, klicke auf **Kopieren** und doppelklicke auf die Boss-Zeile, wo die Kopie beginnen soll. Die Angriffe behalten ihre Abstände.

## Phasen

Phasen markieren Teile des Kampfes, etwa Downtime, Zwischenphasen oder Adds. Sie erscheinen als farbige Bänder auf der Boss-Zeile.

1. Wähle **Werkzeuge → Phasen**.
2. Doppelklicke auf die Boss-Zeile, wo die Phase beginnt, und dann, wo sie endet. Die obere Leiste sagt, worauf von beiden sie wartet.
3. Klicke in der oberen Leiste auf **Fertig** oder drücke **Esc**, um abzuschließen.

Klicke auf eine Phase, um ihr einen **Kommentar** (ihren Namen: drücke **Enter** oder klicke auf **Speichern**) und eine **Farbe** zu geben oder sie mit **Entfernen** zu löschen. **+** nach den Farben wählt eine beliebige andere Farbe. Wenn sich Phasen überlappen, listet ein Klick an dieser Stelle alle auf: Wähle eine davon. Schalte **Ansicht → Phasen im Partybereich** ein, um die Bänder auch hinter den Zeilen deiner Party zu sehen.
