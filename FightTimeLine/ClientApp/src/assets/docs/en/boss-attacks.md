# Boss attacks and phases

## Adding and editing an attack

Double-click an empty spot of the boss row to add an attack, or double-click an existing attack to edit it. **+ Attack** in the top bar adds one 10 seconds after the last attack, then selects it. While the plan has no attacks, the boss row says how to add the first.

A new attack starts in a small box that opens where you clicked, with the time of that spot and the cursor in the name:

- The box lists the attacks the plan already has, each once, with its damage type, who it hits, its raw damage and how many of it the plan has. Type a few letters to narrow the list, choose with **↑** and **↓**, and press **Enter** or click the attack: it is added again at the new time, with its tags, colour and description. Its raw damage is that of the latest one before that time.
- Attacks with the same name that differ in damage type, in who they hit or in their source are listed apart, so you add the right one.
- The first attack listed is the one that came right after the previous attack earlier in the plan, marked *after …*. In a sequence that repeats, **Enter** alone adds the next attack.
- A name the plan does not have is listed as **New attack**: set its damage type, who it hits and its raw damage, and press **Enter**. A name the plan has is offered as a new attack too, for an attack that shares its name with another and differs from it.
- The plan's sequences, and those of the ticked catalogs, are listed after the attacks. Choose one and the whole sequence is added, with its first attack at the time of the box. See *Repeating attacks and sequences* below.
- **More…** (**Ctrl+Enter**) opens the attack dialog with what the box has so far, for tags, colour, description and the rest. The attack is added when you add it there.
- **Esc**, or a click beside the box, closes it and adds nothing.

Editing an attack, and **More…**, open the attack dialog. Its **Attack** tab has (the cursor starts in the name):

| Field | Meaning |
| --- | --- |
| **Attack name** | Shown on the timeline. Attacks with the same name are listed as *Similar*. |
| **Damage type** | *Physical*, *Magical* or *Unaspected*. Mitigation that works only on one type is counted only for that type. |
| **Hits** | Who the attack hits. **Raidwide**: everyone takes the full damage. **Targeted**: each player picked takes the full damage. **Stack**: the players picked share the damage evenly. Pick players, or groups: **Boss's target** (the tank the boss targets when the attack lands, *Provoke* included), **Tanks**, **Healers** and **DPS**. A boss template keeps the groups but not the players, who are the plan's own. An attack with nobody picked hits no one, and is listed under the warnings (the red ⚠ button), as is an attack on the boss's target when the boss has none. |
| **Boss can't be targeted** | Tick it for an attack the boss makes while it cannot be targeted, as during an intermission. Reprisal, Feint, Addle and Dismantle do nothing against it, and a use of them for it is warned about. |
| **Time** | `mm:ss` from the pull; `m:ss` or a number of seconds works too. Scroll the mouse wheel over the field to change it by 1 second. Hold **Shift** to change it by 10 seconds, or **Ctrl** to change it by 1 minute. |
| **Color** | Colours the attack on the timeline and in tables. The crossed-out circle takes the colour away. |
| **Tags** | Labels you can filter by. Type any tag you like. Who the attack hits is set under **Hits**. In plans from before **Hits** existed, the tags **Tank Buster**, **Share Damage** and **AoE** still decide it until you change **Hits**, and they are kept in step with it for older versions of the site. |
| **Attack source** | Which enemy uses it, for fights with several enemies. |
| **Raw damage** | Damage before mitigation. Needed for death warnings and HP numbers. Type it as `120000`, `120,000`, `300k` or `1.5k`. |
| **Description** | Notes for your party, shown in the side panel and in tables. |

- For a new attack, **Attack name** lists the plan's attacks as the box does. Pick one, or type its name and click **Fill in from the one at …**, and the dialog takes everything but the time from it. **Undo** beside it gives back what the dialog had.
- **Add** (for a new attack) or **Save** saves this attack. **Enter** in a field does the same. Saving an attack you did not change adds nothing to undo.
- **Save to all** saves the changes to **every attack with the same name**; each keeps its own time. This is handy to set the damage or tags of a mechanic that repeats. It is offered when the plan has more than one attack with that name, and says how many.
- An empty name, or a time that is not `mm:ss`, is marked in red and the attack is not saved.

