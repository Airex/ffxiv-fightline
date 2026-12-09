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
- **Save as New** creates a new template for the boss that is open in the dialog, so pick the boss first. You are asked for the template's name: it starts as the boss's name, with a number when you already have a template of that name, and the dialog warns you when you type a name you already use. It shows what is saved, the plan's boss attacks and phases, and stays open until the template is saved, so if saving fails you can try again without typing the name again. Anyone can find and load your template; only you can save over it or delete it.

You must be signed in to save a template; the bar says so when you are not. You can delete your own templates with the bin icon in the list. A deleted template cannot be brought back.

## Making a template follow the log

These options are on the **FFLogs sync** and **Phases** tabs of a boss attack (double-click the attack). They matter only when the template is loaded on top of an FFLogs import. A dot on **FFLogs sync** shows that the attack has a rule, and a number on **Phases** how many phases are linked to it.

### FFLogs sync

Here you describe the moment in a log that matches this attack. When a template is loaded, an event in the log that meets the rule marks where this attack really happened. The attacks after it are moved by the same amount, and attacks that the pull skipped are left out.

Make the rule match **one** event only, for example with a *Count* condition such as "the 2nd cast of this name". Every event that matches moves the timeline again.

- Click **Add a rule** to start. The first condition looks for the attack's own name.
- **All** or **Any** at the top of a group says whether every condition must match or one is enough. **Condition** adds a condition, and **Group** adds a group inside it, to mix the two, such as "Name and (Count or Time)". **×** removes a condition or a group.
- Each condition checks one thing about a log event:
  - **Name**: the ability's name in the log. The names of the plan's attacks are offered as you type;
  - **Count**: how many times an ability with that name has happened so far, this one included, compared with `<`, `≤`, `=`, `≠`, `≥` or `>`;
  - **Event**: whether it is a *Cast* or *Damage*;
  - **Time**: when the event happened, compared with a time;
  - **Boss HP**: the boss's HP in percent, compared with a number. Only some events of a log carry the boss's HP.
- **Offset** moves the matched moment, for when the attack lands some seconds after the event you can detect. With a minus, the attack lands before the event.
- **Rule** shows the whole rule in one line so you can check it. **Remove rule** takes it away: the attack then keeps its time.

A condition that can never match, such as one without a name, is marked in red when you save, and the dialog shows this tab until you fix or remove it. Empty groups are left out when the rule is saved.

### Phases

Links a phase to this attack, so that the phase moves with it. The phases of the plan are listed by their time and comment:

- **Phase that moves with this attack**: both the start and the end of the phase move with this attack;
- **Phase whose end moves with this attack**: only the end moves, for a phase that starts before the attack.

A linked phase that the plan no longer has is listed as such: clear the field to unlink it.
