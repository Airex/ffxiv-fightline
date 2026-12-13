# Rotationsplaner

Der Rotationsplaner ist eine eigene Seite, getrennt von den Plänen. Du baust die Rotation eines Jobs, indem du seine Fähigkeiten in eine Reihenfolge bringst, und die Seite spielt sie durch: wann jede Fähigkeit beginnt, wie viel Schaden sie macht, welche Status und Balken sie hinterlässt und was schiefgeht. Es gibt ihn für die vier Tanks auf Stufe 100: **Paladin, Krieger, Dunkelritter und Revolverklinge**. Die anderen Jobs folgen.

Öffne ihn auf der Startseite mit **Rotationsplaner** (Taste `R`).

## Die Seite

- **Obere Leiste.** Der Job (ein Klick auf sein Symbol beginnt eine neue Rotation für einen anderen Job), der Name der Rotation, **Rotationen** (die gespeicherten), *Rückgängig*/*Wiederherstellen*, **Optimieren**, **Kampf und Werte**, **Ansicht**, Zoom, **Teilen** und diese Hilfe.
- **Zahlen.** Die geschätzten DPS, der Attacke-Wert pro Sekunde, dasselbe für Opener und Schleife, dein GCD und die Zahl der Warnungen.
- **Spur.** Die Rotation im Zeitverlauf. Waffenfertigkeiten und Zauber liegen auf der Schiene, Fähigkeiten stehen erhöht dazwischen. Darunter liegen Zeilen für deine Status, die Buffs der Gruppe, deine Balken und den Schaden.
- **Fähigkeitenleiste.** Die Fähigkeiten des Jobs in drei Gruppen: Waffenfertigkeiten und Zauber (GCD), Fähigkeiten (oGCD), Defensiv-Cooldowns und anderes.
- **Seitenleiste.** Die ausgewählte Fähigkeit, oder die Liste der Warnungen, wenn nichts ausgewählt ist.

## Eine Rotation bauen

- **Ziehe** eine Fähigkeit aus der Leiste auf die Spur. Eine Linie zeigt, wohin sie kommt.
- **Klicke** eine Fähigkeit in der Leiste an, um sie nach der ausgewählten einzufügen, oder am Ende.
- **Nach dem Pull** zählt die **Reihenfolge** der Fähigkeiten. Ihre Zeiten legst du nicht fest: Jede beginnt, sobald das Spiel es erlaubt.
- **Vor dem Pull** zählt die **Zeit**. Lege eine Fähigkeit links von *Pull* ab, ziehe sie, um sie zu verschieben, oder wähle sie aus und trage die Sekunden in der Seitenleiste ein.
- **Verschiebe** eine Fähigkeit durch Ziehen. **Entferne** sie mit `Delete`, indem du sie zurück auf die Leiste ziehst, oder mit **Entfernen** in der Seitenleiste.
- Manche Fähigkeiten haben einen Schalter in der Seitenleiste. Bei *Schwärzeste Nacht* ist es, ob der Schild bricht, was Dunkle Künste gibt.
- **Mit dem üblichen Opener beginnen** füllt eine leere Rotation mit dem gängigen Opener des Jobs.

## Die Regeln, nach denen gespielt wird

- **Ein GCD wird nie verzögert.** Eine Fähigkeit wird nur dazwischengeschoben, wenn ihre Animation vorbei ist, sobald die nächste Waffenfertigkeit beginnen kann. Also **passen zwei Fähigkeiten zwischen zwei GCDs**, oder eine Arznei und eine. Eine dritte wird rot markiert und ausgelassen, sie schiebt den GCD nicht nach hinten. *Animationssperre* unter **Kampf und Werte** legt fest, wie lange eine Fähigkeit dauert.
- Eine Fähigkeit, deren Abklingzeit noch läuft, wartet darauf, solange sie noch vor den nächsten GCD passt. Wenn nicht, wird sie markiert und ausgelassen.
- Eine Waffenfertigkeit, der ein Balken oder ein Status fehlt, wird markiert und ausgelassen, ebenso eine Fähigkeit ohne das, was sie braucht.
- **Warnungen** nennen, was Schaden kostet, ohne falsch zu sein: eine Waffenfertigkeit außerhalb ihrer Kombo, ein Balken über seinem Maximum, ein Status wie Dunkle Seite, der ausgelaufen ist.
- Klicke eine Warnung an, um die Fähigkeit zu sehen, um die es geht.

Der Schaden wird aus den Tooltips gezählt: der Attacke-Wert jedes Treffers, mal dem, was deine Status und die Buffs der Gruppe dazugeben. **DPS** rechnet das mit deinen Werten in Schaden um. Kritische und direkte Treffer zählen im Durchschnitt, Auto-Angriffe, Schaden über Zeit und Begleiter sind enthalten. Die Formeln stammen aus der Community, nicht vom Spiel selbst, lies die DPS also als **Schätzung**. Zwei Rotationen lassen sich damit gut vergleichen, ein Log trifft sie nicht auf die Stelle genau.

## Opener und Schleife

Eine Rotation hat einen **Opener**, der einmal gespielt wird, und eine **Schleife**, die sich bis zum Ende des Kampfes wiederholt.

- Ziehe die Fahne **Schleife** vom Ende der Spur auf eine Fähigkeit: Dort beginnt die Schleife. Oder wähle eine Fähigkeit aus und klicke auf **Schleife hier beginnen**.
- Die Wiederholungen der Schleife sind blasser gezeichnet. Es sind dieselben Fähigkeiten, du änderst sie also im ersten Durchgang.
- Die Zahlen oben nennen Opener und Schleife getrennt, mit der Länge eines Durchgangs und der Zahl der Durchgänge.
- Eine Warnung aus einem späteren Durchgang nennt den Durchgang. Eine Schleife, die einmal funktioniert, muss es beim zweiten Mal nicht: Eine Abklingzeit ist nicht vorbei, oder der Balken reicht nicht.
- Eine **Arznei** in der Schleife ist die Ausnahme. Ihre Abklingzeit ist länger als eine Schleife, also wird sie in den Durchgängen getrunken, in denen sie bereit ist, und in den anderen übersprungen, ohne Warnung.

## Gruppen-Buffs

Buffs, die deinen Schaden erhöhen, liegen auf der Spur, in den Zeilen unter **Gruppen-Buffs**.

- Klicke auf **+**, um einen hinzuzufügen: einen Schadens-Buff eines Jobs der Gruppe, oder **einen eigenen Buff**, bei dem du festlegst, was er zum ausgeteilten Schaden, zur kritischen und zur direkten Trefferrate dazugibt, wie lange er hält und wie oft er wiederkommt.
- **Ziehe** einen Balken, um diesen Einsatz zu verschieben. Der erste Einsatz nimmt alle mit. Ein späterer lässt sich nur nach hinten schieben, und die Einsätze danach wandern mit: Ein spät genutzter Buff kommt spät wieder.
- Klicke auf den Namen eines Buffs, um seinen ersten Einsatz zu ändern, ihn auszuschalten oder zu entfernen.
- **Kampf und Werte → Gruppen-Buffs** fügt die Buffs eines ganzen Jobs auf einmal hinzu, zu den Zeiten, zu denen sie in einem Opener üblich sind.
- Buffs für einen einzelnen Spieler, etwa für den Tanzpartner oder eine Karte des Astrologen, sind zunächst ausgeschaltet.

## Kampf und Werte

- **Kampf**: seine Länge, wie viele Gegner deine Angriffe treffen, die Animationssperre und die **Downtime**, in der der Boss nicht anvisierbar ist. In der Downtime warten Fähigkeiten, die den Boss treffen, und nichts macht Schaden.
- **Werte**: die Werte aus deinem Charakterfenster. Sie ändern die DPS-Schätzung und den GCD, nicht, welche Rotation besser ist. *Gruppenbonus* gibt die 5 % einer vollen Gruppe dazu.
- **Arznei**: welche Stufe du trinkst.

## Optimieren

- **Verbessern** behält deine Rotation und probiert kleine Änderungen: eine Fähigkeit ein paar Plätze früher oder später, eine Schadensfähigkeit oder die Arznei, wo eine passt, eine Waffenfertigkeit statt einer anderen, ein nicht nutzbarer Schritt wird entfernt. Eine Änderung bleibt, wenn der Schaden steigt, und alle Änderungen werden aufgelistet. Defensiv-Cooldowns bleiben, wo du sie hingelegt hast. Es ist ein einziger Schritt zum Rückgängigmachen.
- **Auffüllen** fügt Fähigkeiten nach den vorhandenen hinzu, bis zu der Zeit, die du für den Opener angibst, oder der Länge für die Schleife. Es probiert die Waffenfertigkeiten des Jobs und ihre Weaves, einen GCD nach dem anderen, und behält die besten Linien. Auch die Arznei wird platziert, Defensiv-Cooldowns nie.

Beide suchen, sie beweisen nichts: Das Ergebnis ist eine gute Rotation, nicht immer die beste. Sie richten sich nach dem Kampf, den du eingestellt hast, füge also zuerst die Buffs der Gruppe hinzu.

## Ansicht

**Ansicht** schaltet Teile der Spur ein und aus: die Namen der Fähigkeiten, die Zeilen für Status, Gruppen-Buffs, Balken und Schaden, die Schattierung hinter der Rotation, solange ein Gruppen-Buff aktiv ist, und die Wiederholungen der Schleife. Die Auswahl bleibt in diesem Browser.

## Speichern und Teilen

- Eine Rotation wird mit ihrer ersten Änderung in **diesem Browser** gespeichert und steht unter **Rotationen**. Sie liegt nicht in deinem Konto.
- **Teilen** kopiert einen Link, der die ganze Rotation enthält. Er öffnet sich für alle, ohne Konto. Eine Rotation aus einem Link bleibt nur, wenn du sie änderst oder auf **In meinen Rotationen behalten** klickst.
- **Rotationen** exportiert außerdem eine Rotation in eine Datei, importiert eine, legt eine Kopie an und leert den Opener, die Schleife oder alles.

## Was die Modelle auslassen

- Eine Arznei braucht etwa 1,1 Sekunden bis zur nächsten Fähigkeit, eine Fähigkeit 0,65 Sekunden, wenn du es nicht änderst.
- Die voreingestellten Werte entsprechen etwa Ausrüstung der Gegenstandsstufe 790 ohne Materia. Trage deine eigenen ein.
- **Dunkelritter.** Schwärzeste Nacht gibt Dunkle Künste 2 Sekunden nach dem Einsatz, wenn du sagst, dass der Schild bricht. Wann er wirklich bricht, hängt vom Boss ab. Die Treffer von Schattenschemen kommen 6,8 Sekunden nach dem Einsatz und dann alle 2,2 Sekunden. Sie nehmen die Arznei mit, die beim Einsatz aktiv war, aber nicht Dunkle Seite.
- **Paladin.** MP werden nicht gezählt: Einem Paladin gehen sie in einer normalen Rotation nicht aus, also fehlen sie hier nie.
- **Krieger.** Solange Saat des Chaos aktiv ist, zeigt das Spiel Inneres Chaos an der Stelle von Niedermähen, also ist Niedermähen dann nicht nutzbar. Jedes Niedermähen auf einem Stapel von Urbefreiung zählt für Urbeben: Das dritte erlaubt es.
- **Revolverklinge.** Blutpatronen lässt den Balken 30 Sekunden lang 6 Patronen fassen. Was am Ende über 3 liegt, geht verloren.
