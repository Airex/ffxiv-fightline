import _ from "lodash";
import { LocalStorageService } from "../services/LocalStorageService";
import { PresenterManager } from "../core/PresentationManager";
import { IFightSerializeData } from "../core/SerializeController";
import { Warnings } from "../core/Warnings";
import { boss, createController, createHolders, damage, jobs, play } from "./testFunctions";

// Follow-up abilities. Windows from the official job guides, Patch 7.5: Divine Grace (Temperance) and
// Suntouched (Neutral Sect) last 30 s, the Seraph 22 s
describe("Follow-up abilities", () => {
  const followUps = (...data: Parameters<typeof play>) =>
    play(...data, boss("5:00", "test", damage(1000)))
      .warnings()
      .filter((w) => w.id.startsWith("follow_up_"))
      .map((w) => w.message);

  it("Divine Caress within 30 s of Temperance: no warning", () => {
    expect(followUps(jobs.WHM("0:10", "Temperance"), jobs.WHM("0:39", "Divine Caress"))).toEqual([]);
  });

  it("Divine Caress with no Temperance before, or after its 30 s", () => {
    expect(followUps(jobs.WHM("0:10", "Divine Caress"))).toEqual(["Only within 30 s after Temperance @ 00:10"]);
    expect(followUps(jobs.WHM("0:10", "Temperance"), jobs.WHM("0:40", "Divine Caress"))).toEqual([
      "Only within 30 s after Temperance @ 00:40",
    ]);
  });

  it("Divine Caress before its Temperance", () => {
    expect(followUps(jobs.WHM("0:09", "Divine Caress"), jobs.WHM("0:10", "Temperance"))).toEqual([
      "Only within 30 s after Temperance @ 00:09",
    ]);
  });

  it("a second Divine Caress after the same Temperance", () => {
    expect(
      followUps(jobs.WHM("0:10", "Temperance"), jobs.WHM("0:12", "Divine Caress"), jobs.WHM("0:30", "Divine Caress"))
    ).toEqual(["Already used after Temperance @ 00:30"]);
  });

  it("one Divine Caress after each Temperance", () => {
    expect(
      followUps(
        jobs.WHM("0:10", "Temperance"),
        jobs.WHM("0:15", "Divine Caress"),
        jobs.WHM("2:10", "Temperance"),
        jobs.WHM("2:15", "Divine Caress")
      )
    ).toEqual([]);
  });

  it("Sun Sign: once within 30 s of Neutral Sect", () => {
    expect(followUps(jobs.AST("0:10", "Neutral Sect"), jobs.AST("0:30", "Sun Sign"))).toEqual([]);
    expect(followUps(jobs.AST("0:10", "Sun Sign"))).toEqual(["Only within 30 s after Neutral Sect @ 00:10"]);
    expect(
      followUps(jobs.AST("0:10", "Neutral Sect"), jobs.AST("0:12", "Sun Sign"), jobs.AST("0:30", "Sun Sign"))
    ).toEqual(["Already used after Neutral Sect @ 00:30"]);
  });

  it("Consolation: while the Seraph is out, as often as its charges allow", () => {
    expect(
      followUps(jobs.SCH("0:10", "Summon Seraph"), jobs.SCH("0:12", "Consolation"), jobs.SCH("0:31", "Consolation"))
    ).toEqual([]);
    expect(followUps(jobs.SCH("0:10", "Summon Seraph"), jobs.SCH("0:32", "Consolation"))).toEqual([
      "Only within 22 s after Summon Seraph @ 00:32",
    ]);
  });

  // Patch 7.5 job guide: "Can only be executed when under the effect of Tempera Coat" (10 s)
  // a second use in the window cannot be placed: its 10 s shield would overlap the first
  it("Tempera Grassa: within 10 s of Tempera Coat", () => {
    expect(followUps(jobs.PCT("0:10", "Tempera Coat"), jobs.PCT("0:19", "Tempera Grassa"))).toEqual([]);
    expect(followUps(jobs.PCT("0:10", "Tempera Coat"), jobs.PCT("0:20", "Tempera Grassa"))).toEqual([
      "Only within 10 s after Tempera Coat @ 00:20",
    ]);
  });

  // "Can only be executed while Improvisation is active" (15 s)
  // a second use in the window cannot be placed: its 30 s shield would overlap the first
  it("Improvised Finish: within 15 s of Improvisation", () => {
    expect(followUps(jobs.DNC("0:10", "Improvisation"), jobs.DNC("0:24", "Improvised Finish"))).toEqual([]);
    expect(followUps(jobs.DNC("0:10", "Improvised Finish"))).toEqual(["Only within 15 s after Improvisation @ 00:10"]);
  });

  // usable while Enshrouded lasts (30 s), several times
  it("Lemure's Slice and Lemure's Scythe: within 30 s of Enshroud, as often as wanted", () => {
    expect(
      followUps(
        jobs.RPR("0:10", "Enshroud"),
        jobs.RPR("0:15", "Lemure's Slice"),
        jobs.RPR("0:20", "Lemure's Slice"),
        jobs.RPR("0:25", "Lemure's Scythe")
      )
    ).toEqual([]);
    expect(followUps(jobs.RPR("0:10", "Enshroud"), jobs.RPR("0:40", "Lemure's Slice"), jobs.RPR("0:41", "Lemure's Scythe"))).toEqual([
      "Only within 30 s after Enshroud @ 00:40",
      "Only within 30 s after Enshroud @ 00:41",
    ]);
  });

  it("another job's parent does not count", () => {
    expect(followUps(jobs.AST("0:10", "Neutral Sect"), jobs.WHM("0:15", "Divine Caress"))).toEqual([
      "Only within 30 s after Temperance @ 00:15",
    ]);
  });
});

// A plan saved when these follow-ups had a long recast of their own may have uses where their
// parent does not allow them: the plan opens with every use, and warns about those.
describe("A saved plan with follow-ups outside their window", () => {
  it("opens with every use and a warning for each one outside", () => {
    localStorage.setItem("lang", "en");
    const make = () => {
      const holders = createHolders();
      const controller = createController(holders, { presenter: new PresenterManager(new LocalStorageService()) });
      return { holders, controller };
    };
    const saved = make();
    saved.controller.party.addJob("dnc", "DNC");
    saved.controller.party.addJob("pct", "PCT");
    const fight = saved.controller.createSerializer().serializeFight();
    const data = JSON.parse(fight.data) as IFightSerializeData;
    const use = (id: string, job: string, name: string, start: string) =>
      data.abilities.push({ id, job, name, start, settings: "null" } as IFightSerializeData["abilities"][number]);
    use("u1", "dnc", "Improvisation", "00:10");
    use("u2", "dnc", "Improvised Finish", "01:00");
    use("u3", "pct", "Tempera Grassa", "02:00");
    fight.data = JSON.stringify(data);

    const opened = make();
    opened.controller.loader.loadFight(_.cloneDeep(fight), _.cloneDeep(data));

    expect(opened.holders.itemUsages.getAll().map((u) => u.ability.ability.name).sort()).toEqual([
      "Improvisation",
      "Improvised Finish",
      "Tempera Grassa",
    ]);
    const warned = Warnings.collectWarnings(opened.holders, undefined, 0, false)
      .filter((w) => w.id.startsWith("follow_up_"))
      .map((w) => w.message);
    expect(warned.sort()).toEqual(["Only within 10 s after Tempera Coat @ 02:00", "Only within 15 s after Improvisation @ 01:00"]);
  });
});
