import {
  addCheckpoint, aoe, boss, createController, createHolders, damage, endsAfter, hp, job, jobs, placeUse, play, shieldsCarryOver,
} from "../tests/testFunctions";
import { FFXIVJobRegistryService } from "../services/jobregistry-ffxiv.service";
import { calculateMitigationForAllAttacks, defsAt } from "./Defensives/functions";
import { BossAttackDefensiveTemplateV2 } from "./ExportTemplates/BossAttackDefensiveTemplate";
import { IExportItemCommon } from "./ExportModels";
import { FrameOptions, visibleFrameTemplate } from "./Frame";
import { IdGenerator } from "./Generators";
import { AbilityUsageMap } from "./Maps";
import { ENDED_BY_HAND_SIGN } from "./Maps/AbilityUsageMap";
import { ISettingData, settings } from "./Models";
import { PresenterManager } from "./PresentationManager";
import { autoUseSettings, isAutoUse } from "./Survival/AutoPlan";
import { mitigationCurve } from "./Survival/MitigationCurve";
import { wastedUses } from "./Survival/Wasted";
import { IUpdateOptions } from "./UndoRedo";
import { Utils } from "./Utils";
import { LocalStorageService } from "../services/LocalStorageService";

// A use whose effect the player ends before its full time (the setting Ends after).

type Plan = ReturnType<typeof play>;
const at = (offset: string) => Utils.getDateFromOffset(offset);
const only = (p: Plan) => p.holders.itemUsages.getAll()[0];
const itemOf = (use: AbilityUsageMap) => (use as unknown as { item: { title: string; start: Date; end: Date } }).item;
/** Passage of Arms (18 s) at 1:00, ended as `value` says. */
const passage = (value?: unknown) =>
  play(job("PLD", hp(100000)), jobs.PLD("1:00", "Passage of Arms", ...(value === undefined ? [] : [endsAfter(value)])));

afterEach(() => localStorage.clear());

describe("the abilities that can be ended by hand", () => {
  // each was looked at: the list changes only on purpose
  it("are these 17", () => {
    const registry = new FFXIVJobRegistryService();
    const names = registry
      .getJobs()
      .flatMap((j) => Object.values(j.abilities).filter((a) => a.settings.some((s) => s.name === "endsAfter")).map((a) => `${j.name} ${a.name}`));

    expect(names.sort()).toEqual([
      "AST Collective Unconscious", "AST Earthly Star", "AST Horoscope", "AST Macrocosmos",
      "BLM Ley Lines",
      "BRD Army's Paeon", "BRD Mage's Ballad", "BRD The Wanderer's Minuet",
      "DNC Improvisation",
      "MCH Flamethrower", "MCH Wildfire",
      "PLD Cover", "PLD Passage of Arms",
      "RPR Enshroud",
      "SCH Sacred Soil",
      "WHM Asylum", "WHM Liturgy of the Bell",
    ]);
  });
});

describe("a use ended by hand", () => {
  it("is one with a number of seconds below the full time, of an ability that has the setting", () => {
    for (const value of [undefined, null, 0, "5", 18, 25, NaN]) {
      const use = only(passage(value));
      expect(use.endsAfter, String(value)).toBeUndefined();
      expect(use.calculatedDuration).toBe(18);
    }
    expect(only(passage(5)).endsAfter).toBe(5);
    expect(only(play(jobs.PLD("1:00", "Rampart", endsAfter(5)))).endsAfter).toBeUndefined();
  });

  it("lasts that long, and so does each of its statuses", () => {
    const use = only(passage(5));
    const [status] = use.ability.ability.statuses;

    expect(use.calculatedDuration).toBe(5);
    expect(use.durationOf(status)).toBe(5);
    expect(use.durationOf({ duration: 3 })).toBe(3);
    expect(only(passage()).durationOf(status)).toBe(18);
  });

  it("covers what lands up to its end, that second included", () => {
    const covers = (use: AbilityUsageMap) => ["1:00", "1:05", "1:06", "1:18", "1:19"].map((o) => use.checkCoversDate(at(o)));
    const active = (use: AbilityUsageMap) => ["1:00", "1:05", "1:06", "1:18", "1:19"].map((o) => use.getActiveStatusesAtTime(at(o)).length > 0);

    expect(covers(only(passage(5)))).toEqual([true, true, false, false, false]);
    expect(active(only(passage(5)))).toEqual([true, true, false, false, false]);
    expect(covers(only(passage()))).toEqual([true, true, true, true, false]);
    expect(active(only(passage()))).toEqual([true, true, true, true, false]);
  });

  it("ends a status that starts later at the same moment as the others", () => {
    const use = only(passage(5));
    use.ability.ability.statuses = [{ duration: 18, delay: 3 }];

    expect(["1:02", "1:03", "1:05", "1:06"].map((o) => use.getActiveStatusesAtTime(at(o)).length)).toEqual([0, 1, 1, 0]);
  });

  it("keeps its bar as long as it was, and its tooltip tells when the effect ends", () => {
    const [whole, ended] = [only(passage()), only(passage(5))].map(itemOf);

    expect([ended.start, ended.end]).toEqual([whole.start, whole.end]);
    expect(Utils.formatTime(ended.end)).toBe("03:00");
    expect(whole.title).not.toContain("⏹");
    expect(ended.title).toBe(whole.title + `<div>${ENDED_BY_HAND_SIGN} 01:05</div>`);
  });

  it("tells the end by the clock of the plan, and not when a checkpoint comes first", () => {
    const later = passage();
    addCheckpoint(later, "0:10", "0:50");
    later.controller.uses.setEndsAfter(only(later).id, 5);
    expect(itemOf(only(later)).title).toContain(`${ENDED_BY_HAND_SIGN} 00:15`);

    const cut = passage(10);
    addCheckpoint(cut, "0:50", "1:05");
    expect(itemOf(only(cut)).title).not.toContain("⏹");
  });

  it("has its whole recast", () => {
    for (const value of [undefined, 5]) {
      const p = passage(value);
      expect(placeUse(p, "PLD", "Passage of Arms", "1:10")).toBeUndefined();
      expect(placeUse(p, "PLD", "Passage of Arms", "2:59")).toBeUndefined();
      expect(placeUse(p, "PLD", "Passage of Arms", "3:00")).toBeDefined();
    }
  });
});

