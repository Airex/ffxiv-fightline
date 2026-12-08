# Optionen für Filter und Ansicht

Beide Menüs ändern nur, was du siehst, niemals den Plan selbst. Deine Auswahl wird in diesem Browser für jeden Plan gespeichert, und ein gespeicherter Plan behält den Filter und die Ansicht, mit denen er gespeichert wurde.

## Filter

### Fähigkeitstypen

Blende Fähigkeitszeilen nach Typ ein oder aus: Einzelziel- und Party-Verteidigung, Schadens-Buffs, oGCD-Schaden, Heilung und Heilungs-Buffs, Utility und Feindseligkeit. Das Kontrollkästchen ganz oben schaltet alle ein oder aus.

**Unbenutzte anzeigen** zeigt auch Fähigkeiten, die nirgends im Plan eingesetzt werden. Schalte es aus, um den Plan kurz zu halten und nur das Eingesetzte zu zeigen.

Um das nur für einen Job festzulegen, nutze den Filter des Jobs. Siehe [Jobs und Fähigkeiten](#party).

### Boss-Angriffe

- **Boss-Angriffs-Tags**: zeigt nur die Angriffe mit den ausgewählten Tags.
- **Boss-Angriffsquelle**: zeigt nur die Angriffe der ausgewählten Gegner, in Kämpfen mit mehr als einem Gegner.
- **Boss-Schadensart**: blendet Angriffe vom Typ *Magisch*, *Physisch* und *Elementlos* ein oder aus.
- **FFLogs-Angriffsquelle**: Bei importierten Kämpfen werden die Angriffe des Bosses entweder nach den Cast-Ereignissen des Bosses (**Cast**) oder nach dem Schaden, den deine Party erlitten hat (**Schaden**), getimt. Wechsle zwischen beiden. [Pinned](#boss-attacks)-Angriffe werden in beiden Fällen angezeigt. Den Standard legst du unter **Einstellungen → FFLogs** fest.

### Kampfstufe

Plane auf Stufe 50, 60, 70, 80, 90 oder 100. Jobs haben dann nur die Fähigkeiten und Eigenschaften dieser Stufe, sodass du ältere Inhalte so planen kannst, wie sie heute mit Stufensynchronisierung gespielt werden.

### Voreinstellungen

Eine Voreinstellung speichert, wie der Plan aussieht: den Filter, die Ansichtsoptionen und für jeden Job seine ausgeblendeten Zeilen, kompakten Zeilen und die Reihenfolge der Zeilen. Mit Voreinstellungen wechselst du zum Beispiel zwischen einem Layout „nur Tanks“ oder „nur Heiler“ und dem vollständigen Plan.

- Gib unten in der Liste einen Namen in das Feld ein und klicke auf **Speichern**. Um eine Voreinstellung zu ändern, wähle sie aus und klicke dann auf **Aktualisieren**.
- Wähle eine Voreinstellung aus, um sie anzuwenden.
- **Attach preset to timeline** (Voreinstellung an die Zeitleiste anhängen) speichert die ausgewählte Voreinstellung im Plan selbst, damit alle, die den Plan öffnen, sie nutzen können.

Voreinstellungen werden in diesem Browser gespeichert. Lösche sie unter **Einstellungen → Voreinstellungen**.

Wenn du eine Voreinstellung auswählst, wird an den Link der Seite `?preset=<name>` angehängt. Ein gespeicherter Plan, der mit diesem Link geöffnet wird, startet mit angewendeter Voreinstellung, wenn die Voreinstellung an den Plan angehängt oder in diesem Browser gespeichert ist.

## Ansicht

| Option | Was sie zeigt |
| --- | --- |
| **Phasen im Partybereich** | Zeichnet die Phasenbänder auch hinter den Zeilen der Party, nicht nur auf der Boss-Zeile. |
| **Schadens-Buffs-Heatmap** | Schattiert den Hintergrund, wo Schadens-Buffs der Party aktiv sind. Wo sich mehrere überlagern, ist die Schattierung dunkler, sodass du siehst, wo deine Buffs zusammenfallen. |
| **OGCD-Angriffe als Punkte** | Zeichnet Schadens-oGCDs, die keinen Status hinterlassen, als Punkte statt als Balken. |
| **Vertikale Boss-Angriffe** | Schreibt die Angriffsnamen des Bosses senkrecht, was hilft, wenn viele Angriffe dicht beieinander liegen. |
| **Kompakte Ansicht** | Zeichnet jede Fähigkeitszeile schmaler, damit mehr auf den Bildschirm passt. |
| **Geladene hervorheben** | Markiert die Fähigkeitseinsätze, die aus einem FFLogs-Import stammen, damit du sie von denen unterscheiden kannst, die du hinzugefügt hast. |
| **Verfügbarkeitskarte der Fähigkeiten** | Markiert in jeder Fähigkeitszeile, wann die Fähigkeit einsatzbereit ist. |
| **Farbige Wirkdauern** | Färbt den Effektteil jedes Balkens nach seinem Typ (Schild, Mitigation, Buff …). Die Farben kannst du unter **Einstellungen → Farben** wählen. |
| **Status als Zeilen** | Wenn eine Fähigkeit mehrere Status vergibt, wird jeder als eigene Linie innerhalb des Balkens gezeichnet. |

Den Standardfilter und die Standardansicht für neue Pläne legst du unter **Einstellungen → Allgemein** fest.
