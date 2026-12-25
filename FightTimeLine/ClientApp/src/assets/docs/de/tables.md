# Tabellenansichten

Eine Tabelle zeigt den Plan als Liste der Boss-Angriffe, jeweils mit dem, was deine Party dabei tut. Nutze sie als Spickzettel auf einem zweiten Bildschirm, um den Plan mit deiner Static durchzugehen, oder um sie als Screenshot zu posten.

## Eine Tabelle öffnen

- **Menü → Als Tabelle öffnen** öffnet die Tabelle in einem neuen Browser-Tab. Sie bleibt live: Änderungen am Plan erscheinen in der Tabelle, auch Änderungen anderer.
- **Menü → Tabellenansicht** zeigt die Tabelle in einem Fenster über dem Plan. Wähle oben die Tabelle: Das Fenster öffnet sich mit der, die du zuletzt angesehen hast. **In neuem Tab öffnen** öffnet dieselbe Tabelle in einem eigenen Tab, wo du sie bearbeiten kannst.
- Auf der Startseite öffnet das Tabellen-Symbol neben einem Plan diesen direkt als Tabelle.
- Auf der Startseite beginnt **Neuer Plan als Tabelle** (Taste `G`) einen neuen Plan in der Tabelle **Mitigation mit Fähigkeiten**: Füge mit **Job hinzufügen** die Jobs deiner Gruppe hinzu, dann mit **Angriff hinzufügen** die Angriffe.

## Die Tabellen

