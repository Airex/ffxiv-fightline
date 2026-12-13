# Rotation planner

The rotation planner is a page of its own, apart from plans. You build the rotation of one job by putting its abilities in order, and the page plays it: when each ability starts, what it deals, which statuses and gauges it leaves, and what goes wrong. It works for the four tanks at level 100: **Paladin, Warrior, Dark Knight and Gunbreaker**. The other jobs follow.

Open it from the home page with **Rotation planner** (key `R`).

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
- Some abilities have a switch in the side panel. For *The Blackest Night* it is whether the shield breaks, which gives Dark Arts.
- **Start from the usual opener** fills an empty rotation with the job's common opener.

## The rules it plays by

- **A GCD is never delayed.** An ability is woven only if its animation is over when the next weaponskill can start. So **two abilities fit between two GCDs**, or a potion and one. A third is marked in red and left out, it does not push the GCD back. *Animation lock* under **Fight and stats** sets how long an ability takes.
- An ability on its recast waits for it as long as it still fits before the next GCD. If it does not, it is marked and left out.
- A weaponskill that needs a gauge or a status it does not have is marked and left out, and so is an ability used without what it needs.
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

Both search, they do not prove: the result is a good rotation, not always the best one. They follow the fight you set, so add the party's buffs first.

## View

**View** switches parts of the track on and off: the names of the abilities, the lanes of statuses, party buffs, gauges and damage, the shade behind the rotation while a party buff is up, and the repeats of the loop. The choice is kept in this browser.

## Saving and sharing

- A rotation is saved in **this browser** with its first change, and listed under **Rotations**. It is not in your account.
- **Share** copies a link that carries the whole rotation. It opens for anyone, without an account. A rotation opened from a link is kept only when you change it or click **Keep it in my rotations**.
- **Rotations** also exports a rotation to a file, imports one, makes a copy, and clears the opener, the loop or everything.

## What the models leave out

- A potion takes about 1.1 seconds before the next ability, an ability 0.65 seconds unless you change it.
- The default stats are about what item level 790 gear gives without materia. Enter your own.
- **Dark Knight.** The Blackest Night gives Dark Arts 2 seconds after its use, if you say the shield breaks. When it really breaks depends on the boss. Living Shadow's hits come 6.8 seconds after its use and then every 2.2 seconds. They take the potion that was up when it was used, and not Darkside.
- **Paladin.** MP is not counted: a Paladin does not run out in a normal rotation, so nothing is ever short of it here.
- **Warrior.** While Nascent Chaos is up the game shows Inner Chaos in place of Fell Cleave, so Fell Cleave cannot be used then. Each Fell Cleave used on a stack of Inner Release counts toward Primal Wrath: the third allows it.
- **Gunbreaker.** Bloodfest lets the gauge hold 6 cartridges for 30 seconds. What is over 3 when it ends is lost.
