import { Holders } from "../../core/Holders";
import { abilityLevelValid } from "../../core/Defensives/functions";
import { AutoPlanResult, UncoveredReason } from "../../core/Survival/AutoPlan";
import {
  abilityAllowed,
  abilityKey,
  AutoPlanPlanData,
  AutoPlanPreset,
  AutoPlanRun,
  AutoPlanSettings,
  builtInPresets,
  copySettings,
  DEFAULT_PRESET,
  defaultAutoPlanSettings,
  sameSettings,
} from "../../core/Survival/AutoPlanSettings";
import { PlanClock, planClock } from "../../core/Checkpoints";
import { startOffsetConst } from "../../core/Utils";

/** A player of the plan, for the "Players" list. */
export interface AutoPlanPlayer {
  id: string;
  name: string;
  icon: string;
}

/** An ability auto-plan may use, for the "Abilities" list. */
export interface AutoPlanAbilityItem {
  /** Its key in the settings (abilityKey). */
  key: string;
  name: string;
  icon: string;
  invuln: boolean;
  gcd: boolean;
}

/** The abilities of one job: two players of the same job share them, as presets do. */
export interface AutoPlanJobAbilities {
  jobName: string;
  jobIcon: string;
  abilities: AutoPlanAbilityItem[];
}

/** A hit the plan could not get above the floor, as the dialog lists it. */
export interface AutoPlanUncoveredRow {
  attackId: string;
  time: string;
  name: string;
  reason: UncoveredReason;
  lowestPercent?: number;
}

/** What a run did, as the dialog shows it. */
export interface AutoPlanOutcome {
  added: number;
  removed: number;
  attacks: number;
  uncovered: AutoPlanUncoveredRow[];
}

export interface AutoPlanDialogData {
  players: AutoPlanPlayer[];
  jobs: AutoPlanJobAbilities[];
  /** The boss attacks selected on the timeline when the dialog opened. */
  selectedAttackIds: string[];
  /** Seconds from the pull to the last attack: the end of the time range to start with. */
  lastSecond: number;
  /** The time since the checkpoint before a time typed in the range, shown under it; undefined without one. */
  sinceCheckpoint?: PlanClock["since"];
  /** What the plan was last auto-planned with; null when it never was. */
  planData: AutoPlanPlanData | null;
  /** The user's own presets. */
  userPresets: AutoPlanPreset[];
  savePresets(presets: AutoPlanPreset[]): void;
  /** Plans and applies the run as one step to undo; resolves to what it did. */
  plan(run: AutoPlanRun, preset: string | undefined): Promise<AutoPlanOutcome>;
  /** Undoes the run just applied. */
  undo(): void;
  /** Shows an attack the run could not cover: selects it on the timeline. */
  showAttack(attackId: string): void;
}

/** The players of the plan, in its order. */
export function autoPlanPlayers(holders: Holders): AutoPlanPlayer[] {
  return holders.jobs.getAll().map((j) => ({
    id: j.id,
    name: j.actorName || j.translated || j.job.name,
    icon: j.job.icon,
  }));
}

/**
 * The abilities auto-plan may add, by job: the defensives of the plan's jobs at its level,
 * without follow-ups (placing their ability adds them).
 */
export function autoPlanJobs(holders: Holders): AutoPlanJobAbilities[] {
  const level = holders.level || 100;
  const byJob = new Map<string, AutoPlanJobAbilities>();
  for (const job of holders.jobs.getAll()) {
    const jobName = job.job.name;
    if (byJob.has(jobName)) {
      continue;
    }
    const abilities = holders.abilities
      .getByParentId(job.id)
      .filter(
        (a) =>
          a.isDef &&
          !a.ability.followUp &&
          abilityLevelValid([a.ability.levelAcquired, a.ability.levelRemoved], level)
      )
      .map((a) => ({
        key: abilityKey(jobName, a.ability.name),
        name: a.translated || a.ability.name,
        icon: a.ability.icon,
        invuln: !!a.ability.invuln,
        gcd: !!a.ability.gcd,
      }));
    if (abilities.length) {
      byJob.set(jobName, { jobName: job.translated || jobName, jobIcon: job.job.icon, abilities });
    }
  }
  return [...byJob.values()];
}

/** Seconds from the pull to the last attack, 0 without attacks. */
export function lastAttackSecond(holders: Holders): number {
  const last = Math.max(startOffsetConst, ...holders.bossAttacks.getAll().map((a) => a.startAsNumber));
  return Math.ceil((last - startOffsetConst) / 1000);
}

/** A time typed as "m:ss" (or plain seconds) in seconds from the pull; null when it is not one. */
export function parseTime(text: string): number | null {
  const t = (text ?? "").trim();
  const m = /^(\d{1,3}):([0-5]?\d)$/.exec(t) ?? /^()(\d{1,5})$/.exec(t);
  if (!m) {
    return null;
  }
  return (m[1] ? Number(m[1]) * 60 : 0) + Number(m[2]);
}

/** Seconds from the pull as "m:ss". */
export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Every preset to pick from: the built-in ones, then the user's. */
export function allPresets(user: AutoPlanPreset[]): AutoPlanPreset[] {
  return [...builtInPresets(), ...user];
}

/** The preset the settings are, if any; the remembered one first when two are the same. */
export function presetFor(settings: AutoPlanSettings, presets: AutoPlanPreset[], remembered?: string): string | undefined {
  const same = presets.filter((p) => sameSettings(p.settings, settings));
  return (same.find((p) => p.id === remembered) ?? same[0])?.id;
}

/** The settings and players the dialog opens with: the plan's last run, or the default preset. */
export function startingPoint(data: Pick<AutoPlanDialogData, "planData" | "players">): {
  settings: AutoPlanSettings;
  excluded: string[];
  preset?: string;
} {
  const ids = data.players.map((p) => p.id);
  if (data.planData) {
    return {
      settings: copySettings(data.planData.settings),
      excluded: data.planData.excludedPlayers.filter((id) => ids.includes(id)),
      preset: data.planData.preset,
    };
  }
  return { settings: defaultAutoPlanSettings(), excluded: [], preset: DEFAULT_PRESET };
}

/** The abilities switched on, counted over the list shown. */
export function allowedCount(settings: AutoPlanSettings, jobs: AutoPlanJobAbilities[]): { on: number; all: number } {
  let on = 0;
  let all = 0;
  for (const j of jobs) {
    for (const a of j.abilities) {
      all++;
      if (abilityAllowed(settings, a.key, a.invuln)) {
        on++;
      }
    }
  }
  return { on, all };
}

/**
 * The settings with an ability switched on or off. A choice that is the ability's default is
 * dropped, so the settings stay equal to a preset that never named it.
 */
export function withAbility(settings: AutoPlanSettings, item: AutoPlanAbilityItem, on: boolean): AutoPlanSettings {
  const next = copySettings(settings);
  if (on === !item.invuln) {
    delete next.abilities[item.key];
  } else {
    next.abilities[item.key] = on;
  }
  return next;
}

/** What a run did, with the attacks it could not cover named, in time order. */
export function outcomeOf(holders: Holders, result: AutoPlanResult, added: number): AutoPlanOutcome {
  return {
    added,
    removed: result.remove.length,
    attacks: result.attacks,
    uncovered: result.uncovered.map((u) => {
      const attack = holders.bossAttacks.get(u.attackId);
      return {
        attackId: u.attackId,
        time: attack ? planClock(attack.presenter).at(attack.start) : "",
        name: attack?.attack.name || "",
        reason: u.reason,
        lowestPercent: u.lowestPercent,
      };
    }),
  };
}