describe("what a plan counts of it", () => {
  const planned = (value?: unknown) =>
    play(
      job("PLD", hp(100000)),
      boss("1:03", "First", aoe, damage(1000)),
      boss("1:12", "Second", aoe, damage(1000)),
      jobs.PLD("1:00", "Passage of Arms", ...(value === undefined ? [] : [endsAfter(value)]))
    );
  const mitigations = (p: Plan) => ["First", "Second"].map((name) => p.mitigate(name).mitigations[0].mitigation);

  it("mitigates the attack before its end, not the one after", () => {
    expect(mitigations(planned())).toEqual([0.15, 0.15]);

    const p = planned(5);
    expect(mitigations(p)).toEqual([0.15, 0]);
    expect(["1:03", "1:05", "1:06"].map((o) => defsAt(p.holders, at(o)).length)).toEqual([1, 1, 0]);
  });

  it("ends the step of the mitigation curve there", () => {
    const step = (p: Plan) => {
      const s = mitigationCurve(p.holders).steps.find((it) => it.physical > 0);
      return [s.start, s.end].map((t) => Utils.formatTime(new Date(t)));
    };
    expect(step(planned())).toEqual(["01:00", "01:18"]);
    expect(step(planned(5))).toEqual(["01:00", "01:05"]);
  });

  it("is wasted when the only attack comes after its end", () => {
    const wasted = (value?: unknown) =>
      wastedUses(
        play(
          job("PLD", hp(100000)),
          boss("1:12", "Second", aoe, damage(110000)),
          jobs.PLD("1:00", "Passage of Arms", ...(value === undefined ? [] : [endsAfter(value)]))
        ).holders,
        0.1
      ).map((w) => w.kind);
    expect(wasted()).not.toContain("noHit");
    expect(wasted(5)).toEqual(["noHit"]);
  });

  it("covers in the Defence table only the attack before its end", () => {
    const covered = (p: Plan) => {
      const template = new BossAttackDefensiveTemplateV2();
      const presenter = new PresenterManager(new LocalStorageService());
      const jobRegistry = new FFXIVJobRegistryService();
      const options = Object.fromEntries(template.loadOptions(p.holders).map((o) => [o.name, o.defaultValue]));
      const set = template.buildTable({ holders: p.holders, options: { ...options, l: 100, c: true }, presenter, jobRegistry } as never);
      return set.rows.map((r) => r.cells.flatMap((c) => c.items).filter((i) => (i as IExportItemCommon)?.text === "Passage of Arms").length);
    };
    expect(covered(planned())[0]).toBe(1);
    expect(covered(planned(5))).toEqual([1, 0]);
  });

  it("gives way to a checkpoint before it", () => {
    const p = planned(10);
    addCheckpoint(p, "0:50", "1:02");
    expect(mitigations(p)).toEqual([0, 0]);
    expect(only(p).checkCoversDate(at("1:01"))).toBe(true);
    expect(only(p).checkCoversDate(at("1:02"))).toBe(false);
  });

  // no ability with a shield can be ended by hand today: Shake It Off is given the setting here
  it("ends a shield with it, with shields carrying over or not", () => {
    for (const setting of [[], [shieldsCarryOver]]) {
      const p = play(
        job("WAR", hp(100000)),
        jobs.WAR("1:00", "Shake It Off"),
        boss("1:03", "First", aoe, damage(1000)),
        boss("1:12", "Second", aoe, damage(1000)),
        ...setting
      );
      const use = only(p);
      use.ability.ability.settings = [...use.ability.ability.settings, settings.endsAfter];
      const absorbs = () => ["First", "Second"].map((n) => calculateMitigationForAllAttacks(p.holders).get(p.attackId(n)).mitigations[0].absorb > 0);
      expect(absorbs()).toEqual([true, true]);

      p.controller.uses.setEndsAfter(use.id, 5);
      expect(absorbs()).toEqual([true, false]);
    }
  });

  it("ends a song on the damage buffs heatmap", () => {
    const presenter = new PresenterManager(new LocalStorageService());
    presenter.view.buffmap = true;
    const holders = createHolders();
    const controller = createController(holders, { presenter });
    controller.party.addJob("BRD", "BRD");
    const song = placeUse({ controller, holders } as Plan, "BRD", "Mage's Ballad", "1:00");
    const ends = () => holders.heatMaps.getAll().map((h) => Utils.formatTime((h as unknown as { item: { end: Date } }).item.end));
    expect(ends()).toEqual(["01:45"]);

    controller.uses.setEndsAfter(song.id, 20);
    expect(ends()).toEqual(["01:20"]);
    controller.history.undo();
    expect(ends()).toEqual(["01:45"]);
  });
});