| Tabelle | Zeigt |
| --- | --- |
| **Verteidigung** (*Defensive cooldowns*) | Für jeden Angriff die defensiven Cooldowns, die jeder Job aktiv hat. |
| **Zeitleiste** (*Descriptive*) | Jeden Angriff mit Zeit, Tags und Beschreibung, als lesbare Zeitleiste des Kampfes. |
| **Mitigation** | Für jeden Angriff die gesamte Mitigation und die Schilde pro Spieler. |
| **Mitigation mit Fähigkeiten** (*Defensive abilities*) | Eine Zeile pro Angriff mit Zeit, Schaden und **Mitigation**: die niedrigste Mitigation und der kleinste Schild der getroffenen Spieler und in Rot, wie viele von ihnen sterben. Zeige darauf, um jeden Spieler zu sehen. Dann eine Spalte pro defensiver Fähigkeit, nach Job gruppiert. Jede Zelle zeigt die Fähigkeit bei diesem Angriff: **grün mit einer Zeit** – für den Angriff zu dieser Zeit eingesetzt; **hellgrün** – noch aktiv von einem früheren Einsatz; **schraffiert** – in Abklingzeit; **gestrichelt** – bereit. Zeit, Angriff, Schaden und Mitigation bleiben sichtbar, wenn du seitlich scrollst. Du kannst **den Plan hier bearbeiten**: Klicke auf eine Zelle, um die Fähigkeit einzusetzen oder den Einsatz zu entfernen. |
| **Erlittener Schaden** | Eine Zeile pro Angriff mit Zeit, Name und Schaden, dann eine Spalte pro Spieler: der Schaden, den der Spieler nach Mitigation und vor Schilden erleidet, und die HP, die übrig bleiben, mit ihrem Anteil an den max. HP (`90k → 30k 25%`). Ein tödlicher Treffer ist rot, mit ☠ und dem Overkill. Bei einem aus FFLogs importierten Angriff steht darunter **Dieser Pull**, dasselbe aus dem Schaden, den dieser Spieler im Pull erlitten hat, und **Geloggt**, was FFLogs aufgezeichnet hat. Zeige auf eine Zelle für die Details. Das sind Schätzungen, der Plan im schlimmsten Fall, wie im Seitenbereich des Angriffs. |
| **Abklingzeit-Nutzung** | Eine Zeile pro Fähigkeit jedes Jobs mit Abklingzeit: der Job, die Fähigkeit, ihre Einsätze im Plan gegen die Einsätze, die vom Pull bis zum letzten Boss-Angriff passen (jeder sobald die Abklingzeit oder eine Aufladung es erlaubt), als *4 von 6*, und jeder Einsatz, der so spät liegt, dass ein späterer nicht mehr passt, als *Drift bei 01:15, verlorene Einsätze: 1*. Klicke auf den Job, die Fähigkeit oder eine Drift, um sie zu öffnen. Nur lesbar. **Fähigkeiten ausblenden, die der Plan nicht nutzt** lässt die Zeilen ungenutzter Fähigkeiten weg. |
| **Pull-Vergleich** | Geöffnet aus der Leiste eines Pull-Vergleichs (**Tabelle**), mit dem Pull im Link: eine Zeile pro geplantem Einsatz mit Job, Fähigkeit, Zeit im Plan, Zeit im Pull und Ergebnis (*Pünktlich*, *6 s zu spät*, *4 s zu früh*, *Verpasst*, *Nicht erreicht*), danach eine Zeile für jeden Einsatz des Pulls, den der Plan nicht hat (*Nicht im Plan*). Folgt der Pull der Zeitleiste des Bosses und ist dem Plan 2 s oder mehr voraus oder läuft ihm so weit hinterher, nennt die Spalte **Shift** (Verschiebung) für jeden Einsatz, um wie viel (*11 s voraus*); die Zeit im Pull bleibt die des Berichts. Klicke auf einen Einsatz, um ihn zu öffnen. Nur lesbar. **Pünktliche Einsätze ausblenden** lässt die pünktlichen Zeilen weg. |
| **Berichtsstatistik** | Geöffnet aus der Leiste der Berichtsstatistik (**Tabelle öffnen**), mit dem Bericht und seinen Pulls im Link: jeder geplante Einsatz über die Pulls, oder die Angriffe, an denen Spieler starben (siehe unten). Nur lesbar. |
| **Versionsunterschiede** | Geöffnet aus **Menü → Versionen** (**Die beiden vergleichen**) oder aus der Leiste eines Vergleichs (**Liste öffnen**), mit den beiden Versionen im Link: eine Zeile pro Unterschied, zuerst die Einstellungen des Plans, die Party und die Sequenzen, dann nach Zeit. **Was** ist der Job, der Boss oder der Plan, **Element** die Fähigkeit, der Angriff, die Phase, die Sequenz oder die Einstellung, **Änderung** sagt *Hinzugefügt*, *Entfernt*, *Verschoben* oder *Geändert* und was sich geändert hat, und die letzten beiden Spalten, was es in jeder Version ist. Nur lesbar. |
| **Spickzettel** | Die Einsätze eines Spielers in zeitlicher Reihenfolge, jeder mit den Boss-Angriffen, für die er gedacht ist (siehe unten). Nur lesbar. |

## Spickzettel

Der **Spickzettel** listet die Einsätze eines Spielers in zeitlicher Reihenfolge, damit jeder Spieler nur seinen Teil des Plans lesen muss: die Zeit zum Drücken, die Fähigkeit (mit dem Symbol des Spielers, auf den sie gelegt wird, wenn sie ein Ziel hat) und **For** (für), die Boss-Angriffe, für die der Einsatz gedacht ist. Jede Fähigkeit, die der Spieler geplant hat, steht darin: defensive Fähigkeiten, Heilungen und der Rest, etwa *Herausforderung* (Provoke) oder eine Arznei. Fähigkeiten, die es auf der Kampfstufe nicht gibt, fehlen.

