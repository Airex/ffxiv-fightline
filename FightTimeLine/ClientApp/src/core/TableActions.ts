import { AddBossAttackCommand } from "./commands/AddBossAttackCommand";
import { ChangeBossAttackCommand } from "./commands/ChangeBossAttackCommand";
import {
  abilityLevelValid,
  calculateAvailDefsForAttack,
  getTimeGoodAbilityToUse,
} from "./Defensives/functions";
import { IExportColumn } from "./ExportModels";
import { IdGenerator } from "./Generators";
import { Holders } from "./Holders";
import { AbilityMap, BossAttackMap } from "./Maps";
import { EntryType, IBossAbility, TimeOffset } from "./Models";
import { Command } from "./UndoRedo";
import { Utils, startOffsetConst } from "./Utils";

/*
 * What can be done to a plan from a table. A table template lists the actions and
 * cell editors it offers (TableViewTemplate.getActions and getEditors); the table
 * page shows them and knows nothing of what each one does. A new table picks from
 * the ones below or brings its own.
 */

/**
 * Where an action is offered:
 * - "table": a button of the top bar;
 * - "row": the menu of a row (its ⋯ button, or a right click on it);
 * - "cell": the + of a cell, and the menu of a right click on the cell;
 * - "item": the menu of a right click on an item of a cell (a cooldown), and its keys
 *   when the item is selected.
 */
export type TableActionPlace = "table" | "row" | "cell" | "item";

/** What an action is for: the row's attack, the column and the item clicked, as far as known. */
export type TableActionTarget = {
  attack?: BossAttackMap;
  column?: IExportColumn;
  itemId?: string;
};

/** Times from one to another, in milliseconds. */
export type TimeRange = { from: number; to: number };

/** What the page gives the actions to work with. */
export interface TableActionHost {
  readonly holders: Holders;
  readonly idgen: IdGenerator;
  /** the level of the fight the table shows */
  readonly level: number;
  /** how many attacks are copied and can be pasted */
  readonly copiedAttacks: number;
  /** the phase the table shows, from its start to its end; none for the whole fight and outside phases */
  readonly phase?: TimeRange;
  /** runs the commands as one change of the plan, that can be undone */
  execute(commands: Command[]): void;
  /** opens the attack dialog on the attack; the attack changes when the dialog is saved */
  editAttack(id: string): void;
  /** opens the attack dialog for a new attack at the time; it is added when the dialog is saved */
  newAttack(offset: TimeOffset): void;
  /** uses the ability at the time, unless it is on recast then */
  addAbility(ability: AbilityMap, at: Date): void;
  /** removes attacks and cooldowns */
  remove(ids: string[]): void;
  copyAttacks(ids: string[]): void;
  /** opens the dialog that adds the attacks again later in the fight */
  repeatAttacks(ids: string[]): void;
  /** pastes the copied attacks, the first one at the time */
  pasteAttacks(at: Date): void;
  /** opens Auto-plan; the attacks are what is selected, for its "Selected attacks" */
  autoPlan(selectedAttackIds: string[]): void;
}

/** One of the things an action with choices can do, as "Rampart" for "Add cooldown". */
export type TableActionChoice = { id: string; text: string; icon?: string };

export interface TableAction {
  id: string;
  place: TableActionPlace;
  /** translation key of its label */
  label: string;
  /** an ant icon type */
  icon?: string;
  /** removes something: shown in red */
  danger?: boolean;
  /** keys that run it on the selected item or attack, as "Delete" or "Ctrl+C" */
  keys?: string[];
  /** whether it is offered for the target at all */
  appliesTo(target: TableActionTarget, host: TableActionHost): boolean;
  /** offered but greyed out when this is false */
  enabled?(target: TableActionTarget, host: TableActionHost): boolean;
  /** an action with choices asks which one; it shows `emptyLabel` when there is none */
  choices?(target: TableActionTarget, host: TableActionHost): TableActionChoice[];
  emptyLabel?: string;
  run(
    target: TableActionTarget,
    host: TableActionHost,
    choice?: TableActionChoice
  ): void;
}

/** Edits the cells of one column in place: a double click turns the cell into a text box. */
export interface TableCellEditor {
  /** the name of the column it edits (IExportColumn.name) */
  column: string;
  /** translation key of the hint of the text box */
  hint: string;
  appliesTo(target: TableActionTarget): boolean;
  /** for a time: the time typed, as the plan writes it; null for a text that is not one */
  time?(text: string): TimeOffset | null;
  /** what the text box starts with */
  read(target: TableActionTarget): string;
  /** the value to save, or the translation key of what is wrong with the text */
  parse(text: string, target: TableActionTarget): ParseResult;
  save(target: TableActionTarget, value: unknown, host: TableActionHost): void;
}

export type ParseResult = { value: unknown } | { error: string };

// ---------------------------------------------------------------------------
// times

