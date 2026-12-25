# Table views

A table shows the plan as a list of boss attacks with what your party does for each of them. Use it as a cheat sheet on a second screen, to review the plan with your static, or to post as a screenshot.

## Opening a table

- **Menu → Open as Table** opens the table in a new browser tab. It stays live: changes to the plan show up in the table, including changes made by others.
- **Menu → Table View** shows the table in a window over the plan. Pick the table at the top: the window opens on the one you looked at last. **Open in new tab** opens the same table in a tab of its own, where you can edit it.
- On the home page, the table icon next to a plan opens it straight as a table.
- On the home page, **New plan as a table** (key `G`) starts a new plan in the **Mitigations with abilities** table: add the jobs of your party with **Add Job**, then the attacks with **Add attack**.

## The tables

| Table | Shows |
| --- | --- |
| **Defence** (*Defensive cooldowns*) | For each attack, the defensive cooldowns each job has active. |
| **Timeline** (*Descriptive*) | Each attack with its time, tags and description, as a readable timeline of the fight. |
| **Mitigations** | For each attack, the total mitigation and shields per player. |
| **Mitigations with abilities** (*Defensive abilities*) | One row per attack with its time, damage and **Mitigation**: the lowest mitigation and shield among the players it hits, and in red how many of them die. Point at it to see every player. Then one column per defensive ability, grouped by job, where each cell shows the ability at that attack: **green with a time**, used for the attack at that time; **light green**, still on from an earlier use; **hatched**, on recast; **dashed**, ready. The time, attack, damage and mitigation stay in view when you scroll sideways. You can **edit the plan here**: click a cell to use the ability or remove the use. |
| **Damage taken** | One row per attack with its time, name and damage, then one column per player: the damage the player takes after mitigation, before shields, and the HP it leaves with its share of max HP (`90k → 30k 25%`). A hit that kills is red with a ☠ and the overkill. For an attack imported from FFLogs, **This pull** under it is the same from the damage that player took in the pull, and **Logged** is what FFLogs recorded. Point at a cell for the details. These are estimates, the plan at its worst case, as in the attack's side panel. |
| **Cooldown use** | One row per ability of each job with a cooldown: the job, the ability, its uses in the plan against the uses that fit from the pull to the last boss attack (each as soon as its cooldown or a charge allows), as *4 of 6*, and each use placed so late that a later one no longer fits, as *Drift at 01:15, uses lost: 1*. Click the job, the ability or a drift to open it. Read only. **Hide abilities the plan does not use** leaves out the rows of unused abilities. |
| **Pull comparison** | Opened from the bar of a pull comparison (**Table**), with the pull in its link: one row per planned use, with the job, the ability, the plan's time, the pull's time and the result (*On time*, *Late 6 s*, *Early 4 s*, *Missed*, *Not reached*), then a row for each use of the pull the plan does not have (*Not in the plan*). When the pull follows the boss's timeline and runs 2 s or more ahead of the plan or behind it, a **Shift** column says by how much for each use (*11 s ahead*); the pull's time stays the log's. Click a use to open it. Read only. **Hide uses on time** leaves out the rows on time. |
| **Report statistics** | Opened from the bar of the report statistics (**Open table**), with the report and its pulls in its link: each planned use over the pulls, or the attacks players died to (see below). Read only. |
| **Version differences** | Opened from **Menu → Versions** (**Compare the two**) or from the bar of a comparison (**Open list**), with the two versions in its link: one row per difference, the plan's settings, the party and the sequences first, then by time. **What** is the job, the boss or the plan, **Item** the ability, attack, phase, sequence or setting, **Change** says *Added*, *Removed*, *Moved* or *Changed* and what changed, and the last two columns say what it is in each version. Read only. |
| **Cheat sheet** | One player's uses in time order, each with the boss attacks it is for (see below). Read only. |

## Cheat sheet

