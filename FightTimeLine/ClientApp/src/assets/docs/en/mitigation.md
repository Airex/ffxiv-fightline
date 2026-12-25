# Checking mitigation

Click a boss attack to see in the side panel how well your party is covered against it.

## Mitigations

A table with one line per player hit by the attack:

- **Mitigation**: the total damage reduction from every effect active when the attack lands;
- **Shield**: shields on that player, as a share of their HP;
- **HP inc.**: extra max HP from effects, if any.

Who is hit is set under **Hits**, in the dialog of the attack or at the top of its side panel: everyone, the players picked, or a stack shared by the players picked. See [Boss attacks and phases](#boss-attacks).

Under the table, **Warnings** lists problems with this attack:

| Warning | Meaning |
| --- | --- |
| *attack damage is not set* | Enter the attack's **Raw damage** to get HP checks. |
| *hp is not set* | The player has no HP in their stats. See [Jobs and abilities](#party). |
| *Death. Overkill: …* | With this mitigation and these shields, the player does not survive. The numbers show by how much. Under it, in the warnings and in the attack's side panel, **Would survive with** lists up to three defensives free at the attack that would each keep the player alive alone, the one that saves with the least to spare first, so the big cooldowns stay free for harder hits. Click one to place it, on the player when it is used on someone else. Its HP left is an estimate. |
| *Close call: …% HP left* | The player survives, with less HP left than the share set under **Settings → Plan defaults → Warnings** (10% at first). Hits in the game vary by a few percent, so treat it as a near miss. |
| *Wasted: no hit on anyone it protects* | A hint, listed only after you turn on **Wasted mitigation** at the top of the warnings (for every plan). While the use is on, no boss attack hits anyone it protects. |
| *Wasted: shield ends with …% left* | A hint, as above, with **Shields carry over between hits** on: more than half of the use's shields is left when they end. |
| *Maybe not needed: all it covers survive without it* | A hint, as above: without this use, everyone it covers survives each hit it covers with more HP left than the close-call share (10% when close calls are off). Each use is tried alone, so two that overlap can both show. A use may still be there for a later hit, damage that varies, or a mistake. |
| *Duplicate mitigation* | The same effect is used twice on the same target and does not stack. |
| *Cant use on self* | The ability can only be used on someone else, but its target is the player using it. |
| *No effect: the boss cannot be targeted* | Reprisal, Feint, Addle or Dismantle is used for an attack marked **Boss can't be targeted**, where it does nothing. |
| *No charge left* | An ability with charges, such as Oblation, is used more often than its charges allow. |
| *Before the recast of … is over* | A use starts before the recast of an earlier use of the same ability, or of one it shares its recast with, is over. Placing by hand does not allow this, but a plan saved before a recast was made longer keeps such a use. |
| *Only within … after …* | A follow-up is used without its parent in the window before it: Divine Caress within 30 s after Temperance, Sun Sign within 30 s after Neutral Sect, Consolation within the Seraph's 22 s, Tempera Grassa within 10 s after Tempera Coat, Improvised Finish within 15 s after Improvisation, Lemure's Slice and Lemure's Scythe within 30 s after Enshroud. |
| *Already used after …* | A second Divine Caress, Sun Sign, Tempera Grassa or Improvised Finish after the same Temperance, Neutral Sect, Tempera Coat or Improvisation, which allows one. |

The numbers are estimates made from the job stats and the abilities' known values. Check them against a real pull before you rely on them.

## Damage taken

Under **Mitigations**, **Damage taken** shows for each player hit:

- **Damage**: the attack's damage after mitigation, before shields;
- **HP left**: what the hit leaves, shields used first, and its share of max HP. A hit that kills is red, with the overkill. Point at it for the player's max HP;
- **Logged**, for an attack imported from FFLogs: the damage FFLogs recorded for the player, after mitigation, before shields.

A player's line is the plan, at its worst case: for an imported attack, the attack's damage is what the hardest-hit player took. Under it, **This pull** does the same calculation from the damage this player took in the imported pull, to compare. Warnings, HP bars and red outlines always use the plan's line. A player with no HP shows —.

## Shields across hits

**Calculation → Shields carry over between hits**, in the top bar, decides how a shield counts when several attacks hit while it is on.

- **On**: each hit drains the shields of the players it hits by the damage left after mitigation, and the next hit counts only what is left. The shield that runs out first is drained first, and a drained shield is gone. **Shield** shows what is left at the hit.
- **Off**: every shield counts in full at every hit.

The setting is kept with the plan, so everyone who opens it or plans with you sees the same deaths. New plans start with it on. Plans saved before it existed open with it off, so their warnings do not change.

## Scholar and Sage shields

A shield that comes from a heal is a share of that heal, so it grows with the healer's stats and with healing buffs.

- **Spreadlo**: place Scholar Deployment Tactics after an Adloquium, while its Galvanize is still on (30 s). The party gets the same Galvanize, from Deployment Tactics until the Adloquium's shield ends. The plan spreads it to every player for the hits after Deployment Tactics.
- **Critlo**: a critical Adloquium (or Manifestation, under Seraphism) gives a bigger Galvanize, plus Catalyze, a second shield of the same size, on its target only. Deployment Tactics spreads Galvanize, not Catalyze. Turn on **Critical** in the side panel of the Adloquium.
- **Recitation**: the first Adloquium, Manifestation, Concitation, Indomitability or Excogitation after it is critical by itself. Its **Critical** switch shows on and cannot be changed.
- **Sage**: a critical Eukrasian Diagnosis gives a bigger shield, plus Differential Diagnosis, a second shield of the same size. Pick its **Target** and turn on **Critical** in its side panel.
- How much bigger a critical heal is depends on the healer's **Critical hit** stat, under **Heals and shields** in the job's stats. A value below the level's base counts as the base: a critical heal is then 1.4 times a normal one.

## Ending an effect by hand

Some abilities last only as long as the player lets them: *Passage of Arms* lasts 18 s, but is often held for a few seconds, for one attack. **Ends after**, in the side panel of the use, says after how many seconds the player ends the effect. From then on the effect counts for nothing: in the mitigation, the warnings, the tables and the cheat sheet. Empty, the effect lasts its full time.

These abilities have it:

- **Held, until you let go**: *Passage of Arms*, *Collective Unconscious*, *Improvisation*, *Flamethrower*;
- **Set off early**: *Earthly Star*, *Macrocosmos*, *Horoscope*, *Liturgy of the Bell*, *Wildfire*;
- **Left, by the player or the party**: *Cover*, *Sacred Soil*, *Asylum*, *Ley Lines*;
- **Ended by another ability**: *Mage's Ballad*, *Army's Paeon* and *The Wanderer's Minuet* by the next song, *Enshroud* by *Communio*.

On the timeline you can also drag the end of the effect: point at the bar, or select it, and drag the handle at the end of the coloured part. The seconds show beside it, and **Esc** puts it back. Dragged to its full time, the use is no longer ended by hand. A line on the bar marks where a use is ended by hand; **View → Mark uses ended by hand** switches it off.

The recast does not change. Neither does the moment a heal is counted: *Earthly Star*, *Macrocosmos*, *Horoscope* and *Liturgy of the Bell* count from the press, whenever they are set off.

## HP across hits

By default every hit starts from full HP, as if the healers topped everyone up in between. When a player is not healed before a hit, mark it: that hit then starts from the HP the player's previous hit left, and a death shows where the HP runs out.

- With **View → HP Bars** on, click a player's bar to mark the hit, and click it again to take the mark away. Ctrl+click marks the hit for everyone it reaches. A small chain links a marked bar to the one before.
- In the side panel of the attack, the chain button next to each player in **Mitigations** does the same, also with the bars off.

The marks are kept with the attack in the plan, and count whether the bars are shown or not. Boss templates are saved without them.

Where a chain of marked hits ends, the next hit starts from full HP again, so the healers must bring back what the chain took first. The side panel of that attack shows it under **Healing needed**: each player's HP to heal and the time since the chain's last hit, and for the party the total and the healing per second it takes. A player the chain kills needs a raise first. FTL does not model healing, so this is the gap to fill, not a check against what your healers can do. All of it is an estimate: hits vary by a few percent, and vulnerability stacks are not counted.

## Defensives

The cooldowns that are active during the attack, grouped by job, with the time each is used. An arrow and an icon show who a single-target ability is used on. Click an ability to select it on the timeline.

## Available defensives

The cooldowns that are **not on recast** at this time and could still be used. Click one to place it at a good time before the attack.

**solo** and **party** above each list show single-target and party-wide abilities. Turn either off to make the list shorter.

## Not available

The defensives that cannot cover this attack, greyed out, each with why: on recast and ready at a given time, no charge left, or a recast shared with another ability (such as Bloodwhetting and Nascent Flash). **solo** and **party** of *Available defensives* filter this list too. Turn it off with **View → Unavailable defensives**.

## All warnings at once

When the plan has any warning, a red ⚠ button appears at the top right. Click it to list every warning in the fight, in time order. Click a warning about an attack or an ability to select it.

At the top, **Plan health** sums the plan up: **Deaths**, **Close calls** and, with **Wasted mitigation** on, **Wasted uses**. Click a number to list only those warnings; click it again, or **Show all**, to list every warning. **Under half used** counts the abilities the plan uses, but less than half as often as their cooldown allows (unused abilities are not counted); click it to open the **Cooldown use** table. **Hardest hit** names the attack that leaves a player the least of max HP, a death first, and who it is; click it to select the attack. Fold the summary with its header: it stays folded.

## Auto-plan

**Auto-plan**, under **Tools** in the toolbar (in a table, in its top bar), adds defensives for you: import or add the boss attacks, set up the party, press **Plan**. It adds abilities until every hit leaves each player above the HP you set. It looks for enough mitigation, not the most, so the big defensives stay free where they are not needed.

- **Preset**: **Safe** keeps 50% HP on raidwides, **Average** 25%, **Limit break** 5% (HP gets low, but nobody dies). Change anything and **Save as…** to keep your own preset in this browser.
- **Goal**: the HP to keep after a raidwide and after any other hit (tankbusters, stacks, hits on picked players), in percent of max HP; **Plan for harder hits by** a few percent, as real hits vary; and, if you want, **Most mitigation on a player**, a cap it never goes over (shields do not count for it).
- **Which attacks**: the whole fight, a time range, or the attacks selected on the timeline.
- **Players**: untick a player and it adds no uses for them; it still keeps them above the HP you set.
- **Abilities**: **Short recasts** tries party defensives on raidwides and personal ones on other hits, the shortest first; **Party defensives** and **Personal** try those first on every hit. Healer GCD shields can be left out, and any ability can be switched off. Invulnerabilities and Cover start off: FTL counts Cover as no damage to the target and does not move the hit onto the paladin.
- **How it runs**: plan the hardest hits first (they get the big defensives) or in time order; keep the uses already in the plan, replace what an earlier auto-plan added, or plan from empty.

Everything it adds is one step: **Undo** takes it all back. **Plan again** with other settings replaces the last run. The dialog lists the hits it could not get above the HP you set and why: no damage number, nothing free, the cap, or not enough free; click one to select it. The plan keeps the settings it was last auto-planned with, and the dialog opens on them next time. Uses it added are marked as auto-planned until you change their settings. Abilities that come after another one, such as Divine Caress, are not added on their own.

It is an estimate on top of an estimate: hits vary by a few percent, and vulnerability stacks are not counted.

## Seeing gaps on the timeline

- **View → Abilities Availability Map** marks, on each ability row, the times when the ability is ready to use.
- **View → Damage Buffs Heatmap** colours the background where party damage buffs overlap.
