# Rotation planner

The rotation planner is a page of its own, apart from plans. You build the rotation of one job by putting its abilities in order, and the page plays it: when each ability starts, what it deals, which statuses and gauges it leaves, and what goes wrong. It works at level 100 for the four tanks, the six melee DPS and the three ranged physical DPS: **Paladin, Warrior, Dark Knight, Gunbreaker, Monk, Dragoon, Ninja, Samurai, Reaper, Viper, Bard, Machinist and Dancer**. The other jobs follow.

Open it from its place on the home page: **Open the planner** (key `R`), a job under **Start a rotation**, or one of **Your rotations**.

## The page

- **Top bar.** The job (click its icon to start a new rotation for another job), the name of the rotation, **Rotations** (the ones you saved), *Undo*/*Redo*, **Optimize**, **Fight and stats**, **View**, zoom, **Share** and this help.
- **Numbers.** The estimated DPS, the potency a second, the same for the opener and the loop, your GCD, and the count of warnings.
- **Track.** The rotation over time. Weaponskills and spells sit on the rail, abilities are raised over it between them. Under it are lanes for your statuses, the party's buffs, your gauges and the damage.
- **Ability bar.** The job's abilities, in three groups: weaponskills and spells (GCD), abilities (oGCD), and defensives and others.
- **Side panel.** The selected ability, or the list of warnings when nothing is selected.

## Building a rotation

- **Drag** an ability from the bar onto the track. A line shows where it will go.
- **Click** an ability on the bar to add it after the selected one, or at the end.
- **After the pull** abilities go by their **order**. You do not set their times: each starts as soon as the game allows.
- **Before the pull** abilities go by **time**. Drop one to the left of *Pull*, drag it to move it, or select it and type the seconds in the side panel.
- **Move** an ability by dragging it. **Remove** it with `Delete`, by dragging it back onto the bar, or with **Remove** in the side panel.
- Some abilities have a switch in the side panel. For *The Blackest Night* it is whether the shield breaks, which gives Dark Arts. For a weaponskill that deals more from the rear or the flank it is whether it hit from that side: it does unless you switch it off.
- **Start from the usual opener** fills an empty rotation with the job's common opener. A job with several (Monk, Ninja, Bard, Machinist) lists them under **Start from an opener**. An opener made for a GCD, as the Bard's are, sets your skill speed to the lowest that gives it when you pick it; you can change it back under **Fight and stats**.

## The rules it plays by

- **A GCD is never delayed.** An ability is woven only if its animation is over when the next weaponskill can start. So **two abilities fit between two GCDs**, and a potion counts as one of them. A third is marked in red and left out, it does not push the GCD back. *Animation lock* under **Fight and stats** sets how long an ability takes.
- Not every GCD is 2.5 seconds. A Monk's and a Ninja's are shorter by a trait, Fuka and Swiftscaled shorten them while they last, and some weaponskills take a time of their own: a Reaper's reapings 1.5 seconds, a Ninja's ninjutsu 2 to 3 with its mudras. The track draws each as long as it is.
- An ability on its recast waits for it as long as it still fits before the next GCD. If it does not, it is marked and left out.
- A weaponskill that needs a gauge or a status it does not have is marked and left out, and so is an ability used without what it needs.
- A status that runs out at the pull is still up for an action used at the pull: Reassemble 5 seconds before the pull counts for the weaponskill at the pull. In the fight, a status that runs out as an action is used is over for it.
- **Warnings** tell what costs damage without being wrong: a weaponskill used out of its combo, gauge lost over its cap, a status such as Darkside that dropped.
- Click a warning to see the ability it is about.

Damage is counted from the tooltips: the potency of each hit, times what your statuses and the party's buffs add. **DPS** turns that into damage with your stats. Critical and direct hits count at their average, and auto-attacks, damage over time and pets are in it. The formulas are the community's, not the game's own, so read the DPS as an **estimate**. It compares two rotations well, it will not match a log to the digit.

## Opener and loop

A rotation has an **opener**, played once, and a **loop**, played again and again to the end of the fight.

- Drag the **Loop** flag from the end of the track onto an ability: the loop starts there. Or select an ability and click **Start the loop here**.
- The repeats of the loop are drawn faded. They are the same abilities, so you change them in the first pass.
- The numbers at the top give the opener and the loop apart, with the length of one pass and how many passes fit.
- A warning from a later pass says which pass. A loop that works once may not work the second time: a recast is not back, or the gauge is short.
- A **potion** in the loop is the exception. Its recast is longer than a loop, so it is drunk in the passes where it is ready and passed over in the others, without a warning.

## Party buffs

Buffs that raise your damage are on the track, in the lanes under **Party buffs**.

- Click **+** to add one: a damage buff of a party job, or **a buff of your own**, for which you set what it adds to the damage dealt, the critical hit rate and the direct hit rate, how long it lasts and how often it comes back.
- **Drag** a bar to move that use. Dragging the first use moves them all. A later use can only be held back, and the uses after it move with it: a buff used late comes back late.
- Click the name of a buff to change when it is first used, switch it off, or remove it.
- **Fight and stats → Party buffs** adds the buffs of a whole job at once, at the times they usually go out in an opener.
- Buffs given to one player, such as a dancer's partner or an astrologian's card, start switched off.

## Fight and stats

- **Fight**: its length, how many enemies your attacks hit, the animation lock, and **downtime**, when the boss cannot be targeted. In downtime abilities that hit the boss wait and nothing deals damage.
- **Stats**: the values of your character window. They change the DPS estimate and the GCD, not which rotation is better. *Party bonus* adds the 5% of a full party.
- **Potion**: which grade you drink.

## Optimize

- **Improve** keeps your rotation and tries small changes: an ability a few places earlier or later, a damage ability or the potion where one fits, one weaponskill for another, a step that cannot be used taken out. It keeps a change when the damage goes up, and lists what it changed. Defensives stay where you put them. It is one step to undo.
- **Fill** adds abilities after the ones that are there, up to the time you give for the opener or the length you give for the loop. It tries the job's weaponskills and weaves one GCD at a time and keeps the best lines. It places the potion too, and never adds a defensive.
- A loop that Fill writes may come out a few GCDs shorter or longer than you asked. A Dragoon's ten weaponskills do not go into two minutes a whole number of times, and a loop that ends in the middle of a combo could not start again. Where nothing repeats as it is, Fill moves the first passes into the opener and loops what follows.

Both search, they do not prove: the result is a good rotation, not always the best one. They follow the fight you set, so add the party's buffs first.

## View

**View** switches parts of the track on and off: the names of the abilities, the lanes of statuses, party buffs, gauges and damage, the shade behind the rotation while a party buff is up, and the repeats of the loop. The choice is kept in this browser.

## Saving and sharing

- A rotation is saved in **this browser** with its first change, and listed under **Rotations**. It is not in your account.
- **Share** copies a link that carries the whole rotation. It opens for anyone, without an account. A rotation opened from a link is kept only when you change it or click **Keep it in my rotations**.
- **Rotations** also exports a rotation to a file, imports one, makes a copy, and clears the opener, the loop or everything.

## What the models leave out

- An ability takes 0.5 seconds before the next one unless you change it, and so does a potion.
- The default stats are about what item level 790 gear gives without materia. Enter your own.
- **Chance.** An effect that comes by chance comes here as whole procs at its average rate: each chance adds to a count you do not see, and when the count reaches one the effect happens once and one is taken off. A proc that comes while its status is up is lost, as in the game. A Monk's chakra is the exception: see Monk.
- **Dark Knight.** The Blackest Night gives Dark Arts 2 seconds after its use, if you say the shield breaks. When it really breaks depends on the boss. Living Shadow's hits come 6.8 seconds after its use and then every 2.2 seconds. They take the potion that was up when it was used, and not Darkside.
- **Paladin.** MP is not counted: a Paladin does not run out in a normal rotation, so nothing is ever short of it here.
- **Warrior.** While Nascent Chaos is up the game shows Inner Chaos in place of Fell Cleave, so Fell Cleave cannot be used then. Each Fell Cleave used on a stack of Inner Release counts toward Primal Wrath: the third allows it.
- **Gunbreaker.** Bloodfest lets the gauge hold 6 cartridges for 30 seconds. What is over 3 when it ends is lost.
- **Positionals.** A weaponskill hits from its side unless its step says it missed. True North is on the bar and changes nothing here.
- **Your own party buff.** Battle Litany, Brotherhood, Dokumori and Arcane Circle are abilities of your rotation when you play their job. You place them yourself, and they are not offered under Party buffs.
- **Dragoon.** The jumps take longer than other abilities: High Jump and Dragonfire Dive 0.8 seconds, Stardiver 1.6, so Stardiver is woven alone.
- **Monk.** In the game a chakra opens by chance. Here a weaponskill opens the part of one that its critical hit chance gives, so the gauge fills by fractions. Under Brotherhood the party adds half a chakra a second, which is a party of eight. The fight starts with five. The openers have Form Shift before the pull, which Dragon Kick needs, and the Forbidden Chakra whenever five chakra are open. Celestial Revolution always opens the Lunar Nadi.
- **Ninja.** A ninjutsu is one step with its mudras in it, and speed does not shorten it. It takes 0.8 seconds after its mudras before the next action, so one ability fits after it. The three ninjutsu of Ten Chi Jin are steps of their own. The shadow of Bunshin deals its damage with your own buffs.
- **Samurai.** Meditate, and Kenki from being hit under Tengentsu, are not counted.
- **Reaper.** Plentiful Harvest counts on all eight stacks of Immortal Sacrifice, six seconds after Arcane Circle. Soulsow has no cast time before the pull.
- **Viper.** Vicewinder starts a GCD of 3 seconds, like the Coils after it.
- **Bard.** Hawk's Eye comes on every third weaponskill that can give it, since each has a chance of 35%. A song gives a Repertoire on four of its ticks out of five, since each has a chance of 80%. A song ticks every 3 seconds from its use, 15 times in its 45 seconds. When Barrage and Hawk's Eye are both up, Refulgent Arrow and Shadowbite spend Barrage, and Hawk's Eye stays. Fill sings the Wanderer's Minuet, Mage's Ballad and Army's Paeon in this order and in no other, Mage's Ballad 43 seconds after the Wanderer's Minuet, Army's Paeon 86 seconds after it and the next Wanderer's Minuet 120 seconds after it, each at the first place an ability fits from then. You can place the songs anywhere yourself. Army's Muse ends Army's Ethos. Fill uses Battle Voice, Radiant Finale and Raging Strikes only in the 7.5 seconds after the Wanderer's Minuet, Battle Voice and Radiant Finale first, and Radiant Finale waits for it even when it is ready sooner. A loop Fill makes for the Bard is as long as the songs or one weaponskill longer. The openers add Pitch Perfect and Heartbreak Shot where their charts leave them to you, and the Adjusted Standard Opener's first Heartbreak Shot is used 0.5 seconds before the pull.
- **Machinist.** Blazing Shot and Auto Crossbow take a GCD of 1.5 seconds, which speed does not shorten. Automaton Queen takes all of the Battery Gauge, and her hits grow with it in a straight line, from the potency of their tooltips at 50 to twice that at 100. She uses Arm Punch five times, from 5.6 seconds after you call her and every 1.5 seconds, then Pile Bunker at 13.6 and Crowned Collider at 16.1 seconds; that timing is the community's (xivgear.app). Queen Overdrive drops the Arm Punches still to come and brings Pile Bunker forward to its use, Crowned Collider 2.5 seconds after. Wildfire deals its damage with the buffs and the potion that are up when it ends, or when Detonator ends it, as a hit that is never critical nor direct and that skill speed raises as it does damage over time; that is how xivgear.app counts it. Fill does not use Flamethrower, Detonator or Queen Overdrive: you can place them. Barrel Stabilizer cannot be placed before the pull. With a loop of 120 seconds Fill loses some Heat Gauge, because a pass of two minutes makes about two and a half Hypercharges' worth of it; a loop of 240 seconds keeps it all.
- **Dancer.** A dance is one step with all its steps in it: Standard Step takes 3.5 seconds and Technical Step 5.5. A dance with fewer steps is not modelled. A finish takes 1.5 seconds and Tillana 2.5, and speed shortens none of them; these times are xivgear.app's. While you dance only the finish, the defensives and other utility abilities, and the potion can be used. Under Esprit the party adds 10 Esprit every 6.25 seconds on average, 1.6 a second; that rate is derived from xivgear.app's Dancer sim and not checked against the game. What your dance partner gains is not counted in your damage. When Silken Symmetry and Flourishing Symmetry are both up, Reverse Cascade spends Silken Symmetry first, and Fountainfall spends Silken Flow first. Fill uses Devilment only right after Quadruple Technical Finish, and Technical Step, Standard Step and Finishing Move as soon as they are ready; a loop it makes for the Dancer is as long as asked or one weaponskill longer. Since the party fills the Esprit Gauge too, Fill counts no more than 50 Esprit as held.
- **Bard and Dancer, longer loops.** Fill writes their loop for about two minutes. With procs at their average rate a longer pass does not end as it began, so a loop of four minutes may not repeat: Fill then puts the whole fight in the opener.
