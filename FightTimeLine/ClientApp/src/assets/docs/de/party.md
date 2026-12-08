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

- ihre Zeit und die Beschreibung der Fähigkeit aus dem Spiel;
- **Eingesetzt auf**: bei Fähigkeiten, die auf eine Person gewirkt werden, jeder Einsatz der Fähigkeit und ihr Ziel. Klicke auf eine Zeit, um dorthin zu springen;
- **Abgedeckt**: die Boss-Angriffe, die treffen, während ihr Effekt aktiv ist;
- **Abgedeckte OGCDs**: bei Schadens-Buffs die oGCDs, die deine Party innerhalb des Buffs einsetzt;
- **Einstellungen** für diesen einen Einsatz. Ändere sie und klicke dann auf **Speichern**:
  - **Target** (Ziel): auf wen die Fähigkeit eingesetzt wird, etwa das Ziel einer Einzelziel-Mitigation oder eines Schildes;
  - **Note** (Notiz): freier Text für deine Party, angezeigt in der Seitenleiste und in den [Tabellen](#tables);
  - **Activated in** (aktiviert nach): eine Verzögerung in Sekunden, bevor der Status beginnt;
  - **Shield?**, **Critical**, **Changes target** und andere Schalter, für Fähigkeiten, deren Effekt davon abhängt.

Welche Einstellungen erscheinen, hängt von der Fähigkeit ab.

## Die Fähigkeitszeile

Klicke links auf den Namen einer Fähigkeit, um ihre Beschreibung zu sehen und:

- **Kompakte Ansicht**: zeichnet die Zeile schmaler. Ein Doppelklick auf den Namen bewirkt dasselbe.
- **Ausblenden**: blendet die Zeile aus. Im Panel des Jobs stellst du sie wieder her.
- **Leeren**: entfernt jeden Einsatz dieser Fähigkeit.

## Der Job

Klicke links auf den Namen eines Jobs, um Folgendes zu sehen:

- **Entfernen**: entfernt den Job und alles, was er einsetzt.
- **Kompakte Ansicht**: zeichnet alle seine Zeilen schmaler.
- **Werte**: Main attribute (Hauptattribut), Weapon damage (Waffenschaden), Tenacity (Unbeugsamkeit), Critical Hit (Kritischer Treffer), Determination (Entschlossenheit), Direct Hit (Direkter Treffer) und HP. Klicke auf **Bearbeiten**, um die Werte deiner eigenen Ausrüstung einzugeben. Sie werden verwendet, um die Größe von Schilden und Heilungen zu schätzen und um zu bestimmen, wie viel Schaden der Job übersteht. Jeder Job beginnt mit typischen Werten für seine Rolle.
- **Ausgeblendete Fähigkeiten**: die Zeilen, die du ausgeblendet hast. Klicke bei einer auf ×, um sie wieder anzuzeigen, oder auf **Alle wiederherstellen**.
- **Filter**: blendet Fähigkeitstypen nur für diesen Job ein oder aus. Ein Kontrollkästchen, das weder an noch aus ist, folgt dem Haupt-[Filter](#view-filter). Klicke auf **Zurücksetzen**, um dahin zurückzukehren.

Ziehe den Namen eines Jobs nach oben oder unten, um die Reihenfolge der Jobs zu ändern. Doppelklicke darauf, um den Job zusammenzuklappen.

## Tanks und das Ziel des Bosses

Das Ziel des Bosses ist für Tankbuster und Mitigation, die nur auf Tanks wirkt, wichtig. Doppelklicke auf die leere Zeile eines Tanks, um ihn zum ersten Ziel des Bosses zu machen. Platziere *Herausforderung* (Provoke) beim anderen Tank, um das Ziel ab diesem Zeitpunkt zu wechseln. Damit eine Herausforderung das Ziel nicht wechselt, schalte ihre Einstellung **Changes target** aus.