- **For** bei einer defensiven Fähigkeit: die Angriffe, die treffen, solange ihre Wirkung anhält, und die Spieler treffen, die sie schützt – bei einer für die Party alle, sonst den Spieler, auf den sie gelegt wird. Bei einer Heilung: die Angriffe von 5 s vor bis 5 s nach ihr. Andere Fähigkeiten haben keine.
- Öffne ihn aus der Seitenleiste eines Jobs (**Spickzettel**, auf dem Plan oder in einer Tabelle) oder wie jede andere Tabelle: **Menü → Als Tabelle öffnen**, **Menü → Tabellenansicht** oder das Tabellen-Symbol eines Plans auf der Startseite. **Spieler** unter **Optionen** wählt, wessen Einsätze er listet; zuerst ist es der erste Job der Party.
- Ist unter **Optionen** eine **Phase** gewählt, steht ein Einsatz darin, wenn er in der Phase beginnt oder für einen ihrer Angriffe gedacht ist: Ein Schild, der kurz vor einer Phase für ihren ersten Angriff gedrückt wird, steht im Spickzettel beider Phasen.
- Bei einem von Hand beendeten Einsatz (siehe [Mitigation prüfen](#mitigation)) stehen die Sekunden hinter dem Namen, *Waffengang · 5 s*: So weiß der Spieler, wie lange er halten soll.
- **Menü → Bild** speichert ihn als PNG. Der Titel ist zuerst der Name des Spielers und der Name des Plans.

## Checkpoints

In einem Plan mit einem [Checkpoint](#boss-attacks) hat eine Tabelle in zeitlicher Reihenfolge, auch der Spickzettel, eine Zeile **Checkpoint**, wo der Kampf neu beginnt, auch in ihrem Bild. Die Zeiten danach beginnen wieder bei 0:00; **Uhr beginnt am Checkpoint neu** unter **Optionen** schaltet das aus. Eine Zeit, die du in ihrer Zelle bearbeitest, ist die Zeit seit dem Pull.

## Berichtsstatistik

Die Tabelle **Berichtsstatistik** öffnet sich aus der Leiste der Berichtsstatistik (siehe [Import aus FFLogs](#fflogs)). **Anzeigen** unter **Optionen** wählt, was sie listet:

- **Einsätze**: eine Zeile pro geplantem Einsatz, mit dem Job, der Fähigkeit, ihrer Zeit im Plan, **Pulls** (die Pulls, die ihn erreichten: Sie hatten einen Spieler seines Jobs und machten den Einsatz, oder sie dauerten bis dahin, ohne diesen Teil des Kampfes zu überspringen), wie oft er **pünktlich**, **zu spät**, **zu früh** oder **verpasst** war, und **Avg offset**, dem Durchschnitt der späten und frühen (*+4 s*). Die am häufigsten nicht pünktlichen Einsätze kommen zuerst, dann nach Zeit; ein Einsatz, den kein Pull erreichte, kommt zuletzt. Klicke auf einen Einsatz, um ihn zu öffnen. **Immer pünktliche Einsätze ausblenden** lässt die Einsätze weg, die in jedem Pull, der sie erreichte, pünktlich waren.
- **Tode**: eine Zeile pro Gruppe von Toden, die meisten Tode zuerst: die Zeit (vom ersten Tod der Gruppe bis zum letzten), der Angriff, der tötete, wie FFLogs ihn nennt, die **Deaths** (Tode), die **Pulls**, in denen sie geschahen, die **First deaths** (jeder der erste seines Pulls; Spieler, die im selben Moment starben, zählen alle) und die **Players** (Spieler) mit ihren Jobs.

Die Tabelle liest die Pulls erneut aus ihrem Link, aus dem, was dieser Browser von ihnen behielt, als die Seite des Plans sie las. Jeder Pull wird an der Boss-Zeitleiste des Plans ausgerichtet, außer **Der Zeitleiste des Bosses folgen** ist in der Leiste der Statistik ausgeschaltet.

## In einer Tabelle bearbeiten

In den Tabellen, die mit **Als Tabelle öffnen** geöffnet wurden, kannst du den Plan ändern. Jede Änderung landet im Plan und erreicht die anderen. **Rückgängig** und **Wiederherstellen** in der oberen Leiste (oder Ctrl+Z und Ctrl+Y) nehmen zurück, was du getan hast. Auf einem Handy kann die Tabelle nur gelesen werden.

**Jobs**

- **Job hinzufügen** in der oberen Leiste fügt Jobs oder eine gespeicherte Gruppe hinzu, wie im Plan.
- Um einen Job zu entfernen, zeige auf seine Kopfzeile und klicke auf **×**, oder klicke auf die Kopfzeile und wähle **Entfernen** im Seitenbereich. **Rückgängig** holt ihn zurück.

**Angriffe**

- **Angriff hinzufügen** in der oberen Leiste fügt einen Angriff 10 Sekunden nach dem letzten hinzu, mit demselben kleinen Feld zum Hinzufügen wie im Plan.
- **Angriffs-Chips** in der oberen Leiste zeigt über der Tabelle einen Streifen mit den Angriffen des Plans, jeden einmal. Klicke einen Chip an, um diesen Angriff nach dem ausgewählten Angriff erneut hinzuzufügen, oder 10 Sekunden nach dem letzten, wenn keiner ausgewählt ist. Zeige auf einen Chip, um die Zeilen seiner Kopien zu markieren, und rechtsklicke ihn, um alle auf einmal zu ändern oder zu färben. Der Schalter wird in diesem Browser gespeichert. Auch Sequenzen haben Chips: Ein Klick fügt die ganze Sequenz dort hinzu.
- **Auto-Plan** in der oberen Leiste fügt Mitigation hinzu, bis jeder Treffer jedem Spieler mehr HP lässt als eingestellt, wie im Plan. Mit einem ausgewählten Angriff kann es nur diesen Angriff planen.
- Zeige auf eine Zeile und klicke auf **⋯** an ihrem Anfang, oder klicke mit der rechten Maustaste auf die Zeile, um ihr Menü zu öffnen: **Angriff bearbeiten…**, **Angriff danach einfügen…**, **Angriff duplizieren**, **Angriff wiederholen…**, **Angriff kopieren**, **Nach diesem Angriff einfügen** und **Angriff löschen**. Hier kopierte Angriffe kannst du im Plan einfügen, und umgekehrt.
- Doppelklicke auf die Zeit oder den Namen eines Angriffs, um sie direkt in der Zelle zu ändern. Enter speichert, Esc bricht ab.
- Klicke auf einen Angriff, um ihn auszuwählen. Dann löscht ihn **Delete**, **Enter** bearbeitet ihn, **Ctrl+C** kopiert ihn, **Ctrl+V** fügt nach ihm ein und **Ctrl+D** dupliziert ihn.

**Cooldowns**

- Zeige in der Tabelle **Verteidigung** auf die Zelle eines Jobs und klicke auf **+**: Es listet die Defensiv-Cooldowns dieses Jobs auf, die den Angriff abdecken können. Der gewählte wird zu einem passenden Zeitpunkt vor dem Angriff eingesetzt.
- Zeige in der Tabelle **Erlittener Schaden** auf die Zelle eines Spielers und klicke auf **+**, um ebenso eine seiner Defensiven hinzuzufügen. Die Zeile zeigt sofort die neuen Zahlen.
- Klicke mit der rechten Maustaste auf einen Cooldown und wähle **Cooldown entfernen**, oder klicke ihn an und drücke **Delete**.
- Ziehe das Symbol eines Cooldowns aus der Zeile eines Angriffs in die Zeile eines anderen Angriffs, in derselben Job-Spalte. Die Zeilen, in die es passt, werden grün. Wenn du es loslässt, wird der Cooldown auf einen passenden Zeitpunkt vor diesem Angriff verschoben.
- In **Mitigation mit Fähigkeiten** klickst du auf eine bereite Zelle, um die Fähigkeit vor dem Angriff einzusetzen, oder auf eine grüne, um den Einsatz zu entfernen. Zeige auf eine Zelle, um zu sehen, wann die Fähigkeit eingesetzt wurde und wann sie wieder bereit ist.

## Das Menü einer Tabelle

Eine Tabelle in einem eigenen Tab hat die **Menü**-Schaltfläche (☰) der Zeitleiste, links in der oberen Leiste. Ihre Befehle funktionieren wie auf der Zeitleiste, für die Tabelle:

- **Plan**: **Neu** beginnt einen leeren Plan in derselben Tabelle. **Laden**, **Speichern**, **Exportieren** und **Boss-Vorlagen** funktionieren wie auf der Zeitleiste. Ein als Kopie gespeicherter Plan öffnet sich in derselben Tabelle.
- **Tabellen**: **Auf der Zeitleiste öffnen** zeigt den Plan auf der Zeitleiste, und **Tabelle wechseln** zeigt ihn als andere Tabelle, beides im selben Tab. **Bild** speichert oder kopiert die Tabelle als Bild (siehe unten).
- **FFLogs**: **Importieren** beginnt einen neuen Plan aus einem Kampf eines Berichts und zeigt ihn in derselben Tabelle. **Boss-Angriffe importieren** ersetzt die Boss-Angriffe des Plans durch die eines Berichts, als ein Schritt zum Rückgängigmachen: Die Party und ihre Fähigkeiten bleiben.

Auf einem Handy fehlt das Menü, wie die anderen Schaltflächen, die den Plan ändern.

## Optionen

Mit der Schaltfläche **Optionen** der Tabelle änderst du, was die Tabelle zeigt. Die Optionen hängen von der Tabelle ab, unter anderem:

- **Phase**: zeigt nur eine Phase des Plans statt **Ganzer Kampf**, oder mit **Außerhalb der Phasen** das, was in keiner liegt. Die Option gibt es in einem Plan mit [Phasen](#boss-attacks). Das Bild und der Link der Tabelle folgen ihr, und **Angriff hinzufügen** fügt in dieser Phase hinzu. Eine Markierung in der oberen Leiste nennt die Phase; ihr **×** zeigt wieder den ganzen Kampf. Die Zeiten bleiben wie im ganzen Kampf. **Abklingzeit-Nutzung**, **Berichtsstatistik** und **Versionsunterschiede** zeigen immer den ganzen Kampf;
- **Jobs Filter** und **Columns Filter**: Wähle die Jobs und Spalten, die angezeigt werden;
- **Use Attack Color**: färbt Zeilen in den Farben der Angriffe;
- **Cover Attacks**: zeigt eine Fähigkeit zusätzlich verblasst bei jedem späteren Angriff, den ihr Effekt noch abdeckt;
- **Show Healing**: bezieht Heilfähigkeiten ein. **Healing Detect Range** legt dann fest, wie viele Sekunden vor und nach einem Angriff eine Heilung für ihn zählt;
- **Filter by Ability**: Die Spaltenfilter listen Fähigkeitsnamen statt *solo* und *party*;
- **Add Solo Mitigations**: fügt den Spalten Einzelziel-Mitigation hinzu;
- **Angriffe ausblenden, die niemanden treffen** und **Diesen Pull und geloggten Schaden zeigen**, in **Erlittener Schaden**: lassen die Zeilen von Angriffen weg, die keinen Spieler treffen, und zeigen oder verbergen die Zeilen aus FFLogs.
- **Cell Options** und **Icon Size**: zeigen Symbole, Namen, Zeiten und Ziele in jeder Zelle und legen fest, wie groß die Symbole sind.

In einer Tabelle, die in einem eigenen Tab geöffnet ist, klicke auf einen Spaltenkopf oder eine Zelle, um die Details in der Seitenleiste zu sehen, wie auf der Zeitleiste.

## Die Tabelle als Bild speichern

**Menü → Bild** erstellt ein Bild der Tabelle, um es dort zu posten, wo ein Link nicht reicht, etwa in einem Chat.

- **Titel**: steht über der Tabelle. Er ist zuerst der Name des Plans; lass ihn leer, wenn du keinen willst. Zeigt die Tabelle nur eine Phase, nennt der vorgeschlagene Titel auch sie.
- **Angriffe ohne Mitigation oder Schild ausblenden**: lässt die Zeilen der Angriffe weg, bei denen niemand, den sie treffen, Mitigation oder einen Schild hat.
- **PNG speichern** lädt das Bild herunter. **Kopieren** legt es in die Zwischenablage, um es direkt in einen Chat einzufügen; Browser, die keine Bilder kopieren können, zeigen diese Schaltfläche nicht.

Das Bild zeigt die Tabelle wie auf dem Bildschirm: mit denselben Spalten, Filtern und Optionen. Es zeigt die ganze Tabelle mit allen Zeilen, auch denen, zu denen du scrollen müsstest. Die Schaltflächen zum Bearbeiten fehlen darin.
