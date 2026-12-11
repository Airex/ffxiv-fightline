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

Deine neuesten Parses stehen im Import-Dialog, sobald FFLogs verbunden ist, und du kannst einen mit einem Klick importieren, ohne den Link zu suchen. Es sind die des Charakters, den du unter **Einstellungen → FFLogs** aus den auf deinem FFLogs-Konto beanspruchten Charakteren wählst, oder des Namens und Servers, die du dort einträgst; ohne beides die des ersten Charakters deines Kontos.

## Nur die Angriffe des Bosses ersetzen

**Menü → FFLogs → Boss-Angriffe importieren** übernimmt die Angriffe aus einem anderen Bericht und **ersetzt** die Boss-Angriffe im aktuellen Plan. Deine Party und ihre Cooldowns bleiben. So holst du einen saubereren Pull herein oder einen Pull desselben Kampfes von einer anderen Gruppe.

## Einen Pull mit dem Plan vergleichen

**Menü → FFLogs → Mit Pull vergleichen** liest einen Pull eines Berichts und zeigt, wie er dem Plan folgte. Nichts kommt in den Plan: Der Pull wird nicht gespeichert, nicht mit denen geteilt, die mit dir planen, und Schließen oder Neuladen der Seite verwirft ihn.

Jeder Spieler des Pulls wird einem Job des Plans nach Job und Name zugeordnet; ein Job, den Plan und Pull je einmal haben, wird unabhängig vom Namen zugeordnet. Dann ist jeder geplante Einsatz **pünktlich** (innerhalb des Fensters, anfangs 3 s), um wie viel **zu spät** oder **zu früh**, oder **verpasst**, und jeder Einsatz des Pulls, den der Plan nicht hat, wird ebenfalls gelistet. Ein Einsatz des Pulls gilt bis zu einer halben Abklingzeit Abstand als der geplante.

Auf der Zeitleiste zeichnet **Ansicht → Pull-Vergleich** (beim Öffnen eines Vergleichs nur für diesen Tab eingeschaltet) einen Strich auf der Zeile der Fähigkeit zur Zeit jedes Einsatzes im Pull: grün pünktlich, orange zu spät oder zu früh, rot umrandet zur geplanten Zeit, wenn verpasst, grau, wenn nicht im Plan. Zeige auf einen Strich für die Zeiten; ein Klick wählt den geplanten Einsatz aus. Die Leiste unten zählt die Einsätze nach Ergebnis, nennt die Spieler, die nicht zugeordnet wurden, stellt das Fenster ein (**Pünktlich innerhalb von … s**, für das nächste Mal gemerkt), öffnet den Vergleich als Tabelle **Pull-Vergleich** in einem neuen Tab (für einen gespeicherten Plan), und **Schließen** beendet ihn.

## Nach dem Import

- Importierte Angriffe können nach den Casts des Bosses oder nach dem Schaden, den deine Party erlitten hat, getimt werden. Wechsle zwischen beiden unter **Filter → Angriffszeiten aus FFLogs**. Siehe [Optionen für Filter und Ansicht](#view-filter).
- Klicke auf einen Angriff, um unter **FFLogs-Daten** den Schaden zu sehen, den jeder Spieler wirklich erlitten hat. Treffer desselben Angriffs innerhalb einer Sekunde ergeben einen Angriff: Die Treffer jedes Spielers werden zusammengezählt, und *hits* sagt, wie viele es waren. Sein Schaden ist, was der am härtesten getroffene Spieler insgesamt erlitten hat, und die Tags *AoE* und *Tank Buster* richten sich danach, wie viele Spieler er traf.
- **Ansicht → Geladene hervorheben** markiert die Fähigkeitseinsätze, die aus dem Log stammen, damit du sie von denen unterscheiden kannst, die du hinzufügst.
- Du kannst alles bearbeiten, wie in jedem anderen Plan.

## Import-Einstellungen

Unter **Einstellungen → FFLogs** kannst du festlegen:

- **Boss-Angriffsquelle**: ob neue Importe die Angriffe anfangs nach *Cast* oder nach *Schaden* zeigen;
- **Sortierreihenfolge nach dem Import**: Ziehe die Jobs in die Reihenfolge, die sie in importierten Plänen haben sollen;
- **Charakter**, aus deinem FFLogs-Konto oder per Name und Server, für *Deine neuesten Parses*;
- **Übersetzen**: fordert bei FFLogs englische Fähigkeitsnamen an. Schalte es ein, wenn der Log mit einem Spielclient in einer anderen Sprache aufgezeichnet wurde.

Wenn ein Bericht nicht lädt, siehe [FAQ und Fehlerbehebung](#faq).
