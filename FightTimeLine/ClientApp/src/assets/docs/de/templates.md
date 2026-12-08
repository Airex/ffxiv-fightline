# Boss-Vorlagen

Eine Boss-Vorlage ist eine vorbereitete Zeitleiste eines Kampfes: die Angriffe des Bosses mit Namen, Zeiten, Schadensarten, Tags und Schaden sowie die Phasen des Kampfes. Vorlagen werden geteilt, sodass eine Vorlage, die ein Spieler erstellt, von allen genutzt werden kann.

## Eine Vorlage verwenden

Öffne **Boss-Vorlagen** auf der Startseite oder **Menü → Boss-Vorlagen** in einem Plan.

1. Suche nach dem Boss oder seinem Gebiet, oder öffne ein Gebiet in der Liste und wähle einen Boss. Die neuesten Gebiete stehen oben.
2. Die Vorlagen für diesen Boss werden aufgelistet: zuerst die, die dein Plan verwendet, dann deine eigenen, dann die zuletzt aktualisierten. Bei jeder steht, wer sie erstellt hat und wann sie zuletzt aktualisiert wurde. Tippe in **Vorlage suchen**, um die Liste nach Name oder Ersteller einzugrenzen.
3. Die erste Vorlage wird darunter als Vorschau gezeigt: ihre Angriffe und Phasen auf einer Zeitleiste, mit ihrer Anzahl und dem Zeitpunkt des letzten Angriffs. Klicke auf eine andere Vorlage, um deren Vorschau zu sehen.
4. Klicke auf **Laden**.

- Auf der **Startseite** beginnt *Laden* einen neuen Plan mit der Vorlage.
- In einem **Plan** öffnet sich der Dialog beim Boss der Vorlage des Plans, du kannst aber eine Vorlage für jeden Boss laden. *Laden* **ersetzt** die Boss-Angriffe und Phasen des Plans durch die der Vorlage. Deine Party und ihre Cooldowns bleiben. Du kannst das mit **Ctrl+Z** rückgängig machen.

## Vorlagen und FFLogs-Importe

Wenn der Plan [aus FFLogs importiert](#fflogs) wurde, holt das Laden einer Vorlage die Angriffe des Bosses erneut aus dem Log und richtet die Vorlage an ihnen aus. Jeder Pull ist etwas anders, zum Beispiel wenn die Party eine Phase früher pusht. Die Vorlage folgt dem, was in deinem Pull passiert ist, überall dort, wo ihre Angriffe Regeln unter **FFLogs-Sync** haben (siehe unten). So bekommst du die Namen, Tags und den Schaden der Vorlage zusammen mit den echten Zeitpunkten deines Pulls.

## Eine Vorlage speichern

Öffne in einem Plan **Menü → Boss-Vorlagen**. Die Leiste oben im Dialog zeigt, welche Vorlage der Plan verwendet, und enthält die Schaltflächen:

- **Speichern** speichert die aktuellen Boss-Angriffe und Phasen des Plans in der Vorlage, die der Plan verwendet. Die Schaltfläche gibt es nur, wenn diese Vorlage dir gehört.
- **Als neu speichern** erstellt eine neue Vorlage für den Boss, der im Dialog geöffnet ist. Wähle also zuerst den Boss. Du wirst nach dem Namen der Vorlage gefragt.

Du musst angemeldet sein, um eine Vorlage zu speichern. Die Leiste weist darauf hin, wenn du es nicht bist. Deine eigenen Vorlagen kannst du mit dem Papierkorb-Symbol in der Liste löschen. Eine gelöschte Vorlage lässt sich nicht wiederherstellen.

## Eine Vorlage dem Log folgen lassen

Diese Optionen befinden sich auf den Reitern **FFLogs-Sync** und **Phasen-Sync** eines Boss-Angriffs (doppelklicke auf den Angriff). Sie spielen nur eine Rolle, wenn die Vorlage über einen FFLogs-Import geladen wird.

### FFLogs-Sync

Hier beschreibst du den Moment in einem Log, der zu diesem Angriff passt. Wenn eine Vorlage geladen wird, markiert ein Ereignis im Log, das die Regel erfüllt, wo dieser Angriff wirklich stattgefunden hat. Die Angriffe danach werden um denselben Betrag verschoben, und Angriffe, die im Pull übersprungen wurden, werden weggelassen.

Sorge dafür, dass die Regel auf **nur ein** Ereignis passt, zum Beispiel mit einer *Count*-Bedingung wie „der 2. Cast mit diesem Namen“. Jedes passende Ereignis verschiebt die Zeitleiste erneut.

- Baue die Regel als Baum auf. Wähle eine Gruppe aus und füge mit **+** eine **AND**-Gruppe, eine **OR**-Gruppe oder eine **Condition** (Bedingung) hinzu. Mit **−** entfernst du den ausgewählten Knoten.
- Jede Bedingung prüft eine Sache an einem Log-Ereignis:
  - **Type** (Typ): die Art des Ereignisses, etwa ein Cast oder Schaden;
  - **Name**: der Name der Fähigkeit im Log;
  - **Count** (Anzahl): wie oft eine Fähigkeit mit einem bestimmten Namen bisher vorgekommen ist, verglichen mit `<`, `<=`, `>`, `>=`, `==` oder `<>`;
  - **Time** (Zeit): wann das Ereignis stattfand, verglichen mit einer Zeit;
  - **HP**: die HP des Bosses in Prozent, verglichen mit einer Zahl.
- **Offset** (Versatz) verschiebt den gefundenen Moment, für den Fall, dass der Angriff einige Sekunden nach dem erkennbaren Ereignis trifft.

Die Regel wird über den Feldern als Text angezeigt, damit du sie prüfen kannst.

### Phasen-Sync

Verknüpft eine Phase mit diesem Angriff, damit sich die Phase mit ihm verschiebt:

- **Phase**: Anfang und Ende der Phase verschieben sich mit diesem Angriff;
- **Pre Phase** (Vorphase): Nur das Ende der Phase verschiebt sich mit diesem Angriff.
