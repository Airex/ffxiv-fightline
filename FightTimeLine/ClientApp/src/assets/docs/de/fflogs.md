# Import aus FFLogs

Importiere einen Pull aus einem [FFLogs](https://www.fflogs.com)-Bericht, um mit dem zu beginnen, was wirklich passiert ist: die Angriffe des Bosses mit ihren echten Zeitpunkten, die Jobs deiner Party und jede Fähigkeit, die jeder Spieler eingesetzt hat.

## Dein FFLogs-Konto verbinden

Fightline liest Berichte und Parses mit **deinem eigenen FFLogs-Konto** von FFLogs. Ein Fightline-Konto brauchst du dafür nicht, und Berichte, die dein FFLogs-Konto sehen kann (auch die privaten deiner Gilde), lassen sich importieren. Beim ersten Import bittet Fightline dich, dein Konto zu verbinden: Melde dich im sich öffnenden Fenster bei FFLogs an und erlaube Fightline, deine Daten zu lesen. Der Zugang wird in diesem Browser in einem verschlüsselten Cookie aufbewahrt, das nur der Server von Fightline lesen kann, keine Seite und kein Skript, bis zu 30 Tage nach der letzten Nutzung.

Unter **Einstellungen → FFLogs** zeigt **FFLogs-Konto**, mit welchem Konto du verbunden bist, und **Trennen** vergisst es in diesem Browser, zusammen mit den hier gespeicherten FFLogs-Daten. Um Fightline den Zugang ganz zu entziehen, entferne ihn auf FFLogs bei den Apps, die dein Konto erlaubt hat.

Ist der Bericht auf FFLogs nicht öffentlich, fragt ein daraus erstellter Plan nach, bevor du seinen Link teilst: siehe [Speichern, Teilen und Koop](#save-share).

## Einen Kampf importieren

1. Kopiere den Link des Berichts aus FFLogs, etwa `https://www.fflogs.com/reports/aBcD1234eFgH5678`. Auch nur der 16-stellige Berichtscode funktioniert.
2. Mach eines davon:
   - füge ihn auf der Startseite in das Suchfeld ein und drücke **Enter**, oder füge ihn irgendwo auf der Seite ein, oder ziehe ihn auf die Seite;
   - wähle auf der Startseite **Aus FFLogs importieren** oder in einem Plan **Menü → FFLogs → Importieren** und füge den Link in den Dialog ein.
3. Wähle den Kampf aus der Liste. Jede Zeile zeigt die Nummer des Pulls und wie lange er gedauert hat, dann *Kill* oder *Wipe* mit der Phase und den verbleibenden HP des Bosses. Die Liste zeigt zuerst die Kills: Wähle **Alle Pulls**, um auch die Wipes zu sehen. Trash-Pulls werden nicht aufgelistet.

Wenn FFLogs einen neuen Bericht noch verarbeitet, sagt der Dialog das. Klicke eine Minute später auf **Erneut versuchen**.

Wenn der Link schon einen Kampf nennt (er endet auf etwas wie `#fight=12`), öffnet sich dieser Kampf sofort.

Der Import öffnet sich als **neuer Plan** mit eigenem Link. Der Bericht wird nicht verändert.

## Deine neuesten Parses

Deine neuesten Parses stehen im Import-Dialog, sobald FFLogs verbunden ist, und du kannst einen mit einem Klick importieren, ohne den Link zu suchen. Es sind die des ersten auf deinem FFLogs-Konto beanspruchten Charakters; hat das Konto mehrere, wähle unter **Einstellungen → FFLogs** einen anderen.

## Nur die Angriffe des Bosses ersetzen

**Menü → FFLogs → Boss-Angriffe importieren** übernimmt die Angriffe aus einem anderen Bericht und **ersetzt** die Boss-Angriffe im aktuellen Plan. Deine Party und ihre Cooldowns bleiben. So holst du einen saubereren Pull herein oder einen Pull desselben Kampfes von einer anderen Gruppe.

## Einen Pull mit dem Plan vergleichen

**Menü → FFLogs → Mit Pull vergleichen** liest einen Pull eines Berichts und zeigt, wie er dem Plan folgte. Nichts kommt in den Plan: Der Pull wird nicht gespeichert, nicht mit denen geteilt, die mit dir planen, und Schließen oder Neuladen der Seite verwirft ihn.

Jeder Spieler des Pulls wird einem Job des Plans nach Job und Name zugeordnet; ein Job, den Plan und Pull je einmal haben, wird unabhängig vom Namen zugeordnet. Dann ist jeder geplante Einsatz **pünktlich** (innerhalb des Fensters, anfangs 3 s), um wie viel **zu spät** oder **zu früh**, **verpasst** oder **nicht erreicht**, und jeder Einsatz des Pulls, den der Plan nicht hat, wird ebenfalls gelistet. Ein Einsatz des Pulls gilt bis zu einer halben Abklingzeit Abstand als der geplante. **Nicht erreicht** ist ein geplanter Einsatz, für den der Pull keinen Einsatz hat, weil er nie so weit kam: Er endete vor der geplanten Zeit und dem Pünktlichkeitsfenster danach, oder er übersprang diesen Teil des Kampfes. Das zählt nicht als verpasst. Ein Einsatz, den der Pull gemacht hat, ist immer pünktlich, zu spät oder zu früh.

In vielen Kämpfen kommen die Angriffe des Bosses von Pull zu Pull früher oder später: Die Party beendet eine Phase schneller, oder die Adds dauern länger. Darum wird der Pull zuerst an der Boss-Zeitleiste des Plans **ausgerichtet**: Die Casts des Bosses im Pull werden denen des Plans nach Name und Reihenfolge zugeordnet, und jeder Abschnitt des Pulls wird um so viel verschoben, wie er dem Plan voraus ist oder hinterherläuft. Ein passend zum Boss gedrückter Einsatz ist dann pünktlich, was auch immer die Uhr sagt. Wo der Pull weiter voraus gerät, ist der Teil des Plans, den er ausließ, übersprungen: Ein darin geplanter Einsatz wird mit dem Moment verglichen, in dem der Pull ihn übersprang. Dafür braucht der Plan Boss-Angriffe, die nach Casts aus FFLogs getimt sind, mit den Namen aus dem Bericht; vom Filter ausgeblendete Angriffe zählen mit. Ohne sie, oder wenn zu wenige zusammenpassen, wird der Pull nach der Uhr verglichen. **Der Zeitleiste des Bosses folgen** in der Leiste schaltet das aus und ein und wird für das nächste Mal gemerkt.

In einem Plan mit einem [Checkpoint](#boss-attacks) kann ein Pull am Checkpoint beginnen statt am Anfang des Kampfes. Er wird dann ab dort mit dem Plan verglichen, und alles, was vor dem Checkpoint geplant ist, ist **Nicht erreicht**. Ein Einsatz vor einem Checkpoint wird nie mit einem danach verglichen. Die Berichtsstatistik zählt einen solchen Pull genauso.

Auf der Zeitleiste zeichnet **Ansicht → Pull-Vergleich** (beim Öffnen eines Vergleichs nur für diesen Tab eingeschaltet) einen Strich auf der Zeile der Fähigkeit zur Zeit jedes Einsatzes im Pull: grün pünktlich, orange zu spät oder zu früh, rot umrandet zur geplanten Zeit, wenn verpasst, grau umrandet zur geplanten Zeit, wenn nicht erreicht, grau, wenn nicht im Plan. In einem ausgerichteten Pull steht ein Strich so weit vom geplanten Einsatz entfernt, wie der Pull gegenüber dem Boss zu spät oder zu früh war, und ein Einsatz, der nicht im Plan ist, dort, wo er auf der Zeitleiste des Plans liegt; der Tooltip nennt die Zeit im Bericht und wie weit dieser Teil des Pulls voraus ist oder hinterherläuft. Zeige auf einen Strich für die Zeiten; ein Klick wählt den geplanten Einsatz aus. Die Leiste unten zählt die Einsätze nach Ergebnis, nennt die Spieler, die nicht zugeordnet wurden, stellt das Fenster ein (**Pünktlich innerhalb von … s**, für das nächste Mal gemerkt), sagt, ab wann im Pull er wie weit voraus ist oder hinterherläuft (*ab 5:18 11 s voraus · ab 13:19 39 s voraus*; Verschiebungen unter 2 s werden nicht genannt) oder warum er nicht ausgerichtet werden konnte, öffnet den Vergleich als Tabelle **Pull-Vergleich** in einem neuen Tab (für einen gespeicherten Plan), und **Schließen** beendet ihn.

## Berichtsstatistik

**Menü → FFLogs → Berichtsstatistik** fasst alle Pulls eines Bosses in einem Bericht gegen den Plan zusammen: welche geplanten Einsätze am häufigsten zu spät kommen oder verpasst werden, und an welchen Angriffen Spieler sterben. Wähle einen Pull des Berichts oder füge einen Link darauf ein: Alle Pulls seines Bosses werden angehakt, Kills und Wipes. Nimm die Haken bei denen weg, die nicht zählen sollen, dann **Statistik zeigen**. Wie beim Vergleich kommt nichts in den Plan: Die Pulls werden nicht gespeichert, nicht mit denen geteilt, die mit dir planen, und **Schließen** oder Neuladen der Seite verwirft sie. Das Öffnen der Statistik schließt einen Pull-Vergleich und umgekehrt.

Jeder Pull wird wie oben mit dem Plan verglichen und für sich an der Boss-Zeitleiste ausgerichtet: Die Leiste sagt, bei wie vielen der Pulls das ging, und hat denselben Schalter, **Der Zeitleiste des Bosses folgen**. Ein geplanter Einsatz zählt nur in den Pulls, die ihn **erreichten**: Der Pull hatte einen Spieler seines Jobs und machte den Einsatz, oder er dauerte bis zu seiner Zeit und dem Pünktlichkeitsfenster danach, ohne diesen Teil des Kampfes zu überspringen. Ein Wipe bei 3:00 sagt nichts über einen Einsatz bei 6:00. Die Tode eines ausgerichteten Pulls zählen zu ihrer Zeit auf der Zeitleiste des Plans. Die Tode werden nach dem Angriff gruppiert, der tötete, wie FFLogs ihn nennt: Tode durch denselben Angriff höchstens 5 s auseinander, in welchem der Pulls auch immer, bilden eine Gruppe. Ein Tod, für den FFLogs keinen Angriff nennt, kommt in eine eigene Gruppe, ebenfalls nach der Zeit.

Auf der Zeitleiste zeichnet **Ansicht → Berichtsstatistik** (beim Öffnen der Statistik nur für diesen Tab eingeschaltet) einen Strich auf der Zeile der Fähigkeit bei jedem geplanten Einsatz, den ein Pull erreichte: grün, wenn er in jedem pünktlich war, orange, wenn in manchen nicht, rot, wenn in den meisten nicht (mehr als der Hälfte). Zeige auf einen Strich für die Zahlen, etwa *Zu spät: 7 von 10 Pulls (Ø +4 s)*; ein Klick wählt den Einsatz aus. Auf der Boss-Zeile markiert ein dunkelroter Strich jede Gruppe von Toden: Zeige darauf für den Angriff, wie viele in wie vielen Pulls starben, wie viele davon als Erste ihres Pulls, und ihre Jobs. Die Leiste unten nennt den Bericht und seine Pulls, zählt die nicht pünktlichen Einsätze und die tödlichen Angriffe, stellt das Fenster ein (dasselbe wie beim Vergleich), öffnet die Tabelle **Berichtsstatistik** in einem neuen Tab (für einen gespeicherten Plan), und **Schließen** beendet sie.

FFLogs wird einmal für alle noch nicht gelesenen Pulls gefragt, und nur nach den Einsätzen und Status der Party, den Casts des Bosses und den Toden, nicht nach den Treffern des Bosses. Was von jedem Pull gelesen wurde, bleibt 10 Tage in diesem Browser, sodass die Tabelle oder dieselben Pulls nichts neu lesen müssen.

## Nach dem Import

- Importierte Angriffe können nach den Casts des Bosses oder nach dem Schaden, den deine Party erlitten hat, getimt werden. Wechsle zwischen beiden unter **Filter → Angriffszeiten aus FFLogs**. Siehe [Optionen für Filter und Ansicht](#view-filter).
- Klicke auf einen Angriff, um unter **FFLogs-Daten** den Schaden zu sehen, den jeder Spieler wirklich erlitten hat. Treffer desselben Angriffs innerhalb einer Sekunde ergeben einen Angriff: Die Treffer jedes Spielers werden zusammengezählt, und *hits* sagt, wie viele es waren. Sein Schaden ist, was der am härtesten getroffene Spieler insgesamt erlitten hat, und die Tags *AoE* und *Tank Buster* richten sich danach, wie viele Spieler er traf.
- **Ansicht → Geladene hervorheben** markiert die Fähigkeitseinsätze, die aus dem Log stammen, damit du sie von denen unterscheiden kannst, die du hinzufügst.
- Du kannst alles bearbeiten, wie in jedem anderen Plan.

## Import-Einstellungen

Unter **Einstellungen → FFLogs** kannst du festlegen:

- **Boss-Angriffsquelle**: ob neue Importe die Angriffe anfangs nach *Cast* oder nach *Schaden* zeigen;
- **Sortierreihenfolge nach dem Import**: Ziehe die Jobs in die Reihenfolge, die sie in importierten Plänen haben sollen;
- **Charakter**, wenn dein FFLogs-Konto mehrere hat, für *Deine neuesten Parses*;
- **Übersetzen**: fordert bei FFLogs englische Fähigkeitsnamen an. Schalte es ein, wenn der Log mit einem Spielclient in einer anderen Sprache aufgezeichnet wurde.

Wenn ein Bericht nicht lädt, siehe [FAQ und Fehlerbehebung](#faq).
