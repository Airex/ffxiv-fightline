# Boss templates

A boss template is a prepared timeline of a fight: the boss's attacks with their names, times, types, tags and damage, and the fight's phases. Templates are shared, so a template one player makes can be used by everyone.

## Using a template

Open **Boss templates** on the home page, or **Menu → Boss Templates** in a plan.

1. Search for the boss or its zone, or open a zone in the list and pick a boss. The newest zones come first.
2. The templates for that boss are listed: the one your plan uses first, then your own, then the most recently updated. Each shows who made it and when it was last updated. Type in **Search template** to narrow the list by name or author.
3. The first template is previewed underneath: its attacks and phases on a timeline, with their numbers and the time of the last attack. Click another template to preview it.
4. Click **Load**.

- From the **home page**, *Load* starts a new plan from the template.
- In a **plan**, the dialog opens at the boss of the plan's template, but you can load a template of any boss. *Load* **replaces** the plan's boss attacks and phases with the template's. Your party and its cooldowns stay. You can undo it with **Ctrl+Z**.

## Templates and FFLogs imports

If the plan was [imported from FFLogs](#fflogs), loading a template fetches the boss's attacks from the log again and aligns the template with them. Every pull is a little different, for example when the party pushes a phase early. The template follows what happened in your pull wherever its attacks have **FFLogs sync** rules (see below). Use this to get the template's names, tags and damage on top of the real timings of your pull.

## Saving a template

Open **Menu → Boss Templates** in a plan. The bar at the top of the dialog says which template the plan uses and holds the buttons:

- **Save** stores the plan's current boss attacks and phases in the template the plan uses. The button is there only when that template is yours.
- **Save as New** creates a new template for the boss that is open in the dialog, so pick the boss first. You are asked for the template's name.

You must be signed in to save a template; the bar says so when you are not. You can delete your own templates with the bin icon in the list. A deleted template cannot be brought back.

## Making a template follow the log

These options are on the **FFLogs sync** and **Phases sync** tabs of a boss attack (double-click the attack). They matter only when the template is loaded on top of an FFLogs import.

### FFLogs sync

Here you describe the moment in a log that matches this attack. When a template is loaded, an event in the log that meets the rule marks where this attack really happened. The attacks after it are moved by the same amount, and attacks that the pull skipped are left out.

Make the rule match **one** event only, for example with a *Count* condition such as "the 2nd cast of this name". Every event that matches moves the timeline again.

- Build the rule as a tree. Select a group and use **+** to add an **AND** group, an **OR** group or a **Condition**. Use **−** to remove the selected node.
- Each condition checks one thing about a log event:
  - **Type**: the kind of event, such as a cast or damage;
  - **Name**: the ability's name in the log;
  - **Count**: how many times an ability with a given name has happened so far, compared with `<`, `<=`, `>`, `>=`, `==` or `<>`;
  - **Time**: when the event happened, compared with a time;
  - **HP**: the boss's HP in percent, compared with a number.
- **Offset** moves the matched moment, for when the attack lands some seconds after the event you can detect.

The rule as text is shown above the fields so you can check it.

### Phases sync

Links a phase to this attack, so that the phase moves with it:

- **Phase**: both the start and the end of the phase move with this attack;
- **Pre Phase**: only the end of the phase moves with this attack.