The **Cheat sheet** lists the uses of one player in time order, so each player can read only their own part of the plan: the time to press, the ability (with the icon of the player it is put on, when it has a target) and **For**, the boss attacks the use is for. Every ability the player has planned is listed: defensives, heals and the rest, such as *Provoke* or a potion. Abilities the fight level does not have are left out.

- **For** a defensive: the attacks that land while its effect is on and hit the players it protects, everyone for a party defensive, else the player it is put on. For a heal: the attacks from 5 s before to 5 s after it. Other abilities have none.
- Open it from the side panel of a job (**Cheat sheet**, on the plan or in a table), or as any other table: **Menu → Open as Table**, **Menu → Table View**, or the table icon of a plan on the home page. **Player** under **Options** picks whose uses it lists; it starts with the first job of the party.
- With a **Phase** picked under **Options**, a use is listed when it starts in the phase or is for one of its attacks: a shield pressed just before a phase for its first attack is in the sheets of both phases.
- A use ended by hand (see [Checking mitigation](#mitigation)) has its seconds after the name, *Passage of Arms · 5 s*, so the player knows how long to hold it.
- **Menu → Image** saves it as a PNG. The title starts as the player's name and the name of the plan.

## Checkpoints

In a plan with a [checkpoint](#boss-attacks), a table in time order, the cheat sheet included, has a row **Checkpoint** where the fight restarts, also in its picture. The times after it start again at 0:00; **Clock restarts at a checkpoint** under **Options** switches that off. A time you edit in its cell is the time since the pull.

## Report statistics

The **Report statistics** table opens from the bar of the report statistics (see [Importing from FFLogs](#fflogs)). **Show** under **Options** picks what it lists:

- **Uses**: one row per planned use, with the job, the ability, its time in the plan, **Pulls** (the pulls that reached it: they had a player of its job, and made the use, or lasted until then without skipping that part of the fight), how often it was **On time**, **Late**, **Early** or **Missed**, and **Avg offset**, the average of the late and early ones (*+4 s*). The uses most often not on time come first, then by time; a use no pull reached comes last. Click a use to open it. **Hide uses always on time** leaves out the uses on time in every pull that reached them.
- **Deaths**: one row per group of deaths, most deaths first: the time (from the first death of the group to the last), the attack that killed as FFLogs names it, the **Deaths**, the **Pulls** they happened in, the **First deaths** (each the first of its pull; players who died at the same moment all count) and the **Players** with their jobs.

The table reads the pulls again from its link, from what this browser kept of them when the plan's page read them. Each pull is aligned to the boss's timeline of the plan, unless **Follow the boss's timeline** is switched off in the statistics bar.

## Editing in a table

In the tables opened with **Open as Table**, you can change the plan. Every change goes into the plan and reaches the others. **Undo** and **Redo** in the top bar (or Ctrl+Z and Ctrl+Y) take back what you did. On a phone the table can only be read.

**Jobs**

- **Add Job** in the top bar adds jobs or a saved party, as on the plan.
- To remove a job, point at its header and click **×**, or click the header and choose **Remove** in the side panel. **Undo** brings it back.

**Attacks**

- **Add attack** in the top bar adds an attack 10 seconds after the last one, with the same quick add box as on the plan.
- **Attack Chips** in the top bar shows a strip over the table with the plan's attacks, each once. Click a chip to add that attack again after the selected attack, or 10 seconds after the last one when none is selected. Point at a chip to mark the rows of its copies, and right-click it to change or colour all of them at once. The switch is kept in this browser. Sequences have chips too: a click adds the whole sequence there.
- **Auto-plan** in the top bar adds defensives until every hit leaves each player above the HP you set, as on the plan. With an attack selected, it can plan that attack only.
- Point at a row and click **⋯** at its start, or right-click the row, for its menu: **Edit attack…**, **Insert attack after…**, **Duplicate attack**, **Repeat attack…**, **Copy attack**, **Paste after this attack** and **Delete attack**. Attacks copied here can be pasted on the plan, and the other way round.
- Double-click the time or the name of an attack to change it in its cell. Enter saves, Esc cancels.
- Click an attack to select it. Then **Delete** removes it, **Enter** edits it, **Ctrl+C** copies it, **Ctrl+V** pastes after it and **Ctrl+D** duplicates it.

**Cooldowns**

- In the **Defence** table, point at a job's cell and click **+**: it lists the defensives of that job that can cover the attack. The one you pick is used at a good time before the attack.
- In the **Damage taken** table, point at a player's cell and click **+** to add one of their defensives in the same way. The row shows the new numbers at once.
- Right-click a cooldown and choose **Remove cooldown**, or click it and press **Delete**.
- Drag a cooldown's icon from one attack's row to another attack's row, in the same job's column. The rows where it can go turn green. When you drop it, the cooldown moves to a good time before that attack.
- In **Mitigations with abilities**, click a ready cell to use the ability before the attack, or a green one to remove the use. Point at a cell to see when the ability was used and when it is ready again.

## The menu of a table

A table opened in its own tab has the **Menu** button (☰) of the timeline, at the left of the top bar. Its commands work as on the timeline, for the table:

- **Plan**: **New** starts an empty plan in the same table. **Load**, **Save**, **Export** and **Boss Templates** work as on the timeline. A plan saved as a copy opens in the same table.
- **Tables**: **Open on Timeline** shows the plan on the timeline, and **Switch Table** shows it as another table, both in the same tab. **Image** saves or copies the table as a picture (see below).
- **FFLogs**: **Import** starts a new plan from a fight of a report and shows it in the same table. **Import Boss Attacks** replaces the boss attacks of the plan with those of a report, as one step to undo: the party and its abilities stay.

On a phone the menu is left out, as the other buttons that change the plan.

## Options

The **Options** button of the table lets you change what the table shows. The options depend on the table and include:

- **Phase**: shows one phase of the plan only, instead of the **Whole fight**, or **Outside phases** for what is in none. It is there in a plan with [phases](#boss-attacks). The picture and the link of the table follow it, and **Add attack** adds in that phase. A tag in the top bar names the phase; its **×** shows the whole fight again. Times stay as in the whole fight. **Cooldown use**, **Report statistics** and **Version differences** always show the whole fight;
- **Jobs Filter** and **Columns Filter**: pick the jobs and columns to show;
- **Use Attack Color**: colours rows by the attacks' colours;
- **Cover Attacks**: also shows an ability, faded, on every later attack its effect still covers;
- **Show Healing**: includes healing abilities. **Healing Detect Range** then sets how many seconds before and after an attack a heal counts for it;
- **Filter by Ability**: the column filters list ability names, instead of *solo* and *party*;
- **Add Solo Mitigations**: adds single-target mitigation to the columns;
- **Hide attacks that hit nobody** and **Show this pull and logged damage**, in **Damage taken**: leave out the rows of attacks that hit no player, and show or hide the lines from FFLogs.
- **Cell Options** and **Icon Size**: show icons, names, times and targets in each cell, and choose how big the icons are.

In a table opened in its own tab, click a column header or a cell to see its details in the side panel, as on the timeline.

## Saving the table as an image

**Menu → Image** makes a picture of the table, to post where a link is not enough, as in a chat.

- **Title**: written above the table. It starts as the name of the plan; leave it empty for none. While the table shows one phase, the title offered names it too.
- **Hide attacks without mitigation or shield**: leaves out the rows of attacks that nobody they hit mitigates or shields.
- **Save PNG** downloads the picture. **Copy** puts it on the clipboard, to paste it straight into a chat; browsers that cannot copy pictures do not show it.

The picture shows the table as it is on the screen: the same columns, filters and options. It is drawn whole, with every row, even those you would have to scroll to. The buttons for editing are left out.