describe("changing the settings of a use", () => {
  /** The plan with one attack in the full 18 s and one after; `updates` gets what each command asks to draw again. */
  const planned = () => {
    const p = play(
      job("PLD", hp(100000)),
      boss("1:12", "Inside", aoe, damage(1000)),
      boss("1:30", "Outside", aoe, damage(1000)),
      jobs.PLD("1:00", "Passage of Arms")
    );
    const updates: IUpdateOptions[] = [];
    const context = (p.controller.history as any).storage.context;
    const update = context.update;
    context.update = (options: IUpdateOptions) => {
      updates.push(options);
      update(options);
    };
    return { p, use: only(p), updates, uses: p.controller.uses };
  };
  const stored = (use: AbilityUsageMap) => use.settings as ISettingData[] | null;

  it("draws the use again and names the attacks of its full time, on undo too", () => {
    const { p, use, updates, uses } = planned();
    const drawn: unknown[] = [];
    p.holders.itemUsages.update = ((update) => (items) => {
      drawn.push(...items.map((i) => itemOf(i).title.includes("⏹")));
      update.call(p.holders.itemUsages, items);
    })(p.holders.itemUsages.update);

    uses.updateAbilitySettings(use.id, [{ name: "endsAfter", value: 5 }]);
    p.controller.history.undo();

    const expected = expect.objectContaining({ abilityChanged: use.ability, updateBossAttacks: [p.attackId("Inside")], updateBossTargets: true });
    expect(updates).toEqual([expected, expected]);
    expect(drawn).toEqual([true, false]);
  });

  it("puts a changed note in the tooltip at once", () => {
    const { p, use, uses } = planned();
    uses.updateAbilitySettings(use.id, [{ name: "note", value: "stack" }]);
    expect(itemOf(use).title).toContain("<div>stack</div>");
    p.controller.history.undo();
    expect(itemOf(use).title).not.toContain("stack");
  });

  it("does not store an empty Ends after", () => {
    const { use, uses } = planned();
    const note = { name: "note", value: "x" };
    for (const value of [null, undefined, 0, "", "5"]) {
      uses.updateAbilitySettings(use.id, [note, { name: "endsAfter", value }]);
      expect(stored(use), String(value)).toEqual([note]);
    }
    uses.updateAbilitySettings(use.id, [note, { name: "endsAfter", value: 5 }]);
    expect(stored(use)).toEqual([note, { name: "endsAfter", value: 5 }]);
  });

  it("puts Ends after in, replaces it and takes it out, and leaves the other settings", () => {
    const { use, uses } = planned();
    const note = { name: "note", value: "x" };
    uses.updateAbilitySettings(use.id, [note]);

    uses.setEndsAfter(use.id, 5);
    expect(stored(use)).toEqual([note, { name: "endsAfter", value: 5 }]);
    uses.setEndsAfter(use.id, 7);
    expect(stored(use)).toEqual([note, { name: "endsAfter", value: 7 }]);
    uses.setEndsAfter(use.id, undefined);
    expect(stored(use)).toEqual([note]);
  });

  it("takes a use over from Auto-plan, as saving its settings does: a later run does not replace it", () => {
    const { use, uses } = planned();
    uses.updateAbilitySettings(use.id, autoUseSettings());
    expect(isAutoUse(use)).toBe(true);
    // nothing changes: it stays Auto-plan's
    uses.setEndsAfter(use.id, undefined);
    expect(isAutoUse(use)).toBe(true);
    uses.setEndsAfter(use.id, 5);
    expect([isAutoUse(use), stored(use)]).toEqual([false, [{ name: "endsAfter", value: 5 }]]);
  });

  it("leaves a use that had no settings without any once it runs its full time again", () => {
    const { p, uses } = planned();
    const use = placeUse(p, "PLD", "Passage of Arms", "4:00");
    expect(stored(use)).toBeNull();
    uses.setEndsAfter(use.id, 5);
    uses.setEndsAfter(use.id, undefined);
    expect(stored(use)).toBeNull();
  });

  it("is no command when nothing changes, the ability has no such setting or the use is gone", () => {
    const { p, use, updates, uses } = planned();
    uses.setEndsAfter(use.id, undefined);
    uses.setEndsAfter("gone", 5);
    const rampart = placeUse(p, "PLD", "Rampart", "2:00");
    updates.length = 0;
    uses.setEndsAfter(rampart.id, 5);
    expect(updates).toEqual([]);

    uses.setEndsAfter(use.id, 5);
    uses.setEndsAfter(use.id, 5);
    expect(updates).toHaveLength(1);
  });
});

