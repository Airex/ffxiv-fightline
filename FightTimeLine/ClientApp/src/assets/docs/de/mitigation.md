# Mitigation prüfen

Klicke auf einen Boss-Angriff, um in der Seitenleiste zu sehen, wie gut deine Party dagegen abgesichert ist.

## Mitigation

Eine Tabelle mit einer Zeile pro Spieler, den der Angriff trifft:

- **Mitigation**: die gesamte Mitigation aller Effekte, die aktiv sind, wenn der Angriff trifft;
- **Schild**: Schilde auf diesem Spieler, als Anteil seiner HP;
- **HP-Zuwachs**: zusätzliche maximale HP durch Effekte, falls vorhanden.

Wen der Angriff trifft, legst du unter **Trifft** fest, im Dialog des Angriffs oder oben in seiner Seitenleiste: alle, die gewählten Spieler oder Sammeln, geteilt von den gewählten Spielern. Siehe [Boss-Angriffe und Phasen](#boss-attacks).

Unter der Tabelle listet **Warnings** (Warnungen) Probleme mit diesem Angriff auf:

| Warnung | Bedeutung |
| --- | --- |
| *attack damage is not set* | Trage beim Angriff **Roher Schaden** ein, um HP-Prüfungen zu bekommen. |
| *hp is not set* | Der Spieler hat in seinen Werten keine HP. Siehe [Jobs und Fähigkeiten](#party). |
| *Death. Overkill: …* | Mit dieser Mitigation und diesen Schilden überlebt der Spieler nicht. Die Zahlen zeigen, um wie viel. Darunter, in den Warnungen und im Seitenpanel des Angriffs, listet **Würde überleben mit** bis zu drei Verteidigungen, die beim Angriff frei sind und den Spieler jede allein am Leben halten, die knappste zuerst, damit die großen Abklingzeiten für härtere Treffer frei bleiben. Ein Klick setzt sie, auf den Spieler, wenn sie auf jemand anderen gewirkt wird. Die übrigen HP sind eine Schätzung. |
| *Close call: …% HP left* | Der Spieler überlebt mit weniger HP als dem Anteil unter **Einstellungen → Plan-Standards → Warnungen** (anfangs 10 %). Treffer im Spiel schwanken um einige Prozent: Sieh es als knapp verfehlten Tod. |
| *Wasted: no hit on anyone it protects* | Ein Hinweis, nur gelistet, wenn du oben in den Warnungen **Verschwendete Mitigation** einschaltest (für jeden Plan). Solange der Einsatz wirkt, trifft kein Boss-Angriff jemanden, den er schützt. |
| *Wasted: shield ends with …% left* | Ein Hinweis wie oben, mit **Schilde über mehrere Treffer** an: Mehr als die Hälfte der Schilde des Einsatzes ist übrig, wenn sie enden. |
| *Maybe not needed: all it covers survive without it* | Ein Hinweis wie oben: Ohne diesen Einsatz überlebt jeder Abgedeckte jeden abgedeckten Treffer mit mehr HP als dem Anteil für knappe Treffer (10 %, wenn knappe Treffer aus sind). Jeder Einsatz wird allein getestet, daher können zwei überlappende beide erscheinen. Ein Einsatz kann trotzdem für einen späteren Treffer, schwankenden Schaden oder einen Fehler da sein. |
| *Duplicate mitigation* | Derselbe Effekt wird zweimal auf dasselbe Ziel eingesetzt und stapelt sich nicht. |
| *Cant use on self* | Die Fähigkeit kann nur auf jemand anderen eingesetzt werden, aber ihr Ziel ist der Spieler, der sie einsetzt. |
| *No effect: the boss cannot be targeted* | Reflexion, Zermürben, Stumpfsinn oder Zerlegen wird für einen Angriff eingesetzt, der als **Boss nicht anvisierbar** markiert ist, und wirkt dort nicht. |
| *No charge left* | Eine Fähigkeit mit Ladungen, etwa Opfergabe, wird öfter eingesetzt, als ihre Ladungen erlauben. |
| *Before the recast of … is over* | Ein Einsatz beginnt, bevor die Wiederverwendung eines früheren Einsatzes derselben Fähigkeit, oder einer Fähigkeit, mit der sie ihre Wiederverwendung teilt, abgelaufen ist. Von Hand lässt sich das nicht platzieren, aber ein Plan, der gespeichert wurde, bevor eine Wiederverwendung länger wurde, behält einen solchen Einsatz. |
| *Only within … after …* | Eine Folgefähigkeit wird ohne ihre Ausgangsfähigkeit im Zeitfenster davor eingesetzt: Göttliche Umarmung innerhalb von 30 s nach Linderung, Sonnenzeichen innerhalb von 30 s nach Neutral, Seelentrost innerhalb von 22 s nach Seraph-Beschwörung, solange Seraph da ist, Fette Tempera innerhalb von 10 s nach Tempera-Schicht, Improvisiertes Finale innerhalb von 15 s nach Tanzimprovisation, Lemurenschlitzer und Lemurensense innerhalb von 30 s nach Lemurenschleier. |
| *Already used after …* | Eine zweite Göttliche Umarmung, ein zweites Sonnenzeichen, eine zweite Fette Tempera oder ein zweites Improvisiertes Finale nach derselben Linderung, demselben Neutral, derselben Tempera-Schicht oder derselben Tanzimprovisation, die jeweils nur eine erlauben. |

Die Zahlen sind Schätzungen aus den Job-Werten und den bekannten Werten der Fähigkeiten. Prüfe sie an einem echten Pull, bevor du dich darauf verlässt.

## Erlittener Schaden

Unter **Mitigation** zeigt **Erlittener Schaden** für jeden getroffenen Spieler:

- **Schaden**: der Schaden des Angriffs nach Mitigation, vor Schilden;
- **HP übrig**: was der Treffer übrig lässt, Schilde zuerst verbraucht, und sein Anteil an den max. HP. Ein tödlicher Treffer ist rot, mit dem Overkill. Zeige darauf für die max. HP des Spielers;
- **Geloggt**, bei einem aus FFLogs importierten Angriff: der Schaden, den FFLogs für den Spieler aufgezeichnet hat, nach Mitigation, vor Schilden.

Die Zeile eines Spielers ist der Plan im schlimmsten Fall: Bei einem importierten Angriff ist sein Schaden das, was der am härtesten getroffene Spieler erlitten hat. Darunter rechnet **Dieser Pull** dasselbe mit dem Schaden, den dieser Spieler im importierten Pull erlitten hat, zum Vergleich. Warnungen, HP-Balken und rote Umrandungen nutzen immer die Zeile des Plans. Ein Spieler ohne HP zeigt —.

## Schilde über mehrere Treffer

**Berechnung → Schilde über mehrere Treffer** in der oberen Leiste legt fest, wie ein Schild zählt, wenn mehrere Angriffe treffen, solange er aktiv ist.

- **An**: Jeder Treffer verbraucht die Schilde der getroffenen Spieler um den Schaden, der nach der Mitigation übrig bleibt, und der nächste Treffer zählt nur den Rest. Der Schild, der zuerst ausläuft, wird zuerst verbraucht, und ein verbrauchter Schild ist weg. **Schild** zeigt, was beim Treffer übrig ist.
- **Aus**: Jeder Schild zählt bei jedem Treffer voll.

Die Einstellung wird mit dem Plan gespeichert, sodass alle, die ihn öffnen oder mit dir planen, dieselben Tode sehen. Neue Pläne starten mit „An“. Pläne, die gespeichert wurden, bevor es die Einstellung gab, öffnen mit „Aus“, damit sich ihre Warnungen nicht ändern.

## Schilde von Gelehrtem und Weisen

Ein Schild aus einer Heilung ist ein Anteil dieser Heilung: Er wächst mit den Werten des Heilers und mit Heilungs-Buffs.

- **Spreadlo**: Setze Dislokation des Gelehrten nach ein Adloquium, solange dessen Schild noch besteht (30 s). Die Gruppe bekommt denselben Schild, von Dislokation bis zum Ende des Schilds von Adloquium. Der Plan verteilt ihn für die Treffer nach Dislokation auf alle Spieler.
- **Critlo**: Ein kritisches Adloquium (oder Manifestation unter Seraphenlehre) gibt einen größeren Schild und dazu einen zweiten, gleich großen Schild, nur dem Ziel. Dislokation verteilt den ersten, nicht den zweiten. Schalte **Kritisch** im Seitenbereich des Adloquium ein.
- **Raffinesse**: Das erste Adloquium, die erste Manifestation, Übermut, Unbezwingbarkeit oder Weise Voraussicht danach ist von selbst kritisch. Sein Schalter **Kritisch** ist an und lässt sich nicht ändern.
- **Weiser**: Eine kritische Eukratische Diagnose gibt einen größeren Schild und dazu einen zweiten, gleich großen Schild. Wähle ihr **Ziel** und schalte **Kritisch** in ihrem Seitenbereich ein.
- Wie viel größer eine kritische Heilung ist, hängt vom Wert **Critical Hit** des Heilers ab, unter **Heilungen und Schilde** in den Werten des Jobs. Ein Wert unter dem Grundwert der Stufe zählt als Grundwert: Eine kritische Heilung ist dann 1,4-mal so groß wie eine normale.

## Einen Effekt von Hand beenden

Manche Fähigkeiten dauern nur so lange, wie der Spieler sie lässt: *Waffengang* dauert 18 s, wird aber oft nur ein paar Sekunden für einen Angriff gehalten. **Endet nach** in der Seitenleiste des Einsatzes sagt, nach wie vielen Sekunden der Spieler den Effekt beendet. Ab dann zählt der Effekt nicht mehr: in der Mitigation, den Warnungen, den Tabellen und dem Spickzettel. Ist das Feld leer, dauert der Effekt seine volle Zeit.

Diese Fähigkeiten haben die Einstellung:

- **Gehalten, bis du loslässt**: *Waffengang*, *Numinosum*, *Tanzimprovisation*, *Flammenwerfer*;
- **Früher ausgelöst**: *Irdischer Stern*, *Makrokosmos*, *Horoskop*, *Glockenspiel*, *Wildfeuer*;
- **Vom Spieler oder der Party verlassen**: *Deckung*, *Geweihte Erde*, *Refugium*, *Ley-Linien*;
- **Durch eine andere Fähigkeit beendet**: *Ballade des Weisen*, *Hymne der Krieger* und *Menuett des Wanderers* durch das nächste Lied, *Lemurenschleier* durch *Communio*.

Auf der Zeitleiste kannst du das Ende des Effekts auch ziehen: Zeige auf den Balken oder wähle ihn aus und ziehe den Griff am Ende des farbigen Teils. Daneben stehen die Sekunden, und **Esc** setzt ihn zurück. Bis zur vollen Dauer gezogen, ist der Einsatz nicht mehr von Hand beendet. Eine Linie im Balken markiert, wo ein Einsatz von Hand beendet wird; **Ansicht → Von Hand beendete Einsätze markieren** schaltet sie aus.

Die Wiederverwendung ändert sich nicht. Auch der Zeitpunkt, zu dem eine Heilung gezählt wird, bleibt: *Irdischer Stern*, *Makrokosmos*, *Horoskop* und *Glockenspiel* zählen ab dem Drücken, wann immer sie ausgelöst werden.

## HP über mehrere Treffer

Standardmäßig beginnt jeder Treffer mit vollen HP, als hätten die Heiler dazwischen alle aufgefüllt. Wird ein Spieler vor einem Treffer nicht geheilt, markiere ihn: Dieser Treffer beginnt dann mit den HP, die der vorige Treffer des Spielers übrig ließ, und ein Tod zeigt, wo die HP ausgehen.

- Mit **Ansicht → HP-Balken** klickst du auf den Balken eines Spielers, um den Treffer zu markieren, und noch einmal, um die Markierung zu entfernen. Strg+Klick markiert den Treffer für alle, die er erreicht. Eine kleine Kette verbindet einen markierten Balken mit dem davor.
- In der Seitenleiste des Angriffs macht die Ketten-Schaltfläche neben jedem Spieler unter **Mitigation** dasselbe, auch ohne die Balken.

Die Markierungen werden mit dem Angriff im Plan gespeichert und zählen, ob die Balken angezeigt werden oder nicht. Boss-Vorlagen werden ohne sie gespeichert.

Wo eine Kette markierter Treffer endet, beginnt der nächste Treffer wieder mit vollen HP, also müssen die Heiler vorher zurückbringen, was die Kette genommen hat. Die Seitenleiste dieses Angriffs zeigt das unter **Nötige Heilung**: die zu heilenden HP jedes Spielers und die Zeit seit dem letzten Treffer der Kette, und für die Party die Summe und die Heilung pro Sekunde, die dafür nötig ist. Ein Spieler, den die Kette tötet, braucht zuerst ein Wiederbeleben. FTL modelliert keine Heilung, das ist also die zu füllende Lücke, kein Abgleich mit dem, was deine Heiler schaffen. Alles ist eine Schätzung: Treffer schwanken um einige Prozent, und Verwundbarkeits-Stapel werden nicht gezählt.

## Defensiv-Cooldowns

Die Cooldowns, die während des Angriffs aktiv sind, nach Job gruppiert, mit dem Zeitpunkt jedes Einsatzes. Ein Pfeil und ein Symbol zeigen, auf wen eine Einzelziel-Fähigkeit eingesetzt wird. Klicke auf eine Fähigkeit, um sie auf der Zeitleiste auszuwählen.

## Verfügbare Defensiv-Cooldowns

Die Cooldowns, die zu diesem Zeitpunkt **nicht im Recast** sind und noch eingesetzt werden könnten. Klicke auf einen, um ihn zu einem passenden Zeitpunkt vor dem Angriff zu platzieren.

**solo** und **Party** über jeder Liste zeigen Einzelziel- und partyweite Fähigkeiten. Schalte eines davon aus, um die Liste kürzer zu machen.

## Nicht verfügbar

Die Defensiv-Cooldowns, die diesen Angriff nicht abdecken können, ausgegraut und jeweils mit dem Grund: im Recast und bereit zu einer bestimmten Zeit, keine Ladung mehr übrig oder eine Abklingzeit, die mit einer anderen Fähigkeit geteilt wird (etwa Urimpuls und Urflackern). **solo** und **Party** von *Verfügbare Defensiv-Cooldowns* filtern auch diese Liste. Schalte sie mit **Ansicht → Nicht verfügbare Defensiv-Cooldowns** aus.

## Alle Warnungen auf einmal

Wenn der Plan eine Warnung enthält, erscheint oben rechts eine rote ⚠-Schaltfläche. Klicke darauf, um jede Warnung im Kampf in zeitlicher Reihenfolge aufzulisten. Klicke auf eine Warnung zu einem Angriff oder einer Fähigkeit, um das betroffene Element auszuwählen.

Oben fasst **Plan-Zustand** den Plan zusammen: **Tode**, **Knappe Treffer** und, mit **Verschwendete Mitigation** an, **Verschwendete Einsätze**. Klicke auf eine Zahl, um nur diese Warnungen zu listen; klicke noch einmal oder auf **Alle zeigen**, um wieder alle zu listen. **Unter der Hälfte genutzt** zählt die Fähigkeiten, die der Plan nutzt, aber weniger als halb so oft, wie ihre Abklingzeit erlaubt (ungenutzte zählen nicht); ein Klick öffnet die Tabelle **Abklingzeit-Nutzung**. **Härtester Treffer** nennt den Angriff, der einem Spieler den kleinsten Anteil seiner max. HP lässt, einen Tod zuerst, und wen er trifft; ein Klick wählt den Angriff aus. Klappe die Zusammenfassung über ihre Überschrift zu: Sie bleibt zugeklappt.

## Auto-Plan

**Auto-Plan** unter **Werkzeuge** in der Werkzeugleiste (in einer Tabelle in ihrer oberen Leiste) fügt Mitigation für dich hinzu: Boss-Angriffe importieren oder anlegen, Party aufstellen, **Planen** drücken. Es fügt Fähigkeiten hinzu, bis jeder Treffer jedem Spieler mehr HP lässt als eingestellt. Es sucht genug Mitigation, nicht das Maximum, damit die großen Defensiv-Fähigkeiten frei bleiben, wo sie nicht gebraucht werden.

- **Voreinstellung**: **Sicher** behält bei Treffern auf die ganze Gruppe 50 % HP, **Mittel** 25 %, **Limitrausch** 5 % (die HP werden knapp, aber niemand stirbt). Ändere etwas und wähle **Speichern als…**, um eine eigene Voreinstellung in diesem Browser zu behalten.
- **Ziel**: die HP, die nach einem Treffer auf die ganze Gruppe und nach jedem anderen Treffer (Tankbuster, Sammeln, gezielte Treffer) bleiben sollen, in Prozent der max. HP; **Für stärkere Treffer planen um** einige Prozent, weil echte Treffer schwanken; und auf Wunsch **Höchste Mitigation pro Spieler**, eine Obergrenze, die nie überschritten wird (Schilde zählen nicht dazu).
- **Welche Angriffe**: der ganze Kampf, ein Zeitraum oder die auf der Zeitleiste ausgewählten Angriffe.
- **Spieler**: Für einen abgewählten Spieler wird nichts eingeplant; er wird trotzdem über den eingestellten HP gehalten.
- **Fähigkeiten**: **Kurze Wiederverwendung** versucht Party-Mitigation bei Treffern auf die ganze Gruppe und persönliche Defensiv-Fähigkeiten bei anderen Treffern, die kürzesten zuerst; **Party-Mitigation** und **Persönlich** versuchen diese bei jedem Treffer zuerst. GCD-Schilde der Heiler lassen sich weglassen, und jede Fähigkeit lässt sich abschalten. Unverwundbarkeiten und Deckung sind zuerst aus: FTL rechnet Deckung als keinen Schaden für das Ziel und verschiebt den Treffer nicht auf den Paladin.
- **Ablauf**: die härtesten Treffer zuerst planen (sie bekommen die großen Defensiv-Fähigkeiten) oder der Zeit nach; die Einsätze im Plan behalten, ersetzen, was ein früherer Auto-Plan hinzugefügt hat, oder leer neu planen.

Alles, was hinzugefügt wird, ist ein Schritt: **Rückgängig** nimmt alles zurück. **Neu planen** mit anderen Einstellungen ersetzt den letzten Lauf. Der Dialog listet die Treffer, die nicht über die eingestellten HP kommen, und warum: kein Schadenswert, nichts frei, die Obergrenze oder nicht genug frei; ein Klick wählt den Angriff aus. Der Plan behält die Einstellungen des letzten Auto-Plans, und der Dialog öffnet sich das nächste Mal damit. Hinzugefügte Einsätze gelten als automatisch geplant, bis du ihre Einstellungen änderst. Fähigkeiten, die nur nach einer anderen kommen, etwa Göttliche Umarmung, werden nicht allein hinzugefügt.

Es ist eine Schätzung auf einer Schätzung: Treffer schwanken um einige Prozent, und Verwundbarkeits-Stapel werden nicht berücksichtigt.

## Lücken auf der Zeitleiste erkennen

- **Ansicht → Verfügbarkeitskarte der Fähigkeiten** markiert in jeder Fähigkeitszeile die Zeiten, zu denen die Fähigkeit einsatzbereit ist.
- **Ansicht → Schadens-Buffs-Heatmap** färbt den Hintergrund dort, wo sich die Schadens-Buffs der Party überlagern.
