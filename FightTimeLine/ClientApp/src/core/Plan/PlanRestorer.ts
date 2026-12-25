import _ from "lodash";
import { defaultStats } from "../../Jobs/FFXIV/defaults";
import { normalizeSequences } from "../AttackSequences";
import { bossInfo, captureSyncState, diffSyncState, ISyncState } from "../Collab/SyncState";
import { CommandFactory } from "../CommandFactory";
import { jobOrder, SetJobOrderCommand } from "../commands/SetJobOrderCommand";
import { SetUnreadJobsCommand } from "../commands/SetUnreadJobsCommand";
import * as M from "../Models";
import { readStats } from "../Parties";
import { readPlanNote } from "../PlanNotes";
import { bossPartsOf, canonical } from "../PlanVersionDiff";
import {
  IAbilityUsageData,
  IFightSerializeData,
  IJobSerializeData,
  IStanceUsageData,
  SerializeController,
} from "../SerializeController";
import { normalizePlanData } from "../Survival/AutoPlanSettings";
import { Command, ICommandData } from "../UndoRedo";
import { Utils } from "../Utils";
import { DerivedRows } from "./DerivedRows";
import { bossGroup, PlanContext } from "./PlanContext";
import { resolveSavedJobName } from "./PlanLoader";
import { UnreadJobs } from "./UnreadJobs";

/** What a restore did. */
export interface RestoreResult {
  /** False when the plan was already as the version: nothing was done, there is nothing to undo. */
  changed: boolean;
  /** The fight level the version was saved at; the page switches to it, as the level control does. */
  level?: number;
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const objects = <T>(value: unknown): T[] =>
  Array.isArray(value) ? (value.filter((it) => _.isPlainObject(it)) as T[]) : [];

/** A time of a saved plan as the plan writes it, or undefined when it is not one. */
function normalTime(offset: unknown): string | undefined {
  if (typeof offset !== "string" || !/^-?\d+:\d{1,2}$/.test(offset.trim())) {
    return undefined;
  }
  return Utils.formatTime(Utils.getDateFromOffset(offset.trim()));
}

/** The settings of a use as one text, however they were written (once or twice as JSON, or not at all). */
function settingsKey(settings: unknown): string {
  let value = settings;
  for (let i = 0; i < 2 && typeof value === "string"; i++) {
    try {
      value = JSON.parse(value);
    } catch {
      return canonical(null);
    }
  }
  return canonical(value ?? null);
}

/**
 * The command as the others can read it. The settings of a use are given to the command as they
 * are, not as JSON: the command writes them as JSON itself, and JSON of JSON does not come back as
 * the settings on the other side.
 */
function sendable(data: ICommandData): ICommandData {
  if (data.name === "changeAbilitySettings" && typeof data.params?.newSettings === "string") {
    return { ...data, params: { ...data.params, newSettings: JSON.parse(data.params.newSettings) } };
  }
  return data;
}

/** The boss template a plan names, for comparing: none when it names nothing. */
function bossKey(boss: M.IBoss | null | undefined): string {
  if (!boss || (!boss.id && !boss.name && !boss.ref)) {
    return "";
  }
  return canonical({ id: boss.id || "", name: boss.name || "", ref: String(boss.ref ?? "") });
}

/**
 * Puts a version of the plan in place of the plan, as one step to undo: the commands that turn
 * the plan into the version, the way an undo reaches the others (see Collab/SyncState), so that
 * everyone who follows the plan gets it. What the version keeps of the plan and nothing else
 * changes: how this page shows it (View, Filter, the rows folded or compact) stays as it is.
 */
export class PlanRestorer {
  private readonly factory = new CommandFactory();

  constructor(
    private readonly ctx: PlanContext,
    private readonly derived: DerivedRows,
    /** Shows and hides rows again after the plan changed. */
    private readonly applyFilter: () => void
  ) {}

