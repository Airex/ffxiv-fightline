# Saving, sharing and co-op

## Every change is stored as you work

A plan gets its own link as soon as you start it, for example `…/3f2a9c…`. Every change you make is sent to the server straight away. Close the tab, open the link again later, and the plan is still there. You do not need to save to keep your work.

You can see this in the browser's address bar, which changes to the plan's link when you start it.

## Saving to your account

**Menu → Save** gives the plan a name and adds it to your account. You must be signed in.

- Saved plans are listed under **Saved to account** on the home page and in **Open a plan** (**Menu → Load** in a plan), on any device. The plan you changed last comes first. Type in the search box to find a plan by name, and press Enter to open the first one listed. Ctrl+click a plan to open it in a new tab.
- **Save** updates the plan under its name. **Save as copy** makes a copy with a new name and link, and you continue in the copy. A plan someone else saved can only be saved as a copy, which keeps your own version.
- The save dialog shows what the plan holds and stays open until the plan is saved, so if saving fails you can try again without typing the name again.
- **Draft** in the list marks plans you started while signed in but never saved under a name.
- To delete a plan, point at it in the list, click the bin icon and confirm.

To sign in or create an account, click **Sign in** at the top right. Once you create an account you are signed in with it.

## Named versions

**Menu → Versions** keeps the plan as it is under a name, so that you can see later what changed or go back to it. Versions are kept for a saved plan. Only its owner, signed in, makes, renames, deletes and restores them; anyone who can open the plan sees them and can compare them.

- Type a name and click **Save version**. A plan keeps up to 50 named versions.
- **Compare** shows a version against the plan as it is now. A bar under the timeline says how many uses were moved, added and removed, and how many attack changes and other changes there are, and **View → Version Differences** marks them on the timeline. **Open list** opens every difference as a table. To compare two versions with each other, tick both and click **Compare the two**.
- **Restore** puts the version in place of the plan, for everyone who has it open. The plan as it was is kept first as an *automatic* version named *Before restoring …* (the last 10 are kept), and **Undo** brings it back. View, Filter and folded rows stay as they are.
- A plan's versions are deleted with the plan, and with your account.

## Sharing a plan

**Menu → Copy link** puts the plan's link on the clipboard: send it to your group. In a table it copies the link of that table. You can also copy the link from the address bar.

A new plan gets another link the first time it is saved, so **Copy link** is greyed out until then. Save the plan first, so that the people you send the link to stay in the same plan as you.

> **Anyone who has the link can open the plan.** They can also change it, unless the plan is set to **Only editors** (see below). Keep the link within your group.

A plan with something imported from a report that is **not public on FFLogs** (private or unlisted) holds that report's data, such as the players' character names. **Copy link** then asks before it copies the link, once per plan, and so do **New invite link** and adding an editor by account name under **Share**. Saving its boss attacks as a template asks each time, since anyone can load a template. The link in the address bar is the same link: share it only with people allowed to see the report.

## Who can change a plan

**Menu → Share** sets who can change a saved plan. Its owner, the one who saved it, chooses:

- **Anyone with the link**: everyone who opens the plan can change it. Every plan starts this way.
- **Only editors**: you and the editors you name. Everyone else sees the plan **view-only**.

There are two ways to make someone an editor. They need an account, and a plan has at most 30 editors.

- **By account name**: type the name under **Add by account name** and click **Add**.
- **By invite link**: **New invite link** makes a link and copies it. Whoever opens it signed in becomes an editor. It works for 24 hours, for any number of people, and can be copied only when it is made. A plan has at most 5 invite links at a time; **Revoke** ends one early. Those who became editors by it stay editors.

**Someone who sees the plan view-only** follows it live like everyone else. The top bar says **View only**, and the controls that change the plan are left out. **Filter**, **View**, tables, images and comparisons work as always. To change the plan for themselves, they use **Menu → Save**, which keeps a copy of their own.

**An editor** changes the plan like its owner. The plan is listed among their saved plans, on the home page and in **Open a plan**, with the owner's name. Only the owner saves it under its name and keeps versions: for an editor, **Save** makes a copy. To stop being an editor, click **Leave** in **Menu → Share** or beside the plan in **Open a plan**.

## Working together live

When several people have the same plan open, everyone's changes show up for the others straight away.

- The people working on the plan show as small avatars in the top bar. An avatar flashes when that person changes something.
- You are shown with the **Display name** set under **Settings → Teamwork**, or else your account name, or *Anonymous*.
- **Undo** and **Redo** undo only your own changes, not those of others.
- If the connection drops, the top bar shows **Offline** or **Reconnecting**, and how many changes are not sent yet. Keep working: your changes are kept and sent when the connection is back.
- If the page falls out of step with the others, it reloads the plan by itself after a short notice.

## Exporting

**Menu → Export** downloads the plan as a JSON file that has the name of the plan (`plan.json` for a plan without a name), for example to keep a copy or to process it with your own tools.

## Starting over

**Menu → New** starts an empty plan with a new link. The plan you were in is not changed.

**Menu → Clear ability uses** removes every ability use of the plan, stances included, after asking. The jobs, their stats, the boss attacks and the phases stay, so you can plan the fight again from a blank sheet. **Undo** brings the uses back.
