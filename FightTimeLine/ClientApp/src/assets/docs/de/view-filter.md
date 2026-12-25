# Optionen für Filter und Ansicht

Beide Menüs ändern nur, was du siehst, niemals den Plan selbst. Deine Auswahl wird in diesem Browser für jeden Plan gespeichert, und ein gespeicherter Plan behält den Filter und die Ansicht, mit denen er gespeichert wurde.

## Filter

Wenn der Filter etwas ausblendet, zeigt die Schaltfläche **Filter** eine Zahl: wie viele Fähigkeitstypen, Tags, Quellen und Schadensarten ausgeschaltet sind. Oben im Panel steht dasselbe, und **Alles anzeigen** holt alles zurück.

### Fähigkeitstypen

Blende Fähigkeitszeilen nach Typ ein oder aus. Die Typen sind unter **Verteidigung**, **Schaden**, **Heilung** und **Sonstiges** gruppiert. Das Kontrollkästchen einer Gruppe schaltet die ganze Gruppe, und **Alle** und **Keine** schalten jeden Typ.

**Unbenutzte anzeigen** zeigt auch Fähigkeiten, die nirgends im Plan eingesetzt werden. Schalte es aus, um den Plan kurz zu halten und nur das Eingesetzte zu zeigen.

Um das nur für einen Job festzulegen, nutze den Filter des Jobs. Siehe [Jobs und Fähigkeiten](#party).

### Boss-Angriffe

- **Tags**: zeigt nur die Angriffe mit den ausgewählten Tags. **Sonstige** steht für die Angriffe ohne Tag.
- **Quelle**: zeigt nur die Angriffe der ausgewählten Gegner. Sie wird aufgeführt, wenn die Angriffe des Plans ihren Gegner nennen. **Sonstige** steht für die Angriffe ohne Gegner.
- **Schadensart**: blendet Angriffe vom Typ *Magisch*, *Physisch* und *Elementlos* ein oder aus.
- **Angriffszeiten aus FFLogs**: Bei importierten Kämpfen werden die Angriffe des Bosses entweder nach den Cast-Ereignissen des Bosses (**Cast**) oder nach dem Schaden, den deine Party erlitten hat (**Schaden**), getimt. Wechsle zwischen beiden. [Pinned](#boss-attacks)-Angriffe werden in beiden Fällen angezeigt. Sie werden aufgeführt, wenn der Plan importierte Angriffe hat. Den Standard legst du unter **Einstellungen → FFLogs-Import** fest.

### Kampfstufe

Plane auf Stufe 50, 60, 70, 80, 90 oder 100. Jobs haben dann nur die Fähigkeiten und Eigenschaften dieser Stufe, sodass du ältere Inhalte so planen kannst, wie sie heute mit Stufensynchronisierung gespielt werden. Auch die Werte der Jobs, die noch Standardwerte sind, folgen der Stufe, siehe [Jobs und Fähigkeiten](#party).

### Voreinstellungen

Eine Voreinstellung speichert, wie der Plan aussieht: den Filter, die Ansichtsoptionen und für jeden Job seine ausgeblendeten Zeilen, kompakten Zeilen und die Reihenfolge der Zeilen. Mit Voreinstellungen wechselst du zum Beispiel zwischen einem Layout „nur Tanks“ oder „nur Heiler“ und dem vollständigen Plan.

- Klicke auf **Neu**, gib einen Namen ein und klicke auf **Speichern**, um das jetzige Aussehen des Plans als Voreinstellung zu behalten.
- Wähle eine Voreinstellung in der Liste aus, um sie anzuwenden: ihren Filter, ihre Ansichtsoptionen und die Zeilen jedes Jobs.
- Was du danach änderst, ändert die Voreinstellung nicht. Klicke auf **Aktualisieren**, um das jetzige Aussehen des Plans in der ausgewählten Voreinstellung zu speichern.
- **An Plan anhängen** speichert die ausgewählte Voreinstellung im Plan selbst, damit alle, die den Plan öffnen, sie nutzen können.
- **Verwalten** öffnet **Einstellungen → Voreinstellungen**, wo du Voreinstellungen umbenennst und löschst.

Voreinstellungen werden in diesem Browser gespeichert.

Wenn du eine Voreinstellung auswählst, wird an den Link der Seite `?preset=<name>` angehängt. Ein gespeicherter Plan, der mit diesem Link geöffnet wird, startet mit angewendeter Voreinstellung, wenn die Voreinstellung an den Plan angehängt oder in diesem Browser gespeichert ist.

## Ansicht

Jede Option hat ein kleines Bild von dem, was sie zeichnet. Das Bild ist farbig, solange die Option eingeschaltet ist.

| Option | Was sie zeigt |
| --- | --- |
| **Kompakte Ansicht** | Zeichnet jede Fähigkeitszeile schmaler, damit mehr auf den Bildschirm passt. |
| **Gruppe oben** | Lässt die Zeilen der Gruppe direkt unter der Boss-Zeile beginnen. Ohne die Option stehen die Zeilen, wenn sie die Zeitleiste nicht füllen, unten an der Zeitskala, und der freie Platz liegt zwischen der Boss-Zeile und der Gruppe; mit ihr bleibt der freie Platz unten. Anfangs aus. |
| **Uhr beginnt am Checkpoint neu** | Nach einem [Checkpoint](#boss-attacks) zeigen Zeitskala, Tooltips, Seitenleisten und Warnungen die Zeit seit dem Checkpoint, wie die Uhr im Spiel. Ohne die Option zählen die Zeiten ab dem Pull. Eingetippte Zeiten zählen immer ab dem Pull. In einem Plan ohne Checkpoint ändert sie nichts. Eine Tabelle hat dafür einen eigenen Schalter unter **Optionen**. Anfangs ein. |
| **Vertikale Boss-Angriffe** | Schreibt die Angriffsnamen des Bosses senkrecht, was hilft, wenn viele Angriffe dicht beieinander liegen. |
| **Angriffsfarben** | Was der Punkt vor dem Namen eines Boss-Angriffs zeigt: **Schadensart** (rot für physisch, blau für magisch, wie bisher), **Trifft** (ganze Gruppe, gezielt oder sammeln, siehe [Boss-Angriffe und Phasen](#boss-attacks)) oder **Keine**. Die Farben legst du unter **Einstellungen → Farben** fest. Anfangs Schadensart. |
| **Angriffs-Chips** | Ein Streifen über der Boss-Zeile mit den Angriffen des Plans als Chips, jeder einmal. Klicke einen Chip an und doppelklicke dann auf die Boss-Zeile, um diesen Angriff erneut hinzuzufügen; rechtsklicke ihn, um alle seine Kopien auszuwählen, zu ändern oder zu färben. Siehe [Boss-Angriffe und Phasen](#boss-attacks). Anfangs aus. |
| **Phasen im Partybereich** | Zeichnet die Phasenbänder auch hinter den Zeilen der Party, nicht nur auf der Boss-Zeile. |
| **Schadens-Buffs-Heatmap** | Schattiert den Hintergrund, wo Schadens-Buffs der Party aktiv sind. Wo sich mehrere überlagern, ist die Schattierung dunkler, sodass du siehst, wo deine Buffs zusammenfallen. |
| **Mitigationskurve** | Eine Zeile unter den Boss-Angriffen: die Mitigation, die jeder Spieler im Verlauf hat, eine Linie für physischen und eine für magischen Schaden, darunter schattiert die Schilde als Anteil der HP. Sie nimmt den Spieler mit der geringsten, sodass der eigene Cooldown eines Tanks sie nicht anhebt. Die Linie des Schadenstyps des nächsten Angriffs ist kräftig gezeichnet. Jeder Angriff mit Schaden ist eine Spitze: blass bis zu seinem Rohschaden, voll bis zu dem, was die Mitigation übrig lässt. Fahre über einen Abschnitt oder eine Spitze für die Zahlen. Der Boss-Bereich wächst um die Zeile. Anfangs aus. |
| **Verfügbarkeitskarte der Fähigkeiten** | Markiert in jeder Fähigkeitszeile, wann die Fähigkeit einsatzbereit ist. |
| **OGCD-Angriffe als Punkte** | Zeichnet Schadens-oGCDs, die keinen Status hinterlassen, als Punkte statt als Balken. |
| **Farbige Wirkdauern** | Färbt den Effektteil jedes Balkens nach seinem Typ (Schild, Mitigation, Buff …). Die Farben kannst du unter **Einstellungen → Farben** wählen. |
| **Status als Zeilen** | Wenn eine Fähigkeit mehrere Status vergibt, wird jeder als eigene Linie innerhalb des Balkens gezeichnet. |
| **Von Hand beendete Einsätze markieren** | Eine Linie im Balken, wo der Effekt eines Einsatzes von Hand beendet wird, siehe [Mitigation prüfen](#mitigation). Sie erscheint erst, wenn ein Einsatz von Hand beendet wird. Zu Beginn an. |
| **Geladene hervorheben** | Markiert die Fähigkeitseinsätze, die aus einem FFLogs-Import stammen, damit du sie von denen unterscheiden kannst, die du hinzugefügt hast. |
| **HP-Balken** | Bei jedem Treffer ein kleiner Balken in der Zeile jedes getroffenen Spielers: verbleibende HP in Grün, fehlende HP in Grau (rot, wenn der Treffer tötet), der verbleibende Schild in Orange vom linken Rand und darüber der erlittene Schaden. Alle Balken sind gleich breit, jeder Teil ist also ein Anteil an den maximalen HP dieses Spielers. Treffer in derselben Sekunde ergeben einen Balken. Zeige auf einen Balken, um die Zahlen zu sehen. Auf dem Handy ist jeder Balken ein Punkt: grün, wenn der Spieler überlebt, rot, wenn er stirbt. Klicke auf einen Balken, um zu markieren, dass der Spieler vor dem Treffer nicht geheilt wird (siehe [Mitigation prüfen](#mitigation)). Anfangs aus. |
| **Knappe Treffer** | Umrandet den HP-Balken eines Treffers bernsteinfarben, den ein Spieler mit wenig HP übersteht: weniger als der Anteil unter **Einstellungen → Plan-Standards → Warnungen** (anfangs 10 %). Auf dem Handy ist der Punkt bernsteinfarben. Dieselben Treffer stehen in den Warnungen. Anfangs aus. |
| **Tödliche Angriffe** | Umrandet auf der Zeitleiste und in den Tabellen jeden Boss-Angriff rot, der mindestens einen Spieler tötet, und nennt im Tooltip, wer stirbt. Es sind dieselben Tode, die die Liste der Warnungen zeigt. Anfangs an. |
| **Pull-Vergleich** | Solange der Plan mit einem FFLogs-Pull verglichen wird (**Menü → FFLogs → Mit Pull vergleichen**), ein Strich auf der Zeile jeder Fähigkeit zur Zeit jedes Einsatzes im Pull: grün pünktlich, orange zu spät oder zu früh, rot umrandet zur geplanten Zeit, wenn verpasst, grau umrandet zur geplanten Zeit, wenn nicht erreicht, grau, wenn nicht im Plan. Folgt der Pull der Zeitleiste des Bosses, steht ein Strich so weit vom geplanten Einsatz entfernt, wie der Pull gegenüber dem Boss zu spät oder zu früh war. Das Öffnen eines Vergleichs schaltet es nur für diesen Tab ein. Anfangs aus. |
| **Berichtsstatistik** | Solange der Plan gegen die Pulls eines Berichts zusammengefasst wird (**Menü → FFLogs → Berichtsstatistik**), ein Strich auf der Zeile jeder Fähigkeit bei jedem geplanten Einsatz, den ein Pull erreichte: grün, wenn in jedem Pull pünktlich, orange, wenn in manchen nicht, rot, wenn in den meisten nicht; und ein dunkelroter Strich auf der Boss-Zeile, wo Spieler starben, auf der Zeitleiste des Plans, wenn die Pulls der des Bosses folgen. Das Öffnen der Statistik schaltet sie nur für diesen Tab ein. Anfangs aus. |
| **Versionsunterschiede** | Solange eine Version mit dem Plan verglichen wird (**Menü → Versionen → Vergleichen**), ein Strich auf der Zeile jeder Fähigkeit: gestrichelt und hohl, wo ein verschobener Einsatz in der Version war, hohl, wo ein entfernter war, gefüllt, wo einer hinzukam; auf der Boss-Zeile dasselbe für Angriffe, mit einem gefüllten orangen Strich bei einem geänderten Angriff. Das Starten eines Vergleichs schaltet es nur für diesen Tab ein. Anfangs aus. |
| **Nicht verfügbare Defensiv-Cooldowns** | Listet in der Seitenleiste eines Angriffs die Defensiv-Cooldowns, die ihn nicht abdecken können, und warum. Standardmäßig an. |

Die ersten sechs stehen unter **Layout**, die nächsten vier unter **Hinter den Zeilen**, die nächsten elf unter **Fähigkeitsbalken** und die letzte unter **Seitenleiste**.

Den Standardfilter und die Standardansicht für neue Pläne legst du unter **Einstellungen → Plan-Standards** fest.
