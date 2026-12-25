import type { Holders } from "../Holders";
import type { IBoss } from "../Models";
import type { ICommandData } from "../UndoRedo";
import { Utils } from "../Utils";

/**
 * The part of a fight every client that follows it has to agree on: what the commands
 * change. What a client shows of it (filters, compact rows, the order of the jobs)
 * is not part of it.
 */
export interface ISyncState {
  jobs: Map<string, IJobState>;
  usages: Map<string, IUsageState>;
  stances: Map<string, IStanceState>;
  /** The attack of each boss attack, as JSON. */
  attacks: Map<string, string>;
  downtimes: Map<string, IDowntimeState>;
  target: string;
  /** Which boss template the plan has, as JSON; empty for none. */
  boss: string;
  /** Plan setting "Shields carry over between hits". */
  shieldsCarryOver: boolean;
  fromPrivateReport: boolean;
  /** The settings the plan was last auto-planned with, as JSON; empty for none. */
  autoPlan: string;
  /** Each sequence of boss attacks of the plan, as JSON. */
  sequences: Map<string, string>;
  /** The plan's notes; empty for none. */
  note: string;
}

interface IJobState {
  name: string;
  actor: string;
  pet: string;
  /** JSON */
  stats: string;
}

interface IUsageState {
  job: string;
  ability: string;
  start: string;
  /** JSON */
  settings: string;
  loaded: boolean;
}

interface IStanceState {
  job: string;
  ability: string;
  start: string;
  end: string;
  loaded: boolean;
}

interface IDowntimeState {
  start: string;
  end: string;
  color: string;
  comment: string;
  checkpoint: boolean;
}

/**
 * What a plan keeps of the boss template its attacks were loaded from: which template it is.
 * The template's attacks and phases are the plan's own, so they are left out.
 */
export function bossInfo(boss: IBoss | null | undefined): IBoss | null {
  if (!boss) {
    return null;
  }
  return {
    id: boss.id,
    name: boss.name,
    userName: boss.userName,
    isPrivate: boss.isPrivate,
    ref: boss.ref,
    game: boss.game,
  } as IBoss;
}

/**
 * The ids of the plan's jobs, top to bottom. Not part of the state: each client keeps its own
 * order, and only a command that sets it (setJobOrder, as a restore and its undo) changes theirs.
 */
export function jobOrder(holders: Holders): string[] {
  return holders.jobs
    .getAll()
    .slice()
    .sort((a, b) => a.index - b.index)
    .map((j) => j.id);
}

export function captureSyncState(holders: Holders, boss?: IBoss | null): ISyncState {
  const state: ISyncState = {
    jobs: new Map(),
    usages: new Map(),
    stances: new Map(),
    attacks: new Map(),
    downtimes: new Map(),
    target: holders.bossTargets.initialBossTarget,
    boss: boss ? JSON.stringify(bossInfo(boss)) : "",
    shieldsCarryOver: !!holders.shieldsCarryOver,
    fromPrivateReport: !!holders.fromPrivateReport,
    autoPlan: holders.autoPlan ? JSON.stringify(holders.autoPlan) : "",
    sequences: new Map((holders.sequences || []).map((s) => [s.id, JSON.stringify(s)] as const)),
    note: holders.note || "",
  };

  for (const job of holders.jobs.getAll()) {
    state.jobs.set(job.id, {
      name: job.job.name,
      actor: job.actorName,
      pet: job.pet,
      stats: JSON.stringify(job.storedStats),
    });
  }

  for (const usage of holders.itemUsages.getAll()) {
    const map = usage.ability;
    // a usage without its job is shown nowhere and no command reaches it
    if (!map || !map.job || !state.jobs.has(map.job.id)) {
      continue;
    }
    state.usages.set(usage.id, {
      job: map.job.id,
      ability: map.ability.name,
      start: Utils.formatTime(usage.start),
      settings: JSON.stringify(usage.settings ?? null),
      loaded: !!usage.loaded,
    });
  }

  for (const stance of holders.stances.getAll()) {
    if (!stance.ability || !stance.ability.job || !state.jobs.has(stance.ability.job.id)) {
      continue;
    }
    state.stances.set(stance.id, {
      job: stance.ability.job.id,
      ability: stance.stanceAbility.name,
      start: Utils.formatTime(stance.start),
      end: Utils.formatTime(stance.end),
      loaded: !!stance.loaded,
    });
  }

  for (const attack of holders.bossAttacks.getAll()) {
    state.attacks.set(attack.id, JSON.stringify(attack.attack));
  }

  for (const downtime of holders.bossDownTime.getAll()) {
    state.downtimes.set(downtime.id, {
      start: Utils.formatTime(downtime.start),
      end: Utils.formatTime(downtime.end),
      color: downtime.color || "",
      comment: downtime.comment || "",
      checkpoint: !!downtime.checkpoint,
    });
  }

  return state;
}

