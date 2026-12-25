# Jobs and abilities

## Adding jobs

Click **Add Job** and pick a job. The jobs are listed by role (Tank, Healer, Melee, Ranged and Caster), each with its abbreviation and its name. The panel stays open, so you can add the whole party in one go. Its top shows the jobs the plan has, and a number on a job says how many of it there are. You can add the same job more than once. Press **Esc** or click outside the panel to close it.

With the panel open you can also use the keyboard: the arrow keys move between the jobs, typing the start of an abbreviation or a name (`whm`, `pal`) goes to its job, and **Enter** adds it. **Ctrl+Z** takes the last job back.

Every job gets a group of rows, one per ability it has at the fight's level. Use **Filter → Fight level** to plan for older content; the jobs then get only the abilities and traits of that level.

## Using an ability

Double-click the ability's row at the time you want to use it. The bar shows:

- **the effect**: the coloured part at the start, as long as the status lasts. With several statuses they are drawn on top of each other. Turn on **View → Statuses as rows** to draw them one under the other instead, and **View → Colorful Durations** to colour them by type.
- **the recast**: the rest of the bar. You cannot place the ability again while it is on recast. Abilities with charges are handled for you.

A bar with a note has a small marker, so you can tell at a glance where a note was left.

## The ability in the side panel

Click a placed ability to see:

- its time, how long its effect lasts, its job and the game's description of the ability;
- **Settings** for this one use. Change them, then click **Save**, or **Cancel** to put back the saved ones. What you change is kept while you work on the plan, until you save it:
  - **Target**: who the ability is used on, such as the target of a single-target mitigation or shield;
  - **Note**: free text for your party, shown in the side panel and the [tables](#tables);
  - **Activated in**: a delay in seconds before the status starts;
  - **Ends after**: the seconds after which the player ends the effect, for abilities that allow it. See [Checking mitigation](#mitigation);
  - **Shield**, **Critical**, **Changes target** and other switches, for abilities whose effect depends on them;
- **Used on**: for abilities cast on one person, every use of the ability and who it targets. Click one to select it;
- **Covered**: the boss attacks that land while its effect is active. Click one to select it;
- **Covered OGCDs**: for damage buffs, the oGCDs your party uses inside the buff. Click one to select it.

Which settings appear depends on the ability. Point at ⓘ next to a setting to see what it does.

## The ability row

Click the name of an ability on the left to see its job, its recast time, its description and:

- **Compact view**: draws the row thinner. Double-clicking the name does the same.
- **Hide**: hides the row. Show it again from the job's panel.
- **Clear**: removes every use of this ability. The line says how many there are.
- **Uses**: the times the ability is used. Click one to select it.

## The job

Click the name of a job on the left to see:

- **Compact view**: draws all its rows thinner.
- **Change job**: gives the player another job, as one step to undo. A tank can change to another tank, a healer to another healer, and a melee, ranged or caster to any other melee, ranged or caster.
  - Pick the new job, and the dialog lists every ability the player uses with its **counterpart**: the ability of the new job that stands for it, such as *Vengeance* for *Sentinel* or *Addle* for *Feint*. Each use is carried to the counterpart at the same time, with its note.
  - The counterparts are a suggestion: choose another ability from the list, or **None**. Damage abilities have no counterpart until you choose one, unless both jobs have the same ability.
  - A use that does not fit is left out: the counterpart is still on recast, has no charge left, or needs another ability before it. The dialog says how many before you change anything.
  - The player's name, the players that attacks hit, the targets of uses and the boss's target stay. The stats are those of your saved party (see **Parties** below) when the player is in one with stats for the new job, or else the defaults for the fight level.
  - **Undo** brings back the old job with every use, those left out too.
- **Remove**: removes the job and everything it uses.
- **Stats**: HP, main attribute, weapon damage, determination, tenacity (tanks only), critical hit and direct hit. Click **Edit** to enter your own gear's numbers. HP tells which hits the job survives and sizes shields given as a share of max HP. The others size the heals and shields the job casts, and the dialog shows what 100 potency of them comes to. A dot marks a stat that is not the role's default, and **Role defaults** puts the typical stats back. Critical hit sizes critical heals (see [Checking mitigation](#mitigation)). Direct hit is kept with the plan but not used in the estimates yet. Each job starts with the typical stats of its role at the [fight level](#view-filter): the current best in slot at level 100, and gear for the ultimates at 90, 80 and 70 (50 and 60 use level 70's). When the fight level changes, every stat still at its default follows it; stats you typed, HP from a log and the stats of a gear set stay. A job from an FFLogs import gets its player's own max HP from the log. The fields take `150000`, `150,000` or `150k`.
- **Stats from a gear set**: in the stats dialog, click **From xivgear** and paste the link to a set or a sheet on [xivgear.app](https://xivgear.app), or click **Best in slot** for the job's current best-in-slot (BiS) sheet, and pick a set. It fills the fields; **Save** keeps them. Its food is counted in, and its main attribute and HP have the 5% of a full party in them, as in a fight. The set's name stays with the stats, with a link to it; **Refresh** takes its stats again, and *changed* says that a stat was edited by hand since. The healers and Black Mage have no best-in-slot sheet there now: paste a link. A set for another level than the fight level can be picked, and the dialog says so. The members of your parties can take their stats the same way, under **Settings → Parties**. xivgear.app is a gear planner of the community, not affiliated with this site.
- **Cooldown use**: for each ability with a cooldown, its uses in the plan against the uses that fit in the fight, as in the [Cooldown use table](#tables). A drift under an ability is a use placed so late that a later one no longer fits: click it to select the use.
- **Hidden abilities**: the rows you hid. Click the eye of one to show it again, or **Restore all**.
- **Filter**: shows or hides ability types for this job only. Each type has three choices: **Filter** follows the main [Filter](#view-filter), **Show** and **Hide** decide for this job. The number next to the title counts the types the job decides; **Reset** gives them all back to the main Filter.

Drag a job's name up or down to change the order of the jobs. Double-click it to collapse the job.

## Role slots

Planning before you know who plays what? Add a **role slot** instead of a job: **Tank**, **Pure healer**, **Barrier healer**, **Melee**, **Ranged** or **Caster**. The slots head the columns of **Add Job**, with a dashed border. A slot can be added more than once, such as two tanks.

A slot is a row that stands for any job of its kind. It has:

- **the role actions** all its jobs have, such as *Rampart* and *Reprisal* for a tank or *Feint* for a melee;
- **a stand-in** for each kind of ability all its jobs have. *Major cooldown* stands for *Damnation*, *Guardian*, *Shadowed Vigil* and *Great Nebula*; the *Party mitigation* of a ranged stands for *Troubadour*, *Tactician* and *Shield Samba*.

A stand-in is **counted as** the weakest ability of its kind at the fight level, with the longest recast and the shortest duration of its kind. Its side panel lists what it stands for and names the one it is counted as. So a plan that survives with slots is on the safe side whichever job comes. "Weakest" is judged by the damage type an ability protects least against: against the other type another job's ability can be weaker. Two slots whose stand-ins are counted as the same ability count once on a hit, with the usual duplicate warning, as two players of one job would.

When you know the job, use **Change job** on the slot: each stand-in's uses are carried to the job's own ability. It works the other way too, from a job to a slot.

- Slots are not compared with a [pull](#fflogs) or in the report statistics: give the slot the player's job first.
- A slot has no gear sets. Its stats are the role's defaults for the fight level, and you can type others.
- Saved parties leave slots out.

## Parties

Save the players you raid with as a party, to add them to a new plan in one click with their names and stats.

- **Save a party**: in **Add Job**, choose **Save as new party**. Every job of the plan becomes a member, with its player's name and its stats. After an [FFLogs import](#fflogs) the players come with their HP from the log. **Update "name"** saves the plan's stats to the members with the same names, and adds the players the party lacks.
- **Add a party**: in **Add Job**, pick the party and click **Add party** to add every member the plan does not have yet, or click one member to add only them. A tick marks the members the plan has: click one of them again to remove them, with every job of theirs.
- **Replace the party**: in **Add Job**, pick the party and click **Replace party** to make the plan's party that one, as one step to undo. A job a member plays stays with its uses and takes the member's name and stats (of two alike, the one with the member's name). The other jobs go with their uses, and the members left are added.
- **Manage parties**: **Settings → Parties**, or **Manage** in Add Job. Rename or delete a party, add members with a name and a job, and give each member the stats of every job they play. The main job is the one the member is added as. An empty stat takes the role's value, shown in grey for level 100; in a plan of another fight level it takes that level's.
- **In the stats dialog**: when the job's player is a member of a party, the dialog shows them. **Use their stats** fills the fields from the member, and **Save these stats to … as well** keeps the member up to date.

Parties are kept in this browser.

## Tanks and the boss's target

The boss's target matters for tankbusters and tank-only mitigation. Double-click the empty row of a tank to make it the boss's first target. Place *Provoke* on the other tank to switch the target from that time. To keep a Provoke from switching the target, turn off its **Changes target** setting.
