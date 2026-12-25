# Boss-Angriffe und Phasen

## Einen Angriff hinzufügen und bearbeiten

Doppelklicke auf eine leere Stelle der Boss-Zeile, um einen Angriff hinzuzufügen, oder doppelklicke auf einen vorhandenen Angriff, um ihn zu bearbeiten. **+ Angriff** oben fügt einen Angriff 10 Sekunden nach dem letzten hinzu und wählt ihn aus. Solange der Plan keine Angriffe hat, sagt die Boss-Zeile, wie du den ersten hinzufügst.

Ein neuer Angriff beginnt in einem kleinen Feld, das sich dort öffnet, wo du geklickt hast, mit der Zeit dieser Stelle und dem Cursor im Namen:

- Das Feld listet die Angriffe auf, die der Plan schon hat, jeden einmal, mit Schadensart, wen er trifft, rohem Schaden und wie viele davon der Plan hat. Tippe ein paar Buchstaben, um die Liste einzugrenzen, wähle mit **↑** und **↓** und drücke **Enter** oder klicke auf den Angriff: Er wird zur neuen Zeit noch einmal hinzugefügt, mit seinen Tags, seiner Farbe und seiner Beschreibung. Sein roher Schaden ist der des letzten vor dieser Zeit.
- Angriffe mit demselben Namen, die sich in der Schadensart, darin, wen sie treffen, oder in ihrer Quelle unterscheiden, stehen getrennt in der Liste, damit du den richtigen hinzufügst.
- Zuerst steht der Angriff, der früher im Plan direkt auf den vorherigen Angriff folgte, markiert mit *nach …*. In einer Abfolge, die sich wiederholt, fügt **Enter** allein den nächsten Angriff hinzu.
- Ein Name, den der Plan noch nicht hat, steht als **Neuer Angriff** in der Liste: Lege Schadensart, wen er trifft, und rohen Schaden fest und drücke **Enter**. Auch ein Name, den der Plan hat, wird als neuer Angriff angeboten, für einen Angriff, der seinen Namen mit einem anderen teilt und sich von ihm unterscheidet.
- Die Sequenzen des Plans und die der angehakten Kataloge stehen nach den Angriffen in der Liste. Wähle eine, und die ganze Sequenz wird hinzugefügt, ihr erster Angriff zur Zeit des Feldes. Siehe *Angriffe wiederholen und Sequenzen* weiter unten.
- **Mehr…** (**Ctrl+Enter**) öffnet den Angriffsdialog mit dem, was das Feld bisher hat, für Tags, Farbe, Beschreibung und den Rest. Der Angriff wird hinzugefügt, wenn du ihn dort hinzufügst.
- **Esc** oder ein Klick neben das Feld schließt es und fügt nichts hinzu.

Das Bearbeiten eines Angriffs und **Mehr…** öffnen den Angriffsdialog. Sein Reiter **Angriff** enthält (der Cursor steht im Namen):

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

- Bei einem neuen Angriff listet **Angriffsname** die Angriffe des Plans auf wie das Feld. Wähle einen, oder tippe seinen Namen und klicke auf **Aus dem bei … ausfüllen**: Der Dialog übernimmt von ihm alles außer der Zeit. **Rückgängig** daneben gibt zurück, was der Dialog vorher hatte.
- **Hinzufügen** (bei einem neuen Angriff) oder **Speichern** speichert diesen Angriff. **Enter** in einem Feld tut dasselbe. Speicherst du einen Angriff, ohne ihn zu ändern, entsteht kein Schritt zum Rückgängigmachen.
- **In allen speichern** speichert die Änderungen für **jeden Angriff mit demselben Namen**; jeder behält seine eigene Zeit. Das ist praktisch, um Schaden oder Tags einer Mechanik festzulegen, die sich wiederholt. Der Knopf erscheint, wenn der Plan mehr als einen Angriff mit diesem Namen hat, und nennt ihre Anzahl.
- Ein leerer Name oder eine Zeit, die nicht `mm:ss` ist, wird rot markiert, und der Angriff wird nicht gespeichert.