  restore(version: IFightSerializeData): RestoreResult {
    const { holders, history, presenter } = this.ctx;
    const level = typeof version?.level === "number" ? version.level : undefined;

    const target = this.targetOf(version);
    const from = this.currentState();
    if (bossKey(this.ctx.data.boss) === target.bossKey) {
      // the same template: whatever else the plan keeps of it is not a change
      from.boss = target.state.boss;
    }

    const data: ICommandData[] = diffSyncState(from, target.state);
    this.keepSequenceOrder(data, from, target.state);

    // a job this page does not know is not in its state: one the version does not have goes
    const keptUnread = new Set(target.unread.jobs.map((j) => j.id));
    holders.unreadJobs.jobs
      .filter((j) => typeof j.id === "string" && !keptUnread.has(j.id))
      .forEach((j) => data.push({ name: "removeJob", params: { id: j.id } }));

    const commands: Command[] = [];
    if (canonical(holders.unreadJobs) !== canonical(target.unread)) {
      // first: removing a job this page does not show takes it from them for good, not to undo
      commands.push(new SetUnreadJobsCommand(target.unread));
    }
    commands.push(...data.map((d) => this.factory.createFromData(sendable(d), presenter.view)).filter((c) => !!c));
    if (commands.length || !_.isEqual(this.orderAfter(target.order), target.order)) {
      // the rows of the version: added jobs come last otherwise
      commands.push(new SetJobOrderCommand(target.order));
    }
    if (!commands.length) {
      return { changed: false, level };
    }

    history.combineAndExecute(commands);
    this.derived.recalculateBossTargets();
    this.applyFilter();
    return { changed: true, level };
  }

  /** The order the known jobs would have once the commands ran: those kept where they are, the new ones after. */
  private orderAfter(order: string[]): string[] {
    const wanted = new Set(order);
    const now = jobOrder(this.ctx.holders).filter((id) => wanted.has(id));
    return [...now, ...order.filter((id) => !now.includes(id))];
  }

  /**
   * The plan as it is, in the same terms as the version: the attacks and the stats as Save writes
   * them, so that only what differs makes a command.
   */
  private currentState(): ISyncState {
    const { holders, data, gameService, presenter } = this.ctx;
    const state = captureSyncState(holders, data.boss);
    const serializer = new SerializeController(holders, gameService.name, undefined, data, presenter);
    state.attacks = new Map(bossPartsOf({ boss: serializer.serializeBoss() } as IFightSerializeData).attacks.map((a) => [a.id, canonical(a.ability)] as const));
    state.jobs.forEach((job) => (job.stats = canonical(JSON.parse(job.stats))));
    state.usages.forEach((use, id) => (use.settings = settingsKey(holders.itemUsages.get(id)?.settings ?? null)));
    state.autoPlan = holders.autoPlan ? canonical(holders.autoPlan) : "";
    state.sequences = new Map((holders.sequences || []).map((s) => [s.id, canonical(s)] as const));
    return state;
  }