The **FFLogs sync** and **Phases** tabs are for [boss templates](#templates) and are explained there.

## The attack in the side panel

Click an attack to see:

- its time, type, tags, source, raw damage and description, with an ✎ button to edit it;
- **Pin** (the pin button, for imported attacks only): an attack imported from FFLogs comes either from the boss's casts or from the damage your party took, and the Filter shows only one of the two (see [Filter and View options](#view-filter)). A pinned attack is shown whichever one you choose;
- **Copy**: copies the attack and turns on the *Copy & Paste* tool. Double-click the boss row to paste it at that time, then click **Done**.
- **Repeat…**: adds the attack again later in the fight, several times or once. See *Repeating attacks and sequences* below.
- the mitigation for this attack, explained in [Checking mitigation](#mitigation);
- **Similar**: every attack with the same name. Click a time to jump to it, or **select all** to select every one of them.
- **FFLogs data**: the real damage each player took, for imported fights.

## Several attacks at once

Select several attacks with **Ctrl**+click, or with *select all* in *Similar*. The side panel then shows:

- **Distance**: the time from the first selected attack to the last. Select two to measure the gap between them;
- **Copy**, **Repeat…**, **Save as sequence…** and **Remove** for all of them;
- **Set Color**: click a colour to colour all of them at once, or the crossed-out circle to take their colour away;
- **Selection**: the selected attacks in time order. Click one to select only it.

To copy a run of attacks once, select them, click **Copy**, and double-click the boss row where the copy should start. The attacks keep their spacing. To add them again several times, or to keep them under a name, see the next section.

## Repeating attacks and sequences

**Repeat…**, in the side panel of an attack or of several selected attacks, adds them again later in the fight and keeps the time between them:

- **Several times, evenly spaced**: give the time from the start of one run to the start of the next, as `1:10` or `70`, and how many times. When the first attack has come before in the plan, the time between those two is suggested.
- **Once, at a time**: give the time of the first attack.

Before you click **Repeat**, the dialog says how many attacks it adds and when each run starts. An attack the plan already has in that second is not added again, and nothing is added after 59:59. The copies are selected afterwards, and they are one step to undo. They get the attack's damage type, who it hits, raw damage, tags, colour and description, not its FFLogs sync rule.

A **sequence** is a named run of attacks with the time between them, for a part of the fight that comes back: Limit Cut, an adds phase.

- Select the attacks and click **Save as sequence…** in the side panel. Name it and click **Save**. The attacks themselves stay as they are.
- A sequence is kept with the plan: everyone who opens the plan has it. A plan has each name once: saving under a name that is taken replaces that sequence, and the dialog says so.
- To place it, click it under **Sequences** in the attack palette, or its chip, then double-click the boss row: the whole sequence is added with its first attack there, as one step to undo. The quick add box lists sequences too.
- **⋯** on its row in the palette, or a right-click on its chip, has **Change…** and **Delete**. **Change…** opens the sequence: rename it, type another time for an attack (times count from the first attack), change an attack with **✎**, take one out with **×**, or click **Add an attack**.
- Changing or deleting a sequence does not change the attacks already placed from it.

## Attack catalogs

A catalog is a named set of a boss's attacks, kept on the site apart from any plan: what each attack is (damage type, who it hits, raw damage, tags, colour, description), without its times. Tick a catalog and its attacks are offered in the quick add box and under **Attack name** in the attack dialog, after the plan's own, marked with the catalog's name. A new plan for a boss then starts with the boss's attacks one **Enter** away.

Open **☰ → Attack Catalogs**:

- Catalogs are kept by boss. A plan made from an FFLogs report or a boss template knows its boss; another plan asks you to choose it once, and remembers it. **Change** beside the boss's name chooses another one, when the first was not the right one.
- The list shows your catalogs for the boss and everyone's public ones. **Tick** the ones to offer. The choice is kept in this browser and applies to all your plans of that boss; you can tick up to 8.
- **New catalog from this plan** takes the plan's attacks, each once. Attacks with the same name that differ in damage type, in who they hit or in their source stay apart. Groups such as **Tanks** or **Boss's target** are kept; your players are not, as they belong to the plan. Name it and click **Save**. You need to be signed in.
- A catalog starts **Private**: only you see it. Untick **Private** to list it for everyone, with your user name. Publishing attacks that come from a private FFLogs report asks first.
- In your own catalog you can rename it, change an attack with **✎**, add a **New attack** that is in no plan, remove attacks with **×**, add the attacks of the open plan that it lacks, and delete it. An attack opens in the attack dialog, without a time and with groups only under **Hits**. Nothing is kept until you click **Save**.
- A catalog carries **sequences** too (see *Repeating attacks and sequences* above). **New catalog from this plan** takes the plan's sequences, without your players. In your own catalog, **New sequence** makes one, **✎** changes one, **×** removes one, and a button adds the sequences of the open plan that it lacks. The sequences of a ticked catalog are offered in the attack palette, as chips and in the quick add box, marked with the catalog's name. **Keep a copy in the plan**, under **⋯** in the palette, makes one the plan's own, to change it.
- Somebody else's catalog cannot be changed. **Save a copy** makes it yours, private, to change as you like.

Deleting your account deletes your catalogs too, the public ones included.

## The attack palette and attack chips

When a fight repeats its attacks, the palette adds them again without the quick add box: choose an attack once, then double-click the boss row wherever it lands.

Open it with **Tools → Attack palette**. It shows in the side panel and stays there: select something and the panel shows that, close it and the palette is back. **×** on the palette, or **Tools → Attack palette** again, hides it.

- **In this plan** lists the plan's attacks by name, each once, with how many of it the plan has. **From catalogs** lists the attacks of the ticked catalogs that the plan does not have yet. From nine attacks on, a search line narrows both lists.
- **Sequences** lists the plan's sequences, then those of the ticked catalogs. A sequence is armed and placed as an attack is: the whole run, its first attack where you double-click.
- Click an attack to turn the **Stamp** tool on. The top bar names the attack, and each double-click on the boss row adds it at that time, with its tags, colour and description. Its raw damage is that of the latest one before that time. Click another attack to stamp that one, or the same attack to stop. **Done** and **Esc** stop too.
- Point at an attack of the plan to ring all its copies on the timeline.
- Right-click an attack of the plan, or click **⋯** on its row, for all its copies at once. **Select all** selects them. **Change all…** opens the attack dialog on the latest copy, without a time: what you save goes into every copy, its raw damage included, and each copy keeps its time. A colour under them colours all the copies, and the crossed-out circle takes their colour away. Each of these is one step to undo.

**Attack Chips** under **View** draws the same attacks as a strip of chips above the boss row, for adding attacks while the side panel shows something else. It is off at first. A chip does what a row of the palette does: click it to stamp the attack, point at it to ring its copies, right-click it for all its copies. Chips that share a name also say who the attack hits and its source. Sequences have chips too, after the attacks.

## Phases

Phases mark parts of the fight, such as downtime, intermissions or adds. They show as coloured bands on the boss row.

1. Choose **Tools → Phases**.
2. Double-click the boss row where the phase starts, then where it ends. The top bar says which of the two it waits for.
3. Click **Done** in the top bar, or press **Esc**, to finish.

Click a phase to give it a **comment** (its name: press **Enter** or click **Save**) and a **colour**, or to **Remove** it. **+** after the colours picks any other colour. If phases overlap, clicking there lists all of them: choose one. Turn on **View → Phases in party area** to see the bands behind your party's rows too.

### Checkpoints

Some fights restart in the middle: in *Dragonsong's Reprise*, once the door boss is dead, the fight goes on from a **checkpoint**, and most pulls then start there. Click the phase that ends there and turn on **Checkpoint when this phase ends**. The checkpoint is the moment the phase ends, drawn as a line through every row; moving the end of the phase moves it. It is saved with the plan and with a boss template.

At a checkpoint:

- **Recasts are back**, and abilities with charges have all of them. A use just before the checkpoint does not stand in the way of one after it, and the bar of a use ends there. **Medicine keeps its recast.**
- **Statuses end**, on the party and on the boss: a defensive from before the checkpoint does not count for a hit after it, and a follow-up needs its ability after it too.
- **Everyone is at full HP**, without shields from before, also when the first hit is marked as not healed before it.

The warnings, **Auto-plan**, **Cooldown use** and the tables all count with this.

The game's own timer starts again at 0:00 there, and so do the times of the plan: 0:20 after a checkpoint is shown as 0:20. **View → Clock restarts at a checkpoint** switches that off, and times are then counted from the pull throughout. **A time you type is always the time since the pull**; beside the field you see the time since the checkpoint.
