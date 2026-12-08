# Checking mitigation

Click a boss attack to see in the side panel how well your party is covered against it.

## Mitigations

A table with one line per player hit by the attack:

- **Mitigation**: the total damage reduction from every effect active when the attack lands;
- **Shield**: shields on that player, as a share of their HP;
- **HP inc.**: extra max HP from effects, if any.

Who is hit depends on the attack's tags. **Tank Buster** hits the boss's current target, **Share Damage** hits the tanks, and **AoE** hits everyone. See [Boss attacks and phases](#boss-attacks).

Under the table, **Warnings** lists problems with this attack:

| Warning | Meaning |
| --- | --- |
| *attack damage is not set* | Enter the attack's **Raw damage** to get HP checks. |
| *hp is not set* | The player has no HP in their stats. See [Jobs and abilities](#party). |
| *Death. Overkill: …* | With this mitigation and these shields, the player does not survive. The numbers show by how much. |
| *Duplicate mitigation* | The same effect is used twice on the same target and does not stack. |
| *Cant use on self* | The ability can only be used on someone else, but its target is the player using it. |

The numbers are estimates made from the job stats and the abilities' known values. Check them against a real pull before you rely on them.

## Defensives

The cooldowns that are active during the attack, grouped by job, with the time each is used. An arrow and an icon show who a single-target ability is used on. Click an ability to select it on the timeline.

## Available defensives

The cooldowns that are **not on recast** at this time and could still be used. Click one to place it at a good time before the attack.

**solo** and **party** above each list show single-target and party-wide abilities. Turn either off to make the list shorter.

## All warnings at once

When the plan has any warning, a red ⚠ button appears at the top right. Click it to list every warning in the fight, in time order. Click a warning about an attack or an ability to select it.

## Seeing gaps on the timeline

- **View → Abilities Availability Map** marks, on each ability row, the times when the ability is ready to use.
- **View → Damage Buffs Heatmap** colours the background where party damage buffs overlap.
