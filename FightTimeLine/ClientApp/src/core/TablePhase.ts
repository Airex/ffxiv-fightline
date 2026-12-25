import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { planClock } from "./Checkpoints";
import { ChoiceOptionsSetting, ITableOptions, TableOptionSettingType } from "./ExportModels";
import type { Holders } from "./Holders";
import type { IPresenterData } from "./Models";
import { wholeSecond } from "./TableModels";

/*
 * The Phase option of the tables in time order: the whole fight, one phase of the plan, or what is
 * in none. This is the one place that knows which phase a table shows and which times are in it.
 */

/** The name of the option, and of its parameter in the link of a table: ?ph=<id of the phase>. */
export const PHASE_OPTION = "ph";
/** The table shows the whole fight: the default, which a link does not carry. */
export const WHOLE_FIGHT = "all";
/** The table shows what is in no phase of the plan. */
export const OUTSIDE_PHASES = "none";

type PlanPhases = Pick<Holders, "bossDownTime">;
type PlanAttacks = Pick<Holders, "bossDownTime" | "bossAttacks">;
type Clock = Partial<Pick<IPresenterData, "view" | "checkpoints">>;

/** A phase in whole seconds. A phase can be drawn from its end to its start: `from` is the earlier one. */
type PhaseRange = { id: string; comment: string; from: number; to: number };

/** The phase a table shows. */
export type PickedPhase = {
  id: string;
  /** Its name as the option lists it; for Outside phases the translation key. */
  label: string;
  /** Whether the time is in it. */
  contains(at: number | Date): boolean;
  /** Its start and its end; none for Outside phases. */
  range?: { from: number; to: number };
};

/** The phases of the plan, in order of their start, then of their end. */
function phasesOf(holders: PlanPhases): PhaseRange[] {
  return holders.bossDownTime
    .getAll()
    .map((phase) => {
      const [start, end] = [wholeSecond(phase.start), wholeSecond(phase.end)];
      return { id: phase.id, comment: (phase.comment || "").trim(), from: Math.min(start, end), to: Math.max(start, end) };
    })
    .sort((a, b) => a.from - b.from || a.to - b.to);
}

/** The phase goes on at the time: where a phase ends, the one that starts there does. */
const goesOn = (phase: PhaseRange, at: number): boolean => phase.from <= at && at < phase.to;

/** The time is in the phase. Its very end is, while no other phase goes on then, as an enrage that ends the last one. */
const isIn = (phase: PhaseRange, phases: PhaseRange[], at: number): boolean =>
  goesOn(phase, at) || (at === phase.to && !phases.some((other) => goesOn(other, at)));

const isOutside = (phases: PhaseRange[], at: number): boolean => !phases.some((phase) => isIn(phase, phases, at));

/**
 * The phases to choose from, in order of their start: each by its comment, one without by its times
 * as its side panel shows them. Those that would read the same get their start after the name.
 */
export function phaseChoices(holders: PlanPhases, presenter?: Clock): { id: string; text: string }[] {
  const clock = planClock(presenter);
  const named = phasesOf(holders).map((phase) => ({
    phase,
    text: phase.comment || `${clock.at(phase.from)}–${clock.end(phase.to)}`,
  }));
  return named.map(({ phase, text }) => ({
    id: phase.id,
    text: named.some((other) => other.phase !== phase && other.text === text) ? `${text} ${clock.at(phase.from)}` : text,
  }));
}

/** The Phase option of a table, shown while the plan has a phase. */
export function phaseOption(holders: PlanAttacks, presenter?: Clock): ChoiceOptionsSetting {
  const phases = phasesOf(holders);
  const outside =
    phases.length > 0 && holders.bossAttacks.getAll().some((attack) => isOutside(phases, wholeSecond(attack.startAsNumber)));
  return {
    name: PHASE_OPTION,
    defaultValue: WHOLE_FIGHT,
    displayName: marker("tableview.phase.option"),
    description: marker("tableview.phase.hint"),
    kind: TableOptionSettingType.Choice,
    // phases can come and go while the table is open
    get visible() {
      return holders.bossDownTime.getAll().length > 0;
    },
    options: {
      items: [
        { id: WHOLE_FIGHT, text: marker("tableview.phase.whole") },
        ...phaseChoices(holders, presenter),
        ...(outside ? [{ id: OUTSIDE_PHASES, text: marker("tableview.phase.outside") }] : []),
      ],
    },
  };
}

/** What the option offers, as one text: when it changes, the option is made again. */
export function phaseSignature(holders: PlanAttacks, presenter?: Clock): string {
  return JSON.stringify(phaseOption(holders, presenter).options.items.map((item) => [item.id, item.text]));
}

/** The phase the options pick; undefined for the whole fight, also when the plan no longer has the phase. */
export function pickedPhase(holders: PlanPhases, options: ITableOptions | undefined, presenter?: Clock): PickedPhase | undefined {
  const id = options?.[PHASE_OPTION];
  if (!id || id === WHOLE_FIGHT) {
    return undefined;
  }
  const phases = phasesOf(holders);
  if (id === OUTSIDE_PHASES) {
    return phases.length
      ? { id, label: marker("tableview.phase.outside"), contains: (at) => isOutside(phases, wholeSecond(at)) }
      : undefined;
  }
  const phase = phases.find((p) => p.id === id);
  return (
    phase && {
      id,
      label: phaseChoices(holders, presenter).find((choice) => choice.id === id).text,
      contains: (at) => isIn(phase, phases, wholeSecond(at)),
      range: { from: phase.from, to: phase.to },
    }
  );
}