Die Reiter **FFLogs-Sync** und **Phasen** sind für [Boss-Vorlagen](#templates) gedacht und werden dort erklärt.

## Der Angriff in der Seitenleiste

Klicke auf einen Angriff, um Folgendes zu sehen:

- seine Zeit, Art, Tags, Quelle, rohen Schaden und Beschreibung, mit einer ✎-Schaltfläche zum Bearbeiten;
- **Anheften** (die Schaltfläche mit der Stecknadel, nur bei importierten Angriffen): Ein aus FFLogs importierter Angriff stammt entweder aus den Casts des Bosses oder aus dem Schaden, den deine Party erlitten hat, und der Filter zeigt nur eins von beiden (siehe [Optionen für Filter und Ansicht](#view-filter)). Ein angehefteter Angriff wird immer angezeigt, egal was du wählst;
- **Kopieren**: kopiert den Angriff und schaltet das Werkzeug *Kopieren & Einfügen* ein. Doppelklicke auf die Boss-Zeile, um ihn zu diesem Zeitpunkt einzufügen, und klicke dann auf **Fertig**.
- **Wiederholen…**: fügt den Angriff später im Kampf erneut hinzu, mehrmals oder einmal. Siehe *Angriffe wiederholen und Sequenzen* weiter unten.
- die Mitigation für diesen Angriff, erklärt unter [Mitigation prüfen](#mitigation);
- **Ähnliche**: jeder Angriff mit demselben Namen. Klicke auf eine Zeit, um dorthin zu springen, oder auf **Alle auswählen**, um alle davon auszuwählen.
- **FFLogs-Daten**: der tatsächliche Schaden, den jeder Spieler erlitten hat, bei importierten Kämpfen.

## Mehrere Angriffe gleichzeitig

Wähle mehrere Angriffe mit **Ctrl**+Klick aus oder mit *Alle auswählen* unter *Ähnliche*. Die Seitenleiste zeigt dann:

- **Abstand**: die Zeit vom ersten bis zum letzten ausgewählten Angriff. Wähle zwei aus, um den Abstand zwischen ihnen zu messen;
- **Kopieren**, **Wiederholen…**, **Als Sequenz speichern…** und **Entfernen** für alle;
- **Farbe festlegen**: Klicke auf eine Farbe, um alle auf einmal zu färben, oder auf den durchgestrichenen Kreis, um ihnen die Farbe zu nehmen;
- **Auswahl**: die ausgewählten Angriffe in zeitlicher Reihenfolge. Klicke auf einen, um nur ihn auszuwählen.

Um eine Abfolge von Angriffen einmal zu kopieren, wähle sie aus, klicke auf **Kopieren** und doppelklicke auf die Boss-Zeile, wo die Kopie beginnen soll. Die Angriffe behalten ihre Abstände. Um sie mehrmals erneut hinzuzufügen oder unter einem Namen zu behalten, siehe den nächsten Abschnitt.

## Angriffe wiederholen und Sequenzen

**Wiederholen…**, in der Seitenleiste eines Angriffs oder mehrerer ausgewählter Angriffe, fügt sie später im Kampf erneut hinzu und behält ihre Abstände zueinander:

- **Mehrmals, in gleichen Abständen**: Gib die Zeit vom Beginn eines Durchgangs bis zum Beginn des nächsten an, als `1:10` oder `70`, und wie oft. Kam der erste Angriff im Plan schon einmal vor, wird der Abstand zwischen diesen beiden vorgeschlagen.
- **Einmal, zu einer Zeit**: Gib die Zeit des ersten Angriffs an.

Bevor du auf **Wiederholen** klickst, sagt der Dialog, wie viele Angriffe er hinzufügt und wann jeder Durchgang beginnt. Ein Angriff, den der Plan in dieser Sekunde schon hat, wird nicht noch einmal hinzugefügt, und nach 59:59 kommt nichts hinzu. Die Kopien sind danach ausgewählt und lassen sich in einem Schritt rückgängig machen. Sie übernehmen Schadensart, wen der Angriff trifft, rohen Schaden, Tags, Farbe und Beschreibung, nicht seine FFLogs-Sync-Regel.

Eine **Sequenz** ist eine benannte Abfolge von Angriffen mit ihren Abständen, für einen Teil des Kampfes, der wiederkommt: Limit Cut, eine Add-Phase.

- Wähle die Angriffe aus und klicke in der Seitenleiste auf **Als Sequenz speichern…**. Gib ihr einen Namen und klicke auf **Speichern**. Die Angriffe selbst bleiben, wie sie sind.
- Eine Sequenz wird mit dem Plan gespeichert: Jeder, der den Plan öffnet, hat sie. Ein Plan hat jeden Namen einmal: Speichern unter einem vergebenen Namen ersetzt diese Sequenz, und der Dialog sagt das.
- Um sie zu platzieren, klicke sie unter **Sequenzen** in der Angriffspalette oder ihren Chip an und doppelklicke dann auf die Boss-Zeile: Die ganze Sequenz wird mit ihrem ersten Angriff dort hinzugefügt, als ein Schritt zum Rückgängigmachen. Auch das kleine Feld zum Hinzufügen listet Sequenzen auf.
- **⋯** in ihrer Zeile der Palette oder ein Rechtsklick auf ihren Chip bietet **Ändern…** und **Löschen**. **Ändern…** öffnet die Sequenz: Benenne sie um, tippe eine andere Zeit für einen Angriff (Zeiten zählen ab dem ersten Angriff), ändere einen Angriff mit **✎**, nimm einen mit **×** heraus oder klicke auf **Angriff hinzufügen**.
- Eine Sequenz zu ändern oder zu löschen ändert nicht die Angriffe, die schon aus ihr platziert wurden.

## Angriffskataloge

Ein Katalog ist eine benannte Sammlung der Angriffe eines Bosses, die auf der Seite unabhängig von einem Plan gespeichert ist: was jeder Angriff ist (Schadensart, wen er trifft, roher Schaden, Tags, Farbe, Beschreibung), ohne seine Zeiten. Hake einen Katalog an, und seine Angriffe werden im kleinen Feld zum Hinzufügen und unter **Angriffsname** im Angriffsdialog angeboten, nach den eigenen des Plans, markiert mit dem Namen des Katalogs. Ein neuer Plan für einen Boss beginnt dann mit den Angriffen des Bosses, nur ein **Enter** entfernt.

Öffne **☰ → Angriffskataloge**:

- Kataloge gehören zu einem Boss. Ein Plan aus einem FFLogs-Bericht oder einer Boss-Vorlage kennt seinen Boss; ein anderer Plan bittet dich einmal, ihn zu wählen, und merkt ihn sich. **Ändern** neben dem Namen des Bosses wählt einen anderen, wenn der erste nicht der richtige war.
- Die Liste zeigt deine Kataloge für den Boss und die öffentlichen aller anderen. **Hake** die an, die angeboten werden sollen. Die Auswahl bleibt in diesem Browser und gilt für all deine Pläne dieses Bosses; du kannst bis zu 8 anhaken.
- **Neuer Katalog aus diesem Plan** nimmt die Angriffe des Plans, jeden einmal. Angriffe mit demselben Namen, die sich in der Schadensart, darin, wen sie treffen, oder in ihrer Quelle unterscheiden, bleiben getrennt. Gruppen wie **Tanks** oder **Ziel des Bosses** bleiben erhalten; deine Spieler nicht, denn sie gehören zum Plan. Gib ihm einen Namen und klicke auf **Speichern**. Dafür musst du angemeldet sein.
- Ein Katalog beginnt **Privat**: Nur du siehst ihn. Entferne den Haken bei **Privat**, um ihn für alle aufzulisten, mit deinem Benutzernamen. Vor dem Veröffentlichen von Angriffen aus einem privaten FFLogs-Bericht wird nachgefragt.
- In deinem eigenen Katalog kannst du ihn umbenennen, einen Angriff mit **✎** ändern, einen **Neuen Angriff** hinzufügen, der in keinem Plan ist, Angriffe mit **×** entfernen, die Angriffe des offenen Plans hinzufügen, die ihm fehlen, und ihn löschen. Ein Angriff öffnet sich im Angriffsdialog, ohne Zeit und nur mit Gruppen unter **Trifft**. Nichts wird behalten, bis du auf **Speichern** klickst.
- Ein Katalog enthält auch **Sequenzen** (siehe *Angriffe wiederholen und Sequenzen* weiter oben). **Neuer Katalog aus diesem Plan** nimmt die Sequenzen des Plans mit, ohne deine Spieler. In deinem eigenen Katalog legt **Neue Sequenz** eine an, **✎** ändert eine, **×** entfernt eine, und eine Schaltfläche fügt die Sequenzen des offenen Plans hinzu, die ihm fehlen. Die Sequenzen eines angehakten Katalogs werden in der Angriffspalette, als Chips und im kleinen Feld zum Hinzufügen angeboten, mit dem Namen des Katalogs. **Kopie im Plan behalten**, unter **⋯** in der Palette, macht eine zur eigenen des Plans, um sie zu ändern.
- Den Katalog eines anderen kannst du nicht ändern. **Kopie speichern** macht ihn zu deinem eigenen, privat, zum Ändern nach Belieben.

Löschst du dein Konto, werden auch deine Kataloge gelöscht, die öffentlichen eingeschlossen.

## Die Angriffspalette und Angriffs-Chips

Wenn ein Kampf seine Angriffe wiederholt, fügt die Palette sie ohne das kleine Feld zum Hinzufügen erneut hinzu: Wähle einen Angriff einmal und doppelklicke dann auf die Boss-Zeile, wo er landen soll.

Öffne sie mit **Werkzeuge → Angriffspalette**. Sie erscheint in der Seitenleiste und bleibt dort: Wählst du etwas aus, zeigt die Seitenleiste das; schließt du es, ist die Palette wieder da. **×** auf der Palette oder noch einmal **Werkzeuge → Angriffspalette** blendet sie aus.

- **In diesem Plan** listet die Angriffe des Plans nach Namen auf, jeden einmal, mit ihrer Anzahl im Plan. **Aus Katalogen** listet die Angriffe der angehakten Kataloge auf, die der Plan noch nicht hat. Ab neun Angriffen grenzt eine Suchzeile beide Listen ein.
- **Sequenzen** listet die Sequenzen des Plans auf, dann die der angehakten Kataloge. Eine Sequenz wird wie ein Angriff ausgewählt und platziert: die ganze Abfolge, ihr erster Angriff dort, wo du doppelklickst.
- Klicke einen Angriff an, um das Werkzeug **Stempeln** einzuschalten. Die obere Leiste nennt den Angriff, und jeder Doppelklick auf die Boss-Zeile fügt ihn zu dieser Zeit hinzu, mit seinen Tags, seiner Farbe und seiner Beschreibung. Sein roher Schaden ist der des letzten vor dieser Zeit. Klicke einen anderen Angriff an, um diesen zu stempeln, oder denselben, um aufzuhören. **Fertig** und **Esc** beenden es ebenfalls.
- Zeige auf einen Angriff des Plans, um alle seine Kopien auf der Zeitleiste zu umranden.
- Rechtsklicke einen Angriff des Plans oder klicke in seiner Zeile auf **⋯**, um alle seine Kopien auf einmal zu bearbeiten. **Alle auswählen** wählt sie aus. **Alle ändern…** öffnet den Angriffsdialog für die späteste Kopie, ohne Zeit: Was du speicherst, kommt in jede Kopie, der rohe Schaden eingeschlossen, und jede Kopie behält ihre Zeit. Eine Farbe darunter färbt alle Kopien, und der durchgestrichene Kreis nimmt ihnen die Farbe. Jedes davon ist ein Schritt zum Rückgängigmachen.

**Angriffs-Chips** unter **Ansicht** zeichnet dieselben Angriffe als Streifen aus Chips über der Boss-Zeile, um Angriffe hinzuzufügen, während die Seitenleiste etwas anderes zeigt. Die Option ist anfangs aus. Ein Chip tut, was eine Zeile der Palette tut: Klicke ihn an, um den Angriff zu stempeln, zeige auf ihn, um seine Kopien zu umranden, und rechtsklicke ihn für alle seine Kopien. Chips mit demselben Namen sagen zusätzlich, wen der Angriff trifft und welche Quelle er hat. Auch Sequenzen haben Chips, nach den Angriffen.

## Phasen

Phasen markieren Teile des Kampfes, etwa Downtime, Zwischenphasen oder Adds. Sie erscheinen als farbige Bänder auf der Boss-Zeile.

1. Wähle **Werkzeuge → Phasen**.
2. Doppelklicke auf die Boss-Zeile, wo die Phase beginnt, und dann, wo sie endet. Die obere Leiste sagt, worauf von beiden sie wartet.
3. Klicke in der oberen Leiste auf **Fertig** oder drücke **Esc**, um abzuschließen.

Klicke auf eine Phase, um ihr einen **Kommentar** (ihren Namen: drücke **Enter** oder klicke auf **Speichern**) und eine **Farbe** zu geben oder sie mit **Entfernen** zu löschen. **+** nach den Farben wählt eine beliebige andere Farbe. Wenn sich Phasen überlappen, listet ein Klick an dieser Stelle alle auf: Wähle eine davon. Schalte **Ansicht → Phasen im Partybereich** ein, um die Bänder auch hinter den Zeilen deiner Party zu sehen.

### Checkpoints

Manche Kämpfe beginnen mittendrin neu: In *Dragonsong's Reprise* geht der Kampf nach dem ersten Boss (dem „Door Boss“) von einem **Checkpoint** aus weiter, und die meisten Pulls beginnen dann dort. Klicke auf die Phase, die dort endet, und schalte **Checkpoint, wenn diese Phase endet** ein. Der Checkpoint ist der Moment, in dem die Phase endet, gezeichnet als Linie durch alle Zeilen; verschiebst du das Ende der Phase, verschiebt er sich mit. Er wird mit dem Plan und mit einer Boss-Vorlage gespeichert.

An einem Checkpoint:

- **Die Wiederverwendung ist zurückgesetzt**, und Fähigkeiten mit Aufladungen haben wieder alle. Ein Einsatz kurz vor dem Checkpoint steht einem danach nicht im Weg, und der Balken eines Einsatzes endet dort. **Arznei behält ihre Wiederverwendung.**
- **Status enden**, bei der Party und beim Boss: Eine defensive Fähigkeit von vor dem Checkpoint zählt nicht für einen Treffer danach, und eine Folgefähigkeit braucht auch ihre auslösende Fähigkeit danach.
- **Alle haben volle HP**, ohne Schilde von davor, auch wenn der erste Treffer als nicht vorher geheilt markiert ist.

Die Warnungen, der **Auto-Plan**, **Abklingzeit-Nutzung** und die Tabellen rechnen damit.

Die Uhr im Spiel beginnt dort wieder bei 0:00, und so auch die Zeiten des Plans: 0:20 nach einem Checkpoint wird als 0:20 angezeigt. **Ansicht → Uhr beginnt am Checkpoint neu** schaltet das aus, dann zählen alle Zeiten ab dem Pull. **Eine Zeit, die du eintippst, ist immer die Zeit seit dem Pull**; neben dem Feld steht die Zeit seit dem Checkpoint.
