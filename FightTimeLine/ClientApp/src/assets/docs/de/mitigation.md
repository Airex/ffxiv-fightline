# Mitigation prüfen

Klicke auf einen Boss-Angriff, um in der Seitenleiste zu sehen, wie gut deine Party dagegen abgesichert ist.

## Mitigation

Eine Tabelle mit einer Zeile pro Spieler, den der Angriff trifft:

- **Reduktion**: die gesamte Schadensreduktion aller Effekte, die aktiv sind, wenn der Angriff trifft;
- **Schild**: Schilde auf diesem Spieler, als Anteil seiner HP;
- **HP-Zuwachs**: zusätzliche maximale HP durch Effekte, falls vorhanden.

Wen der Angriff trifft, hängt von seinen Tags ab. **Tank Buster** trifft das aktuelle Ziel des Bosses, **Share Damage** trifft die Tanks und teilt den Schaden gleichmäßig unter ihnen auf und **AoE** trifft alle. Siehe [Boss-Angriffe und Phasen](#boss-attacks).

Unter der Tabelle listet **Warnings** (Warnungen) Probleme mit diesem Angriff auf:

| Warnung | Bedeutung |
| --- | --- |
| *attack damage is not set* | Trage beim Angriff **Roher Schaden** ein, um HP-Prüfungen zu bekommen. |
| *hp is not set* | Der Spieler hat in seinen Werten keine HP. Siehe [Jobs und Fähigkeiten](#party). |
| *Death. Overkill: …* | Mit dieser Mitigation und diesen Schilden überlebt der Spieler nicht. Die Zahlen zeigen, um wie viel. |
| *Duplicate mitigation* | Derselbe Effekt wird zweimal auf dasselbe Ziel eingesetzt und stapelt sich nicht. |
| *Cant use on self* | Die Fähigkeit kann nur auf jemand anderen eingesetzt werden, aber ihr Ziel ist der Spieler, der sie einsetzt. |
| *No effect: the boss cannot be targeted* | Reflexion, Zermürben, Stumpfsinn oder Zerlegen wird für einen Angriff eingesetzt, der als **Boss nicht anvisierbar** markiert ist, und wirkt dort nicht. |
| *No charge left* | Eine Fähigkeit mit Ladungen, etwa Opfergabe, wird öfter eingesetzt, als ihre Ladungen erlauben. |

Die Zahlen sind Schätzungen aus den Job-Werten und den bekannten Werten der Fähigkeiten. Prüfe sie an einem echten Pull, bevor du dich darauf verlässt.

## Defensiv-Cooldowns

Die Cooldowns, die während des Angriffs aktiv sind, nach Job gruppiert, mit dem Zeitpunkt jedes Einsatzes. Ein Pfeil und ein Symbol zeigen, auf wen eine Einzelziel-Fähigkeit eingesetzt wird. Klicke auf eine Fähigkeit, um sie auf der Zeitleiste auszuwählen.

## Verfügbare Defensiv-Cooldowns

Die Cooldowns, die zu diesem Zeitpunkt **nicht im Recast** sind und noch eingesetzt werden könnten. Klicke auf einen, um ihn zu einem passenden Zeitpunkt vor dem Angriff zu platzieren.

**solo** und **Party** über jeder Liste zeigen Einzelziel- und partyweite Fähigkeiten. Schalte eines davon aus, um die Liste kürzer zu machen.

## Nicht verfügbar

Die Defensiv-Cooldowns, die diesen Angriff nicht abdecken können, ausgegraut und jeweils mit dem Grund: im Recast und bereit zu einer bestimmten Zeit, keine Ladung mehr übrig oder eine Abklingzeit, die mit einer anderen Fähigkeit geteilt wird (etwa Urimpuls und Urflackern). **solo** und **Party** von *Verfügbare Defensiv-Cooldowns* filtern auch diese Liste. Schalte sie mit **Ansicht → Nicht verfügbare Defensiv-Cooldowns** aus.

## Alle Warnungen auf einmal

Wenn der Plan eine Warnung enthält, erscheint oben rechts eine rote ⚠-Schaltfläche. Klicke darauf, um jede Warnung im Kampf in zeitlicher Reihenfolge aufzulisten. Klicke auf eine Warnung zu einem Angriff oder einer Fähigkeit, um das betroffene Element auszuwählen.

## Lücken auf der Zeitleiste erkennen

- **Ansicht → Verfügbarkeitskarte der Fähigkeiten** markiert in jeder Fähigkeitszeile die Zeiten, zu denen die Fähigkeit einsatzbereit ist.
- **Ansicht → Schadens-Buffs-Heatmap** färbt den Hintergrund dort, wo sich die Schadens-Buffs der Party überlagern.