/** The latest time an attack can be at: the plan shows "mm:ss" and so the first hour. */
const LAST_SECOND = 59 * 60 + 59;

/**
 * Reads a time typed in a cell: "1:05", "01:05", "1.05" or a number of seconds ("65").
 * Null when it is not a time from the pull to the end of the first hour.
 */
export function parseOffset(text: string): TimeOffset | null {
  const value = (text || "").trim();
  let seconds: number;
  const parts = /^(\d{1,2})[:.](\d{1,2})$/.exec(value);
  if (parts) {
    const secs = +parts[2];
    if (secs > 59) {
      return null;
    }
    seconds = +parts[1] * 60 + secs;
  } else if (/^\d{1,4}$/.test(value)) {
    seconds = +value;
  } else {
    return null;
  }
  if (seconds > LAST_SECOND) {
    return null;
  }
  return Utils.formatTime(new Date(startOffsetConst + seconds * 1000));
}

/**
 * Where an attack put after this one goes: a few seconds later, but before the next
 * attack when there is room for that, so that it shows right after this one.
 */
export function timeAfter(holders: Holders, attack: BossAttackMap): Date {
  const at = attack.startAsNumber;
  const next = holders.bossAttacks
    .getAll()
    .map((a) => a.startAsNumber)
    .filter((t) => t > at)
    .reduce((min, t) => Math.min(min, t), Infinity);
  const gap = Math.floor((next - at) / 1000);
  const step = gap >= 2 ? Math.min(5, Math.floor(gap / 2)) : 1;
  return new Date(Math.min(at + step * 1000, startOffsetConst + LAST_SECOND * 1000));
}

/**
 * Where a new attack goes: 10 seconds after the last one, or at the pull.
 * @param within the phase it goes in: after the last attack of the phase and before its end, or at its start
 */
export function timeForNewAttack(holders: Holders, within?: TimeRange): Date {
  const last = holders.bossAttacks
    .getAll()
    .map((a) => a.startAsNumber)
    .filter((at) => !within || (at >= within.from && at < within.to))
    .reduce((max, at) => Math.max(max, at), -Infinity);
  if (last === -Infinity) {
    return new Date(within ? within.from : startOffsetConst);
  }
  const latest = Math.min(startOffsetConst + LAST_SECOND * 1000, within ? within.to - 1000 : Infinity);
  return new Date(Math.min(last + 10 * 1000, latest));
}

// ---------------------------------------------------------------------------
// actions

const hasAttack = (t: TableActionTarget) => !!t.attack;

/** "Add attack" of the top bar. */
export const addAttackAction: TableAction = {
  id: "addAttack",
  place: "table",
  label: "tableview.actions.addAttack",
  icon: "plus",
  appliesTo: () => true,
  run: (_, host) => host.newAttack(Utils.formatTime(timeForNewAttack(host.holders, host.phase))),
};

/** "Auto-plan" of the top bar: defensives until every hit leaves each player above the HP set. */
export const autoPlanAction: TableAction = {
  id: "autoPlan",
  place: "table",
  label: "tableview.actions.autoPlan",
  icon: "thunderbolt",
  appliesTo: () => true,
  run: (target, host) => host.autoPlan(target.attack ? [target.attack.id] : []),
};

export const editAttackAction: TableAction = {
  id: "editAttack",
  place: "row",
  label: "tableview.actions.editAttack",
  icon: "edit",
  keys: ["Enter"],
  appliesTo: hasAttack,
  run: (t, host) => host.editAttack(t.attack.id),
};

export const insertAttackAction: TableAction = {
  id: "insertAttack",
  place: "row",
  label: "tableview.actions.insertAttack",
  icon: "plus",
  appliesTo: hasAttack,
  run: (t, host) =>
    host.newAttack(Utils.formatTime(timeAfter(host.holders, t.attack))),
};

/** A copy of the attack at the same time. */
export const duplicateAttackAction: TableAction = {
  id: "duplicateAttack",
  place: "row",
  label: "tableview.actions.duplicateAttack",
  icon: "block",
  keys: ["Ctrl+D"],
  appliesTo: hasAttack,
  run: (t, host) =>
    host.execute([
      new AddBossAttackCommand(
        host.idgen.getNextId(EntryType.BossAttack),
        Utils.clone<IBossAbility>(t.attack.attack)
      ),
    ]),
};

/** The attack again later in the fight: several times, evenly spaced, or once at a time. */
export const repeatAttackAction: TableAction = {
  id: "repeatAttack",
  place: "row",
  label: "tableview.actions.repeatAttack",
  icon: "retweet",
  appliesTo: hasAttack,
  run: (t, host) => host.repeatAttacks([t.attack.id]),
};

export const copyAttackAction: TableAction = {
  id: "copyAttack",
  place: "row",
  label: "tableview.actions.copyAttack",
  icon: "copy",
  keys: ["Ctrl+C"],
  appliesTo: hasAttack,
  run: (t, host) => host.copyAttacks([t.attack.id]),
};

