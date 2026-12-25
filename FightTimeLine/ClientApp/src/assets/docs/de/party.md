# Jobs und Fähigkeiten

## Jobs hinzufügen

Klicke auf **Job hinzufügen** und wähle einen Job. Die Jobs sind nach Rolle aufgeführt (Tank, Heiler, Nahkampf, Fernkampf und Magie), jeder mit seiner Abkürzung und seinem Namen. Das Panel bleibt geöffnet, sodass du die ganze Party in einem Zug hinzufügen kannst. Oben zeigt es die Jobs, die der Plan hat, und eine Zahl an einem Job sagt, wie oft er im Plan ist. Du kannst denselben Job mehrmals hinzufügen. Drücke **Esc** oder klicke außerhalb des Panels, um es zu schließen.

Bei geöffnetem Panel kannst du auch die Tastatur nutzen: Die Pfeiltasten wechseln zwischen den Jobs, mit dem Anfang einer Abkürzung oder eines Namens (`wma`, `pal`) springst du zu dem Job, und **Enter** fügt ihn hinzu. **Ctrl+Z** nimmt den letzten Job zurück.

Jeder Job bekommt eine Gruppe von Zeilen, eine pro Fähigkeit, die er auf der Stufe des Kampfes hat. Mit **Filter → Kampfstufe** planst du ältere Inhalte; die Jobs bekommen dann nur die Fähigkeiten und Eigenschaften dieser Stufe.

## Eine Fähigkeit einsetzen

Doppelklicke in der Zeile der Fähigkeit auf den Zeitpunkt, an dem du sie einsetzen willst. Der Balken zeigt:

- **den Effekt**: den farbigen Teil am Anfang, so lang, wie der Status anhält. Bei mehreren Status werden sie überlappend gezeichnet. Schalte **Ansicht → Status als Zeilen** ein, um sie stattdessen untereinander zu zeichnen, und **Ansicht → Farbige Wirkdauern**, um sie nach Typ zu färben.
- **den Recast**: den Rest des Balkens. Du kannst die Fähigkeit nicht erneut platzieren, solange sie im Recast ist. Fähigkeiten mit Aufladungen werden automatisch berücksichtigt.

Ein Balken mit einer Notiz hat eine kleine Markierung, damit du auf einen Blick siehst, wo eine Notiz hinterlassen wurde.

## Die Fähigkeit in der Seitenleiste

Klicke auf eine platzierte Fähigkeit, um Folgendes zu sehen:

- ihre Zeit, wie lange ihr Effekt anhält, ihren Job und die Beschreibung der Fähigkeit aus dem Spiel;
- **Einstellungen** für diesen einen Einsatz. Ändere sie und klicke dann auf **Speichern**, oder auf **Abbrechen**, um die gespeicherten zurückzuholen. Was du änderst, bleibt erhalten, während du am Plan arbeitest, bis du es speicherst:
  - **Ziel**: auf wen die Fähigkeit eingesetzt wird, etwa das Ziel einer Einzelziel-Mitigation oder eines Schildes;
  - **Notiz**: freier Text für deine Party, angezeigt in der Seitenleiste und in den [Tabellen](#tables);
  - **Aktiviert nach**: eine Verzögerung in Sekunden, bevor der Status beginnt;
  - **Endet nach**: die Sekunden, nach denen der Spieler den Effekt beendet, für Fähigkeiten, bei denen das geht. Siehe [Mitigation prüfen](#mitigation);
  - **Schild**, **Kritisch**, **Wechselt das Ziel** und andere Schalter, für Fähigkeiten, deren Effekt davon abhängt;
- **Eingesetzt auf**: bei Fähigkeiten, die auf eine Person gewirkt werden, jeder Einsatz der Fähigkeit und ihr Ziel. Klicke auf einen, um ihn auszuwählen;
- **Abgedeckt**: die Boss-Angriffe, die treffen, während ihr Effekt aktiv ist. Klicke auf einen, um ihn auszuwählen;
- **Abgedeckte OGCDs**: bei Schadens-Buffs die oGCDs, die deine Party innerhalb des Buffs einsetzt. Klicke auf einen, um ihn auszuwählen.

Welche Einstellungen erscheinen, hängt von der Fähigkeit ab. Zeige auf das ⓘ neben einer Einstellung, um zu sehen, was sie bewirkt.

## Die Fähigkeitszeile

Klicke links auf den Namen einer Fähigkeit, um ihren Job, ihre Recast-Zeit und ihre Beschreibung zu sehen und:

- **Kompakte Ansicht**: zeichnet die Zeile schmaler. Ein Doppelklick auf den Namen bewirkt dasselbe.
- **Ausblenden**: blendet die Zeile aus. Im Panel des Jobs blendest du sie wieder ein.
- **Leeren**: entfernt jeden Einsatz dieser Fähigkeit. Dahinter steht, wie viele es sind.
- **Einsätze**: die Zeitpunkte, zu denen die Fähigkeit eingesetzt wird. Klicke auf einen, um ihn auszuwählen.

## Der Job

Klicke links auf den Namen eines Jobs, um Folgendes zu sehen:

- **Kompakte Ansicht**: zeichnet alle seine Zeilen schmaler.
- **Job wechseln**: gibt dem Spieler einen anderen Job, in einem rückgängig zu machenden Schritt. Ein Tank kann zu einem anderen Tank wechseln, ein Heiler zu einem anderen Heiler und ein Nahkämpfer, Fernkämpfer oder Magier zu jedem anderen Nahkämpfer, Fernkämpfer oder Magier.
  - Wähle den neuen Job, und der Dialog listet jede Fähigkeit, die der Spieler einsetzt, mit ihrer **Entsprechung** auf: der Fähigkeit des neuen Jobs, die für sie steht, etwa *Rachsucht* für *Sentinel* oder *Stumpfsinn* für *Zermürben*. Jeder Einsatz wird zur gleichen Zeit auf die Entsprechung übernommen, mit seiner Notiz.
  - Die Entsprechungen sind ein Vorschlag: Wähle eine andere Fähigkeit aus der Liste oder **Keine**. Schadensfähigkeiten haben keine Entsprechung, bis du eine wählst, außer beide Jobs haben dieselbe Fähigkeit.
  - Ein Einsatz, der nicht passt, wird weggelassen: Die Entsprechung ist noch im Recast, hat keine Aufladung mehr oder braucht vorher eine andere Fähigkeit. Der Dialog sagt dir, wie viele es sind, bevor du etwas änderst.
  - Der Name des Spielers, die Spieler, die Angriffe treffen, die Ziele von Einsätzen und das Ziel des Bosses bleiben. Die Werte sind die aus deiner gespeicherten Party (siehe **Partys** weiter unten), wenn der Spieler dort Werte für den neuen Job hat, sonst die Standardwerte für die Kampfstufe.
  - **Rückgängig** holt den alten Job mit jedem Einsatz zurück, auch mit den weggelassenen.
- **Entfernen**: entfernt den Job und alles, was er einsetzt.
- **Werte**: HP, Main attribute (Hauptattribut), Weapon damage (Waffenschaden), Determination (Entschlossenheit), Tenacity (Unbeugsamkeit, nur Tanks), Critical Hit (Kritischer Treffer) und Direct Hit (Direkter Treffer). Klicke auf **Bearbeiten**, um die Werte deiner eigenen Ausrüstung einzugeben. Die HP bestimmen, welche Treffer der Job übersteht, und bemessen Schilde, die ein Anteil der maximalen HP sind. Die übrigen Werte bemessen die Heilungen und Schilde, die der Job wirkt, und der Dialog zeigt, was 100 Potenz davon ergeben. Ein Punkt markiert einen Wert, der nicht der Standardwert der Rolle ist, und **Standardwerte der Rolle** setzt die typischen Werte zurück. Critical Hit bestimmt die Größe kritischer Heilungen (siehe [Mitigation prüfen](#mitigation)). Direct Hit wird mit dem Plan gespeichert, aber von den Schätzungen noch nicht genutzt. Jeder Job beginnt mit den typischen Werten seiner Rolle auf der [Kampfstufe](#view-filter): auf Stufe 100 mit dem aktuellen BiS, auf 90, 80 und 70 mit Ausrüstung für die Ultimates (50 und 60 nutzen die Werte von Stufe 70). Ändert sich die Kampfstufe, folgt ihr jeder Wert, der noch der Standardwert ist; Werte, die du eingegeben hast, HP aus einem Log und die Werte eines Ausrüstungssets bleiben. Ein Job aus einem FFLogs-Import bekommt die maximalen HP seines Spielers aus dem Log. Die Felder nehmen `150000`, `150.000` oder `150k`.
- **Werte aus einem Ausrüstungsset**: Klicke im Werte-Dialog auf **Von xivgear** und füge den Link zu einem Set oder einer Liste auf [xivgear.app](https://xivgear.app) ein, oder klicke auf **BiS** für die aktuelle BiS-Liste des Jobs, und wähle ein Set. Es füllt die Felder; **Speichern** behält sie. Sein Essen ist eingerechnet, und Hauptattribut und HP enthalten die 5 % einer vollen Gruppe, wie im Kampf. Der Name des Sets bleibt bei den Werten, mit einem Link dorthin; **Aktualisieren** übernimmt seine Werte neu, und *geändert* sagt, dass seitdem ein Wert von Hand geändert wurde. Für die Heiler und den Schwarzmagier gibt es dort zurzeit keine BiS-Liste: Füge einen Link ein. Ein Set für eine andere Stufe als die Kampfstufe lässt sich wählen, und der Dialog weist darauf hin. Die Mitglieder deiner Partys bekommen ihre Werte auf dieselbe Weise, unter **Einstellungen → Partys**. xivgear.app ist ein Ausrüstungsplaner der Community und steht in keiner Verbindung zu dieser Seite.
- **Abklingzeit-Nutzung**: für jede Fähigkeit mit Abklingzeit ihre Einsätze im Plan gegen die Einsätze, die in den Kampf passen, wie in der [Tabelle Abklingzeit-Nutzung](#tables). Eine Drift unter einer Fähigkeit ist ein Einsatz, der so spät liegt, dass ein späterer nicht mehr passt: Klicke darauf, um den Einsatz auszuwählen.
- **Ausgeblendete Fähigkeiten**: die Zeilen, die du ausgeblendet hast. Klicke bei einer auf das Auge, um sie wieder anzuzeigen, oder auf **Alle wiederherstellen**.
- **Filter**: blendet Fähigkeitstypen nur für diesen Job ein oder aus. Jeder Typ hat drei Möglichkeiten: **Filter** folgt dem Haupt-[Filter](#view-filter), **Zeigen** und **Ausblenden** entscheiden für diesen Job. Die Zahl neben dem Titel zählt die Typen, über die der Job selbst entscheidet; **Zurücksetzen** gibt sie alle an den Haupt-Filter zurück.

Ziehe den Namen eines Jobs nach oben oder unten, um die Reihenfolge der Jobs zu ändern. Doppelklicke darauf, um den Job zusammenzuklappen.

## Rollenplätze

Du planst, bevor feststeht, wer was spielt? Füge statt eines Jobs einen **Rollenplatz** hinzu: **Tank**, **Reiner Heiler**, **Barriere-Heiler**, **Nahkampf**, **Fernkampf** oder **Magie**. Die Plätze stehen in **Job hinzufügen** mit gestricheltem Rand oben in den Spalten. Ein Platz kann mehrmals hinzugefügt werden, etwa für zwei Tanks.

Ein Rollenplatz ist eine Zeile, die für jeden Job seiner Art steht. Er hat:

- **die Rollenfähigkeiten**, die alle seine Jobs haben, etwa *Schutzwall* und *Reflexion* für einen Tank oder *Zermürben* für einen Nahkämpfer;
- **einen Stellvertreter** für jede Art von Fähigkeit, die alle seine Jobs haben. *Starke Abwehr* steht für *Verdammnis*, *Heilige Wacht*, *Schattenwacht* und *Große Nebula*; die *Gruppen-Mitigation* eines Fernkämpfers steht für *Troubadour*, *Taktiker* und *Schildsamba*.

Ein Stellvertreter **zählt als** die schwächste Fähigkeit seiner Art auf der Kampfstufe, mit der längsten Wiederverwendung und der kürzesten Dauer seiner Art. Seine Seitenleiste listet auf, wofür er steht, und nennt die Fähigkeit, als die er zählt. Ein Plan, der mit Rollenplätzen überlebt wird, liegt also auf der sicheren Seite, welcher Job auch kommt. Die „schwächste“ richtet sich nach der Schadensart, gegen die eine Fähigkeit am wenigsten schützt: Gegen die andere kann die Fähigkeit eines anderen Jobs schwächer sein. Zwei Plätze, deren Stellvertreter als dieselbe Fähigkeit zählen, zählen bei einem Treffer nur einmal, mit der üblichen Warnung vor doppelter Mitigation, wie zwei Spieler desselben Jobs.

Steht der Job fest, nutze **Job wechseln** auf dem Platz: Die Einsätze jedes Stellvertreters werden auf die eigene Fähigkeit des Jobs übernommen. Das geht auch umgekehrt, von einem Job zu einem Rollenplatz.

- Rollenplätze werden nicht mit einem [Pull](#fflogs) verglichen und fehlen in der Berichtsstatistik: Gib dem Platz zuerst den Job des Spielers.
- Ein Rollenplatz hat keine Ausrüstungssets. Seine Werte sind die Standardwerte der Rolle für die Kampfstufe, und du kannst andere eingeben.
- Gespeicherte Partys lassen Rollenplätze weg.

## Partys

Speichere die Spieler, mit denen du raidest, als Party, um sie mit einem Klick samt Namen und Werten zu einem neuen Plan hinzuzufügen.

- **Party speichern**: Wähle unter **Job hinzufügen** **Als neue Party speichern**. Jeder Job des Plans wird ein Mitglied, mit dem Namen seines Spielers und seinen Werten. Nach einem [FFLogs-Import](#fflogs) kommen die Spieler mit ihren HP aus dem Log. **„Name“ aktualisieren** speichert die Werte des Plans bei den Mitgliedern mit demselben Namen und fügt die Spieler hinzu, die der Party fehlen.
- **Party hinzufügen**: Wähle unter **Job hinzufügen** die Party und klicke auf **Party hinzufügen**, um alle Mitglieder hinzuzufügen, die der Plan noch nicht hat, oder klicke auf ein Mitglied, um nur dieses hinzuzufügen. Ein Haken markiert die Mitglieder, die der Plan hat: Klicke erneut auf eines, um es mit all seinen Jobs zu entfernen.
- **Party ersetzen**: Wähle unter **Job hinzufügen** die Party und klicke auf **Party ersetzen**, um sie in einem rückgängig zu machenden Schritt zur Party des Plans zu machen. Ein Job, den ein Mitglied spielt, bleibt mit seinen Einsätzen und bekommt Namen und Werte des Mitglieds (von zwei gleichen der mit dem Namen des Mitglieds). Die anderen Jobs gehen mit ihren Einsätzen, und die übrigen Mitglieder werden hinzugefügt.
- **Partys verwalten**: **Einstellungen → Partys** oder **Verwalten** unter Job hinzufügen. Benenne eine Party um oder lösche sie, füge Mitglieder mit Namen und Job hinzu und gib jedem Mitglied die Werte jedes Jobs, den es spielt. Der Hauptjob ist der, als der das Mitglied hinzugefügt wird. Ein leerer Wert nimmt den Wert der Rolle, der für Stufe 100 grau angezeigt wird; in einem Plan mit einer anderen Kampfstufe nimmt er den Wert dieser Stufe.
- **Im Werte-Dialog**: Ist der Spieler des Jobs Mitglied einer Party, zeigt der Dialog es an. **Werte übernehmen** füllt die Felder mit den Werten des Mitglieds, und **Diese Werte auch bei … speichern** hält das Mitglied aktuell.

Partys werden in diesem Browser gespeichert.

## Tanks und das Ziel des Bosses

Das Ziel des Bosses ist für Tankbuster und Mitigation, die nur auf Tanks wirkt, wichtig. Doppelklicke auf die leere Zeile eines Tanks, um ihn zum ersten Ziel des Bosses zu machen. Platziere *Herausforderung* (Provoke) beim anderen Tank, um das Ziel ab diesem Zeitpunkt zu wechseln. Damit eine Herausforderung das Ziel nicht wechselt, schalte ihre Einstellung **Wechselt das Ziel** aus.