/**
 * The commands that turn the state `from` into the state `to` on any client that is in
 * the state `from`. This is how an undo reaches the other clients: as what it changed,
 * not as "undo", which would mean something else on a client with another history.
 */
export function diffSyncState(from: ISyncState, to: ISyncState): ICommandData[] {
  const commands: ICommandData[] = [];
  const command = (name: string, params: { [name: string]: any }) =>
    commands.push({ name, params });

  // Change job keeps the player's id: another job under the same id is removed and added again
  const sameJob = (id: string) => from.jobs.get(id)?.name === to.jobs.get(id)?.name;
  const removedJobs = keysOf(from.jobs).filter((id) => !sameJob(id));
  const addedJobs = keysOf(to.jobs).filter((id) => !sameJob(id));

  // Removing

  from.usages.forEach((usage, id) => {
    const now = to.usages.get(id);
    const replaced = now && (now.job !== usage.job || now.ability !== usage.ability);
    // removing a job removes its usages
    if ((!now || replaced) && sameJob(usage.job)) {
      command("removeAbility", { id, updateBossAttack: false });
    }
  });

  from.stances.forEach((stance, id) => {
    const now = to.stances.get(id);
    if (!now || now.job !== stance.job || now.ability !== stance.ability) {
      command("removeStance", { id, updateBossAttack: false });
    }
  });

  removedJobs.forEach((id) => command("removeJob", { id }));

  from.attacks.forEach((_, id) => {
    if (!to.attacks.has(id)) {
      command("removeBossAttack", { id, updateAttacks: false });
    }
  });

  from.downtimes.forEach((_, id) => {
    if (!to.downtimes.has(id)) {
      command("removeDowntime", { id });
    }
  });

  // Jobs

  addedJobs.forEach((id) => {
    const job = to.jobs.get(id);
    command("addJob", {
      id,
      jobName: job.name,
      prevBossTarget: from.target,
      doUpdates: true,
      actorName: job.actor || null,
      pet: job.pet || null,
    });
    if (job.stats !== "{}") {
      command("changeJobStats", { id, newData: job.stats });
    }
  });

  to.jobs.forEach((job, id) => {
    const was = from.jobs.get(id);
    if (!was || !sameJob(id)) {
      return;
    }
    if (was.stats !== job.stats) {
      command("changeJobStats", { id, newData: job.stats });
    }
    if (was.pet !== job.pet) {
      command("setJobPet", { id, pet: job.pet });
    }
    if ((was.actor || "") !== (job.actor || "")) {
      command("setJobActor", { id, actorName: job.actor || null });
    }
  });

  // Boss

  if (from.boss !== to.boss) {
    command("setBoss", { boss: to.boss ? JSON.parse(to.boss) : null });
  }

  to.attacks.forEach((attack, id) => {
    const was = from.attacks.get(id);
    if (was === undefined) {
      command("addBossAttack", { id, attack: JSON.parse(attack) });
    } else if (was !== attack) {
      command("changeBossAttack", {
        id,
        attack: JSON.parse(attack),
        updateAllWithSameName: false,
        // the attack as it is here, not merged into the attack there
        replace: true,
      });
    }
  });

  to.downtimes.forEach((downtime, id) => {
    const was = from.downtimes.get(id);
    if (!was) {
      command("addDowntime", {
        id,
        start: downtime.start,
        end: downtime.end,
        color: downtime.color,
        comment: downtime.comment,
        ...(downtime.checkpoint ? { checkpoint: true } : {}),
      });
      return;
    }
    if (was.start !== downtime.start || was.end !== downtime.end) {
      command("changeDowntime", { id, start: downtime.start, end: downtime.end });
    }
    if (was.color !== downtime.color) {
      command("changeDowntimeColor", { id, newColor: downtime.color });
    }
    if (was.comment !== downtime.comment) {
      command("changeDowntimeComment", { id, newComment: downtime.comment });
    }
    if (was.checkpoint !== downtime.checkpoint) {
      command("changeDowntimeCheckpoint", { id, checkpoint: downtime.checkpoint });
    }
  });

  // Usages

  to.usages.forEach((usage, id) => {
    const was = from.usages.get(id);
    const replaced = was && (was.job !== usage.job || was.ability !== usage.ability || !sameJob(usage.job));
    if (!was || replaced) {
      command("useAbility", {
        id,
        jobGroup: usage.job,
        abilityName: usage.ability,
        time: usage.start,
        loaded: usage.loaded,
        jobActor: null,
        settings: JSON.parse(usage.settings),
        // it is there, whatever it overlaps
        force: true,
      });
      return;
    }
    if (was.start !== usage.start) {
      command("moveAbility", { id, moveTo: usage.start });
    }
    if (was.settings !== usage.settings) {
      command("changeAbilitySettings", { id, newSettings: usage.settings });
    }
  });

  to.stances.forEach((stance, id) => {
    const was = from.stances.get(id);
    if (!was || was.job !== stance.job || was.ability !== stance.ability || !sameJob(stance.job)) {
      command("addStance", {
        id,
        jobGroup: stance.job,
        abilityName: stance.ability,
        start: stance.start,
        end: stance.end,
        loaded: stance.loaded,
      });
      return;
    }
    if (was.start !== stance.start || was.end !== stance.end) {
      command("moveStance", {
        id,
        moveStartTo: stance.start,
        moveEndTo: stance.end,
      });
    }
  });

  for (const setting of ["shieldsCarryOver", "fromPrivateReport"] as const) {
    if (!!from[setting] !== !!to[setting]) {
      command("setPlanSetting", {
        setting,
        prev: !!from[setting],
        value: !!to[setting],
      });
    }
  }

  if (from.autoPlan !== to.autoPlan) {
    command("setAutoPlan", {
      prev: from.autoPlan ? JSON.parse(from.autoPlan) : null,
      value: to.autoPlan ? JSON.parse(to.autoPlan) : null,
    });
  }

  from.sequences.forEach((sequence, id) => {
    if (!to.sequences.has(id)) {
      command("setSequence", { id, prev: JSON.parse(sequence), value: null });
    }
  });
  to.sequences.forEach((sequence, id) => {
    const was = from.sequences.get(id);
    if (was !== sequence) {
      command("setSequence", { id, prev: was ? JSON.parse(was) : null, value: JSON.parse(sequence) });
    }
  });

  if (from.note !== to.note) {
    command("setPlanNote", { prev: from.note, value: to.note });
  }

  // adding or removing a tank changes the target by itself, differently on each side
  if (from.target !== to.target || addedJobs.length || removedJobs.length) {
    command("switchTarget", { prevTarget: from.target, newTarget: to.target });
  }

  return commands;
}

/** True when both states are the same for every client. */
export function sameSyncState(a: ISyncState, b: ISyncState): boolean {
  return diffSyncState(a, b).length === 0 && diffSyncState(b, a).length === 0;
}

function keysOf<T>(map: Map<string, T>): string[] {
  return Array.from(map.keys());
}