describe("the bar of a use", () => {
  const frame = (p: Plan, options: Partial<FrameOptions> = {}) => {
    const use = only(p);
    return visibleFrameTemplate(
      new IdGenerator(),
      p.holders,
      {} as never,
      { statusesAsRows: false, colorfulDurations: false, endMark: false, endHandle: false, ...options },
      { id: use.id, group: use.ability.id, content: "", start: use.start }
    );
  };
  const box = (html: string) => Object.assign(document.createElement("div"), { innerHTML: html });
  const leftOf = (html: string, selector: string) => {
    const el = box(html).querySelector<HTMLElement>(selector);
    return el && parseFloat(el.style.left);
  };
  const effect = (html: string) => parseFloat(box(html).querySelector<HTMLElement>(".progress-fl").style.width);

  it("has its effect part up to where it is ended", () => {
    expect(effect(frame(passage()))).toBeCloseTo((18 / 120) * 100);
    expect(effect(frame(passage(5)))).toBeCloseTo((5 / 120) * 100);
    expect(effect(frame(passage(5), { statusesAsRows: true }))).toBeCloseTo((5 / 120) * 100);
  });

  it("has a mark there, only with the option on and only when it is ended by hand", () => {
    expect(leftOf(frame(passage(5), { endMark: true }), ".use-end-mark")).toBeCloseTo((5 / 120) * 100);
    expect(leftOf(frame(passage(5)), ".use-end-mark")).toBeNull();
    // the option changes nothing on any other bar
    expect(frame(passage(), { endMark: true })).toBe(frame(passage()));
  });

  it("has a handle at the end of the effect where uses can be moved, ended by hand or not", () => {
    const p = passage(5);
    const html = frame(p, { endHandle: true });
    expect(leftOf(html, ".use-end-handle")).toBeCloseTo((5 / 120) * 100);
    expect(box(html).querySelector(".use-end-handle").getAttribute("data-use")).toBe(only(p).id);
    expect(leftOf(frame(passage(), { endHandle: true }), ".use-end-handle")).toBeCloseTo((18 / 120) * 100);
    expect(leftOf(frame(p), ".use-end-handle")).toBeNull();
  });

  it("is as it was for an ability that cannot be ended by hand", () => {
    const rampart = () => play(jobs.PLD("1:00", "Rampart", endsAfter(5)));
    expect(frame(rampart(), { endMark: true, endHandle: true })).toBe(frame(play(jobs.PLD("1:00", "Rampart"))));
  });

  it("has neither when a checkpoint ends the effect before", () => {
    const at4 = passage(5);
    addCheckpoint(at4, "0:50", "1:04");
    const html = frame(at4, { endMark: true, endHandle: true });
    expect(html).not.toContain("use-end");
    expect(effect(html)).toBeCloseTo(100);

    const at10 = passage(5);
    addCheckpoint(at10, "0:50", "1:10");
    expect(leftOf(frame(at10, { endMark: true, endHandle: true }), ".use-end-mark")).toBeCloseTo(50);
    expect(leftOf(frame(at10, { endMark: true, endHandle: true }), ".use-end-handle")).toBeCloseTo(50);
  });
});
