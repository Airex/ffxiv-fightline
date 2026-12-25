# Importing from FFLogs

Import a pull from an [FFLogs](https://www.fflogs.com) report to start from what really happened: the boss's attacks with their real timings, your party's jobs, and every ability each player used.

## Connect your FFLogs account

Fightline reads reports and parses from FFLogs with **your own FFLogs account**, so you need no Fightline account for it, and the reports your FFLogs account can see (your guild's private ones too) can be imported. The first time you import, Fightline asks you to connect: sign in on FFLogs in the window that opens and allow Fightline to read your data. The access is kept in this browser in an encrypted cookie that only Fightline's server can read, not pages or scripts, for up to 30 days after you last use it.

Under **Settings → FFLogs**, **FFLogs account** shows the account you are connected as, and **Disconnect** forgets it in this browser, with the FFLogs data kept here. To take the access back from Fightline altogether, remove it on FFLogs among the apps your account has allowed.

If the report is not public on FFLogs, a plan made from it asks before you share its link: see [Saving, sharing and co-op](#save-share).

## Import a fight

1. Copy the report's link from FFLogs, such as `https://www.fflogs.com/reports/aBcD1234eFgH5678`. The 16-character report code alone works too.
2. Do one of these:
   - on the home page, paste it into the search box and press **Enter**, or paste it anywhere on the page, or drag it onto the page;
   - choose **Import from FFLogs** on the home page, or **Menu → FFLogs → Import** in a plan, and paste the link into the dialog.
3. Pick the fight from the list. Each line shows the pull number and how long it lasted, then *Kill*, or *Wipe* with the phase and the boss's remaining HP. The list starts with the kills: choose **All pulls** to see the wipes too. Trash pulls are not listed.

If FFLogs is still processing a new report, the dialog says so. Click **Try again** a minute later.

If the link already names a fight (it ends in something like `#fight=12`), that fight opens straight away.

The import opens as a **new plan** with its own link. The report is not changed.

## Your latest parses

Your latest parses are listed in the import dialog once FFLogs is connected, and you can import one with a click without looking for the link. They are those of the first character claimed on your FFLogs account; if the account has several, pick another one under **Settings → FFLogs**.

## Replace only the boss's attacks

**Menu → FFLogs → Import Boss Attacks** takes the attacks from another report and **replaces** the boss's attacks in the current plan. Your party and its cooldowns stay. Use it to bring in a cleaner pull, or a pull of the same fight by another group.

## Compare a pull with the plan

**Menu → FFLogs → Compare with Pull** reads a pull of a report and shows how it followed the plan. Nothing is added to the plan: the pull is not saved, not shared with those planning with you, and closing the comparison or reloading the page drops it.

Each player of the pull is matched with a job of the plan by job and name; a job the plan has once and the pull has once is matched whatever the name. Then each planned use is **on time** (within the window, 3 s at first), **late** or **early** by how much, **missed** or **not reached**, and each use of the pull the plan does not have is listed too. A use of the pull is the planned one up to half its cooldown away. **Not reached** is a planned use the pull has no use for because it never got there: it ended before the planned time and the on-time window after it, or skipped that part of the fight. It is not counted as missed. A use the pull did make is always on time, late or early.

In many fights the boss's attacks come earlier or later from pull to pull: the party pushes a phase, or the adds take longer. So the pull is first **aligned** to the boss's timeline of the plan: the boss's casts of the pull are matched with those of the plan by name and order, and each stretch of the pull is moved by how far it runs ahead of the plan or behind it. A use pressed with the boss is then on time, whatever the clock says. Where the pull gets further ahead, the part of the plan it left out is skipped: a use planned in it is compared with the moment the pull jumped over it. The plan needs boss attacks timed by casts from FFLogs for this, with the names the log has; attacks the Filter hides count too. Without them, or when too few match, the pull is compared by the clock. **Follow the boss's timeline** in the bar switches it off and on, and is kept for next time.

In a plan with a [checkpoint](#boss-attacks), a pull can begin at the checkpoint instead of at the start of the fight. It is then compared with the plan from there on, and everything planned before the checkpoint is **Not reached**. A use before a checkpoint is never compared with one after it. The report statistics count such a pull in the same way.

On the timeline, **View → Pull Comparison** (turned on when a comparison opens, for that tab only) draws a tick on the ability's row at the time of each use in the pull: green on time, amber late or early, hollow red at the planned time when missed, hollow grey at the planned time when not reached, grey when it is not in the plan. In an aligned pull a tick is as far from the planned use as the pull was late or early against the boss, and a use not in the plan is where it falls on the plan's timeline; the tooltip gives the time in the log, and how far that part of the pull runs ahead or behind. Point at a tick for the times; click it to select the planned use. The bar at the bottom counts the uses each way, names the players it could not match, sets the window (**On time within … s**, kept for next time), says from when in the pull it runs how far ahead or behind (*from 5:18 11 s ahead · from 13:19 39 s ahead*; shifts under 2 s are not listed) or why it could not be aligned, opens the comparison as the **Pull comparison** table in a new tab (for a saved plan), and **Close** ends it.

## Report statistics

**Menu → FFLogs → Report Statistics** sums up every pull of a boss in a report against the plan: which planned uses are most often late or missed, and which attacks players die to. Pick a pull of the report, or paste a link to one: every pull of its boss is checked, kills and wipes. Uncheck those to leave out, then **Show statistics**. As with a comparison, nothing is added to the plan: the pulls are not saved, not shared with those planning with you, and **Close** or reloading the page drops them. Opening the statistics closes a pull comparison, and the other way round.

Each pull is compared with the plan as above, and aligned to the boss's timeline on its own: the bar says how many of the pulls could be, and has the same switch, **Follow the boss's timeline**. A planned use counts only in the pulls that **reached** it: the pull had a player of its job, and made the use, or lasted until its time and the on-time window after it without skipping that part of the fight. A wipe at 3:00 says nothing of a use at 6:00. The deaths of an aligned pull are taken at their time on the plan's timeline. The deaths are grouped by the attack that killed, as FFLogs names it: deaths to the same attack no more than 5 s apart, in any of the pulls, are one group. A death FFLogs names no attack for goes into a group of its own, by time as well.

On the timeline, **View → Report Statistics** (turned on when the statistics open, for that tab only) draws a tick on the ability's row at each planned use a pull reached: green when it was on time in every one, amber when it was not in some, red when it was not in most (more than half). Point at a tick for the counts, as *Late: 7 of 10 pulls (avg +4 s)*; click it to select the use. On the boss row a dark red tick marks each group of deaths: point at it for the attack, how many died in how many pulls, how many of them died first in their pull, and their jobs. The bar at the bottom names the report and its pulls, counts the uses not on time and the attacks that killed, sets the window (the same as the comparison's), opens the **Report statistics** table in a new tab (for a saved plan), and **Close** ends it.

FFLogs is asked once for all the pulls not read before, and only for the party's casts and statuses, the boss's casts and the deaths, not for the boss's hits. What is read of each pull is kept in this browser for 10 days, so the table, or the same pulls again, need no new reading.

## After the import

- Imported attacks can be timed by the boss's casts or by the damage your party took. Switch between them in **Filter → Attack times from FFLogs**. See [Filter and View options](#view-filter).
- Click an attack to see the damage each player really took, under **FFLogs data**. Hits of the same attack within a second make one attack: each player's hits are added up, and *hits* says how many there were. Its damage is what the hardest hit player took in all, and the *AoE* and *Tank Buster* tags go by how many players it hit.
- **View → Highlight Loaded** marks the ability uses that came from the log, so you can tell them from the ones you add.
- You can edit everything, like any other plan.

## Import settings

Under **Settings → FFLogs** you can set:

- **Boss Attack Source**: whether new imports show attacks by *Cast* or by *Damage* at first;
- **Sort Order After Import**: drag the jobs into the order they should have in imported plans;
- **Character**, when your FFLogs account has several, for *Your latest parses*;
- **Translate**: asks FFLogs for English ability names. Turn it on if the log was recorded with a game client in another language.

If a report does not load, see [FAQ and troubleshooting](#faq).