  /**
   * The version as the state the plan is to be in, with what this page cannot show of it: the
   * jobs it does not know, kept as they were read, as a saved plan keeps them when it is opened.
   */
  private targetOf(version: IFightSerializeData): { state: ISyncState; unread: UnreadJobs; order: string[]; bossKey: string } {
    const { idgen, gameService, presenter } = this.ctx;
    const registry = gameService.jobRegistry;

    const state: ISyncState = {
      jobs: new Map(),
      usages: new Map(),
      stances: new Map(),
      attacks: new Map(),
      downtimes: new Map(),
      target: bossGroup,
      boss: "",
      shieldsCarryOver: version?.shieldsCarryOver === true,
      fromPrivateReport: version?.fromPrivateReport === true,
      autoPlan: "",
      sequences: new Map(),
      note: readPlanNote(version?.note),
    };
    const unread: UnreadJobs = { jobs: [], abilities: [], savedOrder: [] };

    // ---- the party, by row, as the loader reads it
    const order = (j: IJobSerializeData) => (typeof j.order === "number" ? j.order : 0);
    const saved = objects<IJobSerializeData>(version?.jobs).sort((a, b) => order(a) - order(b));
    unread.savedOrder = saved.map((j) => j.id).filter((id) => typeof id === "string");
    const known = new Map<string, M.IJob>();
    for (const j of saved) {
      const name = typeof j.name === "string" ? resolveSavedJobName(registry, j.name) : undefined;
      const job = name ? registry.getJob(name) : undefined;
      if (!job) {
        unread.jobs.push(j);
        continue;
      }
      const id = typeof j.id === "string" && j.id ? j.id : idgen.getNextId(M.EntryType.Job);
      if (known.has(id)) {
        continue;
      }
      known.set(id, job);
      const stats = _.isPlainObject(j.stats) ? readStats(j.stats) : defaultStats(job, presenter.fightLevel);
      state.jobs.set(id, {
        name: job.name,
        actor: text(j.actorName),
        pet: text(j.pet) || job.defaultPet,
        stats: canonical(stats),
      });
    }

    const unreadIds = new Set(unread.jobs.map((j) => j.id).filter((id) => id !== undefined && id !== null));
    for (const a of objects<IAbilityUsageData>(version?.abilities)) {
      if (unreadIds.has(a.job)) {
        unread.abilities.push(a);
        continue;
      }
      const job = known.get(text(a.job));
      const ability = job && this.abilityName(job, text(a.name));
      const start = normalTime(a.start);
      if (!ability || start === undefined || typeof a.id !== "string" || !a.id || state.usages.has(a.id)) {
        continue;
      }
      state.usages.set(a.id, { job: a.job, ability, start, settings: settingsKey(a.settings), loaded: false });
    }

    for (const s of objects<IStanceUsageData>(version?.stances)) {
      const job = known.get(text(s.job));
      const stance = job?.stances?.find((it) => it.ability.name === s.ability);
      const start = normalTime(s.start);
      const end = normalTime(s.end);
      if (!stance || start === undefined || end === undefined || typeof s.id !== "string" || !s.id) {
        continue;
      }
      state.stances.set(s.id, { job: s.job, ability: stance.ability.name, start, end, loaded: false });
    }

    // the boss's first target as the loader takes it: the tank the version names, else the first tank
    const tanks = [...known.entries()].filter(([, job]) => job.role === M.Role.Tank).map(([id]) => id);
    const initial = text(version?.initialTarget);
    state.target = tanks.includes(initial) ? initial : tanks[0] || bossGroup;

    // ---- the boss: its template, attacks and phases
    const boss = version?.boss && typeof version.boss === "object" ? version.boss : undefined;
    const key = bossKey(boss);
    state.boss = key ? JSON.stringify(bossInfo(boss)) : "";
    const parts = bossPartsOf(version);
    for (const a of parts.attacks) {
      const offset = normalTime(a.ability.offset);
      if (offset === undefined) {
        continue;
      }
      const id = typeof a.id === "string" && a.id ? a.id : idgen.getNextId(M.EntryType.BossAttack);
      if (!state.attacks.has(id)) {
        state.attacks.set(id, canonical({ ...a.ability, offset }));
      }
    }
    for (const d of parts.downTimes) {
      const start = normalTime(d.start);
      const end = normalTime(d.end);
      if (start === undefined || end === undefined) {
        continue;
      }
      const id = typeof d.id === "string" && d.id ? d.id : idgen.getNextId(M.EntryType.BossDownTime);
      state.downtimes.set(id, { start, end, color: text(d.color), comment: text(d.comment), checkpoint: d.checkpoint === true });
    }

    // ---- the plan's settings
    const autoPlan = normalizePlanData(version?.autoPlan);
    state.autoPlan = autoPlan ? canonical(autoPlan) : "";
    normalizeSequences(version?.sequences).forEach((s) => {
      if (!state.sequences.has(s.id)) {
        state.sequences.set(s.id, canonical(s));
      }
    });

    return { state, unread, order: [...known.keys()], bossKey: key };
  }

  /** The ability of the job by the name a plan keeps; older plans keep it in the saver's language. */
  private abilityName(job: M.IJob, name: string): string | undefined {
    if (!name) {
      return undefined;
    }
    if (job.abilities?.[name]) {
      return job.abilities[name].name;
    }
    const found = Object.values(job.abilities || {}).find((a) => a.translation && Object.values(a.translation).includes(name));
    return found?.name;
  }

  /**
   * The diff keeps a sequence where it is, puts a new one at the end and puts a removed one back at
   * the end on undo. Unless the plan has the same sequences in the same order as the version, every
   * sequence is taken out and put in again in the version's order, so that the plan and an undo
   * have the sequences in their order.
   */
  private keepSequenceOrder(data: ICommandData[], from: ISyncState, to: ISyncState): void {
    if (_.isEqual([...from.sequences.keys()], [...to.sequences.keys()])) {
      return;
    }
    const others = data.filter((d) => d.name !== "setSequence");
    data.length = 0;
    data.push(...others);
    // the last first: an undo puts them back in the order they had
    [...from.sequences].reverse().forEach(([id, sequence]) => data.push({ name: "setSequence", params: { id, prev: JSON.parse(sequence), value: null } }));
    to.sequences.forEach((sequence, id) => data.push({ name: "setSequence", params: { id, prev: null, value: JSON.parse(sequence) } }));
  }
}
