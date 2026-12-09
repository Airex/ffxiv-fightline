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
- **Als neu speichern** erstellt eine neue Vorlage für den Boss, der im Dialog geöffnet ist. Wähle also zuerst den Boss. Du wirst nach dem Namen der Vorlage gefragt: Er beginnt mit dem Namen des Bosses, mit einer Zahl, wenn du schon eine Vorlage dieses Namens hast, und der Dialog warnt dich, wenn du einen Namen eingibst, den du schon verwendest. Er zeigt, was gespeichert wird, die Boss-Angriffe und Phasen des Plans, und bleibt offen, bis die Vorlage gespeichert ist. Schlägt das Speichern fehl, kannst du es erneut versuchen, ohne den Namen noch einmal einzugeben. Alle können deine Vorlage finden und laden; nur du kannst sie überschreiben oder löschen.

Du musst angemeldet sein, um eine Vorlage zu speichern. Die Leiste weist darauf hin, wenn du es nicht bist. Deine eigenen Vorlagen kannst du mit dem Papierkorb-Symbol in der Liste löschen. Eine gelöschte Vorlage lässt sich nicht wiederherstellen.

## Eine Vorlage dem Log folgen lassen

Diese Optionen befinden sich auf den Reitern **FFLogs-Sync** und **Phasen** eines Boss-Angriffs (doppelklicke auf den Angriff). Sie spielen nur eine Rolle, wenn die Vorlage über einen FFLogs-Import geladen wird. Ein Punkt an **FFLogs-Sync** zeigt, dass der Angriff eine Regel hat, und eine Zahl an **Phasen**, wie viele Phasen mit ihm verknüpft sind.

### FFLogs-Sync

Hier beschreibst du den Moment in einem Log, der zu diesem Angriff passt. Wenn eine Vorlage geladen wird, markiert ein Ereignis im Log, das die Regel erfüllt, wo dieser Angriff wirklich stattgefunden hat. Die Angriffe danach werden um denselben Betrag verschoben, und Angriffe, die im Pull übersprungen wurden, werden weggelassen.

Sorge dafür, dass die Regel auf **nur ein** Ereignis passt, zum Beispiel mit einer *Anzahl*-Bedingung wie „der 2. Cast mit diesem Namen“. Jedes passende Ereignis verschiebt die Zeitleiste erneut.

- Klicke auf **Regel hinzufügen**, um zu beginnen. Die erste Bedingung sucht nach dem Namen des Angriffs.
- **Alle** oder **Eine** oben in einer Gruppe legt fest, ob jede Bedingung passen muss oder eine genügt. **Bedingung** fügt eine Bedingung hinzu, und **Gruppe** fügt darin eine Gruppe hinzu, um beides zu mischen, etwa „Name und (Anzahl oder Zeit)“. **×** entfernt eine Bedingung oder eine Gruppe.
- Jede Bedingung prüft eine Sache an einem Log-Ereignis:
  - **Name**: der Name der Fähigkeit im Log. Beim Tippen werden die Namen der Angriffe des Plans angeboten;
  - **Anzahl**: wie oft eine Fähigkeit mit diesem Namen bisher vorgekommen ist, dieses Mal eingerechnet, verglichen mit `<`, `≤`, `=`, `≠`, `≥` oder `>`;
  - **Ereignis**: ob es *Wirken* oder *Schaden* ist;
  - **Zeit**: wann das Ereignis stattfand, verglichen mit einer Zeit;
  - **Boss-HP**: die HP des Bosses in Prozent, verglichen mit einer Zahl. Nur manche Ereignisse eines Logs enthalten die HP des Bosses.
- **Versatz** verschiebt den gefundenen Moment, für den Fall, dass der Angriff einige Sekunden nach dem erkennbaren Ereignis trifft. Mit Minus trifft der Angriff vor dem Ereignis.
- **Regel** zeigt die ganze Regel in einer Zeile, damit du sie prüfen kannst. **Regel entfernen** nimmt sie weg: Der Angriff behält dann seine Zeit.

Eine Bedingung, die nie passen kann, etwa eine ohne Namen, wird beim Speichern rot markiert, und der Dialog zeigt diesen Reiter, bis du sie korrigierst oder entfernst. Leere Gruppen werden beim Speichern weggelassen.

### Phasen

Verknüpft eine Phase mit diesem Angriff, damit sich die Phase mit ihm verschiebt. Die Phasen des Plans sind mit ihrer Zeit und ihrem Kommentar aufgelistet:

- **Phase, die sich mit diesem Angriff verschiebt**: Anfang und Ende der Phase verschieben sich mit diesem Angriff;
- **Phase, deren Ende sich mit diesem Angriff verschiebt**: Nur das Ende verschiebt sich, für eine Phase, die vor dem Angriff beginnt.

Eine verknüpfte Phase, die der Plan nicht mehr hat, wird als solche aufgelistet: Leere das Feld, um die Verknüpfung zu lösen.