/** Pastes the attacks copied here or on the plan, after this attack. */
export const pasteAttacksAction: TableAction = {
  id: "pasteAttacks",
  place: "row",
  label: "tableview.actions.pasteAttacks",
  icon: "snippets",
  keys: ["Ctrl+V"],
  appliesTo: hasAttack,
  enabled: (_, host) => host.copiedAttacks > 0,
  run: (t, host) => host.pasteAttacks(timeAfter(host.holders, t.attack)),
};

export const deleteAttackAction: TableAction = {
  id: "deleteAttack",
  place: "row",
  label: "tableview.actions.deleteAttack",
  icon: "delete",
  danger: true,
  keys: ["Delete"],
  appliesTo: hasAttack,
  run: (t, host) => host.remove([t.attack.id]),
};

/** Removes the cooldown right-clicked or selected. */
export const removeCooldownAction: TableAction = {
  id: "removeCooldown",
  place: "item",
  label: "tableview.actions.removeCooldown",
  icon: "delete",
  danger: true,
  keys: ["Delete"],
  appliesTo: (t, host) =>
    !!t.itemId &&
    host.idgen.isAbilityUsage(t.itemId) &&
    !!host.holders.itemUsages.get(t.itemId),
  run: (t, host) => host.remove([t.itemId]),
};

/**
 * Lists the defensives of the column's job that can be on at the attack, and uses the
 * one picked at a good time before it. For tables with a column per job (refId the job's id).
 */
export const addCooldownAction: TableAction = {
  id: "addCooldown",
  place: "cell",
  label: "tableview.actions.addCooldown",
  icon: "plus-circle",
  emptyLabel: "tableview.actions.noCooldown",
  appliesTo: (t, host) =>
    !!t.attack && !!t.column?.refId && !!host.holders.jobs.get(t.column.refId),
  choices: (t, host) => cooldownChoices(t, host),
  run: (t, host, choice) => {
    const ability = choice && host.holders.abilities.get(choice.id);
    if (!ability) {
      return;
    }
    const at = getTimeGoodAbilityToUse(host.holders, ability, t.attack);
    if (at) {
      host.addAbility(ability, at);
    }
  },
};

function cooldownChoices(
  t: TableActionTarget,
  host: TableActionHost
): TableActionChoice[] {
  const jobId = t.column.refId;
  const defs = calculateAvailDefsForAttack(host.holders, t.attack.id).defs.find(
    (d) => d.jobId === jobId
  );
  const choices: TableActionChoice[] = [];
  for (const def of defs?.abilities || []) {
    const map = host.holders.abilities.get(def.id);
    if (
      map &&
      !choices.some((c) => c.id === map.id) &&
      abilityLevelValid(
        [map.ability.levelAcquired, map.ability.levelRemoved],
        host.level
      )
    ) {
      choices.push({ id: map.id, text: map.translated, icon: map.ability.icon });
    }
  }
  return choices;
}

// ---------------------------------------------------------------------------
// cell editors

/** The time of an attack, in the column named "time". */
export const attackTimeEditor: TableCellEditor = {
  column: "time",
  hint: "tableview.edit.timeHint",
  appliesTo: hasAttack,
  time: parseOffset,
  read: (t) => t.attack.offset,
  parse: (text) => {
    const offset = parseOffset(text);
    return offset ? { value: offset } : { error: "tableview.edit.invalidTime" };
  },
  save: (t, value, host) => {
    if (value === t.attack.offset) {
      return;
    }
    host.execute([
      new ChangeBossAttackCommand(
        t.attack.id,
        { offset: value as TimeOffset } as IBossAbility,
        false
      ),
    ]);
  },
};

/** The name of an attack, in the column named "boss". Only this attack is renamed. */
export const attackNameEditor: TableCellEditor = {
  column: "boss",
  hint: "tableview.edit.nameHint",
  appliesTo: hasAttack,
  read: (t) => t.attack.attack.name || "",
  parse: (text) => {
    const name = (text || "").trim();
    return name ? { value: name } : { error: "tableview.edit.invalidName" };
  },
  save: (t, value, host) => {
    if (value === t.attack.attack.name) {
      return;
    }
    host.execute([
      new ChangeBossAttackCommand(
        t.attack.id,
        { name: value as string } as IBossAbility,
        false
      ),
    ]);
  },
};

// ---------------------------------------------------------------------------
// sets, for templates to start from

/** What every table of boss attacks offers: attacks are added, edited, copied and removed. */
export const attackActions: TableAction[] = [
  addAttackAction,
  autoPlanAction,
  editAttackAction,
  insertAttackAction,
  duplicateAttackAction,
  repeatAttackAction,
  copyAttackAction,
  pasteAttacksAction,
  deleteAttackAction,
  removeCooldownAction,
];

export const attackEditors: TableCellEditor[] = [
  attackTimeEditor,
  attackNameEditor,
];
